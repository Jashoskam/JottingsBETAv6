import { JotDocument, Workspace, NoteComment, Attachment, QuickLink, Flashcard } from '../types';
import {
  clearAllTempMemoryState,
  getDocLocalRevision,
  getPendingDirtyDocIds,
  loadTempDocDrafts,
  loadTempMemoryRecoveryFromIndexedDB,
  flushTempDraftPersistenceNow,
  resolveSafeNonRegressiveDocumentMerge,
  saveVaultSnapshotToIndexedDB,
  validateAndSanitizeDocument,
} from './dataIntegrity';

const OFFLINE_KEY = 'jottings_local_documents';
const MIRROR_TIME_KEY = 'jottings_local_documents_saved_at';
const OFFLINE_WORKSPACES_KEY = 'jottings_local_workspaces';
const OFFLINE_VERSIONS_KEY = 'jottings_local_versions';
const OFFLINE_MINDMAPS_KEY = 'jottings_local_mindmaps';
const OFFLINE_QUEUE_KEY = 'jottings_offline_sync_queue';
const OFFLINE_PLUGINS_KEY = 'jotting_custom_user_plugins';
const OFFLINE_ENABLED_PLUGINS_KEY = 'jotting_enabled_plugins';
const OFFLINE_COMMENTS_KEY = 'jotting_notes_comments_v1';
const OFFLINE_BOOKMARKS_KEY = 'jotting_bookmarked_docs';
const OFFLINE_CUSTOM_TEMPLATES_KEY = 'jotting_custom_templates';
const OFFLINE_ATTACHMENTS_KEY = 'jotting_attachments_v1';
const OFFLINE_SELECTED_SOURCES_KEY = 'jotting_selected_sources_v1';
const OFFLINE_QUICK_LINKS_KEY = 'jotting_quick_links_v1';
const OFFLINE_FLASHCARDS_KEY = 'jotting_flashcards_v1';
const VAULT_OWNER_KEY = 'jottings_vault_owner_uid_v1';

const ALL_USER_VAULT_STATIC_KEYS = [
  OFFLINE_KEY,
  MIRROR_TIME_KEY,
  'jotting_temp_dirty_drafts_v1',
  'jotting_temp_revisions_v1',
  'jotting_temp_synced_revisions_v1',
  OFFLINE_WORKSPACES_KEY,
  OFFLINE_VERSIONS_KEY,
  OFFLINE_MINDMAPS_KEY,
  OFFLINE_QUEUE_KEY,
  OFFLINE_PLUGINS_KEY,
  OFFLINE_ENABLED_PLUGINS_KEY,
  OFFLINE_COMMENTS_KEY,
  OFFLINE_BOOKMARKS_KEY,
  'jotting_bookmarks_v1',
  OFFLINE_CUSTOM_TEMPLATES_KEY,
  OFFLINE_ATTACHMENTS_KEY,
  OFFLINE_SELECTED_SOURCES_KEY,
  OFFLINE_QUICK_LINKS_KEY,
  OFFLINE_FLASHCARDS_KEY,
  'jotting_workspaces',
  'jotting_selected_workspace_id',
  'jotting_last_session_v1',
  'jotting_settings_v1',
  'obsidian_settings_v1',
  'jot_user_plan',
  'jot_plan_onboarded',
  'jot_realtime_workspace_tree',
  'jottinglabs_supabase_oauth_result',
  'unison_pending_legal_consent_v1',
  'current_unison_user',
  'unison_id',
];

export function getActiveVaultCacheOwner(): string | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    return window.localStorage.getItem(VAULT_OWNER_KEY);
  } catch {
    return null;
  }
}

