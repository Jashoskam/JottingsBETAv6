import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { getRunnerWorker, nativeLanguage, normalizeWorkerResult, runnerFailure, readBoundedJson, isPrivilegedSupabaseKey } from '../src/server/productionRuntime.ts';
import { stateDirectory } from '../src/server/stateDirectory.ts';
import vault from '../electron/vault-security.cjs';

test('production runner requires an authenticated HTTPS worker', () => {
  const env = { NODE_ENV: 'production', CODE_RUNNER_SANDBOX_TOKEN: 'long-token-for-test' };
  for (const url of ['', 'bad', 'http://worker.example', 'https://u:p@worker.example', 'https://worker.example/?q=1', 'https://worker.example/#frag']) {
    assert.equal(getRunnerWorker({ ...env, CODE_RUNNER_SANDBOX_URL: url }), null);
  }
  assert.equal(getRunnerWorker({ ...env, CODE_RUNNER_SANDBOX_URL: 'https://worker.example', CODE_RUNNER_SANDBOX_TOKEN: 'short' }), null);
  assert.deepEqual(getRunnerWorker({ ...env, CODE_RUNNER_SANDBOX_URL: 'https://worker.example/' }), { url: 'https://worker.example', token: env.CODE_RUNNER_SANDBOX_TOKEN });
});

test('development can use an explicit local worker', () => {
  assert.deepEqual(getRunnerWorker({ NODE_ENV: 'development', CODE_RUNNER_SANDBOX_URL: 'http://127.0.0.1:8000/' }), { url: 'http://127.0.0.1:8000', token: '' });
});

test('only real implemented languages are admitted', () => {
  for (const name of ['C', 'cpp', 'C++', 'python', 'JS']) assert.equal(nativeLanguage(name), true);
  for (const name of ['rust', 'go', 'cuda', '', null, {}]) assert.equal(nativeLanguage(name), false);
  assert.equal(runnerFailure('Unavailable').exitCode, 1);
});

test('worker responses cannot default to fake success', () => {
  for (const value of [null, {}, { stdout: '', stderr: '' }, { stdout: '', stderr: '', exitCode: '0' }]) assert.throws(() => normalizeWorkerResult(value, 20, 'python'));
  assert.equal(normalizeWorkerResult({ stdout: 'hi', stderr: '', exitCode: 0 }, 20, 'python').status, 'success');
  assert.equal(normalizeWorkerResult({ stdout: '', stderr: 'error', exitCode: 2 }, 20, 'python').status, 'error');
});

test('upstream JSON is size limited and validated', async () => {
  assert.deepEqual(await readBoundedJson(new Response('{"ok":true}'), 32), { ok: true });
  await assert.rejects(readBoundedJson(new Response('a'.repeat(100)), 32), /size limit/);
  await assert.rejects(readBoundedJson(new Response('not-json')));
});

test('privileged Supabase keys cannot be exposed as publishable keys', () => {
  const jwt = role => 'header.' + Buffer.from(JSON.stringify({ role })).toString('base64url') + '.signature';
  assert.equal(isPrivilegedSupabaseKey('sb_secret_example'), true);
  assert.equal(isPrivilegedSupabaseKey(jwt('service_role')), true);
  assert.equal(isPrivilegedSupabaseKey(jwt('anon')), false);
  assert.equal(isPrivilegedSupabaseKey('sb_publishable_example'), false);
});

test('state directory honors the mounted state root', () => {
  const before = process.env.JOTTINGS_STATE_DIR;
  try {
    process.env.JOTTINGS_STATE_DIR = '/tmp/jottings-state';
    assert.equal(stateDirectory('.jottinglabs-admin'), '/tmp/jottings-state/.jottinglabs-admin');
  } finally {
    if (before === undefined) delete process.env.JOTTINGS_STATE_DIR;
    else process.env.JOTTINGS_STATE_DIR = before;
  }
});

