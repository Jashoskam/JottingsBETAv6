import fs from "fs";
import { getRunnerWorker } from "./productionRuntime";
import os from "os";
import path from "path";
import { spawnSync } from "child_process";
import type { ChildProcess } from "child_process";

export interface SandboxResourceLimits {
  /** Max CPU seconds enforced by OS kernel (RLIMIT_CPU). Default: 12s */
  cpuSeconds?: number;
  /** Max single file size written in bytes (RLIMIT_FSIZE). Default: 8 MB */
  maxFileSizeBytes?: number;
  /** Max open file descriptors (RLIMIT_NOFILE). Default: 64 */
  maxOpenFiles?: number;
  /** Disable core dumps (RLIMIT_CORE=0). Default: true */
  disableCoreDumps?: boolean;
  /** Max stack size in bytes (RLIMIT_STACK). Optional */
  maxStackBytes?: number;
  /** Run inside a disconnected Linux network namespace (`unshare --net`) when supported */
  isolateNetwork?: boolean;
  /** Drop privileges to unprivileged `nobody` (65534:65534) with `--no-new-privs` when supported */
  dropPrivileges?: boolean;
}

export interface ResolvedSpawnSpec {
  command: string;
  args: string[];
  sandboxedWithPrlimit: boolean;
  isolatedNetwork?: boolean;
  droppedPrivileges?: boolean;
}

export interface SandboxCapabilities {
  platform: NodeJS.Platform;
  prlimitPath: string | null;
  unsharePath: string | null;
  setprivPath: string | null;
  networkNamespaceIsolation: boolean;
  privilegeDropIsolation: boolean;
  remoteSandboxConfigured: boolean;
  sandboxUid: number;
  sandboxGid: number;
}

const PRLIMIT_PATHS = ["/usr/bin/prlimit", "/bin/prlimit"];
const UNSHARE_PATHS = ["/usr/bin/unshare", "/bin/unshare"];
const SETPRIV_PATHS = ["/usr/bin/setpriv", "/bin/setpriv"];
export const SANDBOX_NOBODY_UID = 65534;
export const SANDBOX_NOBODY_GID = 65534;

let cachedPrlimitPath: string | null | undefined;
let cachedCapabilities: SandboxCapabilities | null = null;

function findExecutable(candidates: string[]): string | null {
  if (process.platform !== "linux") return null;
  for (const candidate of candidates) {
    try {
      fs.accessSync(candidate, fs.constants.X_OK);
      return candidate;
    } catch {
      // Try next candidate
    }
  }
  return null;
}

export function detectPrlimitBinary(): string | null {
  if (cachedPrlimitPath !== undefined) return cachedPrlimitPath;
  cachedPrlimitPath = findExecutable(PRLIMIT_PATHS);
  return cachedPrlimitPath;
}

/**
 * Probes OS kernel isolation capabilities once and caches the result:
 * - `prlimit` for CPU / file-size / FD / core-dump limits
 * - `unshare --net` for zero-network namespace isolation (blocks metadata IP, localhost, internet)
 * - `setpriv` for dropping from root to uid/gid 65534 (nobody) + PR_SET_NO_NEW_PRIVS
 */
export function detectSandboxCapabilities(): SandboxCapabilities {
  if (cachedCapabilities) {
    return {
      ...cachedCapabilities,
      remoteSandboxConfigured: Boolean(getRunnerWorker()),
    };
  }

  const prlimitPath = detectPrlimitBinary();
  const unsharePath = findExecutable(UNSHARE_PATHS);
  const setprivPath = findExecutable(SETPRIV_PATHS);

  let networkNamespaceIsolation = false;
  if (unsharePath) {
    try {
      const probe = spawnSync(unsharePath, ["--net", "--", "/bin/true"], {
        timeout: 2000,
        stdio: "ignore",
      });
      networkNamespaceIsolation = probe.status === 0;
    } catch {
      networkNamespaceIsolation = false;
    }
  }

  let privilegeDropIsolation = false;
  const isRoot = typeof process.getuid === "function" && process.getuid() === 0;
  if (isRoot && setprivPath) {
    try {
      const probe = spawnSync(
        setprivPath,
        [
          `--reuid=${SANDBOX_NOBODY_UID}`,
          `--regid=${SANDBOX_NOBODY_GID}`,
          "--clear-groups",
          "--no-new-privs",
          "--",
          "/bin/true",
        ],
        {
          timeout: 2000,
          stdio: "ignore",
        }
      );
      privilegeDropIsolation = probe.status === 0;
    } catch {
      privilegeDropIsolation = false;
    }
  }

  cachedCapabilities = {
    platform: process.platform,
    prlimitPath,
    unsharePath,
    setprivPath,
    networkNamespaceIsolation,
    privilegeDropIsolation,
    remoteSandboxConfigured: Boolean(getRunnerWorker()),
    sandboxUid: SANDBOX_NOBODY_UID,
    sandboxGid: SANDBOX_NOBODY_GID,
  };

  return { ...cachedCapabilities };
}