// The active localStorage mirror is disposable; each owner's actual browser
// vault is archived in IndexedDB before switching users or signing out.
// Never clear a vault if the archive transaction fails.
const LOCAL_ARCHIVE_DB = 'jottings-device-vaults-v1';
const AUX_STORE = 'collections';
const auxCache = new Map<string, string>();
const auxFailures = new Set<string>();
let auxQueue: Promise<void> = Promise.resolve();
let auxSequence = 0;
const auxTimePrefix = 'jottings_collection_saved_at:';
let vaultSwitchQueue: Promise<void> = Promise.resolve();
let hydratedOwner: string | null = null;
let recoveredVaultDocs: { owner: string; docs: JotDocument[] } | null = null;
function acceptRecoveredSnapshot(owner: string, recovered: Awaited<ReturnType<typeof loadTempMemoryRecoveryFromIndexedDB>>) {
  if (recovered.snapshotAt !== undefined && recovered.snapshotAt >= Number(localStorage.getItem(MIRROR_TIME_KEY) || 0)) {
    recoveredVaultDocs = { owner, docs: recovered.vaultDocs };
  }
}
async function archiveDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(LOCAL_ARCHIVE_DB, 2);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains('vaults')) req.result.createObjectStore('vaults');
      if (!req.result.objectStoreNames.contains(AUX_STORE)) {
        const store = req.result.createObjectStore(AUX_STORE, { keyPath: ['owner', 'key'] });
        store.createIndex('owner', 'owner');
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Device vault unavailable'));
    req.onblocked = () => reject(new Error('Device vault is blocked by another tab'));
  });
}
function vaultKeys(): string[] {
  const result = new Set(ALL_USER_VAULT_STATIC_KEYS);
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (key && (key.startsWith('unison_workspace_chat_') || key.startsWith('unison_user_') ||
      key.startsWith('jot_realtime_workspace_tree') || key.startsWith('jot_sync_cursor_v1_') || key.startsWith(auxTimePrefix))) result.add(key);
  }
  return [...result];
}
const excludedArchiveKeys = new Set(['current_unison_user','unison_id','jottinglabs_supabase_oauth_result','unison_pending_legal_consent_v1']);
async function writeArchive(owner: string, values: Record<string, string>): Promise<void> {
  const db = await archiveDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction('vaults', 'readwrite');
      tx.objectStore('vaults').put(values, owner);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error || new Error('Device vault backup failed'));
    });
  } finally { db.close(); }
}
async function readArchive(owner: string): Promise<Record<string, string> | undefined> {
  const db = await archiveDb();
  try {
    return await new Promise<Record<string, string> | undefined>((resolve, reject) => {
      const req = db.transaction('vaults', 'readonly').objectStore('vaults').get(owner);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  } finally { db.close(); }
}
async function hydrateAux(owner: string): Promise<void> {
  auxCache.clear();
  const db = await archiveDb();
  try {
    const records = await new Promise<Array<{owner: string; key: string; value: string; savedAt: number}>>((resolve, reject) => {
      const req = db.transaction(AUX_STORE, 'readonly').objectStore(AUX_STORE).index('owner').getAll(owner);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    for (const record of records) {
      const mirrorTime = Number(localStorage.getItem(auxTimePrefix + record.key) || 0);
      if (record.savedAt >= mirrorTime) auxCache.set(record.key, record.value);
    }
  } finally { db.close(); }
}

async function archiveAndClearActiveVault(preserveOwnerKey = false) {
  if (typeof window === 'undefined' || !window.localStorage) return;
  flushTempDraftPersistenceNow();
  flushDocsLocalMirrorNow();
  await waitForLocalVaultCommit();
  await auxQueue;
  if (auxFailures.size) throw new Error("Device collection save incomplete; export before switching accounts.");
  const previousSnapshot = snapshotSequence;
  const previousAux = auxSequence;
  const keys = vaultKeys();
  const owner = getActiveVaultCacheOwner() || 'legacy-unowned-vault';
  const values: Record<string, string> = {};
  for (const key of keys) {
    const value = localStorage.getItem(key);
    if (value !== null && !excludedArchiveKeys.has(key)) values[key] = value;
  }
  if (Object.keys(values).length > 0 && (getActiveVaultCacheOwner() || values[OFFLINE_KEY] || values[OFFLINE_WORKSPACES_KEY])) {
    await writeArchive(owner, values);
  }
  if (previousSnapshot !== snapshotSequence || previousAux !== auxSequence) throw new Error("Vault changed during account switch. Retry after saving.");
  for (const key of keys) localStorage.removeItem(key);
  if (!preserveOwnerKey) localStorage.removeItem(VAULT_OWNER_KEY);
  clearAllTempMemoryState();
  recoveredVaultDocs = null;
  hydratedOwner = null;
  auxCache.clear();
  notifyOfflineQueueChanged([]);
}
function serializeVaultSwitch<T>(run: () => Promise<T>): Promise<T> {
  const task = vaultSwitchQueue.then(run, run);
  vaultSwitchQueue = task.then(() => undefined, () => undefined);
  return task;
}
export function clearUserVaultLocalStorage(options?: { preserveOwnerKey?: boolean }): Promise<void> {
  return serializeVaultSwitch(() => archiveAndClearActiveVault(options?.preserveOwnerKey));
}
export function setActiveVaultCacheOwner(userId: string | null): Promise<{ switchedOwner: boolean }> {
  return serializeVaultSwitch(async () => {
    if (typeof window === 'undefined' || !window.localStorage) return { switchedOwner: false };
    const nextUid = userId?.trim() || '';
    const previousUid = getActiveVaultCacheOwner();
    if (!nextUid) { await archiveAndClearActiveVault(); return { switchedOwner: Boolean(previousUid) }; }
    if (previousUid === nextUid) {
      if (hydratedOwner === nextUid) return { switchedOwner: false };
      const recovered = await loadTempMemoryRecoveryFromIndexedDB(nextUid);
      acceptRecoveredSnapshot(nextUid, recovered);
      await hydrateAux(nextUid);
      hydratedOwner = nextUid;
      return { switchedOwner: true };
    }
    const values = await readArchive(nextUid);
    await archiveAndClearActiveVault();
    // Keep the archive intact if restoration exceeds localStorage quota.
    try {
      if (values) for (const [key, value] of Object.entries(values)) {
        if (!excludedArchiveKeys.has(key)) localStorage.setItem(key, value);
      }
      localStorage.setItem(VAULT_OWNER_KEY, nextUid);
      const recovered = await loadTempMemoryRecoveryFromIndexedDB(nextUid);
      acceptRecoveredSnapshot(nextUid, recovered);
      await hydrateAux(nextUid);
      hydratedOwner = nextUid;
    } catch (error) {
      for (const key of vaultKeys()) localStorage.removeItem(key);
      throw error;
    }
    return { switchedOwner: true };
  });
}

export function getRealtimeTreeStorageKey(userId?: string | null): string {
  const clean = (userId || '').trim();
  return clean ? `jot_realtime_workspace_tree_${clean}` : 'jot_realtime_workspace_tree_anon';
}

export interface VaultBackupPayload {
  version: string;
  timestamp: string;
  app: string;
  documents: JotDocument[];
  workspaces: Workspace[];
  versions: any[];
  mindmaps: any[];
  customPlugins?: any[];
  enabledPluginIds?: string[];
  comments?: NoteComment[];
  bookmarkedDocIds?: string[];
  customTemplates?: any[];
  attachments?: Attachment[];
}

/**
 * Calculates current localStorage usage in KB
 */
export function getLocalStorageUsageKB(): number {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return 0;
    let totalBytes = 0;
    for (let i = 0; i < window.localStorage.length; i++) {
      const key = window.localStorage.key(i);
      if (key) {
        const val = window.localStorage.getItem(key) || '';
        totalBytes += (key.length + val.length) * 2; // UTF-16 bytes
      }
    }
    return Math.round(totalBytes / 1024);
  } catch (err) {
    return 0;
  }
}

/**
 * Exports complete vault backup as a downloadable JSON file
 */
export function exportCompleteVaultBackup(): void {
  try {
    const payload: VaultBackupPayload = {
      version: '1.1.0',
      timestamp: new Date().toISOString(),
      app: 'Jotting Workspace',
      documents: getDocsFromLocalStorage(),
      workspaces: getWorkspacesFromLocalStorage(),
      versions: getVersionsFromLocalStorage(),
      mindmaps: getMindmapsFromLocalStorage(),
      customPlugins: getCustomPluginsFromLocalStorage(),
      enabledPluginIds: getEnabledPluginsFromLocalStorage(),
      comments: getCommentsFromLocalStorage(),
      bookmarkedDocIds: getBookmarksFromLocalStorage(),
      customTemplates: getCustomTemplatesFromLocalStorage(),
      attachments: getAttachmentsFromLocalStorage(),
    };

    const jsonStr = JSON.stringify(payload, null, 2);
    const blob = new Blob([jsonStr], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const dateStr = new Date().toISOString().split('T')[0];
    a.download = `jotting_vault_backup_${dateStr}.json`;
    a.click();
    URL.revokeObjectURL(url);
  } catch (err) {
    console.error('Failed to export vault backup:', err);
  }
}

/**
 * Imports a vault backup JSON payload and restores it to localStorage
 */
export function importCompleteVaultBackup(jsonStr: string): VaultBackupPayload | null {
  try {
    const parsed = JSON.parse(jsonStr) as VaultBackupPayload;
    if (!parsed || (!Array.isArray(parsed.documents) && !Array.isArray(parsed.workspaces))) {
      throw new Error('Invalid vault backup payload structure');
    }

    if (Array.isArray(parsed.documents)) {
      saveDocsToLocalStorage(parsed.documents);
    }
    if (Array.isArray(parsed.workspaces)) {
      saveWorkspacesToLocalStorage(parsed.workspaces);
    }
    if (Array.isArray(parsed.versions)) {
      saveVersionsToLocalStorage(parsed.versions);
    }
    if (Array.isArray(parsed.mindmaps)) {
      saveMindmapsToLocalStorage(parsed.mindmaps);
    }
    if (Array.isArray(parsed.customPlugins)) {
      saveCustomPluginsToLocalStorage(parsed.customPlugins);
    }
    if (Array.isArray(parsed.enabledPluginIds)) {
      saveEnabledPluginsToLocalStorage(parsed.enabledPluginIds);
    }
    if (Array.isArray(parsed.comments)) {
      saveCommentsToLocalStorage(parsed.comments);
    }
    if (Array.isArray(parsed.bookmarkedDocIds)) {
      saveBookmarksToLocalStorage(parsed.bookmarkedDocIds);
    }
    if (Array.isArray(parsed.customTemplates)) {
      saveCustomTemplatesToLocalStorage(parsed.customTemplates);
    }
    if (Array.isArray(parsed.attachments)) {
      saveAttachmentsToLocalStorage(parsed.attachments);
    }

    return parsed;
  } catch (err) {
    console.error('Failed to import vault backup:', err);
    return null;
  }
}

export type OfflineActionType =
  | 'SAVE_DOC'
  | 'DELETE_DOC'
  | 'SAVE_WORKSPACE'
  | 'DELETE_WORKSPACE'
  | 'SAVE_WORKSPACE_FILE'
  | 'DELETE_WORKSPACE_FILE'
  | 'SAVE_APP_STATE'
  | 'SAVE_COMMENT'
  | 'DELETE_COMMENT'
  | 'SAVE_MINDMAP'
  | 'SAVE_VERSION';

export interface OfflineAction {
  id: string;
  type: OfflineActionType;
  userId: string;
  entityId?: string;
  docData?: JotDocument;
  payload?: any;
  timestamp: string;
  attempts?: number;
  lastAttemptAt?: string;
  lastError?: string;
}

export const OFFLINE_QUEUE_CHANGED_EVENT = 'jotting-offline-queue-changed';

function notifyOfflineQueueChanged(actions: OfflineAction[]): void {
  try {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent(OFFLINE_QUEUE_CHANGED_EVENT, {
          detail: { count: actions.length },
        })
      );
    }
  } catch {}
}

function readJsonLocal<T>(key: string, fallback: T): T {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = auxCache.get(key) ?? window.localStorage.getItem(key);
      if (raw) return JSON.parse(raw) as T;
    }
  } catch (err) {}
  return fallback;
}

