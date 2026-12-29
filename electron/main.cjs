const { app, BrowserWindow, dialog, ipcMain, shell, protocol } = require('electron');
const path = require('node:path');
const fs = require('node:fs/promises');
const fsSync = require('node:fs');
const os = require('node:os');
const crypto = require('node:crypto');
const { isInside, resolveSafeVaultPath, resolveAuthorizedVault } = require('./vault-security.cjs');

const { APP_ORIGIN, frameOrigin, apiOrigin, staticFile } = require('./app-origin.cjs');
protocol.registerSchemesAsPrivileged([{ scheme: 'jottings', privileges: {
  standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true
} }]);

const SIDECAR_DIR = '.jottinglabs';
const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.webmanifest': 'application/manifest+json',
};

let trustedOrigin = null;
let mainWindow = null;
let activeVaultWatcher = null;
let activeWatchedPath = null;
let watcherDebounceTimer = null;
let lastInternalWriteAt = 0;

function stopVaultWatcher() {
  if (watcherDebounceTimer) {
    clearTimeout(watcherDebounceTimer);
    watcherDebounceTimer = null;
  }
  if (activeVaultWatcher) {
    try {
      activeVaultWatcher.close();
    } catch {
      // Ignore close error
    }
    activeVaultWatcher = null;
  }
  activeWatchedPath = null;
}

function getConfigPath() {
  return path.join(app.getPath('userData'), 'jottinglabs-vault-config.json');
}

async function readVaultConfig() {
  try {
    const raw = await fs.readFile(getConfigPath(), 'utf-8');
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed.directoryPath === 'string' && fsSync.existsSync(parsed.directoryPath)) {
      return {
        directoryPath: parsed.directoryPath,
        directoryName: parsed.directoryName || path.basename(parsed.directoryPath),
      };
    }
  } catch {
    // No saved vault yet
  }
  return null;
}

async function saveVaultConfig(directoryPath) {
  const payload = directoryPath
    ? {
        directoryPath,
        directoryName: path.basename(directoryPath),
        updatedAt: new Date().toISOString(),
      }
    : null;
  if (!payload) {
    await fs.rm(getConfigPath(), { force: true }).catch(() => {});
    return;
  }
  await fs.mkdir(app.getPath('userData'), { recursive: true });
  await fs.writeFile(getConfigPath(), JSON.stringify(payload, null, 2), 'utf-8');
}

/**
 * Strictly canonicalizes and confines a relative path inside the chosen vault root.
 * Prevents path traversal (e.g. "../../etc/passwd" or absolute paths).
 */
async function authorizedRoot(requestedRoot) {
  const saved = await readVaultConfig();
  return resolveAuthorizedVault(saved?.directoryPath, requestedRoot);
}

function registerVaultHandler(channel, fn) {
  ipcMain.handle(channel, async (event, ...args) => {
    if (!trustedOrigin || event.sender !== mainWindow?.webContents ||
        event.senderFrame !== event.sender.mainFrame ||
        frameOrigin(event.senderFrame.url) !== trustedOrigin) {
      throw new Error('Untrusted vault IPC sender.');
    }
    return fn(event, ...args);
  });
}

