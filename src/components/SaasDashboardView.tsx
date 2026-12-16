import React, { useState, useEffect, useCallback } from 'react';
import {
  LayoutDashboard,
  FileText,
  Users,
  BarChart3,
  UserCircle,
  Plus,
  Search,
  Download,
  Trash2,
  UserPlus,
  Check,
  AlertCircle,
  ArrowUpRight,
  Sliders,
  ShieldCheck,
  Cookie,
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
} from '../lib/supabase';
import { LegalDocumentId } from '../data/unisonLegalDocs';
import { COMPANY_DETAILS } from '../lib/companyInfo';
import { SaasViewKey } from './SaasTopBar';

interface SaasDashboardViewProps {
  activeSection: 'dashboard' | 'team' | 'usage' | 'profile';
  onNavigateView: (view: SaasViewKey) => void;
  isSidebarCollapsed: boolean;
  user: UnisonUser;
  userPlan: PlanTier;
  onChangePlan: (plan: PlanTier) => void;
  workspaces: Workspace[];
  activeWorkspaceId: string;
  documents: JotDocument[];
  onSelectDocument: (docId: string) => void;
  onCreateDocument: () => void;
  onOpenEditorSettings: () => void;
  onOpenLegalPortal?: (docId?: LegalDocumentId) => void;
  onAccountDeleted?: () => void;
  onUpdateUserLocal: (updates: Partial<UnisonUser>) => void;
  onShowToast: (msg: string) => void;
  theme: 'dark' | 'light';
}

