import JSZip from 'jszip';
import type { JotDocument, Workspace } from '../types';
import { exportDocumentToMarkdown, importMarkdownToDocument } from './markdownUtils';

export type LocalVaultDriverKind = 'electron' | 'fsa' | 'indexeddb';
export type LocalVaultPermissionState = 'granted' | 'needs-reconnect' | 'unconfigured' | 'unsupported';

export type LocalVaultBindingMode =
  | 'electron-folder'
  | 'fsa-folder'
  | 'imported-folder'
  | 'browser-vault'
  | 'cloud-supabase';

export type LocalVaultActivityPhase =
  | 'idle'
  | 'hydrating'
  | 'syncing'
  | 'watching'
  | 'synced'
  | 'needs-reconnect'
  | 'browser-autosave'
  | 'cloud-syncing'
  | 'cloud-synced'
  | 'offline-queued'
  | 'error';

export interface LocalVaultBindingRecord {
  mode: LocalVaultBindingMode;
  targetLabel: string;
  directoryName: string | null;
  directoryPath: string | null;
  boundAt: string | null;
  lastSyncedAt: string | null;
  lastSyncWrittenCount: number;
  lastSyncSkippedCount: number;
  lastSyncDurationMs: number | null;
  lastActivity: string;
}

export interface LocalVaultStatus {
  driver: LocalVaultDriverKind;
  permission: LocalVaultPermissionState;
  directoryName: string | null;
  directoryPath: string | null;
  lastSyncedAt: string | null;
  documentCount: number;
  workspaceCount: number;
  binding?: LocalVaultBindingRecord;
  error?: string | null;
}

export interface LocalDirectoryFileEntry {
  relativePath: string;
  sizeBytes: number;
  mtimeMs: number;
}

export interface SystemMemoryAndDirectorySnapshot {
  driver: LocalVaultDriverKind;
  directoryName: string | null;
  directoryPath: string | null;
  // OS / Runtime Memory
  totalSystemMemoryBytes: number | null;
  freeSystemMemoryBytes: number | null;
  processRssBytes: number | null;
  jsHeapUsedBytes: number | null;
  jsHeapLimitBytes: number | null;
  deviceMemoryGb: number | null;
  hardwareConcurrency: number;
  // Browser Quota (IndexedDB / Cache Storage)
  storageUsageBytes: number | null;
  storageQuotaBytes: number | null;
  storagePersisted: boolean | null;
  // Connected Directory Disk Footprint
  directoryFileCount: number;
  directoryTotalBytes: number;
  directoryFiles: LocalDirectoryFileEntry[];
  // Last Incremental Sync Performance
  lastSyncDurationMs: number | null;
  lastSyncWrittenCount: number;
  lastSyncSkippedCount: number;
}

interface SidecarVaultRegistry {
  version: '1.0';
  updatedAt: string;
  workspaces: Workspace[];
  docFileMap: Record<string, string>; // docId -> relative path e.g. "My Workspace/Note.md"
}

interface SidecarDocMeta {
  version: '1.0';
  docId: string;
  mdWrittenAtMs: number;
  relativePath: string;
  document: JotDocument;
}

const IDB_NAME = 'jottinglabs_local_vault_handles_v1';
const IDB_VERSION = 2;
const IDB_STORE = 'handles';
const IDB_CUSTOM_FILES_STORE = 'custom_files';
const IDB_HANDLE_KEY = 'active_vault_directory_handle';
const LOCAL_VAULT_META_STORAGE_KEY = 'jottinglabs_local_vault_meta_v1';
const LOCAL_VAULT_BINDING_STORAGE_KEY = 'jottinglabs_local_vault_binding_v1';
const LOCAL_GUEST_MODE_KEY = 'jottings_local_mode_active_v1';
const SIDECAR_DIR = '.jottinglabs';

let activeFsaHandle: FileSystemDirectoryHandle | null = null;
let activeElectronPath: string | null = null;
let activeDirectoryName: string | null = null;
let activeDocFileMap: Record<string, string> = {};

// Incremental dirty-doc tracking & serialized async write mutex
let lastWrittenDocSignatures = new Map<string, string>();
let lastWrittenRegistrySignature: string | null = null;
let syncMutexChain: Promise<unknown> = Promise.resolve();
let lastSyncDurationMs: number | null = null;
let lastSyncWrittenCount = 0;
let lastSyncSkippedCount = 0;

function fnv1aHash(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(36);
}

function computeDocSyncSignature(doc: JotDocument, targetRelPath: string): string {
  return `${targetRelPath}|${fnv1aHash(JSON.stringify(doc))}`;
}

function resetIncrementalSyncCache() {
  lastWrittenDocSignatures = new Map<string, string>();
  lastWrittenRegistrySignature = null;
}

function sanitizeRelativeFilePath(input: string): string | null {
  const cleaned = (input || '')
    .replace(/\\/g, '/')
    .replace(/^\/+/, '')
    .trim();
  if (!cleaned || cleaned.includes('\0')) return null;
  const parts = cleaned
    .split('/')
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length === 0) return null;
  for (const part of parts) {
    if (part === '.' || part === '..' || part === SIDECAR_DIR) return null;
  }
  return parts.join('/');
}

export function isLocalGuestModeEnabled(): boolean {
  try {
    return typeof window !== 'undefined' && window.localStorage.getItem(LOCAL_GUEST_MODE_KEY) === '1';
  } catch {
    return false;
  }
}