const labFiles = require('./labs-files.cjs');
const labSessions = new Map();
const editors = ['Visual Studio Code','Zed','Sublime Text','TextEdit','Blender','Figma','DaVinci Resolve'];
async function installedEditors(){
  if(process.platform!=='darwin')return [];
  const found=[];
  for(const name of editors){
    for(const dir of ['/Applications','/System/Applications',path.join(app.getPath('home'),'Applications')]){
      const bundle=path.join(dir,name+'.app');
      if(name==='DaVinci Resolve'&&(await fs.lstat(path.join(dir,name,name+'.app')).catch(()=>null))?.isDirectory()){found.push({name,bundle:path.join(dir,name,name+'.app')});break;}
      if((await fs.lstat(bundle).catch(()=>null))?.isDirectory()){
        found.push({name,bundle});break;
      }
    }
  }
  return found;
}
registerVaultHandler('labs:resolve-kit',async(_,payload)=>{
  const pick=await dialog.showOpenDialog(mainWindow,{title:'Save a new timeline and three PNG cards',properties:['openDirectory','createDirectory']});
  if(pick.canceled)return null;
  const file=await require('./resolve-kit.cjs').writeKit(await fs.realpath(pick.filePaths[0]),payload);
  shell.showItemInFolder(file);
  return file;
});
registerVaultHandler('labs:apps',async()=> (await installedEditors()).map(a=>a.name));
registerVaultHandler('labs:folder',async(_,files)=>{
  const save=files!==null;
  const pick=await dialog.showOpenDialog(mainWindow,{
    title:save?'Save a new JottingLabs revision inside this folder':'Open a JottingLabs revision with registry.json',
    properties:['openDirectory','createDirectory']
  });
  if(pick.canceled)return null;
  const parent=await fs.realpath(pick.filePaths[0]);
  const root=save?(await labFiles.snapshot(parent,files)).root:parent;
  const contents=await labFiles.inspect(root);
  const token=require('node:crypto').randomUUID();
  labSessions.set(token,root);
  return {token,root,files:contents,apps:(await installedEditors()).map(a=>a.name)};
});
registerVaultHandler('labs:refresh',async(_,token,editor)=>{
  const root=labSessions.get(token);
  if(!root||await fs.realpath(root)!==root)throw Error('Reopen the project folder');
  if(editor==='Finder')shell.showItemInFolder(path.join(root,'registry.json'));
  else if(editor){
    const target=(await installedEditors()).find(a=>a.name===editor);
    if(!target||!editors.slice(0,4).includes(editor))throw Error('Unsupported text editor');
    const pick=await dialog.showOpenDialog(mainWindow,{defaultPath:root,properties:['openFile'],title:'Open a project text file in '+editor});
    if(!pick.canceled){
      const file=pick.filePaths[0];
      if(path.dirname(file)!==root||!/^asset-\d+\.(md|txt|json|html|svg)$/.test(path.basename(file))||await fs.realpath(file)!==file)throw Error('Select an asset in this revision');
      await require('node:util').promisify(require('node:child_process').execFile)('/usr/bin/open',['-a',target.bundle,file]);
    }
  }
  return labFiles.inspect(root);
});

// Stable browser storage origin independent of process restarts.
function configuredApiOrigin() {
  let packaged = null;
  try { packaged = JSON.parse(fsSync.readFileSync(path.join(__dirname, "desktop-config.json"), "utf8")).apiOrigin; } catch {}
  return apiOrigin(process.env.JOTTINGS_DESKTOP_API_ORIGIN || packaged);
}

function registerAppProtocol() {
  const dist = path.join(__dirname, '..', 'dist');
  const remote = configuredApiOrigin();
  const jsonError = (status, message) => new Response(JSON.stringify({ error: message }), {
    status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }
  });
  protocol.handle('jottings', async request => {
    if (frameOrigin(request.url) !== APP_ORIGIN) return jsonError(403, 'Forbidden');
    const url = new URL(request.url);
    if (/^\/api(?:\/|$)/.test(url.pathname)) {
      if (!remote) return jsonError(503, 'Desktop hosted API is not configured. Local vault remains available.');
      if (!['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE'].includes(request.method)) return jsonError(405, 'Method not allowed');
      try {
        const headers = new Headers();
        for (const key of ['accept', 'content-type', 'authorization', 'x-client-info']) {
          const value = request.headers.get(key);
          if (value) headers.set(key, value);
        }
        const upstream = await fetch(remote + url.pathname + url.search, {
          method: request.method, headers, redirect: 'error',
          ...(request.body ? { body: request.body, duplex: 'half' } : {}),
          signal: request.signal,
        });
        const type = upstream.headers.get('content-type') || '';
        // Never execute remote HTML/JS in the privileged local app origin.
        if (!/^(application\/(json|problem\+json|octet-stream|pdf|zip)|text\/(plain|event-stream)|image\/(png|jpeg|webp)|audio\/)/i.test(type) && upstream.status !== 204) {
          return jsonError(502, 'Unexpected hosted API response');
        }
        const responseHeaders = { 'Content-Type': type || 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };
        return new Response(request.method === 'HEAD' || upstream.status === 204 ? null : upstream.body, { status: upstream.status, headers: responseHeaders });
      } catch { return jsonError(503, 'Hosted API unavailable'); }
    }
    if (!['GET', 'HEAD'].includes(request.method)) return jsonError(405, 'Method not allowed');
    try {
      const target = await staticFile(dist, url.pathname, request.mode === 'navigate' || (request.headers.get('accept') || '').includes('text/html'));
      if (!target) return jsonError(404, 'Not found');
      return new Response(request.method === 'HEAD' ? null : await fs.readFile(target), {
        headers: { 'Content-Type': MIME_TYPES[path.extname(target).toLowerCase()] || 'application/octet-stream', 'X-Content-Type-Options': 'nosniff' }
      });
    } catch { return jsonError(404, 'Not found'); }
  });
}

