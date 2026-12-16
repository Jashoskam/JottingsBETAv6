const BLOB_DB_NAME = 'jotting_file_blobs_v1';
const BLOB_DB_VERSION = 1;
const BLOB_STORE_NAME = 'blobs';

export interface StoredFileBlobRecord {
  compositeKey: string;
  ownerUid: string;
  fileId: string;
  workspaceId?: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  blob: Blob;
  updatedAtMs: number;
}

let blobDbPromise: Promise<IDBDatabase | null> | null = null;

function buildBlobCompositeKey(ownerUid: string, fileId: string): string {
  const safeOwner = (ownerUid || 'anon').trim() || 'anon';
  return `${safeOwner}::${fileId}`;
}

function openFileBlobDb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) {
    return Promise.resolve(null);
  }
  if (blobDbPromise) return blobDbPromise;

  blobDbPromise = new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(BLOB_DB_NAME, BLOB_DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(BLOB_STORE_NAME)) {
          const store = db.createObjectStore(BLOB_STORE_NAME, { keyPath: 'compositeKey' });
          store.createIndex('by_owner', 'ownerUid', { unique: false });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });

  return blobDbPromise;
}

export async function saveFileBlobToLocal(params: {
  ownerUid: string;
  fileId: string;
  workspaceId?: string;
  name: string;
  mimeType?: string;
  sizeBytes?: number;
  blob: Blob;
}): Promise<boolean> {
  try {
    const db = await openFileBlobDb();
    if (!db || !params.fileId || !params.blob) return false;
    const owner = (params.ownerUid || 'anon').trim() || 'anon';
    const record: StoredFileBlobRecord = {
      compositeKey: buildBlobCompositeKey(owner, params.fileId),
      ownerUid: owner,
      fileId: params.fileId,
      workspaceId: params.workspaceId,
      name: params.name,
      mimeType: params.mimeType || params.blob.type || 'application/octet-stream',
      sizeBytes: params.sizeBytes ?? params.blob.size,
      blob: params.blob,
      updatedAtMs: Date.now(),
    };
    return await new Promise<boolean>((resolve) => {
      try {
        const tx = db.transaction(BLOB_STORE_NAME, 'readwrite');
        tx.objectStore(BLOB_STORE_NAME).put(record);
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => resolve(false);
      } catch {
        resolve(false);
      }
    });
  } catch {
    return false;
  }
}

export async function getFileBlobFromLocal(
  ownerUid: string,
  fileId: string
): Promise<StoredFileBlobRecord | null> {
  try {
    const db = await openFileBlobDb();
    if (!db || !fileId) return null;
    const owner = (ownerUid || 'anon').trim() || 'anon';
    const compositeKey = buildBlobCompositeKey(owner, fileId);
    return await new Promise<StoredFileBlobRecord | null>((resolve) => {
      try {
        const tx = db.transaction(BLOB_STORE_NAME, 'readonly');
        const req = tx.objectStore(BLOB_STORE_NAME).get(compositeKey);
        req.onsuccess = () => resolve((req.result as StoredFileBlobRecord) || null);
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  } catch {
    return null;
  }
}

export async function createFileBlobObjectUrl(
  ownerUid: string,
  fileId: string
): Promise<{ url: string; mimeType: string; revoke: () => void } | null> {
  const rec = await getFileBlobFromLocal(ownerUid, fileId);
  if (!rec?.blob || typeof URL === 'undefined') return null;
  try {
    const url = URL.createObjectURL(rec.blob);
    return {
      url,
      mimeType: rec.mimeType || rec.blob.type || 'application/octet-stream',
      revoke: () => {
        try {
          URL.revokeObjectURL(url);
        } catch {}
      },
    };
  } catch {
    return null;
  }
}

export async function deleteFileBlobFromLocal(
  ownerUid: string,
  fileId: string
): Promise<void> {
  try {
    const db = await openFileBlobDb();
    if (!db || !fileId) return;
    const owner = (ownerUid || 'anon').trim() || 'anon';
    const compositeKey = buildBlobCompositeKey(owner, fileId);
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(BLOB_STORE_NAME, 'readwrite');
        tx.objectStore(BLOB_STORE_NAME).delete(compositeKey);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  } catch {}
}

export async function clearUserFileBlobs(ownerUid: string): Promise<void> {
  try {
    const db = await openFileBlobDb();
    if (!db || !ownerUid) return;
    const owner = ownerUid.trim();
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(BLOB_STORE_NAME, 'readwrite');
        const store = tx.objectStore(BLOB_STORE_NAME);
        const index = store.index('by_owner');
        const req = index.openKeyCursor(IDBKeyRange.only(owner));
        req.onsuccess = () => {
          const cursor = req.result;
          if (cursor) {
            store.delete(cursor.primaryKey);
            cursor.continue();
          }
        };
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  } catch {}
}
