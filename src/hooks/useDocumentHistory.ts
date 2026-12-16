import { useState, useRef, useCallback } from 'react';
import { JotDocument, ContentBlock, DocumentPageLayout } from '../types';

export interface DocumentSnapshot {
  id: string;
  docId: string;
  timestamp: number;
  title: string;
  blocks: ContentBlock[];
  tags?: string[];
  pageLayout?: DocumentPageLayout;
  description: string;
  kind?: 'edit' | 'layout';
}

const MAX_HISTORY_LENGTH = 50;

export const TYPING_DEBOUNCE_MS = 750;

export function cloneBlocksFast(blocks: ContentBlock[]): ContentBlock[] {
  if (typeof structuredClone === 'function') {
    try {
      return structuredClone(blocks);
    } catch {
      // Fall back to JSON cloning if a non-cloneable field ever appears
    }
  }
  return JSON.parse(JSON.stringify(blocks));
}

export function shouldDebounceTypingSnapshot(params: {
  isTyping: boolean;
  force?: boolean;
  docId: string;
  description: string;
  now: number;
  lastMeta: { docId: string; timestamp: number; description: string } | null;
}): boolean {
  if (!params.isTyping || params.force || !params.lastMeta) return false;
  return (
    params.lastMeta.docId === params.docId &&
    params.lastMeta.description === params.description &&
    params.now - params.lastMeta.timestamp < TYPING_DEBOUNCE_MS
  );
}

