import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile, spawn, type ChildProcess } from 'node:child_process';
import { executeComputerUseAction } from './computerUse';
import type { BridgeInstalledApp, PermissionCapability } from '../src/types/studio';
import type { JotDocument, Workspace } from '../src/types';
import {
  applyWorkspaceWriteAction,
  executeWorkspaceReadTool,
  type WorkspaceSnapshot,
  type WorkspaceToolActionType,
} from '../src/utils/aiWorkspaceAgent';
import { exportDocumentToMarkdown } from '../src/utils/markdownUtils';
import { validateAndSanitizeDocument } from '../src/utils/dataIntegrity';

export const DEFAULT_BRIDGE_PORT = 43118;

export interface LocalBridgeOptions {
  port?: number;
  host?: string;
  allowedOrigins?: string[];
  stateDir?: string;
}

interface BridgeState {
  tokenHash?: string;
  allowedOrigins: string[];
  permissions: Record<PermissionCapability, boolean>;
}

function getDefaultAllowedOrigins(extra?: string[]): string[] {
  const base = [
    'http://localhost:3000',
    'http://127.0.0.1:3000',
    'https://jottinglabs.onrender.com',
  ];
  if (process.env.APP_URL) {
    try {
      base.push(new URL(process.env.APP_URL).origin);
    } catch {}
  }
  if (extra) {
    for (const o of extra) {
      try {
        base.push(new URL(o).origin);
      } catch {}
    }
  }
  return Array.from(new Set(base));
}

function checkBinary(cmd: string): Promise<string | null> {
  return new Promise((resolve) => {
    const checker = process.platform === 'win32' ? 'where' : 'which';
    execFile(checker, [cmd], { timeout: 1500 }, (err, stdout) => {
      if (err || !stdout) return resolve(null);
      const first = String(stdout).split(/\r?\n/)[0]?.trim();
      resolve(first || null);
    });
  });
}

function checkMacAppBundle(appNames: string[]): string | null {
  if (process.platform !== 'darwin') return null;
  for (const appName of appNames) {
    const p1 = path.join('/Applications', appName);
    const p2 = path.join(os.homedir(), 'Applications', appName);
    if (fs.existsSync(p1)) return p1;
    if (fs.existsSync(p2)) return p2;
  }
  return null;
}

export async function discoverInstalledDesktopApps(): Promise<BridgeInstalledApp[]> {
  const [blenderPath, codePath, ffmpegPath, ollamaPath, codexPath, claudePath] = await Promise.all([
    checkBinary('blender'),
    checkBinary('code'),
    checkBinary('ffmpeg'),
    checkBinary('ollama'),
    checkBinary('codex'),
    checkBinary('claude'),
  ]);

  const apps: BridgeInstalledApp[] = [];

  const addApp = (
    id: string,
    name: string,
    execPath: string | null,
    supportedOperations: string[],
    unsupportedOperations: string[],
    requiresPlugin = false
  ) => {
    const installed = Boolean(execPath);
    apps.push({
      id,
      name,
      installed,
      running: false,
      executablePath: execPath || undefined,
      integrationStatus: installed ? (requiresPlugin ? 'plugin_required' : 'available') : 'unavailable',
      supportedOperations,
      unsupportedOperations,
    });
  };

  addApp(
    'blender',
    'Blender',
    blenderPath || checkMacAppBundle(['Blender.app']),
    ['Create scenes', 'Assign PBR materials', 'Render PNG previews', 'Export .blend and .glb'],
    ['Runs headless or live add-on only when Blender 3.6+ is installed']
  );
  addApp(
    'figma',
    'Figma',
    checkMacAppBundle(['Figma.app']),
    ['Generate frames & auto-layout via adapters/figma plugin'],
    ['Requires installing JottingLabs Figma plugin inside Figma Desktop'],
    true
  );
  addApp(
    'photoshop',
    'Adobe Photoshop',
    checkMacAppBundle(['Adobe Photoshop 2025/Adobe Photoshop 2025.app', 'Adobe Photoshop 2024/Adobe Photoshop 2024.app']),
    ['UXP batchPlay layers, masks, resize, PSD export'],
    ['Requires JottingLabs UXP plugin in adapters/photoshop/'],
    true
  );
  addApp(
    'illustrator',
    'Adobe Illustrator',
    checkMacAppBundle(['Adobe Illustrator 2025/Adobe Illustrator.app', 'Adobe Illustrator 2024/Adobe Illustrator.app']),
    ['ExtendScript SVG/AI/PDF vector generation'],
    ['Desktop ExtendScript host required']
  );
  addApp(
    'after-effects',
    'Adobe After Effects',
    checkMacAppBundle(['Adobe After Effects 2025/Adobe After Effects 2025.app', 'Adobe After Effects 2024/Adobe After Effects 2024.app']),
    ['ExtendScript comps, keyframes & aerender queue'],
    ['Desktop After Effects required']
  );
  addApp(
    'premiere-pro',
    'Adobe Premiere Pro',
    checkMacAppBundle(['Adobe Premiere Pro 2025/Adobe Premiere Pro 2025.app', 'Adobe Premiere Pro 2024/Adobe Premiere Pro 2024.app']),
    ['ExtendScript sequence creation & clip assembly'],
    ['Desktop Premiere Pro required']
  );
  addApp(
    'davinci-resolve',
    'DaVinci Resolve',
    checkMacAppBundle(['DaVinci Resolve/DaVinci Resolve.app']),
    ['Python DaVinciResolveScript timeline & render automation'],
    ['Requires Resolve local scripting API enabled']
  );
  addApp('vscode', 'VS Code', codePath || checkMacAppBundle(['Visual Studio Code.app']), ['Open workspace files in VS Code'], []);
  addApp('ffmpeg', 'FFmpeg', ffmpegPath, ['Assemble frames & audio to MP4'], []);
  addApp('ollama', 'Ollama', ollamaPath, ['Local LLM & vision inference'], []);
  addApp('codex-cli', 'OpenAI Codex CLI', codexPath, ['Subscription-backed Codex CLI runs'], []);
  addApp('claude-code', 'Claude Code CLI', claudePath, ['Subscription-backed Claude CLI runs'], []);

  return apps;
}