function writeJsonLocal(key: string, value: any): boolean {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return false;
    const owner = getActiveVaultCacheOwner();
    const serialized = JSON.stringify(value);
    const savedAt = Date.now();
    // Keep a synchronous mirror for consumers and an owner-scoped durable copy for large collections.
    let mirrored = false;
    try {
      localStorage.setItem(key, serialized);
      mirrored = true;
      try { localStorage.setItem(auxTimePrefix + key, String(savedAt)); } catch {}
    } catch {}
    if (!owner) return mirrored;
    auxCache.set(key, serialized);
    auxSequence++;
    auxQueue = auxQueue.then(async () => {
      let committed = false;
      try {
        const db = await archiveDb();
        try {
          await new Promise<void>((resolve, reject) => {
            const tx = db.transaction(AUX_STORE, 'readwrite');
            tx.oncomplete = () => resolve();
            tx.onerror = () => reject(tx.error);
            tx.onabort = () => reject(tx.error || new Error('Collection write interrupted'));
            tx.objectStore(AUX_STORE).put({ owner, key, value: serialized, savedAt });
          });
          committed = true;
        } finally { db.close(); }
      } catch {}
      if (committed || mirrored) auxFailures.delete(key);
      else {
        auxFailures.add(key);
        window.dispatchEvent(new CustomEvent(LOCAL_VAULT_SAVE_EVENT, { detail: { ok: false, ownerUid: owner } }));
      }
    });
    return true; // accepted in memory, committed asynchronously
  } catch { return false; }
}