/**
 * Wraps an untrusted child process command with Linux kernel isolation layers:
 * 1. `unshare --net` (optional): removes all network interfaces/routes
 * 2. `prlimit`: enforces RLIMIT_CPU, RLIMIT_FSIZE, RLIMIT_NOFILE, RLIMIT_CORE=0
 * 3. `setpriv` (optional): drops to unprivileged nobody (65534:65534) with --no-new-privs
 */
export function buildSandboxedSpawnCommand(
  command: string,
  args: string[],
  limits: SandboxResourceLimits = {},
  prlimitOverride?: string | null
): ResolvedSpawnSpec {
  const prlimitBin = prlimitOverride !== undefined ? prlimitOverride : detectPrlimitBinary();
  const caps =
    limits.isolateNetwork || limits.dropPrivileges ? detectSandboxCapabilities() : null;

  let innerCommand = command;
  let innerArgs = [...args];
  let droppedPrivileges = false;
  let isolatedNetwork = false;
  let sandboxedWithPrlimit = false;

  // Innermost layer: drop privileges to nobody + lock PR_SET_NO_NEW_PRIVS
  if (limits.dropPrivileges && caps?.privilegeDropIsolation && caps.setprivPath) {
    innerArgs = [
      `--reuid=${SANDBOX_NOBODY_UID}`,
      `--regid=${SANDBOX_NOBODY_GID}`,
      "--clear-groups",
      "--no-new-privs",
      "--",
      innerCommand,
      ...innerArgs,
    ];
    innerCommand = caps.setprivPath;
    droppedPrivileges = true;
  }

  // Middle layer: kernel resource limits via prlimit
  if (prlimitBin) {
    const cpuSeconds = Math.max(1, Math.min(60, Math.floor(limits.cpuSeconds ?? 12)));
    const maxFileSizeBytes = Math.max(
      1024 * 64,
      Math.min(64 * 1024 * 1024, Math.floor(limits.maxFileSizeBytes ?? 8 * 1024 * 1024))
    );
    const maxOpenFiles = Math.max(32, Math.min(256, Math.floor(limits.maxOpenFiles ?? 64)));

    const prlimitArgs: string[] = [
      `--cpu=${cpuSeconds}`,
      `--fsize=${maxFileSizeBytes}`,
      `--nofile=${maxOpenFiles}`,
    ];

    if (limits.disableCoreDumps !== false) {
      prlimitArgs.push("--core=0");
    }

    if (typeof limits.maxStackBytes === "number" && limits.maxStackBytes > 0) {
      prlimitArgs.push(`--stack=${Math.floor(limits.maxStackBytes)}`);
    }

    prlimitArgs.push("--", innerCommand, ...innerArgs);
    innerCommand = prlimitBin;
    innerArgs = prlimitArgs;
    sandboxedWithPrlimit = true;
  }

  // Outermost layer: disconnected network namespace via unshare --net
  if (limits.isolateNetwork && caps?.networkNamespaceIsolation && caps.unsharePath) {
    innerArgs = ["--net", "--", innerCommand, ...innerArgs];
    innerCommand = caps.unsharePath;
    isolatedNetwork = true;
  }

  return {
    command: innerCommand,
    args: innerArgs,
    sandboxedWithPrlimit,
    isolatedNetwork,
    droppedPrivileges,
  };
}

/**
 * Creates a strictly isolated temporary execution directory (mode 0700) owned by the
 * sandbox UID/GID when privilege drop is enabled, preventing cross-session inspection.
 */
