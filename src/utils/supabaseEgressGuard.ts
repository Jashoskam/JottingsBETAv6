import type { Attachment, DocumentVersionSnapshot } from '../types';

export type SyncCursorDomain = 'jottings' | 'workspaces' | 'comments' | 'workspace_files' | 'app_state';

export const SYNC_CURSOR_STORAGE_PREFIX = 'jot_sync_cursor_v1_';
export const DELTA_SYNC_SKEW_MS = 5_000;
export const RECONCILE_COOLDOWN_MS = 5 * 60 * 1000; // 5 minutes between background/visibility catch-up pulls
export const CLOUD_DOC_AUTOSAVE_DEBOUNCE_MS = 2_500;
export const CLOUD_DOC_AUTOSAVE_MAX_WAIT_MS = 12_000;
export const CLOUD_APP_STATE_DEBOUNCE_MS = 4_000;
export const MAX_INLINE_VERSION_HISTORY = 10;
export const MAX_INLINE_ATTACHMENT_DATA_URL_CHARS = 24_000;

interface SyncCursorMap {
  [domain: string]: string;
}

function getCursorStorageKey(userId: string): string {
  return `${SYNC_CURSOR_STORAGE_PREFIX}${(userId || '').trim() || 'anon'}`;
}

export function readSyncCursor(userId: string, domain: SyncCursorDomain): string | null {
  if (typeof window === 'undefined' || !window.localStorage || !userId) return null;
  try {
    const raw = window.localStorage.getItem(getCursorStorageKey(userId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SyncCursorMap;
    const value = parsed?.[domain];
    if (typeof value === 'string' && !Number.isNaN(Date.parse(value))) {
      return value;
    }
    return null;
  } catch {
    return null;
  }
}

export function writeSyncCursor(userId: string, domain: SyncCursorDomain, isoTimestamp: string): void {
  if (typeof window === 'undefined' || !window.localStorage || !userId || !isoTimestamp) return;
  if (Number.isNaN(Date.parse(isoTimestamp))) return;
  try {
    const key = getCursorStorageKey(userId);
    let current: SyncCursorMap = {};
    const raw = window.localStorage.getItem(key);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') current = parsed as SyncCursorMap;
    }
    const prevMs = current[domain] ? Date.parse(current[domain]) : 0;
    const nextMs = Date.parse(isoTimestamp);
    if (nextMs >= prevMs) {
      current[domain] = new Date(nextMs).toISOString();
      window.localStorage.setItem(key, JSON.stringify(current));
    }
  } catch {}
}

export function clearSyncCursors(userId?: string): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    if (userId) {
      window.localStorage.removeItem(getCursorStorageKey(userId));
      return;
    }
    const toRemove: string[] = [];
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i);
      if (k && k.startsWith(SYNC_CURSOR_STORAGE_PREFIX)) {
        toRemove.push(k);
      }
    }
    toRemove.forEach((k) => window.localStorage.removeItem(k));
  } catch {}
}

/**
 * Returns an ISO timestamp shifted backwards by `skewMs` (default 5s) so clock drift
 * between devices never misses concurrent updates during incremental `.gt('updated_at', ...)` queries.
 */
export function computeDeltaCursorWithSkew(cursorIso: string | null, skewMs = DELTA_SYNC_SKEW_MS): string | null {
  if (!cursorIso) return null;
  const parsed = Date.parse(cursorIso);
  if (Number.isNaN(parsed)) return null;
  return new Date(Math.max(0, parsed - skewMs)).toISOString();
}

/**
 * Picks the highest valid `updated_at` timestamp from a batch of synced records,
 * falling back to `fallbackIso` (default current time) when no rows changed.
 */
export function computeNextSyncCursor(
  updatedAtValues: Array<string | undefined | null>,
  fallbackIso = new Date().toISOString()
): string {
  let maxMs = 0;
  for (const val of updatedAtValues) {
    if (!val) continue;
    const ms = Date.parse(val);
    if (!Number.isNaN(ms) && ms > maxMs) {
      maxMs = ms;
    }
  }
  return maxMs > 0 ? new Date(maxMs).toISOString() : fallbackIso;
}

/**
 * Enforces a cooldown window before running background catch-up reconciles
 * (e.g. tab visibility resume) so rapid alt-tabbing does not re-query Supabase repeatedly.
 */
export function shouldRunBackgroundReconcile(params: {
  lastReconcileAtMs: number;
  nowMs: number;
  cooldownMs?: number;
  force?: boolean;
}): boolean {
  if (params.force) return true;
  const cooldown = params.cooldownMs ?? RECONCILE_COOLDOWN_MS;
  return params.nowMs - params.lastReconcileAtMs >= cooldown;
}

/**
 * Gates Supabase Realtime Broadcast traffic so solo single-device sessions emit ZERO
 * Realtime network broadcasts (same-browser tabs still sync locally via BroadcastChannel).
 */
export function shouldSendSupabaseRealtimeBroadcast(params: {
  activePeerCount: number;
  isAuthenticated: boolean;
  isOnline: boolean;
}): boolean {
  return params.isAuthenticated && params.isOnline && params.activePeerCount > 0;
}

/**
 * Caps inline `version_history` embedded on `jottings` rows so JSONB payloads stay compact
 * (full history remains available in the dedicated `document_versions` table).
 */
export function capInlineVersionHistory(
  history?: DocumentVersionSnapshot[] | null,
  maxEntries = MAX_INLINE_VERSION_HISTORY
): DocumentVersionSnapshot[] {
  if (!Array.isArray(history) || history.length === 0) return [];
  if (history.length <= maxEntries) return history;
  return history.slice(0, maxEntries);
}

/**
 * Strips large inline base64 data URIs (`url` / `publicUrl`) and caps heavy `extractedBlocks`
 * on `user_app_state.attachments` so cloud state rows stay tiny instead of megabytes of DB egress.
 */
export function sanitizeAttachmentsForCloudState(attachments?: Attachment[]): Attachment[] | undefined {
  if (!Array.isArray(attachments)) return undefined;
  return attachments.map((att) => {
    if (!att) return att;
    const next: Attachment = { ...att };
    if (
      typeof next.url === 'string' &&
      next.url.length > MAX_INLINE_ATTACHMENT_DATA_URL_CHARS &&
      next.url.startsWith('data:')
    ) {
      delete next.url;
    }
    if (
      typeof next.publicUrl === 'string' &&
      next.publicUrl.length > MAX_INLINE_ATTACHMENT_DATA_URL_CHARS &&
      next.publicUrl.startsWith('data:')
    ) {
      delete next.publicUrl;
    }
    if (Array.isArray(next.extractedBlocks) && next.extractedBlocks.length > 0) {
      next.extractedBlocks = next.extractedBlocks.slice(0, 20).map((b) => {
        if (!b || typeof b.content !== 'string' || b.content.length <= 2_000) return b;
        return {
          ...b,
          content: `${b.content.slice(0, 2_000)}\n[Truncated for cloud sync]`,
        };
      });
    }
    return next;
  });
}
