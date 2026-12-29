import { afterEach, describe, expect, it, vi } from 'vitest';
import type { JotDocument } from '../types';

const doc: JotDocument = {
  id: 'doc-test-durable', title: 'Durable snapshot', author: 'Test', tags: ['Jotting'],
  createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z',
  blocks: [{ id: 'block', type: 'paragraph', content: 'Keep the complete content' }],
};

function mockIndexedDB() {
  const tx: any = { objectStore: () => ({ put: vi.fn() }), error: null };
  const db = { transaction: vi.fn(() => tx) };
  const open = () => {
    const request: any = { result: db };
    queueMicrotask(() => request.onsuccess?.());
    return request;
  };
  vi.stubGlobal('window', { indexedDB: { open } });
  return tx;
}

describe('durable snapshot acknowledgement', () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.resetModules(); });

  it('does not report success before the IndexedDB transaction completes', async () => {
    vi.resetModules();
    const tx = mockIndexedDB();
    const { saveVaultSnapshotToIndexedDB } = await import('../utils/dataIntegrity');
    let settled = false;
    const pending = saveVaultSnapshotToIndexedDB('owner-1', [doc]).then(() => { settled = true; });
    await vi.waitFor(() => expect(typeof tx.oncomplete).toBe('function'));
    expect(settled).toBe(false);
    tx.oncomplete();
    await pending;
    expect(settled).toBe(true);
  });

  it('rejects a failed transaction rather than claiming a successful save', async () => {
    vi.resetModules();
    const tx = mockIndexedDB();
    const { saveVaultSnapshotToIndexedDB } = await import('../utils/dataIntegrity');
    const pending = saveVaultSnapshotToIndexedDB('owner-1', [doc]);
    const rejected = expect(pending).rejects.toThrow('disk full');
    await vi.waitFor(() => expect(typeof tx.onabort).toBe('function'));
    tx.error = new Error('disk full');
    tx.onabort();
    await rejected;
  });
});