export const getCommentsFromLocalStorage = (): NoteComment[] => readJsonLocal<NoteComment[]>(OFFLINE_COMMENTS_KEY, []);
export const saveCommentsToLocalStorage = (comments: NoteComment[]): boolean => writeJsonLocal(OFFLINE_COMMENTS_KEY, comments);

export const getBookmarksFromLocalStorage = (): string[] => readJsonLocal<string[]>(OFFLINE_BOOKMARKS_KEY, []);
export const saveBookmarksToLocalStorage = (ids: string[]): boolean => writeJsonLocal(OFFLINE_BOOKMARKS_KEY, ids);

export const getCustomTemplatesFromLocalStorage = (): any[] => readJsonLocal<any[]>(OFFLINE_CUSTOM_TEMPLATES_KEY, []);
export const saveCustomTemplatesToLocalStorage = (templates: any[]): boolean => writeJsonLocal(OFFLINE_CUSTOM_TEMPLATES_KEY, templates);

export const getAttachmentsFromLocalStorage = (): Attachment[] => readJsonLocal<Attachment[]>(OFFLINE_ATTACHMENTS_KEY, []);
export const saveAttachmentsToLocalStorage = (attachments: Attachment[]): boolean => writeJsonLocal(OFFLINE_ATTACHMENTS_KEY, attachments);