async function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 760,
    minHeight: 520,
    backgroundColor: '#020617',
    title: 'JottingLabs Workspace',
    // Native window controls and a draggable title bar stay outside editor tabs.
    titleBarStyle: 'default',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
    },
  });

  mainWindow.on('closed', () => {
    stopVaultWatcher();
    mainWindow = null;
  });

  // Open external http/https links in the user's default OS browser
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) {
      shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  mainWindow.webContents.on('will-navigate', (event, url) => {
    try {
      if (frameOrigin(url) === trustedOrigin) return;
      event.preventDefault();
      if (/^https?:\/\//i.test(url)) void shell.openExternal(url);
    } catch { event.preventDefault(); }
  });
  const devUrl = !app.isPackaged ? process.env.JOTTINGLABS_DEV_URL : undefined;
  if (devUrl && /^http:\/\/(localhost|127\.0\.0\.1):[0-9]+(?:\/|$)/.test(devUrl)) {
    trustedOrigin = frameOrigin(devUrl);
    await mainWindow.loadURL(devUrl);
  } else {
    trustedOrigin = APP_ORIGIN;
    await mainWindow.loadURL(APP_ORIGIN + '/');
  }
}

// ---------- Secure Local Vault IPC Handlers ----------

registerVaultHandler('jotting:hosted-api-origin', async () => configuredApiOrigin());

registerVaultHandler('jotting:pick-vault', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Choose JottingLabs Local Vault Folder',
    properties: ['openDirectory', 'createDirectory'],
  });
  if (result.canceled || !result.filePaths?.[0]) {
    return { canceled: true };
  }
  const directoryPath = fsSync.realpathSync(result.filePaths[0]);
  stopVaultWatcher();
  await saveVaultConfig(directoryPath);
  return {
    canceled: false,
    directoryPath,
    directoryName: path.basename(directoryPath),
  };
});

registerVaultHandler('jotting:get-saved-vault', async () => {
  return await readVaultConfig();
});

registerVaultHandler('jotting:clear-saved-vault', async () => {
  stopVaultWatcher();
  await saveVaultConfig(null);
});

registerVaultHandler('jotting:read-vault', async (_ev, directoryPath) => {
  try {
    const root = await authorizedRoot(directoryPath);
    let vaultJson = null;
    const markdownFiles = [];
    const metaFiles = [];

    const vaultFile = resolveSafeVaultPath(root, `${SIDECAR_DIR}/vault.json`);
    if (fsSync.existsSync(vaultFile)) {
      vaultJson = await fs.readFile(vaultFile, 'utf-8');
    }

    const metaDir = resolveSafeVaultPath(root, `${SIDECAR_DIR}/meta`);
    if (fsSync.existsSync(metaDir)) {
      const metaEntries = await fs.readdir(metaDir, { withFileTypes: true });
      for (const entry of metaEntries) {
        if (entry.isFile() && entry.name.endsWith('.json')) {
          const full = path.join(metaDir, entry.name);
          const stat = await fs.stat(full);
          const content = await fs.readFile(full, 'utf-8');
          metaFiles.push({
            docId: entry.name.replace(/\.json$/, ''),
            content,
            mtimeMs: stat.mtimeMs,
          });
        }
      }
    }

    async function walk(currentDir, prefix, depth) {
      if (depth > 4) return;
      const entries = await fs.readdir(currentDir, { withFileTypes: true });
      for (const entry of entries) {
        if (entry.name.startsWith('.') || entry.name === 'node_modules') continue;
        const full = path.join(currentDir, entry.name);
        const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
        if (entry.isDirectory()) {
          await walk(full, rel, depth + 1);
        } else if (entry.isFile() && entry.name.toLowerCase().endsWith('.md')) {
          const stat = await fs.stat(full);
          const content = await fs.readFile(full, 'utf-8');
          markdownFiles.push({ relativePath: rel, content, mtimeMs: stat.mtimeMs });
        }
      }
    }

    await walk(root, '', 0);
    return { ok: true, vaultJson, markdownFiles, metaFiles };
  } catch (err) {
    return { ok: false, markdownFiles: [], metaFiles: [], error: err.message };
  }
});

