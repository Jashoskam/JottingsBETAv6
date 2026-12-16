import React from 'react';
import { WifiOff, RefreshCw, Command, AlertTriangle, X } from 'lucide-react';

interface OfflineBannerProps {
  isOffline: boolean;
  onRetrySync?: () => void;
  toastMessage?: string | null;
  pendingSyncCount?: number;
  syncStatus?: 'saving' | 'saved' | 'idle' | 'offline' | 'error';
  syncErrorDetail?: string | null;
  configIssueMessage?: string | null;
  isRetryingConfig?: boolean;
  onRetryConfig?: () => void;
  onDismissConfigIssue?: () => void;
}

export const OfflineBanner: React.FC<OfflineBannerProps> = ({
  isOffline,
  onRetrySync,
  toastMessage,
  pendingSyncCount = 0,
  syncStatus,
  syncErrorDetail,
  configIssueMessage,
  isRetryingConfig = false,
  onRetryConfig,
  onDismissConfigIssue,
}) => {
  return (
    <>
      {/* Non-blocking Invalid Supabase Config / Offline Fallback Notice */}
      {configIssueMessage && (
        <div
          role="status"
          aria-live="polite"
          className="bg-gradient-to-r from-amber-600 via-amber-700 to-amber-600 text-white px-4 py-2 text-xs font-semibold flex items-center justify-between gap-3 shadow-lg sticky top-0 z-50 border-b border-amber-400/30"
        >
          <div className="flex items-center gap-2 min-w-0">
            <AlertTriangle className="w-4 h-4 shrink-0 text-amber-100" />
            <span className="leading-snug">
              <strong>Offline Fallback Active:</strong> {configIssueMessage}{' '}
              <span className="font-normal text-amber-100/90">
                Your workspace stays fully usable with local browser storage.
              </span>
            </span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {onRetryConfig && (
              <button
                type="button"
                onClick={onRetryConfig}
                disabled={isRetryingConfig}
                className="flex items-center gap-1 bg-black/40 hover:bg-black/60 disabled:opacity-60 px-2.5 py-1 rounded-lg text-[11px] font-bold border border-white/20 transition-all cursor-pointer"
              >
                <RefreshCw className={`w-3 h-3 ${isRetryingConfig ? 'animate-spin' : ''}`} />
                {isRetryingConfig ? 'Checking...' : 'Retry Connection'}
              </button>
            )}
            {onDismissConfigIssue && (
              <button
                type="button"
                onClick={onDismissConfigIssue}
                aria-label="Dismiss Supabase configuration notice"
                className="p-1 rounded-lg bg-black/25 hover:bg-black/50 border border-white/15 transition-colors cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      )}

      {/* Persistent Offline / Queued Sync Banner */}
      {(isOffline || pendingSyncCount > 0) && (
        <div
          className={`${
            isOffline || syncStatus === 'error'
              ? 'bg-gradient-to-r from-amber-600 via-amber-700 to-amber-600'
              : 'bg-gradient-to-r from-indigo-700 via-indigo-600 to-indigo-700'
          } text-white px-4 py-2 text-xs font-semibold flex items-center justify-between shadow-lg sticky top-0 z-50`}
        >
          <div className="flex items-center gap-2">
            {isOffline ? (
              <WifiOff className="w-4 h-4 animate-pulse shrink-0" />
            ) : (
              <RefreshCw className={`w-4 h-4 shrink-0 ${syncStatus === 'saving' ? 'animate-spin' : ''}`} />
            )}
            <span>
              {isOffline ? (
                <>
                  <strong>Offline Mode:</strong> Your notes are safely saved on this device
                  {pendingSyncCount > 0 ? ` (${pendingSyncCount} pending change${pendingSyncCount === 1 ? '' : 's'})` : ''} and will sync when you are back online.
                </>
              ) : syncStatus === 'saving' ? (
                <>
                  <strong>Syncing Queued Edits:</strong> Uploading {pendingSyncCount} offline change{pendingSyncCount === 1 ? '' : 's'} to cloud...
                </>
              ) : syncStatus === 'error' ? (
                <>
                  <strong>Cloud Sync Pending:</strong> {pendingSyncCount} change{pendingSyncCount === 1 ? '' : 's'} saved locally
                  {syncErrorDetail ? ` — ${syncErrorDetail}` : ' (waiting for cloud sync).'}
                </>
              ) : (
                <>
                  <strong>Queued Changes Ready:</strong> {pendingSyncCount} local change{pendingSyncCount === 1 ? '' : 's'} queued for cloud sync.
                </>
              )}
            </span>
          </div>

          {onRetrySync && (
            <button
              type="button"
              onClick={onRetrySync}
              className="flex items-center gap-1 bg-black/40 hover:bg-black/60 px-2.5 py-1 rounded-lg text-[11px] font-bold border border-white/20 transition-all cursor-pointer shrink-0"
            >
              <RefreshCw className="w-3 h-3" /> {isOffline ? 'Retry Sync' : syncStatus === 'error' ? 'Retry Upload' : 'Sync Now'}
            </button>
          )}
        </div>
      )}

      {/* Floating Hotkey Toast Notification */}
      {toastMessage && (
        <div className="fixed bottom-6 right-6 z-50 bg-neutral-900 border border-neutral-700 text-white px-4 py-2.5 rounded-2xl shadow-2xl flex items-center gap-2.5 animate-in fade-in zoom-in-95 duration-200 backdrop-blur-md">
          <div className="p-1 bg-indigo-600 rounded-lg">
            <Command className="w-4 h-4 text-white" />
          </div>
          <span className="text-xs font-bold">{toastMessage}</span>
        </div>
      )}
    </>
  );
};
