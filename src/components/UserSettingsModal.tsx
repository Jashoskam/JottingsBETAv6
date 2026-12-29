import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  X,
  Search,
  BookOpen,
  Sparkles,
  UserCircle,
  FolderKanban,
  BarChart3,
  Cloud,
  ShieldCheck,
  Download,
  Trash2,
  UserPlus,
  Check,
  AlertCircle,
  Plus,
  ArrowLeftRight,
  Sliders,
  Cookie,
  HardDrive,
  Edit3,
  Code2,
  Lock,
  MailCheck,
  Eye,
  EyeOff,
  RefreshCw,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import { JotDocument, PlanTier, UnisonUser, Workspace } from '../types';
import {
  WorkspaceMember,
  UsageSummaryData,
  SaasProfile,
  LegalVerificationStatus,
  fetchWorkspaceMembers,
  inviteWorkspaceMember,
  updateWorkspaceMemberRole,
  removeWorkspaceMember,
  fetchUsageSummary,
  fetchUserProfile,
  updateUserProfile,
  getSupabaseAuthHeaders,
  fetchLegalStatus,
  recordLegalConsent,
  exportPersonalDataBundle,
  deleteAccountAndData,
  formatBytesCompact,
  getPlanStorageLimitBytes,
  isDeveloperAccount,
  SUPABASE_TOTAL_QUOTA_BYTES,
  USER_POOL_SHARE_PCT,
  getMissingCloudTables,
  supabase,
  ensureSupabaseInitialized,
} from '../lib/supabase';
import type { LegalDocumentId } from '../data/unisonLegalDocs';
import { DeveloperUsageProfilePanel } from './DeveloperUsageProfilePanel';
import type { ApiDocsSectionId } from './ApiDocumentationModal';
import { validateEmailAddress, validateStrongPassword } from '../utils/credentialSecurity';

export type UserSettingsTab = 'profile' | 'workspaces' | 'usage' | 'developer' | 'apps' | 'legal';

interface UserSettingsModalProps {
  isOpen: boolean;
  initialTab?: UserSettingsTab;
  onClose: () => void;
  user: UnisonUser;
  userPlan: PlanTier;
  workspaces: Workspace[];
  activeWorkspaceId: string;
  onSelectWorkspace: (wsId: string) => void;
  onCreateWorkspace: (name: string) => void;
  onRenameWorkspace?: (wsId: string, newName: string) => void;
  onDeleteWorkspace?: (wsId: string) => void;
  documents: JotDocument[];
  storageUsedBytes: number;
  storageLimitBytes: number;
  usageSummary?: UsageSummaryData | null;
  onRefreshUsage?: () => void;
  onUpdateUserLocal: (updates: Partial<UnisonUser>) => void;
  onOpenPlanModal: () => void;
  onOpenEditorSettings: () => void;
  onOpenApiDocs?: (section?: ApiDocsSectionId) => void;
  onOpenLegalPortal: (docId?: LegalDocumentId) => void;
  onAccountDeleted: () => Promise<void>;
  onOpenAiChat: () => void;
  onOpenHotkeys: () => void;
  onOpenAdminConsole?: (module?: 'overview' | 'users') => void;
  onShowToast: (msg: string) => void;
}

const TAB_META: { id: UserSettingsTab; label: string; icon: React.ReactNode }[] = [
  { id: 'profile', label: 'Profile', icon: <UserCircle className="w-3.5 h-3.5" /> },
  { id: 'workspaces', label: 'Workspaces', icon: <FolderKanban className="w-3.5 h-3.5" /> },
  { id: 'usage', label: 'Usage & Space', icon: <BarChart3 className="w-3.5 h-3.5" /> },
  { id: 'developer', label: 'Canvas API', icon: <Code2 className="w-3.5 h-3.5" /> },
  { id: 'apps', label: 'Connected Apps', icon: <Cloud className="w-3.5 h-3.5" /> },
  { id: 'legal', label: 'Legal & Privacy', icon: <ShieldCheck className="w-3.5 h-3.5" /> },
];