registerVaultHandler('jotting:read-file', async (_ev, directoryPath, relativePath) => {
  try {
    const target = resolveSafeVaultPath(await authorizedRoot(directoryPath), relativePath);
    const stat = await fs.stat(target);
    if (!stat.isFile()) {
      return { ok: false, error: 'Target path is not a file.' };
    }
    const content = await fs.readFile(target, 'utf-8');
    return { ok: true, content, sizeBytes: stat.size, mtimeMs: stat.mtimeMs };
  } catch (err) {
    return { ok: false, error: err.message };
  }
});

registerVaultHandler('jotting:write-file', async (_ev, directoryPath, relativePath, content) => {
  let tmpPath = null;
  try {
    const target = resolveSafeVaultPath(await authorizedRoot(directoryPath), relativePath);
    const parentDir = path.dirname(target);
    await fs.mkdir(parentDir, { recursive: true });
    const text = String(content ?? '');
    const byteLength = Buffer.byteLength(text, 'utf-8');
    tmpPath = path.join(
      parentDir,
      `.${path.basename(target)}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`
    );
    lastInternalWriteAt = Date.now();
    await fs.writeFile(tmpPath, text, 'utf-8');
    await fs.rename(tmpPath, target);
    tmpPath = null;
    lastInternalWriteAt = Date.now();
    return { ok: true, sizeBytes: byteLength };
  } catch (err) {
    if (tmpPath) {
      await fs.rm(tmpPath, { force: true }).catch(() => {});
    }
    return { ok: false, error: err.message };
  }
});

registerVaultHandler('jotting:delete-file', async (_ev, directoryPath, relativePath) => {
  try {
    const target = resolveSafeVaultPath(await authorizedRoot(directoryPath), relativePath);
    lastInternalWriteAt = Date.now();
    await fs.rm(target, { force: true });
    lastInternalWriteAt = Date.now();
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err.message };
  }
});

registerVaultHandler('jotting:move-file', async (_ev, directoryPath, fromRel, toRel) => {
  try {
    const root = await authorizedRoot(directoryPath);
    const src = resolveSafeVaultPath(root, fromRel);
    const dst = resolveSafeVaultPath(root, toRel);
    await fs.mkdir(path.dirname(dst), { recursive: true });
    lastInternalWriteAt = Date.now();
    await fs.rename(src, dst);
    lastInternalWriteAt = Date.now();
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err.message };
  }
});

