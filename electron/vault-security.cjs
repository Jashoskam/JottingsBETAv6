const fs = require('node:fs');
const path = require('node:path');

function isInside(root, target) {
  const relative = path.relative(root, target);
  return relative !== '' && relative !== '..' && !relative.startsWith('..' + path.sep) && !path.isAbsolute(relative);
}

/** Reject paths outside the selected vault, including paths through pre-existing symlinks. */
function resolveSafeVaultPath(vaultRoot, relativePath) {
  if (typeof vaultRoot !== 'string' || typeof relativePath !== 'string' ||
      !relativePath || path.isAbsolute(relativePath) || relativePath.includes('\0')) {
    throw new Error('Relative path required inside vault directory.');
  }
  const root = fs.realpathSync(vaultRoot);
  const target = path.resolve(root, relativePath);
  if (!isInside(root, target)) throw new Error('Path traversal attempt blocked.');
  let current = root;
  for (const component of path.relative(root, target).split(path.sep)) {
    current = path.join(current, component);
    try {
      if (fs.lstatSync(current).isSymbolicLink()) throw new Error('Symbolic links are not allowed in vault paths.');
    } catch (err) {
      if (err.code !== 'ENOENT') throw err;
    }
  }
  return target;
}

function resolveAuthorizedVault(savedRoot, requestedRoot) {
  if (typeof savedRoot !== 'string' || typeof requestedRoot !== 'string') throw new Error('Choose a vault folder first.');
  const root = fs.realpathSync(savedRoot);
  if (fs.realpathSync(requestedRoot) !== root) throw new Error('Access to an unselected vault is not allowed.');
  return root;
}

module.exports = { isInside, resolveSafeVaultPath, resolveAuthorizedVault };
