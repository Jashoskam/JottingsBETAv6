import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { pathToFileURL } from 'node:url';

const allowed = new Set(['.jottinglabs-admin', '.jottinglabs-agent', '.jottinglabs-canvas-api', '.jottinglabs-cms', '.jottinglabs-profiles']);
const digest = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');

function listFiles(root, relative = '') {
  const files = [];
  for (const entry of fs.readdirSync(path.join(root, relative), { withFileTypes: true })) {
    const name = path.join(relative, entry.name);
    if (!relative && !allowed.has(entry.name)) continue;
    if (entry.isSymbolicLink()) throw new Error('Symbolic links are not supported in state backups.');
    if (entry.isDirectory()) files.push(...listFiles(root, name));
    else if (entry.isFile() && !entry.name.endsWith('.tmp')) files.push(name);
  }
  return files.sort();
}

/** Offline only: stop the application before snapshotting. Never copy .env or source code. */
export function backupState(source, destination) {
  const root = fs.realpathSync(source);
  const output = path.resolve(destination);
  if (fs.existsSync(output)) throw new Error('Destination already exists; refusing to overwrite a backup.');
  const parent = fs.realpathSync(path.dirname(output));
  const realOutput = path.join(parent, path.basename(output));
  const relative = path.relative(root, realOutput);
  if (relative === '' || (!relative.startsWith('..' + path.sep) && relative !== '..' && !path.isAbsolute(relative))) throw new Error('Backup destination cannot be inside the state directory.');
  const files = listFiles(root);
  if (!files.length) throw new Error('No persisted state files found.');
  const temp = fs.mkdtempSync(path.join(parent, '.jottings-backup-'));
  try {
    const records = files.map(file => {
      const src = path.join(root, file);
      const dst = path.join(temp, file);
      fs.mkdirSync(path.dirname(dst), { recursive: true, mode: 0o700 });
      fs.copyFileSync(src, dst, fs.constants.COPYFILE_EXCL);
      fs.chmodSync(dst, 0o600);
      const sha256 = digest(dst);
      if (sha256 !== digest(src)) throw new Error('State changed during backup; stop the server and retry.');
      return { file, bytes: fs.statSync(dst).size, sha256 };
    });
    fs.writeFileSync(path.join(temp, 'manifest.json'), JSON.stringify({ version: 1, createdAt: new Date().toISOString(), files: records }, null, 2), { mode: 0o600, flag: 'wx' });
    fs.renameSync(temp, realOutput);
    return records.length;
  } catch (err) {
    fs.rmSync(temp, { recursive: true, force: true });
    throw err;
  }
}

export function verifyStateBackup(directory) {
  const root = fs.realpathSync(directory);
  const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'));
  if (manifest.version !== 1 || !Array.isArray(manifest.files) || !manifest.files.length) throw new Error('Invalid manifest.');
  const files = listFiles(root);
  const expected = new Map(manifest.files.map(record => [record.file, record]));
  if (expected.size !== files.length || manifest.files.length !== files.length) throw new Error('Backup file list mismatch.');
  for (const file of files) {
    const target = path.join(root, file);
    const record = expected.get(file);
    if (!record || record.bytes !== fs.statSync(target).size || record.sha256 !== digest(target)) throw new Error('Backup integrity check failed.');
  }
  return files.length;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try {
    const [mode, first, second] = process.argv.slice(2);
    if (mode === 'backup' && first && second) console.log(`Verified snapshot created: ${backupState(first, second)} files. Store privately; it contains user data and integration credentials.`);
    else if (mode === 'verify' && first) console.log(`Backup verified: ${verifyStateBackup(first)} files.`);
    else throw new Error('Usage: node scripts/backup-state.mjs backup STATE_ROOT NEW_BACKUP_DIR | verify BACKUP_DIR. Stop app before backup.');
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
