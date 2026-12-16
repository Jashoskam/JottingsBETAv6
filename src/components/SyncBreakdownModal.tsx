import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence, MotionConfig } from 'motion/react';
import {
  Cloud,
  CloudOff,
  FolderOpen,
  HardDrive,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  X,
  Clock,
  ArrowRight,
  Sparkles,
  ExternalLink,
} from 'lucide-react';
import {
  isCrossOriginSubframe,
  LocalVaultBindingRecord,
  LocalVaultActivityPhase,
} from '../utils/localFolderVault';

interface SyncBreakdownModalProps {
  isOpen: boolean;
  onClose: () => void;
  isProCloudMode: boolean;
  isOffline: boolean;
  userEmail?: string | null;
  syncStatus: 'saving' | 'saved' | 'idle' | 'offline' | 'error';
  syncErrorDetail?: string | null;
  localVaultBinding: LocalVaultBindingRecord;
  localVaultActivity: {
    phase: LocalVaultActivityPhase;
    detail: string;
    updatedAt?: string;
  };
  localVaultError?: string | null;
  localVaultLastSyncedAt: string | null;
  lastCloudSyncedAt: string | null;
  localFolderNeedsReconnect?: boolean;
  pendingOfflineQueueCount: number;
  pendingDirtyDocsCount: number;
  documentsCount: number;
  onSyncLocalNow?: () => Promise<void> | void;
  onReconnectLocalFolder?: () => Promise<void> | void;
  onSyncCloudNow?: () => Promise<void> | void;
  onOpenLocalVaultSettings?: () => void;
  onOpenPlanModal?: () => void;
  onPromptSignIn?: () => void;
}

function formatExactTimestamp(iso?: string | null): string {
  if (!iso) return 'Not synced yet';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return 'Not synced yet';
  return dt.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    second: '2-digit',
  });
}

function formatRelativeAge(iso?: string | null, nowMs = Date.now()): string {
  if (!iso) return 'Never';
  const ms = new Date(iso).getTime();
  if (Number.isNaN(ms)) return 'Never';
  const diffSec = Math.max(0, Math.round((nowMs - ms) / 1000));
  if (diffSec < 8) return 'Just now';
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.floor(diffHr / 24);
  return `${diffDays}d ago`;
}