export const getSelectedSourcesFromLocalStorage = (): string[] => readJsonLocal<string[]>(OFFLINE_SELECTED_SOURCES_KEY, []);
export const saveSelectedSourcesToLocalStorage = (ids: string[]): boolean => writeJsonLocal(OFFLINE_SELECTED_SOURCES_KEY, ids);

export const getQuickLinksFromLocalStorage = (): QuickLink[] | null => readJsonLocal<QuickLink[] | null>(OFFLINE_QUICK_LINKS_KEY, null);
export const saveQuickLinksToLocalStorage = (links: QuickLink[]): boolean => writeJsonLocal(OFFLINE_QUICK_LINKS_KEY, links);

export const getFlashcardsFromLocalStorage = (): Flashcard[] | null => readJsonLocal<Flashcard[] | null>(OFFLINE_FLASHCARDS_KEY, null);
export const saveFlashcardsToLocalStorage = (cards: Flashcard[]): boolean => writeJsonLocal(OFFLINE_FLASHCARDS_KEY, cards);

export const getCustomPluginsFromLocalStorage = (): any[] => readJsonLocal<any[]>(OFFLINE_PLUGINS_KEY, []);
export const saveCustomPluginsToLocalStorage = (plugins: any[]): boolean => writeJsonLocal(OFFLINE_PLUGINS_KEY, plugins);

export const getEnabledPluginsFromLocalStorage = (): string[] => readJsonLocal<string[]>(OFFLINE_ENABLED_PLUGINS_KEY, []);
export const saveEnabledPluginsToLocalStorage = (ids: string[]): boolean => writeJsonLocal(OFFLINE_ENABLED_PLUGINS_KEY, ids);

const sanitizedDocCache = new WeakMap<JotDocument, JotDocument>();
let localMirrorTimer: ReturnType<typeof setTimeout> | null = null;
let localMirrorIdleId: number | null = null;
let pendingLocalMirrorDocs: JotDocument[] | null = null;
let localMirrorUnloadBound = false;

function cancelPendingLocalMirrorSchedule() {
  if (localMirrorTimer !== null) {
    clearTimeout(localMirrorTimer);
    localMirrorTimer = null;
  }
  if (
    localMirrorIdleId !== null &&
    typeof window !== 'undefined' &&
    typeof (window as any).cancelIdleCallback === 'function'
  ) {
    (window as any).cancelIdleCallback(localMirrorIdleId);
    localMirrorIdleId = null;
  }
}

export const LOCAL_VAULT_SAVE_EVENT = 'jottings:local-vault-save';
let latestVaultCommit: Promise<boolean> = Promise.resolve(true);
let snapshotSequence = 0;

// The full previous mirror remains intact if a quota-constrained write fails.
function writeDocsMirrorToLocalStorageNow(sanitizedDocs: JotDocument[]): boolean {
  try {
    window.localStorage.setItem(OFFLINE_KEY, JSON.stringify(sanitizedDocs));
    try { window.localStorage.setItem(MIRROR_TIME_KEY, String(Date.now())); } catch {}
    return true;
  } catch { return false; }
}

export async function waitForLocalVaultCommit(): Promise<void> {
  await auxQueue;
  if (auxFailures.size || !(await latestVaultCommit)) throw new Error('Device vault could not be saved. Export your notes before leaving.');
}

export function flushDocsLocalMirrorNow(): void {
  cancelPendingLocalMirrorSchedule();
  if (pendingLocalMirrorDocs) {
    const docsToWrite = pendingLocalMirrorDocs;
    pendingLocalMirrorDocs = null;
    writeDocsMirrorToLocalStorageNow(docsToWrite);
  }
}

