import { syncServerAuthCapabilities } from '../lib/supabase';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  enqueueOfflineAction,
  getOfflineQueue,
  clearOfflineQueue,
  removeOfflineActionsByTargets,
  isValidOfflineAction,
  OFFLINE_QUEUE_CHANGED_EVENT,
} from '../utils/offlineStorage';
import { detectViewerCategory } from '../components/DocumentReferenceViewer';
import {
  supabase,
  setSupabaseConfig,
  saveUserAppState,
  fetchUserAppState,
  saveWorkspaceFile,
  flushOfflineSyncQueue,
  isCloudTableMissing,
  getMissingCloudTables,
  resetCloudSchemaCaches,
} from '../lib/supabase';

function createMockLocalStorage() {
  const store = new Map<string, string>();
  return {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, value);
    },
    removeItem: (key: string) => {
      store.delete(key);
    },
    clear: () => {
      store.clear();
    },
    key: (index: number) => Array.from(store.keys())[index] ?? null,
    get length() {
      return store.size;
    },
  };
}

describe('offlineQueue & file editability helpers', () => {
  beforeEach(async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({authenticated:true,email:'paid@example.test',userId:'user-123',cloudPlan:'pro'})));
    await syncServerAuthCapabilities('test-token');
    const ls = createMockLocalStorage();
    const listeners = new Map<string, Set<Function>>();
    const mockWindow: any = {
      localStorage: ls,
      addEventListener: (type: string, fn: Function) => {
        if (!listeners.has(type)) listeners.set(type, new Set());
        listeners.get(type)!.add(fn);
      },
      removeEventListener: (type: string, fn: Function) => {
        listeners.get(type)?.delete(fn);
      },
      dispatchEvent: (evt: any) => {
        const set = listeners.get(evt?.type);
        if (set) {
          set.forEach((fn) => fn(evt));
        }
        return true;
      },
    };
    ls.setItem('jottings_vault_owner_uid_v1', 'user-1');
    vi.stubGlobal('window', mockWindow);
    vi.stubGlobal('localStorage', ls);
    vi.stubGlobal('navigator', { onLine: true });
    vi.stubGlobal('CustomEvent', class MockCustomEvent {
      type: string;
      detail: any;
      constructor(type: string, init?: { detail?: any }) {
        this.type = type;
        this.detail = init?.detail;
      }
    });
    clearOfflineQueue();
    resetCloudSchemaCaches();
  });

  it('rejects invalid offline actions such as jotting files queued as workspace files or empty docs', () => {
    expect(
      isValidOfflineAction({
        type: 'SAVE_WORKSPACE_FILE',
        userId: 'u1',
        entityId: 'jotting-doc-123',
        payload: { id: 'jotting-doc-123', name: 'note.md', isJottingFile: true },
      })
    ).toBe(false);

    expect(
      isValidOfflineAction({
        type: 'SAVE_DOC',
        userId: 'u1',
        entityId: 'empty-jotting',
        docData: {
          id: 'empty-jotting',
          title: 'Empty',
          author: 'User',
          createdAt: '',
          updatedAt: '',
          tags: [],
          blocks: [],
        },
      })
    ).toBe(false);
  });

  it('deduplicates, notifies listeners, and prunes synced targets cleanly', () => {
    const events: number[] = [];
    window.addEventListener(OFFLINE_QUEUE_CHANGED_EVENT, (e: any) => {
      events.push(e.detail.count);
    });

    enqueueOfflineAction({
      type: 'SAVE_WORKSPACE_FILE',
      userId: 'user-1',
      entityId: 'file-1',
      payload: { id: 'file-1', name: 'script.py', content: 'print(1)' },
    });
    enqueueOfflineAction({
      type: 'SAVE_WORKSPACE_FILE',
      userId: 'user-1',
      entityId: 'file-1',
      payload: { id: 'file-1', name: 'script.py', content: 'print(2)' },
    });
    enqueueOfflineAction({
      type: 'SAVE_APP_STATE',
      userId: 'user-1',
      entityId: 'user-1',
      payload: { theme: 'dark' },
    });

    expect(getOfflineQueue()).toHaveLength(2);
    expect(events).toEqual([1, 1, 2]);

    const remaining = removeOfflineActionsByTargets([{ domain: 'workspace_file', key: 'file-1' }]);
    expect(remaining).toHaveLength(1);
    expect(remaining[0].type).toBe('SAVE_APP_STATE');
    expect(events[events.length - 1]).toBe(1);
  });

  it('does not enqueue another account’s content into the active owner vault', () => {
    enqueueOfflineAction({ type: 'SAVE_APP_STATE', userId: 'different-user', payload: { theme: 'dark' } });
    expect(getOfflineQueue()).toHaveLength(0);
  });

  it('classifies empty extensionless and newly created code/text files as editable text instead of binary', () => {
    expect(
      detectViewerCategory({
        id: 'file-empty-noext',
        name: 'Makefile',
        type: 'file',
        parentId: 'ws-1',
        content: '',
      })
    ).toBe('text');

    expect(
      detectViewerCategory({
        id: 'file-py',
        name: 'main.py',
        type: 'file',
        parentId: 'ws-1',
        content: '',
      })
    ).toBe('code');

    expect(
      detectViewerCategory({
        id: 'file-zip',
        name: 'archive.zip',
        type: 'file',
        parentId: 'ws-1',
        content: '',
      })
    ).toBe('binary');
  });

  it('retains queued SAVE_APP_STATE when the cloud table is unavailable', async () => {
    setSupabaseConfig('https://example.supabase.co', 'public-anon-key');
    const pgrst205 = {
      code: 'PGRST205',
      message: "Could not find the table 'public.user_app_state' in the schema cache",
    };

    const fromSpy = vi.spyOn(supabase, 'from').mockImplementation(((table: string) => {
      if (table === 'user_app_state') {
        return {
          upsert: vi.fn(async () => ({ error: pgrst205 })),
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({ data: null, error: pgrst205 }),
            }),
          }),
        } as any;
      }
      return { upsert: vi.fn(async () => ({ error: null })) } as any;
    }) as any);

    const saved = await saveUserAppState('user-123', {
      theme: 'dark',
      bookmarkedDocIds: ['doc-1'],
    });
    expect(saved).toBe(false);
    expect(isCloudTableMissing('user_app_state')).toBe(true);
    expect(getMissingCloudTables()).toContain('user_app_state');

    const restored = await fetchUserAppState('user-123');
    expect(restored?.bookmarkedDocIds).toEqual(['doc-1']);

    window.localStorage.setItem('jottings_vault_owner_uid_v1', 'user-123');
    enqueueOfflineAction({
      type: 'SAVE_APP_STATE',
      userId: 'user-123',
      entityId: 'user-123',
      payload: { theme: 'dark', bookmarkedDocIds: ['doc-1'] },
    });
    expect(getOfflineQueue()).toHaveLength(1);

    const flushRes = await flushOfflineSyncQueue('user-123');
    expect(flushRes.remaining).toHaveLength(1);
    expect(getOfflineQueue()).toHaveLength(1);

    fromSpy.mockRestore();
  });

  it('strips and caches missing columns iteratively so older schemas still succeed cleanly', async () => {
    setSupabaseConfig('https://example.supabase.co', 'public-anon-key');
    const calls: any[] = [];

    const fromSpy = vi.spyOn(supabase, 'from').mockImplementation((() => ({
      upsert: async (rows: any[]) => {
        const row = rows[0];
        calls.push({ ...row });
        if ('updated_by' in row) {
          return {
            error: {
              code: 'PGRST204',
              message: "Could not find the 'updated_by' column of 'workspace_files' in the schema cache",
            },
          };
        }
        if ('public_url' in row) {
          return {
            error: {
              code: 'PGRST204',
              message: "Could not find the 'public_url' column of 'workspace_files' in the schema cache",
            },
          };
        }
        return { error: null };
      },
    })) as any);

    const ok1 = await saveWorkspaceFile('user-123', {
      id: 'file-1',
      name: 'hello.c',
      nodeType: 'file',
      content: 'int main() { return 0; }',
      parentId: null,
    });
    expect(ok1).toBe(true);
    expect(calls).toHaveLength(3);

    // Second save strips cached missing columns immediately in 1 request
    const ok2 = await saveWorkspaceFile('user-123', {
      id: 'file-2',
      name: 'hello2.c',
      nodeType: 'file',
      content: 'int main() { return 1; }',
      parentId: null,
    });
    expect(ok2).toBe(true);
    expect(calls).toHaveLength(4);

    fromSpy.mockRestore();
  });
});
