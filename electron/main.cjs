const { app, BrowserWindow, dialog, ipcMain, shell } = require('electron');
const path = require('node:path');
const fs = require('node:fs/promises');
const fsSync = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const crypto = require('node:crypto');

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

let mainWindow = null;
let staticServer = null;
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
function resolveSafeVaultPath(vaultRoot, relativePath) {
  if (!vaultRoot || typeof vaultRoot !== 'string') {
    throw new Error('Invalid vault root directory.');
  }
  if (!relativePath || typeof relativePath !== 'string' || path.isAbsolute(relativePath)) {
    throw new Error('Relative path required inside vault directory.');
  }
  const normalizedRoot = path.resolve(vaultRoot);
  const resolved = path.resolve(normalizedRoot, relativePath);
  if (resolved !== normalizedRoot && !resolved.startsWith(normalizedRoot + path.sep)) {
    throw new Error('Path traversal attempt blocked.');
  }
  return resolved;
}

/**
 * Serves the production Vite dist/ folder on an ephemeral localhost port
 * so SPA routing, service workers, and relative asset paths work identically offline.
 */
async function startEmbeddedStaticServer(distDir) {
  return new Promise((resolve, reject) => {
    const server = http.createServer(async (req, res) => {
      try {
        const urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
        const safeRel = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '');
        let targetFile = path.resolve(distDir, safeRel);
        if (!targetFile.startsWith(path.resolve(distDir))) {
          res.writeHead(403);
          res.end('Forbidden');
          return;
        }
        if (!fsSync.existsSync(targetFile) || fsSync.statSync(targetFile).isDirectory()) {
          targetFile = path.join(distDir, 'index.html');
        }
        const ext = path.extname(targetFile).toLowerCase();
        const data = await fs.readFile(targetFile);
        res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
        res.end(data);
      } catch {
        res.writeHead(404);
        res.end('Not Found');
      }
    });
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, url: `http://127.0.0.1:${addr.port}` });
    });
  });
}

async function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1024,
    minHeight: 680,
    backgroundColor: '#020617',
    title: 'JottingLabs Workspace',
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
    },
  });

  // Open external http/https links in the user's default OS browser
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) {
      shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  const devUrl = process.env.JOTTINGLABS_DEV_URL;
  if (devUrl) {
    await mainWindow.loadURL(devUrl);
  } else {
    const distDir = path.join(__dirname, '..', 'dist');
    const started = await startEmbeddedStaticServer(distDir);
    staticServer = started.server;
    await mainWindow.loadURL(started.url);
  }
}

// ---------- Secure Local Vault IPC Handlers ----------

ipcMain.handle('jotting:pick-vault', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Choose JottingLabs Local Vault Folder',
    properties: ['openDirectory', 'createDirectory'],
  });
  if (result.canceled || !result.filePaths?.[0]) {
    return { canceled: true };
  }
  const directoryPath = path.resolve(result.filePaths[0]);
  await saveVaultConfig(directoryPath);
  return {
    canceled: false,
    directoryPath,
    directoryName: path.basename(directoryPath),
  };
});

ipcMain.handle('jotting:get-saved-vault', async () => {
  return await readVaultConfig();
});

ipcMain.handle('jotting:clear-saved-vault', async () => {
  stopVaultWatcher();
  await saveVaultConfig(null);
});

ipcMain.handle('jotting:read-vault', async (_ev, directoryPath) => {
  try {
    const root = path.resolve(directoryPath);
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

ipcMain.handle('jotting:read-file', async (_ev, directoryPath, relativePath) => {
  try {
    const target = resolveSafeVaultPath(directoryPath, relativePath);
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

ipcMain.handle('jotting:write-file', async (_ev, directoryPath, relativePath, content) => {
  let tmpPath = null;
  try {
    const target = resolveSafeVaultPath(directoryPath, relativePath);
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

ipcMain.handle('jotting:delete-file', async (_ev, directoryPath, relativePath) => {
  try {
    const target = resolveSafeVaultPath(directoryPath, relativePath);
    lastInternalWriteAt = Date.now();
    await fs.rm(target, { force: true });
    lastInternalWriteAt = Date.now();
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err.message };
  }
});

ipcMain.handle('jotting:move-file', async (_ev, directoryPath, fromRel, toRel) => {
  try {
    const src = resolveSafeVaultPath(directoryPath, fromRel);
    const dst = resolveSafeVaultPath(directoryPath, toRel);
    await fs.mkdir(path.dirname(dst), { recursive: true });
    lastInternalWriteAt = Date.now();
    await fs.rename(src, dst);
    lastInternalWriteAt = Date.now();
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err.message };
  }
});

ipcMain.handle('jotting:get-system-stats', async (_ev, directoryPath) => {
  try {
    const mem = process.memoryUsage();
    const directoryFiles = [];
    let directoryTotalBytes = 0;

    if (directoryPath && typeof directoryPath === 'string' && fsSync.existsSync(directoryPath)) {
      const root = path.resolve(directoryPath);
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

ipcMain.handle('jotting:watch-vault', async (_ev, directoryPath) => {
  try {
    if (!directoryPath || !fsSync.existsSync(directoryPath)) {
      return { ok: false, error: 'Vault directory does not exist.' };
    }
    const resolvedRoot = path.resolve(directoryPath);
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

ipcMain.handle('jotting:unwatch-vault', async () => {
  stopVaultWatcher();
});

ipcMain.handle('jotting:reveal-vault', async (_ev, directoryPath) => {
  if (directoryPath && fsSync.existsSync(directoryPath)) {
    await shell.openPath(path.resolve(directoryPath));
  }
});

app.whenReady().then(() => {
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  stopVaultWatcher();
  if (staticServer) {
    staticServer.close();
    staticServer = null;
  }
  if (process.platform !== 'darwin') app.quit();
});
