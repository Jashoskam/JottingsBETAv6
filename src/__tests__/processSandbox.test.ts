import fs from 'fs';
import os from 'os';
import path from 'path';
import { spawnSync } from 'child_process';
import { describe, it, expect, vi } from 'vitest';
import {
  SANDBOX_NOBODY_GID,
  SANDBOX_NOBODY_UID,
  buildSandboxedSpawnCommand,
  buildScrubbedChildEnv,
  detectSandboxCapabilities,
  hardenServerSecretPermissions,
  killProcessTree,
  prepareIsolatedExecDir,
  writeIsolatedExecFile,
} from '../server/processSandbox';

describe('processSandbox OS resource & kernel isolation', () => {
  it('wraps commands with Linux prlimit resource ceilings when available', () => {
    const spec = buildSandboxedSpawnCommand(
      'python3',
      ['-u', 'main.py'],
      {
        cpuSeconds: 10,
        maxFileSizeBytes: 4 * 1024 * 1024,
        maxOpenFiles: 64,
        disableCoreDumps: true,
      },
      '/usr/bin/prlimit'
    );

    expect(spec.sandboxedWithPrlimit).toBe(true);
    expect(spec.command).toBe('/usr/bin/prlimit');
    expect(spec.args).toEqual([
      '--cpu=10',
      '--fsize=4194304',
      '--nofile=64',
      '--core=0',
      '--',
      'python3',
      '-u',
      'main.py',
    ]);
  });

  it('clamps extreme resource limits to safe upper and lower bounds', () => {
    const spec = buildSandboxedSpawnCommand(
      './a.out',
      [],
      {
        cpuSeconds: 9999,
        maxFileSizeBytes: 999_999_999_999,
        maxOpenFiles: 10000,
      },
      '/usr/bin/prlimit'
    );

    expect(spec.args).toContain('--cpu=60');
    expect(spec.args).toContain(`--fsize=${64 * 1024 * 1024}`);
    expect(spec.args).toContain('--nofile=256');
  });

  it('falls back cleanly when prlimit is unavailable', () => {
    const spec = buildSandboxedSpawnCommand('node', ['script.cjs'], {}, null);
    expect(spec.sandboxedWithPrlimit).toBe(false);
    expect(spec.command).toBe('node');
    expect(spec.args).toEqual(['script.cjs']);
  });

  it('layers unshare --net, prlimit, and setpriv nobody when kernel isolation is requested', () => {
    const caps = detectSandboxCapabilities();
    const spec = buildSandboxedSpawnCommand(
      'python3',
      ['-c', 'print(1)'],
      {
        cpuSeconds: 5,
        isolateNetwork: true,
        dropPrivileges: true,
      },
      caps.prlimitPath
    );

    if (caps.networkNamespaceIsolation) {
      expect(spec.isolatedNetwork).toBe(true);
      expect(spec.command).toBe(caps.unsharePath);
      expect(spec.args[0]).toBe('--net');
    }
    if (caps.privilegeDropIsolation) {
      expect(spec.droppedPrivileges).toBe(true);
      expect(spec.args).toContain(`--reuid=${SANDBOX_NOBODY_UID}`);
      expect(spec.args).toContain(`--regid=${SANDBOX_NOBODY_GID}`);
      expect(spec.args).toContain('--no-new-privs');
    }
  });

  it('strictly scrubs server secrets from child execution environment', () => {
    const env = buildScrubbedChildEnv('/tmp/exec_123', {
      ASAN_OPTIONS: 'detect_leaks=1',
      GEMINI_API_KEY: 'AIza-secret',
      SUPABASE_SECRET_KEY: 'sb-secret',
      AUTH_TOKEN: 'jwt-secret',
      ADMIN_STEP_UP_PIN: '123456',
      CODE_RUNNER_SANDBOX_TOKEN: 'worker-token',
    });

    expect(env.HOME).toBe('/tmp/exec_123');
    expect(env.TMPDIR).toBe('/tmp/exec_123');
    expect(env.ASAN_OPTIONS).toBe('detect_leaks=1');
    expect(env.GEMINI_API_KEY).toBeUndefined();
    expect(env.SUPABASE_SECRET_KEY).toBeUndefined();
    expect(env.AUTH_TOKEN).toBeUndefined();
    expect(env.ADMIN_STEP_UP_PIN).toBeUndefined();
    expect(env.CODE_RUNNER_SANDBOX_TOKEN).toBeUndefined();
  });

  it('locks server secret files and state stores to owner-only permissions (0700/0600)', () => {
    if (process.platform === 'win32') return;
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'jotting_perm_test_'));
    try {
      const adminDir = path.join(tmpRoot, '.jottinglabs-admin');
      fs.mkdirSync(adminDir, { mode: 0o755 });
      const storeFile = path.join(adminDir, 'store.json');
      const envFile = path.join(tmpRoot, '.env');
      fs.writeFileSync(storeFile, '{}', { mode: 0o644 });
      fs.writeFileSync(envFile, 'SECRET=1', { mode: 0o644 });

      const result = hardenServerSecretPermissions(tmpRoot);
      expect(result.lockedPaths).toContain('.jottinglabs-admin');
      expect(result.lockedPaths).toContain('.jottinglabs-admin/store.json');
      expect(result.lockedPaths).toContain('.env');

      expect(fs.statSync(adminDir).mode & 0o777).toBe(0o700);
      expect(fs.statSync(storeFile).mode & 0o777).toBe(0o600);
      expect(fs.statSync(envFile).mode & 0o777).toBe(0o600);
    } finally {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
  });

  it('creates isolated execution directories and files owned by sandbox UID with 0700/0600 modes', async () => {
    if (process.platform === 'win32') return;
    const execDir = await prepareIsolatedExecDir('jotting_iso_test_');
    try {
      const scriptPath = path.join(execDir, 'main.py');
      await writeIsolatedExecFile(scriptPath, 'print("ok")\n');
      const dirStat = fs.statSync(execDir);
      const fileStat = fs.statSync(scriptPath);
      expect(dirStat.mode & 0o777).toBe(0o700);
      expect(fileStat.mode & 0o777).toBe(0o600);

      const caps = detectSandboxCapabilities();
      if (caps.privilegeDropIsolation) {
        expect(dirStat.uid).toBe(SANDBOX_NOBODY_UID);
        expect(fileStat.uid).toBe(SANDBOX_NOBODY_UID);
      }
    } finally {
      await fs.promises.rm(execDir, { recursive: true, force: true });
    }
  });

  it('enforces live network-namespace isolation and nobody file-access denial on Linux', () => {
    const caps = detectSandboxCapabilities();
    if (!caps.networkNamespaceIsolation || !caps.privilegeDropIsolation) return;

    const secretTmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jotting_root_secret_'));
    fs.chmodSync(secretTmpDir, 0o700);
    const secretFile = path.join(secretTmpDir, 'secret.txt');
    fs.writeFileSync(secretFile, 'top-secret', { mode: 0o600 });

    try {
      const pyScript = [
        'import os, socket',
        'uid = os.getuid()',
        's = socket.socket()',
        's.settimeout(0.5)',
        'net = "OPEN"',
        'try:',
        '  s.connect(("127.0.0.1", 3000))',
        'except OSError as e:',
        '  net = f"BLOCKED:{e.errno}"',
        'file_res = "READABLE"',
        'try:',
        `  open(${JSON.stringify(secretFile)}).read()`,
        'except PermissionError:',
        '  file_res = "EACCES"',
        'print(f"{uid}|{net}|{file_res}")',
      ].join('\n');

      const spec = buildSandboxedSpawnCommand('python3', ['-c', pyScript], {
        cpuSeconds: 5,
        isolateNetwork: true,
        dropPrivileges: true,
      });

      const res = spawnSync(spec.command, spec.args, {
        encoding: 'utf8',
        env: buildScrubbedChildEnv(os.tmpdir()),
        timeout: 4000,
      });

      expect(res.status).toBe(0);
      const out = (res.stdout || '').trim();
      expect(out).toContain(`${SANDBOX_NOBODY_UID}|BLOCKED:`);
      expect(out).toContain('|EACCES');
    } finally {
      fs.rmSync(secretTmpDir, { recursive: true, force: true });
    }
  });

  it('terminates child processes safely via killProcessTree without throwing', () => {
    const mockKill = vi.fn();
    expect(() => killProcessTree({ pid: undefined, kill: mockKill }, 'SIGTERM')).not.toThrow();
    expect(mockKill).toHaveBeenCalledWith('SIGTERM');
    expect(() => killProcessTree(null, 'SIGKILL')).not.toThrow();
  });
});
