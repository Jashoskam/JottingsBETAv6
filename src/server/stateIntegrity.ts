import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const stores: Record<string, string[] | 'array'> = {
  '.jottinglabs-admin/store.json': ['featureFlags', 'routingConfig'],
  '.jottinglabs-canvas-api/store.json': ['apiKeys', 'documents'],
  '.jottinglabs-cms/store.json': ['entries', 'apiKeys'],
  '.jottinglabs-profiles/store.json': ['profiles', 'liveWorkspaces'],
  '.jottinglabs-agent/studio-store.json': ['projects', 'brandKits'],
  '.jottinglabs-agent/runs.json': 'array',
  '.jottinglabs-agent/mcp-servers.json': 'array',
  '.jottinglabs-agent/workspace-sync/tokens.json': 'array',
};

/** Do not start over an unreadable/corrupted store or silently re-seed it. */
export function assertProductionState(root: string): void {
  fs.mkdirSync(root, { recursive: true, mode: 0o700 });
  for (const [relative, shape] of Object.entries(stores)) {
    const target = path.join(root, relative);
    if (!fs.existsSync(target)) continue;
    try {
      const parsed: unknown = JSON.parse(fs.readFileSync(target, 'utf8'));
      if (shape === 'array' ? !Array.isArray(parsed) : (!parsed || typeof parsed !== 'object' || Array.isArray(parsed) || shape.some(key => !(key in parsed)))) {
        throw new Error('Unexpected JSON structure.');
      }
    } catch {
      throw new Error(`State integrity check failed for ${relative}. Restore a verified backup before starting.`);
    }
  }
  const probe = path.join(root, `.write-probe-${crypto.randomUUID()}`);
  try {
    fs.writeFileSync(probe, 'ok', { flag: 'wx', mode: 0o600 });
  } finally {
    if (fs.existsSync(probe)) fs.unlinkSync(probe);
  }
}
