import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Ban,
  Check,
  FileCode2,
  KeyRound,
  Megaphone,
  Power,
  Sliders,
} from 'lucide-react';
import type { CmsEntryStatus } from '../../types';
import type {
  AdminGovernancePayload,
  BroadcastBannerConfig,
  BroadcastSeverity,
  MaintenanceModeConfig,
  PlatformFeatureFlags,
} from '../../types/admin';
import { adminApi } from './adminApiClient';

interface AdminPlatformControlsViewProps {
  elevationToken: string;
  initialFlags: PlatformFeatureFlags | null;
  initialMaintenance: MaintenanceModeConfig | null;
  initialBanner: BroadcastBannerConfig | null;
  loading: boolean;
  onRefresh: () => void;
  onToast: (msg: string, tone?: 'success' | 'error') => void;
}

const FLAG_META: Array<{
  key: keyof PlatformFeatureFlags;
  label: string;
  description: string;
}> = [
  {
    key: 'codeRunner',
    label: 'Multi-Language Code Execution Runner',
    description: 'Allows users to run sandboxed Python, C/C++, JS, and Bash code blocks.',
  },
  {
    key: 'aiAssistant',
    label: 'AI Synthesis & Writing Assistant',
    description: 'Enables server-proxied Gemini chat, outline extraction, and summarization.',
  },
  {
    key: 'canvasEmbeds',
    label: 'External Canvas API & Widget Embeds',
    description: 'Allows third-party apps to open live iframe embed sessions via SDK.',
  },
  {
    key: 'newSignups',
    label: 'New Account Registrations',
    description: 'Disable during incidents or closed betas to freeze new signups.',
  },
  {
    key: 'publicSharing',
    label: 'Public Read-Only Share Links',
    description: 'Allows documents to be published via external read-only share URLs.',
  },
];

