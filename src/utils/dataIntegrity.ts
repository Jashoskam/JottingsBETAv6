import {
  ContentBlock,
  DocumentProperty,
  JotDocument,
  QuestionAccordionItem,
  WorkspaceNotepad,
} from '../types';

export const SYSTEM_LOCAL_REV_PROP = '__sys_local_rev__';
export const SYSTEM_CONTENT_HASH_PROP = '__sys_content_hash__';

const TEMP_DRAFT_JOURNAL_KEY = 'jotting_temp_dirty_drafts_v1';
const TEMP_REV_MAP_KEY = 'jotting_temp_revisions_v1';
const TEMP_SYNCED_REV_KEY = 'jotting_temp_synced_revisions_v1';
const IDB_NAME = 'jotting_temp_memory_v1';
const IDB_VERSION = 2;
const IDB_STORE_DRAFTS = 'owner_doc_drafts';
const IDB_STORE_VAULT = 'vault_snapshot';

export interface TempDocDraftRecord {
  docId: string;
  ownerUid: string;
  localRev: number;
  contentHash: string;
  updatedAtMs: number;
  doc: JotDocument;
}

export interface ValidationResult<T> {
  valid: boolean;
  value: T;
  warnings: string[];
  errors: string[];
}

export function isValidPersistentDocId(docId: unknown): docId is string {
  return (
    typeof docId === 'string' &&
    docId.trim().length > 0 &&
    docId !== 'empty-jotting' &&
    docId !== 'view-graph'
  );
}

/**
 * Deterministic fast hash for document user content (blocks, title, tags, notepads, properties).
 */