/**
 * Persists documents immediately to IndexedDB (primary non-blocking local store)
 * and schedules a throttled, idle-time localStorage recovery mirror flushed synchronously on page unload.
 */
export function saveDocsToLocalStorage(docs: JotDocument[], options?: { immediate?: boolean }): boolean {
  try {
    if (!Array.isArray(docs)) return false;
    const sanitizedDocs: JotDocument[] = [];
    for (const d of docs) {
      if (!d) continue;
      let clean = sanitizedDocCache.get(d);
      if (!clean) {
        clean = validateAndSanitizeDocument(d).value || undefined;
        if (clean) {
          sanitizedDocCache.set(d, clean);
          sanitizedDocCache.set(clean, clean);
        }
      }
      if (clean) sanitizedDocs.push(clean);
    }

    const ownerUid = getActiveVaultCacheOwner() || 'anon';
    const sequence = ++snapshotSequence;
    recoveredVaultDocs = { owner: ownerUid, docs: sanitizedDocs };
    // Serialize transactions so an older snapshot cannot finish after a newer one.
    const commit = latestVaultCommit.then(async () => {
      try {
        await saveVaultSnapshotToIndexedDB(ownerUid, sanitizedDocs, { skipValidation: true });
        return true;
      } catch {
        // A complete synchronous mirror is a valid fallback; never strip content.
        return getActiveVaultCacheOwner() === ownerUid && writeDocsMirrorToLocalStorageNow(sanitizedDocs);
      }
    });
    latestVaultCommit = commit;
    void commit.then((ok) => {
      if (sequence === snapshotSequence && typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent(LOCAL_VAULT_SAVE_EVENT, { detail: { ok, ownerUid } }));
      }
    });

    if (typeof window !== 'undefined' && window.localStorage) {
      if (!localMirrorUnloadBound) {
        localMirrorUnloadBound = true;
        window.addEventListener('beforeunload', flushDocsLocalMirrorNow);
        window.addEventListener('pagehide', flushDocsLocalMirrorNow);
      }
      if (options?.immediate) {
        pendingLocalMirrorDocs = null;
        cancelPendingLocalMirrorSchedule();
        return writeDocsMirrorToLocalStorageNow(sanitizedDocs);
      }
      pendingLocalMirrorDocs = sanitizedDocs;
      if (localMirrorTimer === null && localMirrorIdleId === null) {
        localMirrorTimer = setTimeout(() => {
          localMirrorTimer = null;
          const runFlush = () => {
            localMirrorIdleId = null;
            if (pendingLocalMirrorDocs) {
              const batch = pendingLocalMirrorDocs;
              pendingLocalMirrorDocs = null;
              writeDocsMirrorToLocalStorageNow(batch);
            }
          };
          if (typeof (window as any).requestIdleCallback === 'function') {
            localMirrorIdleId = (window as any).requestIdleCallback(runFlush, { timeout: 1200 });
          } else {
            runFlush();
          }
        }, 450);
      }
      return true;
    }
  } catch (err) {
    console.warn('Failed to save documents to localStorage:', err);
  }
  return false;
}

/**
 * Retrieves validated documents from localStorage and merges any newer uncommitted
 * temporary dirty drafts on top so zero keystrokes are ever lost across refreshes.
 */
export function getDocsFromLocalStorage(): JotDocument[] {
  const validatedById = new Map<string, JotDocument>();
  const ownerUid = getActiveVaultCacheOwner() || undefined;
  const dirtyIds = getPendingDirtyDocIds(ownerUid);

  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const data = window.localStorage.getItem(OFFLINE_KEY);
      if (data) {
        const parsed = JSON.parse(data);
        if (Array.isArray(parsed)) {
          for (const item of parsed) {
            const res = validateAndSanitizeDocument(item, { allowEmptyIdFallback: true });
            if (res.valid && res.value) {
              validatedById.set(res.value.id, res.value);
            }
          }
        }
      }
    }
  } catch (err) {
    console.warn('Failed to load documents from localStorage:', err);
  }

  if (recoveredVaultDocs && recoveredVaultDocs.owner === ownerUid) {
    validatedById.clear();
    for (const doc of recoveredVaultDocs.docs) validatedById.set(doc.id, doc);
  }

  // Overlay any uncommitted temporary dirty drafts (higher localRev or newer updatedAt always wins)
  try {
    const tempDrafts = loadTempDocDrafts(ownerUid);
    for (const draft of tempDrafts) {
      const sanitizedDraft = validateAndSanitizeDocument(draft.doc).value;
      if (!sanitizedDraft) continue;
      const existing = validatedById.get(sanitizedDraft.id);
      if (!existing) {
        validatedById.set(sanitizedDraft.id, sanitizedDraft);
      } else {
        const mergeCheck = resolveSafeNonRegressiveDocumentMerge(sanitizedDraft, existing, {
          isLocalDirty: dirtyIds.has(sanitizedDraft.id) || draft.localRev >= getDocLocalRevision(existing.id),
          localRev: draft.localRev,
        });
        validatedById.set(sanitizedDraft.id, mergeCheck.winner);
      }
    }
  } catch (err) {
    console.warn('Failed merging temporary dirty drafts:', err);
  }

  return Array.from(validatedById.values());
}