export async function prepareIsolatedExecDir(prefix: string): Promise<string> {
  const execDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), prefix));
  const caps = detectSandboxCapabilities();
  try {
    await fs.promises.chmod(execDir, 0o700);
    if (caps.privilegeDropIsolation) {
      await fs.promises.chown(execDir, caps.sandboxUid, caps.sandboxGid);
    }
  } catch {
    // Non-fatal on filesystems that disallow chown
  }
  return execDir;
}

/**
 * Writes a source/runtime file inside an isolated execution directory with owner-only
 * permissions matched to the sandbox UID/GID so unprivileged execution succeeds cleanly.
 */
export async function writeIsolatedExecFile(filePath: string, content: string): Promise<void> {
  await fs.promises.writeFile(filePath, content, { encoding: "utf8", mode: 0o600 });
  const caps = detectSandboxCapabilities();
  if (caps.privilegeDropIsolation) {
    try {
      await fs.promises.chown(filePath, caps.sandboxUid, caps.sandboxGid);
    } catch {
      // Non-fatal fallback
    }
  }
}

/**
 * Locks server-side secret files and local state stores to owner-only permissions (0700/0600)
 * on startup so sandboxed `nobody` (65534) child processes receive EACCES on any read attempt.
 */
export function hardenServerSecretPermissions(rootDir: string = process.cwd()): {
  lockedPaths: string[];
} {
  const lockedPaths: string[] = [];
  if (process.platform === "win32") return { lockedPaths };

  const privateDirs = [
    ".jottinglabs-admin",
    ".jottinglabs-canvas-api",
    ".jottinglabs-cms",
    ".jottinglabs-agent",
    ".jottinglabs-profiles",
  ];
  for (const relDir of privateDirs) {
    const absDir = path.join(rootDir, relDir);
    if (fs.existsSync(absDir)) {
      try {
        fs.chmodSync(absDir, 0o700);
        lockedPaths.push(relDir);
        const storeFile = path.join(absDir, "store.json");
        if (fs.existsSync(storeFile)) {
          fs.chmodSync(storeFile, 0o600);
          lockedPaths.push(`${relDir}/store.json`);
        }
      } catch {
        // Ignore if non-owner
      }
    }
  }

  const secretFiles = [
    ".env",
    ".env.local",
    ".env.production",
    ".env.development",
  ];
  for (const relFile of secretFiles) {
    const absFile = path.join(rootDir, relFile);
    if (fs.existsSync(absFile)) {
      try {
        fs.chmodSync(absFile, 0o600);
        lockedPaths.push(relFile);
      } catch {
        // Ignore if non-owner
      }
    }
  }

  return { lockedPaths };
}

/**
 * Produces a strictly allowlisted child environment that strips all server secrets
 * (API keys, database credentials, tokens) before executing user code.
 */
export function buildScrubbedChildEnv(
  cwd?: string,
  extraEnv?: Record<string, string>
): Record<string, string> {
  const safeDir = cwd || os.tmpdir();
  const base: Record<string, string> = {
    PATH: process.env.PATH || "/usr/local/bin:/usr/bin:/bin",
    HOME: safeDir,
    TMPDIR: safeDir,
    LANG: "C.UTF-8",
    NODE_OPTIONS: "--max-old-space-size=64",
    PYTHONUNBUFFERED: "1",
  };
  if (extraEnv) {
    for (const [k, v] of Object.entries(extraEnv)) {
      if (
        !/(GEMINI|SUPABASE|RESEND|SECRET|TOKEN|PASSWORD|PRIVATE|AUTH|ADMIN|SANDBOX_TOKEN|API_KEY)/i.test(k) &&
        typeof v === "string"
      ) {
        base[k] = v;
      }
    }
  }
  return base;
}

/**
 * Terminates a child process and its entire POSIX process group (when spawned with `detached: true`)
 * so forked sub-processes cannot outlive execution timeouts.
 */
export function killProcessTree(
  child: Pick<ChildProcess, "pid" | "kill"> | null | undefined,
  signal: NodeJS.Signals = "SIGTERM"
): void {
  if (!child) return;
  if (process.platform !== "win32" && typeof child.pid === "number" && child.pid > 0) {
    try {
      process.kill(-child.pid, signal);
      return;
    } catch {
      // Fallback to direct kill if process is not a group leader or already exited
    }
  }
  try {
    child.kill(signal);
  } catch {
    // Process already exited
  }
}
