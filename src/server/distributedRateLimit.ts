import rateLimit, { type Options, type Store } from 'express-rate-limit';
import type { RequestHandler } from 'express';
import { incrementWindow, redisCommand, redisConfig, redisKey } from './redisCache';

class RedisRateStore implements Store {
  localKeys = false;
  prefix: string;
  private windowMs = 60_000;
  constructor(namespace: string) { this.prefix = namespace; }
  init(options: Options) { this.windowMs = options.windowMs; }
  increment(key: string) { return incrementWindow(redisKey('limit:' + this.prefix, key), this.windowMs); }
  async decrement(key: string) {
    await redisCommand(['EVAL', "local n=tonumber(redis.call('GET',KEYS[1]) or '0'); if n>0 then redis.call('DECR',KEYS[1]) end; return 0", 1, redisKey('limit:' + this.prefix, key)]);
  }
  async resetKey(key: string) { await redisCommand(['DEL', redisKey('limit:' + this.prefix, key)]); }
}

let warnedMissing = false;
export function distributedRateLimit(namespace: string, options: Partial<Options>): RequestHandler {
  const store = redisConfig() ? new RedisRateStore(namespace) : undefined;
  const limiter = rateLimit({ ...options, ...(store ? { store, passOnStoreError: false } : {}) });
  if (!store && process.env.NODE_ENV === 'production' && !warnedMissing) {
    warnedMissing = true;
    console.warn('[rate-limit] Redis is not configured; in-memory limits apply to this process only. Keep one replica.');
  }
  return (req, res, next) => limiter(req, res, error => {
    if (error) { res.status(503).json({ error: 'Rate limiter temporarily unavailable. Retry shortly.' }); return; }
    next();
  });
}