export const SyncBreakdownModal: React.FC<SyncBreakdownModalProps> = ({
  isOpen,
  onClose,
  isProCloudMode,
  isOffline,
  userEmail,
  syncStatus,
  syncErrorDetail,
  localVaultBinding,
  localVaultActivity,
  localVaultError = null,
  localVaultLastSyncedAt,
  lastCloudSyncedAt,
  localFolderNeedsReconnect = false,
  pendingOfflineQueueCount,
  pendingDirtyDocsCount,
  documentsCount,
  onSyncLocalNow,
  onReconnectLocalFolder,
  onSyncCloudNow,
  onOpenLocalVaultSettings,
  onOpenPlanModal,
  onPromptSignIn,
}) => {
  const [nowTick, setNowTick] = useState(() => Date.now());
  const [localBusy, setLocalBusy] = useState(false);
  const [cloudBusy, setCloudBusy] = useState(false);

  const isEmbeddedIframe = isCrossOriginSubframe();
  const rawLocalError =
    localVaultError ||
    (localVaultActivity.phase === 'error'
      ? localVaultActivity.detail || 'Could not read or write files in your connected local folder.'
      : null);
  const localErrorMessage =
    rawLocalError && /Browser folder API unavailable|showDirectoryPicker|cross origin sub frames/i.test(rawLocalError)
      ? null
      : rawLocalError;
  const cloudErrorMessage =
    isProCloudMode && syncStatus === 'error'
      ? syncErrorDetail ||
        'Cloud sync could not complete with Supabase. Your notes are safely saved locally—click "Sync Cloud Now" to retry or check your sign-in session.'
      : syncErrorDetail || null;
  const hasAnyIssue = Boolean(localErrorMessage || cloudErrorMessage || localFolderNeedsReconnect);

  useEffect(() => {
    if (!isOpen) return;
    setNowTick(Date.now());
    const id = window.setInterval(() => setNowTick(Date.now()), 10000);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.clearInterval(id);
      window.removeEventListener('keydown', onKey);
    };
  }, [isOpen, onClose]);

  const localEffectiveTs =
    localVaultLastSyncedAt ||
    localVaultBinding.lastSyncedAt ||
    localVaultBinding.boundAt ||
    localVaultActivity.updatedAt ||
    null;
  const localModeName =
    localVaultBinding.mode === 'electron-folder'
      ? 'Desktop Folder Vault'
      : localVaultBinding.mode === 'fsa-folder'
      ? 'Browser Disk Folder (FSA)'
      : localVaultBinding.mode === 'imported-folder'
      ? 'Imported Folder · Browser Vault'
      : 'Browser Local Storage + IndexedDB';

  const handleTriggerLocal = async () => {
    if (!onSyncLocalNow || localBusy) return;
    setLocalBusy(true);
    try {
      await onSyncLocalNow();
    } finally {
      setLocalBusy(false);
    }
  };

  const handleTriggerCloud = async () => {
    if (!onSyncCloudNow || cloudBusy) return;
    setCloudBusy(true);
    try {
      await onSyncCloudNow();
    } finally {
      setCloudBusy(false);
    }
  };

  const modal = (
    <MotionConfig reducedMotion="user">
      <AnimatePresence>
        {isOpen && (
          <motion.div
            key="sync-breakdown-overlay"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={onClose}
            className="fixed inset-0 z-[9990] bg-slate-950/65 dark:bg-black/75 backdrop-blur-md flex items-center justify-center p-4"
          >
            <motion.div
              key="sync-breakdown-dialog"
              initial={{ opacity: 0, scale: 0.96, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 8 }}
              transition={{ type: 'spring', damping: 26, stiffness: 320 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-2xl rounded-2xl border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#0d0f16] text-slate-900 dark:text-white shadow-2xl overflow-hidden"
            >
              {/* Modal Header */}
              <div className="px-5 py-4 border-b border-slate-200 dark:border-white/[0.08] flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-indigo-50 dark:bg-indigo-500/15 border border-indigo-200 dark:border-indigo-500/35 flex items-center justify-center text-indigo-600 dark:text-indigo-300 shrink-0">
                    <RefreshCw className={`w-4.5 h-4.5 ${syncStatus === 'saving' ? 'animate-spin' : ''}`} />
                  </div>
                  <div className="min-w-0">
                    <h2 className="text-sm sm:text-base font-bold tracking-tight truncate">
                      Storage &amp; Sync Breakdown
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-neutral-400 truncate">
                      {documentsCount} note{documentsCount === 1 ? '' : 's'} tracked across local persistence and cloud sync
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close sync breakdown modal"
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-900 dark:text-neutral-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/[0.06] transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Prominent Issue Diagnostic Banner (Never Truncated) */}
              {hasAnyIssue && (
                <div className="mx-5 mt-4 rounded-xl border border-rose-300 dark:border-rose-500/40 bg-rose-50 dark:bg-rose-950/50 p-3.5 space-y-2.5 text-xs text-rose-900 dark:text-rose-100">
                  <div className="flex items-start gap-2.5">
                    <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                    <div className="flex-1 min-w-0 space-y-1.5">
                      <div className="font-bold text-rose-950 dark:text-rose-100">
                        Active Sync Issue Detected
                      </div>
                      {localFolderNeedsReconnect && (
                        <p className="text-[11px] leading-relaxed whitespace-pre-wrap break-words">
                          <strong className="font-semibold">Local Folder Permission Needed:</strong>{' '}
                          Browser folder access to &ldquo;{localVaultBinding.targetLabel || 'your folder'}&rdquo; expired after reload. Click Reconnect Folder to resume automatic disk writes.
                        </p>
                      )}
                      {localErrorMessage && (
                        <p className="text-[11px] leading-relaxed whitespace-pre-wrap break-words">
                          <strong className="font-semibold">Local Storage ({localVaultBinding.targetLabel || 'Vault'}):</strong>{' '}
                          {localErrorMessage}
                        </p>
                      )}
                      {cloudErrorMessage && (
                        <p className="text-[11px] leading-relaxed whitespace-pre-wrap break-words">
                          <strong className="font-semibold">Supabase Cloud:</strong>{' '}
                          {cloudErrorMessage}
                        </p>
                      )}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 pl-6">
                    {localFolderNeedsReconnect && onReconnectLocalFolder && (
                      <button
                        type="button"
                        onClick={() => onReconnectLocalFolder()}
                        className="px-2.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-[11px] font-semibold cursor-pointer"
                      >
                        Reconnect Folder
                      </button>
                    )}
                    {localErrorMessage && onSyncLocalNow && (
                      <button
                        type="button"
                        onClick={handleTriggerLocal}
                        disabled={localBusy}
                        className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-semibold cursor-pointer disabled:opacity-50"
                      >
                        {localBusy ? 'Retrying Local...' : 'Retry Local Sync'}
                      </button>
                    )}
                    {cloudErrorMessage && isProCloudMode && onSyncCloudNow && (
                      <button
                        type="button"
                        onClick={handleTriggerCloud}
                        disabled={cloudBusy || isOffline}
                        className="px-2.5 py-1 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-[11px] font-semibold cursor-pointer disabled:opacity-50"
                      >
                        {cloudBusy ? 'Retrying Cloud...' : 'Retry Cloud Sync'}
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* Side-by-Side Comparison: Local Storage vs Supabase Cloud */}
              <div className="p-5 grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* LOCAL STORAGE CARD */}
                <div
                  className={`rounded-xl border p-4 flex flex-col justify-between space-y-4 ${
                    localErrorMessage
                      ? 'border-rose-300 dark:border-rose-500/40 bg-rose-50/40 dark:bg-rose-950/20'
                      : 'border-slate-200 dark:border-white/[0.09] bg-slate-50/70 dark:bg-white/[0.02]'
                  }`}
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <HardDrive
                          className={`w-4 h-4 shrink-0 ${
                            localErrorMessage
                              ? 'text-rose-600 dark:text-rose-400'
                              : 'text-emerald-600 dark:text-emerald-400'
                          }`}
                        />
                        <span className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-neutral-200">
                          Local Storage
                        </span>
                      </div>
                      <span
                        className={`font-mono text-[11px] font-semibold tabular-nums ${
                          localErrorMessage
                            ? 'text-rose-600 dark:text-rose-300'
                            : localFolderNeedsReconnect
                            ? 'text-amber-600 dark:text-amber-300'
                            : 'text-emerald-700 dark:text-emerald-400'
                        }`}
                      >
                        {localErrorMessage
                          ? 'Issue'
                          : localFolderNeedsReconnect
                          ? 'Needs Reconnect'
                          : 'Active'}
                      </span>
                    </div>

                    <div className="space-y-1">
                      <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                        {localVaultBinding.targetLabel || 'Browser Vault'}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-neutral-400 truncate">
                        {localModeName}
                      </div>
                      {localVaultBinding.directoryPath && (
                        <div className="font-mono text-[10px] text-slate-500 dark:text-neutral-500 truncate">
                          {localVaultBinding.directoryPath}
                        </div>
                      )}
                    </div>

                    <div className="rounded-lg border border-slate-200/80 dark:border-white/[0.07] bg-white dark:bg-black/35 p-3 space-y-1.5">
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="text-slate-500 dark:text-neutral-400 flex items-center gap-1">
                          <Clock className="w-3 h-3" /> Last Local Sync
                        </span>
                        <span className="font-mono font-semibold text-emerald-700 dark:text-emerald-300 tabular-nums">
                          {formatRelativeAge(localEffectiveTs, nowTick)}
                        </span>
                      </div>
                      <div className="font-mono text-xs text-slate-900 dark:text-neutral-100 tabular-nums">
                        {formatExactTimestamp(localEffectiveTs)}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-neutral-400 break-words pt-0.5">
                        {localVaultActivity.detail || localVaultBinding.lastActivity || 'Autosaved in browser vault'}
                      </div>
                    </div>

                    {localErrorMessage && (
                      <div className="rounded-lg border border-rose-200 dark:border-rose-500/35 bg-rose-50 dark:bg-rose-950/45 p-2.5 flex items-start gap-2 text-[11px] text-rose-700 dark:text-rose-200">
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-rose-600 dark:text-rose-400" />
                        <span className="leading-relaxed break-words">{localErrorMessage}</span>
                      </div>
                    )}
                    {isEmbeddedIframe &&
                      localVaultBinding.mode !== 'fsa-folder' &&
                      localVaultBinding.mode !== 'electron-folder' &&
                      typeof window !== 'undefined' && (
                        <div className="rounded-lg border border-sky-200 dark:border-sky-500/30 bg-sky-50/80 dark:bg-sky-950/30 p-2.5 text-[11px] text-sky-900 dark:text-sky-200 space-y-1.5">
                          <div className="leading-relaxed">
                            Browser Vault is active. For live two-way disk folder sync (load existing files + auto-dump new notes), open JottingLabs in a standalone tab.
                          </div>
                          <a
                            href={window.location.href}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 font-semibold text-sky-700 dark:text-sky-300 hover:underline"
                          >
                            <ExternalLink className="w-3 h-3" />
                            <span>Open in New Tab</span>
                          </a>
                        </div>
                      )}
                  </div>

                  <div className="flex items-center gap-2 pt-1">
                    {onSyncLocalNow && (
                      <button
                        type="button"
                        onClick={handleTriggerLocal}
                        disabled={localBusy}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${localBusy ? 'animate-spin' : ''}`} />
                        <span>{localBusy ? 'Syncing...' : 'Sync Local Now'}</span>
                      </button>
                    )}

                    {onOpenLocalVaultSettings && (
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onOpenLocalVaultSettings();
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-white/[0.04] hover:bg-slate-100 dark:hover:bg-white/[0.08] text-xs font-medium text-slate-700 dark:text-neutral-200 transition-colors cursor-pointer whitespace-nowrap"
                      >
                        <FolderOpen className="w-3.5 h-3.5" />
                        <span>{isProCloudMode ? 'Connect Folder' : 'Connect Folder'}</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* SUPABASE CLOUD CARD */}
                <div className="rounded-xl border border-slate-200 dark:border-white/[0.09] bg-slate-50/70 dark:bg-white/[0.02] p-4 flex flex-col justify-between space-y-4">
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        {isOffline || !isProCloudMode ? (
                          <CloudOff className="w-4 h-4 text-sky-500 dark:text-sky-400 shrink-0" />
                        ) : (
                          <Cloud className="w-4 h-4 text-sky-500 dark:text-sky-400 shrink-0" />
                        )}
                        <span className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-neutral-200">
                          Supabase Cloud
                        </span>
                      </div>
                      <span
                        className={`font-mono text-[11px] font-semibold tabular-nums ${
                          !isProCloudMode
                            ? 'text-slate-500 dark:text-neutral-400'
                            : isOffline || syncStatus === 'offline'
                            ? 'text-amber-600 dark:text-amber-300'
                            : syncStatus === 'error'
                            ? 'text-rose-600 dark:text-rose-300'
                            : syncStatus === 'saving'
                            ? 'text-sky-600 dark:text-sky-300'
                            : 'text-sky-700 dark:text-sky-400'
                        }`}
                      >
                        {!isProCloudMode
                          ? 'Paid Only'
                          : isOffline
                          ? 'Offline'
                          : syncStatus === 'saving'
                          ? 'Syncing...'
                          : syncStatus === 'error'
                          ? 'Issue'
                          : 'Synced'}
                      </span>
                    </div>

                    <div className="space-y-1">
                      <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                        {isProCloudMode ? 'Supabase Cloud Sync (Active)' : 'Supabase Cloud · Paid Plans Only'}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-neutral-400 truncate">
                        {userEmail
                          ? isProCloudMode
                            ? `Account: ${userEmail} · Cloud + Local dual sync`
                            : `Signed in as ${userEmail} · Free tier uses local storage`
                          : 'Paid Pro/Team plans unlock live Supabase cloud sync'}
                      </div>
                    </div>

                    <div className="rounded-lg border border-slate-200/80 dark:border-white/[0.07] bg-white dark:bg-black/35 p-3 space-y-1.5">
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="text-slate-500 dark:text-neutral-400 flex items-center gap-1">
                          <Clock className="w-3 h-3" /> Last Cloud Sync
                        </span>
                        <span className="font-mono font-semibold text-sky-700 dark:text-sky-300 tabular-nums">
                          {formatRelativeAge(lastCloudSyncedAt, nowTick)}
                        </span>
                      </div>
                      <div className="font-mono text-xs text-slate-900 dark:text-neutral-100 tabular-nums">
                        {formatExactTimestamp(lastCloudSyncedAt)}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-neutral-400 flex items-center justify-between gap-2 pt-0.5">
                        <span>Pending dirty docs: {pendingDirtyDocsCount}</span>
                        <span>Queued offline: {pendingOfflineQueueCount}</span>
                      </div>
                    </div>

                    {cloudErrorMessage && (
                      <div className="rounded-lg border border-rose-200 dark:border-rose-500/35 bg-rose-50 dark:bg-rose-950/45 p-2.5 flex items-start gap-2 text-[11px] text-rose-700 dark:text-rose-200">
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-rose-600 dark:text-rose-400" />
                        <span className="leading-relaxed break-words">{cloudErrorMessage}</span>
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-2 pt-1">
                    {isProCloudMode ? (
                      <button
                        type="button"
                        onClick={handleTriggerCloud}
                        disabled={cloudBusy || isOffline}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${cloudBusy ? 'animate-spin' : ''}`} />
                        <span>{cloudBusy ? 'Syncing Cloud...' : isOffline ? 'Offline' : 'Sync Cloud Now'}</span>
                      </button>
                    ) : !userEmail && onPromptSignIn ? (
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onPromptSignIn();
                        }}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
                      >
                        <span>Sign In for Cloud Sync</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    ) : onOpenPlanModal ? (
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onOpenPlanModal();
                        }}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>Enable Pro Cloud Sync</span>
                      </button>
                    ) : null}
                  </div>
                </div>
              </div>

              {/* Bottom Telemetry Line (Zero-Pill Clean Typographic Strip) */}
              <div className="px-5 py-3 border-t border-slate-200 dark:border-white/[0.08] bg-slate-50/80 dark:bg-black/40 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600 dark:text-neutral-400">
                <div className="flex items-center gap-2 min-w-0">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                  <span className="truncate">
                    Fixed target: <strong className="text-slate-800 dark:text-neutral-200">{localVaultBinding.targetLabel || 'Browser Vault'}</strong>
                    {' · '}
                    Status: <span className="font-mono">{localVaultActivity.detail || 'Ready'}</span>
                  </span>
                </div>
                <span className="font-mono text-slate-500 dark:text-neutral-500 shrink-0">
                  Dual-Persistence · Safe Auto-Recovery
                </span>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </MotionConfig>
  );

  if (typeof document === 'undefined') return modal;
  return createPortal(modal, document.body);
};
