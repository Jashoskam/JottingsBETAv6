import React, { useEffect, useState } from 'react';
import { AlertTriangle, ArrowRightLeft, Trash2, X } from 'lucide-react';
import type { Workspace } from '../types';

export type WorkspaceDocumentDisposition = 'trash' | 'reassign' | 'permanent';

export interface DeleteWorkspaceModalProps {
  workspace: Workspace | null;
  documentCount: number;
  otherWorkspaces: Workspace[];
  onClose: () => void;
  onConfirmDelete: (params: {
    workspaceId: string;
    disposition: WorkspaceDocumentDisposition;
    targetWorkspaceId?: string;
  }) => void | Promise<void>;
}

export const DeleteWorkspaceModal: React.FC<DeleteWorkspaceModalProps> = ({
  workspace,
  documentCount,
  otherWorkspaces,
  onClose,
  onConfirmDelete,
}) => {
  const [disposition, setDisposition] = useState<WorkspaceDocumentDisposition>('trash');
  const [targetWorkspaceId, setTargetWorkspaceId] = useState<string>('');
  const [confirmName, setConfirmName] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  useEffect(() => {
    if (!workspace) return;
    setDisposition('trash');
    setTargetWorkspaceId(otherWorkspaces[0]?.id || '');
    setConfirmName('');
    setIsSubmitting(false);
  }, [workspace?.id]);

  useEffect(() => {
    if (!workspace) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSubmitting) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [workspace, isSubmitting, onClose]);

  if (!workspace) return null;

  const hasDocs = documentCount > 0;
  const requiresTypedConfirmation = hasDocs && disposition === 'permanent';
  const nameMatches =
    confirmName.trim().toLowerCase() === workspace.name.trim().toLowerCase();
  const canSubmit =
    !isSubmitting &&
    (!requiresTypedConfirmation || nameMatches) &&
    (disposition !== 'reassign' || Boolean(targetWorkspaceId));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;
    setIsSubmitting(true);
    try {
      await onConfirmDelete({
        workspaceId: workspace.id,
        disposition: hasDocs ? disposition : 'trash',
        targetWorkspaceId: disposition === 'reassign' ? targetWorkspaceId : undefined,
      });
      onClose();
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[180] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={() => {
        if (!isSubmitting) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="delete-workspace-title"
        className="w-full max-w-lg rounded-2xl bg-[#0D1017] border border-white/12 shadow-[0_24px_64px_rgba(0,0,0,0.85)] overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 border-b border-white/10 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-rose-500/15 border border-rose-500/30 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-4 h-4 text-rose-400" />
            </div>
            <div className="min-w-0">
              <h2
                id="delete-workspace-title"
                className="text-base font-semibold text-white tracking-tight truncate"
              >
                Delete Workspace
              </h2>
              <p className="text-xs text-slate-400 font-mono tabular-nums truncate">
                {workspace.name} · {documentCount} document{documentCount === 1 ? '' : 's'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            aria-label="Close delete workspace dialog"
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          {hasDocs ? (
            <div className="space-y-3">
              <p className="text-sm text-slate-300 leading-relaxed">
                Choose what should happen to the{' '}
                <span className="font-mono tabular-nums font-semibold text-white">
                  {documentCount}
                </span>{' '}
                document{documentCount === 1 ? '' : 's'} inside{' '}
                <span className="font-semibold text-white">{workspace.name}</span>:
              </p>

              <div className="space-y-2.5">
                <label
                  className={`flex items-start gap-3 p-3.5 rounded-xl border transition-colors cursor-pointer ${
                    disposition === 'trash'
                      ? 'bg-sky-500/10 border-sky-400/45'
                      : 'bg-[#080A0F] border-white/10 hover:border-white/20'
                  }`}
                >
                  <input
                    type="radio"
                    name="ws-disposition"
                    value="trash"
                    checked={disposition === 'trash'}
                    onChange={() => setDisposition('trash')}
                    className="mt-1 accent-sky-400"
                  />
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-white">
                      Move documents to Trash Bin
                    </div>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Safest option. Documents remain recoverable from the Trash Bin and can be restored anytime.
                    </p>
                  </div>
                </label>

                <label
                  className={`flex items-start gap-3 p-3.5 rounded-xl border transition-colors ${
                    otherWorkspaces.length === 0
                      ? 'opacity-50 cursor-not-allowed bg-[#080A0F] border-white/10'
                      : disposition === 'reassign'
                      ? 'bg-sky-500/10 border-sky-400/45 cursor-pointer'
                      : 'bg-[#080A0F] border-white/10 hover:border-white/20 cursor-pointer'
                  }`}
                >
                  <input
                    type="radio"
                    name="ws-disposition"
                    value="reassign"
                    disabled={otherWorkspaces.length === 0}
                    checked={disposition === 'reassign'}
                    onChange={() => setDisposition('reassign')}
                    className="mt-1 accent-sky-400"
                  />
                  <div className="min-w-0 flex-1 space-y-2">
                    <div>
                      <div className="text-sm font-medium text-white flex items-center gap-1.5">
                        <ArrowRightLeft className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                        <span>Reassign documents to another workspace</span>
                      </div>
                      <p className="text-xs text-slate-400 mt-0.5">
                        Keep every document active by transferring them into an existing workspace.
                      </p>
                    </div>
                    {disposition === 'reassign' && otherWorkspaces.length > 0 && (
                      <select
                        value={targetWorkspaceId}
                        onChange={(e) => setTargetWorkspaceId(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg bg-black border border-white/15 text-xs text-white focus:outline-none focus:border-sky-400"
                      >
                        {otherWorkspaces.map((ws) => (
                          <option key={ws.id} value={ws.id}>
                            {ws.name}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                </label>

                <label
                  className={`flex items-start gap-3 p-3.5 rounded-xl border transition-colors cursor-pointer ${
                    disposition === 'permanent'
                      ? 'bg-rose-500/10 border-rose-500/45'
                      : 'bg-[#080A0F] border-white/10 hover:border-white/20'
                  }`}
                >
                  <input
                    type="radio"
                    name="ws-disposition"
                    value="permanent"
                    checked={disposition === 'permanent'}
                    onChange={() => setDisposition('permanent')}
                    className="mt-1 accent-rose-500"
                  />
                  <div className="min-w-0 flex-1 space-y-2">
                    <div>
                      <div className="text-sm font-medium text-rose-300">
                        Permanently delete documents with workspace
                      </div>
                      <p className="text-xs text-slate-400 mt-0.5">
                        Irreversibly removes all {documentCount} document{documentCount === 1 ? '' : 's'} from local storage and cloud sync.
                      </p>
                    </div>
                    {requiresTypedConfirmation && (
                      <div className="pt-1 space-y-1.5">
                        <div className="text-[11px] text-slate-300">
                          Type <span className="font-mono text-white font-semibold">{workspace.name}</span> to confirm permanent deletion:
                        </div>
                        <input
                          type="text"
                          value={confirmName}
                          onChange={(e) => setConfirmName(e.target.value)}
                          placeholder={workspace.name}
                          autoFocus
                          className="w-full px-3 py-2 rounded-lg bg-black border border-rose-500/40 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-rose-400"
                        />
                      </div>
                    )}
                  </div>
                </label>
              </div>
            </div>
          ) : (
            <p className="text-sm text-slate-300 leading-relaxed">
              This workspace has no active documents. Deleting{' '}
              <span className="font-semibold text-white">{workspace.name}</span> will remove its folder and local session layout immediately.
            </p>
          )}

          <div className="pt-2 border-t border-white/10 flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="px-4 py-2 rounded-lg bg-[#141720] hover:bg-white/10 border border-white/10 text-xs font-medium text-slate-200 transition-colors cursor-pointer whitespace-nowrap"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!canSubmit}
              className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 disabled:bg-rose-950/60 disabled:text-rose-300/40 text-white text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer disabled:cursor-not-allowed whitespace-nowrap"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>
                {isSubmitting
                  ? 'Deleting...'
                  : requiresTypedConfirmation
                  ? 'Delete Workspace & Documents'
                  : 'Delete Workspace'}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
