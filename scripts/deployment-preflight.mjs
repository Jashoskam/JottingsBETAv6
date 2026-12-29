import fs from 'node:fs';
import path from 'node:path';
import { isPrivilegedSupabaseKey, getRunnerWorker } from '../src/server/productionRuntime.ts';
import { pathToFileURL } from 'node:url';
import { redisConfig } from '../src/server/redisCache.ts';

export function checkDeployment(env) {
  const checks = [];
  const required = (name, ok, message) => checks.push({ name, status: ok ? 'pass' : 'fail', message });
  const optional = (name, ok, message) => checks.push({ name, status: ok ? 'pass' : 'warn', message });
  const value = key => (env[key] || '').trim();
  const real = text => Boolean(text && !/your[-_ ]|placeholder|example\.com|changeme/i.test(text));
  const origin = text => {
    try { const url = new URL(text); return url.protocol === 'https:' && !url.username && !url.password && !url.search && !url.hash && url.pathname === '/' && real(text); }
    catch { return false; }
  };
  optional('Distributed Redis', origin(value('REDIS_REST_URL')) && Boolean(redisConfig(env)) && real(value('REDIS_REST_TOKEN')), 'Optional: without Redis, use one web process with in-memory rate limits.');
  required('Runtime mode', value('NODE_ENV') === 'production', 'NODE_ENV must be production.');
  required('Supabase URL', origin(value('SUPABASE_URL') || value('VITE_SUPABASE_URL')), 'Supply the real HTTPS project origin.');
  const publishable = value('VITE_SUPABASE_PUBLISHABLE_KEY') || value('VITE_SUPABASE_ANON_KEY');
  required('Public Supabase credentials', real(publishable) && !isPrivilegedSupabaseKey(publishable), 'Supply a publishable/anon key only.');
  const secret = value('SUPABASE_SECRET_KEY') || value('SUPABASE_SERVICE_ROLE_KEY');
  required('Server Supabase credentials', isPrivilegedSupabaseKey(secret), 'A server-only service-role/secret key is needed for public links and privileged server operations.');
  required('Public app origin', origin(value('APP_URL') || value('RENDER_EXTERNAL_URL')), 'Supply the HTTPS production app origin.');
  (value('JOTTINGS_DURABLE_STATE') === 'true' ? required : optional)('Admin signing key', real(value('ADMIN_SESSION_SECRET')) && value('ADMIN_SESSION_SECRET').length >= 32, 'Use a stable random server-only secret of at least 32 characters.');
  (value('JOTTINGS_DURABLE_STATE') === 'true' ? required : optional)('Canvas signing key', real(value('CANVAS_EMBED_SECRET')) && value('CANVAS_EMBED_SECRET').length >= 32, 'Use a separate stable random server-only signing secret.');
  required('Source archive protection', value('ENABLE_SOURCE_DOWNLOAD') !== 'true', 'Keep source archives disabled on the web host.');
  if (value('JOTTINGS_DURABLE_STATE') === 'true') required('Durable state configuration', path.isAbsolute(value('JOTTINGS_STATE_DIR')), 'Configure an absolute writable, persistent mount; the mount itself must be independently verified.');
  else optional('Durable state configuration', false, 'Stateless mode: persistent hosted features disabled.');
  optional('AI integration', real(value('GEMINI_API_KEY')), 'Not configured; AI integration must be tested with a real key.');
  optional('Email integration', real(value('RESEND_API_KEY')), 'Not configured; transactional mail is unavailable.');
  optional('Code worker', Boolean(getRunnerWorker({ ...env, NODE_ENV: 'production' })), 'Not configured; hosted arbitrary code execution remains disabled.');
  optional('Studio owner', /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value('STUDIO_OWNER_USER_ID')), 'Not configured; hosted single-owner Studio remains disabled.');
  return checks;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  if (fs.existsSync('.env') && typeof process.loadEnvFile === 'function') process.loadEnvFile('.env');
  const checks = checkDeployment(process.env);
  for (const check of checks) console.log(`[${check.status.toUpperCase()}] ${check.name}: ${check.status === 'pass' ? 'configured (not connectivity verified)' : check.message}`);
  const failures = checks.filter(c => c.status === 'fail').length;
  console.log(`\n${failures} required configuration check(s) failed. No keys printed, no network requests made.`);
  process.exitCode = failures ? 1 : 0;
}