test('vault path rejects traversal, sibling folders, and symlinks', () => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'jottings-test-'));
  try {
    const root = path.join(temp, 'vault');
    const sibling = path.join(temp, 'vault-other');
    fs.mkdirSync(root);
    fs.mkdirSync(sibling);
    fs.symlinkSync(sibling, path.join(root, 'link'), 'dir');
    assert.equal(vault.resolveSafeVaultPath(root, 'notes/new.md'), path.join(fs.realpathSync(root), 'notes/new.md'));
    assert.throws(() => vault.resolveSafeVaultPath(root, '../vault-other/file.md'));
    assert.throws(() => vault.resolveSafeVaultPath(root, 'link/file.md'));
    assert.throws(() => vault.resolveSafeVaultPath(root, '.'));
    assert.throws(() => vault.resolveAuthorizedVault(root, sibling));
    assert.equal(vault.resolveAuthorizedVault(root, root), fs.realpathSync(root));
  } finally { fs.rmSync(temp, { recursive: true, force: true }); }
});

import { isPublicIpv4, parsePublicUrl, resolvePublicEndpoint, selectProviderKey } from '../src/server/publicHttp.ts';
import { isHostedStudioOwner, canonicalWorkspaceOwner, memberCanReadWorkspace } from '../src/server/productionRuntime.ts';

test('public transport denies private, ambiguous and transition addresses', () => {
  for (const ip of ['127.0.0.1','10.4.0.1','169.254.169.254','100.64.1.1','192.168.0.1','198.19.0.1','203.0.113.1','::1','::ffff:127.0.0.1','2606:4700:4700::1111']) {
    assert.equal(isPublicIpv4(ip), false, ip);
  }
  assert.equal(isPublicIpv4('8.8.8.8'), true);
  for (const url of ['https://127.1/','https://2130706433/','https://user:pass@example.com/','https://localhost./','https://metadata.google.internal/','https://example.com:8080/','http://example.com/']) {
    assert.throws(() => parsePublicUrl(url), undefined, url);
  }
  assert.equal(parsePublicUrl('https://example.com/hook').hostname, 'example.com');
});

test('DNS resolution fails closed for mixed or private records', async () => {
  const addr = address => ({ address, family: 4 });
  await assert.rejects(resolvePublicEndpoint('https://example.com', { resolver: async () => [addr('8.8.8.8'), addr('10.0.0.1')] }), /Blocked/);
  await assert.rejects(resolvePublicEndpoint('https://example.com', { resolver: async () => [] }), /Blocked/);
  const record = await resolvePublicEndpoint('https://example.com', { resolver: async () => [addr('8.8.8.8')] });
  assert.deepEqual(record.addresses, ['8.8.8.8']);
});

test('configured server provider secrets never go to custom endpoints', () => {
  assert.equal(selectProviderKey('https://api.openai.com/v1','https://api.openai.com', undefined,'server-secret'), 'server-secret');
  assert.equal(selectProviderKey('https://api.openai.com.evil.example/v1','https://api.openai.com',undefined,'server-secret'), '');
  assert.equal(selectProviderKey('https://other.example/v1','https://api.openai.com','user-key','server-secret'), 'user-key');
});

test('hosted shared Studio is restricted to a configured verified user ID', () => {
  assert.equal(isHostedStudioOwner('any', { NODE_ENV: 'production' }), false);
  assert.equal(isHostedStudioOwner('other', { NODE_ENV: 'production', STUDIO_OWNER_USER_ID: 'owner' }), false);
  assert.equal(isHostedStudioOwner('owner', { NODE_ENV: 'production', STUDIO_OWNER_USER_ID: 'owner' }), true);
  assert.equal(isHostedStudioOwner('any', { NODE_ENV: 'development' }), true);
});

test('membership must be active, issued by the actual owner and match bound user identity', () => {
  assert.equal(canonicalWorkspaceOwner({ auth_user_id: 'real', user_id: 'legacy' }), 'real');
  assert.equal(canonicalWorkspaceOwner({ user_id: 'legacy' }), 'legacy');
  const member = { owner_id: 'real', user_id: 'member', invited_email: 'other@example.com', status: 'active' };
  assert.equal(memberCanReadWorkspace(member, 'real', 'member'), true);
  assert.equal(memberCanReadWorkspace(member, 'real', 'other', 'other@example.com'), false);
  assert.equal(memberCanReadWorkspace({ ...member, owner_id: 'forged' }, 'real', 'member'), false);
  assert.equal(memberCanReadWorkspace({ ...member, status: 'pending' }, 'real', 'member'), false);
  assert.equal(memberCanReadWorkspace({ ...member, user_id: null }, 'real', 'other', 'OTHER@example.com'), true);
});

