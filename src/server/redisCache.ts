import { createHash } from 'node:crypto';

// Redis REST (Upstash-compatible). No client tokens or workspace content are cached.
export function redisConfig(env = process.env): { url: string; token: string } | null {
  const token = (env.REDIS_REST_TOKEN || '').trim();
  try {
    const url = new URL(env.REDIS_REST_URL || '');
    if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash || url.pathname !== '/' || !token) return null;
    return { url: url.origin, token };
  } catch { return null; }
}
export function redisKey(namespace: string, identity: string): string {
  return 'jottings:v1:' + namespace + ':' + createHash('sha256').update(identity).digest('hex');
}
export async function redisCommand(command: (string | number)[], config = redisConfig(), transport = fetch): Promise<unknown> {
  if (!config) throw new Error('Redis is not configured');
  const response = await transport(config.url, {
    method: 'POST', headers: { Authorization: 'Bearer ' + config.token, 'Content-Type': 'application/json' },
    body: JSON.stringify(command), signal: AbortSignal.timeout(2500), redirect: 'error',
  });
  if (!response.ok) throw new Error('Redis unavailable');
  const body = await response.json();
  if (body.error || !Object.hasOwn(body, 'result')) throw new Error('Redis command failed');
  return body.result;
}
const INCREMENT = "local n=redis.call('INCR',KEYS[1]); if n==1 then redis.call('PEXPIRE',KEYS[1],ARGV[1]) end; return {n,redis.call('PTTL',KEYS[1])}";
export async function incrementWindow(key: string, windowMs: number, command = redisCommand) {
  const result = await command(['EVAL', INCREMENT, 1, key, windowMs]);
  if (!Array.isArray(result) || !Number.isSafeInteger(result[0]) || result[0] < 1 || !Number.isFinite(result[1]) || result[1] < 0) throw new Error('Invalid Redis counter');
  return { totalHits: Number(result[0]), resetTime: new Date(Date.now() + Number(result[1])) };
}
const pending = new Map<string, Promise<unknown>>();
export async function cachedAggregate<T>(key: string, ttlSeconds: number, load: () => Promise<T>): Promise<T> {
  const existing = pending.get(key);
  if (existing) return existing as Promise<T>;
  const task = (async () => {
    if (redisConfig()) {
      try {
        const value = await redisCommand(['GET', key]);
        if (typeof value === 'string') return JSON.parse(value) as T;
      } catch { /* a cache outage must not prevent a fresh database read */ }
    }
    const value = await load();
    if (redisConfig()) {
      try { await redisCommand(['SET', key, JSON.stringify(value), 'EX', ttlSeconds]); } catch {}
    }
    return value;
  })();
  pending.set(key, task);
  try { return await task; } finally { pending.delete(key); }
}
