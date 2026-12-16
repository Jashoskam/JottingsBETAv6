import * as Y from 'yjs';
import { ContentBlock, JotDocument } from '../types';

const YJS_IDB_NAME = 'jotting_yjs_crdt_v1';
const YJS_IDB_VERSION = 1;
const YJS_STORE_UPDATES = 'doc_updates';

export interface YjsDocSession {
  docId: string;
  ownerUid: string;
  ydoc: Y.Doc;
  undoManager: Y.UndoManager;
}

const sessionRegistry = new Map<string, YjsDocSession>();
let yjsDbPromise: Promise<IDBDatabase | null> | null = null;

function sessionKey(ownerUid: string, docId: string): string {
  return `${(ownerUid || 'anon').trim() || 'anon'}::${docId}`;
}

function openYjsIndexedDb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) {
    return Promise.resolve(null);
  }
  if (yjsDbPromise) return yjsDbPromise;

  yjsDbPromise = new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(YJS_IDB_NAME, YJS_IDB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(YJS_STORE_UPDATES)) {
          const store = db.createObjectStore(YJS_STORE_UPDATES, { keyPath: 'compositeKey' });
          store.createIndex('by_owner', 'ownerUid', { unique: false });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return yjsDbPromise;
}

export async function persistYjsSnapshotToIdb(ownerUid: string, docId: string, ydoc: Y.Doc): Promise<void> {
  try {
    const db = await openYjsIndexedDb();
    if (!db || !docId) return;
    const owner = (ownerUid || 'anon').trim() || 'anon';
    const state = Y.encodeStateAsUpdate(ydoc);
    const tx = db.transaction(YJS_STORE_UPDATES, 'readwrite');
    tx.objectStore(YJS_STORE_UPDATES).put({
      compositeKey: sessionKey(owner, docId),
      ownerUid: owner,
      docId,
      state,
      updatedAtMs: Date.now(),
    });
  } catch {}
}

