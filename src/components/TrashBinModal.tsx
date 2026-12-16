import React, { useMemo, useState } from 'react';
import {
  Trash2,
  RotateCcw,
  X,
  Search,
  FileText,
  AlertTriangle,
  Folder,
  Clock,
} from 'lucide-react';
import { JotDocument, Workspace } from '../types';

interface TrashBinModalProps {
  isOpen: boolean;
  onClose: () => void;
  trashedDocuments: JotDocument[];
  workspaces: Workspace[];
  onRestoreDocuments: (docIds: string[]) => Promise<void> | void;
  onPermanentDeleteDocuments: (docIds: string[]) => Promise<void> | void;
  onEmptyTrash: () => Promise<void> | void;
  isBusy?: boolean;
}

export const TrashBinModal: React.FC<TrashBinModalProps> = ({
  isOpen,
  onClose,
  trashedDocuments,
  workspaces,
  onRestoreDocuments,
  onPermanentDeleteDocuments,
  onEmptyTrash,
  isBusy = false,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [confirmEmptyOpen, setConfirmEmptyOpen] = useState(false);
  const [confirmEmptyInput, setConfirmEmptyInput] = useState('');
  const [confirmPermanentId, setConfirmPermanentId] = useState<string | null>(null);
  const [confirmPermanentInput, setConfirmPermanentInput] = useState('');

  const workspaceMap = useMemo(() => {
    const map = new Map<string, string>();
    workspaces.forEach((w) => map.set(w.id, w.name));
    return map;
  }, [workspaces]);

  const sortedTrashed = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return [...trashedDocuments]
      .filter((doc) => {
        if (!q) return true;
        const titleMatch = (doc.title || '').toLowerCase().includes(q);
        const bodyMatch = (doc.blocks || []).some((b) =>
          (b.content || '').toLowerCase().includes(q)
        );
        return titleMatch || bodyMatch;
      })
      .sort((a, b) => {
        const aTime = new Date(a.deletedAt || a.updatedAt || 0).getTime();
        const bTime = new Date(b.deletedAt || b.updatedAt || 0).getTime();
        return bTime - aTime;
      });
  }, [trashedDocuments, searchQuery]);

  if (!isOpen) return null;

  const formatDeletedTime = (iso?: string) => {
    if (!iso) return 'Recently deleted';
    try {
      const d = new Date(iso);
      return d.toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
    } catch {
      return 'Recently deleted';
    }
  };

  return (
    <div
      className="fixed inset-0 bg-black/80 backdrop-blur-md z-[125] flex items-center justify-center p-4"
      onClick={() => !isBusy && onClose()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="trash-bin-modal-title"
        className="bg-[#0c0d12] border border-neutral-800 rounded-2xl max-w-2xl w-full max-h-[84vh] flex flex-col shadow-2xl overflow-hidden text-white"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-neutral-800 flex items-center justify-between gap-4 bg-[#111218] shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="p-2 rounded-xl bg-neutral-900 border border-neutral-800 text-neutral-300 shrink-0">
              <Trash2 className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2
                id="trash-bin-modal-title"
                className="text-base font-bold text-white tracking-tight flex items-center gap-2"
              >
                <span>Trash Bin</span>
                <span className="text-xs font-mono tabular-nums text-neutral-400">
                  ({trashedDocuments.length})
                </span>
              </h2>
              <p className="text-xs text-neutral-400 truncate">
                Restore deleted jottings back to their workspace or remove them permanently.
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={isBusy}
            onClick={onClose}
            aria-label="Close Trash Bin"
            className="p-1.5 rounded-lg text-neutral-400 hover:text-white hover:bg-neutral-800 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Search & Bulk Actions */}
        {trashedDocuments.length > 0 && (
          <div className="px-6 py-3 border-b border-neutral-800/80 flex flex-col gap-2.5 bg-[#0e0f15] shrink-0">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 bg-neutral-900 border border-neutral-800 px-3 py-1.5 rounded-xl flex-1 min-w-[200px]">
                <Search className="w-3.5 h-3.5 text-neutral-500 shrink-0" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Filter deleted jottings..."
                  className="w-full bg-transparent text-xs text-white placeholder-neutral-500 focus:outline-none"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="text-neutral-500 hover:text-white cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {!confirmEmptyOpen && (
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => {
                      setConfirmEmptyOpen(true);
                      setConfirmEmptyInput('');
                      setConfirmPermanentId(null);
                      setConfirmPermanentInput('');
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-neutral-900 hover:bg-rose-950/60 border border-neutral-800 hover:border-rose-800/70 text-xs font-medium text-neutral-300 hover:text-rose-200 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Empty Trash</span>
                  </button>
                )}
              </div>
            </div>

            {confirmEmptyOpen && (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-rose-950/35 border border-rose-800/60 px-3 py-2 rounded-xl">
                <div className="text-[11px] text-rose-200 space-y-1 flex-1 min-w-0">
                  <div className="font-semibold">
                    Confirm permission to permanently erase all {trashedDocuments.length} jotting(s):
                  </div>
                  <div className="text-[10px] text-rose-300/90">
                    Type <span className="font-mono font-bold text-white">EMPTY TRASH</span> to confirm.
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <input
                    type="text"
                    value={confirmEmptyInput}
                    onChange={(e) => setConfirmEmptyInput(e.target.value)}
                    placeholder="EMPTY TRASH"
                    className="w-32 bg-black/70 border border-rose-800/70 rounded-lg px-2 py-1 text-[11px] font-mono text-white placeholder-neutral-500 focus:outline-none focus:border-rose-500"
                  />
                  <button
                    type="button"
                    disabled={isBusy || confirmEmptyInput.trim() !== 'EMPTY TRASH'}
                    onClick={async () => {
                      await onEmptyTrash();
                      setConfirmEmptyOpen(false);
                      setConfirmEmptyInput('');
                    }}
                    className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 disabled:opacity-40 disabled:cursor-not-allowed text-white text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                  >
                    Erase All
                  </button>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => {
                      setConfirmEmptyOpen(false);
                      setConfirmEmptyInput('');
                    }}
                    className="px-2 py-1 rounded-lg text-neutral-300 hover:text-white text-[11px] cursor-pointer whitespace-nowrap"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-2.5 custom-scrollbar min-h-[220px]">
          {trashedDocuments.length === 0 ? (
            <div className="h-full min-h-[220px] flex flex-col items-center justify-center text-center space-y-3 py-8">
              <div className="w-12 h-12 rounded-2xl bg-neutral-900 border border-neutral-800 flex items-center justify-center text-neutral-500">
                <Trash2 className="w-5 h-5" />
              </div>
              <div className="space-y-1 max-w-xs">
                <h3 className="text-sm font-semibold text-white">Trash is empty</h3>
                <p className="text-xs text-neutral-400 leading-relaxed">
                  Deleted notes are stored safely here before permanent removal. You can restore them to your workspace anytime.
                </p>
              </div>
            </div>
          ) : sortedTrashed.length === 0 ? (
            <div className="py-12 text-center text-xs text-neutral-500">
              No trashed jottings match &ldquo;{searchQuery}&rdquo;.
            </div>
          ) : (
            sortedTrashed.map((doc) => {
              const originWsId = doc.deletedFromWorkspaceId || doc.workspaceId;
              const originWsName = (originWsId && workspaceMap.get(originWsId)) || 'My Workspace';
              const isConfirmingPermanent = confirmPermanentId === doc.id;
              const expectedFileName = (doc.title || 'Untitled Jotting').trim();

              return (
                <div
                  key={doc.id}
                  className="flex flex-col gap-2.5 p-3.5 rounded-xl bg-neutral-900/60 border border-neutral-800 hover:border-neutral-700 transition-colors"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center gap-2 min-w-0">
                        <FileText className="w-3.5 h-3.5 text-neutral-400 shrink-0" />
                        <span className="text-sm font-semibold text-white truncate">
                          {expectedFileName}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-neutral-400 tabular-nums">
                        <span className="inline-flex items-center gap-1">
                          <Folder className="w-3 h-3 text-neutral-500" />
                          <span>{originWsName}</span>
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="inline-flex items-center gap-1">
                          <Clock className="w-3 h-3 text-neutral-500" />
                          <span>Deleted {formatDeletedTime(doc.deletedAt || doc.updatedAt)}</span>
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => onRestoreDocuments([doc.id])}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white hover:bg-neutral-200 text-neutral-950 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Restore</span>
                      </button>

                      {!isConfirmingPermanent && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => {
                            setConfirmPermanentId(doc.id);
                            setConfirmPermanentInput('');
                            setConfirmEmptyOpen(false);
                            setConfirmEmptyInput('');
                          }}
                          title="Delete permanently"
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-neutral-900 hover:bg-rose-950/60 border border-neutral-800 hover:border-rose-800/70 text-xs font-medium text-neutral-300 hover:text-rose-200 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Delete Forever</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {isConfirmingPermanent && (
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-rose-950/35 border border-rose-800/60 rounded-lg px-3 py-2">
                      <div className="text-[11px] text-rose-200 min-w-0">
                        Type <span className="font-mono font-bold text-white break-all">{expectedFileName}</span> to permanently delete:
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <input
                          type="text"
                          value={confirmPermanentInput}
                          onChange={(e) => setConfirmPermanentInput(e.target.value)}
                          placeholder={expectedFileName}
                          autoFocus
                          className="w-40 bg-black/70 border border-rose-800/70 rounded-lg px-2 py-1 text-[11px] text-white placeholder-neutral-500 focus:outline-none focus:border-rose-500"
                        />
                        <button
                          type="button"
                          disabled={isBusy || confirmPermanentInput.trim() !== expectedFileName}
                          onClick={async () => {
                            await onPermanentDeleteDocuments([doc.id]);
                            setConfirmPermanentId(null);
                            setConfirmPermanentInput('');
                          }}
                          className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 disabled:opacity-40 disabled:cursor-not-allowed text-[11px] font-semibold text-white cursor-pointer whitespace-nowrap"
                        >
                          Erase Forever
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => {
                            setConfirmPermanentId(null);
                            setConfirmPermanentInput('');
                          }}
                          className="text-[11px] text-neutral-400 hover:text-white cursor-pointer px-1.5 py-1"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Footer Note */}
        <div className="px-6 py-3 border-t border-neutral-800/80 bg-[#111218] flex items-center justify-between gap-3 text-[11px] text-neutral-400 shrink-0">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-3.5 h-3.5 text-neutral-500 shrink-0" />
            <span>Permanent deletion removes items permanently and cannot be undone.</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1 rounded-lg bg-neutral-900 hover:bg-neutral-800 border border-neutral-800 text-neutral-200 font-medium cursor-pointer whitespace-nowrap shrink-0"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