/**
 * Saves workspaces to localStorage
 */
export function saveWorkspacesToLocalStorage(workspaces: Workspace[]): boolean {
  return writeJsonLocal(OFFLINE_WORKSPACES_KEY, workspaces);
}

/**
 * Retrieves workspaces from localStorage
 */
export function getWorkspacesFromLocalStorage(): Workspace[] {
  return readJsonLocal<Workspace[]>(OFFLINE_WORKSPACES_KEY, []);
}

/**
 * Saves document versions to localStorage
 */
export function saveVersionsToLocalStorage(versions: any[]): boolean {
  return writeJsonLocal(OFFLINE_VERSIONS_KEY, versions);
}

/**
 * Retrieves document versions from localStorage
 */
export function getVersionsFromLocalStorage(): any[] {
  return readJsonLocal<any[]>(OFFLINE_VERSIONS_KEY, []);
}

/**
 * Saves mindmaps to localStorage
 */
export function saveMindmapsToLocalStorage(mindmaps: any[]): boolean {
  return writeJsonLocal(OFFLINE_MINDMAPS_KEY, mindmaps);
}

/**
 * Retrieves mindmaps from localStorage
 */
export function getMindmapsFromLocalStorage(): any[] {
  return readJsonLocal<any[]>(OFFLINE_MINDMAPS_KEY, []);
}

export function getOfflineActionDomainAndKey(
  action: Pick<OfflineAction, 'type' | 'entityId' | 'docData' | 'payload'>
): { domain: string; key: string } {
  if (action.type === 'SAVE_DOC' || action.type === 'DELETE_DOC') {
    return { domain: 'doc', key: action.entityId || action.docData?.id || '' };
  }
  if (action.type === 'SAVE_WORKSPACE' || action.type === 'DELETE_WORKSPACE') {
    return { domain: 'workspace', key: action.entityId || action.payload?.id || '' };
  }
  if (action.type === 'SAVE_WORKSPACE_FILE' || action.type === 'DELETE_WORKSPACE_FILE') {
    return { domain: 'workspace_file', key: action.entityId || action.payload?.id || '' };
  }
  if (action.type === 'SAVE_COMMENT' || action.type === 'DELETE_COMMENT') {
    return { domain: 'comment', key: action.entityId || action.payload?.id || '' };
  }
  if (action.type === 'SAVE_MINDMAP') {
    return { domain: 'mindmap', key: action.entityId || action.payload?.mindmapId || 'default' };
  }
  if (action.type === 'SAVE_VERSION') {
    return { domain: 'version', key: action.entityId || action.payload?.id || `${Date.now()}` };
  }
  if (action.type === 'SAVE_APP_STATE') {
    return { domain: 'app_state', key: 'global' };
  }
  return { domain: action.type, key: action.entityId || 'unknown' };
}

export function isValidOfflineAction(
  action: Partial<OfflineAction> | null | undefined
): action is OfflineAction {
  if (!action || typeof action !== 'object' || !action.type) return false;
  switch (action.type) {
    case 'SAVE_DOC':
      return Boolean(action.docData?.id && validateAndSanitizeDocument(action.docData).valid);
    case 'DELETE_DOC':
      return Boolean(action.entityId || action.docData?.id);
    case 'SAVE_WORKSPACE':
      return Boolean(action.payload?.id);
    case 'DELETE_WORKSPACE':
      return Boolean(action.entityId || action.payload?.id);
    case 'SAVE_WORKSPACE_FILE':
      return Boolean(
        action.payload?.id &&
          action.payload?.name &&
          !action.payload?.isJottingFile &&
          !String(action.payload.id).startsWith('jotting-doc-')
      );
    case 'DELETE_WORKSPACE_FILE':
      return Boolean(action.entityId || action.payload?.id);
    case 'SAVE_APP_STATE':
      return Boolean(action.payload && typeof action.payload === 'object');
    case 'SAVE_COMMENT':
      return Boolean(action.payload?.id);
    case 'DELETE_COMMENT':
      return Boolean(action.entityId || action.payload?.id);
    case 'SAVE_MINDMAP':
      return Boolean(action.payload?.mindmapId);
    case 'SAVE_VERSION':
      return Boolean(action.payload?.jotting_id && Array.isArray(action.payload?.blocks));
    default:
      return false;
  }
}

