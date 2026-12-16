import React from 'react';
import { WifiOff, FolderCheck } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import type { LocalVaultActivityPhase, LocalVaultBindingRecord } from '../utils/localFolderVault';

interface OfflineIndicatorProps {
  isLocalVaultMode?: boolean;
  vaultFolderName?: string | null;
  localVaultBinding?: LocalVaultBindingRecord;
  localVaultActivity?: {
    phase: LocalVaultActivityPhase;
    detail: string;
  };
}

export const OfflineIndicator: React.FC<OfflineIndicatorProps> = ({
  isLocalVaultMode = false,
  vaultFolderName,
  localVaultBinding,
  localVaultActivity,
}) => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  const targetName = localVaultBinding?.targetLabel || vaultFolderName || 'Browser Local Vault';
  const activityText = localVaultActivity?.detail;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-4 left-4 z-50 flex items-center gap-2 rounded-xl border border-amber-400/35 bg-[#0C101A]/95 backdrop-blur-md px-3.5 py-2 text-xs font-medium text-amber-200 shadow-xl"
    >
      {isLocalVaultMode ? (
        <>
          <FolderCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
          <span>
            Offline · Fixed to {targetName}
            {activityText ? ` · ${activityText}` : ''}
          </span>
        </>
      ) : (
        <>
          <WifiOff className="w-3.5 h-3.5 text-amber-400 shrink-0" />
          <span>Offline · Fixed to Browser Queue until Cloud reconnects</span>
        </>
      )}
    </div>
  );
};
