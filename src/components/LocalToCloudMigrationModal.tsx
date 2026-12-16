import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  Check,
  CheckCircle2,
  CloudUpload,
  FolderOpen,
  Loader2,
  X,
} from 'lucide-react';
import type { JotDocument, Workspace } from '../types';
import { saveUserNotebooksBatch, saveUserWorkspacesBatch } from '../lib/supabase';
import { exportVaultAsMarkdownZip } from '../utils/localFolderVault';

interface LocalToCloudMigrationModalProps {
  isOpen: boolean;
  onClose: () => void;
  userId: string;
  workspaces: Workspace[];
  documents: JotDocument[];
  localFolderName?: string | null;
  onMigrationComplete: (migratedCount: number) => void;
}

export const LocalToCloudMigrationModal: React.FC<LocalToCloudMigrationModalProps> = ({
  isOpen,
  onClose,
  userId,
  workspaces,
  documents,
  localFolderName,
  onMigrationComplete,
}) => {
  const activeDocs = useMemo(() => documents.filter((d) => !d.isDeleted), [documents]);
  const [selectedWorkspaceIds, setSelectedWorkspaceIds] = useState<Set<string>>(
    () => new Set(workspaces.map((w) => w.id))
  );
  const [status, setStatus] = useState<'review' | 'migrating' | 'done' | 'error'>('review');
  const [progressCount, setProgressCount] = useState(0);
  const [totalToMigrate, setTotalToMigrate] = useState(0);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [backupDone, setBackupDone] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setSelectedWorkspaceIds(new Set(workspaces.map((w) => w.id)));
      setStatus('review');
      setProgressCount(0);
      setErrorText(null);
      setBackupDone(false);
    }
  }, [isOpen, workspaces]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && status !== 'migrating') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose, status]);

  if (!isOpen) return null;

  const selectedWorkspaces = workspaces.filter((w) => selectedWorkspaceIds.has(w.id));
  const selectedDocs = activeDocs.filter(
    (d) => !d.workspaceId || selectedWorkspaceIds.has(d.workspaceId)
  );
  const estimatedBytes = new Blob([JSON.stringify(selectedDocs)]).size;
  const formattedSize =
    estimatedBytes > 1024 * 1024
      ? `${(estimatedBytes / (1024 * 1024)).toFixed(2)} MB`
      : `${Math.max(1, Math.round(estimatedBytes / 1024))} KB`;

  const toggleWorkspace = (wsId: string) => {
    setSelectedWorkspaceIds((prev) => {
      const next = new Set(prev);
      if (next.has(wsId)) next.delete(wsId);
      else next.add(wsId);
      return next;
    });
  };

  const handleDownloadBackup = async () => {
    await exportVaultAsMarkdownZip(
      selectedWorkspaces,
      selectedDocs,
      localFolderName || 'JottingLabs-PreCloud-Backup'
    );
    setBackupDone(true);
  };

  const handleStartMigration = async () => {
    if (selectedDocs.length === 0 && selectedWorkspaces.length === 0) return;
    setStatus('migrating');
    setErrorText(null);
    setTotalToMigrate(selectedDocs.length);
    setProgressCount(0);

    try {
      // 1. Upsert workspaces cleanly into Supabase
      if (selectedWorkspaces.length > 0) {
        await saveUserWorkspacesBatch(userId, selectedWorkspaces);
      }

      // 2. Chunked document upserts (5 notes per batch) for deterministic progress & safe payload sizes
      const CHUNK_SIZE = 5;
      let uploaded = 0;
      for (let i = 0; i < selectedDocs.length; i += CHUNK_SIZE) {
        const chunk = selectedDocs.slice(i, i + CHUNK_SIZE);
        const savedIds = await saveUserNotebooksBatch(userId, chunk);
        uploaded += savedIds.length || chunk.length;
        setProgressCount(Math.min(selectedDocs.length, uploaded));
      }

      setStatus('done');
      onMigrationComplete(selectedDocs.length);
    } catch (err: any) {
      setErrorText(err?.message || 'Could not complete Supabase upload. Your local files remain untouched.');
      setStatus('error');
    }
  };

  const progressPercent =
    totalToMigrate > 0 ? Math.min(100, Math.round((progressCount / totalToMigrate) * 100)) : 100;

  return (
    <div
      className="fixed inset-0 z-[135] flex items-center justify-center bg-black/85 backdrop-blur-md p-4"
      onClick={() => {
        if (status !== 'migrating') onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label="Migrate Local Vault to Supabase Cloud"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl rounded-2xl border border-white/[0.12] bg-[#080C15] text-slate-100 shadow-2xl overflow-hidden"
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-white/[0.08] flex items-center justify-between gap-4">
          <div className="min-w-0">
            <h2 className="text-base sm:text-lg font-semibold text-white tracking-tight">
              Migrate Local Vault to Supabase Cloud
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              One-click upload of your local workspaces and notes into your Pro Cloud database
            </p>
          </div>
          {status !== 'migrating' && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close migration modal"
              className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-white/[0.08] transition-colors cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <div className="p-6 space-y-5 max-h-[75vh] overflow-y-auto">
          {status === 'review' && (
            <>
              {/* Summary Strip */}
              <div className="rounded-xl border border-white/[0.1] bg-[#0D121E] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-xs text-slate-300">
                  <FolderOpen className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>Source: {localFolderName || 'Local Desktop Vault'}</span>
                </div>
                <div className="font-mono text-xs text-sky-300 tabular-nums">
                  {selectedWorkspaces.length} workspaces · {selectedDocs.length} notes · {formattedSize}
                </div>
              </div>

              {/* Workspace Selection List */}
              <div className="space-y-2">
                <div className="text-xs font-medium text-slate-300">Select workspaces to migrate</div>
                <div className="rounded-xl border border-white/[0.08] divide-y divide-white/[0.06] bg-[#060911] max-h-52 overflow-y-auto">
                  {workspaces.map((ws) => {
                    const checked = selectedWorkspaceIds.has(ws.id);
                    const wsDocCount = activeDocs.filter((d) => d.workspaceId === ws.id).length;
                    return (
                      <label
                        key={ws.id}
                        className="flex items-center justify-between gap-3 px-4 py-2.5 hover:bg-white/[0.03] cursor-pointer"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleWorkspace(ws.id)}
                            className="rounded border-slate-600 bg-slate-900 text-sky-400 focus:ring-sky-400"
                          />
                          <span className="text-xs sm:text-sm text-white truncate">{ws.name}</span>
                        </div>
                        <span className="text-xs font-mono text-slate-400 tabular-nums shrink-0">
                          {wsDocCount} {wsDocCount === 1 ? 'note' : 'notes'}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>

              {/* Safety ZIP Backup Offer */}
              <div className="rounded-xl border border-white/[0.08] bg-[#0B0F1A] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                <div className="text-xs text-slate-300">
                  Your local folder stays intact. Want an extra offline ZIP copy first?
                </div>
                <button
                  type="button"
                  onClick={handleDownloadBackup}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/15 hover:bg-white/[0.06] text-xs font-medium text-sky-200 transition-colors whitespace-nowrap cursor-pointer"
                >
                  {backupDone ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                      <span>ZIP Saved</span>
                    </>
                  ) : (
                    <>
                      <Archive className="w-3.5 h-3.5" />
                      <span>Download ZIP Backup</span>
                    </>
                  )}
                </button>
              </div>
            </>
          )}

          {status === 'migrating' && (
            <div className="py-8 space-y-4 text-center">
              <Loader2 className="w-8 h-8 text-sky-400 animate-spin mx-auto" />
              <div className="space-y-1">
                <div className="text-sm font-semibold text-white">
                  Uploading your local vault to Supabase Cloud...
                </div>
                <div className="text-xs font-mono text-slate-400 tabular-nums">
                  {progressCount} of {totalToMigrate} notes migrated ({progressPercent}%)
                </div>
              </div>
              <div className="w-full max-w-md mx-auto h-2 rounded-full bg-white/[0.08] overflow-hidden">
                <div
                  className="h-full bg-sky-400 transition-all duration-300"
                  style={{ width: `${progressPercent}%` }}
                />
              </div>
            </div>
          )}

          {status === 'done' && (
            <div className="py-6 space-y-3 text-center">
              <CheckCircle2 className="w-9 h-9 text-emerald-400 mx-auto" />
              <h3 className="text-base font-semibold text-white">
                Local Vault Migrated to Supabase Cloud
              </h3>
              <p className="text-xs sm:text-sm text-slate-300 max-w-md mx-auto leading-relaxed">
                Migrated <span className="font-mono text-white">{selectedDocs.length}</span> notes across{' '}
                <span className="font-mono text-white">{selectedWorkspaces.length}</span> workspaces. Cloud sync is now active across all your devices.
              </p>
            </div>
          )}

          {status === 'error' && (
            <div className="py-5 space-y-3">
              <div className="rounded-xl border border-rose-500/35 bg-rose-500/10 p-4 flex items-start gap-3">
                <AlertTriangle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <div className="text-sm font-semibold text-white">Migration paused</div>
                  <p className="text-xs text-rose-200/90 leading-relaxed">{errorText}</p>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 border-t border-white/[0.08] bg-[#060911] flex items-center justify-end gap-2.5">
          {status === 'review' && (
            <>
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-lg border border-white/10 hover:bg-white/[0.06] text-slate-300 text-xs font-medium cursor-pointer"
              >
                Later
              </button>
              <button
                type="button"
                onClick={handleStartMigration}
                disabled={selectedDocs.length === 0 && selectedWorkspaces.length === 0}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-white hover:bg-sky-50 text-slate-950 text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50"
              >
                <CloudUpload className="w-4 h-4" />
                <span>Migrate {selectedDocs.length} Notes to Cloud</span>
              </button>
            </>
          )}
          {status === 'error' && (
            <>
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-lg border border-white/10 text-slate-300 text-xs font-medium cursor-pointer"
              >
                Close
              </button>
              <button
                type="button"
                onClick={handleStartMigration}
                className="px-4 py-2 rounded-lg bg-white text-slate-950 text-xs font-semibold cursor-pointer"
              >
                Retry Upload
              </button>
            </>
          )}
          {status === 'done' && (
            <button
              type="button"
              onClick={onClose}
              className="px-5 py-2 rounded-lg bg-white hover:bg-sky-50 text-slate-950 text-xs sm:text-sm font-semibold cursor-pointer"
            >
              Continue in Cloud Mode
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
