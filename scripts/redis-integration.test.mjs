// Runs against a disposable Redis service in CI. No production Redis keys touched.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { randomUUID } from 'node:crypto';
import { incrementWindow, redisKey } from '../src/server/redisCache.ts';
const run = promisify(execFile);
const container = process.env.CI_REDIS_CONTAINER;
const command = async args => {
  const { stdout } = await run('docker', ['exec', container, 'redis-cli', '--json', ...args.map(String)]);
  return JSON.parse(stdout);
};
test('real Redis atomically increments across concurrent clients and expires counters', { skip: !container }, async () => {
  const key = redisKey('ci-test', randomUUID());
  try {
    const hits = await Promise.all(Array.from({length: 20}, () => incrementWindow(key, 5000, command)));
    assert.deepEqual(hits.map(h => h.totalHits).sort((a,b)=>a-b), Array.from({length:20},(_,i)=>i+1));
    assert.ok((await command(['PTTL',key])) > 0);
    const shortKey = key + ':expiry';
    await incrementWindow(shortKey, 100, command);
    await new Promise(resolve => setTimeout(resolve, 250));
    assert.equal(await command(['EXISTS',shortKey]), 0);
  } finally { await command(['DEL',key,key + ':expiry']); }
});
