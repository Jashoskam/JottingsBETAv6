import { describe, it, expect, beforeEach } from 'vitest';
import {
  capInlineVersionHistory,
  clearSyncCursors,
  CLOUD_APP_STATE_DEBOUNCE_MS,
  CLOUD_DOC_AUTOSAVE_DEBOUNCE_MS,
  CLOUD_DOC_AUTOSAVE_MAX_WAIT_MS,
  computeDeltaCursorWithSkew,
  computeNextSyncCursor,
  DELTA_SYNC_SKEW_MS,
  MAX_INLINE_ATTACHMENT_DATA_URL_CHARS,
  MAX_INLINE_VERSION_HISTORY,
  readSyncCursor,
  RECONCILE_COOLDOWN_MS,
  sanitizeAttachmentsForCloudState,
  shouldRunBackgroundReconcile,
  shouldSendSupabaseRealtimeBroadcast,
  writeSyncCursor,
} from '../utils/supabaseEgressGuard';
import type { Attachment, DocumentVersionSnapshot } from '../types';

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
}

describe('supabaseEgressGuard', () => {
  beforeEach(() => {
    const storage = createMemoryStorage();
    (globalThis as any).window = { localStorage: storage };
    (globalThis as any).localStorage = storage;
  });

  it('persists sync cursors monotonically per user & domain and clears them cleanly', () => {
    const uid = 'user-123';
    expect(readSyncCursor(uid, 'jottings')).toBeNull();

    writeSyncCursor(uid, 'jottings', '2026-12-01T12:00:00.000Z');
    expect(readSyncCursor(uid, 'jottings')).toBe('2026-12-01T12:00:00.000Z');

    // Older timestamp must not roll back the sync cursor
    writeSyncCursor(uid, 'jottings', '2026-12-01T11:55:00.000Z');
    expect(readSyncCursor(uid, 'jottings')).toBe('2026-12-01T12:00:00.000Z');

    // Newer timestamp advances the cursor
    writeSyncCursor(uid, 'jottings', '2026-12-01T12:05:00.000Z');
    expect(readSyncCursor(uid, 'jottings')).toBe('2026-12-01T12:05:00.000Z');

    // Separate domain stays independent
    writeSyncCursor(uid, 'workspaces', '2026-12-01T10:00:00.000Z');
    expect(readSyncCursor(uid, 'workspaces')).toBe('2026-12-01T10:00:00.000Z');

    clearSyncCursors(uid);
    expect(readSyncCursor(uid, 'jottings')).toBeNull();
    expect(readSyncCursor(uid, 'workspaces')).toBeNull();
  });

  it('applies clock-skew overlap when computing incremental delta cursors', () => {
    const baseIso = '2026-12-01T12:00:10.000Z';
    const skewed = computeDeltaCursorWithSkew(baseIso, DELTA_SYNC_SKEW_MS);
    expect(skewed).toBe('2026-12-01T12:00:05.000Z');
    expect(computeDeltaCursorWithSkew(null)).toBeNull();
    expect(computeDeltaCursorWithSkew('not-a-date')).toBeNull();
  });

  it('computes the maximum updated_at timestamp across synced rows with fallback', () => {
    const next = computeNextSyncCursor(
      ['2026-12-01T10:00:00.000Z', undefined, '2026-12-01T14:30:00.000Z', '2026-12-01T11:00:00.000Z'],
      '2026-12-01T09:00:00.000Z'
    );
    expect(next).toBe('2026-12-01T14:30:00.000Z');

    const fallback = computeNextSyncCursor([null, undefined, 'invalid'], '2026-12-01T15:00:00.000Z');
    expect(fallback).toBe('2026-12-01T15:00:00.000Z');
  });

  it('enforces the 5-minute background reconcile cooldown unless forced (e.g. online reconnect)', () => {
    const t0 = 1_700_000_000_000;
    expect(
      shouldRunBackgroundReconcile({
        lastReconcileAtMs: t0,
        nowMs: t0 + 30_000,
      })
    ).toBe(false);

    expect(
      shouldRunBackgroundReconcile({
        lastReconcileAtMs: t0,
        nowMs: t0 + RECONCILE_COOLDOWN_MS,
      })
    ).toBe(true);

    expect(
      shouldRunBackgroundReconcile({
        lastReconcileAtMs: t0,
        nowMs: t0 + 1_000,
        force: true,
      })
    ).toBe(true);
  });

  it('blocks Supabase Realtime Broadcasts for solo sessions and allows them when peers connect', () => {
    expect(
      shouldSendSupabaseRealtimeBroadcast({
        activePeerCount: 0,
        isAuthenticated: true,
        isOnline: true,
      })
    ).toBe(false);

    expect(
      shouldSendSupabaseRealtimeBroadcast({
        activePeerCount: 2,
        isAuthenticated: true,
        isOnline: true,
      })
    ).toBe(true);

    expect(
      shouldSendSupabaseRealtimeBroadcast({
        activePeerCount: 1,
        isAuthenticated: true,
        isOnline: false,
      })
    ).toBe(false);
  });

  it('caps inline document version_history to prevent JSONB egress bloat', () => {
    const snapshots: DocumentVersionSnapshot[] = Array.from({ length: 25 }, (_, i) => ({
      id: `v-${i}`,
      timestamp: `2026-12-01T00:${String(i).padStart(2, '0')}:00.000Z`,
      label: `Snapshot ${i}`,
      blocksCount: 0,
      blocks: [],
    }));
    const capped = capInlineVersionHistory(snapshots);
    expect(capped).toHaveLength(MAX_INLINE_VERSION_HISTORY);
    expect(capped[0].id).toBe('v-0');
    expect(capInlineVersionHistory(null)).toEqual([]);
  });

  it('strips large inline base64 data URLs and trims extractedBlocks from user_app_state attachments', () => {
    const largeDataUrl = `data:application/pdf;base64,${'A'.repeat(MAX_INLINE_ATTACHMENT_DATA_URL_CHARS + 500)}`;
    const smallDataUrl = 'data:image/png;base64,SGVsbG8=';
    const attachments: Attachment[] = [
      {
        id: 'att-large',
        name: 'textbook.pdf',
        type: 'pdf',
        size: '4.2 MB',
        url: largeDataUrl,
        addedAt: '2026-12-01T10:00:00.000Z',
        extractedBlocks: Array.from({ length: 30 }, (_, idx) => ({
          id: `b-${idx}`,
          type: 'paragraph' as const,
          content: idx === 0 ? 'x'.repeat(3_500) : `page ${idx}`,
        })),
      },
      {
        id: 'att-small',
        name: 'diagram.png',
        type: 'image',
        size: '1 KB',
        url: smallDataUrl,
        addedAt: '2026-12-01T10:01:00.000Z',
      },
    ];

    const sanitized = sanitizeAttachmentsForCloudState(attachments)!;
    expect(sanitized[0].url).toBeUndefined();
    expect(sanitized[0].name).toBe('textbook.pdf');
    expect(sanitized[0].extractedBlocks).toHaveLength(20);
    expect(sanitized[0].extractedBlocks?.[0]?.content?.endsWith('[Truncated for cloud sync]')).toBe(true);
    expect(sanitized[1].url).toBe(smallDataUrl);
  });

  it('uses conservative cloud autosave debounce windows to prevent Postgres write & egress storms', () => {
    expect(CLOUD_DOC_AUTOSAVE_DEBOUNCE_MS).toBeGreaterThanOrEqual(2_000);
    expect(CLOUD_DOC_AUTOSAVE_MAX_WAIT_MS).toBeGreaterThanOrEqual(10_000);
    expect(CLOUD_APP_STATE_DEBOUNCE_MS).toBeGreaterThanOrEqual(3_000);
  });
});
