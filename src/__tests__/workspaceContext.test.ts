import { syncServerAuthCapabilities } from '../lib/supabase';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import type { JotDocument } from '../types';
import {
  mergeWorkspaceContextStates,
  resolveStrictTreeShareCandidates,
  publishDocumentForViewer,
  isTreeShareActive,
  isFileShareActive,
} from '../lib/supabase';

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

const makeDoc = (overrides: Partial<JotDocument>): JotDocument => ({
  id: 'doc-1',
  title: 'Untitled',
  author: 'Author',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  tags: ['Jotting'],
  type: 'markdown',
  blocks: [{ id: 'b-1', type: 'paragraph', content: 'Body' }],
  ...overrides,
});

describe('Workspace Context Persistence & Strict Context Share Mode', () => {
  beforeEach(async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({authenticated:true,email:'paid@example.test',userId:'default-workspace-user',cloudPlan:'pro'})));
    await syncServerAuthCapabilities('test-token');
    const storage = createMemoryStorage();
    (globalThis as any).window = {
      localStorage: storage,
      location: { origin: 'https://jottinglabs.test', href: 'https://jottinglabs.test/' },
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => true,
    };
    (globalThis as any).localStorage = storage;
  });

  it('mergeWorkspaceContextStates preserves newer local choices and never lets empty remote wipe non-empty local context', () => {
    // 1. Empty remote must never wipe non-empty local context (even without timestamps)
    const preserved = mergeWorkspaceContextStates(
      { 'ws-1': ['doc-z', 'doc-a'] },
      {},
      {},
      {}
    );
    expect(preserved.mergedMap['ws-1']).toEqual(['doc-z', 'doc-a']);
    expect(preserved.localWonAny).toBe(true);

    // 2. Intentional local clear (newer timestamp) beats older non-empty remote
    const cleared = mergeWorkspaceContextStates(
      { 'ws-1': [] },
      { 'ws-1': 2000 },
      { 'ws-1': ['doc-a', 'doc-b'] },
      { 'ws-1': 1000 }
    );
    expect(cleared.mergedMap['ws-1']).toEqual([]);
    expect(cleared.mergedMeta['ws-1']).toBe(2000);
    expect(cleared.localWonAny).toBe(true);

    // 3. Newer remote wins over older local
    const remoteUpdated = mergeWorkspaceContextStates(
      { 'ws-1': ['doc-a'] },
      { 'ws-1': 1000 },
      { 'ws-1': ['doc-c', 'doc-a', 'doc-c'] },
      { 'ws-1': 3000 }
    );
    expect(remoteUpdated.mergedMap['ws-1']).toEqual(['doc-c', 'doc-a']);
    expect(remoteUpdated.mergedMeta['ws-1']).toBe(3000);
    expect(remoteUpdated.localWonAny).toBe(false);
  });

  it('resolveStrictTreeShareCandidates includes only active markdown notes in the context block in exact order', () => {
    const docA = makeDoc({ id: 'doc-a', title: 'Alpha', workspaceId: 'ws-1' });
    const docB = makeDoc({
      id: 'doc-b',
      title: 'Beta Excluded',
      workspaceId: 'ws-1',
      treeShareSlug: 'tree-user-ws-1',
    });
    const docZ = makeDoc({ id: 'doc-z', title: 'Zebra', workspaceId: 'ws-1' });
    const docCanvas = makeDoc({
      id: 'doc-canvas',
      title: 'Map.canvas',
      type: 'mindmap',
      workspaceId: 'ws-1',
    });
    const docDeleted = makeDoc({
      id: 'doc-del',
      title: 'Deleted',
      workspaceId: 'ws-1',
      isDeleted: true,
    });
    const docOtherWs = makeDoc({
      id: 'doc-other',
      title: 'Other WS',
      workspaceId: 'ws-2',
    });

    const { included, excludedFromTree } = resolveStrictTreeShareCandidates(
      docB,
      [docA, docB, docZ, docCanvas, docDeleted, docOtherWs],
      ['doc-z', 'doc-canvas', 'doc-a', 'doc-del'],
      'tree-user-ws-1'
    );

    expect(included.map((d) => d.id)).toEqual(['doc-z', 'doc-a']);
    expect(excludedFromTree.map((d) => d.id)).toEqual(['doc-b', 'doc-canvas']);
  });

  it('publishDocumentForViewer refuses empty context tree and strips tree metadata from non-context docs while keeping file shares', async () => {
    const futureExpiry = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString();
    const docZ = makeDoc({ id: 'doc-z', title: 'Zebra First', workspaceId: 'ws-1' });
    const docA = makeDoc({ id: 'doc-a', title: 'Alpha Second', workspaceId: 'ws-1' });
    const docTreeOnlyRemoved = makeDoc({
      id: 'doc-removed',
      title: 'Removed From Context',
      workspaceId: 'ws-1',
      isPublic: true,
      shareScope: 'tree',
      treeShareSlug: 'tree-guest-ws-1',
      treeShareExpiresAt: futureExpiry,
      treeContextOrder: 0,
    });
    const docFileAndRemovedTree = makeDoc({
      id: 'doc-file-kept',
      title: 'Has Single File Share',
      workspaceId: 'ws-1',
      isPublic: true,
      shareScope: 'tree',
      fileShareExpiresAt: futureExpiry,
      shareExpiresAt: futureExpiry,
      treeShareSlug: 'tree-guest-ws-1',
      treeShareExpiresAt: futureExpiry,
      treeContextOrder: 1,
    });

    const emptyRes = await publishDocumentForViewer('default-workspace-user', docZ, {
      scope: 'tree',
      allDocs: [docZ, docA, docTreeOnlyRemoved, docFileAndRemovedTree],
      contextDocIds: [],
    });
    expect(emptyRes).toBeNull();

    const res = await publishDocumentForViewer('default-workspace-user', docTreeOnlyRemoved, {
      scope: 'tree',
      allDocs: [docZ, docA, docTreeOnlyRemoved, docFileAndRemovedTree],
      contextDocIds: ['doc-z', 'doc-a'],
    });

    expect(res).not.toBeNull();
    expect(res!.sharedCount).toBe(2);

    const updatedById = new Map(res!.updatedDocs.map((d) => [d.id, d]));
    expect(updatedById.get('doc-z')?.treeContextOrder).toBe(0);
    expect(updatedById.get('doc-a')?.treeContextOrder).toBe(1);
    expect(isTreeShareActive(updatedById.get('doc-z'))).toBe(true);
    expect(isTreeShareActive(updatedById.get('doc-a'))).toBe(true);

    // Excluded doc with no file share loses public/tree share status
    const removedDoc = updatedById.get('doc-removed')!;
    expect(removedDoc.isPublic).toBe(false);
    expect(removedDoc.treeShareSlug).toBeUndefined();
    expect(removedDoc.treeShareExpiresAt).toBeUndefined();
    expect(removedDoc.treeContextOrder).toBeUndefined();
    expect(isTreeShareActive(removedDoc)).toBe(false);

    // Excluded doc WITH an active single-file share keeps single-file share only
    const keptFileDoc = updatedById.get('doc-file-kept')!;
    expect(keptFileDoc.isPublic).toBe(true);
    expect(keptFileDoc.shareScope).toBe('file');
    expect(keptFileDoc.treeShareSlug).toBeUndefined();
    expect(keptFileDoc.treeShareExpiresAt).toBeUndefined();
    expect(isTreeShareActive(keptFileDoc)).toBe(false);
    expect(isFileShareActive(keptFileDoc)).toBe(true);
  });
});
