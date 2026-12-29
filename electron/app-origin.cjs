const path = require('node:path');
const fs = require('node:fs/promises');
const { isInside } = require('./vault-security.cjs');
const APP_ORIGIN = 'jottings://app';

function frameOrigin(value) {
  try {
    const url = new URL(value);
    if (url.protocol === 'jottings:') {
      return url.hostname === 'app' && !url.port && !url.username && !url.password ? APP_ORIGIN : null;
    }
    return url.origin;
  } catch { return null; }
}

function apiOrigin(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password && url.pathname === '/' && !url.search && !url.hash ? url.origin : null;
  } catch { return null; }
}

async function staticFile(dist, pathname, navigation) {
  const decoded = decodeURIComponent(pathname);
  if (decoded.includes('\\') || decoded.includes('\0') || decoded.split('/').includes('..')) return null;
  const root = await fs.realpath(dist);
  const relative = decoded.replace(/^\/+/, '') || 'index.html';
  let candidate = path.resolve(root, relative);
  if (!isInside(root, candidate) || /\.cjs(?:\.map)?$/i.test(candidate)) return null;
  try {
    candidate = await fs.realpath(candidate);
    if (!isInside(root, candidate)) return null;
    if ((await fs.stat(candidate)).isFile()) return candidate;
  } catch {}
  if (!navigation || path.extname(relative) || /^(?:api|sdk)(?:\/|$)/i.test(relative)) return null;
  const index = await fs.realpath(path.join(root, 'index.html'));
  return isInside(root, index) ? index : null;
}

module.exports = { APP_ORIGIN, frameOrigin, apiOrigin, staticFile };