function storeSecretInOsKeychain(service: string, account: string, secret: string, fallbackFile: string): void {
  try {
    if (process.platform === 'darwin') {
      execFile('security', ['add-generic-password', '-a', account, '-s', service, '-w', secret, '-U'], { timeout: 2000 }, () => {});
    } else if (process.platform === 'linux') {
      const child = spawn('secret-tool', ['store', '--label', service, 'service', service, 'account', account], { stdio: ['pipe', 'ignore', 'ignore'] });
      child.on('error', () => {});
      child.stdin?.on('error', () => {});
      child.stdin?.write(secret);
      child.stdin?.end();
    } else if (process.platform === 'win32') {
      execFile('cmdkey', [`/generic:${service}`, `/user:${account}`, `/pass:${secret}`], { timeout: 2000 }, () => {});
    }
  } catch {
    // OS keychain utility optional; 0600 vault fallback below
  }
  try {
    fs.writeFileSync(fallbackFile, JSON.stringify({ secret, updatedAt: new Date().toISOString() }), { mode: 0o600 });
  } catch {}
}

async function callStdioMcp(command: string, args: string[], method: string, params: Record<string, unknown>): Promise<any> {
  const safeCmd = command.trim();
  if (!safeCmd || /[;&|`$<>]/.test(safeCmd)) {
    throw new Error('Unsafe MCP stdio command rejected.');
  }
  return new Promise((resolve, reject) => {
    const child = spawn(safeCmd, args, { stdio: ['pipe', 'pipe', 'pipe'] });
    let stdoutBuf = '';
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        child.kill('SIGKILL');
        reject(new Error('MCP stdio process timed out.'));
      }
    }, 15000);

    const reqId = 2;
    child.stdout.on('data', (chunk) => {
      stdoutBuf += chunk.toString('utf8');
      const lines = stdoutBuf.split('\n');
      stdoutBuf = lines.pop() || '';
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        try {
          const msg = JSON.parse(trimmed);
          if (msg.id === reqId && !settled) {
            settled = true;
            clearTimeout(timer);
            child.kill('SIGTERM');
            if (msg.error) reject(new Error(msg.error.message || 'MCP stdio error'));
            else resolve(msg.result ?? msg);
          }
        } catch {}
      }
    });

    child.on('error', (err) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        reject(err);
      }
    });

    // Send initialize followed by target JSON-RPC method
    child.stdin.write(
      JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'jottinglabs-bridge', version: '1.0.0' } },
      }) + '\n'
    );
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: reqId, method, params }) + '\n');
  });
}

export function createLocalBridgeServer(options: LocalBridgeOptions = {}) {
  const port = options.port ?? DEFAULT_BRIDGE_PORT;
  const host = options.host ?? '127.0.0.1';
  const stateDir = options.stateDir || path.join(os.homedir(), '.jottinglabs-bridge');
  fs.mkdirSync(stateDir, { recursive: true });
  const stateFile = path.join(stateDir, 'bridge-state.json');
  const secretFile = path.join(stateDir, 'bridge-token.json');

  let state: BridgeState = {
    allowedOrigins: getDefaultAllowedOrigins(options.allowedOrigins),
    permissions: {
      read: true,
      write: true,
      execute: true,
      network: false,
      app_control: false,
    },
  };
  try {
    if (fs.existsSync(stateFile)) {
      const saved = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
      state = {
        ...state,
        ...saved,
        allowedOrigins: Array.from(new Set([...state.allowedOrigins, ...(saved.allowedOrigins || [])])),
      };
    }
  } catch {}

  const saveState = () => {
    fs.writeFileSync(stateFile, JSON.stringify(state, null, 2), { mode: 0o600 });
  };

  let pendingPairingCode: string | null = null;
  let pendingPairingExpiresAt = 0;
  const activeHarnessJobs = new Map<string, { child: ChildProcess; cancelled: boolean }>();

  const workspaceSyncFile = path.join(stateDir, 'workspace-sync-cache.json');
  interface BridgeWorkspaceSyncCache {
    revision: number;
    updatedAt: string;
    activeDocumentId?: string;
    workspaces: Workspace[];
    documents: JotDocument[];
  }
  let bridgeWorkspaceCache: BridgeWorkspaceSyncCache = {
    revision: 1,
    updatedAt: new Date().toISOString(),
    workspaces: [],
    documents: [],
  };
  try {
    if (fs.existsSync(workspaceSyncFile)) {
      const parsed = JSON.parse(fs.readFileSync(workspaceSyncFile, 'utf8'));
      if (parsed && typeof parsed === 'object') {
        bridgeWorkspaceCache = {
          revision: typeof parsed.revision === 'number' ? parsed.revision : 1,
          updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : new Date().toISOString(),
          activeDocumentId: typeof parsed.activeDocumentId === 'string' ? parsed.activeDocumentId : undefined,
          workspaces: Array.isArray(parsed.workspaces) ? parsed.workspaces : [],
          documents: Array.isArray(parsed.documents) ? parsed.documents : [],
        };
      }
    }
  } catch {}

  const saveBridgeWorkspaceCache = () => {
    fs.writeFileSync(workspaceSyncFile, JSON.stringify(bridgeWorkspaceCache, null, 2), { mode: 0o600 });
  };

  const isOriginAuthorized = (originHeader?: string): boolean => {
    if (!originHeader) return true; // Direct CLI/loopback process without browser Origin
    try {
      const parsed = new URL(originHeader);
      const exact = parsed.origin;
      if (state.allowedOrigins.includes(exact)) return true;
      // Allow same-machine localhost ports only during local dev if explicitly in allowlist
      return false;
    } catch {
      return false;
    }
  };

  const server = http.createServer(async (req, res) => {
    const originHeader = typeof req.headers.origin === 'string' ? req.headers.origin : undefined;

    // Strict origin enforcement (Acceptance Test L): reject any untrusted origin with HTTP 403
    if (originHeader && !isOriginAuthorized(originHeader)) {
      res.writeHead(403, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: `Origin "${originHeader}" is not in the JottingLabs Local Bridge allowlist.` }));
      return;
    }

    if (originHeader) {
      res.setHeader('Access-Control-Allow-Origin', originHeader);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Bridge-Token');
    }

    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }

    const reqUrl = new URL(req.url || '/', `http://${host}:${port}`);
    const pathname = reqUrl.pathname;

    const readJsonBody = async (): Promise<any> => {
      const chunks: Buffer[] = [];
      for await (const c of req) chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c));
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      return raw ? JSON.parse(raw) : {};
    };

    const sendJson = (status: number, body: unknown) => {
      res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify(body));
    };

    // Public pairing endpoints (guarded by Origin allowlist above)
    if (pathname === '/bridge/health' && req.method === 'GET') {
      return sendJson(200, {
        ok: true,
        installed: true,
        running: true,
        paired: Boolean(state.tokenHash),
        os: process.platform,
        hostname: os.hostname(),
        version: '2.0.0',
      });
    }

    if (pathname === '/bridge/pair/init' && req.method === 'POST') {
      pendingPairingCode = String(crypto.randomInt(100000, 999999));
      pendingPairingExpiresAt = Date.now() + 5 * 60_000;
      console.log(`[JottingLabs Bridge] One-time pairing code: ${pendingPairingCode} (valid for 5m)`);
      return sendJson(200, {
        ok: true,
        pairingCode: pendingPairingCode,
        expiresAt: new Date(pendingPairingExpiresAt).toISOString(),
        note: 'Enter this pairing code in JottingLabs to authorize this browser session.',
      });
    }

    if (pathname === '/bridge/pair/confirm' && req.method === 'POST') {
      const body = await readJsonBody().catch(() => ({}));
      const code = String(body?.code || '').trim();
      if (!pendingPairingCode || Date.now() > pendingPairingExpiresAt || code !== pendingPairingCode) {
        return sendJson(401, { error: 'Invalid or expired pairing code.' });
      }
      pendingPairingCode = null;
      const rawToken = `jlb_${crypto.randomBytes(24).toString('hex')}`;
      state.tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
      if (originHeader && !state.allowedOrigins.includes(originHeader)) {
        state.allowedOrigins.push(originHeader);
      }
      saveState();
      storeSecretInOsKeychain('jottinglabs-local-bridge', os.userInfo().username, rawToken, secretFile);
      return sendJson(200, {
        ok: true,
        token: rawToken,
        paired: true,
        permissions: state.permissions,
      });
    }

    // All remaining endpoints require Bearer token authentication
    const authHeader = String(req.headers.authorization || '');
    const headerToken = authHeader.startsWith('Bearer ')
      ? authHeader.slice(7).trim()
      : String(req.headers['x-bridge-token'] || '').trim();
    const tokenHash = headerToken ? crypto.createHash('sha256').update(headerToken).digest('hex') : '';

    if (!state.tokenHash || !tokenHash || tokenHash !== state.tokenHash) {
      return sendJson(401, { error: 'Unauthorized: pair and supply valid Bridge Bearer token.' });
    }

    if (pathname === '/bridge/status' && req.method === 'GET') {
      const apps = await discoverInstalledDesktopApps();
      return sendJson(200, {
        installed: true,
        running: true,
        paired: true,
        authorized: true,
        bridgeUrl: `http://${host}:${port}`,
        os: process.platform,
        hostname: os.hostname(),
        version: '2.0.0',
        permissions: state.permissions,
        apps,
        lastCheckedAt: new Date().toISOString(),
      });
    }

    if (pathname === '/bridge/permissions' && req.method === 'POST') {
      const body = await readJsonBody().catch(() => ({}));
      if (body && typeof body.permissions === 'object') {
        for (const k of ['read', 'write', 'execute', 'network', 'app_control'] as PermissionCapability[]) {
          if (typeof body.permissions[k] === 'boolean') {
            state.permissions[k] = body.permissions[k];
          }
        }
        saveState();
      }
      return sendJson(200, { ok: true, permissions: state.permissions });
    }

    if (pathname === '/bridge/open-file' && req.method === 'POST') {
      if (!state.permissions.app_control && !state.permissions.read) {
        return sendJson(403, { error: 'Local Bridge read/app_control permission is disabled.' });
      }
      const body = await readJsonBody().catch(() => ({}));
      const targetPath = path.resolve(String(body?.filePath || ''));
      if (!targetPath || !fs.existsSync(targetPath)) {
        return sendJson(404, { error: `File not found on local host: ${targetPath}` });
      }
      const opener = process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'cmd' : 'xdg-open';
      const args = process.platform === 'win32' ? ['/c', 'start', '', targetPath] : [targetPath];
      execFile(opener, args, { timeout: 4000 }, () => {});
      return sendJson(200, { ok: true, openedPath: targetPath });
    }

    if (pathname === '/bridge/adapters/blender/run' && req.method === 'POST') {
      if (!state.permissions.execute || !state.permissions.write) {
        return sendJson(403, { error: 'Local Bridge execute & write permissions must be enabled to run Blender.' });
      }
      const body = await readJsonBody().catch(() => ({}));
      const blenderBin = (await checkBinary('blender')) || checkMacAppBundle(['Blender.app'])?.concat('/Contents/MacOS/Blender') || null;
      if (!blenderBin || !fs.existsSync(blenderBin)) {
        return sendJson(404, {
          error: 'Blender executable was not detected on this machine. Install Blender 3.6+ and ensure it is in PATH or /Applications.',
        });
      }

      const workDir = path.join(stateDir, 'blender-jobs', `job-${Date.now()}`);
      fs.mkdirSync(workDir, { recursive: true });
      const sceneName = String(body?.sceneName || 'studio_scene').replace(/[^a-zA-Z0-9_-]/g, '_');
      const specFile = path.join(workDir, 'spec.json');
      const blendOut = path.join(workDir, `${sceneName}.blend`);
      const glbOut = path.join(workDir, `${sceneName}.glb`);
      const pngOut = path.join(workDir, `${sceneName}.png`);
      const scriptPath = path.resolve(process.cwd(), 'adapters/blender/execute_scene.py');

      fs.writeFileSync(
        specFile,
        JSON.stringify({
          sceneName,
          prompt: String(body?.prompt || ''),
          scriptContent: body?.scriptContent,
          blendOut,
          glbOut,
          pngOut,
          renderPreview: body?.renderPreview !== false,
          exportGlb: body?.exportGlb !== false,
        })
      );

      try {
        await new Promise<void>((resolve, reject) => {
          execFile(
            blenderBin,
            ['--background', '--python', scriptPath, '--', '--spec', specFile],
            { timeout: 110000, maxBuffer: 4 * 1024 * 1024 },
            (err, _stdout, stderr) => {
              if (err) reject(new Error(stderr?.trim() || err.message));
              else resolve();
            }
          );
        });

        const result: Record<string, unknown> = {
          ok: true,
          blendFilePath: fs.existsSync(blendOut) ? blendOut : undefined,
          glbFilePath: fs.existsSync(glbOut) ? glbOut : undefined,
          renderFilePath: fs.existsSync(pngOut) ? pngOut : undefined,
        };
        if (fs.existsSync(pngOut)) {
          result.renderPreviewDataUrl = `data:image/png;base64,${fs.readFileSync(pngOut).toString('base64')}`;
        }
        if (fs.existsSync(glbOut)) {
          result.glbDataUrl = `data:model/gltf-binary;base64,${fs.readFileSync(glbOut).toString('base64')}`;
        }
        return sendJson(200, result);
      } catch (err: any) {
        return sendJson(500, { error: `Blender execution failed: ${err?.message || err}` });
      }
    }

    if (pathname === '/bridge/computer-use' && req.method === 'POST') {
      if (!state.permissions.app_control) {
        return sendJson(403, { error: 'Local Bridge "app_control" permission is disabled. Enable it in Bridge security controls.' });
      }
      const body = await readJsonBody().catch(() => ({}));
      const result = await executeComputerUseAction(body);
      return sendJson(result.ok ? 200 : 400, result);
    }

    if (pathname === '/bridge/mcp/discover' && req.method === 'POST') {
      if (!state.permissions.execute) {
        return sendJson(403, { error: 'Local Bridge execute permission is disabled for MCP stdio processes.' });
      }
      const body = await readJsonBody().catch(() => ({}));
      try {
        const resRpc = await callStdioMcp(String(body.command || ''), Array.isArray(body.args) ? body.args : [], 'tools/list', {});
        return sendJson(200, { ok: true, tools: resRpc?.tools || [] });
      } catch (err: any) {
        return sendJson(400, { error: err?.message || 'MCP stdio discovery failed.' });
      }
    }

    if (pathname === '/bridge/mcp/call' && req.method === 'POST') {
      if (!state.permissions.execute) {
        return sendJson(403, { error: 'Local Bridge execute permission is disabled.' });
      }
      const body = await readJsonBody().catch(() => ({}));
      try {
        const resRpc = await callStdioMcp(String(body.command || ''), Array.isArray(body.args) ? body.args : [], 'tools/call', {
          name: String(body.toolName || ''),
          arguments: body.arguments || {},
        });
        return sendJson(200, resRpc);
      } catch (err: any) {
        return sendJson(400, { error: err?.message || 'MCP stdio tool call failed.' });
      }
    }

    if (pathname === '/bridge/harness/cancel' && req.method === 'POST') {
      const body = await readJsonBody().catch(() => ({}));
      const jobId = String(body?.jobId || '').trim();
      const job = activeHarnessJobs.get(jobId);
      if (!job) {
        return sendJson(404, { error: 'Active harness job not found or already finished.' });
      }
      job.cancelled = true;
      job.child.kill('SIGTERM');
      setTimeout(() => {
        if (!job.child.killed) job.child.kill('SIGKILL');
      }, 1500);
      activeHarnessJobs.delete(jobId);
      return sendJson(200, { ok: true, jobId });
    }

    if (pathname === '/bridge/harness/run' && req.method === 'POST') {
      if (!state.permissions.execute) {
        return sendJson(403, { error: 'Local Bridge "execute" permission is disabled. Enable it in Bridge security controls.' });
      }
      const body = await readJsonBody().catch(() => ({}));
      const providerId = String(body?.providerId || '').trim();
      if (providerId !== 'claude-code' && providerId !== 'chatgpt-codex') {
        return sendJson(400, { error: 'providerId must be "claude-code" or "chatgpt-codex".' });
      }
      const promptText = String(body?.prompt || '').trim();
      if (!promptText) {
        return sendJson(400, { error: 'Prompt text is required.' });
      }

      const cliName = providerId === 'chatgpt-codex' ? 'codex' : 'claude';
      const cliBin = await checkBinary(cliName);
      if (!cliBin) {
        return sendJson(404, {
          error:
            cliName === 'claude'
              ? 'Claude Code CLI ("claude") was not found in PATH. Install via `npm i -g @anthropic-ai/claude-code` and run `claude login`.'
              : 'OpenAI Codex CLI ("codex") was not found in PATH. Install via `npm i -g @openai/codex` and run `codex login`.',
        });
      }

      const rawModel = typeof body?.model === 'string' ? body.model.trim() : '';
      const safeModel = /^[a-zA-Z0-9._:-]{1,64}$/.test(rawModel) ? rawModel : '';
      const isDefaultModelAlias =
        !safeModel ||
        safeModel === 'default' ||
        safeModel === 'codex-default' ||
        safeModel === 'claude-sonnet' ||
        safeModel === 'claude-opus';

      const args =
        cliName === 'claude'
          ? [
              '-p',
              promptText,
              '--output-format',
              'text',
              ...(!isDefaultModelAlias ? ['--model', safeModel] : []),
            ]
          : [
              'exec',
              ...(!isDefaultModelAlias ? ['--model', safeModel] : []),
              promptText,
            ];

      // Optional working directory strictly confined within user home if supplied
      let workDir = os.homedir();
      if (typeof body?.cwd === 'string' && body.cwd.trim()) {
        const resolvedCwd = path.resolve(body.cwd.trim());
        const homeResolved = path.resolve(os.homedir());
        if ((resolvedCwd === homeResolved || resolvedCwd.startsWith(homeResolved + path.sep)) && fs.existsSync(resolvedCwd)) {
          workDir = resolvedCwd;
        }
      }

      const jobId = `job-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
      });
      res.flushHeaders?.();

      const writeSse = (event: string, data: unknown) => {
        if (!res.writableEnded) {
          res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
        }
      };

      writeSse('start', { jobId, providerId, cli: cliName, model: safeModel || 'default' });

      const child = spawn(cliBin, args, {
        cwd: workDir,
        shell: false,
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      const jobRecord = { child, cancelled: false };
      activeHarnessJobs.set(jobId, jobRecord);

      let stdoutAll = '';
      let stderrAll = '';

      const timeoutTimer = setTimeout(() => {
        jobRecord.cancelled = true;
        child.kill('SIGTERM');
        writeSse('error', { error: `${cliName} CLI timed out after 120s.`, jobId });
        if (!res.writableEnded) res.end();
      }, 120000);

      child.stdout?.on('data', (chunk: Buffer) => {
        const delta = chunk.toString('utf8');
        if (delta) {
          stdoutAll += delta;
          writeSse('delta', { delta, jobId });
        }
      });

      child.stderr?.on('data', (chunk: Buffer) => {
        const errChunk = chunk.toString('utf8');
        if (errChunk) {
          stderrAll += errChunk;
          writeSse('stderr', { delta: errChunk, jobId });
        }
      });

      req.on('close', () => {
        if (activeHarnessJobs.has(jobId)) {
          jobRecord.cancelled = true;
          child.kill('SIGTERM');
          activeHarnessJobs.delete(jobId);
          clearTimeout(timeoutTimer);
        }
      });

      child.on('error', (err) => {
        clearTimeout(timeoutTimer);
        activeHarnessJobs.delete(jobId);
        writeSse('error', { error: `${cliName} CLI spawn error: ${err.message}`, jobId });
        if (!res.writableEnded) res.end();
      });

      child.on('close', (code) => {
        clearTimeout(timeoutTimer);
        activeHarnessJobs.delete(jobId);
        if (jobRecord.cancelled) {
          writeSse('error', { error: `${cliName} CLI run cancelled.`, jobId });
        } else if (code !== 0) {
          const hint = /login|auth|unauthorized|sign in/i.test(stderrAll)
            ? ` Run \`${cliName} login\` in your local terminal and retry.`
            : '';
          writeSse('error', {
            error: `${cliName} CLI exited with code ${code}: ${(stderrAll || stdoutAll).trim().slice(0, 320)}${hint}`,
            jobId,
          });
        } else {
          writeSse('done', {
            jobId,
            providerId,
            text: stdoutAll.trim(),
            model: safeModel || 'default',
          });
        }
        if (!res.writableEnded) res.end();
      });

      return;
    }

    if (pathname === '/bridge/workspace/sync' && req.method === 'GET') {
      if (!state.permissions.read) {
        return sendJson(403, { error: 'Local Bridge read permission is disabled.' });
      }
      return sendJson(200, {
        ok: true,
        revision: bridgeWorkspaceCache.revision,
        updatedAt: bridgeWorkspaceCache.updatedAt,
        activeDocumentId: bridgeWorkspaceCache.activeDocumentId,
        workspaces: bridgeWorkspaceCache.workspaces,
        documents: bridgeWorkspaceCache.documents.filter((d) => !d.isDeleted),
      });
    }

    if (pathname === '/bridge/workspace/sync' && req.method === 'POST') {
      if (!state.permissions.write) {
        return sendJson(403, { error: 'Local Bridge write permission is disabled.' });
      }
      const body = await readJsonBody().catch(() => ({}));
      const rawDocs = Array.isArray(body?.documents) ? body.documents : [];
      const sanitizedDocs: JotDocument[] = [];
      for (const d of rawDocs.slice(0, 1000)) {
        const resDoc = validateAndSanitizeDocument(d);
        if (resDoc.valid && resDoc.value) sanitizedDocs.push(resDoc.value);
      }
      bridgeWorkspaceCache = {
        revision: bridgeWorkspaceCache.revision + 1,
        updatedAt: new Date().toISOString(),
        activeDocumentId:
          typeof body?.activeDocumentId === 'string'
            ? body.activeDocumentId
            : bridgeWorkspaceCache.activeDocumentId,
        workspaces: Array.isArray(body?.workspaces) ? body.workspaces : bridgeWorkspaceCache.workspaces,
        documents: sanitizedDocs,
      };
      saveBridgeWorkspaceCache();
      return sendJson(200, {
        ok: true,
        revision: bridgeWorkspaceCache.revision,
        documentCount: sanitizedDocs.filter((d) => !d.isDeleted).length,
      });
    }

    if (pathname === '/bridge/workspace/mutate' && req.method === 'POST') {
      if (!state.permissions.write) {
        return sendJson(403, { error: 'Local Bridge write permission is disabled.' });
      }
      const body = await readJsonBody().catch(() => ({}));
      const actionType = String(body?.action || '').trim() as WorkspaceToolActionType;
      const currentDoc =
        bridgeWorkspaceCache.documents.find((d) => !d.isDeleted && d.id === bridgeWorkspaceCache.activeDocumentId) ||
        bridgeWorkspaceCache.documents.find((d) => !d.isDeleted);
      const snapshot: WorkspaceSnapshot = {
        currentDocument: currentDoc,
        allDocs: bridgeWorkspaceCache.documents,
        workspaces: bridgeWorkspaceCache.workspaces,
        activeWorkspaceId: currentDoc?.workspaceId || bridgeWorkspaceCache.workspaces[0]?.id,
      };
      const result = applyWorkspaceWriteAction(snapshot, {
        id: `bridge-mut-${Date.now()}`,
        kind: 'write',
        type: actionType,
        label: actionType,
        summary: String(body?.actor || 'Local Bridge Agent'),
        payload: body,
      });
      if (!result.applied) {
        return sendJson(400, { ok: false, error: result.message, revision: bridgeWorkspaceCache.revision });
      }
      bridgeWorkspaceCache = {
        revision: bridgeWorkspaceCache.revision + 1,
        updatedAt: new Date().toISOString(),
        activeDocumentId: result.activeDocumentId || bridgeWorkspaceCache.activeDocumentId,
        workspaces: result.workspaces,
        documents: result.documents,
      };
      saveBridgeWorkspaceCache();
      return sendJson(200, {
        ok: true,
        revision: bridgeWorkspaceCache.revision,
        message: result.message,
        document: result.mutatedDoc,
        markdown: result.mutatedDoc ? exportDocumentToMarkdown(result.mutatedDoc) : undefined,
      });
    }

    if (pathname === '/bridge/workspace/mcp' && req.method === 'POST') {
      if (!state.permissions.read) {
        return sendJson(403, { error: 'Local Bridge read permission is disabled.' });
      }
      const rpc = await readJsonBody().catch(() => ({}));
      const rpcId = rpc?.id ?? null;
      if (rpc?.jsonrpc !== '2.0' || typeof rpc?.method !== 'string') {
        return sendJson(400, { jsonrpc: '2.0', id: rpcId, error: { code: -32600, message: 'Invalid JSON-RPC 2.0 request.' } });
      }
      if (rpc.method === 'initialize') {
        return sendJson(200, {
          jsonrpc: '2.0',
          id: rpcId,
          result: {
            protocolVersion: '2024-11-05',
            capabilities: { tools: {} },
            serverInfo: { name: 'jottinglabs-bridge-workspace-sync', version: '1.0.0' },
          },
        });
      }
      if (rpc.method === 'tools/list') {
        return sendJson(200, {
          jsonrpc: '2.0',
          id: rpcId,
          result: {
            tools: [
              { name: 'workspace_list_docs', description: 'List cached local bridge workspace.sync docs', inputSchema: { type: 'object', properties: {} } },
              { name: 'workspace_read_doc', description: 'Read a doc from local bridge workspace.sync', inputSchema: { type: 'object', properties: { docIdOrTitle: { type: 'string' } } } },
              { name: 'workspace_apply_action', description: 'Mutate local bridge workspace.sync', inputSchema: { type: 'object', properties: { action: { type: 'string' } }, required: ['action'] } },
            ],
          },
        });
      }
      if (rpc.method === 'tools/call') {
        const toolName = String(rpc.params?.name || '');
        const args = (rpc.params?.arguments || {}) as Record<string, unknown>;
        const currentDoc =
          bridgeWorkspaceCache.documents.find((d) => !d.isDeleted && d.id === bridgeWorkspaceCache.activeDocumentId) ||
          bridgeWorkspaceCache.documents.find((d) => !d.isDeleted);
        const snap: WorkspaceSnapshot = {
          currentDocument: currentDoc,
          allDocs: bridgeWorkspaceCache.documents,
          workspaces: bridgeWorkspaceCache.workspaces,
          activeWorkspaceId: currentDoc?.workspaceId || bridgeWorkspaceCache.workspaces[0]?.id,
        };
        if (toolName === 'workspace_list_docs') {
          const text = executeWorkspaceReadTool({ id: 'b-list', kind: 'read', type: 'list_documents', label: 'List', summary: 'List', payload: args }, snap);
          return sendJson(200, { jsonrpc: '2.0', id: rpcId, result: { content: [{ type: 'text', text }] } });
        }
        if (toolName === 'workspace_read_doc') {
          const text = executeWorkspaceReadTool({ id: 'b-read', kind: 'read', type: 'read_document', label: 'Read', summary: 'Read', payload: args }, snap);
          return sendJson(200, { jsonrpc: '2.0', id: rpcId, result: { content: [{ type: 'text', text }] } });
        }
        if (toolName === 'workspace_apply_action') {
          if (!state.permissions.write) {
            return sendJson(200, { jsonrpc: '2.0', id: rpcId, result: { isError: true, content: [{ type: 'text', text: 'Write permission disabled in Local Bridge.' }] } });
          }
          const actionType = String(args.action || '').trim() as WorkspaceToolActionType;
          const resMut = applyWorkspaceWriteAction(snap, {
            id: `bmcp-${Date.now()}`,
            kind: 'write',
            type: actionType,
            label: actionType,
            summary: 'Local Bridge MCP',
            payload: args,
          });
          if (!resMut.applied) {
            return sendJson(200, { jsonrpc: '2.0', id: rpcId, result: { isError: true, content: [{ type: 'text', text: resMut.message }] } });
          }
          bridgeWorkspaceCache = {
            revision: bridgeWorkspaceCache.revision + 1,
            updatedAt: new Date().toISOString(),
            activeDocumentId: resultDocId(resMut, bridgeWorkspaceCache.activeDocumentId),
            workspaces: resMut.workspaces,
            documents: resMut.documents,
          };
          saveBridgeWorkspaceCache();
          return sendJson(200, {
            jsonrpc: '2.0',
            id: rpcId,
            result: { content: [{ type: 'text', text: JSON.stringify({ ok: true, revision: bridgeWorkspaceCache.revision, message: resMut.message, docId: resMut.mutatedDoc?.id }) }] },
          });
        }
      }
      return sendJson(200, { jsonrpc: '2.0', id: rpcId, error: { code: -32601, message: 'Unsupported MCP method.' } });
    }

    return sendJson(404, { error: `Unknown Local Bridge endpoint: ${pathname}` });
  });

  function resultDocId(resMut: { activeDocumentId?: string }, fallback?: string): string | undefined {
    return resMut.activeDocumentId || fallback;
  }

  return {
    server,
    start: () =>
      new Promise<{ host: string; port: number }>((resolve) => {
        server.listen(port, host, () => {
          console.log(`[JottingLabs Bridge] Loopback daemon listening on http://${host}:${port}`);
          resolve({ host, port });
        });
      }),
    stop: () =>
      new Promise<void>((resolve) => {
        server.close(() => resolve());
      }),
  };
}

// Execute standalone if invoked directly (`npx tsx bridge/localBridgeServer.ts`)
const entry = process.argv[1] || '';
if (entry.endsWith('localBridgeServer.ts') || entry.endsWith('localBridgeServer.js')) {
  const portArg = process.env.JOTTINGLABS_BRIDGE_PORT ? Number(process.env.JOTTINGLABS_BRIDGE_PORT) : DEFAULT_BRIDGE_PORT;
  const bridge = createLocalBridgeServer({ port: portArg });
  void bridge.start();
}
