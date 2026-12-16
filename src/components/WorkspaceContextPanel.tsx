import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  FileText,
  GripVertical,
  ListOrdered,
  Plus,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import { JotDocument, Workspace } from '../types';
import { isMarkdownJottingDoc } from '../utils/wikilinkParser';

export interface WorkspaceContextPanelProps {
  workspaces: Workspace[];
  activeWorkspaceId?: string;
  allDocs: JotDocument[];
  activeDocId?: string;
  contextDocIds: string[];
  onUpdateContextDocIds: (nextDocIds: string[]) => void;
  onSelectDocument: (docId: string, options?: { preserveReadingMode?: boolean }) => void;
  onCreateDocument?: (
    title: string,
    workspaceId?: string,
    initialMarkdown?: string
  ) => Promise<JotDocument | void> | JotDocument | void;
  viewMode?: 'edit' | 'reading' | 'mindmap' | 'graph';
  onSetViewMode?: (mode: 'edit' | 'reading' | 'mindmap' | 'graph', targetDocId?: string) => void;
}

const formatMdFileName = (title?: string) => {
  const clean = (title || 'Untitled').trim().replace(/\.md$/i, '');
  return `${clean || 'Untitled'}.md`;
};

export function resolveWorkspaceContextSequence(
  contextDocIds: string[],
  allDocs: JotDocument[]
): JotDocument[] {
  const docById = new Map<string, JotDocument>();
  for (const doc of allDocs || []) {
    if (isMarkdownJottingDoc(doc)) {
      docById.set(doc.id, doc);
    }
  }
  const seen = new Set<string>();
  const ordered: JotDocument[] = [];
  for (const id of contextDocIds || []) {
    if (seen.has(id)) continue;
    const match = docById.get(id);
    if (match) {
      seen.add(id);
      ordered.push(match);
    }
  }
  return ordered;
}

export function reorderWorkspaceContextIds(
  orderedIds: string[],
  fromIndex: number,
  toIndex: number
): string[] {
  if (fromIndex < 0 || fromIndex >= orderedIds.length) return [...orderedIds];
  const next = [...orderedIds];
  const [moved] = next.splice(fromIndex, 1);
  const adjustedIdx = fromIndex < toIndex ? toIndex - 1 : toIndex;
  const clampedIdx = Math.max(0, Math.min(next.length, adjustedIdx));
  next.splice(clampedIdx, 0, moved);
  return next;
}