export function computeDocContentHash(doc: Partial<JotDocument> | null | undefined): string {
  if (!doc) return 'empty';
  const payload = JSON.stringify({
    id: doc.id || '',
    title: doc.title || '',
    tags: Array.isArray(doc.tags) ? doc.tags : [],
    workspaceId: doc.workspaceId || '',
    isDeleted: Boolean(doc.isDeleted),
    properties: Array.isArray(doc.properties)
      ? doc.properties.filter((p) => p?.key !== SYSTEM_LOCAL_REV_PROP && p?.key !== SYSTEM_CONTENT_HASH_PROP)
      : [],
    blocks: Array.isArray(doc.blocks) ? doc.blocks : [],
    notepads: Array.isArray(doc.notepads) ? doc.notepads : [],
  });
  // FNV-1a 32-bit hash + length for ultra-fast deterministic integrity signature
  let h = 0x811c9dc5;
  for (let i = 0; i < payload.length; i++) {
    h ^= payload.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return `${(h >>> 0).toString(36)}-${payload.length}`;
}

export function sanitizeQuestionItems(
  items: unknown,
  blockId: string
): QuestionAccordionItem[] | undefined {
  if (!Array.isArray(items)) return undefined;
  return items
    .filter((it): it is Record<string, any> => Boolean(it && typeof it === 'object'))
    .map((it, idx) => ({
      id: typeof it.id === 'string' && it.id.trim() ? it.id : `q-${blockId}-${idx}`,
      question: typeof it.question === 'string' ? it.question : '',
      subtitle: typeof it.subtitle === 'string' ? it.subtitle : undefined,
      answer: typeof it.answer === 'string' ? it.answer : '',
      moreDetails: typeof it.moreDetails === 'string' ? it.moreDetails : undefined,
      isExpanded: typeof it.isExpanded === 'boolean' ? it.isExpanded : idx === 0,
      showMore: typeof it.showMore === 'boolean' ? it.showMore : undefined,
    }));
}

export function sanitizeNotepad(pad: any, docId: string, idx: number): WorkspaceNotepad | null {
  if (!pad || typeof pad !== 'object') return null;
  const nowIso = new Date().toISOString();
  return {
    id: typeof pad.id === 'string' && pad.id.trim() ? pad.id : `pad-${docId}-${idx}`,
    x: typeof pad.x === 'number' && Number.isFinite(pad.x) ? pad.x : 40,
    y: typeof pad.y === 'number' && Number.isFinite(pad.y) ? pad.y : 40,
    width: typeof pad.width === 'number' && Number.isFinite(pad.width) ? Math.max(180, pad.width) : 340,
    height: typeof pad.height === 'number' && Number.isFinite(pad.height) ? Math.max(110, pad.height) : 200,
    content: typeof pad.content === 'string' ? pad.content : '',
    collapsed: Boolean(pad.collapsed),
    locked: typeof pad.locked === 'boolean' ? pad.locked : undefined,
    anchorBlockId:
      typeof pad.anchorBlockId === 'string' && pad.anchorBlockId.trim() ? pad.anchorBlockId : undefined,
    anchorOffsetX:
      typeof pad.anchorOffsetX === 'number' && Number.isFinite(pad.anchorOffsetX) ? pad.anchorOffsetX : undefined,
    anchorOffsetY:
      typeof pad.anchorOffsetY === 'number' && Number.isFinite(pad.anchorOffsetY) ? pad.anchorOffsetY : undefined,
    zIndex: typeof pad.zIndex === 'number' && Number.isFinite(pad.zIndex) ? pad.zIndex : idx + 1,
    createdAt: typeof pad.createdAt === 'string' && pad.createdAt ? pad.createdAt : nowIso,
    updatedAt: typeof pad.updatedAt === 'string' && pad.updatedAt ? pad.updatedAt : nowIso,
  };
}

/**
 * Validates and sanitizes an individual ContentBlock before local or remote storage.
 */
export function validateAndSanitizeBlock(
  rawBlock: any,
  docId: string,
  index: number
): ContentBlock | null {
  if (!rawBlock || typeof rawBlock !== 'object') return null;

  const blockId =
    typeof rawBlock.id === 'string' && rawBlock.id.trim()
      ? rawBlock.id.trim()
      : `blk-${docId}-${index}-${Math.random().toString(36).slice(2, 6)}`;

  const blockType =
    typeof rawBlock.type === 'string' && rawBlock.type.trim()
      ? (rawBlock.type.trim() as ContentBlock['type'])
      : 'paragraph';

  const sanitized: ContentBlock = {
    ...rawBlock,
    id: blockId,
    type: blockType,
    content: typeof rawBlock.content === 'string' ? rawBlock.content : rawBlock.content != null ? String(rawBlock.content) : '',
  };

  if (blockType === 'question' || rawBlock.questionItems !== undefined) {
    sanitized.questionItems = sanitizeQuestionItems(rawBlock.questionItems, blockId);
  }

  if (rawBlock.tableData && typeof rawBlock.tableData === 'object') {
    const td = rawBlock.tableData;
    sanitized.tableData = {
      ...td,
      headers: Array.isArray(td.headers) ? td.headers.map((h: any) => (h == null ? '' : String(h))) : ['Column 1'],
      rows: Array.isArray(td.rows)
        ? td.rows.map((r: any) => (Array.isArray(r) ? r.map((c: any) => (c == null ? '' : String(c))) : []))
        : [],
    };
  }

  return sanitized;
}

/**
 * Mandatory Data Check & Sanitizer for JotDocument before any persistence (Temp Memory or Supabase).
 */
export function validateAndSanitizeDocument(
  rawDoc: any,
  options?: { allowEmptyIdFallback?: boolean }
): ValidationResult<JotDocument | null> {
  const warnings: string[] = [];
  const errors: string[] = [];

  if (!rawDoc || typeof rawDoc !== 'object') {
    return { valid: false, value: null, warnings, errors: ['Document payload is missing or not an object'] };
  }

  let docId = typeof rawDoc.id === 'string' ? rawDoc.id.trim() : '';
  if (!docId || docId === 'empty-jotting' || docId === 'view-graph') {
    if (options?.allowEmptyIdFallback && docId !== 'empty-jotting' && docId !== 'view-graph') {
      docId = `doc-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      warnings.push('Generated missing document id');
    } else {
      return { valid: false, value: null, warnings, errors: [`Invalid persistent document id: "${String(rawDoc.id)}"`] };
    }
  }

  const nowIso = new Date().toISOString();
  const title =
    typeof rawDoc.title === 'string'
      ? rawDoc.title
      : rawDoc.title != null
      ? String(rawDoc.title)
      : 'Untitled Jotting';

  const rawBlocks = Array.isArray(rawDoc.blocks) ? rawDoc.blocks : [];
  const seenBlockIds = new Set<string>();
  const sanitizedBlocks: ContentBlock[] = [];

  rawBlocks.forEach((b: any, idx: number) => {
    const clean = validateAndSanitizeBlock(b, docId, idx);
    if (!clean) {
      warnings.push(`Dropped corrupt block at index ${idx}`);
      return;
    }
    if (seenBlockIds.has(clean.id)) {
      clean.id = `${clean.id}-dedup-${idx}`;
      warnings.push(`Deduplicated block id at index ${idx}`);
    }
    seenBlockIds.add(clean.id);
    sanitizedBlocks.push(clean);
  });

  if (sanitizedBlocks.length === 0) {
    warnings.push('Document had 0 valid blocks; preserved with safe empty paragraph block');
    sanitizedBlocks.push({
      id: `b-${docId}-1`,
      type: 'paragraph',
      content: '',
    });
  }

  const sanitizedTags: string[] = Array.isArray(rawDoc.tags)
    ? rawDoc.tags.filter((t: any) => typeof t === 'string' && t.trim().length > 0)
    : ['Jotting'];

  const sanitizedNotepads = Array.isArray(rawDoc.notepads)
    ? (rawDoc.notepads
        .map((p: any, idx: number) => sanitizeNotepad(p, docId, idx))
        .filter(Boolean) as WorkspaceNotepad[])
    : undefined;

  const cleanProps: DocumentProperty[] | undefined = Array.isArray(rawDoc.properties)
    ? rawDoc.properties.filter((p: any) => p && typeof p === 'object' && typeof p.key === 'string')
    : undefined;

  const safeUpdatedAt =
    typeof rawDoc.updatedAt === 'string' && !Number.isNaN(Date.parse(rawDoc.updatedAt))
      ? rawDoc.updatedAt
      : nowIso;
  const safeCreatedAt =
    typeof rawDoc.createdAt === 'string' && !Number.isNaN(Date.parse(rawDoc.createdAt))
      ? rawDoc.createdAt
      : safeUpdatedAt;

  const cleanDoc: JotDocument = {
    ...rawDoc,
    id: docId,
    title,
    author: typeof rawDoc.author === 'string' && rawDoc.author ? rawDoc.author : 'Workspace User',
    createdAt: safeCreatedAt,
    updatedAt: safeUpdatedAt,
    tags: sanitizedTags.length > 0 ? sanitizedTags : ['Jotting'],
    blocks: sanitizedBlocks,
    ...(cleanProps !== undefined ? { properties: cleanProps } : {}),
    ...(sanitizedNotepads !== undefined ? { notepads: sanitizedNotepads } : {}),
  };

  return {
    valid: true,
    value: cleanDoc,
    warnings,
    errors,
  };
}

/**
 * Measures richness of user input inside a document so empty/stale background responses
 * cannot silently erase substantial user-entered text, tables, code, or questions.
 */
export function measureDocumentUserContentWeight(doc: Partial<JotDocument> | null | undefined): {
  nonEmptyBlocks: number;
  textChars: number;
  notepadCount: number;
} {
  if (!doc || !Array.isArray(doc.blocks)) {
    return { nonEmptyBlocks: 0, textChars: 0, notepadCount: Array.isArray(doc?.notepads) ? doc!.notepads.length : 0 };
  }
  let nonEmptyBlocks = 0;
  let textChars = 0;

  for (const b of doc.blocks) {
    if (!b) continue;
    let blockWeight = 0;
    if (typeof b.content === 'string' && b.content.trim().length > 0) {
      blockWeight += b.content.trim().length;
    }
    if (typeof b.imageUrl === 'string' && b.imageUrl.trim().length > 0 && b.type !== 'banner') {
      blockWeight += 40;
    }
    if (Array.isArray(b.questionItems)) {
      for (const q of b.questionItems) {
        blockWeight += (q?.question?.trim().length || 0) + (q?.answer?.trim().length || 0);
      }
    }
    if (b.tableData && Array.isArray(b.tableData.rows)) {
      blockWeight += (b.tableData.headers?.join('').trim().length || 0);
      for (const r of b.tableData.rows) {
        blockWeight += Array.isArray(r) ? r.join('').trim().length : 0;
      }
    }
    if (b.diagramCode && b.diagramCode.trim().length > 0) {
      blockWeight += b.diagramCode.trim().length;
    }
    if (b.freehandData && b.freehandData.trim().length > 0) {
      blockWeight += b.freehandData.trim().length;
    }
    if (b.mindmapData && (b.mindmapData.children?.length || b.mindmapData.text)) {
      blockWeight += 25;
    }
    if (b.interactiveTitle || b.interactiveHtml || b.interactiveCss || b.interactiveJs) {
      blockWeight +=
        (b.interactiveTitle?.trim().length || 0) +
        (b.interactiveHtml?.trim().length || 0) +
        (b.interactiveCss?.trim().length || 0) +
        (b.interactiveJs?.trim().length || 0);
    }
    if (blockWeight > 0) {
      nonEmptyBlocks += 1;
      textChars += blockWeight;
    }
  }

  const notepadChars = Array.isArray(doc.notepads)
    ? doc.notepads.reduce((acc, p) => acc + (p?.content?.trim().length || 0), 0)
    : 0;

  return {
    nonEmptyBlocks,
    textChars: textChars + notepadChars,
    notepadCount: Array.isArray(doc.notepads) ? doc.notepads.length : 0,
  };
}

/**
 * Block-level non-destructive document merge (Google Docs / CRDT-style semantics).
 * Preserves concurrent edits made to different blocks, notepads, and metadata across tabs/devices.
 */
export function mergeDocumentsBlockLevel(
  localDoc: JotDocument,
  remoteDoc: JotDocument,
  options?: {
    isLocalDirty?: boolean;
    protectedBlockIds?: Set<string> | string[];
  }
): JotDocument {
  const localTime = Date.parse(localDoc.updatedAt || '') || 0;
  const remoteTime = Date.parse(remoteDoc.updatedAt || '') || 0;
  const protectedSet = options?.protectedBlockIds
    ? new Set(Array.isArray(options.protectedBlockIds) ? options.protectedBlockIds : Array.from(options.protectedBlockIds))
    : null;

  const localBlocks = Array.isArray(localDoc.blocks) ? localDoc.blocks : [];
  const remoteBlocks = Array.isArray(remoteDoc.blocks) ? remoteDoc.blocks : [];
  const localById = new Map(localBlocks.map((b) => [b.id, b]));
  const remoteById = new Map(remoteBlocks.map((b) => [b.id, b]));

  const remotePreferable = !options?.isLocalDirty && remoteTime >= localTime;
  const primaryList = remotePreferable ? remoteBlocks : localBlocks;
  const secondaryList = remotePreferable ? localBlocks : remoteBlocks;

  const mergedBlocks: typeof localBlocks = [];
  const addedIds = new Set<string>();

  for (const blk of primaryList) {
    const lBlk = localById.get(blk.id);
    const rBlk = remoteById.get(blk.id);

    if (lBlk && rBlk) {
      const lStr = JSON.stringify(lBlk);
      const rStr = JSON.stringify(rBlk);
      if (lStr === rStr) {
        mergedBlocks.push(lBlk);
      } else if (protectedSet?.has(blk.id)) {
        mergedBlocks.push(lBlk);
      } else if (options?.isLocalDirty) {
        // When local has uncommitted edits, keep local edits on non-empty/changed blocks;
        // accept richer remote block if local block is completely empty/placeholder and remote has content
        const lEmpty = !(lBlk.content || '').trim() && !lBlk.imageUrl && !lBlk.tableData && !lBlk.diagramCode && !lBlk.interactiveHtml;
        const rHasContent = Boolean((rBlk.content || '').trim() || rBlk.imageUrl || rBlk.tableData || rBlk.diagramCode || rBlk.interactiveHtml);
        mergedBlocks.push(lEmpty && rHasContent && remoteTime > localTime ? rBlk : lBlk);
      } else {
        mergedBlocks.push(remoteTime >= localTime ? rBlk : lBlk);
      }
      addedIds.add(blk.id);
    } else {
      mergedBlocks.push(blk);
      addedIds.add(blk.id);
    }
  }

  // Merge blocks present only in secondary list if they were created concurrently or shouldn't be silently dropped
  for (let i = 0; i < secondaryList.length; i++) {
    const secBlk = secondaryList[i];
    if (addedIds.has(secBlk.id)) continue;

    // If local explicitly edited and deleted an empty placeholder or deleted a block while newer, skip empty remote tails
    const secHasRealContent = Boolean(
      (secBlk.content || '').trim() ||
        secBlk.imageUrl ||
        secBlk.tableData ||
        secBlk.mindmapData ||
        secBlk.diagramCode ||
        secBlk.circuitData ||
        secBlk.cadModelData ||
        (secBlk.interactiveHtml || '').trim() ||
        (secBlk.interactiveCss || '').trim() ||
        (secBlk.interactiveJs || '').trim() ||
        (secBlk.questionItems && secBlk.questionItems.length > 0)
    );

    if (!secHasRealContent) continue;

    // Only keep secondary-only blocks when the secondary side is at least concurrent (within 60s) or newer
    const secondaryIsRemote = !remotePreferable;
    const isConcurrentOrNewer = secondaryIsRemote
      ? remoteTime >= localTime - 60_000
      : localTime >= remoteTime - 60_000 || Boolean(options?.isLocalDirty);

    if (isConcurrentOrNewer) {
      // Find nearest predecessor in secondaryList that already exists in mergedBlocks to insert accurately
      let insertAt = mergedBlocks.length;
      for (let p = i - 1; p >= 0; p--) {
        const predId = secondaryList[p].id;
        const idxInMerged = mergedBlocks.findIndex((m) => m.id === predId);
        if (idxInMerged !== -1) {
          insertAt = idxInMerged + 1;
          break;
        }
      }
      mergedBlocks.splice(insertAt, 0, secBlk);
      addedIds.add(secBlk.id);
    }
  }

  // Union notepads by ID picking latest timestamp per sticky note
  const padMap = new Map<string, NonNullable<JotDocument['notepads']>[number]>();
  for (const p of remoteDoc.notepads || []) {
    if (p?.id) padMap.set(p.id, p);
  }
  for (const p of localDoc.notepads || []) {
    if (!p?.id) continue;
    const existing = padMap.get(p.id);
    if (!existing) {
      padMap.set(p.id, p);
    } else {
      const pTime = Date.parse(p.updatedAt || '') || 0;
      const eTime = Date.parse(existing.updatedAt || '') || 0;
      padMap.set(p.id, pTime >= eTime ? p : existing);
    }
  }
  const mergedNotepads =
    padMap.size > 0
      ? Array.from(padMap.values())
      : localDoc.notepads !== undefined
      ? localDoc.notepads
      : remoteDoc.notepads;

  const baseWinner = remotePreferable ? remoteDoc : localDoc;
  const baseSecondary = remotePreferable ? localDoc : remoteDoc;
  const mergedTitle =
    options?.isLocalDirty && (localDoc.title || '').trim()
      ? localDoc.title
      : remotePreferable && (remoteDoc.title || '').trim()
      ? remoteDoc.title
      : baseWinner.title || baseSecondary.title;

  return mergeAuxiliaryMetadata(
    {
      ...baseWinner,
      title: mergedTitle,
      blocks: mergedBlocks.length > 0 ? mergedBlocks : baseWinner.blocks,
      ...(mergedNotepads !== undefined ? { notepads: mergedNotepads } : {}),
      updatedAt:
        remoteTime > localTime ? remoteDoc.updatedAt : localDoc.updatedAt || remoteDoc.updatedAt,
    },
    baseSecondary
  );
}

/**
 * Mandatory Anti-Data-Loss Merge Guard.
 * Ensures incoming remote/reconcile/Drive updates NEVER overwrite unconfirmed local input
 * or downgrade a richer local document into an empty/stale snapshot, while preserving
 * non-conflicting concurrent edits made on other blocks or devices.
 */
export function resolveSafeNonRegressiveDocumentMerge(
  localDoc: JotDocument,
  remoteDoc: JotDocument,
  options?: {
    isLocalDirty?: boolean;
    localRev?: number;
    syncedRev?: number;
    protectedBlockIds?: Set<string> | string[];
  }
): { winner: JotDocument; preferLocal: boolean; reason: string } {
  const localRev = options?.localRev ?? getDocLocalRevision(localDoc.id);
  const syncedRev = options?.syncedRev ?? getDocSyncedRevision(localDoc.id);
  const hasUnconfirmedRev = localRev > syncedRev;
  const localTime = Date.parse(localDoc.updatedAt || '') || 0;
  const remoteTime = Date.parse(remoteDoc.updatedAt || '') || 0;

  // Rule 1: Unconfirmed local edits in temporary memory ALWAYS win on edited blocks.
  // If remote also carries non-empty concurrent updates on other blocks, merge at block level!
  if (options?.isLocalDirty || hasUnconfirmedRev) {
    const localHash = computeDocContentHash(localDoc);
    const remoteHash = computeDocContentHash(remoteDoc);
    if (
      !remoteDoc.isDeleted &&
      remoteHash !== localHash &&
      remoteTime > localTime - 60_000 &&
      options?.protectedBlockIds
    ) {
      const merged = mergeDocumentsBlockLevel(localDoc, remoteDoc, {
        isLocalDirty: true,
        protectedBlockIds: options.protectedBlockIds,
      });
      return {
        winner: merged,
        preferLocal: true,
        reason: 'block_merged_with_unconfirmed_local',
      };
    }

    return {
      winner: mergeAuxiliaryMetadata(localDoc, remoteDoc),
      preferLocal: true,
      reason: 'unconfirmed_local_revision',
    };
  }

  // Anti-regression sanity check: never let a sparse/empty remote doc wipe populated local blocks
  // unless remote explicitly soft-deleted the doc or is genuinely much newer with non-trivial content.
  const localWeight = measureDocumentUserContentWeight(localDoc);
  const remoteWeight = measureDocumentUserContentWeight(remoteDoc);

  if (
    !remoteDoc.isDeleted &&
    localWeight.textChars > 0 &&
    remoteWeight.textChars === 0 &&
    remoteTime <= localTime + 5000
  ) {
    return {
      winner: mergeAuxiliaryMetadata(localDoc, remoteDoc),
      preferLocal: true,
      reason: 'prevented_empty_remote_overwrite',
    };
  }

  // Even 1ms newer local timestamp wins if both aren't remote-dominated
  if (localTime > remoteTime) {
    return {
      winner: mergeAuxiliaryMetadata(localDoc, remoteDoc),
      preferLocal: true,
      reason: 'local_timestamp_newer',
    };
  }

  if (localTime === remoteTime && localWeight.textChars > remoteWeight.textChars) {
    return {
      winner: mergeAuxiliaryMetadata(localDoc, remoteDoc),
      preferLocal: true,
      reason: 'equal_timestamp_richer_local',
    };
  }

  if (!remoteDoc.isDeleted && !localDoc.isDeleted && remoteTime >= localTime) {
    const merged = mergeDocumentsBlockLevel(localDoc, remoteDoc, {
      isLocalDirty: false,
      protectedBlockIds: options?.protectedBlockIds,
    });
    const preferLocal = computeDocContentHash(merged) !== computeDocContentHash(remoteDoc);
    return {
      winner: merged,
      preferLocal,
      reason: preferLocal ? 'block_merged_remote_and_local' : 'remote_newer_verified',
    };
  }

  return {
    winner: mergeAuxiliaryMetadata(remoteDoc, localDoc),
    preferLocal: false,
    reason: 'remote_newer_verified',
  };
}

function mergeAuxiliaryMetadata(preferred: JotDocument, secondary: JotDocument): JotDocument {
  const mergedNotepads =
    preferred.notepads && preferred.notepads.length > 0
      ? preferred.notepads
      : secondary.notepads && secondary.notepads.length > 0 && computeDocContentHash(preferred) === computeDocContentHash(secondary)
      ? secondary.notepads
      : preferred.notepads;

  return {
    ...preferred,
    ...(mergedNotepads !== undefined ? { notepads: mergedNotepads } : {}),
    isPublic: preferred.isPublic ?? secondary.isPublic,
    shareSlug: preferred.shareSlug || secondary.shareSlug,
    shareScope: preferred.shareScope || secondary.shareScope,
    shareExpiresAt: preferred.shareExpiresAt || secondary.shareExpiresAt,
    fileShareExpiresAt: preferred.fileShareExpiresAt || secondary.fileShareExpiresAt,
    treeShareSlug: preferred.treeShareSlug || secondary.treeShareSlug,
    treeShareExpiresAt: preferred.treeShareExpiresAt || secondary.treeShareExpiresAt,
    treeRootDocId: preferred.treeRootDocId || secondary.treeRootDocId,
  };
}

// ---------------------------------------------------------------------------
// SYNCHRONOUS TEMPORARY MEMORY JOURNAL (localStorage + In-Memory Cache)
// ---------------------------------------------------------------------------

const inMemoryRevisionMap = new Map<string, number>();
const inMemorySyncedRevisionMap = new Map<string, number>();
const inMemoryDraftsMap = new Map<string, TempDocDraftRecord>();
let revMapsLoaded = false;

function ensureMapsLoaded(): void {
  if (revMapsLoaded || typeof window === 'undefined' || !window.localStorage) return;
  revMapsLoaded = true;
  try {
    const rawRev = window.localStorage.getItem(TEMP_REV_MAP_KEY);
    if (rawRev) {
      const parsed = JSON.parse(rawRev) as Record<string, number>;
      Object.entries(parsed).forEach(([k, v]) => {
        if (typeof v === 'number' && Number.isFinite(v)) inMemoryRevisionMap.set(k, v);
      });
    }
  } catch {}
  try {
    const rawSynced = window.localStorage.getItem(TEMP_SYNCED_REV_KEY);
    if (rawSynced) {
      const parsed = JSON.parse(rawSynced) as Record<string, number>;
      Object.entries(parsed).forEach(([k, v]) => {
        if (typeof v === 'number' && Number.isFinite(v)) inMemorySyncedRevisionMap.set(k, v);
      });
    }
  } catch {}
  try {
    const rawDrafts = window.localStorage.getItem(TEMP_DRAFT_JOURNAL_KEY);
    if (rawDrafts) {
      const parsed = JSON.parse(rawDrafts) as Record<string, TempDocDraftRecord>;
      Object.entries(parsed).forEach(([k, v]) => {
        if (v && v.docId && v.doc) {
          inMemoryDraftsMap.set(k, v);
        }
      });
    }
  } catch {}
}

function persistRevisionMaps(): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    const revObj: Record<string, number> = {};
    inMemoryRevisionMap.forEach((v, k) => {
      revObj[k] = v;
    });
    window.localStorage.setItem(TEMP_REV_MAP_KEY, JSON.stringify(revObj));
  } catch {}
  try {
    const syncedObj: Record<string, number> = {};
    inMemorySyncedRevisionMap.forEach((v, k) => {
      syncedObj[k] = v;
    });
    window.localStorage.setItem(TEMP_SYNCED_REV_KEY, JSON.stringify(syncedObj));
  } catch {}
}

function persistDraftJournal(): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  const obj: Record<string, TempDocDraftRecord> = {};
  inMemoryDraftsMap.forEach((rec, id) => {
    obj[id] = rec;
  });
  try {
    window.localStorage.setItem(TEMP_DRAFT_JOURNAL_KEY, JSON.stringify(obj));
  } catch {
    // Quota exceeded on full draft journal: keep most recently edited drafts synchronously,
    // while IndexedDB holds the complete unbounded copy.
    try {
      const sorted = Array.from(inMemoryDraftsMap.values()).sort((a, b) => b.updatedAtMs - a.updatedAtMs);
      const trimmed: Record<string, TempDocDraftRecord> = {};
      for (const rec of sorted.slice(0, 3)) {
        trimmed[rec.docId] = rec;
      }
      window.localStorage.setItem(TEMP_DRAFT_JOURNAL_KEY, JSON.stringify(trimmed));
    } catch {}
  }
}

let draftPersistTimer: ReturnType<typeof setTimeout> | null = null;
let draftPersistMaxWaitTimer: ReturnType<typeof setTimeout> | null = null;
const pendingIdbDraftWrites = new Map<string, TempDocDraftRecord>();
let unloadListenerAttached = false;

export function flushTempDraftPersistenceNow(): void {
  if (draftPersistTimer !== null) {
    clearTimeout(draftPersistTimer);
    draftPersistTimer = null;
  }
  if (draftPersistMaxWaitTimer !== null) {
    clearTimeout(draftPersistMaxWaitTimer);
    draftPersistMaxWaitTimer = null;
  }
  persistRevisionMaps();
  persistDraftJournal();
  if (pendingIdbDraftWrites.size > 0) {
    const batch = Array.from(pendingIdbDraftWrites.values());
    pendingIdbDraftWrites.clear();
    batch.forEach((rec) => {
      void putTempDraftToIndexedDB(rec);
    });
  }
}

function scheduleTempDraftPersistence(): void {
  if (typeof window !== 'undefined' && !unloadListenerAttached) {
    unloadListenerAttached = true;
    const handleFlush = () => flushTempDraftPersistenceNow();
    window.addEventListener('beforeunload', handleFlush);
    window.addEventListener('pagehide', handleFlush);
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'hidden') handleFlush();
      });
    }
  }
  if (draftPersistTimer !== null) {
    clearTimeout(draftPersistTimer);
  }
  draftPersistTimer = setTimeout(() => {
    flushTempDraftPersistenceNow();
  }, 180);
  if (draftPersistMaxWaitTimer === null) {
    draftPersistMaxWaitTimer = setTimeout(() => {
      flushTempDraftPersistenceNow();
    }, 500);
  }
}

export function getDocLocalRevision(docId: string): number {
  ensureMapsLoaded();
  return inMemoryRevisionMap.get(docId) || 0;
}

export function getDocSyncedRevision(docId: string): number {
  ensureMapsLoaded();
  return inMemorySyncedRevisionMap.get(docId) || 0;
}

export function bumpDocLocalRevision(docId: string): number {
  ensureMapsLoaded();
  const next = Math.max(inMemoryRevisionMap.get(docId) || 0, inMemorySyncedRevisionMap.get(docId) || 0) + 1;
  inMemoryRevisionMap.set(docId, next);
  scheduleTempDraftPersistence();
  return next;
}

export function markDocRevisionSyncedToCloud(docId: string, syncedRev: number): void {
  ensureMapsLoaded();
  const currentSynced = inMemorySyncedRevisionMap.get(docId) || 0;
  const nextSynced = Math.max(currentSynced, syncedRev);
  inMemorySyncedRevisionMap.set(docId, nextSynced);
  const latestLocal = inMemoryRevisionMap.get(docId) || 0;
  if (latestLocal <= nextSynced) {
    const ownerUid = inMemoryDraftsMap.get(docId)?.ownerUid;
    inMemoryDraftsMap.delete(docId);
    pendingIdbDraftWrites.delete(docId);
    if (ownerUid) void deleteTempDraftFromIndexedDB(ownerUid, docId).catch(() => {});
  }
  scheduleTempDraftPersistence();
}

export async function discardLocalDraft(ownerUid: string, docId: string): Promise<void> {
  ensureMapsLoaded();
  const draft = inMemoryDraftsMap.get(docId);
  if (!draft || draft.ownerUid === ownerUid) {
    inMemoryDraftsMap.delete(docId);
    pendingIdbDraftWrites.delete(docId);
    inMemoryRevisionMap.delete(docId);
    inMemorySyncedRevisionMap.delete(docId);
    flushTempDraftPersistenceNow();
  }
  await deleteTempDraftFromIndexedDB(ownerUid, docId);
}

export function acknowledgeDraftCloudRevision(ownerUid: string, docId: string, baseRevision: number, revision: number): void {
  ensureMapsLoaded();
  const draft = inMemoryDraftsMap.get(docId);
  if (!draft || draft.ownerUid !== ownerUid || (draft.doc.revision ?? 0) !== baseRevision) return;
  const updated = { ...draft, doc: { ...draft.doc, revision } };
  inMemoryDraftsMap.set(docId, updated);
  pendingIdbDraftWrites.set(docId, updated);
  scheduleTempDraftPersistence();
}

export function getPendingDirtyDocIds(ownerUid?: string): Set<string> {
  ensureMapsLoaded();
  const dirty = new Set<string>();
  inMemoryRevisionMap.forEach((rev, docId) => {
    const synced = inMemorySyncedRevisionMap.get(docId) || 0;
    if (rev > synced) dirty.add(docId);
  });
  inMemoryDraftsMap.forEach((rec, docId) => {
    if (!ownerUid || !rec.ownerUid || rec.ownerUid === ownerUid) {
      if (rec.localRev > (inMemorySyncedRevisionMap.get(docId) || 0)) {
        dirty.add(docId);
      }
    }
  });
  return dirty;
}

/**
 * Simultaneously persists a document mutation into:
 * 1) In-memory temporary map (immediate)
 * 2) Debounced localStorage dirty draft journal (flushed synchronously on leave/unload)
 * 3) IndexedDB durable backing store (handles arbitrarily large payloads / images)
 */
export function saveTempDocDraft(
  doc: JotDocument,
  ownerUid: string,
  explicitRev?: number,
  options?: { skipValidation?: boolean }
): TempDocDraftRecord | null {
  if (!doc || !isValidPersistentDocId(doc.id)) return null;
  const cleanDoc = options?.skipValidation ? doc : validateAndSanitizeDocument(doc).value;
  if (!cleanDoc) return null;

  ensureMapsLoaded();
  const rev = explicitRev ?? bumpDocLocalRevision(cleanDoc.id);
  inMemoryRevisionMap.set(cleanDoc.id, Math.max(inMemoryRevisionMap.get(cleanDoc.id) || 0, rev));

  const record: TempDocDraftRecord = {
    docId: cleanDoc.id,
    ownerUid: ownerUid || 'anon',
    localRev: rev,
    contentHash: '',
    updatedAtMs: Date.now(),
    doc: cleanDoc,
  };

  inMemoryDraftsMap.set(record.docId, record);
  pendingIdbDraftWrites.set(record.docId, record);
  scheduleTempDraftPersistence();
  return record;
}

export function loadTempDocDrafts(ownerUid?: string): TempDocDraftRecord[] {
  ensureMapsLoaded();
  const list: TempDocDraftRecord[] = [];
  inMemoryDraftsMap.forEach((rec) => {
    if (!rec || !rec.doc || !isValidPersistentDocId(rec.docId)) return;
    if (ownerUid && rec.ownerUid !== ownerUid) return;
    list.push(rec);
  });
  return list;
}

export function clearAllTempMemoryState(): void {
  if (draftPersistTimer !== null) {
    clearTimeout(draftPersistTimer);
    draftPersistTimer = null;
  }
  if (draftPersistMaxWaitTimer !== null) {
    clearTimeout(draftPersistMaxWaitTimer);
    draftPersistMaxWaitTimer = null;
  }
  pendingIdbDraftWrites.clear();
  inMemoryRevisionMap.clear();
  inMemorySyncedRevisionMap.clear();
  inMemoryDraftsMap.clear();
  revMapsLoaded = false;
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.removeItem(TEMP_DRAFT_JOURNAL_KEY);
      window.localStorage.removeItem(TEMP_REV_MAP_KEY);
      window.localStorage.removeItem(TEMP_SYNCED_REV_KEY);
    } catch {}
  }
  // Durable drafts are owner-scoped recovery records; switching accounts must not erase them.
}

// ---------------------------------------------------------------------------
// INDEXEDDB DURABLE BACKING STORE (Unbounded Local Persistence Layer)
// ---------------------------------------------------------------------------

let idbPromise: Promise<IDBDatabase | null> | null = null;

function openTempMemoryIDB(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) {
    return Promise.resolve(null);
  }
  if (idbPromise) return idbPromise;

  idbPromise = new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(IDB_NAME, IDB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE_DRAFTS)) {
          const next = db.createObjectStore(IDB_STORE_DRAFTS, { keyPath: ['ownerUid', 'docId'] });
          // Preserve legacy drafts without assigning unowned records to another person.
          if (db.objectStoreNames.contains('doc_drafts')) {
            const cursor = req.transaction!.objectStore('doc_drafts').openCursor();
            cursor.onsuccess = () => {
              const item = cursor.result;
              if (item) {
                if (item.value?.ownerUid && item.value?.docId) next.put(item.value);
                item.continue();
              }
            };
          }
        }
        if (!db.objectStoreNames.contains(IDB_STORE_VAULT)) {
          db.createObjectStore(IDB_STORE_VAULT, { keyPath: 'ownerUid' });
        }
      };
      req.onsuccess = () => {
        const db = req.result;
        db.onversionchange = () => { db.close(); idbPromise = null; };
        resolve(db);
      };
      req.onblocked = () => resolve(null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });

  return idbPromise;
}

async function putTempDraftToIndexedDB(record: TempDocDraftRecord): Promise<void> {
  try {
    const db = await openTempMemoryIDB();
    if (!db) return;
    const tx = db.transaction(IDB_STORE_DRAFTS, 'readwrite');
    tx.objectStore(IDB_STORE_DRAFTS).put(record);
  } catch {}
}

async function deleteTempDraftFromIndexedDB(ownerUid: string, docId: string): Promise<void> {
  const db = await openTempMemoryIDB();
  if (!db) return; // no durable draft store in this browser session
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(IDB_STORE_DRAFTS, 'readwrite');
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('Draft delete failed'));
    tx.onabort = () => reject(tx.error || new Error('Draft delete aborted'));
    tx.objectStore(IDB_STORE_DRAFTS).delete([ownerUid, docId]);
  });
}

export async function saveVaultSnapshotToIndexedDB(
  ownerUid: string,
  docs: JotDocument[],
  options?: { skipValidation?: boolean }
): Promise<void> {
  if (!ownerUid || !Array.isArray(docs)) throw new Error('Invalid device vault snapshot');
  const db = await openTempMemoryIDB();
  if (!db) throw new Error('IndexedDB is unavailable');
  const validDocs = options?.skipValidation
    ? docs.filter((d): d is JotDocument => Boolean(d && d.id))
    : docs.map((d) => validateAndSanitizeDocument(d).value)
        .filter((d): d is JotDocument => Boolean(d));
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(IDB_STORE_VAULT, 'readwrite', { durability: 'strict' });
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error || new Error('Device snapshot transaction aborted'));
    tx.onerror = () => reject(tx.error || new Error('Device snapshot transaction failed'));
    tx.objectStore(IDB_STORE_VAULT).put({ ownerUid, updatedAtMs: Date.now(), docs: validDocs });
  });
}

export async function loadTempMemoryRecoveryFromIndexedDB(ownerUid: string): Promise<{
  vaultDocs: JotDocument[];
  snapshotAt?: number;
  drafts: TempDocDraftRecord[];
}> {
  try {
    const db = await openTempMemoryIDB();
    if (!db) return { vaultDocs: [], drafts: [] };

    let snapshotAt: number | undefined;
    const vaultDocs: JotDocument[] = await new Promise((resolve) => {
      try {
        const tx = db.transaction(IDB_STORE_VAULT, 'readonly');
        const req = tx.objectStore(IDB_STORE_VAULT).get(ownerUid);
        req.onsuccess = () => {
          snapshotAt = typeof req.result?.updatedAtMs === "number" ? req.result.updatedAtMs : undefined;
          const raw = req.result?.docs;
          if (!Array.isArray(raw)) {
            resolve([]);
            return;
          }
          const sanitized = raw
            .map((d: any) => validateAndSanitizeDocument(d).value)
            .filter((d): d is JotDocument => Boolean(d));
          resolve(sanitized);
        };
        req.onerror = () => resolve([]);
      } catch {
        resolve([]);
      }
    });

    const drafts: TempDocDraftRecord[] = await new Promise((resolve) => {
      try {
        const tx = db.transaction(IDB_STORE_DRAFTS, 'readonly');
        const req = tx.objectStore(IDB_STORE_DRAFTS).getAll();
        req.onsuccess = () => {
          const raw = Array.isArray(req.result) ? req.result : [];
          const filtered = raw.filter(
            (r: TempDocDraftRecord) =>
              r &&
              isValidPersistentDocId(r.docId) &&
              r.doc &&
              r.ownerUid === ownerUid
          );
          resolve(filtered);
        };
        req.onerror = () => resolve([]);
      } catch {
        resolve([]);
      }
    });

    return { vaultDocs, drafts, snapshotAt };
  } catch {
    return { vaultDocs: [], drafts: [] };
  }
}

