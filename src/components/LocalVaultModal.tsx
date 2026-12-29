import React, { useCallback, useEffect, useState } from 'react';
import {
  Archive,
  Check,
  ChevronDown,
  ChevronRight,
  CloudUpload,
  Copy,
  ExternalLink,
  FilePlus2,
  FileText,
  FolderCheck,
  FolderOpen,
  HardDrive,
  KeyRound,
  PlugZap,
  RefreshCw,
  Save,
  Trash2,
  Unlink,
  Upload,
  X,
} from 'lucide-react';
import {
  isCrossOriginSubframe,
  type LocalVaultActivityPhase,
  type LocalVaultBindingRecord,
  type LocalVaultDriverKind,
  type LocalVaultPermissionState,
} from '../utils/localFolderVault';
import { userDrive, type UserDriveSummary } from '../utils/userDriveWrapper';
import { workspaceSyncApi, type WorkspaceHarnessTokenSummary } from '../lib/workspaceSyncClient';

interface LocalVaultModalProps {
  isOpen: boolean;
  onClose: () => void;
  driver: LocalVaultDriverKind;
  permission: LocalVaultPermissionState;
  directoryName: string | null;
  directoryPath: string | null;
  lastSyncedAt: string | null;
  binding?: LocalVaultBindingRecord;
  activity?: {
    phase: LocalVaultActivityPhase;
    detail: string;
    updatedAt?: string;
  };
  docCount: number;
  workspaceCount: number;
  currentNoteTitle?: string | null;
  isProCloudMode: boolean;
  isBusy?: boolean;
  errorMessage?: string | null;
  onChooseFolder: () => Promise<void>;
  onImportFolder?: () => Promise<void>;
  onReconnectFolder: () => Promise<void>;
  onDisconnectFolder: () => Promise<void>;
  onRevealFolder?: () => Promise<void>;
  onReloadFromDisk?: () => Promise<void>;
  onForceSyncNow?: () => Promise<void>;
  onOpenFileFromComputer?: () => Promise<void>;
  onSaveCurrentNoteToComputer?: () => Promise<void>;
  onExportZip: () => Promise<void>;
  onOpenMigrationOrUpgrade: () => void;
  harnessSyncStatus?: 'connecting' | 'connected' | 'disconnected';
  harnessSyncRevision?: number;
}

