// Shared, side-effect-free policy for hosted execution.
export function getRunnerWorker(env: NodeJS.ProcessEnv = process.env): { url: string; token: string } | null {
  const raw = (env.CODE_RUNNER_SANDBOX_URL || '').trim();
  const token = (env.CODE_RUNNER_SANDBOX_TOKEN || '').trim();
  if (!raw) return null;
  try {
    const url = new URL(raw);
    const production = env.NODE_ENV === 'production';
    if (url.username || url.password || url.search || url.hash) return null;
    if (production ? url.protocol !== 'https:' || token.length < 16 : !['http:', 'https:'].includes(url.protocol)) return null;
    return { url: url.toString().replace(/\/+$/, ''), token };
  } catch {
    return null;
  }
}

export function nativeLanguage(language: unknown): boolean {
  return typeof language === 'string' && ['c', 'cpp', 'c++', 'python', 'py', 'javascript', 'js'].includes(language.trim().toLowerCase());
}

export function runnerFailure(stderr: string, commandLine = '') {
  return { stdout: '', stderr, status: 'error' as const, exitCode: 1, executionTime: '0.00s', diagnostics: [], commandLine, memoryReport: undefined };
}

export function normalizeWorkerResult(payload: unknown, elapsed: number, language: string) {
  if (!payload || typeof payload !== 'object') throw new Error('Invalid sandbox worker response.');
  const result = payload as Record<string, unknown>;
  if (typeof result.stdout !== 'string' || typeof result.stderr !== 'string' ||
    typeof result.exitCode !== 'number' || !Number.isInteger(result.exitCode)) {
    throw new Error('Invalid sandbox worker response.');
  }
  return {
    stdout: result.stdout, stderr: result.stderr, exitCode: result.exitCode,
    status: result.exitCode === 0 ? 'success' : 'error',
    executionTime: typeof result.executionTime === 'string' ? result.executionTime : `${(elapsed / 1000).toFixed(2)}s`,
    diagnostics: Array.isArray(result.diagnostics) ? result.diagnostics : [],
    memoryReport: result.memoryReport,
    commandLine: typeof result.commandLine === 'string' ? result.commandLine : `${language} sandbox-worker`,
  };
}

export async function readBoundedJson(response: Response, maxBytes = 4 * 1024 * 1024): Promise<unknown> {
  const reader = response.body?.getReader();
  if (!reader) throw new Error('Empty upstream response.');
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > maxBytes) throw new Error('Upstream response exceeds size limit.');
      chunks.push(value);
    }
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

/** Never expose Supabase secret keys or legacy service-role JWTs in public configuration. */
export function isPrivilegedSupabaseKey(key: string): boolean {
  const value = key.trim();
  if (value.startsWith('sb_secret_')) return true;
  try {
    const parts = value.split('.');
    if (parts.length !== 3) return false;
    const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
    return ['service_role', 'supabase_admin'].includes(payload?.role);
  } catch {
    return false;
  }
}

/** File-backed Studio is a single-tenant developer workspace until migrated to per-user storage. */
export function isHostedStudioOwner(userId: string | undefined, env: NodeJS.ProcessEnv = process.env): boolean {
  if (env.NODE_ENV !== 'production') return true;
  const designatedUser = (env.STUDIO_OWNER_USER_ID || '').trim();
  return !!userId && !!designatedUser && userId === designatedUser;
}

export function canonicalWorkspaceOwner(row: { auth_user_id?: string | null; user_id?: string | null }): string {
  return row.auth_user_id || row.user_id || '';
}

export function memberCanReadWorkspace(member: {
  owner_id?: string; user_id?: string | null; invited_email?: string; status?: string;
}, ownerId: string, userId: string, email?: string): boolean {
  if (!ownerId || !userId || member.owner_id !== ownerId || member.status !== 'active') return false;
  if (member.user_id) return member.user_id === userId;
  const normalizedEmail = (email || '').trim().toLowerCase();
  return !!normalizedEmail && normalizedEmail === (member.invited_email || '').trim().toLowerCase();
}