registerVaultHandler('jotting:get-system-stats', async (_ev, directoryPath) => {
  try {
    const mem = process.memoryUsage();
    const directoryFiles = [];
    let directoryTotalBytes = 0;

    if (directoryPath && typeof directoryPath === 'string' && fsSync.existsSync(directoryPath)) {
      const root = await authorizedRoot(directoryPath);
      async function walkStats(currentDir, prefix, depth) {
        if (depth > 4 || directoryFiles.length >= 400) return;
        const entries = await fs.readdir(currentDir, { withFileTypes: true });
        for (const entry of entries) {
          if (entry.name.startsWith('.') || entry.name === 'node_modules') continue;
          const full = path.join(currentDir, entry.name);
          const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
          if (entry.isDirectory()) {
            await walkStats(full, rel, depth + 1);
          } else if (entry.isFile()) {
            try {
              const stat = await fs.stat(full);
              directoryTotalBytes += stat.size;
              directoryFiles.push({
                relativePath: rel,
                sizeBytes: stat.size,
                mtimeMs: stat.mtimeMs,
              });
            } catch {
              // Skip transient files
            }
          }
        }
      }
      await walkStats(root, '', 0);
      directoryFiles.sort((a, b) => b.mtimeMs - a.mtimeMs);
    }

    return {
      ok: true,
      platform: os.platform(),
      arch: os.arch(),
      cpuCount: os.cpus()?.length || 1,
      totalMemoryBytes: os.totalmem(),
      freeMemoryBytes: os.freemem(),
      processRssBytes: mem.rss,
      heapUsedBytes: mem.heapUsed,
      heapTotalBytes: mem.heapTotal,
      directoryFileCount: directoryFiles.length,
      directoryTotalBytes,
      directoryFiles,
    };
  } catch (err) {
    return {
      ok: false,
      platform: os.platform(),
      arch: os.arch(),
      cpuCount: os.cpus()?.length || 1,
      totalMemoryBytes: os.totalmem(),
      freeMemoryBytes: os.freemem(),
      processRssBytes: 0,
      heapUsedBytes: 0,
      heapTotalBytes: 0,
      directoryFileCount: 0,
      directoryTotalBytes: 0,
      directoryFiles: [],
      error: err.message,
    };
  }
});

registerVaultHandler('jotting:watch-vault', async (_ev, directoryPath) => {
  try {
    if (!directoryPath || !fsSync.existsSync(directoryPath)) {
      return { ok: false, error: 'Vault directory does not exist.' };
    }
    const resolvedRoot = await authorizedRoot(directoryPath);
    if (activeWatchedPath === resolvedRoot && activeVaultWatcher) {
      return { ok: true };
    }
    stopVaultWatcher();

    const handleFsEvent = (eventType, filename) => {
      if (Date.now() - lastInternalWriteAt < 900) return;
      const rel = typeof filename === 'string' ? filename.replace(/\\/g, '/') : '';
      if (
        rel.startsWith(`${SIDECAR_DIR}/`) ||
        rel === SIDECAR_DIR ||
        rel.includes('/.') ||
        rel.startsWith('.') ||
        rel.endsWith('.tmp')
      ) {
        return;
      }
      if (watcherDebounceTimer) clearTimeout(watcherDebounceTimer);
      watcherDebounceTimer = setTimeout(() => {
        watcherDebounceTimer = null;
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('jotting:vault-fs-change', {
            directoryPath: resolvedRoot,
            eventType: String(eventType || 'change'),
            filename: rel || null,
            timestamp: Date.now(),
          });
        }
      }, 500);
    };

    try {
      activeVaultWatcher = fsSync.watch(
        resolvedRoot,
        { recursive: process.platform !== 'linux' },
        handleFsEvent
      );
    } catch {
      activeVaultWatcher = fsSync.watch(resolvedRoot, handleFsEvent);
    }
    activeWatchedPath = resolvedRoot;
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err.message };
  }
});

registerVaultHandler('jotting:unwatch-vault', async () => {
  stopVaultWatcher();
});

registerVaultHandler('jotting:reveal-vault', async (_ev, directoryPath) => {
  if (directoryPath && fsSync.existsSync(directoryPath)) {
    await shell.openPath(await authorizedRoot(directoryPath));
  }
});

app.whenReady().then(() => {
  registerAppProtocol();
  const showWorkspace = () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
      return;
    }
    createWindow().catch(error => {
      console.error('Unable to open workspace', error);
      dialog.showErrorBox('Unable to open Jottings', 'The workspace could not load. Reopen the app or reinstall the bundle. Your vault files are unchanged.');
      mainWindow?.destroy();
    });
  };
  showWorkspace();
  app.on('activate', showWorkspace);
});

app.on('window-all-closed', () => {
  stopVaultWatcher();
  if (process.platform !== 'darwin') app.quit();
});
