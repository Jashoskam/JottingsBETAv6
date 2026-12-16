import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowUpRight,
  BookOpen,
  Calendar,
  Camera,
  Check,
  CheckCircle2,
  Compass,
  Copy,
  Crown,
  Edit3,
  Eye,
  FileText,
  Folder,
  Globe,
  Layers,
  Link2,
  ListOrdered,
  Lock,
  Mail,
  MapPin,
  Radio,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  User,
  X,
} from 'lucide-react';
import type { JotDocument, PlanTier, UnisonUser, Workspace } from '../types';
import {
  buildLiveJottingUrl,
  buildLiveWorkspaceUrl,
  buildPublicProfileUrl,
  checkHandleAvailableApi,
  fetchMyProfileBundle,
  fetchPublicLiveFeedApi,
  LiveFeedBundle,
  LiveJottingSummary,
  LiveWorkspaceContextMode,
  LiveWorkspaceSummary,
  publishJottingLiveApi,
  publishWorkspaceLiveApi,
  resolveLiveWorkspaceDocuments,
  unpublishJottingLiveApi,
  unpublishWorkspaceLiveApi,
  updateMyProfile,
  UserProfileRecord,
} from '../lib/profileLiveApi';
import { isDeveloperAccount } from '../lib/supabase';
import { LIVE_PUBLISHING_ENABLED } from '../utils/featureFlags';

export type ProfileModalTab = 'profile' | 'publish-workspace' | 'publish-jotting' | 'explore';

interface UserProfileModalProps {
  isOpen: boolean;
  initialTab?: ProfileModalTab;
  user: UnisonUser;
  userPlan: PlanTier;
  isProUser: boolean;
  workspaces: Workspace[];
  activeWorkspaceId: string;
  documents: JotDocument[];
  workspaceContextByWs?: Record<string, string[]>;
  currentDocId?: string;
  profile: UserProfileRecord | null;
  liveWorkspaces: LiveWorkspaceSummary[];
  liveJottings: LiveJottingSummary[];
  onClose: () => void;
  onProfileBundleUpdated: (bundle: {
    profile: UserProfileRecord;
    liveWorkspaces: LiveWorkspaceSummary[];
    liveJottings: LiveJottingSummary[];
  }) => void;
  onOpenPlanModal: () => void;
  onNavigateToPublicRoute: (searchQuery: string) => void;
}

interface AccentTheme {
  id: string;
  label: string;
  bg: string;
  text: string;
  bar: string;
  coverGradient: string;
}

const ACCENT_OPTIONS: AccentTheme[] = [
  {
    id: 'indigo',
    label: 'Indigo',
    bg: 'bg-indigo-600',
    text: 'text-indigo-600 dark:text-indigo-300',
    bar: 'bg-indigo-500',
    coverGradient:
      'from-indigo-100 via-sky-50 to-violet-100 dark:from-indigo-950/90 dark:via-[#11152c] dark:to-violet-950/80',
  },
  {
    id: 'sky',
    label: 'Sky',
    bg: 'bg-sky-600',
    text: 'text-sky-600 dark:text-sky-300',
    bar: 'bg-sky-500',
    coverGradient:
      'from-sky-100 via-cyan-50 to-indigo-100 dark:from-sky-950/90 dark:via-[#0d1829] dark:to-cyan-950/80',
  },
  {
    id: 'emerald',
    label: 'Emerald',
    bg: 'bg-emerald-600',
    text: 'text-emerald-600 dark:text-emerald-300',
    bar: 'bg-emerald-500',
    coverGradient:
      'from-emerald-100 via-teal-50 to-sky-100 dark:from-emerald-950/90 dark:via-[#0b1f1c] dark:to-teal-950/80',
  },
  {
    id: 'violet',
    label: 'Violet',
    bg: 'bg-violet-600',
    text: 'text-violet-600 dark:text-violet-300',
    bar: 'bg-violet-500',
    coverGradient:
      'from-violet-100 via-fuchsia-50 to-indigo-100 dark:from-violet-950/90 dark:via-[#19112b] dark:to-fuchsia-950/80',
  },
  {
    id: 'amber',
    label: 'Amber',
    bg: 'bg-amber-600',
    text: 'text-amber-700 dark:text-amber-300',
    bar: 'bg-amber-500',
    coverGradient:
      'from-amber-100 via-orange-50 to-rose-100 dark:from-amber-950/85 dark:via-[#21170d] dark:to-orange-950/80',
  },
  {
    id: 'rose',
    label: 'Rose',
    bg: 'bg-rose-600',
    text: 'text-rose-600 dark:text-rose-300',
    bar: 'bg-rose-500',
    coverGradient:
      'from-rose-100 via-pink-50 to-amber-100 dark:from-rose-950/90 dark:via-[#241019] dark:to-pink-950/80',
  },
  {
    id: 'slate',
    label: 'Slate',
    bg: 'bg-slate-700',
    text: 'text-slate-700 dark:text-slate-300',
    bar: 'bg-slate-500',
    coverGradient:
      'from-slate-200 via-slate-100 to-zinc-200 dark:from-slate-900 dark:via-[#12151d] dark:to-zinc-900',
  },
];

export function getAccentBgClass(accent?: string): string {
  return ACCENT_OPTIONS.find((a) => a.id === accent)?.bg || 'bg-indigo-600';
}

function getAccentTheme(accent?: string): AccentTheme {
  return ACCENT_OPTIONS.find((a) => a.id === accent) || ACCENT_OPTIONS[0];
}