export function setLocalGuestModeEnabled(enabled: boolean): void {
  try {
    if (typeof window === 'undefined') return;
    if (enabled) {
      window.localStorage.setItem(LOCAL_GUEST_MODE_KEY, '1');
    } else {
      window.localStorage.removeItem(LOCAL_GUEST_MODE_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

export function isCrossOriginSubframe(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    if (window.self === window.top) return false;
    return window.top?.location?.origin !== window.location.origin;
  } catch {
    return true;
  }
}

export function detectLocalVaultDriver(): LocalVaultDriverKind {
  if (typeof window === 'undefined') return 'indexeddb';
  if (window.jottingDesktop?.isElectron) return 'electron';
  if (typeof window.showDirectoryPicker === 'function' && !isCrossOriginSubframe()) return 'fsa';
  return 'indexeddb';
}

export function sanitizeFsSegment(input: string, fallback = 'Untitled'): string {
  const cleaned = (input || '')
    .replace(/[<>:"/\\|?*\x00-\x1F]/g, '')
    .replace(/\s+/g, ' ')
    .replace(/^\.+/, '')
    .trim()
    .slice(0, 80);
  return cleaned || fallback;
}

function buildUniqueRelativePath(
  doc: JotDocument,
  workspaces: Workspace[],
  usedPaths: Set<string>
): string {
  const ws = workspaces.find((w) => w.id === doc.workspaceId) || workspaces[0];
  const folder = sanitizeFsSegment(ws?.name || 'My Workspace', 'My Workspace');
  const baseTitle = sanitizeFsSegment(doc.title || 'Untitled Note', 'Untitled Note');

  let candidate = `${folder}/${baseTitle}.md`;
  if (!usedPaths.has(candidate.toLowerCase())) {
    usedPaths.add(candidate.toLowerCase());
    return candidate;
  }

  const shortSuffix = (doc.id || 'note').replace(/[^a-zA-Z0-9]/g, '').slice(-5) || '2';
  candidate = `${folder}/${baseTitle}-${shortSuffix}.md`;
  let counter = 2;
  while (usedPaths.has(candidate.toLowerCase())) {
    candidate = `${folder}/${baseTitle}-${shortSuffix}-${counter++}.md`;
  }
  usedPaths.add(candidate.toLowerCase());
  return candidate;
}

// ---------- IndexedDB handle persistence for File System Access API ----------

function openHandleDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, IDB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE);
      }
      if (!db.objectStoreNames.contains(IDB_CUSTOM_FILES_STORE)) {
        db.createObjectStore(IDB_CUSTOM_FILES_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function readIdbCustomFile(relativePath: string): Promise<{ content: string; mtimeMs: number; sizeBytes: number } | null> {
  try {
    const db = await openHandleDb();
    const record = await new Promise<{ content: string; mtimeMs: number; sizeBytes: number } | null>((resolve, reject) => {
      const tx = db.transaction(IDB_CUSTOM_FILES_STORE, 'readonly');
      const req = tx.objectStore(IDB_CUSTOM_FILES_STORE).get(relativePath);
      req.onsuccess = () => resolve((req.result as { content: string; mtimeMs: number; sizeBytes: number }) || null);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return record;
  } catch {
    return null;
  }
}

async function writeIdbCustomFile(relativePath: string, content: string): Promise<{ sizeBytes: number; mtimeMs: number }> {
  const mtimeMs = Date.now();
  const sizeBytes = new Blob([content]).size;
  const db = await openHandleDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(IDB_CUSTOM_FILES_STORE, 'readwrite');
    tx.objectStore(IDB_CUSTOM_FILES_STORE).put({ content, mtimeMs, sizeBytes }, relativePath);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
  return { sizeBytes, mtimeMs };
}

async function deleteIdbCustomFile(relativePath: string): Promise<void> {
  const db = await openHandleDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(IDB_CUSTOM_FILES_STORE, 'readwrite');
    tx.objectStore(IDB_CUSTOM_FILES_STORE).delete(relativePath);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

async function listIdbCustomFiles(): Promise<LocalDirectoryFileEntry[]> {
  try {
    const db = await openHandleDb();
    const files = await new Promise<LocalDirectoryFileEntry[]>((resolve, reject) => {
      const tx = db.transaction(IDB_CUSTOM_FILES_STORE, 'readonly');
      const store = tx.objectStore(IDB_CUSTOM_FILES_STORE);
      const result: LocalDirectoryFileEntry[] = [];
      const cursorReq = store.openCursor();
      cursorReq.onsuccess = () => {
        const cursor = cursorReq.result;
        if (!cursor) {
          resolve(result);
          return;
        }
        const val = cursor.value as { sizeBytes?: number; mtimeMs?: number };
        result.push({
          relativePath: String(cursor.key),
          sizeBytes: val?.sizeBytes ?? 0,
          mtimeMs: val?.mtimeMs ?? 0,
        });
        cursor.continue();
      };
      cursorReq.onerror = () => reject(cursorReq.error);
    });
    db.close();
    return files.sort((a, b) => b.mtimeMs - a.mtimeMs);
  } catch {
    return [];
  }
}

async function saveFsaHandleToIdb(handle: FileSystemDirectoryHandle | null): Promise<void> {
  try {
    const db = await openHandleDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      const store = tx.objectStore(IDB_STORE);
      if (handle) {
        store.put(handle, IDB_HANDLE_KEY);
      } else {
        store.delete(IDB_HANDLE_KEY);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch (err) {
    console.warn('Could not persist local folder handle in IndexedDB:', err);
  }
}

async function loadFsaHandleFromIdb(): Promise<FileSystemDirectoryHandle | null> {
  try {
    const db = await openHandleDb();
    const handle = await new Promise<FileSystemDirectoryHandle | null>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(IDB_HANDLE_KEY);
      req.onsuccess = () => resolve((req.result as FileSystemDirectoryHandle) || null);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return handle;
  } catch {
    return null;
  }
}

function saveLocalVaultMetaHint(name: string | null, dirPath: string | null) {
  try {
    if (typeof window === 'undefined') return;
    if (!name && !dirPath) {
      window.localStorage.removeItem(LOCAL_VAULT_META_STORAGE_KEY);
      return;
    }
    window.localStorage.setItem(
      LOCAL_VAULT_META_STORAGE_KEY,
      JSON.stringify({ directoryName: name, directoryPath: dirPath, updatedAt: new Date().toISOString() })
    );
  } catch {
    // Ignore
  }
}

export function getSavedLocalVaultHint(): { directoryName: string | null; directoryPath: string | null } {
  try {
    if (typeof window === 'undefined') return { directoryName: null, directoryPath: null };
    const raw = window.localStorage.getItem(LOCAL_VAULT_META_STORAGE_KEY);
    if (!raw) return { directoryName: null, directoryPath: null };
    const parsed = JSON.parse(raw);
    return {
      directoryName: typeof parsed?.directoryName === 'string' ? parsed.directoryName : null,
      directoryPath: typeof parsed?.directoryPath === 'string' ? parsed.directoryPath : null,
    };
  } catch {
    return { directoryName: null, directoryPath: null };
  }
}

function buildDefaultVaultBinding(): LocalVaultBindingRecord {
  const hint = getSavedLocalVaultHint();
  const driver = detectLocalVaultDriver();
  if (hint.directoryPath && driver === 'electron') {
    return {
      mode: 'electron-folder',
      targetLabel: hint.directoryName || hint.directoryPath.split(/[\\/]/).pop() || 'Local Folder',
      directoryName: hint.directoryName,
      directoryPath: hint.directoryPath,
      boundAt: null,
      lastSyncedAt: null,
      lastSyncWrittenCount: 0,
      lastSyncSkippedCount: 0,
      lastSyncDurationMs: null,
      lastActivity: 'Remembered desktop vault folder',
    };
  }
  if (hint.directoryName) {
    return {
      mode: driver === 'fsa' ? 'fsa-folder' : 'imported-folder',
      targetLabel: hint.directoryName,
      directoryName: hint.directoryName,
      directoryPath: hint.directoryPath,
      boundAt: null,
      lastSyncedAt: null,
      lastSyncWrittenCount: 0,
      lastSyncSkippedCount: 0,
      lastSyncDurationMs: null,
      lastActivity:
        driver === 'fsa'
          ? `Remembered folder “${hint.directoryName}”`
          : `Imported from “${hint.directoryName}” · Auto-saving in Browser Local Vault`,
    };
  }
  return {
    mode: 'browser-vault',
    targetLabel: 'Browser Local Vault',
    directoryName: null,
    directoryPath: null,
    boundAt: null,
    lastSyncedAt: null,
    lastSyncWrittenCount: 0,
    lastSyncSkippedCount: 0,
    lastSyncDurationMs: null,
    lastActivity: 'Auto-saving locally in Browser IndexedDB + localStorage',
  };
}

export function getPersistedVaultBinding(): LocalVaultBindingRecord {
  const fallback = buildDefaultVaultBinding();
  try {
    if (typeof window === 'undefined' || !window.localStorage) return fallback;
    const raw = window.localStorage.getItem(LOCAL_VAULT_BINDING_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<LocalVaultBindingRecord>;
    if (!parsed || typeof parsed !== 'object' || !parsed.mode) return fallback;
    return {
      mode: parsed.mode,
      targetLabel:
        typeof parsed.targetLabel === 'string' && parsed.targetLabel.trim()
          ? parsed.targetLabel
          : fallback.targetLabel,
      directoryName: typeof parsed.directoryName === 'string' ? parsed.directoryName : null,
      directoryPath: typeof parsed.directoryPath === 'string' ? parsed.directoryPath : null,
      boundAt: typeof parsed.boundAt === 'string' ? parsed.boundAt : null,
      lastSyncedAt: typeof parsed.lastSyncedAt === 'string' ? parsed.lastSyncedAt : null,
      lastSyncWrittenCount:
        typeof parsed.lastSyncWrittenCount === 'number' ? parsed.lastSyncWrittenCount : 0,
      lastSyncSkippedCount:
        typeof parsed.lastSyncSkippedCount === 'number' ? parsed.lastSyncSkippedCount : 0,
      lastSyncDurationMs:
        typeof parsed.lastSyncDurationMs === 'number' ? parsed.lastSyncDurationMs : null,
      lastActivity:
        typeof parsed.lastActivity === 'string' && parsed.lastActivity.trim()
          ? parsed.lastActivity
          : fallback.lastActivity,
    };
  } catch {
    return fallback;
  }
}

export function updatePersistedVaultBinding(
  patch: Partial<LocalVaultBindingRecord>
): LocalVaultBindingRecord {
  const current = getPersistedVaultBinding();
  const next: LocalVaultBindingRecord = {
    ...current,
    ...patch,
  };
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(LOCAL_VAULT_BINDING_STORAGE_KEY, JSON.stringify(next));
    }
  } catch {
    // Ignore storage errors
  }
  return next;
}

// ---------- Browser File System Access API helpers ----------

async function queryFsaPermission(
  handle: FileSystemDirectoryHandle,
  request: boolean
): Promise<'granted' | 'prompt' | 'denied'> {
  const anyHandle = handle as unknown as {
    queryPermission?: (opts: { mode: 'readwrite' }) => Promise<'granted' | 'prompt' | 'denied'>;
    requestPermission?: (opts: { mode: 'readwrite' }) => Promise<'granted' | 'prompt' | 'denied'>;
  };
  if (typeof anyHandle.queryPermission === 'function') {
    const current = await anyHandle.queryPermission({ mode: 'readwrite' });
    if (current === 'granted') return 'granted';
    if (!request) return current;
    if (typeof anyHandle.requestPermission === 'function') {
      return await anyHandle.requestPermission({ mode: 'readwrite' });
    }
  }
  return 'granted';
}

async function getOrCreateSubdir(
  root: FileSystemDirectoryHandle,
  segments: string[]
): Promise<FileSystemDirectoryHandle> {
  let current = root;
  for (const seg of segments) {
    if (!seg || seg === '.' || seg === '..') continue;
    current = await current.getDirectoryHandle(seg, { create: true });
  }
  return current;
}

async function writeFsaRelativeFile(
  root: FileSystemDirectoryHandle,
  relativePath: string,
  content: string
): Promise<void> {
  const parts = relativePath.split('/').filter(Boolean);
  const fileName = parts.pop();
  if (!fileName) return;
  const dir = await getOrCreateSubdir(root, parts);
  const fileHandle = await dir.getFileHandle(fileName, { create: true });
  const writable = await fileHandle.createWritable();
  await writable.write(content);
  await writable.close();
}

async function deleteFsaRelativeFile(
  root: FileSystemDirectoryHandle,
  relativePath: string
): Promise<void> {
  try {
    const parts = relativePath.split('/').filter(Boolean);
    const fileName = parts.pop();
    if (!fileName) return;
    let dir = root;
    for (const seg of parts) {
      dir = await dir.getDirectoryHandle(seg, { create: false });
    }
    await dir.removeEntry(fileName);
  } catch {
    // Already removed or missing
  }
}

async function readFsaVaultTree(root: FileSystemDirectoryHandle): Promise<{
  vaultJson: string | null;
  markdownFiles: Array<{ relativePath: string; content: string; mtimeMs: number }>;
  metaFiles: Array<{ docId: string; content: string; mtimeMs: number }>;
}> {
  let vaultJson: string | null = null;
  const markdownFiles: Array<{ relativePath: string; content: string; mtimeMs: number }> = [];
  const metaFiles: Array<{ docId: string; content: string; mtimeMs: number }> = [];

  async function walk(dir: FileSystemDirectoryHandle, prefix: string, depth: number) {
    if (depth > 4) return;
    const entries = (dir as unknown as { entries: () => AsyncIterable<[string, FileSystemHandle]> }).entries();
    for await (const [name, handle] of entries) {
      if (name === '.git' || name === 'node_modules' || name === '.DS_Store') continue;
      const rel = prefix ? `${prefix}/${name}` : name;

      if (handle.kind === 'directory') {
        if (name === SIDECAR_DIR && depth === 0) {
          await readSidecarDir(handle as FileSystemDirectoryHandle);
        } else if (!name.startsWith('.')) {
          await walk(handle as FileSystemDirectoryHandle, rel, depth + 1);
        }
      } else if (handle.kind === 'file' && name.toLowerCase().endsWith('.md')) {
        try {
          const file = await (handle as FileSystemFileHandle).getFile();
          const content = await file.text();
          markdownFiles.push({ relativePath: rel, content, mtimeMs: file.lastModified || 0 });
        } catch {
          // Skip unreadable file
        }
      }
    }
  }

  async function readSidecarDir(sidecar: FileSystemDirectoryHandle) {
    try {
      const vaultFileHandle = await sidecar.getFileHandle('vault.json', { create: false });
      const vaultFile = await vaultFileHandle.getFile();
      vaultJson = await vaultFile.text();
    } catch {
      vaultJson = null;
    }

    try {
      const metaDir = await sidecar.getDirectoryHandle('meta', { create: false });
      const entries = (metaDir as unknown as { entries: () => AsyncIterable<[string, FileSystemHandle]> }).entries();
      for await (const [name, handle] of entries) {
        if (handle.kind === 'file' && name.endsWith('.json')) {
          try {
            const f = await (handle as FileSystemFileHandle).getFile();
            metaFiles.push({
              docId: name.replace(/\.json$/, ''),
              content: await f.text(),
              mtimeMs: f.lastModified || 0,
            });
          } catch {
            // Skip
          }
        }
      }
    } catch {
      // No meta dir yet
    }
  }

  await walk(root, '', 0);
  return { vaultJson, markdownFiles, metaFiles };
}

// ---------- Parse raw disk files into Workspaces & JotDocuments ----------

function reconcileDiskSnapshot(raw: {
  vaultJson?: string | null;
  markdownFiles: Array<{ relativePath: string; content: string; mtimeMs: number }>;
  metaFiles: Array<{ docId: string; content: string; mtimeMs: number }>;
}): { workspaces: Workspace[]; documents: JotDocument[]; docFileMap: Record<string, string> } {
  let registry: SidecarVaultRegistry | null = null;
  if (raw.vaultJson) {
    try {
      registry = JSON.parse(raw.vaultJson) as SidecarVaultRegistry;
    } catch {
      registry = null;
    }
  }

  const metaByDocId = new Map<string, SidecarDocMeta>();
  const metaByRelPath = new Map<string, SidecarDocMeta>();
  for (const mf of raw.metaFiles) {
    try {
      const parsed = JSON.parse(mf.content) as SidecarDocMeta;
      if (parsed?.document?.id) {
        metaByDocId.set(parsed.document.id, parsed);
        if (parsed.relativePath) {
          metaByRelPath.set(parsed.relativePath.toLowerCase(), parsed);
        }
      }
    } catch {
      // Ignore corrupt sidecar
    }
  }

  const workspacesMap = new Map<string, Workspace>();
  if (registry?.workspaces?.length) {
    for (const ws of registry.workspaces) {
      workspacesMap.set(ws.id, { ...ws, documentIds: Array.isArray(ws.documentIds) ? [...ws.documentIds] : [] });
    }
  }

  const ensureWorkspaceByFolder = (folderName: string): Workspace => {
    const cleanName = folderName || 'My Workspace';
    for (const ws of workspacesMap.values()) {
      if (sanitizeFsSegment(ws.name).toLowerCase() === sanitizeFsSegment(cleanName).toLowerCase()) {
        return ws;
      }
    }
    const id =
      workspacesMap.size === 0
        ? 'ws-default-my-workspace'
        : `ws-local-${sanitizeFsSegment(cleanName).toLowerCase().replace(/\s+/g, '-')}-${Math.random().toString(36).slice(2, 6)}`;
    const now = new Date().toISOString();
    const created: Workspace = {
      id,
      name: cleanName,
      description: 'Local folder workspace',
      documentIds: [],
      createdAt: now,
      updatedAt: now,
    };
    workspacesMap.set(id, created);
    return created;
  };

  const docs: JotDocument[] = [];
  const docFileMap: Record<string, string> = {};
  const seenDocIds = new Set<string>();

  for (const mdFile of raw.markdownFiles) {
    const segments = mdFile.relativePath.split('/').filter(Boolean);
    const fileName = segments[segments.length - 1] || 'Untitled.md';
    const folderName = segments.length > 1 ? segments[0] : 'My Workspace';
    const ws = ensureWorkspaceByFolder(folderName);

    const sidecar = metaByRelPath.get(mdFile.relativePath.toLowerCase());
    // If sidecar exists AND the .md file wasn't modified externally after JottingLabs wrote it,
    // use the lossless rich Sidecar document!
    const externallyEdited =
      !sidecar || (mdFile.mtimeMs > 0 && sidecar.mdWrittenAtMs > 0 && mdFile.mtimeMs > sidecar.mdWrittenAtMs + 2500);

    let resolvedDoc: JotDocument;
    if (sidecar && !externallyEdited) {
      resolvedDoc = {
        ...sidecar.document,
        workspaceId: sidecar.document.workspaceId && workspacesMap.has(sidecar.document.workspaceId)
          ? sidecar.document.workspaceId
          : ws.id,
      };
    } else {
      const parsed = importMarkdownToDocument(mdFile.content, fileName);
      const existingMeta = metaByDocId.get(parsed.id) || sidecar;
      resolvedDoc = {
        ...parsed,
        id: existingMeta?.document?.id || parsed.id,
        workspaceId:
          parsed.workspaceId && workspacesMap.has(parsed.workspaceId)
            ? parsed.workspaceId
            : existingMeta?.document?.workspaceId && workspacesMap.has(existingMeta.document.workspaceId)
            ? existingMeta.document.workspaceId
            : ws.id,
        pageLayout: existingMeta?.document?.pageLayout || parsed.pageLayout,
        properties: existingMeta?.document?.properties || parsed.properties,
      };
    }

    if (!seenDocIds.has(resolvedDoc.id)) {
      seenDocIds.add(resolvedDoc.id);
      docs.push(resolvedDoc);
      docFileMap[resolvedDoc.id] = mdFile.relativePath;
      const targetWs = workspacesMap.get(resolvedDoc.workspaceId || ws.id) || ws;
      if (!targetWs.documentIds.includes(resolvedDoc.id)) {
        targetWs.documentIds.push(resolvedDoc.id);
      }
    }
  }

  // Ensure at least one workspace exists
  if (workspacesMap.size === 0) {
    ensureWorkspaceByFolder('My Workspace');
  }

  return {
    workspaces: Array.from(workspacesMap.values()),
    documents: docs,
    docFileMap,
  };
}

// ---------- Public Local Folder Vault API ----------

export async function inspectExistingLocalVault(): Promise<{
  driver: LocalVaultDriverKind;
  permission: LocalVaultPermissionState;
  directoryName: string | null;
  directoryPath: string | null;
  binding: LocalVaultBindingRecord;
}> {
  const driver = detectLocalVaultDriver();
  const existingBinding = getPersistedVaultBinding();

  if (driver === 'electron' && window.jottingDesktop) {
    const saved = await window.jottingDesktop.getSavedVaultDirectory();
    if (saved?.directoryPath) {
      activeElectronPath = saved.directoryPath;
      activeDirectoryName = saved.directoryName;
      saveLocalVaultMetaHint(saved.directoryName, saved.directoryPath);
      const binding = updatePersistedVaultBinding({
        mode: 'electron-folder',
        targetLabel: saved.directoryName || 'Desktop Folder',
        directoryName: saved.directoryName,
        directoryPath: saved.directoryPath,
        boundAt: existingBinding.boundAt || new Date().toISOString(),
        lastActivity: existingBinding.lastActivity || 'Connected to native desktop folder',
      });
      return {
        driver: 'electron',
        permission: 'granted',
        directoryName: saved.directoryName,
        directoryPath: saved.directoryPath,
        binding,
      };
    }
    const binding = updatePersistedVaultBinding({
      mode: 'browser-vault',
      targetLabel: 'Browser Local Vault',
      directoryName: null,
      directoryPath: null,
      lastActivity: 'Auto-saving locally in Browser IndexedDB + localStorage',
    });
    return {
      driver: 'electron',
      permission: 'unconfigured',
      directoryName: null,
      directoryPath: null,
      binding,
    };
  }

  if (driver === 'fsa') {
    const handle = activeFsaHandle || (await loadFsaHandleFromIdb());
    if (handle) {
      activeFsaHandle = handle;
      activeDirectoryName = handle.name;
      saveLocalVaultMetaHint(handle.name, null);
      const perm = await queryFsaPermission(handle, false);
      const permissionState: LocalVaultPermissionState =
        perm === 'granted' ? 'granted' : 'needs-reconnect';
      const binding = updatePersistedVaultBinding({
        mode: 'fsa-folder',
        targetLabel: handle.name,
        directoryName: handle.name,
        directoryPath: null,
        boundAt: existingBinding.boundAt || new Date().toISOString(),
        lastActivity:
          permissionState === 'granted'
            ? existingBinding.lastActivity || `Fixed to browser folder “${handle.name}”`
            : `Permission needed to resume “${handle.name}”`,
      });
      return {
        driver: 'fsa',
        permission: permissionState,
        directoryName: handle.name,
        directoryPath: null,
        binding,
      };
    }
    const rememberedMode =
      existingBinding.mode === 'imported-folder' && existingBinding.directoryName
        ? 'imported-folder'
        : 'browser-vault';
    const binding = updatePersistedVaultBinding({
      mode: rememberedMode,
      targetLabel:
        rememberedMode === 'imported-folder' && existingBinding.directoryName
          ? existingBinding.directoryName
          : 'Browser Local Vault',
      directoryName: rememberedMode === 'imported-folder' ? existingBinding.directoryName : null,
      directoryPath: null,
      lastActivity:
        rememberedMode === 'imported-folder' && existingBinding.directoryName
          ? `Imported from “${existingBinding.directoryName}” · Saved in Browser Local Vault`
          : 'Auto-saving locally in Browser IndexedDB + localStorage',
    });
    return {
      driver: 'fsa',
      permission: 'unconfigured',
      directoryName: binding.directoryName,
      directoryPath: null,
      binding,
    };
  }

  // IndexedDB / embedded fallback — preserve remembered imported folder or browser vault binding
  const hint = getSavedLocalVaultHint();
  const rememberedName = existingBinding.directoryName || hint.directoryName;
  const resolvedMode: LocalVaultBindingMode =
    rememberedName && (existingBinding.mode === 'imported-folder' || existingBinding.mode === 'fsa-folder')
      ? 'imported-folder'
      : 'browser-vault';
  const binding = updatePersistedVaultBinding({
    mode: resolvedMode,
    targetLabel: rememberedName && resolvedMode === 'imported-folder' ? rememberedName : 'Browser Local Vault',
    directoryName: resolvedMode === 'imported-folder' ? rememberedName : null,
    directoryPath: null,
    lastActivity:
      resolvedMode === 'imported-folder' && rememberedName
        ? `Imported from “${rememberedName}” · Saved in Browser Local Vault`
        : 'Auto-saving locally in Browser IndexedDB + localStorage',
  });
  return {
    driver: 'indexeddb',
    permission: 'unsupported',
    directoryName: binding.directoryName,
    directoryPath: null,
    binding,
  };
}

export async function pickLocalVaultFolder(): Promise<{
  ok: boolean;
  canceled?: boolean;
  driver: LocalVaultDriverKind;
  directoryName: string | null;
  directoryPath: string | null;
  error?: string;
}> {
  const driver = detectLocalVaultDriver();

  if (driver === 'electron' && window.jottingDesktop) {
    const picked = await window.jottingDesktop.pickVaultDirectory();
    if (picked.canceled || !picked.directoryPath) {
      return { ok: false, canceled: true, driver: 'electron', directoryName: null, directoryPath: null };
    }
    activeElectronPath = picked.directoryPath;
    activeDirectoryName = picked.directoryName || picked.directoryPath.split(/[\\/]/).pop() || 'Local Vault';
    resetIncrementalSyncCache();
    saveLocalVaultMetaHint(activeDirectoryName, activeElectronPath);
    updatePersistedVaultBinding({
      mode: 'electron-folder',
      targetLabel: activeDirectoryName,
      directoryName: activeDirectoryName,
      directoryPath: activeElectronPath,
      boundAt: new Date().toISOString(),
      lastActivity: `Fixed to desktop folder “${activeDirectoryName}”`,
    });
    return {
      ok: true,
      driver: 'electron',
      directoryName: activeDirectoryName,
      directoryPath: activeElectronPath,
    };
  }

  if (driver === 'fsa' && typeof window.showDirectoryPicker === 'function' && !isCrossOriginSubframe()) {
    try {
      const handle = await window.showDirectoryPicker({
        id: 'jottinglabs-local-vault',
        mode: 'readwrite',
        startIn: 'documents',
      });
      const perm = await queryFsaPermission(handle, true);
      if (perm !== 'granted') {
        return {
          ok: false,
          driver: 'fsa',
          directoryName: handle.name,
          directoryPath: null,
          error: 'Read/write permission was not granted for the selected folder.',
        };
      }
      activeFsaHandle = handle;
      activeDirectoryName = handle.name;
      resetIncrementalSyncCache();
      await saveFsaHandleToIdb(handle);
      saveLocalVaultMetaHint(handle.name, null);
      updatePersistedVaultBinding({
        mode: 'fsa-folder',
        targetLabel: handle.name,
        directoryName: handle.name,
        directoryPath: null,
        boundAt: new Date().toISOString(),
        lastActivity: `Fixed to browser folder “${handle.name}”`,
      });
      return { ok: true, driver: 'fsa', directoryName: handle.name, directoryPath: null };
    } catch (err: any) {
      if (err?.name === 'AbortError') {
        return { ok: false, canceled: true, driver: 'fsa', directoryName: null, directoryPath: null };
      }
      const isSubframeBlocked =
        err?.name === 'SecurityError' ||
        /cross origin|sub frame|file picker/i.test(String(err?.message || ''));
      return {
        ok: false,
        driver: isSubframeBlocked ? 'indexeddb' : 'fsa',
        directoryName: isSubframeBlocked ? 'Browser Local Vault' : null,
        directoryPath: null,
        error: isSubframeBlocked
          ? 'Live folder sync cannot open inside an embedded preview frame. Open JottingLabs in a new tab for live folder sync, or use Import Folder below.'
          : err?.message || 'Unable to access local folder.',
      };
    }
  }

  return {
    ok: false,
    driver: 'indexeddb',
    directoryName: 'Browser Local Vault',
    directoryPath: null,
    error: isCrossOriginSubframe()
      ? 'Live folder sync cannot open inside an embedded preview frame. Open JottingLabs in a new tab for live folder sync, or use Import Folder below.'
      : 'Direct folder access requires Chrome, Edge, or the JottingLabs Desktop App. Using offline browser storage instead.',
  };
}

export async function reconnectLocalVaultFolder(): Promise<boolean> {
  const driver = detectLocalVaultDriver();
  if (driver === 'electron') {
    const info = await inspectExistingLocalVault();
    return info.permission === 'granted';
  }
  if (driver === 'fsa') {
    const handle = activeFsaHandle || (await loadFsaHandleFromIdb());
    if (!handle) return false;
    const perm = await queryFsaPermission(handle, true);
    if (perm === 'granted') {
      activeFsaHandle = handle;
      activeDirectoryName = handle.name;
      saveLocalVaultMetaHint(handle.name, null);
      updatePersistedVaultBinding({
        mode: 'fsa-folder',
        targetLabel: handle.name,
        directoryName: handle.name,
        directoryPath: null,
        lastActivity: `Reconnected to “${handle.name}”`,
      });
      return true;
    }
  }
  return false;
}

export async function disconnectLocalVaultFolder(): Promise<void> {
  activeFsaHandle = null;
  activeElectronPath = null;
  activeDirectoryName = null;
  activeDocFileMap = {};
  resetIncrementalSyncCache();
  saveLocalVaultMetaHint(null, null);
  updatePersistedVaultBinding({
    mode: 'browser-vault',
    targetLabel: 'Browser Local Vault',
    directoryName: null,
    directoryPath: null,
    boundAt: new Date().toISOString(),
    lastActivity: 'Folder disconnected · Auto-saving in Browser Local Vault',
  });
  await saveFsaHandleToIdb(null);
  if (window.jottingDesktop?.unwatchVaultDirectory) {
    await window.jottingDesktop.unwatchVaultDirectory();
  }
  if (window.jottingDesktop?.clearSavedVaultDirectory) {
    await window.jottingDesktop.clearSavedVaultDirectory();
  }
}

function seedIncrementalSignatures(documents: JotDocument[], workspaces: Workspace[], docFileMap: Record<string, string>) {
  const nextSigs = new Map<string, string>();
  for (const doc of documents) {
    if (doc.isDeleted) continue;
    const rel = docFileMap[doc.id];
    if (rel) {
      nextSigs.set(doc.id, computeDocSyncSignature(doc, rel));
    }
  }
  lastWrittenDocSignatures = nextSigs;
  lastWrittenRegistrySignature = fnv1aHash(JSON.stringify({ workspaces, docFileMap }));
}

export async function loadVaultFromLocalFolder(): Promise<{
  ok: boolean;
  workspaces: Workspace[];
  documents: JotDocument[];
  error?: string;
}> {
  const driver = detectLocalVaultDriver();

  if (driver === 'electron' && window.jottingDesktop && activeElectronPath) {
    const res = await window.jottingDesktop.readVaultFiles(activeElectronPath);
    if (!res.ok) {
      return { ok: false, workspaces: [], documents: [], error: res.error || 'Failed to read local vault folder.' };
    }
    const reconciled = reconcileDiskSnapshot(res);
    activeDocFileMap = reconciled.docFileMap;
    seedIncrementalSignatures(reconciled.documents, reconciled.workspaces, reconciled.docFileMap);
    updatePersistedVaultBinding({
      lastSyncedAt: new Date().toISOString(),
      lastActivity: `Loaded ${reconciled.documents.length} notes from desktop folder`,
    });
    return { ok: true, workspaces: reconciled.workspaces, documents: reconciled.documents };
  }

  if (driver === 'fsa' && activeFsaHandle) {
    const perm = await queryFsaPermission(activeFsaHandle, false);
    if (perm !== 'granted') {
      return { ok: false, workspaces: [], documents: [], error: 'Folder permission needs reconnection.' };
    }
    const raw = await readFsaVaultTree(activeFsaHandle);
    const reconciled = reconcileDiskSnapshot(raw);
    activeDocFileMap = reconciled.docFileMap;
    seedIncrementalSignatures(reconciled.documents, reconciled.workspaces, reconciled.docFileMap);
    updatePersistedVaultBinding({
      lastSyncedAt: new Date().toISOString(),
      lastActivity: `Loaded ${reconciled.documents.length} notes from “${activeFsaHandle.name}”`,
    });
    return { ok: true, workspaces: reconciled.workspaces, documents: reconciled.documents };
  }

  return { ok: false, workspaces: [], documents: [], error: 'No local folder is currently connected.' };
}

async function performVaultSyncToLocalFolder(
  workspaces: Workspace[],
  documents: JotDocument[],
  options?: { forceFullSync?: boolean }
): Promise<{ ok: boolean; writtenCount: number; skippedCount: number; durationMs: number; syncedAt: string; error?: string }> {
  const driver = detectLocalVaultDriver();
  const syncedAt = new Date().toISOString();
  const startedAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const forceFull = Boolean(options?.forceFullSync);

  const useBrowserVault =
    driver === 'indexeddb' ||
    (driver === 'fsa' && !activeFsaHandle) ||
    (driver === 'electron' && !activeElectronPath);

  if (driver === 'fsa' && activeFsaHandle) {
    const perm = await queryFsaPermission(activeFsaHandle, false);
    if (perm !== 'granted') {
      return {
        ok: false,
        writtenCount: 0,
        skippedCount: 0,
        durationMs: 0,
        syncedAt,
        error: 'Folder permission needs reconnection. Click Reconnect Folder to resume live disk sync.',
      };
    }
  }

  const writeFile = async (relPath: string, content: string) => {
    if (driver === 'electron' && window.jottingDesktop && activeElectronPath) {
      const r = await window.jottingDesktop.writeRelativeFile(activeElectronPath, relPath, content);
      if (!r.ok) throw new Error(r.error || `Failed writing ${relPath}`);
      return;
    }
    if (driver === 'fsa' && activeFsaHandle) {
      await writeFsaRelativeFile(activeFsaHandle, relPath, content);
      return;
    }
    if (!relPath.startsWith(`${SIDECAR_DIR}/`)) {
      await writeIdbCustomFile(relPath, content);
    }
  };

  const deleteFile = async (relPath: string) => {
    if (driver === 'electron' && window.jottingDesktop && activeElectronPath) {
      await window.jottingDesktop.deleteRelativeFile(activeElectronPath, relPath);
      return;
    }
    if (driver === 'fsa' && activeFsaHandle) {
      await deleteFsaRelativeFile(activeFsaHandle, relPath);
      return;
    }
    if (!relPath.startsWith(`${SIDECAR_DIR}/`)) {
      await deleteIdbCustomFile(relPath);
    }
  };

  try {
    const usedPaths = new Set<string>();
    const nextDocFileMap: Record<string, string> = {};
    const nextDocSignatures = new Map<string, string>();
    const nowMs = Date.now();
    let writtenCount = 0;
    let skippedCount = 0;

    for (const doc of documents) {
      const prevRelPath = activeDocFileMap[doc.id];

      if (doc.isDeleted) {
        const trashSig = `trash|${fnv1aHash(JSON.stringify(doc))}`;
        if (forceFull || lastWrittenDocSignatures.get(doc.id) !== trashSig || prevRelPath) {
          if (!useBrowserVault) {
            const trashRel = `${SIDECAR_DIR}/trash/${sanitizeFsSegment(doc.id, 'deleted')}.md`;
            await writeFile(trashRel, exportDocumentToMarkdown(doc));
          }
          if (prevRelPath) {
            await deleteFile(prevRelPath);
          }
          writtenCount++;
        } else {
          skippedCount++;
        }
        nextDocSignatures.set(doc.id, trashSig);
        continue;
      }

      const targetRelPath = buildUniqueRelativePath(doc, workspaces, usedPaths);
      nextDocFileMap[doc.id] = targetRelPath;

      const sig = computeDocSyncSignature(doc, targetRelPath);
      nextDocSignatures.set(doc.id, sig);

      // Incremental O(1) dirty-doc check: skip unchanged notes completely
      if (!forceFull && lastWrittenDocSignatures.get(doc.id) === sig && prevRelPath === targetRelPath) {
        skippedCount++;
        continue;
      }

      // Write human-readable Markdown with YAML frontmatter
      const mdContent = exportDocumentToMarkdown(doc);
      await writeFile(targetRelPath, mdContent);

      // Write lossless sidecar metadata on real disk folders
      if (!useBrowserVault) {
        const sidecarMeta: SidecarDocMeta = {
          version: '1.0',
          docId: doc.id,
          mdWrittenAtMs: nowMs,
          relativePath: targetRelPath,
          document: doc,
        };
        await writeFile(
          `${SIDECAR_DIR}/meta/${sanitizeFsSegment(doc.id, 'doc')}.json`,
          JSON.stringify(sidecarMeta, null, 2)
        );
      }

      // Clean up previous filename if note was renamed or moved between workspaces
      if (prevRelPath && prevRelPath !== targetRelPath) {
        await deleteFile(prevRelPath);
      }

      writtenCount++;
    }

    // Clean up any files whose documents were permanently deleted
    const activeDocIds = new Set(documents.filter((d) => !d.isDeleted).map((d) => d.id));
    for (const [oldDocId, oldRelPath] of Object.entries(activeDocFileMap)) {
      if (!activeDocIds.has(oldDocId)) {
        await deleteFile(oldRelPath);
        if (!useBrowserVault) {
          await deleteFile(`${SIDECAR_DIR}/meta/${sanitizeFsSegment(oldDocId, 'doc')}.json`);
        }
      }
    }

    if (!useBrowserVault) {
      const registrySig = fnv1aHash(JSON.stringify({ workspaces, docFileMap: nextDocFileMap }));
      if (forceFull || registrySig !== lastWrittenRegistrySignature || writtenCount > 0) {
        const registry: SidecarVaultRegistry = {
          version: '1.0',
          updatedAt: syncedAt,
          workspaces,
          docFileMap: nextDocFileMap,
        };
        await writeFile(`${SIDECAR_DIR}/vault.json`, JSON.stringify(registry, null, 2));
        lastWrittenRegistrySignature = registrySig;
      }
    }

    activeDocFileMap = nextDocFileMap;
    lastWrittenDocSignatures = nextDocSignatures;

    const durationMs = Math.max(
      1,
      Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - startedAt)
    );
    lastSyncDurationMs = durationMs;
    lastSyncWrittenCount = writtenCount;
    lastSyncSkippedCount = skippedCount;

    const destLabel = useBrowserVault ? 'Browser Vault' : 'disk';
    updatePersistedVaultBinding({
      lastSyncedAt: syncedAt,
      lastSyncWrittenCount: writtenCount,
      lastSyncSkippedCount: skippedCount,
      lastSyncDurationMs: durationMs,
      lastActivity:
        writtenCount > 0
          ? `Saved ${writtenCount} note${writtenCount === 1 ? '' : 's'} to ${destLabel} (${durationMs}ms)`
          : `Verified ${skippedCount} unchanged note${skippedCount === 1 ? '' : 's'} in ${destLabel}`,
    });

    return { ok: true, writtenCount, skippedCount, durationMs, syncedAt };
  } catch (err: any) {
    return {
      ok: false,
      writtenCount: 0,
      skippedCount: 0,
      durationMs: 0,
      syncedAt,
      error: err?.message || 'Failed syncing files to local storage.',
    };
  }
}

export function syncVaultToLocalFolder(
  workspaces: Workspace[],
  documents: JotDocument[],
  options?: { forceFullSync?: boolean }
): Promise<{ ok: boolean; writtenCount: number; skippedCount: number; durationMs: number; syncedAt: string; error?: string }> {
  const run = syncMutexChain.then(() => performVaultSyncToLocalFolder(workspaces, documents, options));
  syncMutexChain = run.catch(() => undefined);
  return run;
}

// ---------- Direct File Read / Write / Delete inside User's Connected Directory ----------

async function readFsaRelativeFile(
  root: FileSystemDirectoryHandle,
  relativePath: string
): Promise<{ content: string; sizeBytes: number; mtimeMs: number }> {
  const parts = relativePath.split('/').filter(Boolean);
  const fileName = parts.pop();
  if (!fileName) throw new Error('Invalid file path.');
  let dir = root;
  for (const seg of parts) {
    dir = await dir.getDirectoryHandle(seg, { create: false });
  }
  const fileHandle = await dir.getFileHandle(fileName, { create: false });
  const file = await fileHandle.getFile();
  const content = await file.text();
  return { content, sizeBytes: file.size, mtimeMs: file.lastModified || Date.now() };
}

async function listFsaDirectoryFiles(root: FileSystemDirectoryHandle): Promise<{
  files: LocalDirectoryFileEntry[];
  totalBytes: number;
}> {
  const files: LocalDirectoryFileEntry[] = [];
  let totalBytes = 0;

  async function walk(dir: FileSystemDirectoryHandle, prefix: string, depth: number) {
    if (depth > 4 || files.length >= 400) return;
    const entries = (dir as unknown as { entries: () => AsyncIterable<[string, FileSystemHandle]> }).entries();
    for await (const [name, handle] of entries) {
      if (name.startsWith('.') || name === 'node_modules') continue;
      const rel = prefix ? `${prefix}/${name}` : name;
      if (handle.kind === 'directory') {
        await walk(handle as FileSystemDirectoryHandle, rel, depth + 1);
      } else if (handle.kind === 'file') {
        try {
          const f = await (handle as FileSystemFileHandle).getFile();
          totalBytes += f.size;
          files.push({ relativePath: rel, sizeBytes: f.size, mtimeMs: f.lastModified || 0 });
        } catch {
          // Skip unreadable
        }
      }
    }
  }

  await walk(root, '', 0);
  files.sort((a, b) => b.mtimeMs - a.mtimeMs);
  return { files, totalBytes };
}

export async function readCustomFileFromLocalFolder(relativePath: string): Promise<{
  ok: boolean;
  relativePath?: string;
  content?: string;
  sizeBytes?: number;
  mtimeMs?: number;
  error?: string;
}> {
  const safePath = sanitizeRelativeFilePath(relativePath);
  if (!safePath) {
    return { ok: false, error: 'Invalid relative file path.' };
  }
  const driver = detectLocalVaultDriver();

  try {
    if (driver === 'electron' && window.jottingDesktop && activeElectronPath) {
      const res = await window.jottingDesktop.readRelativeFile(activeElectronPath, safePath);
      if (!res.ok) return { ok: false, error: res.error || 'Could not read file.' };
      return { ok: true, relativePath: safePath, content: res.content ?? '', sizeBytes: res.sizeBytes, mtimeMs: res.mtimeMs };
    }
    if (driver === 'fsa' && activeFsaHandle) {
      const perm = await queryFsaPermission(activeFsaHandle, false);
      if (perm !== 'granted') return { ok: false, error: 'Folder permission needs reconnection.' };
      const res = await readFsaRelativeFile(activeFsaHandle, safePath);
      return { ok: true, relativePath: safePath, ...res };
    }
    const idbFile = await readIdbCustomFile(safePath);
    if (!idbFile) return { ok: false, error: 'File not found in local storage.' };
    return { ok: true, relativePath: safePath, ...idbFile };
  } catch (err: any) {
    return { ok: false, error: err?.message || 'Failed reading file.' };
  }
}

export async function writeCustomFileToLocalFolder(
  relativePath: string,
  content: string
): Promise<{ ok: boolean; relativePath?: string; sizeBytes?: number; error?: string }> {
  const safePath = sanitizeRelativeFilePath(relativePath);
  if (!safePath) {
    return { ok: false, error: 'Invalid relative file path. Avoid leading slashes or "..".' };
  }
  const driver = detectLocalVaultDriver();

  try {
    if (driver === 'electron' && window.jottingDesktop && activeElectronPath) {
      const res = await window.jottingDesktop.writeRelativeFile(activeElectronPath, safePath, content);
      if (!res.ok) return { ok: false, error: res.error || 'Failed writing file.' };
      return { ok: true, relativePath: safePath, sizeBytes: res.sizeBytes };
    }
    if (driver === 'fsa' && activeFsaHandle) {
      const perm = await queryFsaPermission(activeFsaHandle, false);
      if (perm !== 'granted') return { ok: false, error: 'Folder permission needs reconnection.' };
      await writeFsaRelativeFile(activeFsaHandle, safePath, content);
      return { ok: true, relativePath: safePath, sizeBytes: new Blob([content]).size };
    }
    const saved = await writeIdbCustomFile(safePath, content);
    return { ok: true, relativePath: safePath, sizeBytes: saved.sizeBytes };
  } catch (err: any) {
    return { ok: false, error: err?.message || 'Failed writing file to directory.' };
  }
}

export async function deleteCustomFileFromLocalFolder(relativePath: string): Promise<{ ok: boolean; error?: string }> {
  const safePath = sanitizeRelativeFilePath(relativePath);
  if (!safePath) {
    return { ok: false, error: 'Invalid relative file path.' };
  }
  const driver = detectLocalVaultDriver();

  try {
    if (driver === 'electron' && window.jottingDesktop && activeElectronPath) {
      return await window.jottingDesktop.deleteRelativeFile(activeElectronPath, safePath);
    }
    if (driver === 'fsa' && activeFsaHandle) {
      await deleteFsaRelativeFile(activeFsaHandle, safePath);
      return { ok: true };
    }
    await deleteIdbCustomFile(safePath);
    return { ok: true };
  } catch (err: any) {
    return { ok: false, error: err?.message || 'Failed deleting file.' };
  }
}

// ---------- Real-Time System Memory & Directory Storage Inspector ----------

export async function getSystemMemoryAndDirectorySnapshot(): Promise<SystemMemoryAndDirectorySnapshot> {
  const driver = detectLocalVaultDriver();
  const hardwareConcurrency =
    typeof navigator !== 'undefined' && typeof navigator.hardwareConcurrency === 'number'
      ? navigator.hardwareConcurrency
      : 1;
  const deviceMemoryGb =
    typeof navigator !== 'undefined' && typeof (navigator as unknown as { deviceMemory?: number }).deviceMemory === 'number'
      ? (navigator as unknown as { deviceMemory: number }).deviceMemory
      : null;

  const perfMem =
    typeof performance !== 'undefined'
      ? (performance as unknown as {
          memory?: { usedJSHeapSize?: number; totalJSHeapSize?: number; jsHeapSizeLimit?: number };
        }).memory
      : undefined;

  let storageUsageBytes: number | null = null;
  let storageQuotaBytes: number | null = null;
  let storagePersisted: boolean | null = null;

  if (typeof navigator !== 'undefined' && navigator.storage) {
    try {
      const est = await navigator.storage.estimate();
      storageUsageBytes = typeof est.usage === 'number' ? est.usage : null;
      storageQuotaBytes = typeof est.quota === 'number' ? est.quota : null;
    } catch {
      // Ignore estimate errors
    }
    try {
      if (typeof navigator.storage.persisted === 'function') {
        storagePersisted = await navigator.storage.persisted();
      }
    } catch {
      // Ignore
    }
  }

  if (driver === 'electron' && window.jottingDesktop?.getSystemStats) {
    const stats = await window.jottingDesktop.getSystemStats(activeElectronPath);
    return {
      driver: 'electron',
      directoryName: activeDirectoryName,
      directoryPath: activeElectronPath,
      totalSystemMemoryBytes: stats.totalMemoryBytes || null,
      freeSystemMemoryBytes: stats.freeMemoryBytes || null,
      processRssBytes: stats.processRssBytes || null,
      jsHeapUsedBytes: stats.heapUsedBytes || perfMem?.usedJSHeapSize || null,
      jsHeapLimitBytes: perfMem?.jsHeapSizeLimit || null,
      deviceMemoryGb: stats.totalMemoryBytes ? Math.round(stats.totalMemoryBytes / (1024 ** 3)) : deviceMemoryGb,
      hardwareConcurrency: stats.cpuCount || hardwareConcurrency,
      storageUsageBytes,
      storageQuotaBytes,
      storagePersisted,
      directoryFileCount: stats.directoryFileCount || 0,
      directoryTotalBytes: stats.directoryTotalBytes || 0,
      directoryFiles: stats.directoryFiles || [],
      lastSyncDurationMs,
      lastSyncWrittenCount,
      lastSyncSkippedCount,
    };
  }

  let directoryFiles: LocalDirectoryFileEntry[] = [];
  let directoryTotalBytes = 0;

  if (driver === 'fsa' && activeFsaHandle) {
    try {
      const perm = await queryFsaPermission(activeFsaHandle, false);
      if (perm === 'granted') {
        const listed = await listFsaDirectoryFiles(activeFsaHandle);
        directoryFiles = listed.files;
        directoryTotalBytes = listed.totalBytes;
      }
    } catch {
      // Ignore listing error
    }
  } else {
    directoryFiles = await listIdbCustomFiles();
    directoryTotalBytes = directoryFiles.reduce((sum, f) => sum + f.sizeBytes, 0);
  }

  return {
    driver,
    directoryName: activeDirectoryName || getSavedLocalVaultHint().directoryName,
    directoryPath: activeElectronPath || getSavedLocalVaultHint().directoryPath,
    totalSystemMemoryBytes: deviceMemoryGb ? deviceMemoryGb * 1024 ** 3 : null,
    freeSystemMemoryBytes: null,
    processRssBytes: null,
    jsHeapUsedBytes: perfMem?.usedJSHeapSize ?? null,
    jsHeapLimitBytes: perfMem?.jsHeapSizeLimit ?? null,
    deviceMemoryGb,
    hardwareConcurrency,
    storageUsageBytes,
    storageQuotaBytes,
    storagePersisted,
    directoryFileCount: directoryFiles.length,
    directoryTotalBytes,
    directoryFiles,
    lastSyncDurationMs,
    lastSyncWrittenCount,
    lastSyncSkippedCount,
  };
}

export async function startWatchingActiveLocalVault(
  onExternalChange: (filename: string | null) => void
): Promise<() => void> {
  if (
    detectLocalVaultDriver() === 'electron' &&
    window.jottingDesktop?.watchVaultDirectory &&
    window.jottingDesktop?.onVaultExternalChange &&
    activeElectronPath
  ) {
    await window.jottingDesktop.watchVaultDirectory(activeElectronPath);
    const unsub = window.jottingDesktop.onVaultExternalChange((ev) => {
      onExternalChange(ev?.filename || null);
    });
    return () => {
      unsub();
      window.jottingDesktop?.unwatchVaultDirectory?.().catch(() => {});
    };
  }
  return () => {};
}

export async function revealActiveLocalVaultInOs(): Promise<void> {
  if (window.jottingDesktop?.revealVaultInOs && activeElectronPath) {
    await window.jottingDesktop.revealVaultInOs(activeElectronPath);
  }
}

export function getActiveLocalFolderName(): string | null {
  return activeDirectoryName || getSavedLocalVaultHint().directoryName;
}

export function getActiveLocalFolderPath(): string | null {
  return activeElectronPath || getSavedLocalVaultHint().directoryPath;
}

/**
 * Generates a complete, Obsidian-compatible ZIP archive containing all Markdown notes
 * organized by workspace folder plus the lossless .jottinglabs/ sidecar directory.
 * Available in both Free Local Mode and Pro Cloud Mode as an anytime backup.
 */
export async function exportVaultAsMarkdownZip(
  workspaces: Workspace[],
  documents: JotDocument[],
  vaultLabel = 'JottingLabs-Vault'
): Promise<{ filename: string; docCount: number; byteSize: number }> {
  const zip = new JSZip();
  const usedPaths = new Set<string>();
  const docFileMap: Record<string, string> = {};
  const nowMs = Date.now();
  const activeDocs = documents.filter((d) => !d.isDeleted);

  for (const doc of activeDocs) {
    const relPath = buildUniqueRelativePath(doc, workspaces, usedPaths);
    docFileMap[doc.id] = relPath;
    zip.file(relPath, exportDocumentToMarkdown(doc));

    const sidecarMeta: SidecarDocMeta = {
      version: '1.0',
      docId: doc.id,
      mdWrittenAtMs: nowMs,
      relativePath: relPath,
      document: doc,
    };
    zip.file(
      `${SIDECAR_DIR}/meta/${sanitizeFsSegment(doc.id, 'doc')}.json`,
      JSON.stringify(sidecarMeta, null, 2)
    );
  }

  const registry: SidecarVaultRegistry = {
    version: '1.0',
    updatedAt: new Date().toISOString(),
    workspaces,
    docFileMap,
  };
  zip.file(`${SIDECAR_DIR}/vault.json`, JSON.stringify(registry, null, 2));

  const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
  const dateStr = new Date().toISOString().split('T')[0];
  const filename = `${sanitizeFsSegment(vaultLabel, 'JottingLabs-Vault')}_${dateStr}.zip`;

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);

  return { filename, docCount: activeDocs.length, byteSize: blob.size };
}

/**
 * Universal folder import using standard `<input type="file" webkitdirectory>`,
 * which works inside cross-origin embedded frames (like AI Studio preview) and all browsers.
 */
export async function importLocalFolderViaFileInput(): Promise<{
  ok: boolean;
  canceled?: boolean;
  directoryName: string | null;
  workspaces: Workspace[];
  documents: JotDocument[];
  error?: string;
}> {
  if (typeof document === 'undefined') {
    return { ok: false, directoryName: null, workspaces: [], documents: [], error: 'Browser document unavailable.' };
  }

  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.multiple = true;
    input.setAttribute('webkitdirectory', '');
    input.setAttribute('directory', '');
    input.style.display = 'none';
    let settled = false;

    const finish = (result: {
      ok: boolean;
      canceled?: boolean;
      directoryName: string | null;
      workspaces: Workspace[];
      documents: JotDocument[];
      error?: string;
    }) => {
      if (settled) return;
      settled = true;
      input.remove();
      resolve(result);
    };

    input.addEventListener('change', async () => {
      const fileList = Array.from(input.files || []);
      if (fileList.length === 0) {
        finish({ ok: false, canceled: true, directoryName: null, workspaces: [], documents: [] });
        return;
      }

      try {
        let rootFolderName: string | null = null;
        let vaultJson: string | null = null;
        const markdownFiles: Array<{ relativePath: string; content: string; mtimeMs: number }> = [];
        const metaFiles: Array<{ docId: string; content: string; mtimeMs: number }> = [];

        for (const file of fileList) {
          const rawRel = (file.webkitRelativePath || file.name).replace(/\\/g, '/');
          const segments = rawRel.split('/').filter(Boolean);
          if (!rootFolderName && segments.length > 1) {
            rootFolderName = segments[0];
          }
          const relPath = segments.length > 1 ? segments.slice(1).join('/') : segments[0];
          if (!relPath) continue;
          const lower = relPath.toLowerCase();
          if (
            lower.includes('/.git/') ||
            lower.startsWith('.git/') ||
            lower.includes('/node_modules/') ||
            lower.startsWith('node_modules/') ||
            lower.endsWith('/.ds_store') ||
            lower === '.ds_store'
          ) {
            continue;
          }

          if (relPath === `${SIDECAR_DIR}/vault.json`) {
            vaultJson = await file.text();
          } else if (relPath.startsWith(`${SIDECAR_DIR}/meta/`) && lower.endsWith('.json')) {
            const docId = relPath.split('/').pop()?.replace(/\.json$/i, '') || '';
            if (docId) {
              metaFiles.push({ docId, content: await file.text(), mtimeMs: file.lastModified || 0 });
            }
          } else if (lower.endsWith('.md') || lower.endsWith('.markdown') || lower.endsWith('.txt')) {
            const content = await file.text();
            markdownFiles.push({
              relativePath: relPath,
              content,
              mtimeMs: file.lastModified || Date.now(),
            });
            // Persist a copy in Browser Local Storage files browser as well
            await writeIdbCustomFile(relPath, content).catch(() => {});
          }
        }

        const reconciled = reconcileDiskSnapshot({ vaultJson, markdownFiles, metaFiles });
        const folderLabel = rootFolderName || 'Imported Folder';
        saveLocalVaultMetaHint(folderLabel, null);
        updatePersistedVaultBinding({
          mode: 'imported-folder',
          targetLabel: folderLabel,
          directoryName: folderLabel,
          directoryPath: null,
          boundAt: new Date().toISOString(),
          lastSyncedAt: new Date().toISOString(),
          lastSyncWrittenCount: reconciled.documents.length,
          lastSyncSkippedCount: 0,
          lastActivity: `Imported ${reconciled.documents.length} note${reconciled.documents.length === 1 ? '' : 's'} from “${folderLabel}” into Browser Local Vault`,
        });
        finish({
          ok: true,
          directoryName: folderLabel,
          workspaces: reconciled.workspaces,
          documents: reconciled.documents,
        });
      } catch (err: any) {
        finish({
          ok: false,
          directoryName: null,
          workspaces: [],
          documents: [],
          error: err?.message || 'Could not read files from the selected folder.',
        });
      }
    });

    input.addEventListener('cancel', () =>
      finish({ ok: false, canceled: true, directoryName: null, workspaces: [], documents: [] })
    );

    document.body.appendChild(input);
    input.click();
  });
}