import { checkDeployment } from './deployment-preflight.mjs';
test('configuration preflight fails closed without credentials and never emits their values', () => {
  const checks = checkDeployment({ NODE_ENV: 'production', VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_secret_bad' });
  assert.equal(checks.find(c => c.name === 'Public Supabase credentials').status, 'fail');
  assert.equal(checks.find(c => c.name === 'Durable state configuration').status, 'warn');
  assert.equal(checks.find(c => c.name === 'Distributed Redis').status, 'warn');
  assert.equal(checks.find(c => c.name === 'Studio owner').status, 'warn');
  assert.ok(!JSON.stringify(checks).includes('sb_secret_bad'));
});

import { assertProductionState } from '../src/server/stateIntegrity.ts';
import { backupState, verifyStateBackup } from './backup-state.mjs';
test('a corrupt persisted store blocks startup instead of being silently replaced', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(),'jottings-state-'));
  try {
    assert.doesNotThrow(() => assertProductionState(root));
    const dir = path.join(root,'.jottinglabs-agent');
    fs.mkdirSync(dir);
    const target = path.join(dir,'studio-store.json');
    fs.writeFileSync(target,'not JSON');
    assert.throws(() => assertProductionState(root), /State integrity/);
    assert.equal(fs.readFileSync(target,'utf8'),'not JSON');
    fs.writeFileSync(target,JSON.stringify({ projects: [], brandKits: [] }));
    assert.doesNotThrow(() => assertProductionState(root));
  } finally { fs.rmSync(root,{recursive:true,force:true}); }
});

test('offline state backup omits secrets outside the stores and detects tampering', () => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(),'jottings-backup-test-'));
  try {
    const source = path.join(temp,'state');
    const target = path.join(temp,'backup');
    fs.mkdirSync(path.join(source,'.jottinglabs-agent'), {recursive:true});
    fs.writeFileSync(path.join(source,'.env'),'NEVER_COPY=this');
    fs.writeFileSync(path.join(source,'.jottinglabs-agent','runs.json'),'[]');
    assert.equal(backupState(source,target),1);
    assert.equal(verifyStateBackup(target),1);
    assert.equal(fs.existsSync(path.join(target,'.env')),false);
    assert.throws(() => backupState(source,target),/already exists/);
    fs.writeFileSync(path.join(target,'.jottinglabs-agent','runs.json'),'[1]');
    assert.throws(() => verifyStateBackup(target),/integrity/);
  } finally { fs.rmSync(temp,{recursive:true,force:true}); }
});

import { redisConfig, redisKey, redisCommand, incrementWindow, cachedAggregate } from '../src/server/redisCache.ts';
test('Redis REST config rejects insecure endpoints and keys hide raw identities', () => {
  assert.equal(redisConfig({ REDIS_REST_URL: 'http://redis.test', REDIS_REST_TOKEN: 'secret' }), null);
  assert.equal(redisConfig({ REDIS_REST_URL: 'https://user@redis.test', REDIS_REST_TOKEN: 'secret' }), null);
  assert.deepEqual(redisConfig({ REDIS_REST_URL: 'https://redis.test', REDIS_REST_TOKEN: 'secret' }), { url: 'https://redis.test', token: 'secret' });
  assert.notEqual(redisKey('usage', 'user-a'), redisKey('usage', 'user-b'));
  assert.notEqual(redisKey('usage', 'user-a'), redisKey('rate', 'user-a'));
  assert.ok(!redisKey('usage', 'my-email@example.test').includes('@'));
});

test('Redis increment uses atomic Lua with expiry and refuses malformed results', async () => {
  const result = await incrementWindow('hashed-counter', 60_000, async command => {
    assert.equal(command[0], 'EVAL');
    assert.match(command[1], /INCR/);
    assert.match(command[1], /PEXPIRE/);
    assert.deepEqual(command.slice(2), [1, 'hashed-counter', 60_000]);
    return [2, 50000];
  });
  assert.equal(result.totalHits, 2);
  assert.ok(result.resetTime.getTime() > Date.now());
  for (const bad of [null, [0, 500], [2, -1], ['2', 60]]) await assert.rejects(incrementWindow('key', 1000, async () => bad));
});

