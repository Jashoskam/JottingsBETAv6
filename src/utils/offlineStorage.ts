import { JotDocument, Workspace, NoteComment, Attachment, QuickLink, Flashcard } from '../types';
import {
  clearAllTempMemoryState,
  getDocLocalRevision,
  getPendingDirtyDocIds,
  loadTempDocDrafts,
  resolveSafeNonRegressiveDocumentMerge,
  saveVaultSnapshotToIndexedDB,
  validateAndSanitizeDocument,
} from './dataIntegrity';

const OFFLINE_KEY = 'jottings_local_documents';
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

export function clearUserVaultLocalStorage(options?: { preserveOwnerKey?: boolean }): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    for (const k of ALL_USER_VAULT_STATIC_KEYS) {
      window.localStorage.removeItem(k);
    }
    if (!options?.preserveOwnerKey) {
      window.localStorage.removeItem(VAULT_OWNER_KEY);
    }
    const prefixKeys: string[] = [];
    for (let i = 0; i < window.localStorage.length; i++) {
      const key = window.localStorage.key(i);
      if (
        key &&
        (key.startsWith('unison_workspace_chat_') ||
          key.startsWith('unison_user_') ||
          key.startsWith('jot_realtime_workspace_tree') ||
          key.startsWith('jot_sync_cursor_v1_'))
      ) {
        prefixKeys.push(key);
      }
    }
    for (const k of prefixKeys) {
      window.localStorage.removeItem(k);
    }
    clearAllTempMemoryState();
    notifyOfflineQueueChanged([]);
  } catch (err) {
    console.warn('Failed to clear user vault localStorage:', err);
  }
}

export function setActiveVaultCacheOwner(userId: string | null): { switchedOwner: boolean } {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return { switchedOwner: false };
    }
    const nextUid = userId ? String(userId).trim() : '';
    const previousUid = window.localStorage.getItem(VAULT_OWNER_KEY);

    if (!nextUid) {
      clearUserVaultLocalStorage();
      return { switchedOwner: Boolean(previousUid) };
    }

    // Check if there was cached data from a different user (or an unowned legacy session)
    const hasLegacyDocs = Boolean(window.localStorage.getItem(OFFLINE_KEY));
    const hasLegacyWs = Boolean(window.localStorage.getItem(OFFLINE_WORKSPACES_KEY));
    const switchedOwner =
      (Boolean(previousUid) && previousUid !== nextUid) ||
      (!previousUid && (hasLegacyDocs || hasLegacyWs));

    if (switchedOwner) {
      clearUserVaultLocalStorage({ preserveOwnerKey: true });
    }

    window.localStorage.setItem(VAULT_OWNER_KEY, nextUid);
    return { switchedOwner };
  } catch {
    return { switchedOwner: false };
  }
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
      const raw = window.localStorage.getItem(key);
      if (raw) return JSON.parse(raw) as T;
    }
  } catch (err) {}
  return fallback;
}

function writeJsonLocal(key: string, value: any): boolean {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(key, JSON.stringify(value));
      return true;
    }
  } catch (err) {}
  return false;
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

export const getQuickLinksFromLocalStorage = (): QuickLink[] | null => {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(OFFLINE_QUICK_LINKS_KEY);
      if (raw) return JSON.parse(raw) as QuickLink[];
    }
  } catch {}
  return null;
};
export const saveQuickLinksToLocalStorage = (links: QuickLink[]): boolean => writeJsonLocal(OFFLINE_QUICK_LINKS_KEY, links);

export const getFlashcardsFromLocalStorage = (): Flashcard[] | null => {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(OFFLINE_FLASHCARDS_KEY);
      if (raw) return JSON.parse(raw) as Flashcard[];
    }
  } catch {}
  return null;
};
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