export const UserSettingsModal: React.FC<UserSettingsModalProps> = ({
  isOpen,
  initialTab = 'profile',
  onClose,
  user,
  userPlan,
  workspaces,
  activeWorkspaceId,
  onSelectWorkspace,
  onCreateWorkspace,
  onRenameWorkspace,
  onDeleteWorkspace,
  documents,
  storageUsedBytes,
  storageLimitBytes,
  usageSummary,
  onRefreshUsage,
  onUpdateUserLocal,
  onOpenPlanModal,
  onOpenEditorSettings,
  onOpenApiDocs,
  onOpenLegalPortal,
  onAccountDeleted,
  onOpenAiChat,
  onOpenHotkeys,
  onOpenAdminConsole,
  onShowToast,
}) => {
  const [activeTab, setActiveTab] = useState<UserSettingsTab>(initialTab);
  const [searchQuery, setSearchQuery] = useState('');

  // Profile State
  const [profile, setProfile] = useState<SaasProfile | null>(null);
  const [editingField, setEditingField] = useState<'name' | 'avatar' | 'email' | 'password' | null>(null);
  const [fullNameInput, setFullNameInput] = useState(user.name || '');
  const [avatarUrlInput, setAvatarUrlInput] = useState(user.avatarUrl || '');
  const [savingProfile, setSavingProfile] = useState(false);

  // Email Verification, Change Email & Change Password State
  const [emailVerified, setEmailVerified] = useState<boolean | null>(null);
  const [pendingNewEmail, setPendingNewEmail] = useState<string | null>(null);
  const [hasPasswordIdentity, setHasPasswordIdentity] = useState<boolean>(true);
  const [verifyingEmail, setVerifyingEmail] = useState(false);
  const [refreshingAuthStatus, setRefreshingAuthStatus] = useState(false);

  // Standard Change Email Form State
  const [emailCurrentPasswordInput, setEmailCurrentPasswordInput] = useState('');
  const [newEmailInput, setNewEmailInput] = useState('');
  const [confirmNewEmailInput, setConfirmNewEmailInput] = useState('');
  const [showEmailCurrentPassword, setShowEmailCurrentPassword] = useState(false);

  // Standard Change Password Form State
  const [currentPasswordInput, setCurrentPasswordInput] = useState('');
  const [newPasswordInput, setNewPasswordInput] = useState('');
  const [confirmPasswordInput, setConfirmPasswordInput] = useState('');
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [revokeOtherSessions, setRevokeOtherSessions] = useState(true);

  const [savingCredentials, setSavingCredentials] = useState(false);
  const [credError, setCredError] = useState<string | null>(null);
  const [credSuccess, setCredSuccess] = useState<string | null>(null);

  // Workspaces & Team State
  const [newWorkspaceName, setNewWorkspaceName] = useState('');
  const [editingWorkspaceId, setEditingWorkspaceId] = useState<string | null>(null);
  const [editingWorkspaceName, setEditingWorkspaceName] = useState('');
  const [members, setMembers] = useState<WorkspaceMember[]>([]);
  const [loadingMembers, setLoadingMembers] = useState(false);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<'admin' | 'editor' | 'viewer'>('editor');
  const [inviting, setInviting] = useState(false);
  const [teamError, setTeamError] = useState<string | null>(null);

  // Usage State
  const [localUsage, setLocalUsage] = useState<UsageSummaryData | null>(usageSummary || null);
  const [loadingUsage, setLoadingUsage] = useState(false);
  const [exportingFormat, setExportingFormat] = useState<'csv' | 'json' | null>(null);

  // Legal & GDPR State
  const [legalStatus, setLegalStatus] = useState<LegalVerificationStatus | null>(null);
  const [savingLegal, setSavingLegal] = useState(false);
  const [exportingGdpr, setExportingGdpr] = useState(false);
  const [showErasureForm, setShowErasureForm] = useState(false);
  const [erasureEmail, setErasureEmail] = useState('');
  const [erasurePhrase, setErasurePhrase] = useState('');
  const [erasingAccount, setErasingAccount] = useState(false);
  const [erasureError, setErasureError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setActiveTab(initialTab);
      setSearchQuery('');
      setEditingField(null);
    }
  }, [isOpen, initialTab]);

  useEffect(() => {
    if (usageSummary) {
      setLocalUsage(usageSummary);
    }
  }, [usageSummary]);

  const activeWorkspace =
    workspaces.find((w) => w.id === activeWorkspaceId) || workspaces[0];

  const loadProfile = useCallback(async () => {
    try {
      const headers = await getSupabaseAuthHeaders();
      const res = await fetch('/api/profile', { headers });
      if (res.ok) {
        const json = await res.json();
        if (json.profile) {
          setProfile(json.profile);
          setFullNameInput(json.profile.full_name || user.name || '');
          setAvatarUrlInput(json.profile.avatar_url || user.avatarUrl || '');
          return;
        }
      }
      const fallback = await fetchUserProfile(user.id);
      if (fallback) {
        setProfile(fallback);
        setFullNameInput(fallback.full_name || user.name || '');
        setAvatarUrlInput(fallback.avatar_url || user.avatarUrl || '');
      }
    } catch {}
  }, [user.id, user.name, user.avatarUrl]);

  const loadUsage = useCallback(async () => {
    setLoadingUsage(true);
    try {
      const data = await fetchUsageSummary();
      if (data) setLocalUsage(data);
    } finally {
      setLoadingUsage(false);
    }
  }, []);

  const loadMembers = useCallback(async () => {
    if (!activeWorkspace?.id) {
      setMembers([]);
      return;
    }
    setLoadingMembers(true);
    try {
      const list = await fetchWorkspaceMembers(activeWorkspace.id);
      setMembers(list);
    } finally {
      setLoadingMembers(false);
    }
  }, [activeWorkspace?.id]);

  const loadLegal = useCallback(async () => {
    const status = await fetchLegalStatus();
    if (status) setLegalStatus(status);
  }, []);

  const loadAuthStatus = useCallback(async () => {
    setRefreshingAuthStatus(true);
    try {
      const headers = await getSupabaseAuthHeaders();
      const res = await fetch('/api/profile/auth-status', { headers });
      if (res.ok) {
        const json = await res.json();
        setEmailVerified(Boolean(json.emailVerified));
        setPendingNewEmail(json.pendingNewEmail || null);
        setHasPasswordIdentity(json.hasPasswordIdentity !== false);
        if (json.email && json.email !== user.email) {
          onUpdateUserLocal({ email: json.email });
        }
        return;
      }
      await ensureSupabaseInitialized();
      if (supabase) {
        const { data } = await supabase.auth.getUser();
        setEmailVerified(Boolean(data?.user?.email_confirmed_at));
        setPendingNewEmail(data?.user?.new_email || null);
      }
    } catch {
      // ignore offline check
    } finally {
      setRefreshingAuthStatus(false);
    }
  }, [onUpdateUserLocal, user.email]);

  useEffect(() => {
    if (!isOpen) return;
    setEmailCurrentPasswordInput('');
    setNewEmailInput('');
    setConfirmNewEmailInput('');
    setCurrentPasswordInput('');
    setNewPasswordInput('');
    setConfirmPasswordInput('');
    setCredError(null);
    setCredSuccess(null);
    loadProfile();
    loadAuthStatus();
    loadUsage();
    loadLegal();
  }, [isOpen, user.email, loadProfile, loadAuthStatus, loadUsage, loadLegal]);

  useEffect(() => {
    if (!isOpen) return;
    loadMembers();
  }, [isOpen, loadMembers]);

  useEffect(() => {
    if (!isOpen) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [isOpen, onClose]);

  const isDevUser = isDeveloperAccount(user.email) || Boolean(localUsage?.isDeveloper);
  const effectiveLimitBytes =
    localUsage?.storageLimitBytes ||
    storageLimitBytes ||
    getPlanStorageLimitBytes(userPlan, user.email);
  const effectiveUsedBytes = Math.max(
    storageUsedBytes,
    localUsage?.storageUsedBytes ?? 0
  );
  const usedPercent = effectiveLimitBytes === 0 ? 0 : Math.min(
    100,
    Math.round((effectiveUsedBytes / Math.max(1, effectiveLimitBytes)) * 100)
  );
  const remainingBytes = Math.max(0, effectiveLimitBytes - effectiveUsedBytes);

  const chartData = useMemo(
    () => [
      { metric: 'Documents', count: localUsage?.documentsCount ?? documents.length },
      { metric: 'Workspaces', count: localUsage?.workspacesCount ?? workspaces.length },
      { metric: 'AI Runs', count: localUsage?.aiRunsThisMonth ?? 0 },
      { metric: 'Code Runs', count: localUsage?.codeRunsThisMonth ?? 0 },
      { metric: 'Members', count: localUsage?.teamMembersCount ?? members.length + 1 },
    ],
    [localUsage, documents.length, workspaces.length, members.length]
  );

  const liveEmailValidation = useMemo(
    () => (newEmailInput.trim() ? validateEmailAddress(newEmailInput, user.email) : null),
    [newEmailInput, user.email]
  );

  const livePasswordValidation = useMemo(
    () =>
      validateStrongPassword(newPasswordInput, {
        currentPassword: hasPasswordIdentity ? currentPasswordInput : undefined,
        currentEmail: user.email,
      }),
    [newPasswordInput, currentPasswordInput, hasPasswordIdentity, user.email]
  );

  if (!isOpen) return null;

  const handleSaveProfile = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setSavingProfile(true);
    try {
      const updates = {
        full_name: fullNameInput.trim(),
        avatar_url: avatarUrlInput.trim(),
      };
      const headers = await getSupabaseAuthHeaders();
      const res = await fetch('/api/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify(updates),
      });
      if (res.ok) {
        const json = await res.json();
        if (json.profile) setProfile(json.profile);
        onUpdateUserLocal({
          name: updates.full_name || user.name,
          avatarUrl: updates.avatar_url || undefined,
        });
        setEditingField(null);
        onShowToast('Profile updated & synced to Supabase.');
        return;
      }

      const ok = await updateUserProfile(user.id, updates);
      if (ok) {
        onUpdateUserLocal({
          name: updates.full_name || user.name,
          avatarUrl: updates.avatar_url || undefined,
        });
        setEditingField(null);
        onShowToast('Profile saved.');
      } else {
        onShowToast('Unable to save profile right now.');
      }
    } finally {
      setSavingProfile(false);
    }
  };

  const handleVerifyOwnEmail = async () => {
    setCredError(null);
    setCredSuccess(null);
    setVerifyingEmail(true);
    try {
      const headers = await getSupabaseAuthHeaders();
      const res = await fetch('/api/profile/verify-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setCredError(json.error || 'Could not send verification email right now.');
        return;
      }
      if (json.emailVerified) {
        setEmailVerified(true);
      }
      if (json.pendingNewEmail) {
        setPendingNewEmail(json.pendingNewEmail);
      }
      const msg = json.message || 'Verification link sent. Check your inbox.';
      setCredSuccess(msg);
      onShowToast(msg);
    } catch (err: any) {
      setCredError(err?.message || 'Verification failed.');
    } finally {
      setVerifyingEmail(false);
    }
  };

  const handleChangeOwnEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    setCredError(null);
    setCredSuccess(null);

    if (hasPasswordIdentity && !emailCurrentPasswordInput) {
      setCredError('Enter your current password to verify your identity.');
      return;
    }

    const emailCheck = validateEmailAddress(newEmailInput, user.email);
    if (!emailCheck.valid) {
      setCredError(emailCheck.error || 'Enter a valid new email address.');
      return;
    }

    const confirmed = confirmNewEmailInput.trim().toLowerCase();
    if (confirmed !== emailCheck.normalized) {
      setCredError('Confirm New Email does not match the new email address.');
      return;
    }

    setSavingCredentials(true);
    try {
      const headers = await getSupabaseAuthHeaders();
      const res = await fetch('/api/profile/credentials', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({
          currentPassword: hasPasswordIdentity ? emailCurrentPasswordInput : undefined,
          newEmail: emailCheck.normalized,
          confirmNewEmail: confirmed,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setCredError(json.error || 'Failed to initiate email change.');
        return;
      }

      setPendingNewEmail(json.pendingNewEmail || emailCheck.normalized);
      setEmailCurrentPasswordInput('');
      setNewEmailInput('');
      setConfirmNewEmailInput('');
      setEditingField(null);
      const msg =
        json.message ||
        `Confirmation link sent to ${emailCheck.normalized}. Verify it from your inbox to complete the email change.`;
      setCredSuccess(msg);
      onShowToast(msg);
    } catch (err: any) {
      setCredError(err?.message || 'Failed to initiate email change.');
    } finally {
      setSavingCredentials(false);
    }
  };

  const handleChangeOwnPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setCredError(null);
    setCredSuccess(null);

    if (hasPasswordIdentity && !currentPasswordInput) {
      setCredError('Enter your current password before setting a new password.');
      return;
    }

    const pwdCheck = validateStrongPassword(newPasswordInput, {
      currentPassword: hasPasswordIdentity ? currentPasswordInput : undefined,
      currentEmail: user.email,
    });
    if (!pwdCheck.valid) {
      setCredError(pwdCheck.error || 'New password does not meet security requirements.');
      return;
    }

    if (newPasswordInput !== confirmPasswordInput) {
      setCredError('New password confirmation does not match.');
      return;
    }

    setSavingCredentials(true);
    try {
      const headers = await getSupabaseAuthHeaders();
      const res = await fetch('/api/profile/credentials', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({
          currentPassword: hasPasswordIdentity ? currentPasswordInput : undefined,
          newPassword: newPasswordInput,
          confirmNewPassword: confirmPasswordInput,
          revokeOtherSessions,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setCredError(json.error || 'Failed to update password.');
        return;
      }

      setCurrentPasswordInput('');
      setNewPasswordInput('');
      setConfirmPasswordInput('');
      setEditingField(null);
      const msg = json.message || 'Account password updated securely.';
      setCredSuccess(msg);
      onShowToast(msg);
    } catch (err: any) {
      setCredError(err?.message || 'Failed to update password.');
    } finally {
      setSavingCredentials(false);
    }
  };

  const handleInviteSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setTeamError(null);
    const trimmed = inviteEmail.trim().toLowerCase();
    if (!trimmed || !trimmed.includes('@')) {
      setTeamError('Enter a valid teammate email address.');
      return;
    }
    if (!activeWorkspace?.id) return;
    setInviting(true);
    try {
      const result = await inviteWorkspaceMember(activeWorkspace.id, trimmed, inviteRole);
      if (result.error) {
        setTeamError(result.error);
        return;
      }
      if (result.member) {
        setMembers((prev) => [result.member!, ...prev]);
        setInviteEmail('');
        onShowToast(`Invited ${trimmed} as ${inviteRole}`);
        onRefreshUsage?.();
      }
    } finally {
      setInviting(false);
    }
  };

  const handleRoleChange = async (memberId: string, role: 'admin' | 'editor' | 'viewer') => {
    if (!activeWorkspace?.id) return;
    const prev = members;
    setMembers((curr) => curr.map((m) => (m.id === memberId ? { ...m, role } : m)));
    const ok = await updateWorkspaceMemberRole(activeWorkspace.id, memberId, role);
    if (ok) {
      onShowToast(`Updated teammate role to ${role}`);
    } else {
      setMembers(prev);
      onShowToast('Could not update member role.');
    }
  };

  const handleRemoveMember = async (memberId: string, email: string) => {
    if (!activeWorkspace?.id) return;
    const prev = members;
    setMembers((curr) => curr.filter((m) => m.id !== memberId));
    const ok = await removeWorkspaceMember(activeWorkspace.id, memberId);
    if (ok) {
      onShowToast(`Removed ${email} from workspace`);
    } else {
      setMembers(prev);
      onShowToast('Failed to remove teammate.');
    }
  };

  const handleExportUsage = async (format: 'csv' | 'json') => {
    setExportingFormat(format);
    try {
      const headers = await getSupabaseAuthHeaders();
      const res = await fetch(`/api/usage/export?format=${format}`, { headers });
      if (!res.ok) {
        const fallback = JSON.stringify(
          {
            exportedAt: new Date().toISOString(),
            planTier: userPlan,
            storageUsedBytes: effectiveUsedBytes,
            storageLimitBytes: effectiveLimitBytes,
            totalDocuments: documents.length,
            totalWorkspaces: workspaces.length,
          },
          null,
          2
        );
        const blob = new Blob([fallback], { type: 'application/json;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `unison-usage-report.${format === 'csv' ? 'json' : format}`;
        link.click();
        URL.revokeObjectURL(url);
        onShowToast('Exported local usage summary.');
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `unison-usage-report.${format}`;
      link.click();
      URL.revokeObjectURL(url);
      onShowToast(`Exported usage report (${format.toUpperCase()})`);
    } finally {
      setExportingFormat(null);
    }
  };

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const matchesFilter = (text: string) =>
    !normalizedQuery || text.toLowerCase().includes(normalizedQuery);

  const activeTabLabel =
    TAB_META.find((t) => t.id === activeTab)?.label || 'Profile';

  const monthlyLimit =
    localUsage?.monthlyLimit ?? (userPlan === 'free' ? 5 : null);

  return (
    <div
      className="fixed inset-0 z-[115] bg-black/80 backdrop-blur-md flex items-center justify-center p-2 sm:p-6 select-none"
      onClick={onClose}
    >
      <div
        className="w-full max-w-5xl h-[90vh] max-h-[820px] bg-[#06070a] border border-white/[0.08] rounded-2xl shadow-[0_24px_80px_rgba(0,0,0,0.75)] flex flex-col md:flex-row overflow-hidden text-neutral-100"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Minimalist Left Navigation Rail (Desktop) */}
        <aside className="hidden md:flex w-60 shrink-0 flex-col bg-[#0a0b0f] border-r border-white/[0.06] p-4">
          <div className="px-2 pt-1 pb-3 flex items-center justify-between">
            <span className="text-[13px] font-semibold tracking-tight text-neutral-100">
              Settings
            </span>
            <span className="text-[11px] text-neutral-500 font-mono">
              {userPlan === 'free' ? 'Free' : userPlan === 'pro' ? 'Pro' : 'Team'}
            </span>
          </div>

          {/* Subtle Filter Input */}
          <div className="relative mb-4">
            <Search className="w-3.5 h-3.5 text-neutral-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter..."
              className="w-full pl-8 pr-2.5 py-1.5 rounded-lg bg-white/[0.03] border border-white/[0.07] text-xs text-neutral-200 placeholder-neutral-500 focus:outline-none focus:border-white/20 transition-colors"
            />
          </div>

          {/* Primary Vertical Navigation */}
          <nav className="flex-1 space-y-0.5 overflow-y-auto no-scrollbar">
            {TAB_META.map((tab) => {
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`w-full px-2.5 py-2 rounded-lg text-[13px] flex items-center gap-2.5 transition-colors whitespace-nowrap cursor-pointer ${
                    isActive
                      ? 'bg-white/[0.07] text-white font-medium'
                      : 'text-neutral-400 hover:text-neutral-200 hover:bg-white/[0.03]'
                  }`}
                >
                  <span className={isActive ? 'text-white' : 'text-neutral-500'}>
                    {tab.icon}
                  </span>
                  <span className="truncate">{tab.label}</span>
                </button>
              );
            })}
          </nav>

          {/* Quiet Storage Footnote & Quick Utilities */}
          <div className="pt-4 mt-4 border-t border-white/[0.06] space-y-3">
            <div className="px-1 space-y-1.5">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-neutral-400">Storage</span>
                <span className="font-mono tabular-nums text-neutral-300">
                  {usedPercent}%
                </span>
              </div>
              <div className="w-full h-1 rounded-full bg-white/[0.06] overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${
                    usedPercent >= 90
                      ? 'bg-rose-400'
                      : usedPercent >= 70
                      ? 'bg-amber-400'
                      : 'bg-neutral-200'
                  }`}
                  style={{ width: `${Math.max(3, usedPercent)}%` }}
                />
              </div>
              <div className="flex items-center justify-between text-[11px] text-neutral-500">
                <span className="font-mono tabular-nums">
                  {effectiveLimitBytes === 0 ? formatBytesCompact(effectiveUsedBytes) + ' on device' : formatBytesCompact(effectiveUsedBytes) + ' / ' + formatBytesCompact(effectiveLimitBytes)}
                </span>
                <button
                  type="button"
                  onClick={onOpenPlanModal}
                  className="text-neutral-300 hover:text-white transition-colors cursor-pointer"
                >
                  {userPlan === 'free' ? 'Upgrade' : 'Plan'}
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between px-1 pt-1 border-t border-white/[0.05] text-xs text-neutral-500">
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenHotkeys();
                }}
                className="inline-flex items-center gap-1.5 hover:text-neutral-200 transition-colors cursor-pointer"
              >
                <BookOpen className="w-3.5 h-3.5" />
                <span>Docs</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenAiChat();
                }}
                className="inline-flex items-center gap-1.5 hover:text-neutral-200 transition-colors cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Ask AI</span>
              </button>
            </div>
          </div>
        </aside>

        {/* Right Main Settings Viewport */}
        <div className="flex-1 min-w-0 flex flex-col overflow-hidden bg-[#06070a]">
          {/* Minimalist Top Bar (Breadcrumb + Single Close Action) */}
          <div className="h-13 px-5 sm:px-8 border-b border-white/[0.06] flex items-center justify-between gap-4 shrink-0">
            <div className="flex items-center gap-2 text-xs text-neutral-500 min-w-0">
              <span>Settings</span>
              <span aria-hidden="true">/</span>
              <span className="text-neutral-100 font-medium truncate">{activeTabLabel}</span>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs text-neutral-400 hover:text-white hover:bg-white/[0.05] transition-colors cursor-pointer whitespace-nowrap shrink-0"
              title="Back to Editor (Esc)"
            >
              <span>Close</span>
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Mobile Horizontal Navigation Strip */}
          <div className="md:hidden px-4 py-2 border-b border-white/[0.06] bg-[#0a0b0f] flex items-center gap-1 overflow-x-auto no-scrollbar shrink-0">
            {TAB_META.map((tab) => {
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    isActive
                      ? 'bg-white/[0.08] text-white font-medium'
                      : 'text-neutral-400 hover:text-neutral-200'
                  }`}
                >
                  {tab.icon}
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          {/* Scrollable Content Canvas */}
          <div className="flex-1 overflow-y-auto custom-scrollbar">
            <div className="max-w-3xl mx-auto px-5 sm:px-10 py-7 sm:py-9 space-y-8">
              {/* TAB 1: PROFILE */}
              {activeTab === 'profile' && (
                <div className="space-y-6">
                  <div>
                    <h2 className="text-lg font-semibold tracking-tight text-white">Profile</h2>
                    <p className="text-xs text-neutral-500 mt-1">
                      Identity, authentication credentials, and workspace preferences.
                    </p>
                  </div>

                  {(credError || credSuccess) && (
                    <div
                      className={`px-3.5 py-2.5 rounded-lg border text-xs flex items-center justify-between gap-2 ${
                        credError
                          ? 'border-rose-500/30 bg-rose-950/20 text-rose-200'
                          : 'border-emerald-500/30 bg-emerald-950/20 text-emerald-200'
                      }`}
                    >
                      <span>{credError || credSuccess}</span>
                      <button
                        type="button"
                        onClick={() => {
                          setCredError(null);
                          setCredSuccess(null);
                        }}
                        className="text-current opacity-70 hover:opacity-100 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}

                  <div className="divide-y divide-white/[0.06] border-t border-white/[0.06]">
                    {matchesFilter('E-Mail Address email verify change unison id') && (
                      <div className="py-5 flex flex-col gap-3.5">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                          <div className="min-w-0">
                            <div className="text-sm font-medium text-neutral-100">Email address</div>
                            <div className="flex flex-wrap items-center gap-1.5 text-xs text-neutral-400 mt-1">
                              <span className="font-mono text-neutral-300">{user.email}</span>
                              {emailVerified === true && (
                                <>
                                  <span aria-hidden="true" className="text-neutral-600">·</span>
                                  <span className="inline-flex items-center gap-1 text-emerald-400">
                                    <Check className="w-3 h-3" />
                                    Verified
                                  </span>
                                </>
                              )}
                              {emailVerified === false && (
                                <>
                                  <span aria-hidden="true" className="text-neutral-600">·</span>
                                  <span className="text-amber-400">Unverified</span>
                                </>
                              )}
                              {user.unisonId && (
                                <>
                                  <span aria-hidden="true" className="text-neutral-600">·</span>
                                  <span className="font-mono text-neutral-500">{user.unisonId}</span>
                                </>
                              )}
                            </div>
                          </div>
                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                            {emailVerified !== true && (
                              <button
                                type="button"
                                disabled={verifyingEmail}
                                onClick={handleVerifyOwnEmail}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white text-neutral-950 hover:bg-neutral-200 disabled:opacity-50 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap"
                              >
                                <MailCheck className="w-3.5 h-3.5" />
                                <span>{verifyingEmail ? 'Sending...' : 'Verify email'}</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                setCredError(null);
                                setEmailCurrentPasswordInput('');
                                setNewEmailInput('');
                                setConfirmNewEmailInput('');
                                setEditingField(editingField === 'email' ? null : 'email');
                              }}
                              className="px-3 py-1.5 rounded-lg border border-white/[0.09] hover:bg-white/[0.05] text-xs font-medium text-neutral-200 transition-colors cursor-pointer whitespace-nowrap"
                            >
                              {editingField === 'email' ? 'Cancel' : 'Change'}
                            </button>
                          </div>
                        </div>

                        {pendingNewEmail && (
                          <div className="rounded-lg bg-amber-950/20 border border-amber-500/25 px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                            <div className="text-amber-200">
                              <span className="font-medium">Pending verification:</span>{' '}
                              <span className="font-mono">{pendingNewEmail}</span>
                              <div className="text-[11px] text-amber-300/75 mt-0.5">
                                Open your inbox and confirm the link. Your current email stays active until verified.
                              </div>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <button
                                type="button"
                                disabled={verifyingEmail}
                                onClick={handleVerifyOwnEmail}
                                className="px-2.5 py-1 rounded-md bg-white text-neutral-950 hover:bg-neutral-200 text-[11px] font-medium cursor-pointer disabled:opacity-50"
                              >
                                {verifyingEmail ? 'Sending...' : 'Resend'}
                              </button>
                              <button
                                type="button"
                                disabled={refreshingAuthStatus}
                                onClick={loadAuthStatus}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-white/[0.1] hover:bg-white/[0.05] text-neutral-200 text-[11px] font-medium cursor-pointer disabled:opacity-50"
                              >
                                <RefreshCw className={`w-3 h-3 ${refreshingAuthStatus ? 'animate-spin' : ''}`} />
                                <span>Refresh</span>
                              </button>
                            </div>
                          </div>
                        )}

                        {editingField === 'email' && (
                          <form
                            onSubmit={handleChangeOwnEmail}
                            className="rounded-xl bg-white/[0.02] border border-white/[0.07] p-4 space-y-3.5 max-w-xl"
                          >
                            <p className="text-[11px] text-neutral-400 leading-relaxed">
                              {hasPasswordIdentity
                                ? 'Confirm your current password, verify the new email domain, and click the confirmation link sent to your inbox.'
                                : 'Enter and confirm your new email address. We validate the domain and send a confirmation link.'}
                            </p>

                            {hasPasswordIdentity && (
                              <div>
                                <label className="block text-[11px] font-medium text-neutral-400 mb-1.5">
                                  Current password
                                </label>
                                <div className="relative">
                                  <input
                                    type={showEmailCurrentPassword ? 'text' : 'password'}
                                    required
                                    autoComplete="current-password"
                                    value={emailCurrentPasswordInput}
                                    onChange={(e) => setEmailCurrentPasswordInput(e.target.value)}
                                    placeholder="Enter your current password"
                                    className="w-full pl-3 pr-9 py-2 rounded-lg bg-[#06070a] border border-white/[0.1] text-xs text-white placeholder-neutral-600 focus:outline-none focus:border-white/30"
                                  />
                                  <button
                                    type="button"
                                    onClick={() => setShowEmailCurrentPassword((v) => !v)}
                                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-neutral-500 hover:text-neutral-200 cursor-pointer"
                                    aria-label="Toggle current password visibility"
                                  >
                                    {showEmailCurrentPassword ? (
                                      <EyeOff className="w-3.5 h-3.5" />
                                    ) : (
                                      <Eye className="w-3.5 h-3.5" />
                                    )}
                                  </button>
                                </div>
                              </div>
                            )}

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                              <div>
                                <label className="block text-[11px] font-medium text-neutral-400 mb-1.5">
                                  New email
                                </label>
                                <input
                                  type="email"
                                  required
                                  autoComplete="email"
                                  value={newEmailInput}
                                  onChange={(e) => setNewEmailInput(e.target.value)}
                                  placeholder="name@domain.com"
                                  className="w-full px-3 py-2 rounded-lg bg-[#06070a] border border-white/[0.1] text-xs font-mono text-white placeholder-neutral-600 focus:outline-none focus:border-white/30"
                                />
                              </div>
                              <div>
                                <label className="block text-[11px] font-medium text-neutral-400 mb-1.5">
                                  Confirm new email
                                </label>
                                <input
                                  type="email"
                                  required
                                  autoComplete="off"
                                  value={confirmNewEmailInput}
                                  onChange={(e) => setConfirmNewEmailInput(e.target.value)}
                                  placeholder="Re-enter new email"
                                  className="w-full px-3 py-2 rounded-lg bg-[#06070a] border border-white/[0.1] text-xs font-mono text-white placeholder-neutral-600 focus:outline-none focus:border-white/30"
                                />
                              </div>
                            </div>

                            {liveEmailValidation?.typoSuggestion && (
                              <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-amber-950/25 border border-amber-500/25 text-[11px] text-amber-200">
                                <span>
                                  Did you mean{' '}
                                  <span className="font-mono font-medium">
                                    {liveEmailValidation.typoSuggestion}
                                  </span>
                                  ?
                                </span>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setNewEmailInput(liveEmailValidation.typoSuggestion!);
                                    setConfirmNewEmailInput(liveEmailValidation.typoSuggestion!);
                                  }}
                                  className="px-2 py-0.5 rounded bg-white text-neutral-950 font-medium cursor-pointer"
                                >
                                  Use this
                                </button>
                              </div>
                            )}

                            {liveEmailValidation && !liveEmailValidation.valid && (
                              <div className="text-[11px] text-rose-400">{liveEmailValidation.error}</div>
                            )}

                            {confirmNewEmailInput.trim().length > 0 &&
                              confirmNewEmailInput.trim().toLowerCase() !==
                                newEmailInput.trim().toLowerCase() && (
                                <div className="text-[11px] text-rose-400">
                                  Email confirmation does not match.
                                </div>
                              )}

                            <div className="flex items-center justify-end gap-2 pt-1">
                              <button
                                type="button"
                                onClick={() => setEditingField(null)}
                                className="px-3 py-1.5 rounded-lg text-xs text-neutral-400 hover:text-white cursor-pointer"
                              >
                                Cancel
                              </button>
                              <button
                                type="submit"
                                disabled={
                                  savingCredentials ||
                                  (hasPasswordIdentity && !emailCurrentPasswordInput) ||
                                  !liveEmailValidation?.valid ||
                                  confirmNewEmailInput.trim().toLowerCase() !==
                                    newEmailInput.trim().toLowerCase()
                                }
                                className="px-3.5 py-1.5 rounded-lg bg-white hover:bg-neutral-200 text-neutral-950 text-xs font-medium cursor-pointer disabled:opacity-40"
                              >
                                {savingCredentials ? 'Sending...' : 'Send verification link'}
                              </button>
                            </div>
                          </form>
                        )}
                      </div>
                    )}

                    {matchesFilter('Password Security Login Credentials Change Password') && (
                      <div className="py-5 flex flex-col gap-3.5">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                          <div>
                            <div className="text-sm font-medium text-neutral-100">Password</div>
                            <div className="text-xs text-neutral-500 mt-0.5">
                              Verify your current password and rotate to a strong passphrase.
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              setCredError(null);
                              setCurrentPasswordInput('');
                              setNewPasswordInput('');
                              setConfirmPasswordInput('');
                              setEditingField(editingField === 'password' ? null : 'password');
                            }}
                            className="px-3 py-1.5 rounded-lg border border-white/[0.09] hover:bg-white/[0.05] text-xs font-medium text-neutral-200 transition-colors cursor-pointer w-fit whitespace-nowrap"
                          >
                            {editingField === 'password' ? 'Cancel' : 'Change'}
                          </button>
                        </div>

                        {editingField === 'password' && (
                          <form
                            onSubmit={handleChangeOwnPassword}
                            className="rounded-xl bg-white/[0.02] border border-white/[0.07] p-4 space-y-3.5 max-w-xl"
                          >
                            {hasPasswordIdentity ? (
                              <div>
                                <label className="block text-[11px] font-medium text-neutral-400 mb-1.5">
                                  Current password
                                </label>
                                <div className="relative">
                                  <input
                                    type={showCurrentPassword ? 'text' : 'password'}
                                    required
                                    autoComplete="current-password"
                                    value={currentPasswordInput}
                                    onChange={(e) => setCurrentPasswordInput(e.target.value)}
                                    placeholder="Enter existing password"
                                    className="w-full pl-3 pr-9 py-2 rounded-lg bg-[#06070a] border border-white/[0.1] text-xs text-white placeholder-neutral-600 focus:outline-none focus:border-white/30"
                                  />
                                  <button
                                    type="button"
                                    onClick={() => setShowCurrentPassword((p) => !p)}
                                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-neutral-500 hover:text-neutral-200 cursor-pointer"
                                    aria-label="Toggle current password visibility"
                                  >
                                    {showCurrentPassword ? (
                                      <EyeOff className="w-3.5 h-3.5" />
                                    ) : (
                                      <Eye className="w-3.5 h-3.5" />
                                    )}
                                  </button>
                                </div>
                              </div>
                            ) : (
                              <div className="text-[11px] text-neutral-300 bg-white/[0.03] border border-white/[0.08] rounded-lg px-3 py-2">
                                Your account uses social sign-in. Adding a password enables direct email sign-in.
                              </div>
                            )}

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                              <div>
                                <label className="block text-[11px] font-medium text-neutral-400 mb-1.5">
                                  New password
                                </label>
                                <div className="relative">
                                  <input
                                    type={showNewPassword ? 'text' : 'password'}
                                    required
                                    minLength={8}
                                    autoComplete="new-password"
                                    value={newPasswordInput}
                                    onChange={(e) => setNewPasswordInput(e.target.value)}
                                    placeholder="Create a strong password"
                                    className="w-full pl-3 pr-9 py-2 rounded-lg bg-[#06070a] border border-white/[0.1] text-xs text-white placeholder-neutral-600 focus:outline-none focus:border-white/30"
                                  />
                                  <button
                                    type="button"
                                    onClick={() => setShowNewPassword((p) => !p)}
                                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-neutral-500 hover:text-neutral-200 cursor-pointer"
                                    aria-label="Toggle new password visibility"
                                  >
                                    {showNewPassword ? (
                                      <EyeOff className="w-3.5 h-3.5" />
                                    ) : (
                                      <Eye className="w-3.5 h-3.5" />
                                    )}
                                  </button>
                                </div>
                              </div>
                              <div>
                                <label className="block text-[11px] font-medium text-neutral-400 mb-1.5">
                                  Confirm new password
                                </label>
                                <input
                                  type={showNewPassword ? 'text' : 'password'}
                                  required
                                  minLength={8}
                                  autoComplete="new-password"
                                  value={confirmPasswordInput}
                                  onChange={(e) => setConfirmPasswordInput(e.target.value)}
                                  placeholder="Re-enter new password"
                                  className="w-full px-3 py-2 rounded-lg bg-[#06070a] border border-white/[0.1] text-xs text-white placeholder-neutral-600 focus:outline-none focus:border-white/30"
                                />
                              </div>
                            </div>

                            <div className="pt-1 space-y-2.5">
                              <div className="flex items-center justify-between text-[11px]">
                                <span className="text-neutral-500">Strength</span>
                                <span
                                  className={`font-medium ${
                                    livePasswordValidation.score >= 4
                                      ? 'text-emerald-400'
                                      : livePasswordValidation.score === 3
                                      ? 'text-sky-400'
                                      : livePasswordValidation.score === 2
                                      ? 'text-amber-400'
                                      : 'text-neutral-400'
                                  }`}
                                >
                                  {newPasswordInput ? livePasswordValidation.strengthLabel : 'Waiting for input'}
                                </span>
                              </div>
                              <div className="grid grid-cols-4 gap-1.5">
                                {[1, 2, 3, 4].map((seg) => (
                                  <div
                                    key={seg}
                                    className={`h-1 rounded-full transition-colors ${
                                      newPasswordInput && livePasswordValidation.score >= seg
                                        ? livePasswordValidation.score >= 4
                                          ? 'bg-emerald-400'
                                          : livePasswordValidation.score === 3
                                          ? 'bg-sky-400'
                                          : livePasswordValidation.score === 2
                                          ? 'bg-amber-400'
                                          : 'bg-rose-400'
                                        : 'bg-white/[0.08]'
                                    }`}
                                  />
                                ))}
                              </div>
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1 pt-0.5">
                                {livePasswordValidation.rules.map((rule) => (
                                  <div
                                    key={rule.id}
                                    className={`flex items-center gap-1.5 text-[11px] ${
                                      newPasswordInput
                                        ? rule.passed
                                          ? 'text-neutral-200'
                                          : 'text-neutral-500'
                                        : 'text-neutral-600'
                                    }`}
                                  >
                                    <Check
                                      className={`w-3 h-3 shrink-0 ${
                                        newPasswordInput && rule.passed
                                          ? 'text-emerald-400'
                                          : 'text-neutral-700'
                                      }`}
                                    />
                                    <span>{rule.label}</span>
                                  </div>
                                ))}
                                <div
                                  className={`flex items-center gap-1.5 text-[11px] ${
                                    confirmPasswordInput
                                      ? newPasswordInput === confirmPasswordInput
                                        ? 'text-neutral-200'
                                        : 'text-rose-400'
                                      : 'text-neutral-600'
                                  }`}
                                >
                                  <Check
                                    className={`w-3 h-3 shrink-0 ${
                                      confirmPasswordInput && newPasswordInput === confirmPasswordInput
                                        ? 'text-emerald-400'
                                        : 'text-neutral-700'
                                    }`}
                                  />
                                  <span>Passwords match</span>
                                </div>
                              </div>
                            </div>

                            <label className="flex items-center gap-2 text-xs text-neutral-400 cursor-pointer select-none pt-1">
                              <input
                                type="checkbox"
                                checked={revokeOtherSessions}
                                onChange={(e) => setRevokeOtherSessions(e.target.checked)}
                                className="rounded border-white/20 bg-black text-white focus:ring-0"
                              />
                              <span>Sign out all other active devices</span>
                            </label>

                            <div className="flex items-center justify-end gap-2 pt-1">
                              <button
                                type="button"
                                onClick={() => setEditingField(null)}
                                className="px-3 py-1.5 rounded-lg text-xs text-neutral-400 hover:text-white cursor-pointer"
                              >
                                Cancel
                              </button>
                              <button
                                type="submit"
                                disabled={
                                  savingCredentials ||
                                  (hasPasswordIdentity && !currentPasswordInput) ||
                                  !livePasswordValidation.valid ||
                                  newPasswordInput !== confirmPasswordInput
                                }
                                className="px-3.5 py-1.5 rounded-lg bg-white hover:bg-neutral-200 text-neutral-950 text-xs font-medium cursor-pointer disabled:opacity-40"
                              >
                                {savingCredentials ? 'Updating...' : 'Update password'}
                              </button>
                            </div>
                          </form>
                        )}
                      </div>
                    )}

                    {isDevUser && onOpenAdminConsole && matchesFilter('Admin Ops Console Users Quotas Dashboard Control Plane') && (
                      <div className="py-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div>
                          <div className="text-sm font-medium text-neutral-100">
                            Admin Console
                          </div>
                          <div className="text-xs text-neutral-500 mt-0.5">
                            Manage users, quota overrides, egress telemetry, and platform controls.
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              onClose();
                              onOpenAdminConsole('users');
                            }}
                            className="px-3 py-1.5 rounded-lg bg-white hover:bg-neutral-200 text-neutral-950 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap"
                          >
                            Users &amp; Quotas
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              onClose();
                              onOpenAdminConsole('overview');
                            }}
                            className="px-3 py-1.5 rounded-lg border border-white/[0.09] hover:bg-white/[0.05] text-xs font-medium text-neutral-200 transition-colors cursor-pointer whitespace-nowrap"
                          >
                            Overview
                          </button>
                        </div>
                      </div>
                    )}

                    {matchesFilter('Given Name display name full name') && (
                      <div className="py-5 flex flex-col gap-3">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                          <div>
                            <div className="text-sm font-medium text-neutral-100">Display name</div>
                            <div className="text-xs text-neutral-500 mt-0.5">
                              {profile?.full_name || user.name || 'Not set'}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              setEditingField(editingField === 'name' ? null : 'name')
                            }
                            className="px-3 py-1.5 rounded-lg border border-white/[0.09] hover:bg-white/[0.05] text-xs font-medium text-neutral-200 transition-colors cursor-pointer w-fit whitespace-nowrap"
                          >
                            {editingField === 'name' ? 'Cancel' : 'Edit'}
                          </button>
                        </div>
                        {editingField === 'name' && (
                          <form
                            onSubmit={handleSaveProfile}
                            className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-1 max-w-md"
                          >
                            <input
                              type="text"
                              value={fullNameInput}
                              onChange={(e) => setFullNameInput(e.target.value)}
                              placeholder="Your full name"
                              className="flex-1 px-3 py-2 rounded-lg bg-white/[0.03] border border-white/[0.1] text-xs text-white focus:outline-none focus:border-white/30"
                            />
                            <button
                              type="submit"
                              disabled={savingProfile}
                              className="px-3.5 py-2 rounded-lg bg-white hover:bg-neutral-200 text-neutral-950 text-xs font-medium cursor-pointer disabled:opacity-50 whitespace-nowrap"
                            >
                              {savingProfile ? 'Saving...' : 'Save'}
                            </button>
                          </form>
                        )}
                      </div>
                    )}

                    {matchesFilter('Profile Picture Avatar Logo') && (
                      <div className="py-5 flex flex-col gap-3">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="w-9 h-9 rounded-full bg-white/[0.04] border border-white/[0.09] flex items-center justify-center overflow-hidden shrink-0">
                              {avatarUrlInput ? (
                                <img
                                  src={avatarUrlInput}
                                  alt="Profile avatar"
                                  className="w-full h-full object-cover"
                                />
                              ) : (
                                <img
                                  src="/assets/aistudio/jottinglabs-monogram-white.png"
                                  alt="JottingLabs Monogram"
                                  className="w-5 h-5 object-contain opacity-90"
                                />
                              )}
                            </div>
                            <div className="min-w-0">
                              <div className="text-sm font-medium text-neutral-100">Avatar</div>
                              <div className="text-xs text-neutral-500 mt-0.5 truncate max-w-md">
                                {avatarUrlInput || 'Default monogram emblem'}
                              </div>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              setEditingField(editingField === 'avatar' ? null : 'avatar')
                            }
                            className="px-3 py-1.5 rounded-lg border border-white/[0.09] hover:bg-white/[0.05] text-xs font-medium text-neutral-200 transition-colors cursor-pointer w-fit whitespace-nowrap shrink-0"
                          >
                            {editingField === 'avatar' ? 'Cancel' : 'Change'}
                          </button>
                        </div>
                        {editingField === 'avatar' && (
                          <form
                            onSubmit={handleSaveProfile}
                            className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-1 max-w-md"
                          >
                            <input
                              type="url"
                              value={avatarUrlInput}
                              onChange={(e) => setAvatarUrlInput(e.target.value)}
                              placeholder="https://example.com/avatar.png"
                              className="flex-1 px-3 py-2 rounded-lg bg-white/[0.03] border border-white/[0.1] text-xs text-white focus:outline-none focus:border-white/30"
                            />
                            <button
                              type="submit"
                              disabled={savingProfile}
                              className="px-3.5 py-2 rounded-lg bg-white hover:bg-neutral-200 text-neutral-950 text-xs font-medium cursor-pointer disabled:opacity-50 whitespace-nowrap"
                            >
                              {savingProfile ? 'Saving...' : 'Save'}
                            </button>
                          </form>
                        )}
                      </div>
                    )}

                    {matchesFilter('Current Plan Subscription tier free pro team') && (
                      <div className="py-5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div>
                          <div className="text-sm font-medium text-neutral-100">Plan</div>
                          <div className="text-xs text-neutral-500 mt-0.5">
                            {isDevUser
                              ? 'Developer Max · 500 MB capacity · Unlimited documents'
                              : userPlan === 'free'
                              ? 'Free · device storage only'
                              : userPlan === 'pro'
                              ? 'Pro · ₹799/month · Unlimited vaults · 15 MB storage'
                              : 'Team · ₹1,599/month · 5 seats · 30 MB storage'}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={onOpenPlanModal}
                          className="px-3 py-1.5 rounded-lg border border-white/[0.09] hover:bg-white/[0.05] text-xs font-medium text-neutral-200 transition-colors cursor-pointer w-fit whitespace-nowrap"
                        >
                          Manage plan
                        </button>
                      </div>
                    )}

                    {matchesFilter('Editor Preferences Dark Mode Typography Markdown') && (
                      <div className="py-5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div>
                          <div className="text-sm font-medium text-neutral-100">Editor preferences</div>
                          <div className="text-xs text-neutral-500 mt-0.5">
                            Typography, line numbers, markdown preview, and canvas appearance.
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onOpenEditorSettings();
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/[0.09] hover:bg-white/[0.05] text-xs font-medium text-neutral-200 transition-colors cursor-pointer w-fit whitespace-nowrap"
                        >
                          <Sliders className="w-3.5 h-3.5 text-neutral-400" />
                          <span>Configure</span>
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* TAB 2: WORKSPACES (Serene, Flat, Minimalist List — Zero Card Nesting) */}
              {activeTab === 'workspaces' && (
                <div className="space-y-10">
                  {/* Section 1: Workspaces Directory */}
                  <section className="space-y-5">
                    <div className="flex items-end justify-between gap-4">
                      <div>
                        <h2 className="text-lg font-semibold tracking-tight text-white">
                          Workspaces
                        </h2>
                        <p className="text-xs text-neutral-500 mt-1">
                          Organize notebooks, course blueprints, and sandboxes by workspace.
                        </p>
                      </div>
                      <span className="text-xs font-mono tabular-nums text-neutral-500 whitespace-nowrap shrink-0">
                        {workspaces.length} {workspaces.length === 1 ? 'workspace' : 'workspaces'}
                      </span>
                    </div>

                    {/* Minimalist Inline Create Bar */}
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        const trimmed = newWorkspaceName.trim();
                        if (!trimmed) return;
                        onCreateWorkspace(trimmed);
                        setNewWorkspaceName('');
                      }}
                      className="flex flex-col sm:flex-row gap-2"
                    >
                      <input
                        type="text"
                        value={newWorkspaceName}
                        onChange={(e) => setNewWorkspaceName(e.target.value)}
                        placeholder="Create a new workspace (e.g., CS-204 Lecture Vault)..."
                        className="flex-1 px-3.5 py-2 rounded-lg bg-white/[0.03] border border-white/[0.08] text-xs text-neutral-100 placeholder-neutral-500 focus:outline-none focus:border-white/25 transition-colors"
                      />
                      <button
                        type="submit"
                        disabled={!newWorkspaceName.trim()}
                        className="px-4 py-2 rounded-lg bg-white hover:bg-neutral-200 disabled:opacity-40 text-neutral-950 text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>New workspace</span>
                      </button>
                    </form>

                    {/* Clean Hairline Workspace Rows */}
                    <div className="divide-y divide-white/[0.06] border-t border-b border-white/[0.06]">
                      {workspaces
                        .filter((ws) => matchesFilter(`${ws.name} ${ws.description || ''}`))
                        .map((ws) => {
                          const isActive = ws.id === activeWorkspace?.id;
                          const wsDocs = documents.filter(
                            (d) =>
                              d.workspaceId === ws.id ||
                              (!d.workspaceId && ws.id === workspaces[0]?.id)
                          );
                          const wsBytes = new Blob([
                            JSON.stringify(ws),
                            ...wsDocs.map((d) => JSON.stringify(d)),
                          ]).size;

                          const isEditingThis = editingWorkspaceId === ws.id;

                          return (
                            <div
                              key={ws.id}
                              className="group py-3.5 -mx-3 px-3 rounded-lg hover:bg-white/[0.025] transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                            >
                              <div className="min-w-0 flex-1">
                                {isEditingThis ? (
                                  <form
                                    onSubmit={(e) => {
                                      e.preventDefault();
                                      const trimmed = editingWorkspaceName.trim();
                                      if (trimmed && trimmed !== ws.name) {
                                        onRenameWorkspace?.(ws.id, trimmed);
                                        onShowToast(`Renamed workspace to "${trimmed}"`);
                                      }
                                      setEditingWorkspaceId(null);
                                    }}
                                    className="flex items-center gap-2 max-w-sm"
                                  >
                                    <input
                                      type="text"
                                      autoFocus
                                      value={editingWorkspaceName}
                                      onChange={(e) => setEditingWorkspaceName(e.target.value)}
                                      onKeyDown={(e) => {
                                        if (e.key === 'Escape') {
                                          setEditingWorkspaceId(null);
                                        }
                                      }}
                                      className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg bg-[#06070a] border border-white/25 text-xs text-white focus:outline-none"
                                    />
                                    <button
                                      type="submit"
                                      className="px-3 py-1.5 rounded-lg bg-white hover:bg-neutral-200 text-neutral-950 text-xs font-medium cursor-pointer whitespace-nowrap shrink-0"
                                    >
                                      Save
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setEditingWorkspaceId(null)}
                                      className="px-2 py-1.5 rounded-lg text-neutral-400 hover:text-white text-xs cursor-pointer whitespace-nowrap shrink-0"
                                    >
                                      Cancel
                                    </button>
                                  </form>
                                ) : (
                                  <>
                                    <div className="text-[14px] font-medium text-neutral-100 truncate">
                                      {ws.name}
                                    </div>
                                    <div className="flex items-center gap-1.5 text-xs text-neutral-500 mt-0.5 tabular-nums">
                                      <span>
                                        {wsDocs.length} {wsDocs.length === 1 ? 'note' : 'notes'}
                                      </span>
                                      <span aria-hidden="true">·</span>
                                      <span className="font-mono">{formatBytesCompact(wsBytes)}</span>
                                      {isActive && (
                                        <>
                                          <span aria-hidden="true">·</span>
                                          <span className="text-emerald-400 font-medium">Current</span>
                                        </>
                                      )}
                                    </div>
                                  </>
                                )}
                              </div>

                              {!isEditingThis && (
                                <div className="flex items-center gap-1 shrink-0">
                                  {onRenameWorkspace && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setEditingWorkspaceId(ws.id);
                                        setEditingWorkspaceName(ws.name);
                                      }}
                                      className="p-2 rounded-lg text-neutral-500 hover:text-neutral-100 hover:bg-white/[0.06] transition-colors cursor-pointer"
                                      title="Rename workspace"
                                      aria-label={`Rename ${ws.name}`}
                                    >
                                      <Edit3 className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                  {onDeleteWorkspace && (
                                    <button
                                      type="button"
                                      disabled={workspaces.length <= 1}
                                      onClick={() => onDeleteWorkspace(ws.id)}
                                      className="p-2 rounded-lg text-neutral-500 hover:text-rose-400 hover:bg-rose-500/10 disabled:opacity-25 disabled:hover:bg-transparent disabled:hover:text-neutral-500 disabled:cursor-not-allowed transition-colors cursor-pointer"
                                      title={
                                        workspaces.length <= 1
                                          ? 'Keep at least one workspace'
                                          : 'Delete workspace'
                                      }
                                      aria-label={`Delete ${ws.name}`}
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  )}

                                  <div className="w-px h-4 bg-white/[0.08] mx-1.5 hidden sm:block" />

                                  {!isActive ? (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        onSelectWorkspace(ws.id);
                                        onShowToast(`Switched workspace to "${ws.name}"`);
                                      }}
                                      className="px-3 py-1.5 rounded-lg border border-white/[0.09] hover:border-white/20 hover:bg-white/[0.05] text-xs font-medium text-neutral-200 inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                                    >
                                      <ArrowLeftRight className="w-3 h-3 text-neutral-400" />
                                      <span>Switch</span>
                                    </button>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={onClose}
                                      className="px-3.5 py-1.5 rounded-lg bg-white hover:bg-neutral-200 text-neutral-950 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap"
                                    >
                                      Open
                                    </button>
                                  )}
                                </div>
                              )}
                            </div>
                          );
                        })}
                    </div>
                  </section>

                  {/* Section 2: Team Collaborators (Flat Hairline Section) */}
                  <section className="space-y-4">
                    <div>
                      <h3 className="text-sm font-semibold text-neutral-100">
                        Team access — {activeWorkspace?.name || 'Workspace'}
                      </h3>
                      <p className="text-xs text-neutral-500 mt-0.5">
                        Invite collaborators and manage workspace roles.
                      </p>
                    </div>

                    <form onSubmit={handleInviteSubmit} className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="email"
                        value={inviteEmail}
                        onChange={(e) => setInviteEmail(e.target.value)}
                        placeholder="teammate@company.com"
                        className="flex-1 px-3.5 py-2 rounded-lg bg-white/[0.03] border border-white/[0.08] text-xs text-neutral-100 placeholder-neutral-500 focus:outline-none focus:border-white/25"
                      />
                      <select
                        value={inviteRole}
                        onChange={(e) =>
                          setInviteRole(e.target.value as 'admin' | 'editor' | 'viewer')
                        }
                        className="px-3 py-2 rounded-lg bg-[#0a0b0f] border border-white/[0.08] text-xs text-neutral-200 focus:outline-none focus:border-white/25"
                      >
                        <option value="editor">Editor</option>
                        <option value="viewer">Viewer</option>
                        <option value="admin">Admin</option>
                      </select>
                      <button
                        type="submit"
                        disabled={inviting}
                        className="px-4 py-2 rounded-lg border border-white/[0.12] hover:bg-white/[0.06] text-neutral-100 text-xs font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap"
                      >
                        <UserPlus className="w-3.5 h-3.5" />
                        <span>{inviting ? 'Inviting...' : 'Invite'}</span>
                      </button>
                    </form>

                    {teamError && (
                      <div className="px-3 py-2 rounded-lg bg-rose-950/20 border border-rose-500/25 text-xs text-rose-300 flex items-center gap-2">
                        <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                        <span>{teamError}</span>
                      </div>
                    )}

                    <div className="divide-y divide-white/[0.06] border-t border-white/[0.06]">
                      <div className="py-3 flex items-center justify-between text-xs">
                        <div>
                          <div className="font-medium text-neutral-100">
                            {user.name || user.email}
                          </div>
                          <div className="text-[11px] text-neutral-500 font-mono mt-0.5">
                            {user.email}
                          </div>
                        </div>
                        <span className="text-xs text-neutral-400">Owner</span>
                      </div>

                      {loadingMembers ? (
                        <div className="py-4 text-xs text-neutral-500">
                          Loading teammates...
                        </div>
                      ) : (
                        members.map((m) => (
                          <div
                            key={m.id}
                            className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                          >
                            <div>
                              <div className="font-medium text-neutral-200">{m.invited_email}</div>
                              <div className="text-[11px] text-neutral-500 mt-0.5">
                                {m.status} · {m.role}
                              </div>
                            </div>
                            <div className="flex items-center gap-2">
                              <select
                                value={m.role}
                                onChange={(e) =>
                                  handleRoleChange(
                                    m.id,
                                    e.target.value as 'admin' | 'editor' | 'viewer'
                                  )
                                }
                                className="px-2.5 py-1 rounded-lg bg-[#0a0b0f] border border-white/[0.09] text-xs text-neutral-200"
                              >
                                <option value="editor">Editor</option>
                                <option value="viewer">Viewer</option>
                                <option value="admin">Admin</option>
                              </select>
                              <button
                                type="button"
                                onClick={() => handleRemoveMember(m.id, m.invited_email)}
                                className="p-1.5 rounded-lg text-neutral-500 hover:text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer"
                                title="Remove teammate"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  </section>
                </div>
              )}

              {/* TAB 3: USAGE & SPACE */}
              {activeTab === 'usage' && (
                <div className="space-y-8">
                  <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                    <div>
                      <h2 className="text-lg font-semibold tracking-tight text-white">
                        Usage &amp; Space
                      </h2>
                      <p className="text-xs text-neutral-500 mt-1">
                        {isDevUser
                          ? `Developer Max allocation (${formatBytesCompact(SUPABASE_TOTAL_QUOTA_BYTES)} capacity).`
                          : effectiveLimitBytes === 0 ? 'Device storage only. No cloud allocation.' : `Plan allocation (${formatBytesCompact(effectiveLimitBytes)} within ${USER_POOL_SHARE_PCT}% shared pool).`}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={onOpenPlanModal}
                      className="px-3.5 py-1.5 rounded-lg bg-white hover:bg-neutral-200 text-neutral-950 text-xs font-medium cursor-pointer whitespace-nowrap shrink-0 w-fit"
                    >
                      {userPlan === 'free' ? 'Upgrade limit' : 'Manage plan'}
                    </button>
                  </div>

                  {/* Clean Minimal Storage Bar */}
                  <div className="space-y-2.5 pb-6 border-b border-white/[0.06]">
                    <div className="flex items-baseline justify-between text-xs">
                      <span className="font-mono tabular-nums text-neutral-100 font-medium">
                        {formatBytesCompact(effectiveUsedBytes)} used{effectiveLimitBytes > 0 ? ' (' + usedPercent + '%)' : ' on device'}
                      </span>
                      <span className="font-mono tabular-nums text-neutral-500">
                        {effectiveLimitBytes === 0 ? 'No cloud storage' : formatBytesCompact(remainingBytes) + ' free of ' + formatBytesCompact(effectiveLimitBytes)}
                      </span>
                    </div>
                    <div className="w-full h-1.5 rounded-full bg-white/[0.06] overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-500 ${
                          usedPercent >= 90
                            ? 'bg-rose-400'
                            : usedPercent >= 70
                            ? 'bg-amber-400'
                            : 'bg-white'
                        }`}
                        style={{ width: `${Math.max(2, usedPercent)}%` }}
                      />
                    </div>

                    {/* Flat 4-Column Metric Row (No Nested Cards) */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-6 pt-5">
                      <div>
                        <div className="text-xs text-neutral-500">Storage used</div>
                        <div className="text-lg font-semibold font-mono tabular-nums text-white mt-1">
                          {formatBytesCompact(effectiveUsedBytes)}
                        </div>
                      </div>
                      <div>
                        <div className="text-xs text-neutral-500">Remaining</div>
                        <div className="text-lg font-semibold font-mono tabular-nums text-emerald-400 mt-1">
                          {formatBytesCompact(remainingBytes)}
                        </div>
                      </div>
                      <div>
                        <div className="text-xs text-neutral-500">Documents</div>
                        <div className="text-lg font-semibold font-mono tabular-nums text-white mt-1">
                          {documents.length}
                          <span className="text-xs text-neutral-500 font-normal">
                            {' '}
                            / {monthlyLimit === null ? '∞' : `${monthlyLimit}`}
                          </span>
                        </div>
                      </div>
                      <div>
                        <div className="text-xs text-neutral-500">Workspaces</div>
                        <div className="text-lg font-semibold font-mono tabular-nums text-white mt-1">
                          {workspaces.length}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Activity Breakdown */}
                  <div className="space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-semibold text-neutral-100">Activity breakdown</h3>
                        <p className="text-xs text-neutral-500 mt-0.5">
                          {loadingUsage
                            ? 'Syncing activity...'
                            : 'Live counts across notes, workspaces, AI, and sandbox runs.'}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={exportingFormat !== null}
                          onClick={() => handleExportUsage('csv')}
                          className="px-3 py-1.5 rounded-lg border border-white/[0.09] hover:bg-white/[0.05] text-xs font-medium text-neutral-200 inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5 text-neutral-400" />
                          <span>{exportingFormat === 'csv' ? 'Exporting...' : 'CSV'}</span>
                        </button>
                        <button
                          type="button"
                          disabled={exportingFormat !== null}
                          onClick={() => handleExportUsage('json')}
                          className="px-3 py-1.5 rounded-lg border border-white/[0.09] hover:bg-white/[0.05] text-xs font-medium text-neutral-200 inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5 text-neutral-400" />
                          <span>{exportingFormat === 'json' ? 'Exporting...' : 'JSON'}</span>
                        </button>
                      </div>
                    </div>

                    <div className="h-56 w-full pt-2">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={chartData} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                          <CartesianGrid strokeDasharray="2 4" stroke="rgba(255,255,255,0.06)" vertical={false} />
                          <XAxis dataKey="metric" stroke="#737373" fontSize={11} tickLine={false} axisLine={false} />
                          <YAxis stroke="#737373" fontSize={11} allowDecimals={false} tickLine={false} axisLine={false} />
                          <Tooltip
                            cursor={{ fill: 'rgba(255,255,255,0.03)' }}
                            contentStyle={{
                              backgroundColor: '#0a0b0f',
                              borderColor: 'rgba(255,255,255,0.1)',
                              borderRadius: '8px',
                              fontSize: '12px',
                              color: '#f5f5f5',
                            }}
                          />
                          <Bar dataKey="count" fill="#e5e5e5" radius={[4, 4, 0, 0]} maxBarSize={40} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 4: CONNECTED APPS */}
              {activeTab === 'apps' && (
                <div className="space-y-6">
                  <div>
                    <h2 className="text-lg font-semibold tracking-tight text-white">
                      Connected Apps
                    </h2>
                    <p className="text-xs text-neutral-500 mt-1">
                      External storage mirrors and realtime synchronization backends.
                    </p>
                  </div>

                  <div className="divide-y divide-white/[0.06] border-t border-b border-white/[0.06]">
                    <div className="py-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="flex items-start gap-3.5">
                        <div className="p-2 rounded-lg bg-white/[0.03] border border-white/[0.07] shrink-0 text-neutral-300">
                          <HardDrive className="w-4 h-4" />
                        </div>
                        <div>
                          <div className="text-sm font-medium text-neutral-100">
                            Supabase Realtime Sync
                          </div>
                          <div className="text-xs text-neutral-500 mt-0.5">
                            Multi-tenant PostgreSQL persistence with row-level security.
                          </div>
                          {getMissingCloudTables().length > 0 && (
                            <div className="text-[11px] text-amber-300/80 mt-1.5">
                              Optional tables pending migration ({getMissingCloudTables().join(', ')}).
                            </div>
                          )}
                        </div>
                      </div>
                      <span className="text-xs text-emerald-400 font-medium shrink-0">
                        Connected
                      </span>
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 5: LEGAL & PRIVACY */}
              {activeTab === 'legal' && (
                <div className="space-y-7">
                  <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                    <div>
                      <h2 className="text-lg font-semibold tracking-tight text-white">
                        Legal &amp; Privacy
                      </h2>
                      <p className="text-xs text-neutral-500 mt-1">
                        Policy set v{legalStatus?.termsVersion || '2026.1'} · Consent preferences and personal data rights.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenLegalPortal('privacy-policy');
                      }}
                      className="px-3.5 py-1.5 rounded-lg border border-white/[0.09] hover:bg-white/[0.05] text-neutral-200 text-xs font-medium cursor-pointer whitespace-nowrap shrink-0 w-fit"
                    >
                      View all 15 legal docs
                    </button>
                  </div>

                  <div className="divide-y divide-white/[0.06] border-t border-b border-white/[0.06]">
                    <div className="py-4 flex items-center justify-between text-xs">
                      <div>
                        <div className="text-sm font-medium text-neutral-100">Terms &amp; Privacy</div>
                        <div className="text-neutral-500 mt-0.5">Recorded compliance status</div>
                      </div>
                      <span className="text-emerald-400 font-medium">
                        {legalStatus?.termsAcceptedAt ? 'Accepted' : 'Verified'}
                      </span>
                    </div>

                    <div className="py-4 flex items-center justify-between text-xs">
                      <div>
                        <div className="text-sm font-medium text-neutral-100 flex items-center gap-1.5">
                          <Cookie className="w-3.5 h-3.5 text-neutral-400" />
                          <span>Cookie preference</span>
                        </div>
                        <div className="text-neutral-500 mt-0.5">Browser storage &amp; diagnostics</div>
                      </div>
                      <span className="text-neutral-300">
                        {legalStatus?.cookieConsent?.diagnostics ? 'Essential + Diagnostics' : 'Essential only'}
                      </span>
                    </div>

                    <div className="py-4 flex items-center justify-between gap-3 text-xs">
                      <div>
                        <div className="text-sm font-medium text-neutral-100">Product updates</div>
                        <div className="text-neutral-500 mt-0.5">
                          {legalStatus?.marketingConsent ? 'Subscribed to updates' : 'Opted out'}
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={savingLegal}
                        onClick={async () => {
                          setSavingLegal(true);
                          const nextOptIn = !legalStatus?.marketingConsent;
                          const updated = await recordLegalConsent({
                            marketingConsent: nextOptIn,
                            documentCode: '06',
                            action: nextOptIn ? 'MARKETING_OPT_IN' : 'MARKETING_WITHDRAWN',
                          });
                          if (updated) {
                            setLegalStatus((prev) =>
                              prev ? { ...prev, marketingConsent: nextOptIn } : prev
                            );
                            onShowToast(
                              nextOptIn
                                ? 'Marketing updates enabled.'
                                : 'Marketing consent withdrawn.'
                            );
                          }
                          setSavingLegal(false);
                        }}
                        className="px-3 py-1.5 rounded-lg border border-white/[0.09] hover:bg-white/[0.05] text-xs font-medium text-neutral-200 cursor-pointer"
                      >
                        {legalStatus?.marketingConsent ? 'Opt out' : 'Subscribe'}
                      </button>
                    </div>

                    <div className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div>
                        <div className="text-sm font-medium text-neutral-100">Export personal data</div>
                        <div className="text-xs text-neutral-500 mt-0.5">
                          Download a complete JSON archive of your account records (GDPR Art. 15).
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={exportingGdpr}
                        onClick={async () => {
                          setExportingGdpr(true);
                          const bundle = await exportPersonalDataBundle();
                          if (bundle) {
                            const blob = new Blob([JSON.stringify(bundle, null, 2)], {
                              type: 'application/json;charset=utf-8',
                            });
                            const url = URL.createObjectURL(blob);
                            const a = document.createElement('a');
                            a.href = url;
                            a.download = `unison-personal-data-${user.id.slice(0, 8)}.json`;
                            a.click();
                            URL.revokeObjectURL(url);
                            onShowToast('Exported complete GDPR personal data archive.');
                          } else {
                            onShowToast('Unable to export GDPR archive right now.');
                          }
                          setExportingGdpr(false);
                        }}
                        className="px-3 py-1.5 rounded-lg border border-white/[0.09] hover:bg-white/[0.05] text-xs font-medium text-neutral-200 inline-flex items-center gap-1.5 cursor-pointer w-fit whitespace-nowrap"
                      >
                        <Download className="w-3.5 h-3.5 text-neutral-400" />
                        <span>{exportingGdpr ? 'Exporting...' : 'Export JSON'}</span>
                      </button>
                    </div>

                    <div className="py-5 space-y-4">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div>
                          <div className="text-sm font-medium text-rose-300">Delete account</div>
                          <div className="text-xs text-neutral-500 mt-0.5">
                            Permanently erase your account and all cloud records (GDPR Art. 17).
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setShowErasureForm((prev) => !prev)}
                          className="px-3 py-1.5 rounded-lg border border-rose-500/30 hover:bg-rose-500/10 text-xs font-medium text-rose-300 transition-colors cursor-pointer w-fit whitespace-nowrap"
                        >
                          {showErasureForm ? 'Cancel' : 'Delete account'}
                        </button>
                      </div>

                      {showErasureForm && (
                        <form
                          onSubmit={async (e) => {
                            e.preventDefault();
                            setErasureError(null);
                            if (erasureEmail.trim().toLowerCase() !== (user.email || '').toLowerCase()) {
                              setErasureError('Confirmation email must match your account email.');
                              return;
                            }
                            if (erasurePhrase.trim() !== 'DELETE MY ACCOUNT') {
                              setErasureError('Type DELETE MY ACCOUNT exactly to confirm.');
                              return;
                            }
                            setErasingAccount(true);
                            const result = await deleteAccountAndData(erasureEmail.trim(), erasurePhrase.trim());
                            if (result.deleted) {
                              await onAccountDeleted();
                            } else {
                              setErasureError(result.error || 'Account deletion failed. Verify your confirmation inputs.');
                            }
                            setErasingAccount(false);
                          }}
                          className="p-4 rounded-xl bg-rose-950/15 border border-rose-500/25 space-y-3"
                        >
                          <div className="text-xs text-rose-200 font-medium">
                            Account deletion cannot be undone. File storage, local vaults and backup retention need separate erasure verification.
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                            <input
                              type="email"
                              value={erasureEmail}
                              onChange={(e) => setErasureEmail(e.target.value)}
                              placeholder={`Confirm email: ${user.email}`}
                              className="px-3 py-2 rounded-lg bg-[#06070a] border border-rose-500/25 text-xs text-white"
                            />
                            <input
                              type="text"
                              value={erasurePhrase}
                              onChange={(e) => setErasurePhrase(e.target.value)}
                              placeholder="Type: DELETE MY ACCOUNT"
                              className="px-3 py-2 rounded-lg bg-[#06070a] border border-rose-500/25 text-xs text-white font-mono"
                            />
                          </div>
                          {erasureError && (
                            <div className="text-xs text-rose-400">{erasureError}</div>
                          )}
                          <button
                            type="submit"
                            disabled={erasingAccount}
                            className="px-3.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-medium cursor-pointer"
                          >
                            {erasingAccount ? 'Deleting...' : 'Permanently delete account'}
                          </button>
                        </form>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 6: CANVAS API & DEVELOPER USAGE PROFILE */}
              {activeTab === 'developer' && (
                <DeveloperUsageProfilePanel
                  userPlan={userPlan}
                  onOpenPlanModal={onOpenPlanModal}
                  onOpenApiDocs={
                    onOpenApiDocs
                      ? (section) => {
                          onClose();
                          onOpenApiDocs(section);
                        }
                      : undefined
                  }
                  onShowToast={onShowToast}
                />
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