export const LocalVaultModal: React.FC<LocalVaultModalProps> = ({
  isOpen,
  onClose,
  driver,
  permission,
  directoryName,
  directoryPath,
  lastSyncedAt,
  binding,
  activity,
  docCount,
  currentNoteTitle,
  isProCloudMode,
  isBusy = false,
  errorMessage,
  onChooseFolder,
  onImportFolder,
  onReconnectFolder,
  onDisconnectFolder,
  onRevealFolder,
  onReloadFromDisk,
  onForceSyncNow,
  onOpenFileFromComputer,
  onSaveCurrentNoteToComputer,
  onExportZip,
  onOpenMigrationOrUpgrade,
  harnessSyncStatus = 'disconnected',
  harnessSyncRevision = 0,
}) => {
  const [driveSummary, setDriveSummary] = useState<UserDriveSummary | null>(null);
  const [zipStatus, setZipStatus] = useState<string | null>(null);
  const [showFolderFiles, setShowFolderFiles] = useState(false);

  const [activeFilePath, setActiveFilePath] = useState<string>('');
  const [draftFileName, setDraftFileName] = useState<string>('');
  const [fileText, setFileText] = useState<string>('');
  const [fileMessage, setFileMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [isFileWorking, setIsFileWorking] = useState(false);

  const [showHarnessBridge, setShowHarnessBridge] = useState(false);
  const [harnessTokens, setHarnessTokens] = useState<WorkspaceHarnessTokenSummary[]>([]);
  const [freshRawToken, setFreshRawToken] = useState<string | null>(null);
  const [harnessNotice, setHarnessNotice] = useState<string | null>(null);
  const [isMintingToken, setIsMintingToken] = useState(false);

  const refreshDrive = useCallback(async () => {
    try {
      const summary = await userDrive.getSummary();
      setDriveSummary(summary);
    } catch {
      // Ignore refresh error
    }
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    refreshDrive();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose, refreshDrive, permission, directoryName, lastSyncedAt]);

  if (!isOpen) return null;

  const isEmbedded = isCrossOriginSubframe() || Boolean(driveSummary?.isEmbeddedSubframe);
  const isFolderConnected = permission === 'granted' && (driver === 'electron' || driver === 'fsa');
  const needsReconnect = permission === 'needs-reconnect' && driver === 'fsa';
  const canPickFolder = driver === 'electron' || (driver === 'fsa' && !isEmbedded);
  const safeErrorMessage =
    errorMessage && /showDirectoryPicker|cross origin sub frames|Browser folder API unavailable/i.test(errorMessage)
      ? null
      : errorMessage;

  const handleZipClick = async () => {
    setZipStatus('Preparing backup...');
    try {
      await onExportZip();
      setZipStatus('Backup downloaded');
      setTimeout(() => setZipStatus(null), 2800);
    } catch {
      setZipStatus('Could not download');
    }
  };

  const handleReadFolderFile = async (relativePath: string) => {
    setIsFileWorking(true);
    setFileMessage(null);
    try {
      const res = await userDrive.readFile(relativePath);
      if (!res.ok) {
        setFileMessage({ ok: false, text: res.error || 'Could not open that file.' });
        return;
      }
      setActiveFilePath(res.relativePath || relativePath);
      setDraftFileName(res.relativePath || relativePath);
      setFileText(res.content ?? '');
      setFileMessage(null);
    } finally {
      setIsFileWorking(false);
    }
  };

  const handleSaveFolderFile = async () => {
    const target = (draftFileName || activeFilePath).trim();
    if (!target) {
      setFileMessage({ ok: false, text: 'Enter a file name, such as My Note.md' });
      return;
    }
    setIsFileWorking(true);
    setFileMessage(null);
    try {
      const res = await userDrive.writeFile(target, fileText);
      if (!res.ok) {
        setFileMessage({ ok: false, text: res.error || 'Could not save file.' });
        return;
      }
      setActiveFilePath(res.relativePath || target);
      setDraftFileName(res.relativePath || target);
      setFileMessage({ ok: true, text: 'Saved to folder' });
      await refreshDrive();
      if (isFolderConnected && onReloadFromDisk) {
        await onReloadFromDisk();
      }
    } finally {
      setIsFileWorking(false);
    }
  };

  const handleDeleteFolderFile = async (relativePath: string) => {
    setIsFileWorking(true);
    setFileMessage(null);
    try {
      const res = await userDrive.deleteFile(relativePath);
      if (!res.ok) {
        setFileMessage({ ok: false, text: res.error || 'Could not delete file.' });
        return;
      }
      if (activeFilePath === relativePath) {
        setActiveFilePath('');
        setDraftFileName('');
        setFileText('');
      }
      setFileMessage({ ok: true, text: 'File removed' });
      await refreshDrive();
    } finally {
      setIsFileWorking(false);
    }
  };

  const handleStartNewFile = () => {
    setActiveFilePath('');
    setDraftFileName('New Note.md');
    setFileText('# New Note\n\n');
    setFileMessage(null);
    setShowFolderFiles(true);
  };

  const folderFiles = driveSummary?.files || [];
  const backupSubtitle =
    docCount === 1
      ? 'Download your note as a .zip archive'
      : `Download all ${docCount} notes as a .zip archive`;

  return (
    <div
      className="fixed inset-0 z-[130] flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="My Computer Folder"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[calc(100dvh-2rem)] flex-col w-full max-w-lg rounded-2xl border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#080C15] text-slate-900 dark:text-slate-100 shadow-2xl overflow-hidden"
      >
        {/* Minimal Header */}
        <div className="px-6 pt-5 pb-4 flex items-start justify-between gap-4">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white tracking-tight">
              {isProCloudMode ? 'Connect Local Folder (Dual Sync)' : 'Connect to Local Folder'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {isProCloudMode
                ? 'Connect a folder to load existing files and automatically mirror every new note to disk alongside Supabase Cloud'
                : 'Connect a folder once — loads existing Markdown files and automatically dumps every new note straight to disk'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="p-1.5 -mr-1 rounded-lg text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/[0.06] transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="min-h-0 max-h-[78dvh] overflow-y-auto overscroll-contain divide-y divide-slate-200/80 dark:divide-white/[0.07]">
          {/* Section 1: Storage Location (Flat, Unboxed) */}
          <div className="px-6 py-5 space-y-4">
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-start gap-3 min-w-0">
                <div className="mt-0.5 shrink-0">
                  {isFolderConnected ? (
                    <FolderCheck className="w-4 h-4 text-emerald-400" />
                  ) : needsReconnect ? (
                    <HardDrive className="w-4 h-4 text-amber-400" />
                  ) : (
                    <HardDrive className="w-4 h-4 text-sky-400" />
                  )}
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-medium text-slate-900 dark:text-white truncate">
                    {isFolderConnected
                      ? directoryName || 'Connected Folder'
                      : needsReconnect
                      ? `Reconnect “${directoryName || 'Your Folder'}”`
                      : 'Saved on This Device'}
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 leading-relaxed">
                    {isFolderConnected
                      ? 'Live two-way folder connection active: existing files are loaded and every new or edited note automatically dumps to disk as Markdown.'
                      : needsReconnect
                      ? 'Click Reconnect to resume loading and dumping Markdown files directly to your folder.'
                      : canPickFolder
                      ? 'Connect a folder on your computer to load existing files and automatically dump every new note straight to disk.'
                      : isEmbedded
                      ? 'Your notes are safely auto-saved in Browser Local Vault. Open JottingLabs in a standalone tab to connect a live disk folder (load existing + auto-dump new files).'
                      : 'Notes stay saved automatically in Browser Local Vault on this device.'}
                  </p>
                  {directoryPath && (
                    <div className="text-[11px] font-mono text-slate-500 truncate mt-1">{directoryPath}</div>
                  )}
                </div>
              </div>

              <div className="text-right text-xs text-slate-500 dark:text-slate-400 tabular-nums shrink-0 whitespace-nowrap">
                <span className="text-slate-800 dark:text-slate-200 font-medium">
                  {docCount} {docCount === 1 ? 'note' : 'notes'}
                </span>
                {driveSummary && isFolderConnected && (
                  <div className="text-[11px] text-slate-500 mt-0.5">{driveSummary.totalSizeLabel}</div>
                )}
              </div>
            </div>

            {(() => {
              const resolvedBinding = binding || driveSummary?.binding;
              const resolvedModeLabel =
                resolvedBinding?.mode === 'electron-folder'
                  ? 'Native Desktop Folder'
                  : resolvedBinding?.mode === 'fsa-folder'
                  ? 'Browser Disk Folder (FSA)'
                  : resolvedBinding?.mode === 'imported-folder'
                  ? `Imported Folder (${resolvedBinding.directoryName || 'Local'}) → Browser Vault`
                  : resolvedBinding?.mode === 'cloud-supabase'
                  ? 'Supabase Cloud Database'
                  : 'Browser Local Vault (IndexedDB + localStorage)';
              const resolvedTarget =
                resolvedBinding?.targetLabel ||
                directoryName ||
                (isProCloudMode ? 'Supabase Cloud DB' : 'Browser Local Vault');
              const doingNow =
                activity?.detail ||
                resolvedBinding?.lastActivity ||
                (isFolderConnected
                  ? 'Writing Markdown changes to disk'
                  : 'Auto-saving locally in browser');
              const effectiveSyncedAt = lastSyncedAt || resolvedBinding?.lastSyncedAt;

              return (
                <div className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-slate-50/80 dark:bg-white/[0.025] px-3.5 py-2.5 space-y-1.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">Fixed to</span>
                    <span className="font-medium text-slate-900 dark:text-white truncate max-w-[290px]">
                      {resolvedTarget} · <span className="text-slate-500 dark:text-slate-400 font-normal">{resolvedModeLabel}</span>
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">Doing now</span>
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-sky-700 dark:text-sky-300 truncate max-w-[290px]">
                      {(activity?.phase === 'hydrating' ||
                        activity?.phase === 'syncing' ||
                        activity?.phase === 'cloud-syncing') && (
                        <RefreshCw className="w-3 h-3 animate-spin shrink-0" />
                      )}
                      <span className="truncate">{doingNow}</span>
                    </span>
                  </div>
                  {(effectiveSyncedAt ||
                    (resolvedBinding &&
                      (resolvedBinding.lastSyncWrittenCount > 0 ||
                        resolvedBinding.lastSyncSkippedCount > 0))) && (
                    <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-200/70 dark:border-white/[0.06] text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                      <span className="inline-flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400/90">
                        <Check className="w-3 h-3 shrink-0" />
                        <span>
                          {resolvedBinding &&
                          (resolvedBinding.lastSyncWrittenCount > 0 ||
                            resolvedBinding.lastSyncSkippedCount > 0)
                            ? `${resolvedBinding.lastSyncWrittenCount} written · ${resolvedBinding.lastSyncSkippedCount} unchanged${
                                resolvedBinding.lastSyncDurationMs !== null
                                  ? ` · ${resolvedBinding.lastSyncDurationMs}ms`
                                  : ''
                              }`
                            : 'Active & verified'}
                        </span>
                      </span>
                      {effectiveSyncedAt && (
                        <span>
                          {new Date(effectiveSyncedAt).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      )}
                    </div>
                  )}
                </div>
              );
            })()}

            {safeErrorMessage && (
              <div className="text-xs text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-500/[0.08] border border-amber-300/60 dark:border-amber-400/20 rounded-lg px-3 py-2">
                {safeErrorMessage}
              </div>
            )}

            {!canPickFolder && isEmbedded && typeof window !== 'undefined' && (
              <div className="rounded-xl border border-sky-200 dark:border-sky-500/25 bg-sky-50/80 dark:bg-sky-950/30 px-3.5 py-2.5 text-xs text-sky-900 dark:text-sky-200 space-y-1">
                <div className="font-semibold text-sky-950 dark:text-sky-100">
                  Why Import Folder appears inside Preview
                </div>
                <p className="text-[11px] leading-relaxed text-sky-800 dark:text-sky-300/90">
                  Chrome blocks live disk folder handles (<code className="font-mono">showDirectoryPicker</code>) inside embedded preview iframes. Click <strong>Open in New Tab</strong> below to unlock 1-click <strong>Connect to Folder</strong> (loads existing files + automatically dumps every new note directly to your folder).
                </p>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2 pl-7">
              {needsReconnect && (
                <button
                  type="button"
                  onClick={onReconnectFolder}
                  disabled={isBusy}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer disabled:opacity-60"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isBusy ? 'animate-spin' : ''}`} />
                  <span>Reconnect Folder</span>
                </button>
              )}

              {canPickFolder && (
                <button
                  type="button"
                  onClick={onChooseFolder}
                  disabled={isBusy}
                  data-keep-light-btn="true"
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white dark:bg-white dark:hover:bg-slate-200 dark:text-slate-950 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer disabled:opacity-60"
                >
                  <FolderOpen className="w-3.5 h-3.5" />
                  <span>{isFolderConnected ? 'Switch Folder' : 'Connect to Folder'}</span>
                </button>
              )}

              {!canPickFolder && isEmbedded && typeof window !== 'undefined' && (
                <a
                  href={window.location.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  data-keep-light-btn="true"
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white dark:bg-white dark:hover:bg-slate-200 dark:text-slate-950 text-xs font-semibold transition-colors whitespace-nowrap"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Open in New Tab (Live Folder Sync)</span>
                </a>
              )}

              {!canPickFolder && onImportFolder && (
                <button
                  type="button"
                  onClick={async () => {
                    await onImportFolder();
                    await refreshDrive();
                  }}
                  disabled={isBusy}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.12] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06] text-xs font-medium transition-colors whitespace-nowrap cursor-pointer disabled:opacity-60"
                >
                  <FolderOpen className="w-3.5 h-3.5" />
                  <span>Import Folder Copy</span>
                </button>
              )}

              {isFolderConnected && onForceSyncNow && (
                <button
                  type="button"
                  onClick={async () => {
                    await onForceSyncNow();
                    await refreshDrive();
                  }}
                  disabled={isBusy}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/[0.06] text-xs font-medium transition-colors whitespace-nowrap cursor-pointer disabled:opacity-60"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isBusy ? 'animate-spin' : ''}`} />
                  <span>Sync Now</span>
                </button>
              )}

              {driver === 'electron' && isFolderConnected && onRevealFolder && (
                <button
                  type="button"
                  onClick={onRevealFolder}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/[0.06] text-xs font-medium transition-colors whitespace-nowrap cursor-pointer"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Show</span>
                </button>
              )}

              {isFolderConnected && (
                <button
                  type="button"
                  onClick={onDisconnectFolder}
                  disabled={isBusy}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-slate-500 hover:text-rose-600 dark:hover:text-rose-300 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ml-auto"
                >
                  <Unlink className="w-3.5 h-3.5" />
                  <span>Disconnect</span>
                </button>
              )}
            </div>
          </div>

          {/* Section 2: Clean Minimalist Action Rows */}
          <div className="py-2">
            <div className="px-6 pt-2 pb-1.5 text-[11px] font-medium text-slate-500">
              Drive files
            </div>

            {onOpenFileFromComputer && (
              <button
                type="button"
                onClick={async () => {
                  await onOpenFileFromComputer();
                  onClose();
                }}
                disabled={isBusy}
                className="w-full px-6 py-3 flex items-center justify-between gap-4 hover:bg-slate-100/80 dark:hover:bg-white/[0.035] transition-colors text-left cursor-pointer disabled:opacity-60 group"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <Upload className="w-4 h-4 text-sky-500 dark:text-sky-400 shrink-0" />
                  <div className="min-w-0">
                    <div className="text-xs sm:text-[13px] font-medium text-slate-900 dark:text-white">Open a File</div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                      Read a .md or .txt file from your computer
                    </div>
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-slate-400 dark:text-slate-600 group-hover:text-slate-700 dark:group-hover:text-slate-300 transition-colors shrink-0" />
              </button>
            )}

            {onSaveCurrentNoteToComputer && (
              <button
                type="button"
                onClick={onSaveCurrentNoteToComputer}
                disabled={isBusy}
                className="w-full px-6 py-3 flex items-center justify-between gap-4 hover:bg-slate-100/80 dark:hover:bg-white/[0.035] transition-colors text-left cursor-pointer disabled:opacity-60 group"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <Save className="w-4 h-4 text-emerald-500 dark:text-emerald-400 shrink-0" />
                  <div className="min-w-0">
                    <div className="text-xs sm:text-[13px] font-medium text-slate-900 dark:text-white">Save This Note</div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                      {currentNoteTitle ? `Save “${currentNoteTitle}” to your drive` : 'Write current note to your drive'}
                    </div>
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-slate-400 dark:text-slate-600 group-hover:text-slate-700 dark:group-hover:text-slate-300 transition-colors shrink-0" />
              </button>
            )}

            <button
              type="button"
              onClick={handleZipClick}
              disabled={isBusy}
              className="w-full px-6 py-3 flex items-center justify-between gap-4 hover:bg-slate-100/80 dark:hover:bg-white/[0.035] transition-colors text-left cursor-pointer disabled:opacity-60 group"
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <Archive className="w-4 h-4 text-indigo-500 dark:text-indigo-400 shrink-0" />
                <div className="min-w-0">
                  <div className="text-xs sm:text-[13px] font-medium text-slate-900 dark:text-white">
                    {zipStatus || 'Download Backup'}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 truncate">{backupSubtitle}</div>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-slate-400 dark:text-slate-600 group-hover:text-slate-700 dark:group-hover:text-slate-300 transition-colors shrink-0" />
            </button>
          </div>

          {/* Section 3: Collapsible Folder File Browser (Clean Hairline Style) */}
          {(isFolderConnected || folderFiles.length > 0) && (
            <div>
              <div className="px-6 py-3 flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const next = !showFolderFiles;
                    setShowFolderFiles(next);
                    if (next) refreshDrive();
                  }}
                  className="flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white transition-colors cursor-pointer"
                >
                  {showFolderFiles ? (
                    <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
                  ) : (
                    <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
                  )}
                  <span>Files in folder</span>
                  <span className="text-slate-500 tabular-nums">· {folderFiles.length}</span>
                </button>

                <button
                  type="button"
                  onClick={handleStartNewFile}
                  className="inline-flex items-center gap-1 text-xs text-sky-600 dark:text-sky-400 hover:text-sky-500 dark:hover:text-sky-300 transition-colors cursor-pointer"
                >
                  <FilePlus2 className="w-3.5 h-3.5" />
                  <span>New File</span>
                </button>
              </div>

              {showFolderFiles && (
                <div className="px-6 pb-5 space-y-3">
                  {folderFiles.length > 0 && (
                    <div className="max-h-36 overflow-y-auto divide-y divide-slate-200/70 dark:divide-white/[0.05] border-y border-slate-200/80 dark:border-white/[0.06]">
                      {folderFiles.map((file) => {
                        const isSelected = activeFilePath === file.path;
                        return (
                          <div
                            key={file.path}
                            className={`flex items-center justify-between gap-2 py-2 px-1.5 text-xs transition-colors ${
                              isSelected
                                ? 'bg-slate-100 dark:bg-white/[0.06] text-slate-900 dark:text-white'
                                : 'hover:bg-slate-50 dark:hover:bg-white/[0.03] text-slate-700 dark:text-slate-300'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => handleReadFolderFile(file.path)}
                              className="flex items-center gap-2 flex-1 min-w-0 text-left cursor-pointer"
                            >
                              <FileText className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                              <span className="truncate">{file.name}</span>
                              {file.folder && (
                                <span className="text-[11px] text-slate-500 truncate">· {file.folder}</span>
                              )}
                            </button>
                            <span className="text-[11px] text-slate-500 tabular-nums shrink-0">
                              {file.sizeLabel}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleDeleteFolderFile(file.path)}
                              aria-label={`Delete ${file.name}`}
                              className="p-1 text-slate-500 hover:text-rose-500 dark:hover:text-rose-300 cursor-pointer shrink-0"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {(draftFileName || activeFilePath) && (
                    <div className="space-y-2 pt-1">
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={draftFileName}
                          onChange={(e) => setDraftFileName(e.target.value)}
                          placeholder="Note Name.md"
                          className="flex-1 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0D121E] px-3 py-1.5 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-sky-500 dark:focus:border-sky-400"
                        />
                        <button
                          type="button"
                          onClick={handleSaveFolderFile}
                          disabled={isFileWorking}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-500 hover:bg-sky-600 dark:bg-sky-400 dark:hover:bg-sky-300 text-white dark:text-slate-950 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer disabled:opacity-60"
                        >
                          <Save className="w-3.5 h-3.5" />
                          <span>Save</span>
                        </button>
                      </div>
                      <textarea
                        value={fileText}
                        onChange={(e) => setFileText(e.target.value)}
                        rows={5}
                        placeholder="Write anything here and click Save..."
                        className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0D121E] p-3 text-xs text-slate-800 dark:text-slate-200 placeholder:text-slate-400 dark:placeholder:text-slate-500 leading-relaxed focus:outline-none focus:border-sky-500 dark:focus:border-sky-400"
                      />
                      {fileMessage && (
                        <div className={`text-xs ${fileMessage.ok ? 'text-emerald-400' : 'text-rose-300'}`}>
                          {fileMessage.text}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Section 3B: Bidirectional AI Agent Harness Bridge (workspace.sync) */}
          <div className="border-t border-slate-200/80 dark:border-white/[0.06]">
            <div className="px-6 py-3 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={async () => {
                  const next = !showHarnessBridge;
                  setShowHarnessBridge(next);
                  if (next) {
                    try {
                      const res = await workspaceSyncApi.listTokens();
                      setHarnessTokens(res.tokens || []);
                    } catch {
                      // Guest or unauthenticated session
                    }
                  }
                }}
                className="flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white transition-colors cursor-pointer"
              >
                {showHarnessBridge ? (
                  <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
                ) : (
                  <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
                )}
                <PlugZap className="w-3.5 h-3.5 text-emerald-500" />
                <span>AI Harness Bridge (workspace.sync)</span>
              </button>
              <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                {harnessSyncStatus === 'connected'
                  ? `Live · rev ${harnessSyncRevision}`
                  : harnessSyncStatus === 'connecting'
                  ? 'Connecting...'
                  : 'Standby'}
              </span>
            </div>

            {showHarnessBridge && (
              <div className="px-6 pb-5 space-y-3 text-xs">
                <p className="text-slate-500 dark:text-slate-400 leading-relaxed">
                  Connect <strong>Claude Code</strong> (MCP) or <strong>ChatGPT Extensions / Custom GPT Actions</strong> (OpenAPI + REST) directly to live <code className="font-mono">workspace.sync</code>. Edits stream bidirectionally into your open editor and local disk folder.
                </p>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={isMintingToken}
                    onClick={async () => {
                      setIsMintingToken(true);
                      setHarnessNotice(null);
                      try {
                        const created = await workspaceSyncApi.createToken({
                          label: `Claude & ChatGPT Bridge (${new Date().toLocaleDateString()})`,
                          clientType: 'universal',
                          scopes: ['sync:read', 'sync:write'],
                        });
                        setFreshRawToken(created.token);
                        setHarnessTokens((prev) => [created.summary, ...prev]);
                        setHarnessNotice('Token minted — copy it now (shown only once).');
                      } catch (err: any) {
                        setHarnessNotice(err?.message || 'Sign in to mint a workspace.sync harness token.');
                      } finally {
                        setIsMintingToken(false);
                      }
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-950 px-3 py-1.5 font-medium cursor-pointer disabled:opacity-60"
                  >
                    <KeyRound className="w-3.5 h-3.5" />
                    <span>{isMintingToken ? 'Minting...' : 'Mint Harness Token'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const origin = typeof window !== 'undefined' ? window.location.origin : '';
                      const cmd = `claude mcp add --transport http jottinglabs-workspace ${origin}/api/workspace/sync/mcp`;
                      navigator.clipboard?.writeText(cmd);
                      setHarnessNotice('Copied Claude Code MCP registration command.');
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-white/10 px-2.5 py-1.5 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.05] cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copy Claude MCP</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const origin = typeof window !== 'undefined' ? window.location.origin : '';
                      navigator.clipboard?.writeText(`${origin}/api/workspace/sync/openapi.json`);
                      setHarnessNotice('Copied ChatGPT Extension OpenAPI schema URL.');
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-white/10 px-2.5 py-1.5 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.05] cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copy ChatGPT OpenAPI URL</span>
                  </button>
                </div>

                {freshRawToken && (
                  <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-2.5 flex items-center justify-between gap-2">
                    <code className="font-mono text-[11px] text-emerald-700 dark:text-emerald-300 break-all">
                      {freshRawToken}
                    </code>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(freshRawToken);
                        setHarnessNotice('Copied harness token to clipboard.');
                      }}
                      className="shrink-0 rounded border border-emerald-500/30 px-2 py-1 text-[11px] text-emerald-700 dark:text-emerald-200 cursor-pointer"
                    >
                      Copy
                    </button>
                  </div>
                )}

                {harnessNotice && (
                  <div className="text-[11px] text-sky-600 dark:text-sky-400">{harnessNotice}</div>
                )}

                {harnessTokens.length > 0 && (
                  <div className="divide-y divide-slate-200/70 dark:divide-white/[0.06] border-y border-slate-200/70 dark:border-white/[0.06]">
                    {harnessTokens.map((tok) => (
                      <div key={tok.id} className="py-1.5 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <span className="font-medium text-slate-800 dark:text-slate-200">{tok.label}</span>
                          <span className="ml-2 font-mono text-[10.5px] text-slate-500">{tok.prefix}</span>
                        </div>
                        <button
                          type="button"
                          onClick={async () => {
                            await workspaceSyncApi.revokeToken(tok.id).catch(() => {});
                            setHarnessTokens((prev) => prev.filter((t) => t.id !== tok.id));
                          }}
                          className="text-[11px] text-rose-500 hover:text-rose-400 cursor-pointer"
                        >
                          Revoke
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Section 4: Quiet Cloud Sync Footer */}
          {!isProCloudMode && (
            <div className="px-6 py-4 bg-slate-50 dark:bg-white/[0.015] flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-xs font-medium text-slate-900 dark:text-white">Cloud Sync</div>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Sync automatically across your laptop, tablet, and phone
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenMigrationOrUpgrade();
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-sky-500 hover:bg-sky-600 dark:bg-sky-400 dark:hover:bg-sky-300 text-white dark:text-slate-950 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <CloudUpload className="w-3.5 h-3.5" />
                <span>Turn On</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