function writeDocsMirrorToLocalStorageNow(sanitizedDocs: JotDocument[]): boolean {
  if (typeof window === 'undefined' || !window.localStorage) return false;
  try {
    window.localStorage.setItem(OFFLINE_KEY, JSON.stringify(sanitizedDocs));
    return true;
  } catch (quotaErr) {
    // QuotaExceeded fallback: strip huge inline data URIs ONLY in the localStorage fallback
    // while keeping full fidelity payloads safely stored in IndexedDB & Supabase.
    const stripHugeDataUris = (val?: string) => {
      if (typeof val !== 'string' || val.length <= 16384 || !val.includes('data:')) return val;
      return val.replace(/data:[^)\s"']{16384,}/g, '');
    };
    const slimDocs = sanitizedDocs.map((doc) => ({
      ...doc,
      blocks: doc.blocks.map((blk) => ({
        ...blk,
        imageUrl:
          typeof blk.imageUrl === 'string' && blk.imageUrl.startsWith('data:') && blk.imageUrl.length > 16384
            ? ''
            : blk.imageUrl,
        content: stripHugeDataUris(blk.content) || '',
        freehandData:
          typeof blk.freehandData === 'string' && blk.freehandData.length > 32768
            ? undefined
            : blk.freehandData,
        diagramCode:
          typeof blk.diagramCode === 'string' && blk.diagramCode.length > 32768
            ? undefined
            : blk.diagramCode,
        questionItems: Array.isArray(blk.questionItems)
          ? blk.questionItems.map((qi) => ({
              ...qi,
              question: stripHugeDataUris(qi.question) || '',
              answer: stripHugeDataUris(qi.answer) || '',
            }))
          : blk.questionItems,
      })),
    }));
    try {
      window.localStorage.setItem(OFFLINE_KEY, JSON.stringify(slimDocs));
      console.warn('localStorage quota reached; stored full payload in IndexedDB and slim index in localStorage.');
      return true;
    } catch {
      try {
        const recentSlimDocs = [...slimDocs]
          .sort((a, b) => new Date(b.updatedAt || 0).getTime() - new Date(a.updatedAt || 0).getTime())
          .slice(0, Math.max(1, Math.min(8, slimDocs.length)));
        window.localStorage.setItem(OFFLINE_KEY, JSON.stringify(recentSlimDocs));
        return true;
      } catch {
        console.warn('Failed to save documents to localStorage (IndexedDB mirror still active):', quotaErr);
      }
    }
  }
  return false;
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
    if (sanitizedDocs.length > 0) {
      void saveVaultSnapshotToIndexedDB(ownerUid, sanitizedDocs, { skipValidation: true });
    }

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
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(OFFLINE_WORKSPACES_KEY, JSON.stringify(workspaces));
      return true;
    }
  } catch (err) {
    console.warn('Failed to save workspaces to localStorage:', err);
  }
  return false;
}

/**
 * Retrieves workspaces from localStorage
 */
export function getWorkspacesFromLocalStorage(): Workspace[] {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const data = window.localStorage.getItem(OFFLINE_WORKSPACES_KEY);
      if (data) {
        return JSON.parse(data) as Workspace[];
      }
    }
  } catch (err) {
    console.warn('Failed to read workspaces from localStorage:', err);
  }
  return [];
}

/**
 * Saves document versions to localStorage
 */
export function saveVersionsToLocalStorage(versions: any[]): boolean {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(OFFLINE_VERSIONS_KEY, JSON.stringify(versions));
      return true;
    }
  } catch (err) {
    console.warn('Failed to save versions to localStorage:', err);
  }
  return false;
}

/**
 * Retrieves document versions from localStorage
 */
export function getVersionsFromLocalStorage(): any[] {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const data = window.localStorage.getItem(OFFLINE_VERSIONS_KEY);
      if (data) {
        return JSON.parse(data);
      }
    }
  } catch (err) {
    console.warn('Failed to read versions from localStorage:', err);
  }
  return [];
}

/**
 * Saves mindmaps to localStorage
 */
export function saveMindmapsToLocalStorage(mindmaps: any[]): boolean {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(OFFLINE_MINDMAPS_KEY, JSON.stringify(mindmaps));
      return true;
    }
  } catch (err) {
    console.warn('Failed to save mindmaps to localStorage:', err);
  }
  return false;
}

/**
 * Retrieves mindmaps from localStorage
 */
export function getMindmapsFromLocalStorage(): any[] {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const data = window.localStorage.getItem(OFFLINE_MINDMAPS_KEY);
      if (data) {
        return JSON.parse(data);
      }
    }
  } catch (err) {
    console.warn('Failed to read mindmaps from localStorage:', err);
  }
  return [];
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
    if (!isValidOfflineAction(action)) return;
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
      if (incomingTarget.key && existingTarget.domain === incomingTarget.domain && existingTarget.key === incomingTarget.key) {
        return false;
      }
      return true;
    });
    filteredQueue.push(newAction);

    window.localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(filteredQueue));
    notifyOfflineQueueChanged(filteredQueue);
  } catch (err) {
    console.warn('Failed to enqueue offline action:', err);
  }
}

export function setOfflineQueue(actions: OfflineAction[]): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const normalized = Array.isArray(actions) ? actions.filter((a) => isValidOfflineAction(a)) : [];
      if (normalized.length === 0) {
        window.localStorage.removeItem(OFFLINE_QUEUE_KEY);
      } else {
        window.localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(normalized));
      }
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
      const data = window.localStorage.getItem(OFFLINE_QUEUE_KEY);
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
      window.localStorage.removeItem(OFFLINE_QUEUE_KEY);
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