test('Redis REST keeps credentials in authorization and blocks redirects', async () => {
  const config = { url: 'https://redis.test', token: 'test-token' };
  assert.equal(await redisCommand(['PING'], config, async (url, init) => {
    assert.equal(url, config.url);
    assert.equal(init.headers.Authorization, 'Bearer test-token');
    assert.equal(init.redirect, 'error');
    assert.deepEqual(JSON.parse(init.body), ['PING']);
    return new Response('{"result":"PONG"}');
  }), 'PONG');
  await assert.rejects(redisCommand(['PING'], config, async () => new Response('{"error":"no"}')), /command failed/);
});

test('concurrent cache misses for the same user coalesce into one load', async () => {
  let reads = 0;
  const load = async () => { reads++; await new Promise(r => setTimeout(r, 10)); return { documentsCount: 7 }; };
  const results = await Promise.all(Array.from({length: 10}, () => cachedAggregate('test:aggregate', 30, load)));
  assert.equal(reads, 1);
  assert.deepEqual(results[0], { documentsCount: 7 });
});

import { createResourceBudget } from '../src/server/resourceBudget.ts';
import desktopOrigin from '../electron/app-origin.cjs';
test('resource admission enforces daily and concurrent ceilings, handles midnight and double release', () => {
  let now = 0;
  const budget = createResourceBudget(2, 1, () => now);
  const first = budget.acquire();
  assert.ok(first);
  assert.equal(budget.acquire(), null);
  first.release(); first.release();
  const second = budget.acquire();
  assert.ok(second);
  second.release();
  assert.equal(budget.acquire(), null);
  now = 86_400_000;
  assert.ok(budget.acquire());
  assert.equal(budget.snapshot().active, 1);
  assert.equal(createResourceBudget(0, 1).acquire(), null);
});

test('desktop origin stays fixed and refuses untrusted schemes, ports and credentials', () => {
  assert.equal(desktopOrigin.frameOrigin('jottings://app/note'), 'jottings://app');
  for (const url of ['jottings://evil', 'jottings://app:123', 'jottings://u@app']) assert.equal(desktopOrigin.frameOrigin(url), null);
  assert.equal(desktopOrigin.apiOrigin('https://api.example.test'), 'https://api.example.test');
  for (const url of ['http://api.example.test', 'https://u:p@api.example.test', 'https://api.example.test/other']) assert.equal(desktopOrigin.apiOrigin(url), null);
});

test('desktop static routing never falls back to HTML for missing API routes/assets and blocks symlink escape', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'jottings-shell-'));
  try {
    fs.writeFileSync(path.join(root, 'index.html'), 'shell');
    fs.symlinkSync('/etc/passwd', path.join(root, 'escape'));
    assert.equal(await desktopOrigin.staticFile(root, '/workspace', true), fs.realpathSync(path.join(root, 'index.html')));
    assert.equal(await desktopOrigin.staticFile(root, '/api/health', true), null);
    assert.equal(await desktopOrigin.staticFile(root, '/missing.js', true), null);
    assert.equal(await desktopOrigin.staticFile(root, '/escape', true), null);
    assert.equal(await desktopOrigin.staticFile(root, '/%2e%2e/secret', true), null);
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

import { validBillingSignature } from '../src/server/billing.ts';
import { createHmac } from 'node:crypto';
test('billing webhook verifies original bytes and rejects changed payloads', () => {
  const body = Buffer.from('{"event":"subscription.charged"}');
  const signature = createHmac('sha256','test-secret').update(body).digest('hex');
  assert.ok(validBillingSignature(body, signature, 'test-secret'));
  assert.equal(validBillingSignature(Buffer.from('{}'), signature, 'test-secret'), false);
  assert.equal(validBillingSignature(body, signature, ''), false);
  assert.equal(validBillingSignature(body, 'bad', 'test-secret'), false);
});