export const SaasDashboardView: React.FC<SaasDashboardViewProps> = ({
  activeSection,
  onNavigateView,
  isSidebarCollapsed,
  user,
  userPlan,
  onChangePlan,
  workspaces,
  activeWorkspaceId,
  documents,
  onSelectDocument,
  onCreateDocument,
  onOpenEditorSettings,
  onOpenLegalPortal,
  onAccountDeleted,
  onUpdateUserLocal,
  onShowToast,
  theme,
}) => {
  const isLight = theme === 'light';
  const activeWorkspace =
    workspaces.find((w) => w.id === activeWorkspaceId) || workspaces[0];

  const workspaceDocs = documents.filter(
    (d) => !d.workspaceId || d.workspaceId === activeWorkspace?.id
  );

  // Dashboard Search
  const [docQuery, setDocQuery] = useState('');

  // Usage State
  const [usage, setUsage] = useState<UsageSummaryData | null>(null);
  const [loadingUsage, setLoadingUsage] = useState(true);
  const [exportingFormat, setExportingFormat] = useState<'csv' | 'json' | null>(null);

  // Team Members State
  const [members, setMembers] = useState<WorkspaceMember[]>([]);
  const [loadingMembers, setLoadingMembers] = useState(true);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<'admin' | 'editor' | 'viewer'>('editor');
  const [inviting, setInviting] = useState(false);
  const [teamError, setTeamError] = useState<string | null>(null);

  // Profile State
  const [profile, setProfile] = useState<SaasProfile | null>(null);
  const [loadingProfile, setLoadingProfile] = useState(true);
  const [fullNameInput, setFullNameInput] = useState(user.name || '');
  const [avatarUrlInput, setAvatarUrlInput] = useState(user.avatarUrl || '');
  const [savingProfile, setSavingProfile] = useState(false);

  // UNISON Legal & GDPR State
  const [legalStatus, setLegalStatus] = useState<LegalVerificationStatus | null>(null);
  const [savingLegal, setSavingLegal] = useState(false);
  const [exportingGdpr, setExportingGdpr] = useState(false);
  const [showErasureForm, setShowErasureForm] = useState(false);
  const [erasureEmail, setErasureEmail] = useState('');
  const [erasurePhrase, setErasurePhrase] = useState('');
  const [erasingAccount, setErasingAccount] = useState(false);
  const [erasureError, setErasureError] = useState<string | null>(null);

  const loadUsage = useCallback(async () => {
    setLoadingUsage(true);
    try {
      const data = await fetchUsageSummary();
      setUsage(data);
    } finally {
      setLoadingUsage(false);
    }
  }, []);

  const loadMembers = useCallback(async () => {
    if (!activeWorkspace?.id) {
      setMembers([]);
      setLoadingMembers(false);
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

  const loadProfile = useCallback(async () => {
    setLoadingProfile(true);
    try {
      const headers = await getSupabaseAuthHeaders();
      const res = await fetch('/api/profile', { headers });
      if (res.ok) {
        const json = await res.json();
        if (json.profile) {
          setProfile(json.profile);
          setFullNameInput(json.profile.full_name || user.name || '');
          setAvatarUrlInput(json.profile.avatar_url || user.avatarUrl || '');
          setLoadingProfile(false);
          return;
        }
      }
      const fallback = await fetchUserProfile(user.id);
      if (fallback) {
        setProfile(fallback);
        setFullNameInput(fallback.full_name || user.name || '');
        setAvatarUrlInput(fallback.avatar_url || user.avatarUrl || '');
      }
    } finally {
      setLoadingProfile(false);
    }
  }, [user.id, user.name, user.avatarUrl]);

  useEffect(() => {
    loadUsage();
  }, [loadUsage, documents.length, workspaces.length]);

  useEffect(() => {
    loadMembers();
  }, [loadMembers]);

  useEffect(() => {
    loadProfile();
  }, [loadProfile]);

  const loadLegal = useCallback(async () => {
    const status = await fetchLegalStatus();
    if (status) setLegalStatus(status);
  }, []);

  useEffect(() => {
    loadLegal();
  }, [loadLegal, user.id]);

  const handleInviteSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setTeamError(null);
    const trimmed = inviteEmail.trim().toLowerCase();
    if (!trimmed || !trimmed.includes('@')) {
      setTeamError('Please enter a valid teammate email address.');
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
      }
    } finally {
      setInviting(false);
    }
  };

  const handleRoleChange = async (memberId: string, role: 'admin' | 'editor' | 'viewer') => {
    if (!activeWorkspace?.id) return;
    const prevMembers = members;
    setMembers((curr) => curr.map((m) => (m.id === memberId ? { ...m, role } : m)));
    const ok = await updateWorkspaceMemberRole(activeWorkspace.id, memberId, role);
    if (ok) {
      onShowToast(`Updated member role to ${role}`);
    } else {
      setMembers(prevMembers);
      onShowToast('Could not update member role. Check Supabase configuration.');
    }
  };

  const handleRemoveMember = async (memberId: string, email: string) => {
    if (!activeWorkspace?.id) return;
    const prevMembers = members;
    setMembers((curr) => curr.filter((m) => m.id !== memberId));
    const ok = await removeWorkspaceMember(activeWorkspace.id, memberId);
    if (ok) {
      onShowToast(`Removed ${email} from workspace`);
    } else {
      setMembers(prevMembers);
      onShowToast('Could not remove member.');
    }
  };

  const handleExportReport = async (format: 'csv' | 'json') => {
    setExportingFormat(format);
    try {
      const headers = await getSupabaseAuthHeaders();
      const res = await fetch(`/api/usage/export?format=${format}`, { headers });
      if (!res.ok) {
        throw new Error('Export failed');
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `jottings-usage-report.${format}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      onShowToast(`Downloaded ${format.toUpperCase()} usage report`);
    } catch {
      onShowToast('Unable to download usage report right now.');
    } finally {
      setExportingFormat(null);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      const headers = await getSupabaseAuthHeaders();
      const res = await fetch('/api/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({
          full_name: fullNameInput.trim(),
          avatar_url: avatarUrlInput.trim(),
        }),
      });
      if (res.ok) {
        const json = await res.json();
        if (json.profile) setProfile(json.profile);
      } else {
        await updateUserProfile(user.id, {
          full_name: fullNameInput.trim(),
          avatar_url: avatarUrlInput.trim(),
        });
      }
      onUpdateUserLocal({
        name: fullNameInput.trim() || user.name,
        avatarUrl: avatarUrlInput.trim() || undefined,
      });
      onShowToast('Profile updated');
    } catch {
      onShowToast('Failed to save profile changes');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleTierSwitch = async (nextPlan: PlanTier) => {
    if (nextPlan !== 'free' && !usage?.isDeveloper && userPlan !== nextPlan) {
      onShowToast('Paid plan upgrades require verified billing activation.');
      return;
    }
    onChangePlan(nextPlan);
    try {
      const headers = await getSupabaseAuthHeaders();
      const resp = await fetch('/api/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({ plan_tier: nextPlan }),
      });
      if (!resp.ok) {
        const errData = await resp.json().catch(() => ({}));
        onShowToast(errData?.error || 'Plan update could not be verified');
        return;
      }
    } catch {}
    onShowToast(
      nextPlan === 'free'
        ? 'Switched to Free plan (5 items/month · 5 MB)'
        : nextPlan === 'team' || nextPlan === 'developer'
        ? 'Active plan: Team'
        : 'Active plan: Pro'
    );
  };

  const filteredDocs = workspaceDocs.filter((doc) =>
    doc.title.toLowerCase().includes(docQuery.toLowerCase())
  );

  const monthlyDocCount = Math.max(usage?.documentsCount ?? 0, documents.length);
  const freeQuotaUsedPct = Math.min(100, Math.round((monthlyDocCount / 5) * 100));

  const chartData = [
    { name: 'Documents', count: monthlyDocCount },
    { name: 'Workspaces', count: Math.max(usage?.workspacesCount ?? 0, workspaces.length) },
    { name: 'AI Runs', count: usage?.aiRunsThisMonth ?? 0 },
    { name: 'Code Runs', count: usage?.codeRunsThisMonth ?? 0 },
    { name: 'Members', count: Math.max(usage?.teamMembersCount ?? 0, members.length) },
  ];

  const sidebarItems: Array<{
    key: SaasViewKey;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { key: 'dashboard', label: 'Overview', icon: LayoutDashboard },
    { key: 'notebook', label: 'Workspace Editor', icon: FileText },
    { key: 'team', label: 'Team & Roles', icon: Users },
    { key: 'usage', label: 'Usage & Reports', icon: BarChart3 },
    { key: 'profile', label: 'Profile & Settings', icon: UserCircle },
  ];

  const surfaceClass = isLight
    ? 'bg-white border-slate-200 text-slate-900'
    : 'bg-[#0e111b] border-neutral-800/90 text-slate-100';

  const mutedText = isLight ? 'text-slate-500' : 'text-slate-400';

  return (
    <div
      className={`flex-1 flex min-h-0 overflow-hidden ${
        isLight ? 'bg-slate-50 text-slate-900' : 'bg-[#07080d] text-slate-100'
      }`}
    >
      {/* Collapsible Left Navigation Sidebar */}
      <aside
        className={`shrink-0 border-r transition-all duration-200 flex flex-col justify-between ${
          isSidebarCollapsed ? 'w-14' : 'w-60'
        } ${
          isLight
            ? 'bg-white border-slate-200'
            : 'bg-[#090b12] border-neutral-800/90'
        }`}
      >
        <nav className="p-2 space-y-1">
          {sidebarItems.map((item) => {
            const Icon = item.icon;
            const active = activeSection === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => onNavigateView(item.key)}
                title={item.label}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                  active
                    ? isLight
                      ? 'bg-indigo-50 text-indigo-700 font-semibold'
                      : 'bg-indigo-600/20 text-indigo-200 font-semibold'
                    : isLight
                    ? 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                    : 'text-slate-400 hover:bg-white/[0.05] hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                {!isSidebarCollapsed && (
                  <span className="truncate">{item.label}</span>
                )}
              </button>
            );
          })}
        </nav>

        {!isSidebarCollapsed && (
          <div className="p-3 m-2 rounded-xl border border-white/10 bg-white/[0.02] space-y-2">
            <div className="flex items-center justify-between text-[11px]">
              <span className={mutedText}>Plan</span>
              <span className="font-semibold">
                {userPlan === 'free'
                  ? 'Free (5/mo)'
                  : userPlan === 'team' || userPlan === 'developer'
                  ? 'Team (₹1,599/mo)'
                  : 'Pro (₹799/mo)'}
              </span>
            </div>
            {userPlan === 'free' && (
              <>
                <div className="h-1.5 rounded-full bg-neutral-800 overflow-hidden">
                  <div
                    className="h-full bg-indigo-500 transition-all"
                    style={{ width: `${freeQuotaUsedPct}%` }}
                  />
                </div>
                <div className={`text-[11px] font-mono tabular-nums ${mutedText}`}>
                  {monthlyDocCount} / 5 docs used
                </div>
              </>
            )}
          </div>
        )}
      </aside>

      {/* Main Scrollable Viewport */}
      <main className="flex-1 overflow-y-auto custom-scrollbar p-6 sm:p-8">
        <div className="max-w-6xl mx-auto space-y-8">
          {/* Mobile Tab Bar for small screens */}
          <div className="flex md:hidden items-center gap-1 overflow-x-auto pb-1">
            {sidebarItems.map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => onNavigateView(item.key)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap cursor-pointer ${
                  activeSection === item.key
                    ? 'bg-indigo-600 text-white'
                    : isLight
                    ? 'bg-white border border-slate-200 text-slate-600'
                    : 'bg-white/[0.04] border border-white/10 text-slate-300'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          {/* SECTION 1: OVERVIEW DASHBOARD */}
          {activeSection === 'dashboard' && (
            <>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h1 className="text-2xl font-bold tracking-tight">
                    {activeWorkspace?.name || 'Workspace Overview'}
                  </h1>
                  <p className={`text-sm mt-1 ${mutedText}`}>
                    Manage engineering notebooks, track monthly quota, and collaborate with teammates.
                  </p>
                </div>

                <div className="flex items-center gap-2.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => onNavigateView('team')}
                    className={`min-h-[40px] px-3.5 py-2 rounded-lg text-xs font-semibold border cursor-pointer transition-colors ${
                      isLight
                        ? 'bg-white border-slate-200 hover:bg-slate-100 text-slate-700'
                        : 'bg-white/[0.04] border-white/10 hover:bg-white/[0.08] text-slate-200'
                    }`}
                  >
                    Invite Team
                  </button>
                  <button
                    type="button"
                    onClick={onCreateDocument}
                    className="min-h-[40px] px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    <span>New Document</span>
                  </button>
                </div>
              </div>

              {/* Free Tier Limit Warning */}
              {userPlan === 'free' && monthlyDocCount >= 5 && (
                <div className="p-4 rounded-xl border border-amber-500/40 bg-amber-950/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-start gap-2.5 text-xs text-amber-200">
                    <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                    <div>
                      <div className="font-semibold text-white">
                        Free tier monthly limit reached (5 documents)
                      </div>
                      <div className="text-amber-200/80 mt-0.5">
                        Upgrade to Pro (₹799/month) or Team (₹1,599/month) for unlimited documents, team workspaces, and full AI/code execution.
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleTierSwitch('pro')}
                    className="px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
                  >
                    Upgrade to Pro (₹799/mo)
                  </button>
                </div>
              )}

              {/* 4-Column KPI Grid with Skeleton Loading State */}
              {loadingUsage ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  {[0, 1, 2, 3].map((i) => (
                    <div
                      key={i}
                      className={`h-24 rounded-xl border p-5 animate-pulse ${surfaceClass}`}
                    >
                      <div className="h-3 w-24 bg-slate-700/40 rounded mb-3" />
                      <div className="h-6 w-16 bg-slate-700/50 rounded" />
                    </div>
                  ))}
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  <div className={`rounded-xl border p-5 space-y-1 ${surfaceClass}`}>
                    <div className={`text-xs ${mutedText}`}>Documents</div>
                    <div className="text-2xl font-bold font-mono tabular-nums">
                      {monthlyDocCount}
                      {userPlan === 'free' ? ' / 5' : ''}
                    </div>
                    <div className={`text-xs ${mutedText}`}>
                      {userPlan === 'free'
                        ? 'Free monthly quota'
                        : userPlan === 'team' || userPlan === 'developer'
                        ? 'Unlimited on Team'
                        : 'Unlimited on Pro'}
                    </div>
                  </div>

                  <div className={`rounded-xl border p-5 space-y-1 ${surfaceClass}`}>
                    <div className={`text-xs ${mutedText}`}>Workspaces</div>
                    <div className="text-2xl font-bold font-mono tabular-nums">
                      {workspaces.length}
                    </div>
                    <div className={`text-xs ${mutedText}`}>Isolated tenant spaces</div>
                  </div>

                  <div className={`rounded-xl border p-5 space-y-1 ${surfaceClass}`}>
                    <div className={`text-xs ${mutedText}`}>AI &amp; Code Runs</div>
                    <div className="text-2xl font-bold font-mono tabular-nums">
                      {(usage?.aiRunsThisMonth ?? 0) + (usage?.codeRunsThisMonth ?? 0)}
                    </div>
                    <div className={`text-xs ${mutedText}`}>Current billing month</div>
                  </div>

                  <div className={`rounded-xl border p-5 space-y-1 ${surfaceClass}`}>
                    <div className={`text-xs ${mutedText}`}>Team Members</div>
                    <div className="text-2xl font-bold font-mono tabular-nums">
                      {members.length}
                    </div>
                    <div className={`text-xs ${mutedText}`}>Active &amp; pending invites</div>
                  </div>
                </div>
              )}

              {/* Documents Table */}
              <div className={`rounded-xl border overflow-hidden ${surfaceClass}`}>
                <div
                  className={`p-4 border-b flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                    isLight ? 'border-slate-200' : 'border-neutral-800'
                  }`}
                >
                  <div>
                    <h2 className="text-sm font-semibold">Workspace Documents</h2>
                    <p className={`text-xs ${mutedText}`}>
                      Click any document to open it in the full engineering editor.
                    </p>
                  </div>
                  <div className="relative w-full sm:w-64">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                    <input
                      type="text"
                      value={docQuery}
                      onChange={(e) => setDocQuery(e.target.value)}
                      placeholder="Filter documents..."
                      className={`w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border focus:outline-none focus:border-indigo-500 ${
                        isLight
                          ? 'bg-slate-50 border-slate-200 text-slate-900'
                          : 'bg-neutral-900 border-neutral-800 text-white'
                      }`}
                    />
                  </div>
                </div>

                {filteredDocs.length === 0 ? (
                  <div className="p-12 text-center space-y-3">
                    <FileText className="w-8 h-8 text-slate-500 mx-auto" />
                    <div className="text-sm font-semibold">
                      {docQuery ? 'No matching documents' : 'No documents in this workspace yet'}
                    </div>
                    <p className={`text-xs max-w-sm mx-auto ${mutedText}`}>
                      {docQuery
                        ? 'Try adjusting your search query.'
                        : 'Create your first technical notebook with markdown, LaTeX, and executable code blocks.'}
                    </p>
                    {!docQuery && (
                      <button
                        type="button"
                        onClick={onCreateDocument}
                        className="mt-2 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold cursor-pointer"
                      >
                        Create First Document
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="divide-y divide-neutral-800/60">
                    {filteredDocs.map((doc) => (
                      <div
                        key={doc.id}
                        className={`px-4 py-3 flex items-center justify-between gap-4 transition-colors ${
                          isLight ? 'hover:bg-slate-50' : 'hover:bg-white/[0.03]'
                        }`}
                      >
                        <div className="min-w-0">
                          <button
                            type="button"
                            onClick={() => {
                              onSelectDocument(doc.id);
                              onNavigateView('notebook');
                            }}
                            className="text-sm font-semibold hover:text-indigo-400 transition-colors truncate block text-left cursor-pointer"
                          >
                            {doc.title || 'Untitled Document'}
                          </button>
                          <div className={`text-xs mt-0.5 flex items-center gap-2 ${mutedText}`}>
                            <span className="font-mono tabular-nums">
                              {doc.blocks?.length || 0} blocks
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums">
                              Updated {new Date(doc.updatedAt).toLocaleDateString()}
                            </span>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => {
                            onSelectDocument(doc.id);
                            onNavigateView('notebook');
                          }}
                          className={`px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 border cursor-pointer shrink-0 ${
                            isLight
                              ? 'border-slate-200 hover:bg-slate-100 text-slate-700'
                              : 'border-white/10 hover:bg-white/[0.08] text-slate-200'
                          }`}
                        >
                          <span>Open</span>
                          <ArrowUpRight className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}

          {/* SECTION 2: TEAM MEMBER INVITES & ROLE MANAGEMENT */}
          {activeSection === 'team' && (
            <div className="space-y-6">
              <div>
                <h1 className="text-2xl font-bold tracking-tight">Team &amp; Role Management</h1>
                <p className={`text-sm mt-1 ${mutedText}`}>
                  Invite collaborators to <strong className="font-semibold">{activeWorkspace?.name}</strong> and assign Admin, Editor, or Viewer permissions.
                </p>
              </div>

              <form
                onSubmit={handleInviteSubmit}
                className={`rounded-xl border p-5 space-y-4 ${surfaceClass}`}
              >
                <div className="text-sm font-semibold">Invite team member</div>
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                  <input
                    type="email"
                    value={inviteEmail}
                    onChange={(e) => setInviteEmail(e.target.value)}
                    placeholder="teammate@company.com"
                    required
                    className={`sm:col-span-6 min-h-[40px] px-3.5 py-2 rounded-lg text-xs border focus:outline-none focus:border-indigo-500 ${
                      isLight
                        ? 'bg-slate-50 border-slate-200 text-slate-900'
                        : 'bg-neutral-900 border-neutral-800 text-white'
                    }`}
                  />
                  <select
                    value={inviteRole}
                    onChange={(e) => setInviteRole(e.target.value as 'admin' | 'editor' | 'viewer')}
                    className={`sm:col-span-3 min-h-[40px] px-3 py-2 rounded-lg text-xs border focus:outline-none focus:border-indigo-500 ${
                      isLight
                        ? 'bg-slate-50 border-slate-200 text-slate-900'
                        : 'bg-neutral-900 border-neutral-800 text-white'
                    }`}
                  >
                    <option value="admin">Admin</option>
                    <option value="editor">Editor</option>
                    <option value="viewer">Viewer</option>
                  </select>
                  <button
                    type="submit"
                    disabled={inviting}
                    className="sm:col-span-3 min-h-[40px] px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                  >
                    <UserPlus className="w-4 h-4" />
                    <span>{inviting ? 'Inviting...' : 'Send Invite'}</span>
                  </button>
                </div>
                {teamError && (
                  <div className="text-xs text-rose-400 flex items-center gap-1.5">
                    <AlertCircle className="w-3.5 h-3.5" />
                    <span>{teamError}</span>
                  </div>
                )}
              </form>

              <div className={`rounded-xl border overflow-hidden ${surfaceClass}`}>
                <div
                  className={`px-5 py-3.5 border-b text-sm font-semibold ${
                    isLight ? 'border-slate-200' : 'border-neutral-800'
                  }`}
                >
                  Workspace Members ({members.length + 1})
                </div>

                {/* Owner Row */}
                <div
                  className={`px-5 py-3.5 border-b flex items-center justify-between gap-4 ${
                    isLight ? 'border-slate-200' : 'border-neutral-800/70'
                  }`}
                >
                  <div>
                    <div className="text-sm font-medium">{user.email}</div>
                    <div className={`text-xs ${mutedText}`}>Workspace Owner · Active</div>
                  </div>
                  <span className="text-xs font-semibold text-indigo-400">Owner</span>
                </div>

                {loadingMembers ? (
                  <div className="p-5 space-y-3">
                    {[0, 1].map((i) => (
                      <div key={i} className="h-10 rounded-lg bg-slate-700/20 animate-pulse" />
                    ))}
                  </div>
                ) : members.length === 0 ? (
                  <div className="p-10 text-center space-y-2">
                    <Users className="w-7 h-7 text-slate-500 mx-auto" />
                    <div className="text-sm font-medium">No invited collaborators yet</div>
                    <p className={`text-xs ${mutedText}`}>
                      Use the invite form above to add teammates to this workspace.
                    </p>
                  </div>
                ) : (
                  <div className="divide-y divide-neutral-800/60">
                    {members.map((m) => (
                      <div
                        key={m.id}
                        className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div>
                          <div className="text-sm font-medium">{m.invited_email}</div>
                          <div className={`text-xs ${mutedText}`}>
                            Status: {m.status} · Added {new Date(m.created_at).toLocaleDateString()}
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <select
                            value={m.role}
                            onChange={(e) =>
                              handleRoleChange(m.id, e.target.value as 'admin' | 'editor' | 'viewer')
                            }
                            className={`px-2.5 py-1.5 rounded-lg text-xs border cursor-pointer ${
                              isLight
                                ? 'bg-slate-50 border-slate-200 text-slate-900'
                                : 'bg-neutral-900 border-neutral-800 text-white'
                            }`}
                          >
                            <option value="admin">Admin</option>
                            <option value="editor">Editor</option>
                            <option value="viewer">Viewer</option>
                          </select>
                          <button
                            type="button"
                            onClick={() => handleRemoveMember(m.id, m.invited_email)}
                            title="Remove member"
                            className="p-2 rounded-lg text-rose-400 hover:bg-rose-950/40 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* SECTION 3: USAGE DASHBOARD & EXPORTABLE REPORTS */}
          {activeSection === 'usage' && (
            <div className="space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h1 className="text-2xl font-bold tracking-tight">Usage &amp; Exportable Reports</h1>
                  <p className={`text-sm mt-1 ${mutedText}`}>
                    Monthly workspace activity metered in Supabase PostgreSQL.
                  </p>
                </div>

                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    disabled={exportingFormat !== null}
                    onClick={() => handleExportReport('csv')}
                    className={`min-h-[40px] px-4 py-2 rounded-lg text-xs font-semibold border inline-flex items-center gap-2 cursor-pointer disabled:opacity-60 ${
                      isLight
                        ? 'bg-white border-slate-200 hover:bg-slate-100 text-slate-800'
                        : 'bg-white/[0.04] border-white/10 hover:bg-white/[0.08] text-white'
                    }`}
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>{exportingFormat === 'csv' ? 'Exporting...' : 'Download CSV'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={exportingFormat !== null}
                    onClick={() => handleExportReport('json')}
                    className="min-h-[40px] px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>{exportingFormat === 'json' ? 'Exporting...' : 'Download JSON'}</span>
                  </button>
                </div>
              </div>

              {loadingUsage ? (
                <div className={`h-72 rounded-xl border p-6 animate-pulse ${surfaceClass}`} />
              ) : (
                <div className={`rounded-xl border p-6 space-y-4 ${surfaceClass}`}>
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-semibold">Activity Distribution</h2>
                    <span className={`text-xs font-mono tabular-nums ${mutedText}`}>
                      Plan:{' '}
                      {userPlan === 'free'
                        ? 'Free (5 docs/mo)'
                        : userPlan === 'team' || userPlan === 'developer'
                        ? 'Team (₹1,599/mo)'
                        : 'Pro (₹799/mo)'}
                    </span>
                  </div>
                  <div className="h-64 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={chartData}>
                        <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.15)" />
                        <XAxis dataKey="name" stroke="#94a3b8" fontSize={12} />
                        <YAxis stroke="#94a3b8" fontSize={12} allowDecimals={false} />
                        <Tooltip
                          contentStyle={{
                            backgroundColor: isLight ? '#ffffff' : '#0e111b',
                            borderColor: isLight ? '#e2e8f0' : '#262626',
                            borderRadius: '8px',
                            fontSize: '12px',
                          }}
                        />
                        <Bar dataKey="count" fill="#6366f1" radius={[6, 6, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              )}

              <div className={`rounded-xl border overflow-hidden ${surfaceClass}`}>
                <div
                  className={`px-5 py-3.5 border-b text-sm font-semibold ${
                    isLight ? 'border-slate-200' : 'border-neutral-800'
                  }`}
                >
                  Recent Usage Events
                </div>
                {!usage?.events || usage.events.length === 0 ? (
                  <div className="p-10 text-center space-y-2">
                    <BarChart3 className="w-7 h-7 text-slate-500 mx-auto" />
                    <div className="text-sm font-medium">No usage events recorded yet this month</div>
                    <p className={`text-xs ${mutedText}`}>
                      AI Copilot requests and sandboxed code executions are logged here automatically.
                    </p>
                  </div>
                ) : (
                  <div className="divide-y divide-neutral-800/60">
                    {usage.events.slice(0, 20).map((ev) => (
                      <div
                        key={ev.id}
                        className="px-5 py-3 flex items-center justify-between text-xs"
                      >
                        <div className="font-mono font-medium">{ev.action_type}</div>
                        <div className={`font-mono tabular-nums ${mutedText}`}>
                          {new Date(ev.created_at).toLocaleString()}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* SECTION 4: USER PROFILE & SUBSCRIPTION SETTINGS */}
          {activeSection === 'profile' && (
            <div className="space-y-6 max-w-3xl">
              <div>
                <h1 className="text-2xl font-bold tracking-tight">Profile &amp; Settings</h1>
                <p className={`text-sm mt-1 ${mutedText}`}>
                  Manage your Supabase account profile, editor preferences, and subscription tier.
                </p>
              </div>

              {loadingProfile ? (
                <div className={`h-60 rounded-xl border p-6 animate-pulse ${surfaceClass}`} />
              ) : (
                <form
                  onSubmit={handleSaveProfile}
                  className={`rounded-xl border p-6 space-y-4 ${surfaceClass}`}
                >
                  <div className="text-sm font-semibold">Account Details</div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className={`block text-xs font-medium mb-1.5 ${mutedText}`}>
                        Full name
                      </label>
                      <input
                        type="text"
                        value={fullNameInput}
                        onChange={(e) => setFullNameInput(e.target.value)}
                        className={`w-full min-h-[40px] px-3.5 py-2 rounded-lg text-xs border focus:outline-none focus:border-indigo-500 ${
                          isLight
                            ? 'bg-slate-50 border-slate-200 text-slate-900'
                            : 'bg-neutral-900 border-neutral-800 text-white'
                        }`}
                      />
                    </div>
                    <div>
                      <label className={`block text-xs font-medium mb-1.5 ${mutedText}`}>
                        Email address
                      </label>
                      <input
                        type="email"
                        value={profile?.email || user.email || ''}
                        disabled
                        className={`w-full min-h-[40px] px-3.5 py-2 rounded-lg text-xs border opacity-70 ${
                          isLight
                            ? 'bg-slate-100 border-slate-200 text-slate-700'
                            : 'bg-neutral-950 border-neutral-800 text-slate-400'
                        }`}
                      />
                    </div>
                  </div>

                  <div>
                    <label className={`block text-xs font-medium mb-1.5 ${mutedText}`}>
                      Avatar URL (optional)
                    </label>
                    <input
                      type="url"
                      value={avatarUrlInput}
                      onChange={(e) => setAvatarUrlInput(e.target.value)}
                      placeholder="https://example.com/avatar.jpg"
                      className={`w-full min-h-[40px] px-3.5 py-2 rounded-lg text-xs border focus:outline-none focus:border-indigo-500 ${
                        isLight
                          ? 'bg-slate-50 border-slate-200 text-slate-900'
                          : 'bg-neutral-900 border-neutral-800 text-white'
                      }`}
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                    <button
                      type="button"
                      onClick={onOpenEditorSettings}
                      className={`px-3.5 py-2 rounded-lg text-xs font-medium border inline-flex items-center gap-2 cursor-pointer ${
                        isLight
                          ? 'border-slate-200 hover:bg-slate-100 text-slate-700'
                          : 'border-white/10 hover:bg-white/[0.06] text-slate-300'
                      }`}
                    >
                      <Sliders className="w-3.5 h-3.5" />
                      <span>Open Editor Preferences</span>
                    </button>

                    <button
                      type="submit"
                      disabled={savingProfile}
                      className="min-h-[40px] px-5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
                    >
                      {savingProfile ? 'Saving...' : 'Save Profile'}
                    </button>
                  </div>
                </form>
              )}

              {/* Subscription Management */}
              <div className={`rounded-xl border p-6 space-y-4 ${surfaceClass}`}>
                <div className="flex items-center justify-between">
                  <div>
                    <div className="text-sm font-semibold">Subscription Tier</div>
                    <p className={`text-xs mt-0.5 ${mutedText}`}>
                      Choose between Free (₹0 · 5 MB), Pro (₹799/month · 15 MB), or Team (₹1,599/month · 30 MB).
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <button
                    type="button"
                    onClick={() => handleTierSwitch('free')}
                    className={`p-4 rounded-xl border text-left transition-colors cursor-pointer space-y-2 ${
                      userPlan === 'free'
                        ? 'border-indigo-500 bg-indigo-600/10'
                        : isLight
                        ? 'border-slate-200 hover:bg-slate-50'
                        : 'border-white/10 hover:bg-white/[0.03]'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-semibold">Free</span>
                      {userPlan === 'free' && <Check className="w-4 h-4 text-indigo-400" />}
                    </div>
                    <div className="text-lg font-bold font-mono tabular-nums">₹0 / month</div>
                    <div className={`text-xs ${mutedText}`}>Up to 5 documents/month · 5 MB cap</div>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleTierSwitch('pro')}
                    className={`p-4 rounded-xl border text-left transition-colors cursor-pointer space-y-2 ${
                      userPlan === 'pro'
                        ? 'border-indigo-500 bg-indigo-600/10'
                        : isLight
                        ? 'border-slate-200 hover:bg-slate-50'
                        : 'border-white/10 hover:bg-white/[0.03]'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-semibold">Pro</span>
                      {userPlan === 'pro' && <Check className="w-4 h-4 text-indigo-400" />}
                    </div>
                    <div className="text-lg font-bold font-mono tabular-nums">₹799 / month</div>
                    <div className="text-[11px] font-medium text-indigo-600 dark:text-indigo-300">
                      incl. 18% GST / regional VAT
                    </div>
                    <div className={`text-xs ${mutedText}`}>
                      Unlimited documents, AI canvas &amp; 15 MB storage
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleTierSwitch('team')}
                    className={`p-4 rounded-xl border text-left transition-colors cursor-pointer space-y-2 ${
                      userPlan === 'team' || userPlan === 'developer'
                        ? 'border-sky-500 bg-sky-600/10'
                        : isLight
                        ? 'border-slate-200 hover:bg-slate-50'
                        : 'border-white/10 hover:bg-white/[0.03]'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-semibold">Team</span>
                      {(userPlan === 'team' || userPlan === 'developer') && (
                        <Check className="w-4 h-4 text-sky-400" />
                      )}
                    </div>
                    <div className="text-lg font-bold font-mono tabular-nums">₹1,599 / month</div>
                    <div className="text-[11px] font-medium text-sky-600 dark:text-sky-300">
                      incl. 18% GST / regional VAT
                    </div>
                    <div className={`text-xs ${mutedText}`}>
                      Up to 5 team seats, RBAC &amp; 30 MB storage
                    </div>
                  </button>
                </div>

                <p className={`text-[11px] leading-relaxed pt-1 ${mutedText}`}>
                  <strong>Cancellation Rights:</strong> {COMPANY_DETAILS.cancellationNotice}
                </p>
              </div>

              {/* UNISON Legal Verifications, Consent & GDPR Data Rights */}
              <div className={`rounded-xl border p-6 space-y-5 ${surfaceClass}`}>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="text-sm font-semibold flex items-center gap-2">
                      <ShieldCheck className="w-4 h-4 text-emerald-400" />
                      <span>UNISON Legal Verifications &amp; GDPR Data Rights</span>
                    </div>
                    <p className={`text-xs mt-0.5 ${mutedText}`}>
                      Inspect verified consent timestamps, manage marketing opt-in, export personal records, or exercise Article 17 erasure.
                    </p>
                  </div>
                  {onOpenLegalPortal && (
                    <button
                      type="button"
                      onClick={() => onOpenLegalPortal('privacy-policy')}
                      className={`px-3.5 py-2 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                        isLight
                          ? 'border-slate-200 hover:bg-slate-100 text-slate-800'
                          : 'border-white/12 hover:bg-white/[0.06] text-slate-200'
                      }`}
                    >
                      Open UNISON Legal Portal (01-15)
                    </button>
                  )}
                </div>

                {/* Live Verification Status Strip */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  <div
                    className={`p-3.5 rounded-xl border ${
                      isLight ? 'bg-slate-50 border-slate-200' : 'bg-black/30 border-white/10'
                    }`}
                  >
                    <div className={mutedText}>Terms &amp; Privacy (v{legalStatus?.termsVersion || '2026.1'})</div>
                    <div className="font-semibold mt-1">
                      {legalStatus?.termsAcceptedAt
                        ? `Verified ${new Date(legalStatus.termsAcceptedAt).toLocaleDateString()}`
                        : 'Pending Verification'}
                    </div>
                  </div>
                  <div
                    className={`p-3.5 rounded-xl border ${
                      isLight ? 'bg-slate-50 border-slate-200' : 'bg-black/30 border-white/10'
                    }`}
                  >
                    <div className={mutedText}>Cookie Consent (04)</div>
                    <div className="font-semibold mt-1">
                      {legalStatus?.cookieConsent?.diagnostics
                        ? 'Essential + Prefs + Diagnostics'
                        : legalStatus?.cookieConsent?.preferences !== false
                        ? 'Essential + Preferences'
                        : 'Essential Only'}
                    </div>
                  </div>
                  <div
                    className={`p-3.5 rounded-xl border ${
                      isLight ? 'bg-slate-50 border-slate-200' : 'bg-black/30 border-white/10'
                    }`}
                  >
                    <div className={mutedText}>Marketing Consent (06)</div>
                    <div className="font-semibold mt-1">
                      {legalStatus?.marketingConsent ? 'Opted In' : 'Opted Out (Default)'}
                    </div>
                  </div>
                </div>

                {/* Action Controls */}
                <div className="flex flex-wrap items-center gap-2.5 pt-1">
                  <button
                    type="button"
                    disabled={savingLegal}
                    onClick={async () => {
                      setSavingLegal(true);
                      try {
                        const res = await recordLegalConsent({
                          termsAccepted: true,
                          privacyAccepted: true,
                          dpaAccepted: userPlan === 'team' || userPlan === 'developer',
                          documentCode: '01-02',
                          action: 'PROFILE_LEGAL_REVERIFIED',
                        });
                        if (res?.verified) {
                          await loadLegal();
                          onShowToast('UNISON legal verification recorded');
                        }
                      } finally {
                        setSavingLegal(false);
                      }
                    }}
                    className="px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
                  >
                    {legalStatus?.termsAcceptedAt ? 'Re-Verify Legal Consent' : 'Verify Terms & Privacy'}
                  </button>

                  <button
                    type="button"
                    disabled={savingLegal}
                    onClick={async () => {
                      setSavingLegal(true);
                      const nextOpt = !legalStatus?.marketingConsent;
                      try {
                        const res = await recordLegalConsent({
                          marketingConsent: nextOpt,
                          documentCode: '06',
                          action: nextOpt ? 'MARKETING_OPT_IN' : 'MARKETING_OPT_OUT',
                        });
                        if (res?.verified) {
                          await loadLegal();
                          onShowToast(
                            nextOpt
                              ? 'Marketing Consent enabled'
                              : 'Marketing Consent withdrawn'
                          );
                        }
                      } finally {
                        setSavingLegal(false);
                      }
                    }}
                    className={`px-3.5 py-2 rounded-lg border text-xs font-medium cursor-pointer disabled:opacity-60 ${
                      isLight
                        ? 'border-slate-200 hover:bg-slate-100 text-slate-800'
                        : 'border-white/12 hover:bg-white/[0.06] text-slate-200'
                    }`}
                  >
                    {legalStatus?.marketingConsent ? 'Withdraw Marketing Consent' : 'Opt In to Product Updates'}
                  </button>

                  {onOpenLegalPortal && (
                    <button
                      type="button"
                      onClick={() => onOpenLegalPortal('cookie-consent')}
                      className={`px-3.5 py-2 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer ${
                        isLight
                          ? 'border-slate-200 hover:bg-slate-100 text-slate-800'
                          : 'border-white/12 hover:bg-white/[0.06] text-slate-200'
                      }`}
                    >
                      <Cookie className="w-3.5 h-3.5" />
                      <span>Cookie Preferences</span>
                    </button>
                  )}

                  <button
                    type="button"
                    disabled={exportingGdpr}
                    onClick={async () => {
                      setExportingGdpr(true);
                      try {
                        const ok = await exportPersonalDataBundle();
                        onShowToast(
                          ok
                            ? 'Downloaded GDPR Personal Data JSON archive'
                            : 'Unable to export personal data archive'
                        );
                      } finally {
                        setExportingGdpr(false);
                      }
                    }}
                    className={`px-3.5 py-2 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 ${
                      isLight
                        ? 'border-slate-200 hover:bg-slate-100 text-slate-800'
                        : 'border-white/12 hover:bg-white/[0.06] text-slate-200'
                    }`}
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>{exportingGdpr ? 'Exporting...' : 'Export My Data (GDPR Art. 20)'}</span>
                  </button>
                </div>

                {/* GDPR Article 17 Right to Erasure Zone */}
                <div
                  className={`pt-4 border-t ${
                    isLight ? 'border-slate-200' : 'border-neutral-800'
                  } space-y-3`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-xs font-semibold text-rose-400">
                        Permanent Account &amp; Data Deletion (GDPR Article 17)
                      </div>
                      <p className={`text-xs ${mutedText}`}>
                        Cascades irreversible erasure across all workspaces, documents, versions, usage events, and credentials.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setShowErasureForm((v) => !v);
                        setErasureError(null);
                      }}
                      className="px-3.5 py-2 rounded-lg border border-rose-500/40 bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>{showErasureForm ? 'Cancel Deletion' : 'Request Account Erasure'}</span>
                    </button>
                  </div>

                  {showErasureForm && (
                    <form
                      onSubmit={async (e) => {
                        e.preventDefault();
                        setErasingAccount(true);
                        setErasureError(null);
                        try {
                          const res = await deleteAccountAndData(erasureEmail, erasurePhrase);
                          if (res.deleted) {
                            onShowToast('UNISON account and all personal records permanently erased.');
                            onAccountDeleted?.();
                          } else {
                            setErasureError(res.error || 'Could not delete account.');
                          }
                        } finally {
                          setErasingAccount(false);
                        }
                      }}
                      className="p-4 rounded-xl bg-rose-950/25 border border-rose-500/30 space-y-3"
                    >
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <input
                          type="email"
                          required
                          value={erasureEmail}
                          onChange={(e) => setErasureEmail(e.target.value)}
                          placeholder={`Confirm email (${user.email})`}
                          className={`px-3 py-2 rounded-lg text-xs border focus:outline-none focus:border-rose-400 ${
                            isLight
                              ? 'bg-white border-slate-300 text-slate-900'
                              : 'bg-neutral-950 border-neutral-800 text-white'
                          }`}
                        />
                        <input
                          type="text"
                          required
                          value={erasurePhrase}
                          onChange={(e) => setErasurePhrase(e.target.value)}
                          placeholder="Type DELETE MY ACCOUNT"
                          className={`px-3 py-2 rounded-lg text-xs font-mono border focus:outline-none focus:border-rose-400 ${
                            isLight
                              ? 'bg-white border-slate-300 text-slate-900'
                              : 'bg-neutral-950 border-neutral-800 text-white'
                          }`}
                        />
                      </div>
                      {erasureError && (
                        <div className="text-xs text-rose-400 flex items-center gap-1.5">
                          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                          <span>{erasureError}</span>
                        </div>
                      )}
                      <button
                        type="submit"
                        disabled={erasingAccount}
                        className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
                      >
                        {erasingAccount ? 'Erasing All Data...' : 'Confirm Permanent Account Erasure'}
                      </button>
                    </form>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </main>
    </div>
  );
};