export const AdminPlatformControlsView: React.FC<AdminPlatformControlsViewProps> = ({
  elevationToken,
  initialFlags,
  initialMaintenance,
  initialBanner,
  loading,
  onRefresh,
  onToast,
}) => {
  const [flags, setFlags] = useState<PlatformFeatureFlags | null>(initialFlags);
  const [maintenance, setMaintenance] = useState<MaintenanceModeConfig | null>(initialMaintenance);
  const [banner, setBanner] = useState<BroadcastBannerConfig | null>(initialBanner);
  const [saving, setSaving] = useState(false);
  const [confirmMaintText, setConfirmMaintText] = useState('');
  const [showMaintConfirm, setShowMaintConfirm] = useState(false);

  useEffect(() => {
    if (initialFlags) setFlags(initialFlags);
    if (initialMaintenance) setMaintenance(initialMaintenance);
    if (initialBanner) setBanner(initialBanner);
  }, [initialFlags, initialMaintenance, initialBanner]);

  if ((loading && !flags) || !flags || !maintenance || !banner) {
    return (
      <div className="space-y-4">
        <div className="h-52 rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#0d1018] animate-pulse" />
        <div className="h-52 rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#0d1018] animate-pulse" />
      </div>
    );
  }

  const handleToggleFlag = async (key: keyof PlatformFeatureFlags) => {
    const nextVal = !flags[key];
    const nextFlags = { ...flags, [key]: nextVal };
    setFlags(nextFlags);
    setSaving(true);
    try {
      await adminApi.updateControls(elevationToken, { featureFlags: { [key]: nextVal } });
      onToast(`Feature flag "${key}" ${nextVal ? 'enabled' : 'disabled'}.`, 'success');
      onRefresh();
    } catch (err: any) {
      setFlags(flags);
      onToast(err?.message || 'Failed to toggle feature flag.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveMaintenance = async (forceEnable?: boolean) => {
    const nextEnabled = forceEnable !== undefined ? forceEnable : maintenance.enabled;
    if (nextEnabled && !initialMaintenance?.enabled && confirmMaintText.trim() !== 'MAINTENANCE') {
      setShowMaintConfirm(true);
      return;
    }
    setSaving(true);
    try {
      const updated = { ...maintenance, enabled: nextEnabled };
      await adminApi.updateControls(elevationToken, { maintenanceMode: updated });
      setMaintenance(updated);
      setShowMaintConfirm(false);
      setConfirmMaintText('');
      onToast(
        nextEnabled ? 'Maintenance Mode ENABLED globally.' : 'Maintenance Mode settings saved.',
        'success'
      );
      onRefresh();
    } catch (err: any) {
      onToast(err?.message || 'Failed to update maintenance settings.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveBanner = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await adminApi.updateControls(elevationToken, { broadcastBanner: banner });
      onToast(
        banner.enabled ? 'Live broadcast banner published to app.' : 'Broadcast banner disabled.',
        'success'
      );
      onRefresh();
    } catch (err: any) {
      onToast(err?.message || 'Failed to save broadcast banner.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const severityPreviewStyle: Record<BroadcastSeverity, string> = {
    info: 'border-indigo-200 dark:border-indigo-500/40 bg-indigo-50 dark:bg-indigo-950/50 text-indigo-900 dark:text-indigo-200',
    warning:
      'border-amber-200 dark:border-amber-500/40 bg-amber-50 dark:bg-amber-950/50 text-amber-900 dark:text-amber-200',
    incident:
      'border-red-200 dark:border-red-500/40 bg-red-50 dark:bg-red-950/50 text-red-900 dark:text-red-200',
  };

  return (
    <div className="space-y-6">
      {/* Feature Flags Kill-Switches */}
      <div className="border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#0d1018] rounded-xl overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.03)] dark:shadow-none">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-white/[0.08] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Sliders className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-neutral-200">
              Global Feature Flags &amp; Kill-Switches
            </h2>
          </div>
          <span className="text-[11px] font-mono text-slate-500 dark:text-neutral-400">
            Instant propagation
          </span>
        </div>
        <div className="divide-y divide-slate-200/70 dark:divide-white/[0.06]">
          {FLAG_META.map((item) => {
            const enabled = flags[item.key];
            return (
              <div
                key={item.key}
                className="px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-slate-50/80 dark:hover:bg-white/[0.02] transition-colors"
              >
                <div>
                  <div className="text-xs font-semibold text-slate-900 dark:text-white">
                    {item.label}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-neutral-400 mt-0.5">
                    {item.description}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => handleToggleFlag(item.key)}
                  className={`relative inline-flex h-6 w-11 shrink-0 rounded-full border transition-colors cursor-pointer ${
                    enabled
                      ? 'bg-emerald-600 border-emerald-600'
                      : 'bg-slate-200 dark:bg-white/[0.1] border-slate-300 dark:border-white/[0.15]'
                  }`}
                  aria-label={`Toggle ${item.label}`}
                >
                  <span
                    className={`inline-block h-4 w-4 rounded-full bg-white shadow-sm transition-transform mt-0.5 ${
                      enabled ? 'translate-x-5' : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>
            );
          })}
        </div>
      </div>

      {/* Maintenance Mode & Broadcast Banner Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Maintenance Mode */}
        <div className="border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#0d1018] rounded-xl p-5 space-y-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)] dark:shadow-none">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Power className="w-4 h-4 text-amber-600 dark:text-amber-400" />
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-neutral-200">
                Maintenance Mode
              </h2>
            </div>
            <span
              className={`text-[11px] font-mono font-semibold ${
                maintenance.enabled
                  ? 'text-amber-700 dark:text-amber-300'
                  : 'text-slate-500 dark:text-neutral-400'
              }`}
            >
              {maintenance.enabled ? 'ACTIVE' : 'INACTIVE'}
            </span>
          </div>

          <div className="space-y-3 text-xs">
            <div>
              <label className="block text-[11px] font-medium text-slate-500 dark:text-neutral-400 mb-1">
                Public Maintenance Notice
              </label>
              <textarea
                rows={2}
                value={maintenance.message}
                onChange={(e) => setMaintenance({ ...maintenance, message: e.target.value })}
                className="w-full p-2.5 rounded-xl bg-slate-50 dark:bg-[#090b10] border border-slate-200 dark:border-white/[0.1] text-xs text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500"
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-500 dark:text-neutral-400 mb-1">
                Scheduled Window (Optional)
              </label>
              <input
                type="text"
                value={maintenance.scheduledWindow}
                onChange={(e) =>
                  setMaintenance({ ...maintenance, scheduledWindow: e.target.value })
                }
                placeholder="e.g. 15 Dec, 19:45 – 20:45 UTC"
                className="w-full h-9 px-3 rounded-xl bg-slate-50 dark:bg-[#090b10] border border-slate-200 dark:border-white/[0.1] text-xs font-mono text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-neutral-600 focus:outline-none focus:border-indigo-500"
              />
            </div>

            <label className="flex items-center gap-2 text-slate-700 dark:text-neutral-300 cursor-pointer">
              <input
                type="checkbox"
                checked={maintenance.allowAdmins}
                onChange={(e) =>
                  setMaintenance({ ...maintenance, allowAdmins: e.target.checked })
                }
              />
              <span>Allow allowlisted administrators to bypass maintenance lock</span>
            </label>
          </div>

          {showMaintConfirm && (
            <div className="p-3.5 rounded-xl border border-amber-300 dark:border-amber-500/40 bg-amber-50 dark:bg-amber-950/20 space-y-2.5">
              <div className="text-xs text-amber-900 dark:text-amber-200 flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                Type <span className="font-mono font-bold">MAINTENANCE</span> to lock consumer
                access:
              </div>
              <input
                type="text"
                value={confirmMaintText}
                onChange={(e) => setConfirmMaintText(e.target.value)}
                placeholder="MAINTENANCE"
                className="w-full h-9 px-2.5 rounded-lg bg-white dark:bg-[#090b10] border border-amber-300 dark:border-amber-500/40 text-xs font-mono text-slate-900 dark:text-white"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setShowMaintConfirm(false);
                    setConfirmMaintText('');
                  }}
                  className="h-8 px-3 rounded-lg border border-slate-200 dark:border-white/[0.12] text-xs text-slate-600 dark:text-neutral-300 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={saving || confirmMaintText.trim() !== 'MAINTENANCE'}
                  onClick={() => handleSaveMaintenance(true)}
                  className="h-8 px-3 rounded-lg bg-amber-600 hover:bg-amber-500 disabled:opacity-40 text-xs font-semibold text-white cursor-pointer"
                >
                  Activate Maintenance Mode
                </button>
              </div>
            </div>
          )}

          <div className="flex items-center justify-between pt-3 border-t border-slate-200 dark:border-white/[0.08]">
            <button
              type="button"
              disabled={saving}
              onClick={() => handleSaveMaintenance()}
              className="h-9 px-3.5 rounded-xl border border-slate-200 dark:border-white/[0.12] hover:border-slate-300 dark:hover:border-white/25 bg-slate-50 dark:bg-[#090b10] text-xs font-medium text-slate-700 dark:text-neutral-200 cursor-pointer"
            >
              Save Copy
            </button>
            {maintenance.enabled ? (
              <button
                type="button"
                disabled={saving}
                onClick={() => handleSaveMaintenance(false)}
                className="h-9 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white cursor-pointer"
              >
                End Maintenance Mode
              </button>
            ) : (
              <button
                type="button"
                disabled={saving}
                onClick={() => setShowMaintConfirm(true)}
                className="h-9 px-4 rounded-xl bg-amber-600 hover:bg-amber-500 text-xs font-semibold text-white cursor-pointer"
              >
                Enable Maintenance Mode
              </button>
            )}
          </div>
        </div>

        {/* Live Top Broadcast Banner */}
        <form
          onSubmit={handleSaveBanner}
          className="border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#0d1018] rounded-xl p-5 space-y-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)] dark:shadow-none"
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Megaphone className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-neutral-200">
                Global Broadcast Banner
              </h2>
            </div>
            <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-neutral-300 cursor-pointer">
              <input
                type="checkbox"
                checked={banner.enabled}
                onChange={(e) => setBanner({ ...banner, enabled: e.target.checked })}
              />
              <span>Visible to users</span>
            </label>
          </div>

          <div className="space-y-3 text-xs">
            <div className="flex items-center gap-2">
              {(['info', 'warning', 'incident'] as const).map((sev) => (
                <button
                  key={sev}
                  type="button"
                  onClick={() => setBanner({ ...banner, severity: sev })}
                  className={`px-3 py-1 rounded-lg border font-mono text-[11px] uppercase cursor-pointer transition-colors ${
                    banner.severity === sev
                      ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-200 font-semibold'
                      : 'border-slate-200 dark:border-white/[0.1] bg-slate-50 dark:bg-[#090b10] text-slate-500 dark:text-neutral-400'
                  }`}
                >
                  {sev}
                </button>
              ))}
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-500 dark:text-neutral-400 mb-1">
                Banner Message
              </label>
              <input
                type="text"
                value={banner.message}
                onChange={(e) => setBanner({ ...banner, message: e.target.value })}
                placeholder="Upcoming scheduled maintenance or feature release announcement..."
                className="w-full h-9 px-3 rounded-xl bg-slate-50 dark:bg-[#090b10] border border-slate-200 dark:border-white/[0.1] text-xs text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-neutral-600 focus:outline-none focus:border-indigo-500"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] font-medium text-slate-500 dark:text-neutral-400 mb-1">
                  CTA Label
                </label>
                <input
                  type="text"
                  value={banner.ctaLabel}
                  onChange={(e) => setBanner({ ...banner, ctaLabel: e.target.value })}
                  placeholder="Read details"
                  className="w-full h-9 px-2.5 rounded-xl bg-slate-50 dark:bg-[#090b10] border border-slate-200 dark:border-white/[0.1] text-xs text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-500 dark:text-neutral-400 mb-1">
                  CTA URL (https:// or /)
                </label>
                <input
                  type="text"
                  value={banner.ctaUrl}
                  onChange={(e) => setBanner({ ...banner, ctaUrl: e.target.value })}
                  placeholder="https://status.myapp.com"
                  className="w-full h-9 px-2.5 rounded-xl bg-slate-50 dark:bg-[#090b10] border border-slate-200 dark:border-white/[0.1] text-xs font-mono text-slate-900 dark:text-white"
                />
              </div>
            </div>

            {banner.message.trim() && (
              <div
                className={`px-3 py-2 rounded-xl border text-xs flex items-center justify-between gap-2 ${
                  severityPreviewStyle[banner.severity]
                }`}
              >
                <span className="truncate font-medium">{banner.message}</span>
                {banner.ctaLabel && (
                  <span className="underline font-semibold shrink-0">{banner.ctaLabel}</span>
                )}
              </div>
            )}
          </div>

          <div className="flex justify-end pt-3 border-t border-slate-200 dark:border-white/[0.08]">
            <button
              type="submit"
              disabled={saving}
              className="h-9 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-xs font-semibold text-white cursor-pointer"
            >
              {saving ? 'Publishing...' : 'Publish Banner Settings'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

interface AdminGovernanceViewProps {
  elevationToken: string;
  data: AdminGovernancePayload | null;
  loading: boolean;
  onRefresh: () => void;
  onToast: (msg: string, tone?: 'success' | 'error') => void;
}

export const AdminGovernanceView: React.FC<AdminGovernanceViewProps> = ({
  elevationToken,
  data,
  loading,
  onRefresh,
  onToast,
}) => {
  const [tab, setTab] = useState<'canvas' | 'cms'>('canvas');
  const [editingLimitKeyId, setEditingLimitKeyId] = useState<string | null>(null);
  const [limitDraft, setLimitDraft] = useState<string>('');
  const [busyId, setBusyId] = useState<string | null>(null);

  if (loading && !data) {
    return (
      <div className="h-64 rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#0d1018] animate-pulse" />
    );
  }

  if (!data) {
    return (
      <div className="border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#0d1018] rounded-xl p-8 text-center text-xs text-slate-500 dark:text-neutral-400">
        No governance records loaded.
      </div>
    );
  }

  const handleRevokeCanvasKey = async (keyId: string, name: string) => {
    setBusyId(keyId);
    try {
      await adminApi.revokeCanvasKey(elevationToken, keyId);
      onToast(`Revoked Canvas API key "${name}".`, 'success');
      onRefresh();
    } catch (err: any) {
      onToast(err?.message || 'Failed to revoke key.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleSaveCanvasKeyLimit = async (keyId: string) => {
    setBusyId(keyId);
    try {
      const parsed = limitDraft.trim() ? Number(limitDraft.trim()) : null;
      await adminApi.updateCanvasKeyLimit(elevationToken, keyId, parsed);
      setEditingLimitKeyId(null);
      onToast('Updated key daily rate limit.', 'success');
      onRefresh();
    } catch (err: any) {
      onToast(err?.message || 'Failed to update rate limit.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleUpdateCmsStatus = async (entryId: string, status: CmsEntryStatus) => {
    setBusyId(entryId);
    try {
      await adminApi.updateCmsEntryStatus(elevationToken, entryId, status);
      onToast(`CMS entry updated to "${status}".`, 'success');
      onRefresh();
    } catch (err: any) {
      onToast(err?.message || 'Failed to update CMS entry.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleRevokeCmsKey = async (keyId: string, name: string) => {
    setBusyId(keyId);
    try {
      await adminApi.revokeCmsKey(elevationToken, keyId);
      onToast(`Revoked CMS key "${name}".`, 'success');
      onRefresh();
    } catch (err: any) {
      onToast(err?.message || 'Failed to revoke CMS key.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#0d1018] rounded-xl p-3 shadow-[0_1px_2px_rgba(15,23,42,0.03)] dark:shadow-none">
        <div className="inline-flex rounded-xl border border-slate-200 dark:border-white/[0.1] bg-slate-100/80 dark:bg-[#090b10] p-0.5 text-xs">
          <button
            type="button"
            onClick={() => setTab('canvas')}
            className={`px-3 py-1.5 rounded-lg inline-flex items-center gap-1.5 font-semibold cursor-pointer transition-colors ${
              tab === 'canvas'
                ? 'bg-indigo-600 text-white'
                : 'text-slate-600 dark:text-neutral-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <KeyRound className="w-3.5 h-3.5" />
            Canvas Embed API ({data.canvas.activeKeys} active)
          </button>
          <button
            type="button"
            onClick={() => setTab('cms')}
            className={`px-3 py-1.5 rounded-lg inline-flex items-center gap-1.5 font-semibold cursor-pointer transition-colors ${
              tab === 'cms'
                ? 'bg-indigo-600 text-white'
                : 'text-slate-600 dark:text-neutral-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <FileCode2 className="w-3.5 h-3.5" />
            CMS Publications ({data.cms.totalEntries})
          </button>
        </div>

        <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-neutral-400 flex items-center gap-4">
          <span>Active Embed Sessions: {data.canvas.activeSessions}</span>
          <span>Total Canvas Calls: {data.canvas.totalRequests.toLocaleString()}</span>
        </div>
      </div>

      {tab === 'canvas' ? (
        <div className="border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#0d1018] rounded-xl overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.03)] dark:shadow-none">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-white/[0.08] text-[11px] font-mono uppercase text-slate-500 dark:text-neutral-400 bg-slate-50/90 dark:bg-[#090b10]">
                  <th className="py-2.5 px-4">Key &amp; Owner</th>
                  <th className="py-2.5 px-4">Tier</th>
                  <th className="py-2.5 px-4 text-right">Today / Daily Cap</th>
                  <th className="py-2.5 px-4 text-right">Total Calls</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-4 text-right">Controls</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70 dark:divide-white/[0.06] text-xs">
                {data.canvas.keys.length === 0 ? (
                  <tr>
                    <td
                      colSpan={6}
                      className="py-8 text-center text-slate-500 dark:text-neutral-400"
                    >
                      No Canvas Embed API keys have been created yet.
                    </td>
                  </tr>
                ) : (
                  data.canvas.keys.map((k) => (
                    <tr
                      key={k.id}
                      className="hover:bg-slate-50/90 dark:hover:bg-white/[0.03] transition-colors"
                    >
                      <td className="py-2.5 px-4">
                        <div className="font-semibold text-slate-900 dark:text-white">{k.name}</div>
                        <div className="text-[11px] font-mono text-slate-500 dark:text-neutral-400">
                          {k.maskedKey} · {k.ownerEmail}
                        </div>
                      </td>
                      <td className="py-2.5 px-4 font-mono uppercase text-[11px] text-slate-700 dark:text-neutral-300">
                        {k.tier}
                      </td>
                      <td className="py-2.5 px-4 font-mono tabular-nums text-right">
                        {editingLimitKeyId === k.id ? (
                          <div className="inline-flex items-center gap-1">
                            <input
                              type="number"
                              min={10}
                              max={500000}
                              value={limitDraft}
                              onChange={(e) => setLimitDraft(e.target.value)}
                              placeholder="Default"
                              className="w-24 h-7 px-2 rounded-lg bg-slate-50 dark:bg-[#090b10] border border-indigo-500 text-xs font-mono text-slate-900 dark:text-white"
                            />
                            <button
                              type="button"
                              onClick={() => handleSaveCanvasKeyLimit(k.id)}
                              className="p-1 rounded-lg bg-indigo-600 text-white cursor-pointer"
                            >
                              <Check className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingLimitKeyId(k.id);
                              setLimitDraft(
                                k.customDailyLimit ? String(k.customDailyLimit) : ''
                              );
                            }}
                            className="text-slate-800 dark:text-neutral-200 hover:text-indigo-600 dark:hover:text-indigo-300 underline decoration-dotted cursor-pointer"
                            title="Click to override daily rate limit"
                          >
                            {k.dailyCallsToday.toLocaleString()} /{' '}
                            {k.effectiveDailyLimit.toLocaleString()}
                          </button>
                        )}
                      </td>
                      <td className="py-2.5 px-4 font-mono tabular-nums text-right text-slate-600 dark:text-neutral-300">
                        {k.requestCount.toLocaleString()}
                      </td>
                      <td className="py-2.5 px-4 font-mono text-[11px] uppercase font-semibold">
                        <span
                          className={
                            k.status === 'active'
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-red-600 dark:text-red-400'
                          }
                        >
                          {k.status}
                        </span>
                      </td>
                      <td className="py-2.5 px-4 text-right">
                        {k.status === 'active' ? (
                          <button
                            type="button"
                            disabled={busyId === k.id}
                            onClick={() => handleRevokeCanvasKey(k.id, k.name)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-red-200 dark:border-red-500/40 bg-red-50 dark:bg-red-950/30 hover:bg-red-100 dark:hover:bg-red-950/60 text-[11px] font-medium text-red-700 dark:text-red-300 cursor-pointer"
                          >
                            <Ban className="w-3 h-3" /> Revoke
                          </button>
                        ) : (
                          <span className="text-[11px] text-slate-400 dark:text-neutral-500 font-mono">
                            Revoked
                          </span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#0d1018] rounded-xl overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.03)] dark:shadow-none">
            <div className="px-4 py-3.5 border-b border-slate-200 dark:border-white/[0.08] text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-neutral-200">
              CMS Publications Moderation
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-white/[0.08] text-[11px] font-mono uppercase text-slate-500 dark:text-neutral-400 bg-slate-50/90 dark:bg-[#090b10]">
                    <th className="py-2.5 px-4">Title &amp; Slug</th>
                    <th className="py-2.5 px-4">Collection</th>
                    <th className="py-2.5 px-4">Author</th>
                    <th className="py-2.5 px-4 text-right">Publication Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/70 dark:divide-white/[0.06] text-xs">
                  {data.cms.entries.length === 0 ? (
                    <tr>
                      <td
                        colSpan={4}
                        className="py-8 text-center text-slate-500 dark:text-neutral-400"
                      >
                        No CMS entries created yet.
                      </td>
                    </tr>
                  ) : (
                    data.cms.entries.map((entry) => (
                      <tr
                        key={entry.id}
                        className="hover:bg-slate-50/90 dark:hover:bg-white/[0.03] transition-colors"
                      >
                        <td className="py-2.5 px-4">
                          <div className="font-semibold text-slate-900 dark:text-white">
                            {entry.title}
                          </div>
                          <div className="text-[11px] font-mono text-slate-500 dark:text-neutral-500">
                            /{entry.slug}
                          </div>
                        </td>
                        <td className="py-2.5 px-4 font-mono text-[11px] text-slate-700 dark:text-neutral-300">
                          {entry.collection}
                        </td>
                        <td className="py-2.5 px-4 text-slate-700 dark:text-neutral-300">
                          {entry.authorName}
                        </td>
                        <td className="py-2.5 px-4 text-right">
                          <select
                            disabled={busyId === entry.id}
                            value={entry.status}
                            onChange={(e) =>
                              handleUpdateCmsStatus(entry.id, e.target.value as CmsEntryStatus)
                            }
                            className="h-8 px-2.5 rounded-lg bg-slate-50 dark:bg-[#090b10] border border-slate-200 dark:border-white/[0.12] text-xs font-mono text-slate-900 dark:text-white"
                          >
                            <option value="published">published</option>
                            <option value="draft">draft</option>
                            <option value="archived">archived</option>
                          </select>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {data.cms.apiKeys.length > 0 && (
            <div className="border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#0d1018] rounded-xl overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.03)] dark:shadow-none">
              <div className="px-4 py-3.5 border-b border-slate-200 dark:border-white/[0.08] text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-neutral-200">
                CMS Content Delivery API Keys
              </div>
              <div className="divide-y divide-slate-200/70 dark:divide-white/[0.06]">
                {data.cms.apiKeys.map((k) => (
                  <div
                    key={k.id}
                    className="px-4 py-3 flex items-center justify-between text-xs"
                  >
                    <div>
                      <div className="font-semibold text-slate-900 dark:text-white">{k.name}</div>
                      <div className="text-[11px] font-mono text-slate-500 dark:text-neutral-400">
                        {k.maskedKey} · {k.requestCount.toLocaleString()} calls
                      </div>
                    </div>
                    {k.isActive ? (
                      <button
                        type="button"
                        disabled={busyId === k.id}
                        onClick={() => handleRevokeCmsKey(k.id, k.name)}
                        className="px-2.5 py-1 rounded-lg border border-red-200 dark:border-red-500/40 bg-red-50 dark:bg-red-950/30 text-[11px] font-medium text-red-700 dark:text-red-300 cursor-pointer"
                      >
                        Revoke
                      </button>
                    ) : (
                      <span className="text-[11px] font-mono text-slate-400 dark:text-neutral-500">
                        Revoked
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