export async function loadYjsSnapshotFromIdb(ownerUid: string, docId: string): Promise<Uint8Array | null> {
  try {
    const db = await openYjsIndexedDb();
    if (!db || !docId) return null;
    const owner = (ownerUid || 'anon').trim() || 'anon';
    return await new Promise<Uint8Array | null>((resolve) => {
      try {
        const tx = db.transaction(YJS_STORE_UPDATES, 'readonly');
        const req = tx.objectStore(YJS_STORE_UPDATES).get(sessionKey(owner, docId));
        req.onsuccess = () => {
          const raw = req.result?.state;
          if (raw instanceof Uint8Array) resolve(raw);
          else if (raw instanceof ArrayBuffer) resolve(new Uint8Array(raw));
          else resolve(null);
        };
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  } catch {
    return null;
  }
}

export async function clearUserYjsSnapshots(ownerUid?: string): Promise<void> {
  sessionRegistry.forEach((sess, key) => {
    if (!ownerUid || sess.ownerUid === ownerUid) {
      try { sess.undoManager.destroy(); } catch {}
      try { sess.ydoc.destroy(); } catch {}
      sessionRegistry.delete(key);
    }
  });
  try {
    const db = await openYjsIndexedDb();
    if (!db) return;
    if (!ownerUid) {
      const tx = db.transaction(YJS_STORE_UPDATES, 'readwrite');
      tx.objectStore(YJS_STORE_UPDATES).clear();
      return;
    }
    const tx = db.transaction(YJS_STORE_UPDATES, 'readwrite');
    const store = tx.objectStore(YJS_STORE_UPDATES);
    const index = store.index('by_owner');
    const req = index.openKeyCursor(IDBKeyRange.only(ownerUid));
    req.onsuccess = () => {
      const cursor = req.result;
      if (cursor) {
        store.delete(cursor.primaryKey);
        cursor.continue();
      }
    };
  } catch {}
}

/**
 * Computes minimal prefix/suffix character splice and applies it to a Y.Text
 * inside an active transaction, enabling true character-level CRDT merges.
 */
export function applyStringDiffToYText(yText: Y.Text, nextValue: string): void {
  const prevValue = yText.toString();
  if (prevValue === nextValue) return;

  let start = 0;
  const minLen = Math.min(prevValue.length, nextValue.length);
  while (start < minLen && prevValue.charCodeAt(start) === nextValue.charCodeAt(start)) {
    start++;
  }

  let prevEnd = prevValue.length;
  let nextEnd = nextValue.length;
  while (
    prevEnd > start &&
    nextEnd > start &&
    prevValue.charCodeAt(prevEnd - 1) === nextValue.charCodeAt(nextEnd - 1)
  ) {
    prevEnd--;
    nextEnd--;
  }

  const deleteCount = prevEnd - start;
  const insertText = nextValue.slice(start, nextEnd);

  if (deleteCount > 0) {
    yText.delete(start, deleteCount);
  }
  if (insertText.length > 0) {
    yText.insert(start, insertText);
  }
}

export function getOrCreateYjsSession(ownerUid: string, docId: string): YjsDocSession {
  const key = sessionKey(ownerUid, docId);
  const existing = sessionRegistry.get(key);
  if (existing) return existing;

  const ydoc = new Y.Doc();
  const metaMap = ydoc.getMap('meta');
  const blockOrder = ydoc.getArray<string>('blockOrder');
  const blocksMap = ydoc.getMap<Y.Map<any>>('blocks');

  const undoManager = new Y.UndoManager([metaMap, blockOrder, blocksMap], {
    trackedOrigins: new Set(['local']),
    captureTimeout: 600,
  });

  const session: YjsDocSession = {
    docId,
    ownerUid: (ownerUid || 'anon').trim() || 'anon',
    ydoc,
    undoManager,
  };
  sessionRegistry.set(key, session);
  return session;
}

function serializeBlockExtras(block: ContentBlock): string {
  const { id: _id, type: _type, content: _content, ...rest } = block;
  return JSON.stringify(rest);
}

function applyBlockToYMap(blockMap: Y.Map<any>, block: ContentBlock): void {
  if (blockMap.get('id') !== block.id) {
    blockMap.set('id', block.id);
  }
  if (blockMap.get('type') !== block.type) {
    blockMap.set('type', block.type);
  }
  let yContent = blockMap.get('content') as Y.Text | undefined;
  if (!(yContent instanceof Y.Text)) {
    yContent = new Y.Text();
    blockMap.set('content', yContent);
  }
  applyStringDiffToYText(yContent, typeof block.content === 'string' ? block.content : '');

  const extrasJson = serializeBlockExtras(block);
  if (blockMap.get('extras') !== extrasJson) {
    blockMap.set('extras', extrasJson);
  }
}

/**
 * Hydrates an empty Y.Doc from a JotDocument using a deterministic canonical
 * clientID=1 bootstrap state so independent peers loading the same persisted snapshot
 * share identical CRDT item IDs without polluting the local UndoManager.
 */
export function hydrateYDocIfEmpty(session: YjsDocSession, doc: JotDocument): void {
  const blockOrder = session.ydoc.getArray<string>('blockOrder');
  const blocksMap = session.ydoc.getMap<Y.Map<any>>('blocks');
  if (blockOrder.length > 0 || blocksMap.size > 0) return;

  const bootDoc = new Y.Doc();
  bootDoc.clientID = 1;
  try {
    bootDoc.transact(() => {
      const bootMeta = bootDoc.getMap('meta');
      const bootOrder = bootDoc.getArray<string>('blockOrder');
      const bootBlocks = bootDoc.getMap<Y.Map<any>>('blocks');
      bootMeta.set('title', doc.title || 'Untitled Jotting');
      bootMeta.set('tags', JSON.stringify(Array.isArray(doc.tags) ? doc.tags : ['Jotting']));
      for (const blk of doc.blocks || []) {
        const bm = new Y.Map<any>();
        bootBlocks.set(blk.id, bm);
        applyBlockToYMap(bm, blk);
        bootOrder.push([blk.id]);
      }
    }, 'bootstrap');
    const bootState = Y.encodeStateAsUpdate(bootDoc);
    Y.applyUpdate(session.ydoc, bootState, 'bootstrap');
  } finally {
    bootDoc.destroy();
  }
}

/**
 * Synchronizes a local JotDocument edit into Yjs and returns the binary delta update
 * produced by that local transaction (null if nothing changed).
 */
export function syncLocalDocToYjs(
  ownerUid: string,
  doc: JotDocument,
  origin: 'local' | 'bootstrap' = 'local'
): Uint8Array | null {
  if (!doc?.id) return null;
  const session = getOrCreateYjsSession(ownerUid, doc.id);
  hydrateYDocIfEmpty(session, doc);

  const capturedUpdates: Uint8Array[] = [];
  const onUpdate = (update: Uint8Array, txOrigin: any) => {
    if (txOrigin === origin) {
      capturedUpdates.push(update);
    }
  };
  session.ydoc.on('update', onUpdate);

  try {
    session.ydoc.transact(() => {
      const metaMap = session.ydoc.getMap('meta');
      const nextTitle = doc.title || 'Untitled Jotting';
      if (metaMap.get('title') !== nextTitle) {
        metaMap.set('title', nextTitle);
      }
      const nextTagsJson = JSON.stringify(Array.isArray(doc.tags) ? doc.tags : ['Jotting']);
      if (metaMap.get('tags') !== nextTagsJson) {
        metaMap.set('tags', nextTagsJson);
      }

      const blockOrder = session.ydoc.getArray<string>('blockOrder');
      const blocksMap = session.ydoc.getMap<Y.Map<any>>('blocks');
      const nextIds = (doc.blocks || []).map((b) => b.id);
      const currentIds = blockOrder.toArray();

      // Reconcile blockOrder array only when order or membership changed
      const sameOrder =
        currentIds.length === nextIds.length &&
        currentIds.every((id, idx) => id === nextIds[idx]);

      if (!sameOrder) {
        // Diff prefix/suffix to preserve concurrent block insertions by remote peers
        let prefix = 0;
        const minLen = Math.min(currentIds.length, nextIds.length);
        while (prefix < minLen && currentIds[prefix] === nextIds[prefix]) prefix++;

        let curEnd = currentIds.length;
        let nextEnd = nextIds.length;
        while (curEnd > prefix && nextEnd > prefix && currentIds[curEnd - 1] === nextIds[nextEnd - 1]) {
          curEnd--;
          nextEnd--;
        }

        if (curEnd > prefix) {
          blockOrder.delete(prefix, curEnd - prefix);
        }
        if (nextEnd > prefix) {
          blockOrder.insert(prefix, nextIds.slice(prefix, nextEnd));
        }
      }

      for (const blk of doc.blocks || []) {
        let bm = blocksMap.get(blk.id);
        if (!bm) {
          bm = new Y.Map<any>();
          blocksMap.set(blk.id, bm);
        }
        applyBlockToYMap(bm, blk);
      }
    }, origin);
  } finally {
    session.ydoc.off('update', onUpdate);
  }

  if (capturedUpdates.length === 0) return null;
  const merged = capturedUpdates.length === 1 ? capturedUpdates[0] : Y.mergeUpdates(capturedUpdates);
  void persistYjsSnapshotToIdb(ownerUid, doc.id, session.ydoc);
  return merged;
}

/**
 * Extracts the current CRDT state back into a JotDocument, preserving non-CRDT fields from baseDoc.
 */
export function projectYDocToJotDocument(session: YjsDocSession, baseDoc: JotDocument): JotDocument {
  const metaMap = session.ydoc.getMap('meta');
  const blockOrder = session.ydoc.getArray<string>('blockOrder');
  const blocksMap = session.ydoc.getMap<Y.Map<any>>('blocks');

  const seenIds = new Set<string>();
  const projectedBlocks: ContentBlock[] = [];
  const orderedIds = blockOrder.toArray();

  for (const bid of orderedIds) {
    if (!bid || seenIds.has(bid)) continue;
    const bm = blocksMap.get(bid);
    if (!bm) continue;
    seenIds.add(bid);

    let extras: Record<string, any> = {};
    const rawExtras = bm.get('extras');
    if (typeof rawExtras === 'string' && rawExtras) {
      try {
        extras = JSON.parse(rawExtras);
      } catch {}
    }

    const yContent = bm.get('content');
    const content = yContent instanceof Y.Text ? yContent.toString() : String(yContent || '');
    const blkType = (bm.get('type') as ContentBlock['type']) || 'paragraph';

    projectedBlocks.push({
      ...extras,
      id: bid,
      type: blkType,
      content,
    });
  }

  let nextTags = baseDoc.tags || ['Jotting'];
  const rawTags = metaMap.get('tags');
  if (typeof rawTags === 'string') {
    try {
      const parsed = JSON.parse(rawTags);
      if (Array.isArray(parsed) && parsed.length > 0) nextTags = parsed;
    } catch {}
  }

  const nextTitle = typeof metaMap.get('title') === 'string' ? String(metaMap.get('title')) : baseDoc.title;

  return {
    ...baseDoc,
    title: nextTitle,
    tags: nextTags,
    blocks: projectedBlocks.length > 0 ? projectedBlocks : baseDoc.blocks,
    updatedAt: new Date().toISOString(),
  };
}

/**
 * Applies a binary Yjs CRDT update received from another tab or remote device,
 * merging character-level edits inside shared blocks cleanly.
 */
export function applyRemoteYjsUpdate(
  ownerUid: string,
  baseDoc: JotDocument,
  updateBytes: Uint8Array
): JotDocument | null {
  if (!baseDoc?.id || !updateBytes || updateBytes.length === 0) return null;
  const session = getOrCreateYjsSession(ownerUid, baseDoc.id);
  hydrateYDocIfEmpty(session, baseDoc);
  Y.applyUpdate(session.ydoc, updateBytes, 'remote');
  void persistYjsSnapshotToIdb(ownerUid, baseDoc.id, session.ydoc);
  return projectYDocToJotDocument(session, baseDoc);
}

/**
 * Per-user collaborative Undo (reverts only local origin transactions).
 */
export function undoLocalYjsEdit(ownerUid: string, baseDoc: JotDocument): { doc: JotDocument; update: Uint8Array | null } | null {
  if (!baseDoc?.id) return null;
  const session = getOrCreateYjsSession(ownerUid, baseDoc.id);
  if (!session.undoManager.canUndo()) return null;

  const updates: Uint8Array[] = [];
  const onUpdate = (u: Uint8Array) => updates.push(u);
  session.ydoc.on('update', onUpdate);
  try {
    session.undoManager.undo();
  } finally {
    session.ydoc.off('update', onUpdate);
  }
  void persistYjsSnapshotToIdb(ownerUid, baseDoc.id, session.ydoc);
  return {
    doc: projectYDocToJotDocument(session, baseDoc),
    update: updates.length > 0 ? Y.mergeUpdates(updates) : null,
  };
}

/**
 * Per-user collaborative Redo.
 */
export function redoLocalYjsEdit(ownerUid: string, baseDoc: JotDocument): { doc: JotDocument; update: Uint8Array | null } | null {
  if (!baseDoc?.id) return null;
  const session = getOrCreateYjsSession(ownerUid, baseDoc.id);
  if (!session.undoManager.canRedo()) return null;

  const updates: Uint8Array[] = [];
  const onUpdate = (u: Uint8Array) => updates.push(u);
  session.ydoc.on('update', onUpdate);
  try {
    session.undoManager.redo();
  } finally {
    session.ydoc.off('update', onUpdate);
  }
  void persistYjsSnapshotToIdb(ownerUid, baseDoc.id, session.ydoc);
  return {
    doc: projectYDocToJotDocument(session, baseDoc),
    update: updates.length > 0 ? Y.mergeUpdates(updates) : null,
  };
}

export function encodeYjsUpdateBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes).toString('base64');
  }
  let bin = '';
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin);
}

export function decodeYjsUpdateBase64(b64: string): Uint8Array {
  if (typeof Buffer !== 'undefined') {
    return new Uint8Array(Buffer.from(b64, 'base64'));
  }
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}