export function useDocumentHistory() {
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);

  // Store history stacks per document ID
  const undoStacksRef = useRef<Record<string, DocumentSnapshot[]>>({});
  const redoStacksRef = useRef<Record<string, DocumentSnapshot[]>>({});

  // Track last snapshot timestamp and type for debouncing continuous text typing
  const lastSnapshotMetaRef = useRef<{
    docId: string;
    timestamp: number;
    description: string;
    fingerprint: string;
  } | null>(null);

  const updateFlags = (docId: string) => {
    const undoLen = (undoStacksRef.current[docId] || []).length;
    const redoLen = (redoStacksRef.current[docId] || []).length;
    setCanUndo(undoLen > 0);
    setCanRedo(redoLen > 0);
  };

  const getDocFingerprint = (doc: JotDocument) => {
    const layoutSig = doc.pageLayout
      ? `${doc.pageLayout.pageWidthMode}:${doc.pageLayout.customWidthPx}:${doc.pageLayout.leftMarginPx}:${doc.pageLayout.rightMarginPx}`
      : 'default';
    const blocksSig = doc.blocks
      .map(
        (b) =>
          `${b.id}:${b.type}:${b.content || ''}:${b.blockWidthPx ?? ''}:${b.blockLeftMarginPx ?? ''}:${b.blockRightMarginPx ?? ''}:${b.blockHeightPx ?? ''}:${b.layoutRowId ?? ''}:${b.imageWidth ?? ''}:${b.imageWrap ?? ''}:${b.language ?? ''}:${b.headingLevel ?? ''}:${b.calloutType ?? ''}:${b.color ?? ''}:${b.backgroundColor ?? ''}`
      )
      .join('|');
    return `${doc.title || ''}::${(doc.tags || []).join(',')}::${layoutSig}::${doc.blocks.length}::${blocksSig}`;
  };

  /**
   * Pushes a new snapshot onto the undo stack for the given document.
   * If `isTyping` is true, checks the 750ms debounce window FIRST in O(1) before computing
   * a full-document fingerprint or deep-cloning blocks.
   */
  const pushSnapshot = useCallback(
    (
      doc: JotDocument,
      description = 'Edit document',
      isTyping = false,
      options?: { kind?: 'edit' | 'layout'; force?: boolean }
    ) => {
      if (!doc || !doc.id) return;

      const docId = doc.id;
      const now = Date.now();
      const lastMeta = lastSnapshotMetaRef.current;

      // Fast O(1) path: debounce continuous typing BEFORE running O(N) document fingerprinting
      if (
        shouldDebounceTypingSnapshot({
          isTyping,
          force: options?.force,
          docId,
          description,
          now,
          lastMeta,
        })
      ) {
        if (lastMeta) {
          lastMeta.timestamp = now;
        }
        return;
      }

      if (!undoStacksRef.current[docId]) {
        undoStacksRef.current[docId] = [];
      }
      if (!redoStacksRef.current[docId]) {
        redoStacksRef.current[docId] = [];
      }

      const currentFingerprint = getDocFingerprint(doc);

      // Check if identical to last snapshot
      if (!options?.force && lastMeta && lastMeta.docId === docId && lastMeta.fingerprint === currentFingerprint) {
        return;
      }

      const snapshot: DocumentSnapshot = {
        id: `snap-${now}-${Math.random().toString(36).substring(2, 6)}`,
        docId,
        timestamp: now,
        title: doc.title,
        blocks: cloneBlocksFast(doc.blocks),
        tags: doc.tags ? [...doc.tags] : [],
        pageLayout: doc.pageLayout ? { ...doc.pageLayout } : undefined,
        description,
        kind: options?.kind || 'edit',
      };

      const stack = undoStacksRef.current[docId];
      stack.push(snapshot);
      if (stack.length > MAX_HISTORY_LENGTH) {
        stack.shift();
      }

      // A new edit clears redo stack
      redoStacksRef.current[docId] = [];

      lastSnapshotMetaRef.current = {
        docId,
        timestamp: now,
        description,
        fingerprint: currentFingerprint,
      };

      updateFlags(docId);
    },
    []
  );

  /**
   * Undoes the last action for the current document.
   * Returns the restored snapshot data or null if stack is empty.
   */
  const undo = useCallback((currentDoc: JotDocument): DocumentSnapshot | null => {
    if (!currentDoc || !currentDoc.id) return null;
    const docId = currentDoc.id;

    const undoStack = undoStacksRef.current[docId] || [];
    if (undoStack.length === 0) return null;

    // Pop the previous state
    const previousSnapshot = undoStack.pop()!;

    // Save current state into redo stack
    if (!redoStacksRef.current[docId]) {
      redoStacksRef.current[docId] = [];
    }
    const currentSnapshot: DocumentSnapshot = {
      id: `snap-${Date.now()}`,
      docId,
      timestamp: Date.now(),
      title: currentDoc.title,
      blocks: cloneBlocksFast(currentDoc.blocks),
      tags: currentDoc.tags ? [...currentDoc.tags] : [],
      pageLayout: currentDoc.pageLayout ? { ...currentDoc.pageLayout } : undefined,
      description: previousSnapshot.description,
      kind: previousSnapshot.kind || 'edit',
    };
    redoStacksRef.current[docId].push(currentSnapshot);

    lastSnapshotMetaRef.current = null;
    updateFlags(docId);
    return previousSnapshot;
  }, []);

  /**
   * Redoes the last undone action for the current document.
   */
  const redo = useCallback((currentDoc: JotDocument): DocumentSnapshot | null => {
    if (!currentDoc || !currentDoc.id) return null;
    const docId = currentDoc.id;

    const redoStack = redoStacksRef.current[docId] || [];
    if (redoStack.length === 0) return null;

    // Pop the next state from redo
    const nextSnapshot = redoStack.pop()!;

    // Push current state into undo stack
    if (!undoStacksRef.current[docId]) {
      undoStacksRef.current[docId] = [];
    }
    const currentSnapshot: DocumentSnapshot = {
      id: `snap-${Date.now()}`,
      docId,
      timestamp: Date.now(),
      title: currentDoc.title,
      blocks: cloneBlocksFast(currentDoc.blocks),
      tags: currentDoc.tags ? [...currentDoc.tags] : [],
      pageLayout: currentDoc.pageLayout ? { ...currentDoc.pageLayout } : undefined,
      description: nextSnapshot.description,
      kind: nextSnapshot.kind || 'edit',
    };
    undoStacksRef.current[docId].push(currentSnapshot);

    lastSnapshotMetaRef.current = null;
    updateFlags(docId);
    return nextSnapshot;
  }, []);

  const switchDocument = useCallback((docId: string) => {
    updateFlags(docId);
  }, []);

  const isTopUndoLayout = useCallback((docId?: string | null): boolean => {
    if (!docId) return false;
    const stack = undoStacksRef.current[docId];
    if (!stack || stack.length === 0) return false;
    return stack[stack.length - 1]?.kind === 'layout';
  }, []);

  const isTopRedoLayout = useCallback((docId?: string | null): boolean => {
    if (!docId) return false;
    const stack = redoStacksRef.current[docId];
    if (!stack || stack.length === 0) return false;
    return stack[stack.length - 1]?.kind === 'layout';
  }, []);

  const resetLastSnapshotMeta = useCallback(() => {
    lastSnapshotMetaRef.current = null;
  }, []);

  return {
    canUndo,
    canRedo,
    pushSnapshot,
    undo,
    redo,
    switchDocument,
    isTopUndoLayout,
    isTopRedoLayout,
    resetLastSnapshotMeta,
  };
}