function estimateWordCount(docs: JotDocument[]): number {
  let words = 0;
  for (const doc of docs) {
    if (doc.title) {
      words += doc.title.trim().split(/\s+/).filter(Boolean).length;
    }
    for (const block of doc.blocks || []) {
      const text =
        (typeof block.content === 'string' ? block.content : '') +
        ' ' +
        (typeof block.bannerTitle === 'string' ? block.bannerTitle : '') +
        ' ' +
        (typeof block.customSummary === 'string' ? block.customSummary : '');
      const cleaned = text.replace(/[#*_`~>\[\]()]/g, ' ').trim();
      if (cleaned) {
        words += cleaned.split(/\s+/).filter(Boolean).length;
      }
    }
  }
  return words;
}

function formatCompactDate(iso?: string): string {
  if (!iso) return 'Recently';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return 'Recently';
  const diffMs = Date.now() - dt.getTime();
  const diffMin = Math.floor(diffMs / 60000);
  if (diffMin < 2) return 'Just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.floor(diffHr / 24);
  if (diffDays < 7) return `${diffDays}d ago`;
  return dt.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function resizeAvatarFileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read selected image.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image format.'));
      img.onload = () => {
        const size = 256;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(reader.result || ''));
          return;
        }
        const scale = Math.max(size / img.width, size / img.height);
        const drawW = img.width * scale;
        const drawH = img.height * scale;
        const offsetX = (size - drawW) / 2;
        const offsetY = (size - drawH) / 2;
        ctx.drawImage(img, offsetX, offsetY, drawW, drawH);
        resolve(canvas.toDataURL('image/jpeg', 0.86));
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

const GRAIN_SVG_URI =
  "url(\"data:image/svg+xml,%3Csvg viewBox='0 0 200 200' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.82' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)' opacity='0.55'/%3E%3C/svg%3E\")";

export const UserProfileModal: React.FC<UserProfileModalProps> = ({
  isOpen,
  initialTab = 'profile',
  user,
  userPlan,
  isProUser,
  workspaces,
  activeWorkspaceId,
  documents,
  workspaceContextByWs = {},
  currentDocId,
  profile,
  liveWorkspaces,
  liveJottings,
  onClose,
  onProfileBundleUpdated,
  onOpenPlanModal,
  onNavigateToPublicRoute,
}) => {
  const isDevAccount = isDeveloperAccount(user?.email);
  const canPublishLive = LIVE_PUBLISHING_ENABLED || isDevAccount;
  const [activeTab, setActiveTab] = useState<ProfileModalTab>(initialTab);
  const [isEditingProfile, setIsEditingProfile] = useState(false);

  // Edit profile form state
  const [displayName, setDisplayName] = useState('');
  const [handle, setHandle] = useState('');
  const [headline, setHeadline] = useState('');
  const [bio, setBio] = useState('');
  const [location, setLocation] = useState('');
  const [website, setWebsite] = useState('');
  const [avatarUrl, setAvatarUrl] = useState('');
  const [accentColor, setAccentColor] = useState('indigo');
  const [handleCheck, setHandleCheck] = useState<{
    checking: boolean;
    valid?: boolean;
    available?: boolean;
    reason?: string;
  }>({ checking: false });

  const [savingProfile, setSavingProfile] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Publish Workspace custom descriptions, context mode & custom selected doc IDs (persisted per user in localStorage)
  const wsContextPrefsStorageKey = `jotting_profile_ws_context_prefs_v1_${user?.id || 'me'}`;
  const [wsDescMap, setWsDescMap] = useState<Record<string, string>>({});
  const [wsContextModeMap, setWsContextModeMap] = useState<Record<string, LiveWorkspaceContextMode>>(() => {
    if (typeof window === 'undefined' || !window.localStorage) return {};
    try {
      const raw = window.localStorage.getItem(wsContextPrefsStorageKey);
      const parsed = raw ? JSON.parse(raw) : null;
      return parsed?.modes && typeof parsed.modes === 'object' ? parsed.modes : {};
    } catch {
      return {};
    }
  });
  const [wsCustomDocIdsMap, setWsCustomDocIdsMap] = useState<Record<string, string[]>>(() => {
    if (typeof window === 'undefined' || !window.localStorage) return {};
    try {
      const raw = window.localStorage.getItem(wsContextPrefsStorageKey);
      const parsed = raw ? JSON.parse(raw) : null;
      return parsed?.customDocIds && typeof parsed.customDocIds === 'object' ? parsed.customDocIds : {};
    } catch {
      return {};
    }
  });
  const [jottingSearch, setJottingSearch] = useState('');

  // Explore live community feed
  const [exploreFeed, setExploreFeed] = useState<LiveFeedBundle | null>(null);
  const [exploreLoading, setExploreLoading] = useState(false);

  const avatarFileInputRef = useRef<HTMLInputElement | null>(null);

  const effectiveIsPro = Boolean(
    isProUser ||
      isDevAccount ||
      profile?.isPro ||
      userPlan === 'pro' ||
      userPlan === 'team' ||
      userPlan === 'developer'
  );

  useEffect(() => {
    if (!isOpen) return;
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        const raw = window.localStorage.getItem(wsContextPrefsStorageKey);
        const parsed = raw ? JSON.parse(raw) : null;
        if (parsed?.modes && typeof parsed.modes === 'object') {
          setWsContextModeMap(parsed.modes);
        }
        if (parsed?.customDocIds && typeof parsed.customDocIds === 'object') {
          setWsCustomDocIdsMap(parsed.customDocIds);
        }
      }
    } catch {}
    const requestedTab =
      initialTab === 'explore' && !LIVE_PUBLISHING_ENABLED ? 'profile' : initialTab;
    setActiveTab(canPublishLive ? requestedTab : 'profile');
    setFeedback(null);
    setIsEditingProfile(false);
  }, [isOpen, initialTab, canPublishLive, wsContextPrefsStorageKey]);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.localStorage) return;
    try {
      window.localStorage.setItem(
        wsContextPrefsStorageKey,
        JSON.stringify({
          modes: wsContextModeMap,
          customDocIds: wsCustomDocIdsMap,
        })
      );
    } catch {}
  }, [wsContextPrefsStorageKey, wsContextModeMap, wsCustomDocIdsMap]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (isEditingProfile) {
          setIsEditingProfile(false);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, isEditingProfile, onClose]);

  useEffect(() => {
    if (!profile) {
      setDisplayName(user.name || '');
      setHandle(user.email.split('@')[0].toLowerCase().replace(/[^a-z0-9_-]/g, ''));
      setAvatarUrl(user.avatarUrl || '');
      return;
    }
    setDisplayName(profile.displayName || user.name || '');
    setHandle(profile.handle || '');
    setHeadline(profile.headline || '');
    setBio(profile.bio || '');
    setLocation(profile.location || '');
    setWebsite(profile.website || '');
    setAvatarUrl(profile.avatarUrl || user.avatarUrl || '');
    setAccentColor(profile.accentColor || 'indigo');
  }, [profile, user.name, user.email, user.avatarUrl]);

  useEffect(() => {
    if (!isOpen || activeTab !== 'explore') return;
    let cancelled = false;
    setExploreLoading(true);
    fetchPublicLiveFeedApi()
      .then((feed) => {
        if (!cancelled) setExploreFeed(feed);
      })
      .finally(() => {
        if (!cancelled) setExploreLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen, activeTab]);

  // Debounced handle availability check while editing
  useEffect(() => {
    if (!isEditingProfile) return;
    const trimmed = handle.trim().toLowerCase().replace(/^@+/, '');
    if (!trimmed || trimmed === profile?.handle) {
      setHandleCheck({ checking: false });
      return;
    }
    setHandleCheck({ checking: true });
    const timer = window.setTimeout(async () => {
      const res = await checkHandleAvailableApi(trimmed);
      setHandleCheck({
        checking: false,
        valid: res.valid,
        available: res.available,
        reason: res.reason,
      });
    }, 320);
    return () => window.clearTimeout(timer);
  }, [handle, isEditingProfile, profile?.handle]);

  const activeDocs = useMemo(() => documents.filter((d) => !d.isDeleted), [documents]);

  const totalBlocks = useMemo(
    () => activeDocs.reduce((sum, doc) => sum + (doc.blocks?.length || 0), 0),
    [activeDocs]
  );

  const totalWords = useMemo(() => estimateWordCount(activeDocs), [activeDocs]);

  const recentDocs = useMemo(
    () =>
      [...activeDocs]
        .sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''))
        .slice(0, 5),
    [activeDocs]
  );

  const workspaceBreakdown = useMemo(() => {
    const counts = new Map<string, number>();
    const fallbackWsId = workspaces[0]?.id;
    for (const doc of activeDocs) {
      const wsId = doc.workspaceId || fallbackWsId || 'default';
      counts.set(wsId, (counts.get(wsId) || 0) + 1);
    }
    return workspaces.map((ws) => ({
      workspace: ws,
      count: counts.get(ws.id) || 0,
      isActive: ws.id === activeWorkspaceId,
    }));
  }, [workspaces, activeDocs, activeWorkspaceId]);

  const liveWsByWorkspaceId = useMemo(() => {
    const map = new Map<string, LiveWorkspaceSummary>();
    for (const item of liveWorkspaces) {
      map.set(item.workspaceId, item);
    }
    return map;
  }, [liveWorkspaces]);

  const liveJotByDocId = useMemo(() => {
    const map = new Map<string, LiveJottingSummary>();
    for (const item of liveJottings) {
      map.set(item.docId, item);
    }
    return map;
  }, [liveJottings]);

  const filteredJottings = useMemo(() => {
    const q = jottingSearch.trim().toLowerCase();
    const sorted = [...activeDocs].sort((a, b) => {
      if (a.id === currentDocId) return -1;
      if (b.id === currentDocId) return 1;
      const aLive = liveJotByDocId.has(a.id) ? 1 : 0;
      const bLive = liveJotByDocId.has(b.id) ? 1 : 0;
      if (aLive !== bLive) return bLive - aLive;
      return (b.updatedAt || '').localeCompare(a.updatedAt || '');
    });
    if (!q) return sorted;
    return sorted.filter(
      (d) =>
        d.title.toLowerCase().includes(q) ||
        (d.tags || []).some((t) => t.toLowerCase().includes(q))
    );
  }, [activeDocs, currentDocId, jottingSearch, liveJotByDocId]);

  if (!isOpen) return null;

  const refreshBundle = async () => {
    const fresh = await fetchMyProfileBundle();
    if (fresh) {
      onProfileBundleUpdated(fresh);
    }
  };

  const handleCopy = (key: string, text: string) => {
    try {
      navigator.clipboard?.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleAvatarFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setFeedback({ type: 'error', text: 'Please select a valid image file (PNG, JPG, or WebP).' });
      return;
    }
    try {
      const dataUrl = await resizeAvatarFileToDataUrl(file);
      setAvatarUrl(dataUrl);
      setFeedback(null);
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Could not process avatar image.' });
    } finally {
      e.target.value = '';
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    setFeedback(null);
    const res = await updateMyProfile({
      displayName,
      handle,
      headline,
      bio,
      location,
      website,
      avatarUrl,
      accentColor,
    });
    setSavingProfile(false);
    if (res.error) {
      setFeedback({ type: 'error', text: res.error });
      return;
    }
    await refreshBundle();
    setIsEditingProfile(false);
    setFeedback({ type: 'success', text: 'Profile updated.' });
  };

  const handlePublishWorkspace = async (ws: Workspace) => {
    if (!effectiveIsPro) {
      onOpenPlanModal();
      return;
    }
    const liveEntry = liveWsByWorkspaceId.get(ws.id);
    const wsContextIds = workspaceContextByWs[ws.id] || [];
    const defaultMode: LiveWorkspaceContextMode =
      liveEntry?.contextMode || (wsContextIds.length > 0 ? 'context' : 'all');
    const contextMode: LiveWorkspaceContextMode = wsContextModeMap[ws.id] || defaultMode;
    const customDocIds = wsCustomDocIdsMap[ws.id] ?? liveEntry?.selectedDocIds ?? wsContextIds;

    const wsDocs = resolveLiveWorkspaceDocuments({
      workspaceId: ws.id,
      fallbackWorkspaceId: workspaces[0]?.id,
      allDocuments: activeDocs,
      contextMode,
      workspaceContextDocIds: wsContextIds,
      selectedDocIds: customDocIds,
    });

    if (wsDocs.length === 0) {
      setFeedback({
        type: 'error',
        text:
          contextMode === 'context'
            ? `"${ws.name}" has no notes in its Workspace Context yet. Add notes in the Workspace Context panel, or switch to All Notes / Custom Selection.`
            : contextMode === 'custom'
            ? `Select at least one note in Custom Selection before posting "${ws.name}" live.`
            : `"${ws.name}" has no active notes to publish yet.`,
      });
      return;
    }

    setBusyKey(`ws:${ws.id}`);
    setFeedback(null);
    const result = await publishWorkspaceLiveApi({
      workspace: ws,
      documents: wsDocs,
      description: wsDescMap[ws.id] ?? ws.description ?? '',
      themeAccent: profile?.accentColor || 'indigo',
      contextMode,
      contextDocIds: wsContextIds,
      selectedDocIds: contextMode === 'custom' ? customDocIds : undefined,
    });
    setBusyKey(null);
    if (result.error) {
      if (result.code === 'PRO_REQUIRED') {
        onOpenPlanModal();
      }
      setFeedback({ type: 'error', text: result.error });
      return;
    }
    await refreshBundle();
    setFeedback({
      type: 'success',
      text: `"${ws.name}" is now LIVE (${wsDocs.length} note${wsDocs.length === 1 ? '' : 's'} via ${
        contextMode === 'context'
          ? 'Workspace Context'
          : contextMode === 'custom'
          ? 'Custom Selection'
          : 'All Workspace Notes'
      })! Edits stay synced automatically.`,
    });
  };

  const handleUnpublishWorkspace = async (ws: Workspace) => {
    setBusyKey(`ws-off:${ws.id}`);
    setFeedback(null);
    await unpublishWorkspaceLiveApi(ws.id);
    await refreshBundle();
    setBusyKey(null);
    setFeedback({ type: 'success', text: `"${ws.name}" has been taken offline.` });
  };

  const handlePublishJotting = async (doc: JotDocument) => {
    if (!effectiveIsPro) {
      onOpenPlanModal();
      return;
    }
    setBusyKey(`doc:${doc.id}`);
    setFeedback(null);
    const wsName = workspaces.find((w) => w.id === doc.workspaceId)?.name || 'My Workspace';
    const result = await publishJottingLiveApi({
      doc,
      workspaceName: wsName,
    });
    setBusyKey(null);
    if (result.error) {
      if (result.code === 'PRO_REQUIRED') {
        onOpenPlanModal();
      }
      setFeedback({ type: 'error', text: result.error });
      return;
    }
    await refreshBundle();
    setFeedback({
      type: 'success',
      text: `"${doc.title}" is now posted LIVE to your profile!`,
    });
  };

  const handleUnpublishJotting = async (docId: string, title: string) => {
    setBusyKey(`doc-off:${docId}`);
    setFeedback(null);
    await unpublishJottingLiveApi(docId);
    await refreshBundle();
    setBusyKey(null);
    setFeedback({ type: 'success', text: `"${title}" was removed from your live posts.` });
  };

  const shownDisplayName =
    (isEditingProfile ? displayName : profile?.displayName) ||
    user.name ||
    user.email.split('@')[0];
  const shownHandle =
    (isEditingProfile ? handle : profile?.handle) ||
    user.email.split('@')[0].toLowerCase().replace(/[^a-z0-9_-]/g, '');
  const shownAvatar = isEditingProfile ? avatarUrl : profile?.avatarUrl || user.avatarUrl || '';
  const activeAccentTheme = getAccentTheme(isEditingProfile ? accentColor : profile?.accentColor);
  const publicProfileUrl = buildPublicProfileUrl(shownHandle);
  const activeWorkspaceName =
    workspaces.find((w) => w.id === activeWorkspaceId)?.name || workspaces[0]?.name || 'My Workspace';
  const planBadgeText =
    userPlan === 'developer'
      ? 'DEVELOPER'
      : userPlan === 'team'
      ? 'TEAM'
      : effectiveIsPro
      ? 'PRO'
      : 'FREE';

  const initials = shownDisplayName
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0])
    .join('')
    .toUpperCase() || 'JL';

  return (
    <div
      className="fixed inset-0 z-[120] bg-slate-950/60 dark:bg-black/80 backdrop-blur-md flex items-center justify-center p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label="JottingLabs Author Profile"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-4xl max-h-[90vh] bg-white dark:bg-[#0b0d13] border border-slate-200/90 dark:border-white/[0.1] rounded-2xl shadow-2xl flex flex-col overflow-hidden text-slate-900 dark:text-neutral-100">
        {/* Refined Studio Modal Top Bar */}
        <div className="flex items-center justify-between gap-3 px-5 py-3.5 border-b border-slate-200/80 dark:border-white/[0.08] bg-white/90 dark:bg-[#0d1018]/90 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className={`w-2 h-2 rounded-full ${activeAccentTheme.bar} shrink-0`} />
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-neutral-400">
              Author Profile
            </span>
            <span className="text-slate-300 dark:text-neutral-700">/</span>
            <span className="text-xs font-mono font-medium text-slate-800 dark:text-neutral-200 truncate">
              @{shownHandle}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => handleCopy('profile-url', publicProfileUrl)}
              className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50/70 dark:bg-white/[0.03] hover:bg-slate-100 dark:hover:bg-white/[0.07] text-xs font-medium text-slate-700 dark:text-neutral-200 transition-colors cursor-pointer whitespace-nowrap"
            >
              {copiedKey === 'profile-url' ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-500" />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <Link2 className="w-3.5 h-3.5" />
                  <span>Copy Link</span>
                </>
              )}
            </button>
            {canPublishLive && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onNavigateToPublicRoute(`?profile=${encodeURIComponent(shownHandle)}`);
                }}
                className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-white hover:bg-slate-800 dark:hover:bg-neutral-200 text-white dark:text-neutral-950 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
              >
                <Globe className="w-3.5 h-3.5" />
                <span>Public Page</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close profile modal"
              title="Close (Esc)"
              className="p-1.5 rounded-lg text-slate-500 dark:text-neutral-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/[0.08] transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        {canPublishLive && (
          <div className="flex items-center gap-1 px-5 pt-2 border-b border-slate-200 dark:border-white/[0.08] overflow-x-auto shrink-0">
            {[
              { id: 'profile' as ProfileModalTab, label: 'My Profile', icon: User },
              {
                id: 'publish-workspace' as ProfileModalTab,
                label: 'Live Workspaces',
                icon: Layers,
                badge: liveWorkspaces.length > 0 ? String(liveWorkspaces.length) : undefined,
              },
              {
                id: 'publish-jotting' as ProfileModalTab,
                label: 'Live Jottings',
                icon: FileText,
                badge: liveJottings.length > 0 ? String(liveJottings.length) : undefined,
              },
              ...(LIVE_PUBLISHING_ENABLED
                ? [{ id: 'explore' as ProfileModalTab, label: 'Explore Live', icon: Compass }]
                : []),
            ].map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(tab.id);
                    setFeedback(null);
                  }}
                  className={`inline-flex items-center gap-2 px-3.5 py-2.5 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
                    active
                      ? 'border-indigo-600 dark:border-indigo-400 text-indigo-700 dark:text-white'
                      : 'border-transparent text-slate-500 dark:text-neutral-400 hover:text-slate-900 dark:hover:text-neutral-200'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{tab.label}</span>
                  {tab.badge && (
                    <span className="font-mono text-[10px] text-emerald-600 dark:text-emerald-400">
                      {tab.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        )}

        {/* Inline Feedback Toast */}
        {feedback && (
          <div
            className={`mx-5 mt-4 px-3.5 py-2.5 rounded-xl border text-xs flex items-center justify-between gap-2 shrink-0 ${
              feedback.type === 'success'
                ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-500/35 text-emerald-800 dark:text-emerald-200'
                : 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-500/35 text-rose-800 dark:text-rose-200'
            }`}
          >
            <div className="flex items-center gap-2">
              {feedback.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
              )}
              <span>{feedback.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setFeedback(null)}
              className="p-0.5 opacity-70 hover:opacity-100 cursor-pointer"
              aria-label="Dismiss message"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto custom-scrollbar">
          {/* TAB 1: MY PROFILE */}
          {activeTab === 'profile' && (
            <div className="p-5 sm:p-6 space-y-6">
              {!isEditingProfile ? (
                <>
                  {/* Elevated Editorial Profile Card with Atmospheric Accent Cover */}
                  <div className="rounded-2xl border border-slate-200/90 dark:border-white/[0.09] bg-white dark:bg-[#0f121b] overflow-hidden shadow-sm">
                    {/* Atmospheric Grainy Accent Cover */}
                    <div
                      className={`relative h-28 sm:h-32 bg-gradient-to-br ${activeAccentTheme.coverGradient} border-b border-slate-200/70 dark:border-white/[0.07]`}
                    >
                      <div
                        className="absolute inset-0 opacity-[0.26] dark:opacity-[0.22] pointer-events-none mix-blend-overlay"
                        style={{ backgroundImage: GRAIN_SVG_URI, backgroundSize: '180px 180px' }}
                      />
                      <div className="absolute top-3.5 right-4 flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setIsEditingProfile(true)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/90 dark:bg-black/45 hover:bg-white dark:hover:bg-black/65 backdrop-blur-md border border-slate-200/90 dark:border-white/[0.14] text-xs font-semibold text-slate-900 dark:text-white shadow-sm transition-colors cursor-pointer whitespace-nowrap"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          <span>Edit Profile</span>
                        </button>
                      </div>
                    </div>

                    {/* Identity Content */}
                    <div className="px-5 sm:px-6 pb-6">
                      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 -mt-10 sm:-mt-11 mb-4">
                        {/* Overlapping Avatar */}
                        <div className="relative w-20 h-20 sm:w-22 sm:h-22 shrink-0">
                          {shownAvatar ? (
                            <img
                              src={shownAvatar}
                              alt={shownDisplayName}
                              referrerPolicy="no-referrer"
                              className="w-20 h-20 sm:w-22 sm:h-22 rounded-2xl object-cover ring-4 ring-white dark:ring-[#0f121b] shadow-lg bg-slate-100 dark:bg-slate-900"
                            />
                          ) : (
                            <div
                              className={`w-20 h-20 sm:w-22 sm:h-22 rounded-2xl ${activeAccentTheme.bg} text-white font-bold text-2xl tracking-tight flex items-center justify-center ring-4 ring-white dark:ring-[#0f121b] shadow-lg`}
                            >
                              {initials}
                            </div>
                          )}
                          <span
                            title="Account Active"
                            className="absolute -bottom-0.5 -right-0.5 w-4 h-4 rounded-full bg-emerald-500 ring-[3px] ring-white dark:ring-[#0f121b]"
                          />
                        </div>

                        {/* Plan & Upgrade Quick Row */}
                        <div className="flex flex-wrap items-center gap-3 text-xs sm:pb-1">
                          <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold tracking-wider text-slate-700 dark:text-neutral-200">
                            {effectiveIsPro ? (
                              <Crown className="w-3.5 h-3.5 text-amber-500" />
                            ) : (
                              <Sparkles className="w-3.5 h-3.5 text-slate-400 dark:text-neutral-500" />
                            )}
                            <span>{planBadgeText} PLAN</span>
                          </span>
                          <span className="text-slate-300 dark:text-neutral-700">·</span>
                          <button
                            type="button"
                            onClick={onOpenPlanModal}
                            className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer whitespace-nowrap"
                          >
                            <span>{effectiveIsPro ? 'Manage Plan' : 'Upgrade to Pro'}</span>
                            <ArrowUpRight className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      {/* Name, Handle, Headline, Bio */}
                      <div className="space-y-2.5">
                        <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
                          <h3 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-950 dark:text-white">
                            {shownDisplayName}
                          </h3>
                          <span className="text-xs font-mono text-slate-500 dark:text-neutral-400">
                            @{shownHandle}
                          </span>
                        </div>

                        {profile?.headline ? (
                          <p className={`text-sm font-medium ${activeAccentTheme.text}`}>
                            {profile.headline}
                          </p>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setIsEditingProfile(true)}
                            className="text-xs text-slate-400 dark:text-neutral-500 hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors cursor-pointer"
                          >
                            + Add a role or headline (e.g. Systems Researcher · Builder)
                          </button>
                        )}

                        <p className="text-sm text-slate-600 dark:text-neutral-300 max-w-2xl leading-relaxed">
                          {profile?.bio ||
                            'Add a concise bio describing what you write, research, or engineer inside JottingLabs.'}
                        </p>

                        {/* Clean Typographic Metadata Strip */}
                        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 pt-2 text-xs text-slate-500 dark:text-neutral-400">
                          <span className="inline-flex items-center gap-1.5">
                            <Mail className="w-3.5 h-3.5 text-slate-400 dark:text-neutral-500" />
                            <span>{user.email}</span>
                          </span>
                          {profile?.location && (
                            <span className="inline-flex items-center gap-1.5">
                              <MapPin className="w-3.5 h-3.5 text-slate-400 dark:text-neutral-500" />
                              <span>{profile.location}</span>
                            </span>
                          )}
                          {profile?.website && (
                            <a
                              href={profile.website}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1.5 text-indigo-600 dark:text-indigo-400 hover:underline"
                            >
                              <Globe className="w-3.5 h-3.5" />
                              <span>{profile.website.replace(/^https?:\/\//, '')}</span>
                            </a>
                          )}
                          {profile?.createdAt && (
                            <span className="inline-flex items-center gap-1.5">
                              <Calendar className="w-3.5 h-3.5 text-slate-400 dark:text-neutral-500" />
                              <span>
                                Joined{' '}
                                {new Date(profile.createdAt).toLocaleDateString(undefined, {
                                  month: 'short',
                                  year: 'numeric',
                                })}
                              </span>
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Studio Knowledge Metrics Strip (4-Column Bento, Tabular Numerals) */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div className="rounded-xl border border-slate-200/80 dark:border-white/[0.08] bg-slate-50/70 dark:bg-white/[0.02] px-4 py-3.5">
                      <div className="text-[11px] font-medium text-slate-500 dark:text-neutral-400">
                        Workspaces
                      </div>
                      <div className="text-2xl font-bold tracking-tight text-slate-950 dark:text-white tabular-nums mt-1">
                        {workspaces.length}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-neutral-500 truncate mt-0.5">
                        Active: {activeWorkspaceName}
                      </div>
                    </div>

                    <div className="rounded-xl border border-slate-200/80 dark:border-white/[0.08] bg-slate-50/70 dark:bg-white/[0.02] px-4 py-3.5">
                      <div className="text-[11px] font-medium text-slate-500 dark:text-neutral-400">
                        Total Jottings
                      </div>
                      <div className="text-2xl font-bold tracking-tight text-slate-950 dark:text-white tabular-nums mt-1">
                        {activeDocs.length}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-neutral-500 mt-0.5">
                        Active documents
                      </div>
                    </div>

                    <div className="rounded-xl border border-slate-200/80 dark:border-white/[0.08] bg-slate-50/70 dark:bg-white/[0.02] px-4 py-3.5">
                      <div className="text-[11px] font-medium text-slate-500 dark:text-neutral-400">
                        Blocks Authored
                      </div>
                      <div className="text-2xl font-bold tracking-tight text-slate-950 dark:text-white tabular-nums mt-1">
                        {totalBlocks.toLocaleString()}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-neutral-500 mt-0.5">
                        Notes, math &amp; code
                      </div>
                    </div>

                    <div className="rounded-xl border border-slate-200/80 dark:border-white/[0.08] bg-slate-50/70 dark:bg-white/[0.02] px-4 py-3.5">
                      <div className="text-[11px] font-medium text-slate-500 dark:text-neutral-400">
                        Words Written
                      </div>
                      <div className="text-2xl font-bold tracking-tight text-slate-950 dark:text-white tabular-nums mt-1">
                        {totalWords.toLocaleString()}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-neutral-500 mt-0.5">
                        Across your vault
                      </div>
                    </div>
                  </div>

                  {/* Two-Column Author Activity Overview: Workspaces & Recent Jottings */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {/* Workspaces Distribution */}
                    <div className="rounded-2xl border border-slate-200/80 dark:border-white/[0.08] bg-white dark:bg-[#0f121b] p-4 sm:p-5 space-y-3.5">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-white">
                          <Folder className="w-3.5 h-3.5 text-slate-500 dark:text-neutral-400" />
                          <span>Workspaces</span>
                        </div>
                        <span className="font-mono text-[11px] text-slate-400 dark:text-neutral-500 tabular-nums">
                          {workspaces.length} total
                        </span>
                      </div>

                      <div className="space-y-3">
                        {workspaceBreakdown.slice(0, 6).map(({ workspace, count, isActive }) => {
                          const ratio =
                            activeDocs.length > 0 ? Math.max(4, Math.round((count / activeDocs.length) * 100)) : 0;
                          return (
                            <div key={workspace.id} className="space-y-1.5">
                              <div className="flex items-center justify-between gap-2 text-xs">
                                <div className="flex items-center gap-2 min-w-0">
                                  <span
                                    className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                                      isActive ? 'bg-emerald-500' : 'bg-slate-300 dark:bg-neutral-700'
                                    }`}
                                  />
                                  <span className="font-medium text-slate-800 dark:text-neutral-200 truncate">
                                    {workspace.name}
                                  </span>
                                  {isActive && (
                                    <span className="text-[10px] font-mono text-emerald-600 dark:text-emerald-400 shrink-0">
                                      Active
                                    </span>
                                  )}
                                </div>
                                <span className="font-mono text-[11px] text-slate-500 dark:text-neutral-400 tabular-nums shrink-0">
                                  {count} {count === 1 ? 'note' : 'notes'}
                                </span>
                              </div>
                              <div className="w-full h-1 rounded-full bg-slate-100 dark:bg-white/[0.06] overflow-hidden">
                                <div
                                  className={`h-full rounded-full ${isActive ? activeAccentTheme.bar : 'bg-slate-400/70 dark:bg-neutral-600'}`}
                                  style={{ width: `${ratio}%` }}
                                />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    {/* Recent Jottings Activity */}
                    <div className="rounded-2xl border border-slate-200/80 dark:border-white/[0.08] bg-white dark:bg-[#0f121b] p-4 sm:p-5 space-y-3.5">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-white">
                          <BookOpen className="w-3.5 h-3.5 text-slate-500 dark:text-neutral-400" />
                          <span>Recently Updated Jottings</span>
                        </div>
                        <span className="font-mono text-[11px] text-slate-400 dark:text-neutral-500 tabular-nums">
                          Latest {recentDocs.length}
                        </span>
                      </div>

                      {recentDocs.length === 0 ? (
                        <p className="text-xs text-slate-500 dark:text-neutral-400 py-4 text-center">
                          No notes yet. Create your first jotting to see activity here.
                        </p>
                      ) : (
                        <div className="divide-y divide-slate-100 dark:divide-white/[0.06]">
                          {recentDocs.map((doc) => {
                            const wsName =
                              workspaces.find((w) => w.id === doc.workspaceId)?.name || activeWorkspaceName;
                            return (
                              <div
                                key={doc.id}
                                className="py-2 first:pt-0 last:pb-0 flex items-center justify-between gap-3"
                              >
                                <div className="min-w-0">
                                  <div className="text-xs font-medium text-slate-900 dark:text-neutral-100 truncate">
                                    {doc.title || 'Untitled Note'}
                                  </div>
                                  <div className="text-[11px] text-slate-500 dark:text-neutral-400 truncate mt-0.5">
                                    {wsName} · {doc.blocks?.length || 0} blocks
                                  </div>
                                </div>
                                <span className="font-mono text-[10px] text-slate-400 dark:text-neutral-500 shrink-0 tabular-nums">
                                  {formatCompactDate(doc.updatedAt)}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Quick Summary of Live Published Items */}
                  {canPublishLive && (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="rounded-2xl border border-slate-200 dark:border-white/[0.08] p-4 space-y-3">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-white">
                            <Radio className="w-3.5 h-3.5 text-emerald-500" />
                            <span>Live Workspaces</span>
                          </div>
                          <button
                            type="button"
                            onClick={() => setActiveTab('publish-workspace')}
                            className="text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                          >
                            Manage →
                          </button>
                        </div>
                        {liveWorkspaces.length === 0 ? (
                          <p className="text-xs text-slate-500 dark:text-neutral-400 leading-relaxed">
                            {effectiveIsPro
                              ? 'No live workspaces posted yet. Post any workspace to keep it live for anyone to view.'
                              : 'Pro profile users can post entire workspaces live so anyone can browse their notes in real time.'}
                          </p>
                        ) : (
                          <div className="space-y-2">
                            {liveWorkspaces.map((lw) => (
                              <div
                                key={lw.slug}
                                className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-slate-50 dark:bg-white/[0.03] border border-slate-200/70 dark:border-white/[0.06]"
                              >
                                <div className="min-w-0">
                                  <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                                    {lw.title}
                                  </div>
                                  <div className="text-[11px] text-slate-500 dark:text-neutral-400">
                                    {lw.docCount} notes · {lw.views} views
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => {
                                    onClose();
                                    onNavigateToPublicRoute(`?live-workspace=${encodeURIComponent(lw.slug)}`);
                                  }}
                                  className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-semibold cursor-pointer shrink-0"
                                >
                                  Open Live
                                </button>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      <div className="rounded-2xl border border-slate-200 dark:border-white/[0.08] p-4 space-y-3">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-white">
                            <FileText className="w-3.5 h-3.5 text-indigo-500" />
                            <span>Live Jottings</span>
                          </div>
                          <button
                            type="button"
                            onClick={() => setActiveTab('publish-jotting')}
                            className="text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                          >
                            Manage →
                          </button>
                        </div>
                        {liveJottings.length === 0 ? (
                          <p className="text-xs text-slate-500 dark:text-neutral-400 leading-relaxed">
                            {effectiveIsPro
                              ? 'No individual jottings posted yet. Pick any note to post it live on your profile.'
                              : 'Upgrade to Pro to publish individual jottings live to your public profile.'}
                          </p>
                        ) : (
                          <div className="space-y-2">
                            {liveJottings.map((lj) => (
                              <div
                                key={lj.slug}
                                className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-slate-50 dark:bg-white/[0.03] border border-slate-200/70 dark:border-white/[0.06]"
                              >
                                <div className="min-w-0">
                                  <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                                    {lj.title}
                                  </div>
                                  <div className="text-[11px] text-slate-500 dark:text-neutral-400">
                                    {lj.views} views · Updated {new Date(lj.updatedAt).toLocaleDateString()}
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => {
                                    onClose();
                                    onNavigateToPublicRoute(`?live-jotting=${encodeURIComponent(lj.slug)}`);
                                  }}
                                  className="px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-[11px] font-semibold cursor-pointer shrink-0"
                                >
                                  View
                                </button>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </>
              ) : (
                /* Elevated Inline Profile Editor with Real-Time Preview */
                <form onSubmit={handleSaveProfile} className="space-y-5">
                  {/* Live Visual Identity Preview Card */}
                  <div className="rounded-2xl border border-slate-200 dark:border-white/[0.09] bg-slate-50/70 dark:bg-[#0f121b] overflow-hidden">
                    <div
                      className={`relative h-20 bg-gradient-to-br ${activeAccentTheme.coverGradient} border-b border-slate-200/70 dark:border-white/[0.07]`}
                    >
                      <div
                        className="absolute inset-0 opacity-[0.26] pointer-events-none mix-blend-overlay"
                        style={{ backgroundImage: GRAIN_SVG_URI, backgroundSize: '180px 180px' }}
                      />
                      <span className="absolute top-2.5 right-3 font-mono text-[10px] uppercase tracking-wider text-slate-600/80 dark:text-white/60">
                        Live Preview
                      </span>
                    </div>
                    <div className="px-4 pb-4 flex flex-col sm:flex-row sm:items-end justify-between gap-3 -mt-8">
                      <div className="flex items-end gap-3.5 min-w-0">
                        <div className="relative group shrink-0">
                          {shownAvatar ? (
                            <img
                              src={shownAvatar}
                              alt={shownDisplayName}
                              referrerPolicy="no-referrer"
                              className="w-16 h-16 rounded-2xl object-cover ring-4 ring-white dark:ring-[#0f121b] shadow-md bg-slate-100 dark:bg-slate-900"
                            />
                          ) : (
                            <div
                              className={`w-16 h-16 rounded-2xl ${activeAccentTheme.bg} text-white font-bold text-xl flex items-center justify-center ring-4 ring-white dark:ring-[#0f121b] shadow-md`}
                            >
                              {initials}
                            </div>
                          )}
                          <button
                            type="button"
                            onClick={() => avatarFileInputRef.current?.click()}
                            title="Upload avatar photo"
                            className="absolute inset-0 rounded-2xl bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white cursor-pointer"
                          >
                            <Camera className="w-4 h-4" />
                          </button>
                          <input
                            ref={avatarFileInputRef}
                            type="file"
                            accept="image/png,image/jpeg,image/webp"
                            onChange={handleAvatarFileSelected}
                            className="hidden"
                          />
                        </div>
                        <div className="min-w-0 pb-0.5">
                          <div className="text-sm font-bold text-slate-950 dark:text-white truncate">
                            {shownDisplayName || 'Your Name'}
                          </div>
                          <div className="text-xs font-mono text-slate-500 dark:text-neutral-400 truncate">
                            @{shownHandle || 'handle'}
                            {headline ? ` · ${headline}` : ''}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => avatarFileInputRef.current?.click()}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-white/[0.04] hover:bg-slate-100 dark:hover:bg-white/[0.08] text-xs font-medium text-slate-700 dark:text-neutral-200 transition-colors cursor-pointer"
                        >
                          <Camera className="w-3.5 h-3.5" />
                          <span>Upload Photo</span>
                        </button>
                        {avatarUrl && (
                          <button
                            type="button"
                            onClick={() => setAvatarUrl('')}
                            className="px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-500 hover:text-rose-600 dark:hover:text-rose-400 transition-colors cursor-pointer"
                          >
                            Use Initials
                          </button>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Form Fields */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-neutral-300 mb-1.5">
                        Display Name
                      </label>
                      <input
                        type="text"
                        value={displayName}
                        onChange={(e) => setDisplayName(e.target.value)}
                        required
                        maxLength={80}
                        placeholder="Your name"
                        className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-black/40 border border-slate-300 dark:border-white/[0.12] text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-neutral-300 mb-1.5">
                        Public Handle
                      </label>
                      <div className="relative">
                        <span className="absolute left-3.5 top-2.5 text-sm text-slate-400 dark:text-neutral-500 font-mono">
                          @
                        </span>
                        <input
                          type="text"
                          value={handle}
                          onChange={(e) =>
                            setHandle(e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, ''))
                          }
                          required
                          maxLength={30}
                          placeholder="your-handle"
                          className="w-full pl-8 pr-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-black/40 border border-slate-300 dark:border-white/[0.12] text-sm font-mono text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                        />
                      </div>
                      {handleCheck.checking && (
                        <p className="text-[11px] text-slate-500 mt-1">Checking availability...</p>
                      )}
                      {!handleCheck.checking && handleCheck.available === true && (
                        <p className="text-[11px] text-emerald-600 dark:text-emerald-400 mt-1">
                          @{handle} is available
                        </p>
                      )}
                      {!handleCheck.checking && handleCheck.available === false && (
                        <p className="text-[11px] text-rose-600 dark:text-rose-400 mt-1">
                          {handleCheck.reason || 'Handle unavailable'}
                        </p>
                      )}
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-neutral-300 mb-1.5">
                      Headline / Role
                    </label>
                    <input
                      type="text"
                      value={headline}
                      onChange={(e) => setHeadline(e.target.value)}
                      maxLength={120}
                      placeholder="e.g. Systems Researcher · Technical Writer"
                      className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-black/40 border border-slate-300 dark:border-white/[0.12] text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="text-xs font-medium text-slate-700 dark:text-neutral-300">
                        Bio
                      </label>
                      <span className="font-mono text-[10px] text-slate-400 dark:text-neutral-500 tabular-nums">
                        {bio.length} / 500
                      </span>
                    </div>
                    <textarea
                      value={bio}
                      onChange={(e) => setBio(e.target.value)}
                      rows={3}
                      maxLength={500}
                      placeholder="Describe what you research, write, or engineer in JottingLabs..."
                      className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-black/40 border border-slate-300 dark:border-white/[0.12] text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 resize-none"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-neutral-300 mb-1.5">
                        Location
                      </label>
                      <input
                        type="text"
                        value={location}
                        onChange={(e) => setLocation(e.target.value)}
                        maxLength={80}
                        placeholder="San Francisco, CA"
                        className="w-full px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-black/40 border border-slate-300 dark:border-white/[0.12] text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-neutral-300 mb-1.5">
                        Website (https://)
                      </label>
                      <input
                        type="url"
                        value={website}
                        onChange={(e) => setWebsite(e.target.value)}
                        placeholder="https://yoursite.com"
                        className="w-full px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-black/40 border border-slate-300 dark:border-white/[0.12] text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-neutral-300 mb-1.5">
                        Avatar URL (or upload above)
                      </label>
                      <input
                        type="text"
                        value={avatarUrl.startsWith('data:') ? 'Uploaded photo (local)' : avatarUrl}
                        onChange={(e) => setAvatarUrl(e.target.value)}
                        placeholder="https://..."
                        className="w-full px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-black/40 border border-slate-300 dark:border-white/[0.12] text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-neutral-300 mb-2">
                      Profile Cover &amp; Accent
                    </label>
                    <div className="flex flex-wrap items-center gap-2">
                      {ACCENT_OPTIONS.map((opt) => {
                        const selected = accentColor === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => setAccentColor(opt.id)}
                            className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs font-medium transition-all cursor-pointer ${
                              selected
                                ? 'border-slate-900 dark:border-white bg-slate-100 dark:bg-white/[0.1] text-slate-950 dark:text-white shadow-xs'
                                : 'border-slate-200 dark:border-white/[0.08] text-slate-600 dark:text-neutral-400 hover:border-slate-400 dark:hover:border-white/25'
                            }`}
                          >
                            <span
                              className={`w-3.5 h-3.5 rounded-full ${opt.bg} flex items-center justify-center`}
                            >
                              {selected && <Check className="w-2.5 h-2.5 text-white" />}
                            </span>
                            <span>{opt.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200/80 dark:border-white/[0.08]">
                    <button
                      type="button"
                      onClick={() => setIsEditingProfile(false)}
                      className="px-4 py-2 rounded-xl border border-slate-200 dark:border-white/[0.1] text-xs font-semibold text-slate-700 dark:text-neutral-300 hover:bg-slate-100 dark:hover:bg-white/[0.06] cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={savingProfile || handleCheck.available === false}
                      data-keep-light-btn="true"
                      className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-white dark:hover:bg-neutral-200 text-white dark:text-neutral-950 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
                    >
                      {savingProfile ? 'Saving...' : 'Save Profile'}
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}

          {/* TAB 2: POST LIVE WORKSPACES (DEVELOPER / PRO) */}
          {canPublishLive && activeTab === 'publish-workspace' && (
            <div className="p-5 space-y-4">
              {!effectiveIsPro && (
                <div className="p-4 rounded-2xl border border-indigo-200 dark:border-indigo-500/35 bg-indigo-50/80 dark:bg-indigo-950/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <div className="p-2 rounded-xl bg-indigo-600 text-white shrink-0">
                      <Crown className="w-4 h-4" />
                    </div>
                    <div className="space-y-0.5">
                      <div className="text-sm font-semibold text-slate-900 dark:text-white">
                        Pro Profile Feature · Live Workspaces
                      </div>
                      <p className="text-xs text-slate-600 dark:text-neutral-300 leading-relaxed">
                        Upgrade to Pro to publish any workspace live on your profile. Anyone with the link can browse all its notes, math, and code — kept live automatically as you edit.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={onOpenPlanModal}
                    className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold whitespace-nowrap cursor-pointer shrink-0"
                  >
                    Upgrade to Pro
                  </button>
                </div>
              )}

              <div className="space-y-3.5">
                {workspaces.map((ws) => {
                  const liveEntry = liveWsByWorkspaceId.get(ws.id);
                  const wsAllDocs = activeDocs.filter(
                    (d) => (d.workspaceId || workspaces[0]?.id) === ws.id
                  );
                  const wsContextIds = workspaceContextByWs[ws.id] || [];
                  const contextSequenceDocs = resolveLiveWorkspaceDocuments({
                    workspaceId: ws.id,
                    fallbackWorkspaceId: workspaces[0]?.id,
                    allDocuments: activeDocs,
                    contextMode: 'context',
                    workspaceContextDocIds: wsContextIds,
                  });
                  const defaultMode: LiveWorkspaceContextMode =
                    liveEntry?.contextMode || (contextSequenceDocs.length > 0 ? 'context' : 'all');
                  const selectedMode: LiveWorkspaceContextMode = wsContextModeMap[ws.id] || defaultMode;
                  const customDocIds =
                    wsCustomDocIdsMap[ws.id] ??
                    liveEntry?.selectedDocIds ??
                    contextSequenceDocs.map((d) => d.id);
                  const resolvedSelectedDocs = resolveLiveWorkspaceDocuments({
                    workspaceId: ws.id,
                    fallbackWorkspaceId: workspaces[0]?.id,
                    allDocuments: activeDocs,
                    contextMode: selectedMode,
                    workspaceContextDocIds: wsContextIds,
                    selectedDocIds: customDocIds,
                  });
                  const isActiveWs = ws.id === activeWorkspaceId;
                  const liveUrl = liveEntry ? buildLiveWorkspaceUrl(liveEntry.slug) : '';
                  const isBusy = busyKey === `ws:${ws.id}` || busyKey === `ws-off:${ws.id}`;

                  return (
                    <div
                      key={ws.id}
                      className="rounded-2xl border border-slate-200 dark:border-white/[0.1] bg-slate-50/70 dark:bg-[#111520] p-4 space-y-3.5 shadow-xs"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                              {ws.name}
                            </span>
                            {isActiveWs && (
                              <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-200/80 dark:bg-white/[0.08] text-slate-600 dark:text-slate-300">
                                Current
                              </span>
                            )}
                            {liveEntry ? (
                              <span className="inline-flex items-center gap-1.5 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30">
                                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                                LIVE
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-[10px] font-medium text-slate-500 dark:text-slate-400">
                                <Lock className="w-2.5 h-2.5" />
                                Private
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-slate-500 dark:text-slate-400">
                            {wsAllDocs.length} total jotting{wsAllDocs.length === 1 ? '' : 's'}
                            {' · '}
                            <span className="text-indigo-600 dark:text-indigo-300 font-medium">
                              {resolvedSelectedDocs.length} selected for live post
                            </span>
                            {liveEntry && (
                              <>
                                {' · '}
                                <span className="inline-flex items-center gap-1">
                                  <Eye className="w-3 h-3" />
                                  {liveEntry.views} views
                                </span>
                                {' · '}Synced{' '}
                                {new Date(liveEntry.updatedAt).toLocaleTimeString([], {
                                  hour: '2-digit',
                                  minute: '2-digit',
                                })}
                              </>
                            )}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          {liveEntry ? (
                            <>
                              <button
                                type="button"
                                onClick={() => handleCopy(`ws-url:${ws.id}`, liveUrl)}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#191f2e] hover:bg-slate-100 dark:hover:bg-[#232b3f] text-xs font-medium text-slate-700 dark:text-slate-100 cursor-pointer transition-colors"
                              >
                                {copiedKey === `ws-url:${ws.id}` ? (
                                  <Check className="w-3.5 h-3.5 text-emerald-500" />
                                ) : (
                                  <Copy className="w-3.5 h-3.5" />
                                )}
                                <span>{copiedKey === `ws-url:${ws.id}` ? 'Copied' : 'Copy Link'}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  onClose();
                                  onNavigateToPublicRoute(`?live-workspace=${encodeURIComponent(liveEntry.slug)}`);
                                }}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold cursor-pointer transition-colors"
                              >
                                <Globe className="w-3.5 h-3.5" />
                                <span>Open Live</span>
                              </button>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handlePublishWorkspace(ws)}
                                title="Publish / sync latest selection changes now"
                                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-indigo-200 dark:border-indigo-500/35 bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-200 hover:bg-indigo-100 dark:hover:bg-indigo-500/25 text-xs font-medium cursor-pointer disabled:opacity-50 transition-colors"
                              >
                                <RefreshCw
                                  className={`w-3.5 h-3.5 ${busyKey === `ws:${ws.id}` ? 'animate-spin' : ''}`}
                                />
                                <span>Sync</span>
                              </button>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleUnpublishWorkspace(ws)}
                                title="Take workspace offline"
                                className="p-1.5 rounded-lg border border-rose-200 dark:border-rose-500/30 bg-white dark:bg-[#140e13] text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer disabled:opacity-50 transition-colors"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handlePublishWorkspace(ws)}
                              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50 ${
                                effectiveIsPro
                                  ? 'bg-indigo-600 hover:bg-indigo-500 text-white shadow-sm'
                                  : 'bg-slate-200 dark:bg-white/[0.08] text-slate-700 dark:text-neutral-300 hover:bg-slate-300 dark:hover:bg-white/[0.12]'
                              }`}
                            >
                              {effectiveIsPro ? (
                                <Radio className="w-3.5 h-3.5" />
                              ) : (
                                <Crown className="w-3.5 h-3.5 text-amber-500" />
                              )}
                              <span>
                                {busyKey === `ws:${ws.id}`
                                  ? 'Publishing...'
                                  : effectiveIsPro
                                  ? 'Post Workspace Live'
                                  : 'Pro · Go Live'}
                              </span>
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Workspace Context Choice Selector */}
                      {effectiveIsPro && (
                        <div className="rounded-xl border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#090c14] p-3 space-y-2.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                              <ListOrdered className="w-3.5 h-3.5 text-indigo-500 dark:text-indigo-400" />
                              <span>Workspace Context to Publish</span>
                            </div>
                            <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400">
                              {resolvedSelectedDocs.length} note{resolvedSelectedDocs.length === 1 ? '' : 's'} included
                            </span>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5">
                            {(
                              [
                                {
                                  id: 'context' as LiveWorkspaceContextMode,
                                  label: `Workspace Context (${contextSequenceDocs.length})`,
                                  hint: 'Ordered curated sequence',
                                },
                                {
                                  id: 'all' as LiveWorkspaceContextMode,
                                  label: `All Workspace Notes (${wsAllDocs.length})`,
                                  hint: 'Entire workspace tree',
                                },
                                {
                                  id: 'custom' as LiveWorkspaceContextMode,
                                  label: `Custom Selection (${
                                    wsCustomDocIdsMap[ws.id]?.length ??
                                    liveEntry?.selectedDocIds?.length ??
                                    contextSequenceDocs.length
                                  })`,
                                  hint: 'Hand-pick exact notes',
                                },
                              ] as const
                            ).map((option) => {
                              const isSelected = selectedMode === option.id;
                              return (
                                <button
                                  key={option.id}
                                  type="button"
                                  onClick={() => {
                                    setWsContextModeMap((prev) => ({ ...prev, [ws.id]: option.id }));
                                    if (option.id === 'custom' && !wsCustomDocIdsMap[ws.id]) {
                                      const seed =
                                        liveEntry?.selectedDocIds && liveEntry.selectedDocIds.length > 0
                                          ? liveEntry.selectedDocIds
                                          : contextSequenceDocs.length > 0
                                          ? contextSequenceDocs.map((d) => d.id)
                                          : wsAllDocs.map((d) => d.id);
                                      setWsCustomDocIdsMap((prev) => ({ ...prev, [ws.id]: seed }));
                                    }
                                  }}
                                  className={`text-left px-2.5 py-2 rounded-lg border transition-all cursor-pointer ${
                                    isSelected
                                      ? 'bg-indigo-50 dark:bg-indigo-500/15 border-indigo-400 dark:border-indigo-400/60 text-indigo-950 dark:text-white'
                                      : 'bg-slate-50 dark:bg-[#121622] border-slate-200 dark:border-white/[0.07] text-slate-600 dark:text-slate-300 hover:border-slate-300 dark:hover:border-white/20'
                                  }`}
                                >
                                  <div className="text-[11px] font-semibold truncate">{option.label}</div>
                                  <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                                    {option.hint}
                                  </div>
                                </button>
                              );
                            })}
                          </div>

                          {selectedMode === 'context' && (
                            <div className="rounded-lg bg-slate-50 dark:bg-[#101420] border border-slate-200/80 dark:border-white/[0.06] p-2.5">
                              {contextSequenceDocs.length === 0 ? (
                                <p className="text-[11px] text-amber-700 dark:text-amber-300 leading-relaxed">
                                  No files are pinned in this workspace&apos;s Context Sequence yet. Add files in the Workspace Context panel, or pick <strong>All Workspace Notes</strong> / <strong>Custom Selection</strong> above.
                                </p>
                              ) : (
                                <div className="flex flex-wrap gap-1.5">
                                  {contextSequenceDocs.map((doc, idx) => (
                                    <span
                                      key={doc.id}
                                      className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md bg-white dark:bg-[#181e2e] border border-slate-200 dark:border-white/[0.08] text-[10.5px] text-slate-800 dark:text-slate-100"
                                    >
                                      <span className="font-mono text-[9.5px] text-indigo-600 dark:text-indigo-300 font-semibold">
                                        {idx + 1}.
                                      </span>
                                      <span className="truncate max-w-[180px]">{doc.title || 'Untitled'}</span>
                                    </span>
                                  ))}
                                </div>
                              )}
                            </div>
                          )}

                          {selectedMode === 'custom' && (
                            <div className="rounded-lg bg-slate-50 dark:bg-[#101420] border border-slate-200/80 dark:border-white/[0.06] p-2.5 space-y-2">
                              <div className="flex flex-wrap items-center justify-between gap-2 text-[10.5px]">
                                <span className="text-slate-500 dark:text-slate-400">
                                  Choose which notes appear in this live workspace:
                                </span>
                                <div className="flex items-center gap-2">
                                  {contextSequenceDocs.length > 0 && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setWsCustomDocIdsMap((prev) => ({
                                          ...prev,
                                          [ws.id]: contextSequenceDocs.map((d) => d.id),
                                        }))
                                      }
                                      className="text-indigo-600 dark:text-indigo-400 hover:underline font-medium cursor-pointer"
                                    >
                                      Match Context ({contextSequenceDocs.length})
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setWsCustomDocIdsMap((prev) => ({
                                        ...prev,
                                        [ws.id]: resolveLiveWorkspaceDocuments({
                                          workspaceId: ws.id,
                                          fallbackWorkspaceId: workspaces[0]?.id,
                                          allDocuments: activeDocs,
                                          contextMode: 'all',
                                          workspaceContextDocIds: wsContextIds,
                                        }).map((d) => d.id),
                                      }))
                                    }
                                    className="text-slate-600 dark:text-slate-300 hover:underline font-medium cursor-pointer"
                                  >
                                    Select All
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setWsCustomDocIdsMap((prev) => ({ ...prev, [ws.id]: [] }))
                                    }
                                    className="text-slate-500 dark:text-slate-400 hover:underline cursor-pointer"
                                  >
                                    Clear
                                  </button>
                                </div>
                              </div>

                              {wsAllDocs.length === 0 ? (
                                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                  No notes inside this workspace yet.
                                </p>
                              ) : (
                                <div className="max-h-36 overflow-y-auto custom-scrollbar grid grid-cols-1 sm:grid-cols-2 gap-1.5 pr-0.5">
                                  {resolveLiveWorkspaceDocuments({
                                    workspaceId: ws.id,
                                    fallbackWorkspaceId: workspaces[0]?.id,
                                    allDocuments: activeDocs,
                                    contextMode: 'all',
                                    workspaceContextDocIds: wsContextIds,
                                  }).map((doc) => {
                                    const checked = customDocIds.includes(doc.id);
                                    return (
                                      <label
                                        key={doc.id}
                                        className={`flex items-center gap-2 px-2 py-1.5 rounded-md border text-[11px] cursor-pointer transition-colors ${
                                          checked
                                            ? 'bg-indigo-50/90 dark:bg-indigo-500/15 border-indigo-300 dark:border-indigo-400/50 text-slate-900 dark:text-white'
                                            : 'bg-white dark:bg-[#161b29] border-slate-200 dark:border-white/[0.07] text-slate-600 dark:text-slate-300'
                                        }`}
                                      >
                                        <input
                                          type="checkbox"
                                          checked={checked}
                                          onChange={() => {
                                            setWsCustomDocIdsMap((prev) => {
                                              const current = prev[ws.id] ?? customDocIds;
                                              const next = current.includes(doc.id)
                                                ? current.filter((id) => id !== doc.id)
                                                : [...current, doc.id];
                                              return { ...prev, [ws.id]: next };
                                            });
                                          }}
                                          className="accent-indigo-600 rounded cursor-pointer shrink-0"
                                        />
                                        <span className="truncate">{doc.title || 'Untitled Note'}</span>
                                      </label>
                                    );
                                  })}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      )}

                      {effectiveIsPro && (
                        <input
                          type="text"
                          value={wsDescMap[ws.id] ?? liveEntry?.description ?? ws.description ?? ''}
                          onChange={(e) =>
                            setWsDescMap((prev) => ({ ...prev, [ws.id]: e.target.value }))
                          }
                          placeholder="Optional public description shown to live workspace visitors..."
                          className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#080a10] border border-slate-200 dark:border-white/[0.1] text-xs text-slate-700 dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none focus:border-indigo-500"
                        />
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* TAB 3: POST SPECIFIC JOTTINGS LIVE (DEVELOPER / PRO) */}
          {canPublishLive && activeTab === 'publish-jotting' && (
            <div className="p-5 space-y-4">
              {!effectiveIsPro && (
                <div className="p-4 rounded-2xl border border-indigo-200 dark:border-indigo-500/35 bg-indigo-50/80 dark:bg-indigo-950/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <div className="p-2 rounded-xl bg-indigo-600 text-white shrink-0">
                      <Sparkles className="w-4 h-4" />
                    </div>
                    <div className="space-y-0.5">
                      <div className="text-sm font-semibold text-slate-900 dark:text-white">
                        Pro Profile Feature · Post Specific Jottings Live
                      </div>
                      <p className="text-xs text-slate-600 dark:text-neutral-300 leading-relaxed">
                        Choose a single jotting to publish live on your profile without exposing the rest of your workspace.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={onOpenPlanModal}
                    className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold whitespace-nowrap cursor-pointer shrink-0"
                  >
                    Upgrade to Pro
                  </button>
                </div>
              )}

              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 dark:text-neutral-500 absolute left-3.5 top-2.5" />
                <input
                  type="text"
                  value={jottingSearch}
                  onChange={(e) => setJottingSearch(e.target.value)}
                  placeholder="Search your jottings by title or tag..."
                  className="w-full pl-10 pr-4 py-2 rounded-xl bg-slate-50 dark:bg-black/40 border border-slate-200 dark:border-white/[0.1] text-xs text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-neutral-500 focus:outline-none focus:border-indigo-500"
                />
              </div>

              <div className="space-y-2.5">
                {filteredJottings.length === 0 ? (
                  <div className="text-center py-8 text-xs text-slate-500 dark:text-neutral-400">
                    No matching jottings found.
                  </div>
                ) : (
                  filteredJottings.slice(0, 40).map((doc) => {
                    const liveEntry = liveJotByDocId.get(doc.id);
                    const wsName =
                      workspaces.find((w) => w.id === doc.workspaceId)?.name || 'My Workspace';
                    const isCurrent = doc.id === currentDocId;
                    const isBusy = busyKey === `doc:${doc.id}` || busyKey === `doc-off:${doc.id}`;
                    const liveUrl = liveEntry ? buildLiveJottingUrl(liveEntry.slug) : '';

                    return (
                      <div
                        key={doc.id}
                        className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-xl border border-slate-200 dark:border-white/[0.08] bg-slate-50/50 dark:bg-white/[0.02]"
                      >
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-white truncate">
                              {doc.title || 'Untitled Jotting'}
                            </span>
                            {isCurrent && (
                              <span className="text-[10px] font-mono text-indigo-600 dark:text-indigo-400">
                                Open Now
                              </span>
                            )}
                            {liveEntry && (
                              <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                                LIVE
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-neutral-400 flex flex-wrap items-center gap-2">
                            <span>{wsName}</span>
                            <span>·</span>
                            <span>{doc.blocks?.length || 0} blocks</span>
                            {liveEntry && (
                              <>
                                <span>·</span>
                                <span>{liveEntry.views} views</span>
                              </>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          {liveEntry ? (
                            <>
                              <button
                                type="button"
                                onClick={() => handleCopy(`doc-url:${doc.id}`, liveUrl)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-white/[0.04] hover:bg-slate-100 dark:hover:bg-white/[0.08] text-xs font-medium text-slate-700 dark:text-neutral-200 cursor-pointer"
                              >
                                {copiedKey === `doc-url:${doc.id}` ? (
                                  <Check className="w-3.5 h-3.5 text-emerald-500" />
                                ) : (
                                  <Copy className="w-3.5 h-3.5" />
                                )}
                                <span>{copiedKey === `doc-url:${doc.id}` ? 'Copied' : 'Copy'}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  onClose();
                                  onNavigateToPublicRoute(`?live-jotting=${encodeURIComponent(liveEntry.slug)}`);
                                }}
                                className="px-2.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold cursor-pointer"
                              >
                                View Live
                              </button>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleUnpublishJotting(doc.id, doc.title)}
                                title="Take jotting offline"
                                className="p-1.5 rounded-lg border border-rose-200 dark:border-rose-500/30 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer disabled:opacity-50"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handlePublishJotting(doc)}
                              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50 ${
                                effectiveIsPro
                                  ? 'bg-slate-900 dark:bg-white hover:bg-slate-800 dark:hover:bg-neutral-200 text-white dark:text-neutral-950'
                                  : 'bg-slate-200 dark:bg-white/[0.08] text-slate-700 dark:text-neutral-300'
                              }`}
                            >
                              {effectiveIsPro ? (
                                <Radio className="w-3.5 h-3.5 text-emerald-400 dark:text-emerald-600" />
                              ) : (
                                <Crown className="w-3.5 h-3.5 text-amber-500" />
                              )}
                              <span>
                                {busyKey === `doc:${doc.id}`
                                  ? 'Posting...'
                                  : effectiveIsPro
                                  ? 'Post Live'
                                  : 'Pro · Post'}
                              </span>
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          )}

          {/* TAB 4: EXPLORE LIVE COMMUNITY */}
          {LIVE_PUBLISHING_ENABLED && activeTab === 'explore' && (
            <div className="p-5 space-y-5">
              {exploreLoading ? (
                <div className="py-12 text-center text-xs text-slate-500 dark:text-neutral-400">
                  Loading live workspaces and profiles...
                </div>
              ) : (
                <>
                  <div className="space-y-2.5">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-neutral-400">
                      Live Pro Workspaces ({exploreFeed?.liveWorkspaces.length || 0})
                    </h3>
                    {!exploreFeed || exploreFeed.liveWorkspaces.length === 0 ? (
                      <div className="p-5 rounded-2xl border border-dashed border-slate-300 dark:border-white/[0.12] text-center text-xs text-slate-500 dark:text-neutral-400">
                        No live workspaces published yet. Be the first Pro member to post a live workspace!
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {exploreFeed.liveWorkspaces.map((ws) => (
                          <button
                            key={ws.slug}
                            type="button"
                            onClick={() => {
                              onClose();
                              onNavigateToPublicRoute(`?live-workspace=${encodeURIComponent(ws.slug)}`);
                            }}
                            className="text-left p-4 rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-slate-50/60 dark:bg-white/[0.02] hover:border-indigo-400 dark:hover:border-indigo-500/50 transition-colors cursor-pointer space-y-2"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                                {ws.title}
                              </span>
                              <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300 shrink-0">
                                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                                LIVE
                              </span>
                            </div>
                            {ws.description && (
                              <p className="text-xs text-slate-600 dark:text-neutral-400 line-clamp-2">
                                {ws.description}
                              </p>
                            )}
                            <div className="text-[11px] text-slate-500 dark:text-neutral-400 flex items-center justify-between pt-1">
                              <span>by @{ws.ownerHandle}</span>
                              <span>
                                {ws.docCount} notes · {ws.views} views
                              </span>
                            </div>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="space-y-2.5">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-neutral-400">
                      Posted Live Jottings ({exploreFeed?.liveJottings.length || 0})
                    </h3>
                    {!exploreFeed || exploreFeed.liveJottings.length === 0 ? (
                      <div className="p-5 rounded-2xl border border-dashed border-slate-300 dark:border-white/[0.12] text-center text-xs text-slate-500 dark:text-neutral-400">
                        No individual live jottings posted yet.
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {exploreFeed.liveJottings.map((jot) => (
                          <button
                            key={jot.slug}
                            type="button"
                            onClick={() => {
                              onClose();
                              onNavigateToPublicRoute(`?live-jotting=${encodeURIComponent(jot.slug)}`);
                            }}
                            className="text-left p-4 rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-slate-50/60 dark:bg-white/[0.02] hover:border-indigo-400 dark:hover:border-indigo-500/50 transition-colors cursor-pointer space-y-2"
                          >
                            <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                              {jot.title}
                            </div>
                            {jot.summary && (
                              <p className="text-xs text-slate-600 dark:text-neutral-400 line-clamp-2">
                                {jot.summary}
                              </p>
                            )}
                            <div className="text-[11px] text-slate-500 dark:text-neutral-400 flex items-center justify-between pt-1">
                              <span>by @{jot.ownerHandle}</span>
                              <span>{jot.views} views</span>
                            </div>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
