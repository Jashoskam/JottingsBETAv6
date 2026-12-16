import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Ban,
  CheckCircle2,
  Eye,
  EyeOff,
  FileText,
  Folder,
  KeyRound,
  Lock,
  LogOut,
  MailCheck,
  Search,
  Shield,
  ShieldCheck,
  X,
} from 'lucide-react';
import type { PlanTier } from '../../types';
import type {
  AdminUserInspectionPayload,
  AdminUserRecord,
  OnboardingExperienceStatus,
} from '../../types/admin';
import { formatBytesCompact } from '../../utils/adminRouting';
import { adminApi } from './adminApiClient';

interface AdminUsersModuleProps {
  elevationToken: string;
  users: AdminUserRecord[];
  loading: boolean;
  selectedInspectUserId: string | null;
  onSelectInspectUser: (userId: string | null) => void;
  onRefreshUsers: () => void;
  onElevationRefreshed?: (token: string, expiresAt: string) => void;
  onToast: (msg: string, tone?: 'success' | 'error') => void;
}

export const AdminUsersModule: React.FC<AdminUsersModuleProps> = ({
  elevationToken,
  users,
  loading,
  selectedInspectUserId,
  onSelectInspectUser,
  onRefreshUsers,
  onElevationRefreshed,
  onToast,
}) => {
  const [search, setSearch] = useState('');
  const [planFilter, setPlanFilter] = useState<'all' | PlanTier>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'suspended'>('all');
  const [onboardingFilter, setOnboardingFilter] = useState<'all' | OnboardingExperienceStatus>('all');

  // Slide-over Inspector state
  const [inspection, setInspection] = useState<AdminUserInspectionPayload | null>(null);
  const [inspectLoading, setInspectLoading] = useState(false);
  const [inspectTab, setInspectTab] = useState<
    'controls' | 'credentials' | 'workspaces' | 'documents' | 'keys'
  >('controls');

  // Control form state
  const [planOverride, setPlanOverride] = useState<PlanTier>('free');
  const [storageQuotaMb, setStorageQuotaMb] = useState<string>('');
  const [apiDailyLimit, setApiDailyLimit] = useState<string>('');
  const [adminNotes, setAdminNotes] = useState<string>('');
  const [savingControls, setSavingControls] = useState(false);

  // Email Verification, Email Change, Password Change & Admin Role state
  const [newEmailInput, setNewEmailInput] = useState('');
  const [markEmailVerified, setMarkEmailVerified] = useState(true);
  const [newPasswordInput, setNewPasswordInput] = useState('');
  const [confirmPasswordInput, setConfirmPasswordInput] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [savingCredentials, setSavingCredentials] = useState(false);
  const [verifyingEmail, setVerifyingEmail] = useState(false);
  const [togglingAdminRole, setTogglingAdminRole] = useState(false);

  // Suspend / Revoke confirmation state
  const [confirmSuspendOpen, setConfirmSuspendOpen] = useState(false);
  const [suspendReason, setSuspendReason] = useState('');
  const [suspendConfirmEmail, setSuspendConfirmEmail] = useState('');
  const [revokingSessions, setRevokingSessions] = useState(false);

  useEffect(() => {
    if (!selectedInspectUserId) {
      setInspection(null);
      return;
    }
    let cancelled = false;
    setInspectLoading(true);
    setInspectTab('controls');
    adminApi
      .inspectUser(elevationToken, selectedInspectUserId)
      .then((res) => {
        if (cancelled) return;
        setInspection(res);
        setPlanOverride(res.user.planTier);
        setStorageQuotaMb(
          res.user.customStorageQuotaMb !== null ? String(res.user.customStorageQuotaMb) : ''
        );
        setApiDailyLimit(res.user.apiDailyLimit !== null ? String(res.user.apiDailyLimit) : '');
        setAdminNotes(res.user.adminNotes || '');
        setSuspendReason(res.user.suspendedReason || '');
        setNewEmailInput(res.user.email || '');
        setMarkEmailVerified(true);
        setNewPasswordInput('');
        setConfirmPasswordInput('');
      })
      .catch((err: any) => {
        if (!cancelled) onToast(err?.message || 'Failed to inspect user.', 'error');
      })
      .finally(() => {
        if (!cancelled) setInspectLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedInspectUserId, elevationToken]);

  const onboardingStats = users.reduce(
    (acc, u) => {
      const st = u.onboardingStatus || 'not_started';
      acc[st] += 1;
      return acc;
    },
    { completed: 0, skipped: 0, in_progress: 0, not_started: 0 }
  );
  const onboardingCompletionPct =
    users.length > 0 ? Math.round((onboardingStats.completed / users.length) * 100) : 0;

  const filteredUsers = users.filter((u) => {
    if (planFilter !== 'all' && u.planTier !== planFilter) return false;
    if (statusFilter !== 'all' && u.status !== statusFilter) return false;
    if (onboardingFilter !== 'all' && (u.onboardingStatus || 'not_started') !== onboardingFilter) {
      return false;
    }
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      if (!`${u.email} ${u.fullName} ${u.id} ${u.adminNotes}`.toLowerCase().includes(q)) {
        return false;
      }
    }
    return true;
  });

  const handleSaveControls = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inspection) return;
    setSavingControls(true);
    try {
      const parsedStorage = storageQuotaMb.trim() ? Number(storageQuotaMb.trim()) : null;
      const parsedApi = apiDailyLimit.trim() ? Number(apiDailyLimit.trim()) : null;
      if (parsedStorage !== null && (!Number.isFinite(parsedStorage) || parsedStorage < 1)) {
        onToast('Storage quota must be at least 1 MB.', 'error');
        setSavingControls(false);
        return;
      }
      if (parsedApi !== null && (!Number.isFinite(parsedApi) || parsedApi < 10)) {
        onToast('API daily limit must be at least 10 requests/day.', 'error');
        setSavingControls(false);
        return;
      }

      await adminApi.updateUserControls(elevationToken, inspection.user.id, {
        planTierOverride: planOverride,
        storageQuotaMb: parsedStorage,
        apiDailyLimit: parsedApi,
        adminNotes,
      });
      onToast(`Saved plan & quota overrides for ${inspection.user.email}.`, 'success');
      onRefreshUsers();
      const fresh = await adminApi.inspectUser(elevationToken, inspection.user.id);
      setInspection(fresh);
    } catch (err: any) {
      onToast(err?.message || 'Failed to save user overrides.', 'error');
    } finally {
      setSavingControls(false);
    }
  };

  const handleToggleSuspension = async (nextSuspended: boolean) => {
    if (!inspection) return;
    if (
      nextSuspended &&
      suspendConfirmEmail.trim().toLowerCase() !== inspection.user.email.toLowerCase()
    ) {
      onToast('Type the exact user email to confirm suspension.', 'error');
      return;
    }
    setSavingControls(true);
    try {
      await adminApi.updateUserControls(elevationToken, inspection.user.id, {
        suspended: nextSuspended,
        suspendedReason: nextSuspended ? suspendReason.trim() || 'Suspended by operator' : '',
      });
      setConfirmSuspendOpen(false);
      setSuspendConfirmEmail('');
      onToast(
        nextSuspended
          ? `Suspended account ${inspection.user.email}.`
          : `Reinstated account ${inspection.user.email}.`,
        'success'
      );
      onRefreshUsers();
      const fresh = await adminApi.inspectUser(elevationToken, inspection.user.id);
      setInspection(fresh);
    } catch (err: any) {
      onToast(err?.message || 'Failed to update suspension status.', 'error');
    } finally {
      setSavingControls(false);
    }
  };

  const handleRevokeSessions = async () => {
    if (!inspection) return;
    setRevokingSessions(true);
    try {
      await adminApi.revokeUserSessions(elevationToken, inspection.user.id);
      onToast(`All active sessions revoked for ${inspection.user.email}.`, 'success');
      const fresh = await adminApi.inspectUser(elevationToken, inspection.user.id);
      setInspection(fresh);
    } catch (err: any) {
      onToast(err?.message || 'Failed to revoke sessions.', 'error');
    } finally {
      setRevokingSessions(false);
    }
  };

  const handleVerifyEmailNow = async () => {
    if (!inspection) return;
    setVerifyingEmail(true);
    try {
      const res = await adminApi.verifyUserEmail(elevationToken, inspection.user.id);
      onToast(`Verified email address for ${res.email}.`, 'success');
      onRefreshUsers();
      const fresh = await adminApi.inspectUser(elevationToken, inspection.user.id);
      setInspection(fresh);
    } catch (err: any) {
      onToast(err?.message || 'Failed to verify email.', 'error');
    } finally {
      setVerifyingEmail(false);
    }
  };

  const handleChangeEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inspection) return;
    const trimmed = newEmailInput.trim().toLowerCase();
    if (!trimmed || !trimmed.includes('@')) {
      onToast('Enter a valid email address.', 'error');
      return;
    }
    if (trimmed === inspection.user.email.toLowerCase()) {
      onToast('New email matches the current email address.', 'error');
      return;
    }
    setSavingCredentials(true);
    try {
      const res = await adminApi.updateUserCredentials(elevationToken, inspection.user.id, {
        newEmail: trimmed,
        markEmailVerified,
      });
      const activeTok = res.refreshedElevationToken || elevationToken;
      if (res.refreshedElevationToken && res.refreshedElevationExpiresAt) {
        onElevationRefreshed?.(res.refreshedElevationToken, res.refreshedElevationExpiresAt);
      }
      onToast(`Updated account email to ${res.email}.`, 'success');
      onRefreshUsers();
      const fresh = await adminApi.inspectUser(activeTok, inspection.user.id);
      setInspection(fresh);
      setNewEmailInput(fresh.user.email);
    } catch (err: any) {
      onToast(err?.message || 'Failed to update email.', 'error');
    } finally {
      setSavingCredentials(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inspection) return;
    if (newPasswordInput.length < 8) {
      onToast('Password must be at least 8 characters long.', 'error');
      return;
    }
    if (newPasswordInput !== confirmPasswordInput) {
      onToast('Password confirmation does not match.', 'error');
      return;
    }
    setSavingCredentials(true);
    try {
      await adminApi.updateUserCredentials(elevationToken, inspection.user.id, {
        newPassword: newPasswordInput,
      });
      setNewPasswordInput('');
      setConfirmPasswordInput('');
      onToast(`Password updated for ${inspection.user.email}.`, 'success');
    } catch (err: any) {
      onToast(err?.message || 'Failed to update password.', 'error');
    } finally {
      setSavingCredentials(false);
    }
  };

  const handleToggleAdminRole = async (grantAdmin: boolean) => {
    if (!inspection) return;
    setTogglingAdminRole(true);
    try {
      await adminApi.setUserAdminRole(
        elevationToken,
        inspection.user.id,
        inspection.user.email,
        grantAdmin
      );
      onToast(
        grantAdmin
          ? `Granted full Admin Controls to ${inspection.user.email}.`
          : `Revoked Admin Controls from ${inspection.user.email}.`,
        'success'
      );
      onRefreshUsers();
      const fresh = await adminApi.inspectUser(elevationToken, inspection.user.id);
      setInspection(fresh);
    } catch (err: any) {
      onToast(err?.message || 'Failed to update admin role.', 'error');
    } finally {
      setTogglingAdminRole(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Onboarding Experience Coverage Strip (Click any tile to filter users) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
        {(
          [
            {
              id: 'completed' as const,
              label: 'Got Onboarding (Completed)',
              value: onboardingStats.completed,
              sub: `${onboardingCompletionPct}% of all users`,
              accent: 'text-emerald-600 dark:text-emerald-400',
              ring: 'border-emerald-500/60 bg-emerald-50/70 dark:bg-emerald-950/25',
            },
            {
              id: 'in_progress' as const,
              label: 'In Progress',
              value: onboardingStats.in_progress,
              sub: 'Started walkthrough',
              accent: 'text-indigo-600 dark:text-indigo-400',
              ring: 'border-indigo-500/60 bg-indigo-50/70 dark:bg-indigo-950/25',
            },
            {
              id: 'skipped' as const,
              label: 'Skipped Walkthrough',
              value: onboardingStats.skipped,
              sub: 'Dismissed early',
              accent: 'text-amber-600 dark:text-amber-400',
              ring: 'border-amber-500/60 bg-amber-50/70 dark:bg-amber-950/25',
            },
            {
              id: 'not_started' as const,
              label: 'Did Not Get Onboarding',
              value: onboardingStats.not_started,
              sub: 'Never seen tour yet',
              accent: 'text-slate-600 dark:text-neutral-300',
              ring: 'border-slate-400 dark:border-white/30 bg-slate-100/80 dark:bg-white/[0.06]',
            },
          ]
        ).map((card) => {
          const active = onboardingFilter === card.id;
          return (
            <button
              key={card.id}
              type="button"
              onClick={() => setOnboardingFilter(active ? 'all' : card.id)}
              className={`text-left rounded-xl border p-3 transition-all cursor-pointer ${
                active
                  ? card.ring
                  : 'border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#0d1018] hover:border-slate-300 dark:hover:border-white/[0.18]'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-slate-600 dark:text-neutral-400 truncate">
                  {card.label}
                </span>
                {active && (
                  <span className="text-[9.5px] font-mono uppercase text-indigo-600 dark:text-indigo-400 font-semibold">
                    Filtered
                  </span>
                )}
              </div>
              <div className={`text-xl font-mono font-bold tabular-nums mt-1 ${card.accent}`}>
                {card.value}
              </div>
              <div className="text-[10.5px] text-slate-500 dark:text-neutral-500 mt-0.5">
                {card.sub}
              </div>
            </button>
          );
        })}
      </div>

      {/* Filter & Search Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#0d1018] rounded-xl p-3 shadow-[0_1px_2px_rgba(15,23,42,0.03)] dark:shadow-none">
        <div className="relative flex-1 min-w-[220px] max-w-md">
          <Search className="w-3.5 h-3.5 text-slate-400 dark:text-neutral-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by email, name, user ID, or notes..."
            className="w-full h-9 pl-8 pr-3 rounded-xl bg-slate-50 dark:bg-[#090b10] border border-slate-200 dark:border-white/[0.1] text-xs text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-neutral-500 focus:outline-none focus:border-indigo-500"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <div className="inline-flex rounded-xl border border-slate-200 dark:border-white/[0.1] bg-slate-100/80 dark:bg-[#090b10] p-0.5 font-mono text-[11px]">
            {(['all', 'free', 'pro', 'team', 'developer'] as const).map((tier) => (
              <button
                key={tier}
                type="button"
                onClick={() => setPlanFilter(tier)}
                className={`px-2.5 py-1 rounded-lg uppercase cursor-pointer transition-colors ${
                  planFilter === tier
                    ? 'bg-indigo-600 text-white font-semibold'
                    : 'text-slate-600 dark:text-neutral-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {tier}
              </button>
            ))}
          </div>

          <div className="inline-flex rounded-xl border border-slate-200 dark:border-white/[0.1] bg-slate-100/80 dark:bg-[#090b10] p-0.5 font-mono text-[11px]">
            {(['all', 'active', 'suspended'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-2.5 py-1 rounded-lg uppercase cursor-pointer transition-colors ${
                  statusFilter === st
                    ? 'bg-slate-900 dark:bg-white text-white dark:text-neutral-950 font-semibold'
                    : 'text-slate-600 dark:text-neutral-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {st}
              </button>
            ))}
          </div>

          {onboardingFilter !== 'all' && (
            <button
              type="button"
              onClick={() => setOnboardingFilter('all')}
              className="px-2.5 py-1.5 rounded-xl border border-indigo-200 dark:border-indigo-500/30 bg-indigo-50 dark:bg-indigo-950/30 text-[11px] font-mono text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 cursor-pointer"
            >
              Onboarding: {onboardingFilter.replace('_', ' ')} ×
            </button>
          )}
        </div>
      </div>

      {/* High-Density User Table */}
      <div className="border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#0d1018] rounded-xl overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.03)] dark:shadow-none">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-white/[0.08] text-[11px] font-mono uppercase text-slate-500 dark:text-neutral-400 bg-slate-50/90 dark:bg-[#090b10]">
                <th className="py-2.5 px-4 font-medium">Account</th>
                <th className="py-2.5 px-4 font-medium">Plan</th>
                <th className="py-2.5 px-4 font-medium">Status</th>
                <th className="py-2.5 px-4 font-medium">Onboarding</th>
                <th className="py-2.5 px-4 font-medium text-right">Workspaces / Docs</th>
                <th className="py-2.5 px-4 font-medium text-right">Storage</th>
                <th className="py-2.5 px-4 font-medium text-right">30d Egress</th>
                <th className="py-2.5 px-4 font-medium text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/70 dark:divide-white/[0.06] text-xs">
              {loading && users.length === 0 ? (
                Array.from({ length: 5 }).map((_, i) => (
                  <tr key={i}>
                    <td colSpan={8} className="py-3 px-4">
                      <div className="h-5 bg-slate-100 dark:bg-white/[0.06] rounded animate-pulse" />
                    </td>
                  </tr>
                ))
              ) : filteredUsers.length === 0 ? (
                <tr>
                  <td
                    colSpan={8}
                    className="py-8 text-center text-slate-500 dark:text-neutral-400"
                  >
                    No matching accounts found for the current filters.
                  </td>
                </tr>
              ) : (
                filteredUsers.map((u) => {
                  const storageRatio =
                    u.storageQuotaBytes > 0
                      ? Math.min(100, (u.storageBytes / u.storageQuotaBytes) * 100)
                      : 0;
                  return (
                    <tr
                      key={u.id}
                      onClick={() => onSelectInspectUser(u.id)}
                      className={`hover:bg-slate-50/90 dark:hover:bg-white/[0.03] cursor-pointer transition-colors ${
                        selectedInspectUserId === u.id
                          ? 'bg-indigo-50/80 dark:bg-indigo-500/10'
                          : ''
                      }`}
                    >
                      <td className="py-2.5 px-4">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <div className="font-semibold text-slate-900 dark:text-white">
                            {u.email}
                          </div>
                          {u.isAdmin && (
                            <span className="text-[10px] font-mono font-bold uppercase text-indigo-600 dark:text-indigo-400">
                              · Admin
                            </span>
                          )}
                          {u.emailVerified ? (
                            <span
                              title="Email verified"
                              className="text-[10px] font-mono text-emerald-600 dark:text-emerald-400"
                            >
                              · ✓ verified
                            </span>
                          ) : (
                            <span
                              title="Email not yet verified"
                              className="text-[10px] font-mono text-amber-600 dark:text-amber-400"
                            >
                              · unverified
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] font-mono text-slate-500 dark:text-neutral-400">
                          {u.fullName} · {u.id.slice(0, 10)}
                        </div>
                      </td>
                      <td className="py-2.5 px-4">
                        <span className="text-[11px] font-mono font-semibold uppercase text-slate-700 dark:text-neutral-200">
                          {u.planTier}
                        </span>
                      </td>
                      <td className="py-2.5 px-4">
                        {u.status === 'suspended' ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-mono text-red-600 dark:text-red-400 font-medium">
                            <Ban className="w-3 h-3" /> Suspended
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[11px] font-mono text-emerald-600 dark:text-emerald-400 font-medium">
                            <CheckCircle2 className="w-3 h-3" /> Active
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-4">
                        {(u.onboardingStatus || 'not_started') === 'completed' ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-500/30 text-[10.5px] font-mono font-semibold text-emerald-700 dark:text-emerald-300">
                            ✓ Completed
                          </span>
                        ) : u.onboardingStatus === 'in_progress' ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-500/30 text-[10.5px] font-mono font-semibold text-indigo-700 dark:text-indigo-300">
                            In Progress ({u.onboardingStepReached || 1}/{u.onboardingTotalSteps || 6})
                          </span>
                        ) : u.onboardingStatus === 'skipped' ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-500/30 text-[10.5px] font-mono font-semibold text-amber-700 dark:text-amber-300">
                            Skipped ({u.onboardingStepReached || 1}/{u.onboardingTotalSteps || 6})
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 dark:bg-white/[0.05] border border-slate-200 dark:border-white/[0.08] text-[10.5px] font-mono text-slate-500 dark:text-neutral-400">
                            Not Started
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-4 font-mono tabular-nums text-right text-slate-800 dark:text-neutral-200">
                        {u.workspaceCount} / {u.documentCount}
                      </td>
                      <td className="py-2.5 px-4 font-mono tabular-nums text-right">
                        <div className="text-slate-800 dark:text-neutral-200">
                          {formatBytesCompact(u.storageBytes)}
                        </div>
                        <div className="text-[10px] text-slate-500 dark:text-neutral-500">
                          {storageRatio.toFixed(0)}% of {formatBytesCompact(u.storageQuotaBytes)}
                        </div>
                      </td>
                      <td className="py-2.5 px-4 font-mono tabular-nums text-right text-slate-600 dark:text-neutral-300">
                        {formatBytesCompact(u.egressBytes30d)}
                      </td>
                      <td className="py-2.5 px-4 text-right">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onSelectInspectUser(u.id);
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-white/[0.12] hover:border-indigo-500 bg-slate-50 dark:bg-[#090b10] text-[11px] font-medium text-slate-700 dark:text-neutral-200 hover:text-indigo-600 dark:hover:text-indigo-300 cursor-pointer transition-colors"
                        >
                          <Eye className="w-3 h-3" />
                          <span>Inspect</span>
                          <ArrowRight className="w-3 h-3" />
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Slide-Over Read-Only User Inspector & Control Drawer */}
      {selectedInspectUserId && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/45 dark:bg-black/65 backdrop-blur-[1px]"
          onClick={() => onSelectInspectUser(null)}
        >
          <div
            className="w-full max-w-2xl bg-[#f8f9fc] dark:bg-[#090b10] border-l border-slate-200 dark:border-white/[0.08] h-full flex flex-col overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Drawer Header */}
            <div className="px-5 py-4 border-b border-slate-200 dark:border-white/[0.08] flex items-center justify-between bg-white dark:bg-[#0d1018]">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <Shield className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                    {inspection?.user.email || 'Loading user...'}
                  </h3>
                  <span className="text-[10px] font-mono uppercase text-emerald-600 dark:text-emerald-400 shrink-0">
                    · Read-Only View
                  </span>
                </div>
                <p className="text-[11px] font-mono text-slate-500 dark:text-neutral-400 mt-0.5 truncate">
                  UID: {selectedInspectUserId}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onSelectInspectUser(null)}
                className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-white/[0.06] text-slate-500 dark:text-neutral-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {inspectLoading || !inspection ? (
              <div className="p-6 space-y-3">
                <div className="h-16 rounded-xl bg-slate-200/70 dark:bg-white/[0.06] animate-pulse" />
                <div className="h-44 rounded-xl bg-slate-200/70 dark:bg-white/[0.06] animate-pulse" />
              </div>
            ) : (
              <>
                {/* Sub-Navigation Tabs */}
                <div className="px-5 pt-3 border-b border-slate-200 dark:border-white/[0.08] flex items-center gap-4 text-xs bg-white dark:bg-[#0d1018] overflow-x-auto">
                  {(
                    [
                      ['controls', 'Plan & Quotas'],
                      ['credentials', 'Email & Password'],
                      ['workspaces', `Workspaces (${inspection.workspaces.length})`],
                      ['documents', `Documents (${inspection.documents.length})`],
                      ['keys', `API Keys (${inspection.canvasApiKeys.length})`],
                    ] as const
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setInspectTab(id)}
                      className={`pb-2.5 border-b-2 font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                        inspectTab === id
                          ? 'border-indigo-600 dark:border-indigo-500 text-slate-900 dark:text-white'
                          : 'border-transparent text-slate-500 dark:text-neutral-400 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                {/* Drawer Body */}
                <div className="flex-1 overflow-y-auto p-5 space-y-5">
                  {inspectTab === 'controls' && (
                    <>
                      {/* Live User Stats Summary */}
                      <div className="grid grid-cols-3 gap-2.5">
                        <div className="border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#0d1018] rounded-xl p-3">
                          <div className="text-[11px] text-slate-500 dark:text-neutral-400">
                            DB Storage
                          </div>
                          <div className="text-sm font-mono tabular-nums font-bold text-slate-900 dark:text-white mt-0.5">
                            {formatBytesCompact(inspection.user.storageBytes)}
                          </div>
                        </div>
                        <div className="border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#0d1018] rounded-xl p-3">
                          <div className="text-[11px] text-slate-500 dark:text-neutral-400">
                            30d Egress
                          </div>
                          <div className="text-sm font-mono tabular-nums font-bold text-emerald-600 dark:text-emerald-400 mt-0.5">
                            {formatBytesCompact(inspection.user.egressBytes30d)}
                          </div>
                        </div>
                        <div className="border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#0d1018] rounded-xl p-3">
                          <div className="text-[11px] text-slate-500 dark:text-neutral-400">
                            30d Requests
                          </div>
                          <div className="text-sm font-mono tabular-nums font-bold text-slate-900 dark:text-white mt-0.5">
                            {inspection.user.requests30d.toLocaleString()}
                          </div>
                        </div>
                      </div>

                      {/* Onboarding Experience Telemetry Card */}
                      <div className="border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#0d1018] rounded-xl p-3.5 flex items-center justify-between gap-3">
                        <div>
                          <div className="text-[11px] font-mono uppercase text-slate-500 dark:text-neutral-400">
                            Onboarding Experience
                          </div>
                          <div className="text-xs font-semibold text-slate-900 dark:text-white mt-0.5">
                            {(inspection.user.onboardingStatus || 'not_started') === 'completed'
                              ? 'Completed full spotlight walkthrough'
                              : inspection.user.onboardingStatus === 'in_progress'
                              ? `In progress (reached step ${inspection.user.onboardingStepReached}/${inspection.user.onboardingTotalSteps})`
                              : inspection.user.onboardingStatus === 'skipped'
                              ? `Skipped at step ${inspection.user.onboardingStepReached}/${inspection.user.onboardingTotalSteps}`
                              : 'Has not received onboarding yet'}
                          </div>
                          {inspection.user.onboardingCompletedAt && (
                            <div className="text-[10.5px] font-mono text-slate-500 dark:text-neutral-400 mt-0.5">
                              Completed {new Date(inspection.user.onboardingCompletedAt).toLocaleString()}
                            </div>
                          )}
                        </div>
                        <span
                          className={`px-2.5 py-1 rounded-lg text-[10.5px] font-mono font-semibold uppercase shrink-0 ${
                            (inspection.user.onboardingStatus || 'not_started') === 'completed'
                              ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30'
                              : inspection.user.onboardingStatus === 'skipped'
                              ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-500/30'
                              : inspection.user.onboardingStatus === 'in_progress'
                              ? 'bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-500/30'
                              : 'bg-slate-100 dark:bg-white/[0.05] text-slate-600 dark:text-neutral-400 border border-slate-200 dark:border-white/[0.08]'
                          }`}
                        >
                          {(inspection.user.onboardingStatus || 'not_started').replace('_', ' ')}
                        </span>
                      </div>

                      {/* Plan & Quota Overrides Form */}
                      <form
                        onSubmit={handleSaveControls}
                        className="border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#0d1018] rounded-xl p-4 space-y-4"
                      >
                        <div className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-neutral-200">
                          Plan Tier &amp; Quota Overrides
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                          <div>
                            <label className="block text-[11px] font-medium text-slate-500 dark:text-neutral-400 mb-1">
                              Plan Tier Override
                            </label>
                            <select
                              value={planOverride}
                              onChange={(e) => setPlanOverride(e.target.value as PlanTier)}
                              className="w-full h-9 px-2.5 rounded-xl bg-slate-50 dark:bg-[#090b10] border border-slate-200 dark:border-white/[0.1] text-xs text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500"
                            >
                              <option value="free">Free</option>
                              <option value="pro">Pro</option>
                              <option value="team">Team</option>
                              <option value="developer">Developer</option>
                            </select>
                          </div>

                          <div>
                            <label className="block text-[11px] font-medium text-slate-500 dark:text-neutral-400 mb-1">
                              Custom Storage (MB)
                            </label>
                            <input
                              type="number"
                              min={1}
                              max={10240}
                              value={storageQuotaMb}
                              onChange={(e) => setStorageQuotaMb(e.target.value)}
                              placeholder="Plan default"
                              className="w-full h-9 px-2.5 rounded-xl bg-slate-50 dark:bg-[#090b10] border border-slate-200 dark:border-white/[0.1] text-xs font-mono text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-neutral-600 focus:outline-none focus:border-indigo-500"
                            />
                          </div>

                          <div>
                            <label className="block text-[11px] font-medium text-slate-500 dark:text-neutral-400 mb-1">
                              API Daily Limit
                            </label>
                            <input
                              type="number"
                              min={10}
                              max={500000}
                              value={apiDailyLimit}
                              onChange={(e) => setApiDailyLimit(e.target.value)}
                              placeholder="Plan default"
                              className="w-full h-9 px-2.5 rounded-xl bg-slate-50 dark:bg-[#090b10] border border-slate-200 dark:border-white/[0.1] text-xs font-mono text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-neutral-600 focus:outline-none focus:border-indigo-500"
                            />
                          </div>
                        </div>

                        <div>
                          <label className="block text-[11px] font-medium text-slate-500 dark:text-neutral-400 mb-1">
                            Internal Operator Notes
                          </label>
                          <textarea
                            rows={2}
                            value={adminNotes}
                            onChange={(e) => setAdminNotes(e.target.value)}
                            placeholder="Support ticket context, billing exception notes..."
                            className="w-full p-2.5 rounded-xl bg-slate-50 dark:bg-[#090b10] border border-slate-200 dark:border-white/[0.1] text-xs text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-neutral-600 focus:outline-none focus:border-indigo-500"
                          />
                        </div>

                        <div className="flex justify-end">
                          <button
                            type="submit"
                            disabled={savingControls}
                            className="h-9 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-xs font-semibold text-white cursor-pointer"
                          >
                            {savingControls ? 'Saving...' : 'Save Overrides'}
                          </button>
                        </div>
                      </form>

                      {/* Security & Destructive Actions */}
                      <div className="border border-red-200 dark:border-red-900/50 bg-red-50/70 dark:bg-red-950/15 rounded-xl p-4 space-y-3">
                        <div className="text-xs font-bold uppercase tracking-wider text-red-700 dark:text-red-300 flex items-center gap-1.5">
                          <AlertTriangle className="w-3.5 h-3.5" />
                          Security &amp; Account Access Controls
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-3 py-2 border-b border-red-200/80 dark:border-red-900/30">
                          <div>
                            <div className="text-xs font-semibold text-slate-900 dark:text-neutral-200">
                              Force Revoke All Active Sessions
                            </div>
                            <div className="text-[11px] text-slate-600 dark:text-neutral-400">
                              Immediately signs out all browser and mobile tokens for this user.
                            </div>
                          </div>
                          <button
                            type="button"
                            disabled={revokingSessions}
                            onClick={handleRevokeSessions}
                            className="h-8 px-3 rounded-lg border border-amber-300 dark:border-amber-500/40 bg-amber-50 dark:bg-amber-500/10 hover:bg-amber-100 dark:hover:bg-amber-500/20 text-xs font-semibold text-amber-800 dark:text-amber-200 inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <LogOut className="w-3.5 h-3.5" />
                            {revokingSessions ? 'Revoking...' : 'Revoke Sessions'}
                          </button>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                          <div>
                            <div className="text-xs font-semibold text-slate-900 dark:text-neutral-200">
                              {inspection.user.status === 'suspended'
                                ? 'Reinstate Suspended Account'
                                : 'Suspend Account Access'}
                            </div>
                            <div className="text-[11px] text-slate-600 dark:text-neutral-400">
                              {inspection.user.status === 'suspended'
                                ? `Currently suspended${
                                    inspection.user.suspendedReason
                                      ? `: ${inspection.user.suspendedReason}`
                                      : '.'
                                  }`
                                : 'Blocks API access and workspace sync while preserving data intact.'}
                            </div>
                          </div>
                          {inspection.user.status === 'suspended' ? (
                            <button
                              type="button"
                              disabled={savingControls}
                              onClick={() => handleToggleSuspension(false)}
                              className="h-8 px-3.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white cursor-pointer"
                            >
                              Reinstate Account
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled={inspection.user.isAdmin}
                              onClick={() => setConfirmSuspendOpen(true)}
                              className="h-8 px-3.5 rounded-lg bg-red-600 hover:bg-red-500 disabled:opacity-40 text-xs font-semibold text-white cursor-pointer"
                            >
                              Suspend Account
                            </button>
                          )}
                        </div>

                        {confirmSuspendOpen && (
                          <div className="mt-3 p-3.5 rounded-xl border border-red-300 dark:border-red-500/40 bg-white dark:bg-[#090b10] space-y-2.5">
                            <div className="text-xs text-red-700 dark:text-red-300 font-semibold">
                              Confirm suspension for{' '}
                              <span className="font-mono">{inspection.user.email}</span>
                            </div>
                            <input
                              type="text"
                              value={suspendReason}
                              onChange={(e) => setSuspendReason(e.target.value)}
                              placeholder="Reason shown to user (optional)"
                              className="w-full h-9 px-2.5 rounded-lg bg-slate-50 dark:bg-[#0d1018] border border-slate-200 dark:border-white/[0.1] text-xs text-slate-900 dark:text-white"
                            />
                            <input
                              type="text"
                              value={suspendConfirmEmail}
                              onChange={(e) => setSuspendConfirmEmail(e.target.value)}
                              placeholder={`Type "${inspection.user.email}" to confirm`}
                              className="w-full h-9 px-2.5 rounded-lg bg-slate-50 dark:bg-[#0d1018] border border-red-300 dark:border-red-500/50 text-xs font-mono text-slate-900 dark:text-white"
                            />
                            <div className="flex justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => {
                                  setConfirmSuspendOpen(false);
                                  setSuspendConfirmEmail('');
                                }}
                                className="h-8 px-3 rounded-lg border border-slate-200 dark:border-white/[0.12] text-xs text-slate-600 dark:text-neutral-300 cursor-pointer"
                              >
                                Cancel
                              </button>
                              <button
                                type="button"
                                disabled={savingControls}
                                onClick={() => handleToggleSuspension(true)}
                                className="h-8 px-3 rounded-lg bg-red-600 hover:bg-red-500 text-xs font-semibold text-white cursor-pointer"
                              >
                                Confirm Suspend
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    </>
                  )}

                  {inspectTab === 'credentials' && (
                    <div className="space-y-4">
                      {/* 1. Email Verification Status & One-Click Verify */}
                      <div className="border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#0d1018] rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
                        <div className="space-y-1">
                          <div className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-neutral-200 flex items-center gap-1.5">
                            <MailCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                            Email Verification Status
                          </div>
                          <div className="text-xs text-slate-500 dark:text-neutral-400">
                            {inspection.user.emailVerified ? (
                              <span className="text-emerald-600 dark:text-emerald-400 font-mono">
                                Verified
                                {inspection.user.emailConfirmedAt
                                  ? ` on ${new Date(
                                      inspection.user.emailConfirmedAt
                                    ).toLocaleString()}`
                                  : ''}
                              </span>
                            ) : (
                              <span className="text-amber-700 dark:text-amber-300 font-mono">
                                Unverified — user has not confirmed email yet
                              </span>
                            )}
                          </div>
                          {inspection.user.authProviders.length > 0 && (
                            <div className="text-[11px] font-mono text-slate-500 dark:text-neutral-500">
                              Providers: {inspection.user.authProviders.join(', ')}
                            </div>
                          )}
                        </div>

                        <button
                          type="button"
                          disabled={verifyingEmail}
                          onClick={handleVerifyEmailNow}
                          className="h-9 px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-xs font-semibold text-white cursor-pointer"
                        >
                          {verifyingEmail
                            ? 'Verifying...'
                            : inspection.user.emailVerified
                            ? 'Re-Confirm Email'
                            : 'Verify Email Now'}
                        </button>
                      </div>

                      {/* 2. Change Account Email */}
                      <form
                        onSubmit={handleChangeEmail}
                        className="border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#0d1018] rounded-xl p-4 space-y-3"
                      >
                        <div className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-neutral-200">
                          Change Account Email Address
                        </div>
                        <div>
                          <label className="block text-[11px] font-medium text-slate-500 dark:text-neutral-400 mb-1">
                            New Email Address
                          </label>
                          <input
                            type="email"
                            required
                            value={newEmailInput}
                            onChange={(e) => setNewEmailInput(e.target.value)}
                            placeholder="new-email@yourdomain.com"
                            className="w-full h-9 px-3 rounded-xl bg-slate-50 dark:bg-[#090b10] border border-slate-200 dark:border-white/[0.1] text-xs font-mono text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500"
                          />
                        </div>
                        <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-neutral-300 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={markEmailVerified}
                            onChange={(e) => setMarkEmailVerified(e.target.checked)}
                          />
                          <span>Immediately mark new email as verified (skip inbox link)</span>
                        </label>
                        {inspection.user.isAdmin && (
                          <p className="text-[11px] text-indigo-600 dark:text-indigo-300">
                            Admin safeguard: changing an administrator&apos;s email automatically
                            transfers full Admin Ops privileges to the new address.
                          </p>
                        )}
                        <div className="flex justify-end">
                          <button
                            type="submit"
                            disabled={savingCredentials}
                            className="h-9 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-xs font-semibold text-white cursor-pointer"
                          >
                            {savingCredentials ? 'Updating...' : 'Update Email'}
                          </button>
                        </div>
                      </form>

                      {/* 3. Set / Change Account Password */}
                      <form
                        onSubmit={handleChangePassword}
                        className="border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#0d1018] rounded-xl p-4 space-y-3"
                      >
                        <div className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-neutral-200 flex items-center gap-1.5">
                          <Lock className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                          Set or Change Account Password
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className="block text-[11px] font-medium text-slate-500 dark:text-neutral-400 mb-1">
                              New Password (min 8 characters)
                            </label>
                            <div className="relative">
                              <input
                                type={showPassword ? 'text' : 'password'}
                                required
                                minLength={8}
                                autoComplete="new-password"
                                value={newPasswordInput}
                                onChange={(e) => setNewPasswordInput(e.target.value)}
                                placeholder="Enter new password"
                                className="w-full h-9 pl-3 pr-8 rounded-xl bg-slate-50 dark:bg-[#090b10] border border-slate-200 dark:border-white/[0.1] text-xs text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500"
                              />
                              <button
                                type="button"
                                onClick={() => setShowPassword((prev) => !prev)}
                                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 dark:text-neutral-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
                                aria-label="Toggle password visibility"
                              >
                                {showPassword ? (
                                  <EyeOff className="w-3.5 h-3.5" />
                                ) : (
                                  <Eye className="w-3.5 h-3.5" />
                                )}
                              </button>
                            </div>
                          </div>
                          <div>
                            <label className="block text-[11px] font-medium text-slate-500 dark:text-neutral-400 mb-1">
                              Confirm New Password
                            </label>
                            <input
                              type={showPassword ? 'text' : 'password'}
                              required
                              minLength={8}
                              autoComplete="new-password"
                              value={confirmPasswordInput}
                              onChange={(e) => setConfirmPasswordInput(e.target.value)}
                              placeholder="Re-enter new password"
                              className="w-full h-9 px-3 rounded-xl bg-slate-50 dark:bg-[#090b10] border border-slate-200 dark:border-white/[0.1] text-xs text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500"
                            />
                          </div>
                        </div>
                        <div className="flex justify-end">
                          <button
                            type="submit"
                            disabled={savingCredentials}
                            className="h-9 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-xs font-semibold text-white cursor-pointer"
                          >
                            {savingCredentials ? 'Updating...' : 'Update Password'}
                          </button>
                        </div>
                      </form>

                      {/* 4. Operator Admin Access Toggle */}
                      <div className="border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#0d1018] rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <div className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-neutral-200 flex items-center gap-1.5">
                            <ShieldCheck className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                            Admin Operations Console Privileges
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-neutral-400 mt-0.5">
                            {inspection.user.isAdmin
                              ? 'This account currently has full Admin Operations Console access.'
                              : 'Standard user account without admin portal access.'}
                          </div>
                        </div>
                        {inspection.user.isPrimaryOwner ? (
                          <span className="text-[11px] font-mono font-semibold text-emerald-700 dark:text-emerald-400">
                            Primary Owner (Locked)
                          </span>
                        ) : inspection.user.isAdmin ? (
                          <button
                            type="button"
                            disabled={togglingAdminRole}
                            onClick={() => handleToggleAdminRole(false)}
                            className="h-8 px-3 rounded-lg border border-red-200 dark:border-red-500/40 bg-red-50 dark:bg-red-950/30 hover:bg-red-100 dark:hover:bg-red-950/60 text-xs font-medium text-red-700 dark:text-red-300 cursor-pointer"
                          >
                            Revoke Admin Role
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={togglingAdminRole}
                            onClick={() => handleToggleAdminRole(true)}
                            className="h-8 px-3.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-xs font-semibold text-white cursor-pointer"
                          >
                            Grant Full Admin Controls
                          </button>
                        )}
                      </div>
                    </div>
                  )}

                  {inspectTab === 'workspaces' && (
                    <div className="border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#0d1018] rounded-xl divide-y divide-slate-200/70 dark:divide-white/[0.06]">
                      {inspection.workspaces.length === 0 ? (
                        <div className="p-6 text-center text-xs text-slate-500 dark:text-neutral-400">
                          No cloud workspaces recorded for this account.
                        </div>
                      ) : (
                        inspection.workspaces.map((ws) => (
                          <div
                            key={ws.id}
                            className="px-4 py-3 flex items-center justify-between text-xs"
                          >
                            <div className="flex items-center gap-2.5">
                              <Folder className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                              <div>
                                <div className="font-semibold text-slate-900 dark:text-white">
                                  {ws.name}
                                </div>
                                <div className="text-[11px] text-slate-500 dark:text-neutral-500 font-mono">
                                  {ws.id}
                                </div>
                              </div>
                            </div>
                            <span className="font-mono tabular-nums text-slate-600 dark:text-neutral-300">
                              {ws.documentCount} docs
                            </span>
                          </div>
                        ))
                      )}
                    </div>
                  )}

                  {inspectTab === 'documents' && (
                    <div className="border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#0d1018] rounded-xl overflow-hidden">
                      {inspection.documents.length === 0 ? (
                        <div className="p-6 text-center text-xs text-slate-500 dark:text-neutral-400">
                          No cloud documents stored for this user.
                        </div>
                      ) : (
                        <table className="w-full text-left border-collapse">
                          <thead>
                            <tr className="border-b border-slate-200 dark:border-white/[0.08] text-[11px] font-mono uppercase text-slate-500 dark:text-neutral-400 bg-slate-50/90 dark:bg-[#090b10]">
                              <th className="py-2 px-3">Title</th>
                              <th className="py-2 px-3 text-right">Blocks</th>
                              <th className="py-2 px-3 text-right">Size</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-200/70 dark:divide-white/[0.06] text-xs">
                            {inspection.documents.map((doc) => (
                              <tr key={doc.id}>
                                <td className="py-2 px-3">
                                  <div className="flex items-center gap-2 text-slate-800 dark:text-neutral-200">
                                    <FileText className="w-3.5 h-3.5 text-slate-400 dark:text-neutral-500 shrink-0" />
                                    <span className="truncate max-w-[280px]">{doc.title}</span>
                                    {doc.isTrashed && (
                                      <span className="text-[10px] font-mono text-amber-600 dark:text-amber-400">
                                        [Trash]
                                      </span>
                                    )}
                                  </div>
                                </td>
                                <td className="py-2 px-3 font-mono tabular-nums text-right text-slate-500 dark:text-neutral-400">
                                  {doc.blockCount}
                                </td>
                                <td className="py-2 px-3 font-mono tabular-nums text-right text-slate-700 dark:text-neutral-300">
                                  {formatBytesCompact(doc.sizeBytes)}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      )}
                    </div>
                  )}

                  {inspectTab === 'keys' && (
                    <div className="border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#0d1018] rounded-xl divide-y divide-slate-200/70 dark:divide-white/[0.06]">
                      {inspection.canvasApiKeys.length === 0 ? (
                        <div className="p-6 text-center text-xs text-slate-500 dark:text-neutral-400">
                          This user has not issued any Canvas Embed API keys.
                        </div>
                      ) : (
                        inspection.canvasApiKeys.map((k) => (
                          <div
                            key={k.id}
                            className="px-4 py-3 flex items-center justify-between text-xs"
                          >
                            <div className="flex items-center gap-2.5">
                              <KeyRound className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                              <div>
                                <div className="font-semibold text-slate-900 dark:text-white">
                                  {k.name}
                                </div>
                                <div className="text-[11px] font-mono text-slate-500 dark:text-neutral-400">
                                  {k.maskedKey} · {k.requestCount.toLocaleString()} calls
                                </div>
                              </div>
                            </div>
                            <span
                              className={`text-[11px] font-mono font-semibold uppercase ${
                                k.status === 'active'
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : 'text-red-600 dark:text-red-400'
                              }`}
                            >
                              {k.status}
                            </span>
                          </div>
                        ))
                      )}
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