/**
 * Enqueues an offline action when Supabase is unreachable
 */
export function enqueueOfflineAction(action: Omit<OfflineAction, 'id' | 'timestamp'>): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    if (!isValidOfflineAction(action) || action.userId !== getActiveVaultCacheOwner()) return;
    const queue = getOfflineQueue();
    const incomingTarget = getOfflineActionDomainAndKey(action);
    const newAction: OfflineAction = {
      ...action,
      entityId: action.entityId || incomingTarget.key || undefined,
      id: `act-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      timestamp: new Date().toISOString(),
      attempts: 0,
    };

    const filteredQueue = queue.filter((q) => {
      const existingTarget = getOfflineActionDomainAndKey(q);
      if (q.userId === action.userId && incomingTarget.key && existingTarget.domain === incomingTarget.domain && existingTarget.key === incomingTarget.key) {
        return false;
      }
      return true;
    });
    filteredQueue.push(newAction);

    writeJsonLocal(OFFLINE_QUEUE_KEY, filteredQueue);
    notifyOfflineQueueChanged(filteredQueue);
  } catch (err) {
    console.warn('Failed to enqueue offline action:', err);
  }
}

export function setOfflineQueue(actions: OfflineAction[]): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const normalized = Array.isArray(actions) ? actions.filter((a) => isValidOfflineAction(a)) : [];
      writeJsonLocal(OFFLINE_QUEUE_KEY, normalized);
      notifyOfflineQueueChanged(normalized);
    }
  } catch (err) {
    console.warn('Failed to update offline queue:', err);
  }
}

/**
 * Removes queued offline actions that have already been persisted directly to cloud.
 */
export function removeOfflineActionsByTargets(
  targets: Array<{ domain: string; key?: string }>
): OfflineAction[] {
  const queue = getOfflineQueue();
  if (queue.length === 0 || targets.length === 0) return queue;
  const remaining = queue.filter((action) => {
    const actionTarget = getOfflineActionDomainAndKey(action);
    return !targets.some(
      (t) =>
        t.domain === actionTarget.domain &&
        (!t.key || t.key === actionTarget.key)
    );
  });
  if (remaining.length !== queue.length) {
    setOfflineQueue(remaining);
  }
  return remaining;
}

/**
 * Retrieves all pending offline actions in queue
 */
export function getOfflineQueue(): OfflineAction[] {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const data = auxCache.get(OFFLINE_QUEUE_KEY) ?? window.localStorage.getItem(OFFLINE_QUEUE_KEY);
      if (data) {
        const parsed = JSON.parse(data);
        if (Array.isArray(parsed)) {
          return parsed.filter((item): item is OfflineAction => isValidOfflineAction(item));
        }
      }
    }
  } catch (err) {
    console.warn('Failed to read offline queue:', err);
  }
  return [];
}

/**
 * Clears the offline sync queue after successful upload to Supabase
 */
export function clearOfflineQueue(): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      writeJsonLocal(OFFLINE_QUEUE_KEY, []);
      notifyOfflineQueueChanged([]);
    }
  } catch (err) {
    console.warn('Failed to clear offline queue:', err);
  }
}

/**
 * Checks if browser network connection is active
 */
export function isOnline(): boolean {
  if (typeof navigator !== 'undefined' && 'onLine' in navigator) {
    return navigator.onLine;
  }
  return true;
}

/**
 * Register Service Worker for offline PWA asset caching
 */
export function registerServiceWorker(): void {
  if (typeof window !== 'undefined' && 'serviceWorker' in navigator && process.env.NODE_ENV === 'production') {
    window.addEventListener('load', () => {
      navigator.serviceWorker
        .register('/sw.js')
        .then((reg) => {
          console.log('[Service Worker] Registered successfully with scope:', reg.scope);
        })
        .catch((err) => {
          console.info('[Service Worker] Registration skipped or unavailable:', err);
        });
    });
  }
}
