import React, { useState } from 'react';
import { History, Clock, RotateCcw, PlusCircle, Check, ShieldCheck, FileText, ChevronRight, X, Trash2 } from 'lucide-react';
import { JotDocument, DocumentVersionSnapshot } from '../types';

interface VersionHistoryModalProps {
  isOpen: boolean;
  onClose: () => void;
  document: JotDocument | null;
  onRestoreSnapshot: (snapshot: DocumentVersionSnapshot) => void;
  onCreateSnapshot: (label?: string) => void;
  onDeleteSnapshot?: (snapshotId: string) => void;
}

export const VersionHistoryModal: React.FC<VersionHistoryModalProps> = ({
  isOpen,
  onClose,
  document,
  onRestoreSnapshot,
  onCreateSnapshot,
  onDeleteSnapshot,
}) => {
  const [selectedSnapshotId, setSelectedSnapshotId] = useState<string | null>(
    document?.versionHistory?.[0]?.id || null
  );
  const [newVersionLabel, setNewVersionLabel] = useState('');
  const [restoredToast, setRestoredToast] = useState(false);

  if (!isOpen || !document) return null;

  const history = document.versionHistory || [];
  const selectedSnapshot = history.find((v) => v.id === selectedSnapshotId) || history[0];

  const handleCreateNew = (e: React.FormEvent) => {
    e.preventDefault();
    onCreateSnapshot(newVersionLabel.trim() || undefined);
    setNewVersionLabel('');
  };

  const handleRestore = (snap: DocumentVersionSnapshot) => {
    onRestoreSnapshot(snap);
    setRestoredToast(true);
    setTimeout(() => setRestoredToast(false), 2500);
  };

  return (
    <div className="fixed inset-0 bg-black/80 backdrop-blur-md z-50 flex items-center justify-center p-4 animate-in fade-in duration-200">
      <div className="bg-[#121316] border border-neutral-800 rounded-3xl w-full max-w-4xl max-h-[85vh] flex flex-col shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-neutral-800 bg-neutral-900/50">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-indigo-950/80 border border-indigo-700/60 text-indigo-400 rounded-2xl">
              <History className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-white flex items-center gap-2">
                Document Version History
                <span className="text-xs font-mono font-normal bg-neutral-800 text-neutral-300 px-2 py-0.5 rounded-full border border-neutral-700">
                  {history.length} snapshots
                </span>
              </h2>
              <p className="text-xs text-neutral-400">
                Track changes, view time-machine snapshots, or restore previous versions of <span className="text-white font-medium">"{document.title}"</span>.
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 text-neutral-400 hover:text-white hover:bg-neutral-800 rounded-xl transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Restore Success Toast Notification */}
        {restoredToast && (
          <div className="bg-emerald-950 border-b border-emerald-800 text-emerald-200 px-6 py-2 text-xs flex items-center gap-2 font-medium animate-in slide-in-from-top duration-150">
            <Check className="w-4 h-4 text-emerald-400" />
            <span>Document successfully restored to selected version snapshot!</span>
          </div>
        )}

        {/* Body Content */}
        <div className="flex-1 flex overflow-hidden">
          {/* Left Panel: Snapshot Timeline List */}
          <div className="w-80 border-r border-neutral-800 bg-neutral-950/60 p-4 flex flex-col gap-4 overflow-y-auto custom-scrollbar">
            {/* Form to create manual snapshot */}
            <form onSubmit={handleCreateNew} className="space-y-2">
              <span className="text-[10px] uppercase font-bold text-neutral-500 tracking-wider">
                Create Manual Snapshot
              </span>
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={newVersionLabel}
                  onChange={(e) => setNewVersionLabel(e.target.value)}
                  placeholder="Snapshot label (e.g. Pre-Edit v1)..."
                  className="flex-1 bg-neutral-900 border border-neutral-800 rounded-xl px-3 py-1.5 text-xs text-white placeholder-neutral-500 focus:outline-none focus:border-indigo-500"
                />
                <button
                  type="submit"
                  className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-xs font-bold shrink-0 flex items-center gap-1 cursor-pointer transition-colors shadow-sm"
                >
                  <PlusCircle className="w-3.5 h-3.5" />
                  <span>Save</span>
                </button>
              </div>
            </form>

            <hr className="border-neutral-800" />

            <div className="space-y-1.5">
              <span className="text-[10px] uppercase font-bold text-neutral-500 tracking-wider block mb-1">
                Saved Snapshots ({history.length})
              </span>

              {history.length > 0 ? (
                history.map((snap, idx) => {
                  const isSelected = selectedSnapshot?.id === snap.id;
                  const formattedDate = new Date(snap.timestamp).toLocaleString('en-US', {
                    month: 'short',
                    day: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit',
                  });

                  return (
                    <div
                      key={snap.id}
                      onClick={() => setSelectedSnapshotId(snap.id)}
                      className={`p-3 rounded-2xl border transition-all cursor-pointer flex flex-col gap-1.5 group ${
                        isSelected
                          ? 'bg-indigo-950/60 border-indigo-500/80 text-white shadow-md'
                          : 'bg-neutral-900/50 border-neutral-800/80 hover:bg-neutral-800 hover:border-neutral-700 text-neutral-300'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold truncate flex items-center gap-1.5">
                          <Clock className={`w-3.5 h-3.5 shrink-0 ${isSelected ? 'text-indigo-400' : 'text-neutral-400'}`} />
                          {snap.label || (idx === 0 ? 'Current Live Version' : `Snapshot #${history.length - idx}`)}
                        </span>
                        {idx === 0 && (
                          <span className="text-[9px] bg-emerald-950 text-emerald-300 px-1.5 py-0.2 rounded border border-emerald-800/60 font-mono">
                            LIVE
                          </span>
                        )}
                      </div>

                      <div className="flex items-center justify-between text-[10px] text-neutral-400 font-mono">
                        <span>{formattedDate}</span>
                        <span>{snap.blocksCount} blocks</span>
                      </div>

                      {onDeleteSnapshot && idx !== 0 && (
                        <div className="flex justify-end opacity-0 group-hover:opacity-100 transition-opacity pt-1">
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              onDeleteSnapshot(snap.id);
                            }}
                            className="text-neutral-500 hover:text-rose-400 text-[10px] flex items-center gap-1"
                          >
                            <Trash2 className="w-3 h-3" />
                            <span>Delete</span>
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })
              ) : (
                <div className="p-4 text-center text-xs text-neutral-500 italic bg-neutral-900/30 rounded-2xl border border-neutral-800/50">
                  No previous snapshots saved yet. Auto-snapshots are generated as you edit.
                </div>
              )}
            </div>
          </div>

          {/* Right Panel: Snapshot Detail & Content Preview */}
          <div className="flex-1 p-6 flex flex-col gap-4 overflow-y-auto custom-scrollbar bg-neutral-900/20">
            {selectedSnapshot ? (
              <>
                <div className="flex items-center justify-between bg-neutral-900/80 border border-neutral-800 rounded-2xl p-4">
                  <div>
                    <h3 className="font-bold text-white text-base flex items-center gap-2">
                      {selectedSnapshot.label || 'Version Snapshot'}
                      <span className="text-xs text-neutral-400 font-normal">
                        ({selectedSnapshot.blocksCount} blocks)
                      </span>
                    </h3>
                    <p className="text-xs text-neutral-400 mt-0.5 flex items-center gap-2 font-mono">
                      <span>Saved {new Date(selectedSnapshot.timestamp).toLocaleString()}</span>
                      <span>•</span>
                      <span>Author: {selectedSnapshot.author || document.author}</span>
                    </p>
                  </div>

                  <button
                    onClick={() => handleRestore(selectedSnapshot)}
                    className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl font-bold text-xs flex items-center gap-2 cursor-pointer transition-colors shadow-lg shadow-indigo-900/40"
                  >
                    <RotateCcw className="w-4 h-4" />
                    <span>Restore This Version</span>
                  </button>
                </div>

                {/* Blocks Preview List */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between text-xs font-semibold text-neutral-400 uppercase tracking-wider">
                    <span>Snapshot Preview Content</span>
                    <span className="font-mono text-[10px]">{selectedSnapshot.blocks.length} Content Blocks</span>
                  </div>

                  <div className="space-y-2.5 bg-black/40 border border-neutral-800/80 rounded-2xl p-4 min-h-[300px] max-h-[420px] overflow-y-auto custom-scrollbar">
                    {selectedSnapshot.blocks.map((block, i) => (
                      <div
                        key={block.id || i}
                        className="p-3 rounded-xl bg-neutral-900/60 border border-neutral-800 text-xs text-neutral-200 font-sans space-y-1"
                      >
                        <div className="flex items-center justify-between text-[10px] text-neutral-500 font-mono">
                          <span className="uppercase text-indigo-400 font-bold">#{i + 1} {block.type}</span>
                          {block.language && <span>Lang: {block.language}</span>}
                        </div>
                        <p className="font-mono text-neutral-300 line-clamp-3 whitespace-pre-wrap">
                          {block.content || <span className="italic text-neutral-600">(empty content)</span>}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              </>
            ) : (
              <div className="flex-1 flex flex-col items-center justify-center text-center p-8 text-neutral-500 space-y-2">
                <ShieldCheck className="w-10 h-10 text-neutral-600" />
                <p className="text-sm font-semibold text-neutral-400">Select a version snapshot to preview</p>
                <p className="text-xs max-w-sm">You can restore any previous version without losing your current live work.</p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