export const WorkspaceContextPanel: React.FC<WorkspaceContextPanelProps> = ({
  workspaces,
  activeWorkspaceId,
  allDocs,
  activeDocId,
  contextDocIds,
  onUpdateContextDocIds,
  onSelectDocument,
  onCreateDocument,
  viewMode = 'edit',
  onSetViewMode,
}) => {
  const [isPickerOpen, setIsPickerOpen] = useState(false);
  const [pickerSearch, setPickerSearch] = useState('');
  const [includeOtherWorkspaces, setIncludeOtherWorkspaces] = useState(false);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [dropTargetIndex, setDropTargetIndex] = useState<number | null>(null);
  const [isExternalDragOver, setIsExternalDragOver] = useState(false);

  const activeWorkspace = useMemo(
    () => workspaces.find((w) => w.id === activeWorkspaceId) || workspaces[0],
    [workspaces, activeWorkspaceId]
  );

  const markdownDocs = useMemo(
    () => (allDocs || []).filter((d) => isMarkdownJottingDoc(d)),
    [allDocs]
  );

  const docById = useMemo(() => {
    const map = new Map<string, JotDocument>();
    markdownDocs.forEach((d) => map.set(d.id, d));
    return map;
  }, [markdownDocs]);

  // Ordered sequence resolved against existing active .md documents
  const orderedDocs = useMemo(() => {
    const seen = new Set<string>();
    const list: JotDocument[] = [];
    for (const id of contextDocIds || []) {
      if (seen.has(id)) continue;
      const doc = docById.get(id);
      if (doc) {
        seen.add(id);
        list.push(doc);
      }
    }
    return list;
  }, [contextDocIds, docById]);

  const orderedDocIdSet = useMemo(() => new Set(orderedDocs.map((d) => d.id)), [orderedDocs]);

  const activeSequenceIndex = useMemo(
    () => (activeDocId ? orderedDocs.findIndex((d) => d.id === activeDocId) : -1),
    [orderedDocs, activeDocId]
  );

  const prevDocInSequence = activeSequenceIndex > 0 ? orderedDocs[activeSequenceIndex - 1] : null;
  const nextDocInSequence =
    activeSequenceIndex >= 0 && activeSequenceIndex < orderedDocs.length - 1
      ? orderedDocs[activeSequenceIndex + 1]
      : null;

  // Available .md documents in directory not yet added to this workspace context
  const availableDocs = useMemo(() => {
    const primaryWsId = activeWorkspace?.id;
    const defaultWsId = workspaces[0]?.id;
    const q = pickerSearch.trim().toLowerCase();

    return markdownDocs.filter((d) => {
      if (orderedDocIdSet.has(d.id)) return false;
      const docWsId = d.workspaceId || defaultWsId;
      const belongsToActiveWs = !primaryWsId || docWsId === primaryWsId;
      if (!includeOtherWorkspaces && !belongsToActiveWs) return false;
      if (q) {
        const titleMatch = (d.title || '').toLowerCase().includes(q);
        const tagMatch = (d.tags || []).some((t) => t.toLowerCase().includes(q));
        return titleMatch || tagMatch;
      }
      return true;
    });
  }, [
    markdownDocs,
    orderedDocIdSet,
    activeWorkspace?.id,
    workspaces,
    includeOtherWorkspaces,
    pickerSearch,
  ]);

  const activeWorkspaceUnaddedDocs = useMemo(() => {
    const primaryWsId = activeWorkspace?.id;
    const defaultWsId = workspaces[0]?.id;
    return markdownDocs.filter((d) => {
      if (orderedDocIdSet.has(d.id)) return false;
      const docWsId = d.workspaceId || defaultWsId;
      return !primaryWsId || docWsId === primaryWsId;
    });
  }, [markdownDocs, orderedDocIdSet, activeWorkspace?.id, workspaces]);

  const insertOrMoveDocId = (docId: string, targetIndex?: number) => {
    const baseIds = orderedDocs.map((d) => d.id);
    const existingIdx = baseIds.indexOf(docId);
    let nextIds: string[];

    if (existingIdx !== -1) {
      if (targetIndex === undefined) return;
      nextIds = [...baseIds];
      const [moved] = nextIds.splice(existingIdx, 1);
      const adjustedIdx = existingIdx < targetIndex ? targetIndex - 1 : targetIndex;
      const clampedIdx = Math.max(0, Math.min(nextIds.length, adjustedIdx));
      nextIds.splice(clampedIdx, 0, moved);
    } else {
      nextIds = [...baseIds];
      const clampedIdx =
        targetIndex === undefined
          ? nextIds.length
          : Math.max(0, Math.min(nextIds.length, targetIndex));
      nextIds.splice(clampedIdx, 0, docId);
    }

    onUpdateContextDocIds(nextIds);
  };

  const handleRemoveFromContext = (docId: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    const nextIds = orderedDocs.map((d) => d.id).filter((id) => id !== docId);
    onUpdateContextDocIds(nextIds);
  };

  const handleMoveItem = (index: number, delta: -1 | 1, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    const targetIdx = index + delta;
    if (targetIdx < 0 || targetIdx >= orderedDocs.length) return;
    const nextIds = orderedDocs.map((d) => d.id);
    const [moved] = nextIds.splice(index, 1);
    nextIds.splice(targetIdx, 0, moved);
    onUpdateContextDocIds(nextIds);
  };

  const handleAddAllWorkspaceDocs = () => {
    if (activeWorkspaceUnaddedDocs.length === 0) return;
    const nextIds = [
      ...orderedDocs.map((d) => d.id),
      ...activeWorkspaceUnaddedDocs.map((d) => d.id),
    ];
    onUpdateContextDocIds(nextIds);
  };

  const resolveDroppedDocId = async (dt: DataTransfer): Promise<string | null> => {
    const explicitDocId = dt.getData('application/x-jotting-doc-id');
    if (explicitDocId && docById.has(explicitDocId)) {
      return explicitDocId;
    }

    const rawNodeJson = dt.getData('application/x-jotting-file-node');
    if (rawNodeJson) {
      try {
        const nodeData = JSON.parse(rawNodeJson) as {
          id?: string;
          name?: string;
          content?: string;
          workspaceId?: string;
        };
        const cleanTitle = (nodeData.name || '').replace(/\.md$/i, '').trim();
        if (nodeData.name?.toLowerCase().endsWith('.md')) {
          const existing = markdownDocs.find(
            (d) =>
              d.id === nodeData.id ||
              d.title.trim().toLowerCase() === cleanTitle.toLowerCase()
          );
          if (existing) return existing.id;
          if (onCreateDocument && cleanTitle) {
            const created = await onCreateDocument(
              cleanTitle,
              nodeData.workspaceId || activeWorkspace?.id,
              nodeData.content
            );
            if (created && created.id && isMarkdownJottingDoc(created)) {
              return created.id;
            }
          }
        }
      } catch {
        // ignore malformed payload
      }
    }

    const plainText = dt.getData('text/plain');
    if (plainText) {
      if (plainText.startsWith('jotting-doc-') && !plainText.endsWith('-mindmap')) {
        const extracted = plainText.replace(/^jotting-doc-/, '');
        if (docById.has(extracted)) return extracted;
      }
      if (docById.has(plainText)) return plainText;
    }

    return null;
  };

  const handleDropAt = async (e: React.DragEvent, targetIndex: number) => {
    e.preventDefault();
    e.stopPropagation();

    const localIdxRaw = e.dataTransfer.getData('application/x-jotting-context-index');
    if (localIdxRaw !== '') {
      const fromIdx = Number(localIdxRaw);
      if (!Number.isNaN(fromIdx) && fromIdx >= 0 && fromIdx < orderedDocs.length) {
        const nextIds = orderedDocs.map((d) => d.id);
        const [moved] = nextIds.splice(fromIdx, 1);
        const adjustedIdx = fromIdx < targetIndex ? targetIndex - 1 : targetIndex;
        const clampedIdx = Math.max(0, Math.min(nextIds.length, adjustedIdx));
        nextIds.splice(clampedIdx, 0, moved);
        onUpdateContextDocIds(nextIds);
      }
    } else {
      const resolvedId = await resolveDroppedDocId(e.dataTransfer);
      if (resolvedId) {
        insertOrMoveDocId(resolvedId, targetIndex);
      }
    }

    setDragIndex(null);
    setDropTargetIndex(null);
    setIsExternalDragOver(false);
  };

  const handleOpenInContext = (docId: string) => {
    if (viewMode === 'reading') {
      onSelectDocument(docId, { preserveReadingMode: true });
    } else {
      onSelectDocument(docId);
    }
  };

  const handleOpenSequenceInReader = () => {
    const targetDoc =
      (activeSequenceIndex >= 0 ? orderedDocs[activeSequenceIndex] : orderedDocs[0]) || null;
    if (!targetDoc) return;
    if (targetDoc.id !== activeDocId) {
      onSelectDocument(targetDoc.id, { preserveReadingMode: true });
    }
    onSetViewMode?.('reading', targetDoc.id);
  };

  const showDirectoryPicker = isPickerOpen || orderedDocs.length === 0;

  return (
    <div className="flex-1 flex flex-col h-full min-h-0 bg-[#0c0d12] text-neutral-200 select-none overflow-hidden">
      {/* Header Strip */}
      <div className="px-3 py-2 border-b border-neutral-800/80 bg-[#0e0f15] flex items-center justify-between gap-2 shrink-0">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <ListOrdered className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
            <span className="text-xs font-bold text-white truncate">Workspace Context</span>
            <span className="px-1.5 py-0.5 rounded bg-neutral-900 border border-neutral-800 text-[10px] font-mono text-indigo-300 tabular-nums shrink-0">
              {orderedDocs.length}
            </span>
          </div>
          <p className="text-[10px] text-neutral-500 truncate mt-0.5">
            Ordered reading sequence for {activeWorkspace?.name || 'workspace'}
          </p>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {orderedDocs.length > 0 && viewMode !== 'reading' && onSetViewMode && (
            <button
              type="button"
              onClick={handleOpenSequenceInReader}
              title="Open sequence in Reader View"
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/35 border border-emerald-500/40 text-emerald-300 text-[11px] font-semibold cursor-pointer transition-colors"
            >
              <BookOpen className="w-3 h-3" />
              <span>Read</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setIsPickerOpen((prev) => !prev)}
            title={showDirectoryPicker ? 'Hide directory .md picker' : 'Add .md files from directory'}
            className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold border cursor-pointer transition-colors ${
              isPickerOpen
                ? 'bg-indigo-600 border-indigo-500 text-white'
                : 'bg-neutral-900 hover:bg-neutral-800 border-neutral-700/80 text-neutral-200'
            }`}
          >
            <Plus className="w-3 h-3" />
            <span>Add</span>
          </button>
        </div>
      </div>

      {/* Ordered Reading Sequence List (Drop Zone) */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          e.dataTransfer.dropEffect = dragIndex !== null ? 'move' : 'copy';
          if (dragIndex === null && !isExternalDragOver) {
            setIsExternalDragOver(true);
          }
          if (orderedDocs.length === 0) {
            setDropTargetIndex(0);
          }
        }}
        onDragLeave={(e) => {
          if (e.currentTarget === e.target) {
            setIsExternalDragOver(false);
            setDropTargetIndex(null);
          }
        }}
        onDrop={(e) => handleDropAt(e, orderedDocs.length)}
        className={`flex-1 min-h-0 overflow-y-auto custom-scrollbar p-2 space-y-1 transition-colors ${
          isExternalDragOver ? 'bg-indigo-950/20 ring-1 ring-inset ring-indigo-500/40' : ''
        }`}
      >
        {orderedDocs.length === 0 ? (
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDropTargetIndex(0);
            }}
            onDrop={(e) => handleDropAt(e, 0)}
            className={`rounded-xl border border-dashed p-4 text-center space-y-2 transition-colors ${
              dropTargetIndex === 0 || isExternalDragOver
                ? 'border-indigo-400 bg-indigo-950/30'
                : 'border-neutral-800 bg-neutral-950/60'
            }`}
          >
            <Sparkles className="w-5 h-5 text-indigo-400 mx-auto" />
            <div className="text-xs font-semibold text-neutral-200">
              Build your reading sequence
            </div>
            <p className="text-[11px] text-neutral-400 leading-relaxed">
              Add or drop only the <span className="font-mono text-indigo-300">.md</span> files you want in this workspace&apos;s reading order. Drag items to arrange what comes next.
            </p>
          </div>
        ) : (
          orderedDocs.map((doc, idx) => {
            const isActive = doc.id === activeDocId;
            const isBeingDragged = dragIndex === idx;
            const showDropBefore = dropTargetIndex === idx && dragIndex !== idx;
            const showDropAfter =
              idx === orderedDocs.length - 1 && dropTargetIndex === orderedDocs.length;

            return (
              <div key={doc.id} className="relative">
                {showDropBefore && (
                  <div className="h-0.5 w-full rounded-full bg-cyan-400 shadow-[0_0_8px_rgba(34,211,238,0.8)] mb-1" />
                )}

                <div
                  draggable={true}
                  onDragStart={(e) => {
                    e.dataTransfer.setData('application/x-jotting-context-index', String(idx));
                    e.dataTransfer.setData('application/x-jotting-doc-id', doc.id);
                    e.dataTransfer.setData('text/plain', doc.id);
                    e.dataTransfer.effectAllowed = 'move';
                    setDragIndex(idx);
                  }}
                  onDragEnd={() => {
                    setDragIndex(null);
                    setDropTargetIndex(null);
                    setIsExternalDragOver(false);
                  }}
                  onDragOver={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    const rect = e.currentTarget.getBoundingClientRect();
                    const isBottomHalf = e.clientY - rect.top > rect.height / 2;
                    setDropTargetIndex(isBottomHalf ? idx + 1 : idx);
                  }}
                  onDrop={(e) => {
                    const rect = e.currentTarget.getBoundingClientRect();
                    const isBottomHalf = e.clientY - rect.top > rect.height / 2;
                    void handleDropAt(e, isBottomHalf ? idx + 1 : idx);
                  }}
                  onClick={() => handleOpenInContext(doc.id)}
                  className={`group flex items-center justify-between gap-1.5 px-2 py-1.5 rounded-xl border transition-all cursor-pointer ${
                    isBeingDragged
                      ? 'opacity-40 border-dashed border-indigo-400 bg-indigo-950/30'
                      : isActive
                      ? 'bg-indigo-600/20 border-indigo-500/70 text-white shadow-sm'
                      : 'bg-[#12131b] hover:bg-[#171925] border-neutral-800/80 hover:border-neutral-700 text-neutral-300'
                  }`}
                >
                  <div className="flex items-center gap-1.5 min-w-0 flex-1">
                    <GripVertical className="w-3.5 h-3.5 text-neutral-600 group-hover:text-neutral-400 shrink-0 cursor-grab active:cursor-grabbing" />
                    <span
                      className={`min-w-[20px] h-[20px] px-1 rounded-md text-[10px] font-mono font-bold flex items-center justify-center tabular-nums shrink-0 ${
                        isActive
                          ? 'bg-indigo-500 text-white'
                          : 'bg-neutral-900 text-neutral-400 border border-neutral-800'
                      }`}
                    >
                      {String(idx + 1).padStart(2, '0')}
                    </span>
                    <FileText
                      className={`w-3.5 h-3.5 shrink-0 ${
                        isActive ? 'text-indigo-300' : 'text-slate-400'
                      }`}
                    />
                    <span className="text-xs font-medium truncate" title={formatMdFileName(doc.title)}>
                      {formatMdFileName(doc.title)}
                    </span>
                  </div>

                  {/* Sequence Ordering & Drop Controls */}
                  <div className="flex items-center gap-0.5 shrink-0 opacity-75 group-hover:opacity-100 transition-opacity">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={(e) => handleMoveItem(idx, -1, e)}
                      title="Move earlier in sequence"
                      className="p-1 rounded hover:bg-neutral-800 text-neutral-400 hover:text-white disabled:opacity-25 disabled:pointer-events-none cursor-pointer"
                    >
                      <ChevronUp className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === orderedDocs.length - 1}
                      onClick={(e) => handleMoveItem(idx, 1, e)}
                      title="Move later in sequence"
                      className="p-1 rounded hover:bg-neutral-800 text-neutral-400 hover:text-white disabled:opacity-25 disabled:pointer-events-none cursor-pointer"
                    >
                      <ChevronDown className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => handleRemoveFromContext(doc.id, e)}
                      title="Drop from Workspace Context (keeps file in directory)"
                      className="p-1 rounded hover:bg-rose-950/70 text-neutral-400 hover:text-rose-300 cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                </div>

                {showDropAfter && (
                  <div className="h-0.5 w-full rounded-full bg-cyan-400 shadow-[0_0_8px_rgba(34,211,238,0.8)] mt-1" />
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Active Sequence Stepper Bar (Prev / Next) */}
      {orderedDocs.length > 0 && (
        <div className="px-2.5 py-2 border-t border-neutral-800/80 bg-[#0e0f15] flex items-center justify-between gap-2 shrink-0">
          <button
            type="button"
            disabled={!prevDocInSequence}
            onClick={() => prevDocInSequence && handleOpenInContext(prevDocInSequence.id)}
            title={
              prevDocInSequence
                ? `Previous: ${formatMdFileName(prevDocInSequence.title)}`
                : 'No previous file in sequence'
            }
            className="flex items-center gap-1 px-2 py-1 rounded-lg bg-neutral-900 hover:bg-neutral-800 border border-neutral-800 text-[11px] font-medium text-neutral-200 disabled:opacity-35 disabled:pointer-events-none cursor-pointer transition-colors"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
            <span>Prev</span>
          </button>

          <span className="text-[10px] font-mono text-neutral-400 tabular-nums truncate">
            {activeSequenceIndex >= 0
              ? `Step ${activeSequenceIndex + 1} of ${orderedDocs.length}`
              : `${orderedDocs.length} queued`}
          </span>

          <button
            type="button"
            disabled={!nextDocInSequence && activeSequenceIndex !== -1}
            onClick={() => {
              const target = nextDocInSequence || (activeSequenceIndex === -1 ? orderedDocs[0] : null);
              if (target) handleOpenInContext(target.id);
            }}
            title={
              nextDocInSequence
                ? `Next: ${formatMdFileName(nextDocInSequence.title)}`
                : activeSequenceIndex === -1 && orderedDocs[0]
                ? `Start: ${formatMdFileName(orderedDocs[0].title)}`
                : 'End of reading sequence'
            }
            className="flex items-center gap-1 px-2 py-1 rounded-lg bg-indigo-600/90 hover:bg-indigo-500 text-[11px] font-semibold text-white disabled:opacity-35 disabled:pointer-events-none cursor-pointer transition-colors"
          >
            <span>{activeSequenceIndex === -1 ? 'Start' : 'Next'}</span>
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Collapsible Directory .md File Picker */}
      {showDirectoryPicker && (
        <div className="border-t border-neutral-800 bg-[#090a0f] flex flex-col max-h-[46%] shrink-0">
          <div className="px-2.5 py-2 border-b border-neutral-800/80 flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-neutral-300 truncate">
              Directory .md files ({availableDocs.length})
            </span>
            <div className="flex items-center gap-1.5 shrink-0">
              {workspaces.length > 1 && (
                <button
                  type="button"
                  onClick={() => setIncludeOtherWorkspaces((prev) => !prev)}
                  className={`px-1.5 py-0.5 rounded text-[10px] font-medium border cursor-pointer transition-colors ${
                    includeOtherWorkspaces
                      ? 'bg-indigo-950 text-indigo-300 border-indigo-600/60'
                      : 'bg-neutral-900 text-neutral-400 border-neutral-800 hover:text-white'
                  }`}
                  title="Include .md files from other workspaces"
                >
                  All WS
                </button>
              )}
              {orderedDocs.length > 0 && (
                <button
                  type="button"
                  onClick={() => setIsPickerOpen(false)}
                  className="p-0.5 text-neutral-400 hover:text-white cursor-pointer"
                  title="Close picker"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          <div className="px-2.5 pt-2 pb-1.5">
            <div className="flex items-center gap-1.5 px-2 py-1 rounded-lg bg-neutral-900 border border-neutral-800 focus-within:border-indigo-500/60">
              <Search className="w-3 h-3 text-neutral-500 shrink-0" />
              <input
                type="text"
                value={pickerSearch}
                onChange={(e) => setPickerSearch(e.target.value)}
                placeholder="Filter .md files to add..."
                className="w-full min-w-0 bg-transparent text-[11px] text-white placeholder-neutral-500 focus:outline-none"
              />
              {pickerSearch && (
                <button
                  type="button"
                  onClick={() => setPickerSearch('')}
                  className="text-neutral-500 hover:text-white cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto custom-scrollbar px-2 pb-2 space-y-1">
            {availableDocs.length > 0 ? (
              availableDocs.map((doc) => {
                const wsLabel =
                  includeOtherWorkspaces && doc.workspaceId && doc.workspaceId !== activeWorkspace?.id
                    ? workspaces.find((w) => w.id === doc.workspaceId)?.name
                    : undefined;

                return (
                  <div
                    key={doc.id}
                    draggable={true}
                    onDragStart={(e) => {
                      e.dataTransfer.setData('application/x-jotting-doc-id', doc.id);
                      e.dataTransfer.setData('text/plain', doc.id);
                      e.dataTransfer.effectAllowed = 'copy';
                    }}
                    onClick={() => insertOrMoveDocId(doc.id)}
                    className="group flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg bg-neutral-900/70 hover:bg-neutral-800/90 border border-neutral-800/80 hover:border-indigo-500/50 cursor-pointer transition-colors"
                    title="Click or drag into the sequence above"
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      <FileText className="w-3.5 h-3.5 text-neutral-400 shrink-0" />
                      <span className="text-[11px] text-neutral-200 truncate">
                        {formatMdFileName(doc.title)}
                      </span>
                      {wsLabel && (
                        <span className="text-[9px] font-mono px-1 py-0.2 rounded bg-neutral-950 border border-neutral-800 text-neutral-400 shrink-0 truncate max-w-[80px]">
                          {wsLabel}
                        </span>
                      )}
                    </div>
                    <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-indigo-600/20 group-hover:bg-indigo-600 text-indigo-300 group-hover:text-white text-[10px] font-semibold shrink-0 transition-colors">
                      <Plus className="w-2.5 h-2.5" />
                      <span>Add</span>
                    </span>
                  </div>
                );
              })
            ) : (
              <p className="text-[11px] text-neutral-500 text-center py-3">
                {pickerSearch
                  ? 'No matching .md files left to add.'
                  : 'All workspace .md files are already in your sequence.'}
              </p>
            )}
          </div>

          {(activeWorkspaceUnaddedDocs.length > 0 || orderedDocs.length > 0) && (
            <div className="px-2.5 py-1.5 border-t border-neutral-800/80 flex items-center justify-between gap-2 text-[10px]">
              {activeWorkspaceUnaddedDocs.length > 0 ? (
                <button
                  type="button"
                  onClick={handleAddAllWorkspaceDocs}
                  className="text-indigo-400 hover:text-indigo-300 font-semibold cursor-pointer"
                >
                  + Add all workspace .md ({activeWorkspaceUnaddedDocs.length})
                </button>
              ) : (
                <span />
              )}
              {orderedDocs.length > 0 && (
                <button
                  type="button"
                  onClick={() => onUpdateContextDocIds([])}
                  className="text-neutral-400 hover:text-rose-300 font-medium cursor-pointer"
                >
                  Clear sequence
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
