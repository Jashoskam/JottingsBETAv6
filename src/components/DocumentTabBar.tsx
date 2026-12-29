import React, { useEffect, useRef, useState } from 'react';
import { 
  X, 
  Plus, 
  ChevronDown, 
  ChevronLeft, 
  ChevronRight, 
  BookOpen, 
  Edit3, 
  MoreHorizontal, 
  FileText, 
  GripVertical, 
  Workflow,
  Share2,
  BrainCircuit,
  ArrowLeft,
  ArrowRight,
  Maximize2,
  UploadCloud,
  ExternalLink,
  StickyNote,
  Trash2,
  Minimize2,
  Link2,
  Check,
  Copy,
  Folder,
  Bell,
  ArrowLeftRight,
  LogOut,
  ChevronRight as ChevronRightIcon,
  Settings as SettingsIcon,
  CreditCard,
  BarChart3,
  ShieldCheck,
  Database,
  GitFork,
  Lock,
  Clock,
  RefreshCw,
  FileCode,
  FileJson,
  FileSpreadsheet,
  Image as ImageIcon,
  HardDrive,
  LogIn,
  File as FileIcon,
  Sun,
  Moon,
  Radio,
  User,
  Compass,
  Crown,
  Sparkles,
  Mic,
  Palette,
  Boxes,
} from 'lucide-react';
import { AnimatePresence, motion, MotionConfig } from 'motion/react';
import { useAppTheme } from '../context/ThemeContext';
import { CollaboratorPresence, JotDocument, PlanTier, UnisonUser, Workspace, WorkspaceNotepad } from '../types';
import type { FileTreeNode } from './RealtimeFileExplorer';
import {
  buildViewerShareUrl,
  formatBytesCompact,
  getAssignedTreeShareSlug,
  getEffectiveFileShareExpiry,
  getEffectiveTreeShareExpiry,
  getPermanentFileShareSlug,
  getPlanStorageLimitBytes,
  getRemainingShareTimeLabel,
  isDeveloperAccount,
  isFileShareActive,
  isProGrantedAccount,
  isShareTimestampActive,
  isTreeShareActive,
  resolveStrictTreeShareCandidates,
} from '../lib/supabase';
import { isMarkdownJottingDoc } from '../utils/wikilinkParser';
import type { UserSettingsTab } from './UserSettingsModal';
import type { LegalDocumentId } from '../data/unisonLegalDocs';
import { AnchoredPortal } from './AnchoredPortal';
import { PWAInstallButton } from './PWAInstallButton';
import type { LocalVaultActivityPhase, LocalVaultBindingRecord } from '../utils/localFolderVault';
import { LIVE_PUBLISHING_ENABLED } from '../utils/featureFlags';

interface DocumentTabBarProps {
  openTabDocIds: string[];
  activeTabDocId: string;
  documents: JotDocument[];
  referenceFilesById?: Record<string, FileTreeNode>;
  onSelectTab: (docId: string) => void;
  onCloseTab: (docId: string) => void;
  onNewTab: () => void;
  onReorderTabs: (newTabIds: string[]) => void;
  isSplitView?: boolean;
  onToggleSplitView?: () => void;
  viewMode: 'edit' | 'reading' | 'mindmap' | 'graph';
  onSetViewMode: (mode: 'edit' | 'reading' | 'mindmap' | 'graph') => void;
  onNavigateBack?: () => void;
  onNavigateForward?: () => void;
  onUpdateTitle?: (docId: string, title: string) => void;
  notepads?: WorkspaceNotepad[];
  isPlacingNotepad?: boolean;
  onTogglePlaceNotepad?: () => void;
  onAddNotepadCenter?: () => void;
  onToggleCollapseAllNotepads?: (collapsed: boolean) => void;
  onFocusNotepad?: (id: string) => void;
  onDeleteNotepad?: (id: string) => void;
  onGenerateShareLink?: (scope?: 'file' | 'tree', targetDocId?: string) => Promise<{
    shareUrl: string;
    fileShareUrl?: string;
    treeShareUrl?: string;
    syncedToCloud: boolean;
    shareScope?: 'file' | 'tree';
    sharedCount?: number;
    expiresAt?: string;
  } | null>;
  onUnpublishShareLink?: (scope?: 'file' | 'tree' | 'all', targetDocId?: string) => Promise<void>;
  user?: UnisonUser | null;
  userPlan?: PlanTier;
  workspaces?: Workspace[];
  activeWorkspaceId?: string;
  workspaceContextDocIds?: string[];
  onOpenWorkspaceContext?: () => void;
  storageUsedBytes?: number;
  storageLimitBytes?: number;
  documentsCount?: number;
  monthlyDocLimit?: number | null;
  onOpenAiChat?: () => void;
  onSelectWorkspace?: (wsId: string) => void;
  onCreateWorkspace?: (name: string) => void;
  onRenameWorkspace?: (wsId: string, newName: string) => void;
  onDeleteWorkspace?: (wsId: string) => void;
  onOpenUserSettings?: (tab?: UserSettingsTab) => void;
  onOpenEditorSettings?: () => void;
  onOpenPlanModal?: () => void;
  onOpenLegalPortal?: (docId?: LegalDocumentId) => void;
  onOpenHotkeys?: () => void;
  onOpenCmsConsole?: () => void;
  onOpenAdminConsole?: () => void;
  onSignOut?: () => void;
  activeCollaborators?: CollaboratorPresence[];
  isProCloudMode?: boolean;
  localFolderName?: string | null;
  localFolderNeedsReconnect?: boolean;
  localVaultBinding?: LocalVaultBindingRecord;
  localVaultActivity?: {
    phase: LocalVaultActivityPhase;
    detail: string;
    updatedAt?: string;
  };
  localVaultError?: string | null;
  syncStatus?: 'saving' | 'saved' | 'idle' | 'offline' | 'error';
  syncErrorDetail?: string | null;
  isLocalGuestMode?: boolean;
  onOpenLocalVaultModal?: () => void;
  onOpenSyncBreakdownModal?: () => void;
  localVaultLastSyncedAt?: string | null;
  lastCloudSyncedAt?: string | null;
  onOpenMigrationModal?: () => void;
  onPromptSignInFromGuest?: () => void;
  theme?: 'dark' | 'light';
  onToggleTheme?: (origin?: React.MouseEvent<HTMLElement>) => void;
  userProfileHandle?: string;
  isActiveWorkspaceLive?: boolean;
  isActiveDocLive?: boolean;
  onOpenProfileModal?: (tab?: 'profile' | 'publish-workspace' | 'publish-jotting' | 'explore') => void;
  onStartOnboardingTour?: () => void;
  onOpenFeedback?: () => void;
  isQuickVoiceOpen?: boolean;
  onToggleQuickVoice?: () => void;
  onOpenThemeStudio?: () => void;
  onOpenJottingLabs?: () => void;
}

export const DocumentTabBar: React.FC<DocumentTabBarProps> = React.memo(({
  openTabDocIds,
  activeTabDocId,
  documents,
  referenceFilesById = {},
  onSelectTab,
  onCloseTab,
  onNewTab,
  onReorderTabs,
  viewMode,
  onSetViewMode,
  onNavigateBack,
  onNavigateForward,
  onUpdateTitle,
  notepads = [],
  isPlacingNotepad = false,
  onTogglePlaceNotepad,
  onAddNotepadCenter,
  onToggleCollapseAllNotepads,
  onFocusNotepad,
  onDeleteNotepad,
  onGenerateShareLink,
  onUnpublishShareLink,
  user,
  userPlan = 'free',
  workspaces = [],
  activeWorkspaceId,
  workspaceContextDocIds,
  onOpenWorkspaceContext,
  storageUsedBytes = 0,
  storageLimitBytes,
  documentsCount,
  monthlyDocLimit,
  onSelectWorkspace,
  onOpenUserSettings,
  onOpenEditorSettings,
  onOpenPlanModal,
  onOpenLegalPortal,
  onOpenHotkeys,
  onOpenCmsConsole,
  onOpenAdminConsole,
  onSignOut,
  activeCollaborators = [],
  isProCloudMode = false,
  localFolderName = null,
  localFolderNeedsReconnect = false,
  localVaultBinding,
  localVaultActivity,
  localVaultError = null,
  syncStatus = 'idle',
  syncErrorDetail = null,
  isLocalGuestMode = false,
  onOpenLocalVaultModal,
  onOpenSyncBreakdownModal,
  localVaultLastSyncedAt = null,
  lastCloudSyncedAt = null,
  onOpenMigrationModal,
  onPromptSignInFromGuest,
  theme: propTheme,
  onToggleTheme: propToggleTheme,
  userProfileHandle,
  isActiveWorkspaceLive = false,
  isActiveDocLive = false,
  onOpenProfileModal,
  onStartOnboardingTour,
  onOpenFeedback,
  isQuickVoiceOpen = false,
  onToggleQuickVoice,
  onOpenThemeStudio,
  onOpenJottingLabs,
}) => {
  const { theme: contextTheme, toggleTheme: contextToggleTheme } = useAppTheme();
  const activeTheme = propTheme ?? contextTheme;
  const isLightMode = activeTheme === 'light';
  const handleToggleThemeClick = propToggleTheme ?? contextToggleTheme;
  const copyTextToClipboard = async (text: string): Promise<boolean> => {
    if (!text) return false;
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch {
      // Fall back to execCommand below when iframe/clipboard permissions block async writeText
    }
    try {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.setAttribute('readonly', '');
      textarea.style.position = 'fixed';
      textarea.style.top = '-9999px';
      textarea.style.left = '-9999px';
      document.body.appendChild(textarea);
      textarea.focus();
      textarea.select();
      textarea.setSelectionRange(0, text.length);
      const copied = document.execCommand('copy');
      document.body.removeChild(textarea);
      return copied;
    } catch {
      return false;
    }
  };
  const [draggedIdx, setDraggedIdx] = useState<number | null>(null);
  const [dragOverIdx, setDragOverIdx] = useState<number | null>(null);
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const [isMoreMenuOpen, setIsMoreMenuOpen] = useState(false);
  const [isNotepadMenuOpen, setIsNotepadMenuOpen] = useState(false);
  const [isSharePopoverOpen, setIsSharePopoverOpen] = useState(false);
  const [isNotificationsOpen, setIsNotificationsOpen] = useState(false);
  const [isProfileMenuOpen, setIsProfileMenuOpen] = useState(false);
  const [notificationsCleared, setNotificationsCleared] = useState(false);
  const [sharePopoverTab, setSharePopoverTab] = useState<'current' | 'all'>('current');
  const [copiedLinkKey, setCopiedLinkKey] = useState<string | null>(null);
  const [shareState, setShareState] = useState<{
    url: string;
    syncedToCloud: boolean;
    busy: boolean;
    copied: boolean;
    shareScope?: 'file' | 'tree';
    sharedCount?: number;
    expiresAt?: string;
  }>({
    url: '',
    syncedToCloud: false,
    busy: false,
    copied: false,
  });

  const handleCopyShareUrl = async (key: string, url: string) => {
    const ok = await copyTextToClipboard(url);
    if (ok) {
      setCopiedLinkKey(key);
      setTimeout(() => {
        setCopiedLinkKey((prev) => (prev === key ? null : prev));
      }, 2200);
    }
    return ok;
  };

  const handlePublishWithScope = async (
    scope: 'file' | 'tree',
    targetDocId?: string,
    copiedKeyOverride?: string
  ) => {
    if (!onGenerateShareLink) return;
    setShareState((prev) => ({ ...prev, busy: true, copied: false, shareScope: scope }));
    const res = await onGenerateShareLink(scope, targetDocId);
    if (res) {
      const didCopy = await handleCopyShareUrl(
        copiedKeyOverride || `${scope}:${targetDocId || activeTabDocId}`,
        res.shareUrl
      );
      setShareState({
        url: res.shareUrl,
        syncedToCloud: res.syncedToCloud,
        busy: false,
        copied: didCopy,
        shareScope: res.shareScope || scope,
        sharedCount: res.sharedCount,
        expiresAt: res.expiresAt,
      });
    } else {
      setShareState((prev) => ({ ...prev, busy: false }));
    }
  };

  const tabListBtnRef = useRef<HTMLButtonElement>(null);
  const tabListPortalRef = useRef<HTMLDivElement>(null);
  const notepadMenuRef = useRef<HTMLDivElement>(null);
  const notepadPortalRef = useRef<HTMLDivElement>(null);
  const sharePopoverRef = useRef<HTMLDivElement>(null);
  const shareBtnRef = useRef<HTMLButtonElement>(null);
  const sharePortalRef = useRef<HTMLDivElement>(null);
  const notificationsRef = useRef<HTMLDivElement>(null);
  const notificationsBtnRef = useRef<HTMLButtonElement>(null);
  const notificationsPortalRef = useRef<HTMLDivElement>(null);
  const profileMenuRef = useRef<HTMLDivElement>(null);
  const profileBtnRef = useRef<HTMLButtonElement>(null);
  const profilePortalRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (
      !isDropdownOpen &&
      !isNotepadMenuOpen &&
      !isSharePopoverOpen &&
      !isNotificationsOpen &&
      !isProfileMenuOpen
    ) {
      return;
    }
    const isOutside = (
      triggerRef: React.RefObject<HTMLElement | null>,
      portalRef: React.RefObject<HTMLElement | null>,
      target: Node
    ) =>
      (!triggerRef.current || !triggerRef.current.contains(target)) &&
      (!portalRef.current || !portalRef.current.contains(target));

    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (isDropdownOpen && isOutside(tabListBtnRef, tabListPortalRef, target)) {
        setIsDropdownOpen(false);
      }
      if (isNotepadMenuOpen && isOutside(notepadMenuRef, notepadPortalRef, target)) {
        setIsNotepadMenuOpen(false);
      }
      if (isSharePopoverOpen && isOutside(sharePopoverRef, sharePortalRef, target)) {
        setIsSharePopoverOpen(false);
      }
      if (isNotificationsOpen && isOutside(notificationsRef, notificationsPortalRef, target)) {
        setIsNotificationsOpen(false);
      }
      if (isProfileMenuOpen && isOutside(profileMenuRef, profilePortalRef, target)) {
        setIsProfileMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', handleOutside);
    return () => window.removeEventListener('mousedown', handleOutside);
  }, [
    isDropdownOpen,
    isNotepadMenuOpen,
    isSharePopoverOpen,
    isNotificationsOpen,
    isProfileMenuOpen,
  ]);

  const isDevUser = isDeveloperAccount(user?.email);
  const isProGrantedUser = isProGrantedAccount(user?.email);
  const effectiveLimitBytes = storageLimitBytes || getPlanStorageLimitBytes(userPlan, user?.email);
  const effectiveUsedBytes = Math.max(0, storageUsedBytes);
  const usedPercent = effectiveLimitBytes === 0 ? 0 : Math.min(100, Math.round((effectiveUsedBytes / Math.max(1, effectiveLimitBytes)) * 100));
  const remainingBytes = Math.max(0, effectiveLimitBytes - effectiveUsedBytes);
  const effectiveDocCount = documentsCount ?? documents.length;
  const effectiveDocLimit =
    monthlyDocLimit !== undefined
      ? monthlyDocLimit
      : null;
  const ringRadius = 13.5;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset = ringCircumference * (1 - Math.max(0.02, usedPercent / 100));
  const ringColor = usedPercent >= 90 ? '#f43f5e' : usedPercent >= 70 ? '#fbbf24' : '#6366f1';
  const primaryWsId = workspaces[0]?.id || 'ws-default-my-workspace';
  const docBelongsToActiveWorkspace = React.useCallback(
    (doc?: JotDocument) => {
      if (!doc) return false;
      if (!activeWorkspaceId) return true;
      if (doc.workspaceId && workspaces.some((w) => w.id === doc.workspaceId)) {
        return doc.workspaceId === activeWorkspaceId;
      }
      const ownerWs = workspaces.find((w) => w.documentIds?.includes(doc.id));
      if (ownerWs) return ownerWs.id === activeWorkspaceId;
      return activeWorkspaceId === primaryWsId;
    },
    [activeWorkspaceId, workspaces, primaryWsId]
  );

  const visibleTabDocIds = React.useMemo(() => {
    const seen = new Set<string>();
    const valid: string[] = [];
    const isRefTabValid = (id: string) => id.startsWith('ref-file:') && Boolean(referenceFilesById[id]);
    for (const id of openTabDocIds) {
      if (!id || seen.has(id)) continue;
      if (
        id === 'view-graph' ||
        isRefTabValid(id) ||
        documents.some((d) => d.id === id && docBelongsToActiveWorkspace(d))
      ) {
        seen.add(id);
        valid.push(id);
      }
    }
    if (
      activeTabDocId &&
      !seen.has(activeTabDocId) &&
      (activeTabDocId === 'view-graph' ||
        isRefTabValid(activeTabDocId) ||
        documents.some((d) => d.id === activeTabDocId && docBelongsToActiveWorkspace(d)))
    ) {
      valid.push(activeTabDocId);
    }
    return valid;
  }, [openTabDocIds, documents, activeTabDocId, docBelongsToActiveWorkspace, referenceFilesById]);

  const activeDoc =
    activeTabDocId !== 'view-graph'
      ? documents.find((d) => d.id === activeTabDocId && docBelongsToActiveWorkspace(d))
      : undefined;
  const resolvedDocWs =
    activeDoc && viewMode !== 'graph'
      ? workspaces.find((w) => w.id === activeDoc.workspaceId) ||
        workspaces.find((w) => w.documentIds?.includes(activeDoc.id))
      : undefined;
  const activeWsObj =
    workspaces.find((w) => w.id === activeWorkspaceId) ||
    resolvedDocWs ||
    workspaces[0];
  const resolvedWorkspaceName = activeWsObj?.name || 'My Workspace';
  const planDisplayLabel = isDevUser
    ? 'Developer Max Space'
    : userPlan === 'free'
    ? 'Free plan'
    : userPlan === 'pro'
    ? 'Pro plan'
    : 'Team plan';

  // Drag and drop tab reordering handlers
  const handleDragStart = (e: React.DragEvent, index: number) => {
    setDraggedIdx(index);
    e.dataTransfer.effectAllowed = 'move';
  };

  const handleDragOver = (e: React.DragEvent, index: number) => {
    e.preventDefault();
    if (draggedIdx === null || draggedIdx === index) return;
    setDragOverIdx(index);
  };

  const handleDrop = (e: React.DragEvent, dropIndex: number) => {
    e.preventDefault();
    if (draggedIdx === null) return;
    const newTabs = [...visibleTabDocIds];
    const [removed] = newTabs.splice(draggedIdx, 1);
    newTabs.splice(dropIndex, 0, removed);
    onReorderTabs(newTabs);
    setDraggedIdx(null);
    setDragOverIdx(null);
  };

  const handleDragEnd = () => {
    setDraggedIdx(null);
    setDragOverIdx(null);
  };

  // Quick shift move tab left / right
  const moveTab = (index: number, direction: 'left' | 'right') => {
    const targetIndex = direction === 'left' ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= visibleTabDocIds.length) return;
    const newTabs = [...visibleTabDocIds];
    const temp = newTabs[index];
    newTabs[index] = newTabs[targetIndex];
    newTabs[targetIndex] = temp;
    onReorderTabs(newTabs);
  };

  return (
    <div
      data-topbar="true"
      data-slate-copy-ignore="true"
      className="relative z-[70] w-full bg-slate-100/95 dark:bg-[#0a0b0f] border-b border-slate-200 dark:border-white/[0.07] text-slate-900 dark:text-white shrink-0 select-none"
    >
      {/* ROW 1: BALANCED COMPACT STUDIO TAB STRIP */}
      <div className="flex items-center justify-between px-2 h-12 md:h-[33px] pt-[3px] bg-slate-50 dark:bg-[#06070a] relative z-40">
        {/* TAB SCROLL AREA + UNCLIPPED TAB LIST TRIGGER */}
        <MotionConfig reducedMotion="user">
        <div className="flex items-end flex-1 min-w-0 pr-2 gap-1 h-full">
          <div className="flex items-end overflow-x-auto custom-scrollbar min-w-0 h-full">
          <AnimatePresence initial={false}>
          {visibleTabDocIds.length === 0 && (
            <motion.div
              key="empty-tab-hint"
              initial={{ opacity: 0, width: 0 }}
              animate={{ opacity: 1, width: 'auto' }}
              exit={{ opacity: 0, width: 0 }}
              transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
              className="hidden xl:flex items-center gap-1.5 px-2.5 py-1 self-center text-[11.5px] leading-none text-neutral-400 italic select-none whitespace-nowrap overflow-hidden shrink-0"
            >
              <FileText className="w-3.5 h-3.5 text-neutral-500 shrink-0" />
              <span>Click a jotting to open it</span>
            </motion.div>
          )}
          {visibleTabDocIds.map((docId, index) => {
            const isGraphTab = docId === 'view-graph';
            const refFile = docId.startsWith('ref-file:') ? referenceFilesById[docId] : undefined;
            const isRefTab = Boolean(refFile);
            const doc = !isGraphTab && !isRefTab ? documents.find((d) => d.id === docId) : undefined;
            if (!isGraphTab && !isRefTab && !doc) return null;
            const isActive = isGraphTab
              ? activeTabDocId === 'view-graph' || viewMode === 'graph'
              : docId === activeTabDocId && viewMode !== 'graph';

            // Only pure canvas documents or explicit .canvas filenames are mindmap canvas tabs
            const isCanvasDoc = !isGraphTab && !isRefTab && (
              doc?.type === 'mindmap' ||
              doc?.id?.endsWith('-mindmap') ||
              doc?.title?.toLowerCase().endsWith('.canvas') ||
              doc?.tags?.includes('Canvas')
            );

            let displayTitle = isGraphTab ? 'Vault' : isRefTab && refFile ? refFile.name : 'Untitled.md';
            if (!isGraphTab && !isRefTab && doc) {
              const baseTitle = doc.title?.trim() || 'Untitled';
              if (isCanvasDoc) {
                const clean = baseTitle.replace(/\.canvas$/i, '').trim();
                displayTitle = `${clean}.canvas`;
              } else {
                const clean = baseTitle.replace(/\.md$/i, '').trim();
                displayTitle = `${clean}.md`;
              }
            }

            const refExt = refFile?.name.split('.').pop()?.toLowerCase() || '';
            const renderRefIcon = () => {
              if (refExt === 'pdf') return <FileText className={`w-3.5 h-3.5 ${isActive ? 'text-rose-400' : 'text-rose-500/80'}`} />;
              if (['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg'].includes(refExt)) return <ImageIcon className={`w-3.5 h-3.5 ${isActive ? 'text-emerald-400' : 'text-emerald-500/80'}`} />;
              if (['csv', 'tsv', 'xlsx', 'xls'].includes(refExt)) return <FileSpreadsheet className={`w-3.5 h-3.5 ${isActive ? 'text-emerald-400' : 'text-emerald-500/80'}`} />;
              if (refExt === 'json') return <FileJson className={`w-3.5 h-3.5 ${isActive ? 'text-amber-400' : 'text-amber-500/80'}`} />;
              if (['py', 'ts', 'tsx', 'js', 'jsx', 'c', 'cpp', 'h', 'rs', 'go', 'html', 'css', 'sql', 'sh'].includes(refExt)) {
                return <FileCode className={`w-3.5 h-3.5 ${isActive ? 'text-cyan-400' : 'text-cyan-500/80'}`} />;
              }
              return <FileIcon className={`w-3.5 h-3.5 ${isActive ? 'text-cyan-400' : 'text-cyan-500/80'}`} />;
            };

            const canMoveLeft = index > 0;
            const canMoveRight = index < visibleTabDocIds.length - 1;
            const hasReorderArrows = canMoveLeft || canMoveRight;

            return (
              <motion.div
                key={docId}
                layout="position"
                initial={{ opacity: 0, width: 0, scale: 0.94, marginRight: 0 }}
                animate={{ opacity: 1, width: 'auto', scale: 1, marginRight: 4 }}
                exit={{ opacity: 0, width: 0, scale: 0.94, marginRight: 0 }}
                transition={{
                  opacity: { duration: 0.16, ease: 'easeOut' },
                  scale: { duration: 0.18, ease: [0.22, 1, 0.36, 1] },
                  width: { duration: 0.22, ease: [0.22, 1, 0.36, 1] },
                  marginRight: { duration: 0.22, ease: [0.22, 1, 0.36, 1] },
                  layout: { type: 'spring', stiffness: 460, damping: 36, mass: 0.8 },
                }}
                className="shrink-0 overflow-hidden origin-left"
              >
              <div
                draggable
                onDragStart={(e) => handleDragStart(e, index)}
                onDragOver={(e) => handleDragOver(e, index)}
                onDrop={(e) => handleDrop(e, index)}
                onDragEnd={handleDragEnd}
                onClick={() => {
                  onSelectTab(docId);
                }}
                title={displayTitle}
                className={`group relative flex items-center gap-1.5 w-[138px] sm:w-[206px] md:w-[230px] h-11 md:h-[29px] px-2 sm:px-2.5 py-0 text-[11.5px] leading-none font-medium rounded-t-lg transition-colors cursor-pointer shrink-0 border-t border-x overflow-hidden ${
                  isActive
                    ? isLightMode
                      ? 'bg-white text-slate-900 border-t-slate-900/70 border-x-slate-200 z-10 shadow-xs'
                      : 'bg-[#0d0e13] text-white border-t-white/70 border-x-white/[0.08] z-10'
                    : isLightMode
                    ? 'bg-transparent text-slate-500 hover:text-slate-900 hover:bg-slate-200/60 border-transparent'
                    : 'bg-transparent text-neutral-500 hover:text-neutral-200 hover:bg-white/[0.03] border-transparent'
                } ${dragOverIdx === index ? 'ring-1 ring-indigo-500/50 bg-indigo-500/10' : ''} ${
                  draggedIdx === index ? 'opacity-40' : ''
                }`}
              >
                {isActive && (
                  <motion.span
                    layoutId="document-tab-active-bar"
                    transition={{ type: 'spring', stiffness: 520, damping: 38 }}
                    className={`pointer-events-none absolute inset-x-0 top-0 h-[2px] ${
                      isLightMode ? 'bg-slate-900' : 'bg-indigo-400'
                    }`}
                  />
                )}
                {/* Fixed-size File Icon / Hover Drag Handle slot (prevents horizontal shift on hover) */}
                <div className="relative w-4 h-4 shrink-0 flex items-center justify-center">
                  <div className="flex items-center justify-center transition-opacity duration-150 group-hover:opacity-0">
                    {isGraphTab ? (
                      <Share2 className={`w-3.5 h-3.5 ${isActive ? 'text-purple-400' : 'text-purple-500/80'}`} />
                    ) : isRefTab ? (
                      renderRefIcon()
                    ) : isCanvasDoc ? (
                      <BrainCircuit className={`w-3.5 h-3.5 ${isActive ? 'text-fuchsia-400' : 'text-fuchsia-500/80'}`} />
                    ) : (
                      <FileText className={`w-3.5 h-3.5 ${isActive ? 'text-indigo-400' : 'text-slate-400'}`} />
                    )}
                  </div>
                  <div
                    className="absolute inset-0 opacity-0 group-hover:opacity-100 flex items-center justify-center text-neutral-400 hover:text-neutral-200 transition-opacity duration-150 cursor-grab active:cursor-grabbing"
                    title="Drag tab to reorder"
                  >
                    <GripVertical className="w-3.5 h-3.5" />
                  </div>
                </div>

                {/* Flexible Title + In-Tab Hover Arrows (title gently fades & truncates with ... so tab & Edit button never shift) */}
                <div className="flex-1 min-w-0 flex items-center overflow-hidden">
                  <span
                    className={`flex-1 min-w-0 truncate font-medium transition-all duration-150 ${
                      hasReorderArrows
                        ? 'group-hover:[mask-image:linear-gradient(to_right,black_62%,rgba(0,0,0,0.35)_100%)]'
                        : ''
                    }`}
                  >
                    {displayTitle}
                  </span>

                  {hasReorderArrows && (
                    <div className="max-w-0 opacity-0 pointer-events-none overflow-hidden group-hover:max-w-[38px] group-hover:opacity-100 group-hover:pointer-events-auto transition-all duration-150 flex items-center gap-0.5 shrink-0 group-hover:pl-0.5">
                      {canMoveLeft && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            moveTab(index, 'left');
                          }}
                          className="p-0.5 hover:bg-neutral-700 text-neutral-400 hover:text-white rounded cursor-pointer"
                          title="Move tab left"
                        >
                          <ChevronLeft className="w-3 h-3" />
                        </button>
                      )}
                      {canMoveRight && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            moveTab(index, 'right');
                          }}
                          className="p-0.5 hover:bg-neutral-700 text-neutral-400 hover:text-white rounded cursor-pointer"
                          title="Move tab right"
                        >
                          <ChevronRight className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {/* Fixed Right Controls: Edit Mode Toggle + Close Tab Button (locked position on hover) */}
                <div className="shrink-0 flex items-center gap-1">
                  {isActive && !isGraphTab && !isCanvasDoc && !isRefTab && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onSetViewMode(viewMode === 'reading' ? 'edit' : 'reading');
                      }}
                      className={`px-1.5 py-0 h-[18px] rounded text-[9.5px] leading-none font-mono font-bold flex items-center gap-1 transition-colors cursor-pointer active:scale-95 shrink-0 ${
                        viewMode === 'reading'
                          ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 hover:bg-emerald-500/30'
                          : 'bg-indigo-500/20 text-indigo-300 border border-indigo-500/40 hover:bg-indigo-500/30'
                      }`}
                      title={`Current mode: ${viewMode === 'reading' ? 'Reading' : 'Editing'}. Click to toggle (Ctrl+E)`}
                    >
                      {viewMode === 'reading' ? (
                        <>
                          <BookOpen className="w-2.5 h-2.5 text-emerald-400" />
                          <span>Read</span>
                        </>
                      ) : (
                        <>
                          <Edit3 className="w-2.5 h-2.5 text-indigo-400" />
                          <span>Edit</span>
                        </>
                      )}
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onCloseTab(docId);
                    }}
                    className={`p-0.5 rounded hover:bg-rose-950 hover:text-rose-400 transition-colors shrink-0 cursor-pointer ${
                      isActive ? 'text-neutral-400' : 'text-neutral-500 group-hover:text-neutral-300'
                    }`}
                    title="Close tab"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              </div>
              </motion.div>
            );
          })}
          </AnimatePresence>

            {/* NEW TAB BUTTON */}
            <motion.button
              data-guide-target="tabbar-new-tab"
              layout="position"
              whileTap={{ scale: 0.92 }}
              transition={{ layout: { type: 'spring', stiffness: 460, damping: 36 } }}
              onClick={onNewTab}
              className="self-center h-11 w-11 md:h-[24px] md:w-[24px] flex items-center justify-center p-0 text-neutral-500 hover:text-white hover:bg-white/[0.06] rounded-md text-xs transition-colors shrink-0 cursor-pointer ml-0.5"
              title="Open New Tab"
            >
              <Plus className="w-3.5 h-3.5" />
            </motion.button>
          </div>

          {/* TAB LIST DROPDOWN (Placed outside overflow-x-auto & portaled so it never clips) */}
          <div className="relative shrink-0 self-center">
            <button
              ref={tabListBtnRef}
              onClick={() => setIsDropdownOpen((prev) => !prev)}
              className="h-11 w-11 md:h-[24px] md:w-[24px] flex items-center justify-center p-0 text-slate-500 dark:text-neutral-400 hover:text-slate-950 dark:hover:text-white hover:bg-slate-200/80 dark:hover:bg-neutral-800 rounded-md text-xs transition-colors cursor-pointer"
              title="All open tabs"
            >
              <ChevronDown className="w-3.5 h-3.5" />
            </button>

            <AnchoredPortal
              isOpen={isDropdownOpen}
              anchorRef={tabListBtnRef}
              portalRef={tabListPortalRef}
              align="left"
              offsetY={6}
            >
              <div className="bg-white dark:bg-[#1a1c23] border border-slate-200 dark:border-neutral-700 rounded-xl p-2 shadow-2xl w-56 text-xs space-y-1 text-slate-800 dark:text-neutral-200">
                <div className="px-2 py-1 text-[10px] font-bold text-slate-500 dark:text-neutral-400 uppercase tracking-wider border-b border-slate-200 dark:border-neutral-800">
                  Open Tabs ({visibleTabDocIds.length})
                </div>
                {visibleTabDocIds.map((docId) => {
                  const isGraph = docId === 'view-graph';
                  const refFile = docId.startsWith('ref-file:') ? referenceFilesById[docId] : undefined;
                  const isRef = Boolean(refFile);
                  const doc = !isGraph && !isRef ? documents.find((d) => d.id === docId) : undefined;
                  if (!isGraph && !isRef && !doc) return null;
                  const isActive = isGraph
                    ? activeTabDocId === 'view-graph' || viewMode === 'graph'
                    : docId === activeTabDocId && viewMode !== 'graph';
                  return (
                    <button
                      key={docId}
                      onClick={() => {
                        onSelectTab(docId);
                        setIsDropdownOpen(false);
                      }}
                      className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-left cursor-pointer transition-colors ${
                        isActive
                          ? 'bg-indigo-600 text-white font-bold'
                          : 'hover:bg-slate-100 dark:hover:bg-neutral-800 text-slate-700 dark:text-neutral-300'
                      }`}
                    >
                      <span className="truncate max-w-[160px] flex items-center gap-1.5">
                        {isGraph ? (
                          <Workflow className="w-3 h-3 text-amber-500 dark:text-amber-400" />
                        ) : isRef ? (
                          <FileIcon className="w-3 h-3 text-cyan-500 dark:text-cyan-400" />
                        ) : (
                          <FileText className="w-3 h-3 text-slate-400 dark:text-neutral-400" />
                        )}
                        <span>{isGraph ? 'Vault' : isRef && refFile ? refFile.name : doc?.title || 'Untitled'}</span>
                      </span>
                      {isActive && <span className="w-1.5 h-1.5 rounded-full bg-white" />}
                    </button>
                  );
                })}
              </div>
            </AnchoredPortal>
          </div>
        </div>
        </MotionConfig>

        {/* RIGHT CONTROLS: Balanced Compact Studio Action Strip */}
        <div className="flex items-center gap-1.5 shrink-0 pl-2 h-full">

          {/* Workspace Sticky Notepad Controls (Icon Only) */}
          {onTogglePlaceNotepad && (
            <div ref={notepadMenuRef} className="relative hidden sm:flex items-center">
              <div className="flex items-center h-[24px] rounded-lg border border-slate-200 dark:border-neutral-800/90 bg-white dark:bg-[#14151c] overflow-visible">
                <button
                  type="button"
                  onClick={() => {
                    onTogglePlaceNotepad();
                    setIsNotepadMenuOpen(false);
                  }}
                  className={`h-full flex items-center justify-center px-1.5 py-0 rounded-l-lg text-xs transition-colors cursor-pointer shrink-0 ${
                    isPlacingNotepad
                      ? 'bg-[#FDF0B3] text-[#2D2E2A]'
                      : 'text-slate-600 dark:text-neutral-300 hover:text-slate-950 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-neutral-800/70'
                  }`}
                  title={
                    isPlacingNotepad
                      ? 'Click anywhere on this document to place a notepad (Esc to cancel)'
                      : 'Place a collapsible notepad anywhere on this document'
                  }
                  aria-label="Notepad"
                >
                  <StickyNote className={`w-3.5 h-3.5 shrink-0 ${isPlacingNotepad ? 'text-[#7A6316]' : 'text-amber-500 dark:text-amber-300'}`} />
                </button>
                <button
                  type="button"
                  onClick={() => setIsNotepadMenuOpen((prev) => !prev)}
                  className="h-full px-1.5 py-0 rounded-r-lg border-l border-slate-200 dark:border-neutral-800 text-slate-500 dark:text-neutral-400 hover:text-slate-950 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-neutral-800/70 transition-colors cursor-pointer flex items-center gap-0.5 whitespace-nowrap shrink-0"
                  title="Manage document notepads"
                  aria-label="Manage document notepads"
                >
                  {notepads.length > 0 && (
                    <span className="text-[9.5px] leading-none font-mono tabular-nums text-amber-600 dark:text-amber-300">
                      {notepads.length}
                    </span>
                  )}
                  <ChevronDown className="w-3 h-3" />
                </button>
              </div>

              <AnchoredPortal
                isOpen={isNotepadMenuOpen}
                anchorRef={notepadMenuRef}
                portalRef={notepadPortalRef}
                align="right"
                offsetY={6}
              >
                <div className="bg-white dark:bg-[#161720] border border-slate-200 dark:border-neutral-700 rounded-xl p-2 shadow-2xl w-64 text-xs space-y-1.5 text-slate-900 dark:text-white">
                  <div className="px-2 py-1 text-[10px] font-semibold text-slate-500 dark:text-neutral-400 uppercase tracking-wider border-b border-slate-200 dark:border-neutral-800 flex items-center justify-between">
                    <span>Document Notepads</span>
                    <span className="font-mono tabular-nums text-amber-600 dark:text-amber-300">{notepads.length}</span>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      onTogglePlaceNotepad();
                      setIsNotepadMenuOpen(false);
                    }}
                    className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-left text-slate-700 dark:text-neutral-200 hover:bg-slate-100 dark:hover:bg-neutral-800 cursor-pointer transition-colors"
                  >
                    <StickyNote className="w-3.5 h-3.5 text-amber-500 dark:text-amber-300 shrink-0" />
                    <span>{isPlacingNotepad ? 'Cancel placement' : 'Click document to place'}</span>
                  </button>

                  {onAddNotepadCenter && (
                    <button
                      type="button"
                      onClick={() => {
                        onAddNotepadCenter();
                        setIsNotepadMenuOpen(false);
                      }}
                      className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-left text-slate-700 dark:text-neutral-200 hover:bg-slate-100 dark:hover:bg-neutral-800 cursor-pointer transition-colors"
                    >
                      <Plus className="w-3.5 h-3.5 text-amber-500 dark:text-amber-300 shrink-0" />
                      <span>Drop notepad now</span>
                    </button>
                  )}

                  {notepads.length > 0 && onToggleCollapseAllNotepads && (
                    <div className="grid grid-cols-2 gap-1 pt-1 border-t border-slate-200 dark:border-neutral-800">
                      <button
                        type="button"
                        onClick={() => {
                          onToggleCollapseAllNotepads(true);
                          setIsNotepadMenuOpen(false);
                        }}
                        className="flex items-center justify-center gap-1 px-2 py-1 rounded-lg bg-slate-100 dark:bg-neutral-900 hover:bg-slate-200 dark:hover:bg-neutral-800 text-slate-700 dark:text-neutral-300 text-[11px] cursor-pointer"
                      >
                        <Minimize2 className="w-3 h-3" />
                        <span>Collapse all</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onToggleCollapseAllNotepads(false);
                          setIsNotepadMenuOpen(false);
                        }}
                        className="flex items-center justify-center gap-1 px-2 py-1 rounded-lg bg-slate-100 dark:bg-neutral-900 hover:bg-slate-200 dark:hover:bg-neutral-800 text-slate-700 dark:text-neutral-300 text-[11px] cursor-pointer"
                      >
                        <Maximize2 className="w-3 h-3" />
                        <span>Expand all</span>
                      </button>
                    </div>
                  )}

                  {notepads.length > 0 && (
                    <div className="pt-1 border-t border-slate-200 dark:border-neutral-800 max-h-40 overflow-y-auto custom-scrollbar space-y-1">
                      {notepads.map((pad) => {
                        const label =
                          (pad.content || '')
                            .split('\n')
                            .map((l) => l.trim())
                            .find(Boolean) || 'Empty notepad';
                        return (
                          <div
                            key={pad.id}
                            className="flex items-center justify-between gap-1 px-2 py-1 rounded-lg hover:bg-slate-100 dark:hover:bg-neutral-800/80 text-slate-700 dark:text-neutral-300"
                          >
                            <button
                              type="button"
                              onClick={() => {
                                onFocusNotepad?.(pad.id);
                                setIsNotepadMenuOpen(false);
                              }}
                              className="flex-1 min-w-0 text-left truncate text-[11px] cursor-pointer hover:text-slate-950 dark:hover:text-white"
                              title={label}
                            >
                              {label}
                            </button>
                            {onDeleteNotepad && (
                              <button
                                type="button"
                                onClick={() => onDeleteNotepad(pad.id)}
                                className="p-1 text-slate-400 dark:text-neutral-500 hover:text-rose-500 dark:hover:text-rose-400 rounded cursor-pointer shrink-0"
                                title="Delete notepad"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </AnchoredPortal>
            </div>
          )}

          {/* Share Reading-Mode Viewer Link (7-Day Active Window + Permanent File & Tree Links + All Shared Links) */}
          {onGenerateShareLink && activeTabDocId !== 'view-graph' && (() => {
            const nonTrashedDocs = documents.filter((d) => !d.isDeleted);
            const activeDocFileSlug = activeDoc ? getPermanentFileShareSlug(activeDoc) : '';
            const contextTreeCandidates = activeDoc
              ? resolveStrictTreeShareCandidates(
                  activeDoc,
                  nonTrashedDocs,
                  workspaceContextDocIds
                ).included
              : [];
            const isStrictContextConfigured = workspaceContextDocIds !== undefined;
            const activeTreeMemberDoc = isStrictContextConfigured
              ? contextTreeCandidates.find((d) => isTreeShareActive(d)) ||
                (contextTreeCandidates.some((d) => d.id === activeDoc?.id) && isTreeShareActive(activeDoc)
                  ? activeDoc
                  : undefined)
              : isTreeShareActive(activeDoc)
              ? activeDoc
              : undefined;
            const treeMetaSourceDoc =
              activeTreeMemberDoc || contextTreeCandidates[0] || activeDoc;
            const activeDocTreeSlug = treeMetaSourceDoc
              ? getAssignedTreeShareSlug(treeMetaSourceDoc, user?.id, nonTrashedDocs)
              : '';
            const activeDocFileUrl = activeDocFileSlug ? buildViewerShareUrl(activeDocFileSlug) : '';
            const activeDocTreeUrl = activeDocTreeSlug ? buildViewerShareUrl(activeDocTreeSlug) : '';
            const activeDocFileExpiry = getEffectiveFileShareExpiry(activeDoc);
            const activeDocTreeExpiry = getEffectiveTreeShareExpiry(treeMetaSourceDoc);
            const isCurrentFileActive = isFileShareActive(activeDoc);
            const isCurrentTreeActive = isStrictContextConfigured
              ? contextTreeCandidates.length > 0 && Boolean(activeTreeMemberDoc)
              : isTreeShareActive(activeDoc);
            const isCurrentDocShared = isCurrentFileActive || isCurrentTreeActive;

            // Aggregate all shared links across workspace/documents (grouped trees + individual files)
            const treeGroupsMap = new Map<
              string,
              {
                treeSlug: string;
                url: string;
                rootDoc: JotDocument;
                docs: JotDocument[];
                expiresAt?: string;
                isActive: boolean;
                workspaceName: string;
              }
            >();
            const fileShareItems: Array<{
              doc: JotDocument;
              slug: string;
              url: string;
              expiresAt?: string;
              isActive: boolean;
            }> = [];

            nonTrashedDocs.forEach((d) => {
              const fileExp = getEffectiveFileShareExpiry(d);
              const fileAct = isFileShareActive(d);
              if (fileAct || Boolean(d.fileShareExpiresAt)) {
                const fSlug = getPermanentFileShareSlug(d);
                fileShareItems.push({
                  doc: d,
                  slug: fSlug,
                  url: buildViewerShareUrl(fSlug),
                  expiresAt: fileExp,
                  isActive: fileAct,
                });
              }

              const treeExp = getEffectiveTreeShareExpiry(d);
              const treeAct = isTreeShareActive(d);
              if (isMarkdownJottingDoc(d) && (treeAct || Boolean(d.treeShareExpiresAt))) {
                const tSlug = getAssignedTreeShareSlug(d, user?.id, nonTrashedDocs);
                const wsName =
                  workspaces.find((w) => w.id === d.workspaceId || w.documentIds?.includes(d.id))?.name ||
                  'Workspace Context';
                const existing = treeGroupsMap.get(tSlug);
                if (!existing) {
                  treeGroupsMap.set(tSlug, {
                    treeSlug: tSlug,
                    url: buildViewerShareUrl(tSlug),
                    rootDoc: d,
                    docs: [d],
                    expiresAt: treeExp,
                    isActive: treeAct,
                    workspaceName: wsName,
                  });
                } else {
                  existing.docs.push(d);
                  if (d.id === d.treeRootDocId) existing.rootDoc = d;
                  if (treeAct) existing.isActive = true;
                  if (
                    treeExp &&
                    (!existing.expiresAt ||
                      new Date(treeExp).getTime() > new Date(existing.expiresAt).getTime())
                  ) {
                    existing.expiresAt = treeExp;
                  }
                }
              }
            });

            treeGroupsMap.forEach((group) => {
              group.docs.sort((a, b) => {
                const ao = typeof a.treeContextOrder === 'number' ? a.treeContextOrder : Number.MAX_SAFE_INTEGER;
                const bo = typeof b.treeContextOrder === 'number' ? b.treeContextOrder : Number.MAX_SAFE_INTEGER;
                return ao - bo;
              });
            });

            const sharedTreeItems = Array.from(treeGroupsMap.values());
            const totalActiveSharedCount =
              sharedTreeItems.filter((t) => t.isActive).length +
              fileShareItems.filter((f) => f.isActive).length;
            const totalListedSharedCount = sharedTreeItems.length + fileShareItems.length;

            return (
              <div ref={sharePopoverRef} className="relative hidden md:block">
                <button
                  ref={shareBtnRef}
                  type="button"
                  onClick={() => {
                    const nextOpen = !isSharePopoverOpen;
                    setIsSharePopoverOpen(nextOpen);
                    if (nextOpen && isProCloudMode) {
                      setSharePopoverTab(activeDoc ? 'current' : 'all');
                      if (isCurrentTreeActive && activeDocTreeUrl) {
                        setShareState({
                          url: activeDocTreeUrl,
                          syncedToCloud: true,
                          busy: false,
                          copied: false,
                          shareScope: 'tree',
                          expiresAt: activeDocTreeExpiry,
                        });
                      } else if (isCurrentFileActive && activeDocFileUrl) {
                        setShareState({
                          url: activeDocFileUrl,
                          syncedToCloud: true,
                          busy: false,
                          copied: false,
                          shareScope: 'file',
                          expiresAt: activeDocFileExpiry,
                        });
                      } else {
                        setShareState({
                          url: '',
                          syncedToCloud: false,
                          busy: false,
                          copied: false,
                          shareScope: undefined,
                        });
                      }
                    }
                  }}
                  className={`flex items-center gap-1 h-[24px] px-2 py-0 rounded-lg border text-[10.5px] leading-none transition-colors cursor-pointer shrink-0 ${
                    !isProCloudMode
                      ? 'bg-white dark:bg-[#14151c] border-slate-200 dark:border-neutral-800/90 text-slate-600 dark:text-neutral-300 hover:bg-slate-100 dark:hover:bg-neutral-800/70'
                      : isSharePopoverOpen || isCurrentDocShared
                      ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-300 dark:border-emerald-500/50 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/60'
                      : 'bg-white dark:bg-[#14151c] border-slate-200 dark:border-neutral-800/90 text-slate-600 dark:text-neutral-300 hover:text-slate-950 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-neutral-800/70'
                  }`}
                  title={
                    isProCloudMode
                      ? 'Share Reading Mode link (7-day active window, permanent file & tree links)'
                      : 'Local-Only Free Plan — cloud share links require Pro'
                  }
                  aria-label="Share document link"
                >
                  {!isProCloudMode ? (
                    <Lock className="w-3.5 h-3.5 shrink-0 text-slate-500 dark:text-neutral-400" />
                  ) : shareState.copied && isSharePopoverOpen ? (
                    <Check className="w-3.5 h-3.5 shrink-0 text-emerald-500 dark:text-emerald-400" />
                  ) : (
                    <Link2 className="w-3.5 h-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                  )}
                  {isProCloudMode && totalActiveSharedCount > 0 && (
                    <span className="text-[9.5px] leading-none font-mono font-bold px-1 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 tabular-nums">
                      {totalActiveSharedCount}
                    </span>
                  )}
                </button>

                <AnchoredPortal
                  isOpen={isSharePopoverOpen}
                  anchorRef={shareBtnRef}
                  portalRef={sharePortalRef}
                  align="right"
                  offsetY={6}
                >
                  {!isProCloudMode ? (
                    <div className="bg-white dark:bg-[#14161f] border border-slate-200 dark:border-neutral-700 rounded-xl p-4 shadow-2xl w-[340px] max-w-[calc(100vw-24px)] text-xs space-y-3 text-slate-900 dark:text-white">
                      <div className="flex items-start gap-2.5">
                        <div className="w-8 h-8 rounded-lg bg-slate-100 dark:bg-white/[0.06] border border-slate-200 dark:border-white/10 flex items-center justify-center shrink-0">
                          <Lock className="w-4 h-4 text-slate-700 dark:text-slate-200" />
                        </div>
                        <div className="min-w-0 space-y-0.5">
                          <div className="font-semibold text-slate-900 dark:text-white text-xs">
                            Local-Only Storage (Free Plan)
                          </div>
                          <p className="text-[11px] text-slate-600 dark:text-neutral-400 leading-relaxed">
                            Your notes and files stay 100% on your device. Because nothing is uploaded to the cloud, public share links are unavailable on the Free plan.
                          </p>
                        </div>
                      </div>
                      <div className="rounded-lg bg-slate-50 dark:bg-white/[0.03] border border-slate-200/80 dark:border-white/[0.08] p-2.5 text-[11px] text-slate-600 dark:text-neutral-300 space-y-1">
                        <div className="font-medium text-slate-800 dark:text-neutral-100">
                          Want to send a file to someone?
                        </div>
                        <p className="leading-relaxed">
                          Use <span className="font-semibold">File → Download (.md, .docx, .pdf, .json)</span> to export locally, or upgrade to Pro for Cloud Sync &amp; 7-day Share Links.
                        </p>
                      </div>
                      <div className="flex items-center justify-end gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => setIsSharePopoverOpen(false)}
                          className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/12 text-slate-700 dark:text-neutral-300 hover:bg-slate-100 dark:hover:bg-white/[0.06] text-[11px] font-medium cursor-pointer"
                        >
                          Got it
                        </button>
                        {onOpenPlanModal && (
                          <button
                            type="button"
                            onClick={() => {
                              setIsSharePopoverOpen(false);
                              onOpenPlanModal();
                            }}
                            className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-[11px] font-semibold cursor-pointer"
                          >
                            View Pro Plan
                          </button>
                        )}
                      </div>
                    </div>
                  ) : (
                  <div className="bg-white dark:bg-[#11131b] border border-slate-200 dark:border-white/[0.12] rounded-xl p-3.5 shadow-2xl w-[390px] max-w-[calc(100vw-24px)] text-xs space-y-3 text-slate-900 dark:text-slate-100">
                    {/* Header + Sub-tabs: This File vs All Shared Links */}
                    <div className="space-y-2 pb-2.5 border-b border-slate-200 dark:border-white/[0.08]">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <div className="w-7 h-7 rounded-lg bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/30 flex items-center justify-center shrink-0">
                            <BookOpen className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                          </div>
                          <div className="min-w-0">
                            <div className="font-semibold text-slate-900 dark:text-white text-[11.5px] truncate">
                              Share for Reading
                            </div>
                            <div className="text-[10px] text-slate-500 dark:text-slate-400">
                              Active for 7 days per share · permanent links assigned per file &amp; tree
                            </div>
                          </div>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-1 bg-slate-100 dark:bg-[#090a10] p-1 rounded-lg border border-slate-200 dark:border-white/[0.08]">
                        <button
                          type="button"
                          onClick={() => setSharePopoverTab('current')}
                          className={`py-1 px-2 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                            sharePopoverTab === 'current'
                              ? 'bg-white dark:bg-[#1a1d2a] text-slate-900 dark:text-white shadow-xs border border-slate-200/80 dark:border-white/[0.08]'
                              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 border border-transparent'
                          }`}
                        >
                          This File
                        </button>
                        <button
                          type="button"
                          onClick={() => setSharePopoverTab('all')}
                          className={`py-1 px-2 rounded-md text-[11px] font-semibold transition-colors cursor-pointer flex items-center justify-center gap-1.5 ${
                            sharePopoverTab === 'all'
                              ? 'bg-white dark:bg-[#1a1d2a] text-slate-900 dark:text-white shadow-xs border border-slate-200/80 dark:border-white/[0.08]'
                              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 border border-transparent'
                          }`}
                        >
                          <span>All Shared Links</span>
                          <span
                            className={`text-[10px] font-mono px-1.5 py-0.2 rounded ${
                              totalActiveSharedCount > 0
                                ? 'bg-emerald-500/15 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300'
                                : 'bg-slate-200 dark:bg-white/[0.08] text-slate-600 dark:text-slate-300'
                            }`}
                          >
                            {totalListedSharedCount}
                          </span>
                        </button>
                      </div>
                    </div>

                    {sharePopoverTab === 'current' ? (
                      !activeDoc ? (
                        <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#171a24] border border-slate-200 dark:border-white/[0.09] text-center space-y-2">
                          <FileText className="w-5 h-5 text-slate-400 dark:text-slate-400 mx-auto" />
                          <div className="text-[11px] font-semibold text-slate-900 dark:text-slate-100">
                            No jotting currently open
                          </div>
                          <p className="text-[10px] text-slate-600 dark:text-slate-400 leading-relaxed">
                            Click a jotting from the sidebar to share that file or its entire file tree, or check{' '}
                            <button
                              type="button"
                              onClick={() => setSharePopoverTab('all')}
                              className="text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer font-medium"
                            >
                              All Shared Links
                            </button>.
                          </p>
                        </div>
                      ) : (
                      <div className="space-y-2.5">
                        {/* Card 1: Just This File (Assigned Permanent File Link) */}
                        <div
                          className={`p-3 rounded-xl border space-y-2.5 transition-all ${
                            isCurrentFileActive
                              ? 'bg-emerald-50/90 dark:bg-emerald-950/35 border-emerald-300 dark:border-emerald-500/50'
                              : 'bg-slate-50 dark:bg-[#171a24] border-slate-200 dark:border-white/[0.09]'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-start gap-2 min-w-0">
                              <FileText className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0 mt-0.5" />
                              <div className="min-w-0">
                                <div className="font-semibold text-[11.5px] text-slate-900 dark:text-white">
                                  Just This File
                                </div>
                                <p className="text-[10.5px] text-slate-600 dark:text-slate-300 leading-snug mt-0.5">
                                  Permanent link assigned to this file only (links &amp; tree stay private).
                                </p>
                              </div>
                            </div>
                            <span
                              className={`text-[9.5px] font-mono px-1.5 py-0.5 rounded-md border shrink-0 whitespace-nowrap ${
                                isCurrentFileActive
                                  ? 'bg-emerald-100 dark:bg-emerald-500/20 text-emerald-800 dark:text-emerald-200 border-emerald-300 dark:border-emerald-500/40'
                                  : activeDocFileExpiry && !isShareTimestampActive(activeDocFileExpiry)
                                  ? 'bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-200 border-amber-300 dark:border-amber-500/40'
                                  : 'bg-white dark:bg-[#0d0f17] text-slate-600 dark:text-slate-300 border-slate-200 dark:border-white/[0.12]'
                              }`}
                            >
                              {isCurrentFileActive
                                ? getRemainingShareTimeLabel(activeDocFileExpiry)
                                : activeDocFileExpiry && !isShareTimestampActive(activeDocFileExpiry)
                                ? 'Expired'
                                : '7d on share'}
                            </span>
                          </div>

                          {activeDocFileUrl && (
                            <div className="flex items-center gap-1.5">
                              <input
                                type="text"
                                readOnly
                                value={activeDocFileUrl}
                                onClick={(e) => (e.target as HTMLInputElement).select()}
                                className="flex-1 min-w-0 bg-white dark:bg-[#080a10] border border-slate-300 dark:border-white/[0.12] rounded-lg px-2.5 py-1.5 text-[10.5px] text-slate-800 dark:text-slate-100 font-mono focus:outline-none focus:border-sky-500 dark:focus:border-sky-400"
                                title="Permanent single-file link for this jotting"
                              />
                              <button
                                type="button"
                                disabled={shareState.busy}
                                onClick={() => {
                                  if (!isCurrentFileActive) {
                                    void handlePublishWithScope('file', activeDoc?.id, 'current-file');
                                  } else {
                                    void handleCopyShareUrl('current-file', activeDocFileUrl);
                                  }
                                }}
                                className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#222636] hover:bg-slate-100 dark:hover:bg-[#2c3145] border border-slate-200 dark:border-white/[0.12] text-slate-800 dark:text-slate-100 text-[10.5px] font-semibold flex items-center gap-1 cursor-pointer shrink-0 disabled:opacity-60 shadow-xs transition-colors"
                                title={
                                  isCurrentFileActive
                                    ? 'Copy permanent single-file link'
                                    : 'Activate for 7 days & copy permanent single-file link'
                                }
                              >
                                {copiedLinkKey === 'current-file' ? (
                                  <Check className="w-3 h-3 text-emerald-500 dark:text-emerald-400" />
                                ) : (
                                  <Copy className="w-3 h-3" />
                                )}
                                <span>
                                  {copiedLinkKey === 'current-file'
                                    ? 'Copied'
                                    : isCurrentFileActive
                                    ? 'Copy'
                                    : 'Share & Copy'}
                                </span>
                              </button>
                            </div>
                          )}

                          <div className="flex items-center justify-between gap-1.5 pt-0.5">
                            <button
                              type="button"
                              disabled={shareState.busy}
                              onClick={() => handlePublishWithScope('file')}
                              className="px-2.5 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-[10.5px] font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-60 shadow-xs transition-colors"
                            >
                              <RefreshCw className="w-3 h-3" />
                              <span>{isCurrentFileActive ? 'Renew 7 Days' : 'Activate Link (7d)'}</span>
                            </button>

                            <div className="flex items-center gap-1.5">
                              {isCurrentFileActive && onUnpublishShareLink && (
                                <button
                                  type="button"
                                  onClick={() => onUnpublishShareLink('file')}
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white dark:bg-[#10121b] hover:bg-rose-50 dark:hover:bg-rose-950/60 border border-slate-200 dark:border-white/[0.12] hover:border-rose-300 dark:hover:border-rose-500/50 text-slate-700 dark:text-slate-200 hover:text-rose-700 dark:hover:text-rose-200 text-[10.5px] font-medium cursor-pointer transition-colors"
                                  title="Unshare single-file link (keeps permanent URL)"
                                >
                                  <Lock className="w-3 h-3" />
                                  <span>Unshare</span>
                                </button>
                              )}
                              {isCurrentFileActive && activeDocFileUrl && (
                                <a
                                  href={activeDocFileUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[10.5px] font-semibold transition-colors"
                                >
                                  <span>Open</span>
                                  <ExternalLink className="w-3 h-3" />
                                </a>
                              )}
                            </div>
                          </div>
                        </div>

                        {/* Card 2: Workspace Context Tree & Backlinks (Only Notes in Workspace Context Block) */}
                        <div
                          className={`p-3 rounded-xl border space-y-2.5 transition-all ${
                            isCurrentTreeActive
                              ? 'bg-indigo-50/90 dark:bg-indigo-950/35 border-indigo-300 dark:border-indigo-500/50'
                              : 'bg-slate-50 dark:bg-[#171a24] border-slate-200 dark:border-white/[0.09]'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-start gap-2 min-w-0">
                              <GitFork className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0 mt-0.5" />
                              <div className="min-w-0">
                                <div className="font-semibold text-[11.5px] text-slate-900 dark:text-white">
                                  Workspace Context Tree
                                </div>
                                <p className="text-[10.5px] text-slate-600 dark:text-slate-300 leading-snug mt-0.5">
                                  {isStrictContextConfigured
                                    ? `Shares only the ${contextTreeCandidates.length} note${
                                        contextTreeCandidates.length === 1 ? '' : 's'
                                      } in your Workspace Context block in order.`
                                    : 'Every file in this tree uses this same permanent link + left sidebar graph view.'}
                                </p>
                              </div>
                            </div>
                            <span
                              className={`text-[9.5px] font-mono px-1.5 py-0.5 rounded-md border shrink-0 whitespace-nowrap ${
                                isCurrentTreeActive
                                  ? 'bg-indigo-100 dark:bg-indigo-500/20 text-indigo-800 dark:text-indigo-200 border-indigo-300 dark:border-indigo-500/40'
                                  : activeDocTreeExpiry && !isShareTimestampActive(activeDocTreeExpiry)
                                  ? 'bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-200 border-amber-300 dark:border-amber-500/40'
                                  : 'bg-white dark:bg-[#0d0f17] text-slate-600 dark:text-slate-300 border-slate-200 dark:border-white/[0.12]'
                              }`}
                            >
                              {isCurrentTreeActive
                                ? getRemainingShareTimeLabel(activeDocTreeExpiry)
                                : activeDocTreeExpiry && !isShareTimestampActive(activeDocTreeExpiry)
                                ? 'Expired'
                                : '7d on share'}
                            </span>
                          </div>

                          {isStrictContextConfigured && contextTreeCandidates.length === 0 ? (
                            <div className="rounded-lg bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 p-2.5 space-y-2">
                              <p className="text-[10.5px] text-amber-800 dark:text-amber-200 leading-relaxed">
                                Your Workspace Context block is empty. Add notes to Context so only those notes appear in Share Mode.
                              </p>
                              {onOpenWorkspaceContext && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setIsSharePopoverOpen(false);
                                    onOpenWorkspaceContext();
                                  }}
                                  className="px-2.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-[10.5px] font-semibold cursor-pointer transition-colors"
                                >
                                  Open Workspace Context
                                </button>
                              )}
                            </div>
                          ) : (
                            <>
                              {isStrictContextConfigured && contextTreeCandidates.length > 0 && (
                                <div className="text-[10px] text-slate-600 dark:text-slate-300 bg-white/75 dark:bg-[#0d1018] border border-slate-200/80 dark:border-white/[0.08] rounded-lg px-2.5 py-1.5 leading-relaxed">
                                  <span className="font-semibold text-indigo-700 dark:text-indigo-300">
                                    Context ({contextTreeCandidates.length}):
                                  </span>{' '}
                                  {contextTreeCandidates
                                    .slice(0, 4)
                                    .map((d, idx) => `${idx + 1}. ${d.title || 'Untitled'}`)
                                    .join(' · ')}
                                  {contextTreeCandidates.length > 4
                                    ? ` · +${contextTreeCandidates.length - 4} more`
                                    : ''}
                                </div>
                              )}

                              {activeDocTreeUrl && (
                                <div className="flex items-center gap-1.5">
                                  <input
                                    type="text"
                                    readOnly
                                    value={activeDocTreeUrl}
                                    onClick={(e) => (e.target as HTMLInputElement).select()}
                                    className="flex-1 min-w-0 bg-white dark:bg-[#080a10] border border-slate-300 dark:border-white/[0.12] rounded-lg px-2.5 py-1.5 text-[10.5px] text-slate-800 dark:text-slate-100 font-mono focus:outline-none focus:border-indigo-500 dark:focus:border-indigo-400"
                                    title="Permanent context-tree link shared across notes in Workspace Context"
                                  />
                                  <button
                                    type="button"
                                    disabled={shareState.busy}
                                    onClick={() => {
                                      if (!isCurrentTreeActive) {
                                        void handlePublishWithScope('tree', activeDoc?.id, 'current-tree');
                                      } else {
                                        void handleCopyShareUrl('current-tree', activeDocTreeUrl);
                                      }
                                    }}
                                    className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#222636] hover:bg-slate-100 dark:hover:bg-[#2c3145] border border-slate-200 dark:border-white/[0.12] text-slate-800 dark:text-slate-100 text-[10.5px] font-semibold flex items-center gap-1 cursor-pointer shrink-0 disabled:opacity-60 shadow-xs transition-colors"
                                    title={
                                      isCurrentTreeActive
                                        ? 'Copy permanent context-tree link'
                                        : 'Share Workspace Context notes for 7 days & copy link'
                                    }
                                  >
                                    {copiedLinkKey === 'current-tree' ? (
                                      <Check className="w-3 h-3 text-emerald-500 dark:text-emerald-400" />
                                    ) : (
                                      <Copy className="w-3 h-3" />
                                    )}
                                    <span>
                                      {copiedLinkKey === 'current-tree'
                                        ? 'Copied'
                                        : isCurrentTreeActive
                                        ? 'Copy'
                                        : 'Share & Copy'}
                                    </span>
                                  </button>
                                </div>
                              )}

                              <div className="flex items-center justify-between gap-1.5 pt-0.5">
                                <button
                                  type="button"
                                  disabled={shareState.busy}
                                  onClick={() => handlePublishWithScope('tree', activeDoc?.id)}
                                  className="px-2.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-[10.5px] font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-60 shadow-xs transition-colors"
                                >
                                  <RefreshCw className="w-3 h-3" />
                                  <span>{isCurrentTreeActive ? 'Renew Tree (7d)' : 'Share Context (7d)'}</span>
                                </button>

                                <div className="flex items-center gap-1.5">
                                  {isCurrentTreeActive && onUnpublishShareLink && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        onUnpublishShareLink(
                                          'tree',
                                          activeTreeMemberDoc?.id || activeDoc?.id
                                        )
                                      }
                                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white dark:bg-[#10121b] hover:bg-rose-50 dark:hover:bg-rose-950/60 border border-slate-200 dark:border-white/[0.12] hover:border-rose-300 dark:hover:border-rose-500/50 text-slate-700 dark:text-slate-200 hover:text-rose-700 dark:hover:text-rose-200 text-[10.5px] font-medium cursor-pointer transition-colors"
                                      title="Unshare context tree link (keeps permanent URL)"
                                    >
                                      <Lock className="w-3 h-3" />
                                      <span>Unshare</span>
                                    </button>
                                  )}
                                  {isCurrentTreeActive && activeDocTreeUrl && (
                                    <a
                                      href={activeDocTreeUrl}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[10.5px] font-semibold transition-colors"
                                    >
                                      <span>Open</span>
                                      <ExternalLink className="w-3 h-3" />
                                    </a>
                                  )}
                                </div>
                              </div>
                            </>
                          )}
                        </div>

                        {shareState.busy && (
                          <div className="py-1 text-center text-[11px] text-slate-600 dark:text-slate-300">
                            {shareState.shareScope === 'tree'
                              ? 'Publishing file tree, links & backlinks...'
                              : 'Activating permanent file link for 7 days...'}
                          </div>
                        )}
                      </div>
                      )
                    ) : (
                      /* All Shared Links Tab */
                      <div className="space-y-2.5 max-h-[340px] overflow-y-auto custom-scrollbar pr-0.5">
                        {totalListedSharedCount === 0 ? (
                          <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#171a24] border border-slate-200 dark:border-white/[0.09] text-center space-y-1.5">
                            <Clock className="w-5 h-5 text-slate-400 dark:text-slate-400 mx-auto" />
                            <div className="text-[11px] font-semibold text-slate-900 dark:text-slate-100">
                              No shared links yet
                            </div>
                            <p className="text-[10px] text-slate-600 dark:text-slate-400 leading-relaxed">
                              Activate a single-file or entire file-tree link in the{' '}
                              <button
                                type="button"
                                onClick={() => setSharePopoverTab('current')}
                                className="text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer font-medium"
                              >
                                This File
                              </button>{' '}
                              tab. Links stay active for 7 days and retain their permanent URLs.
                            </p>
                          </div>
                        ) : (
                          <>
                            {sharedTreeItems.length > 0 && (
                              <div className="space-y-1.5">
                                <div className="text-[10px] font-semibold uppercase tracking-wider text-indigo-700 dark:text-indigo-300">
                                  File Tree Links ({sharedTreeItems.length})
                                </div>
                                {sharedTreeItems.map((item) => (
                                  <div
                                    key={item.treeSlug}
                                    className={`p-2.5 rounded-xl border space-y-1.5 ${
                                      item.isActive
                                        ? 'bg-indigo-50/80 dark:bg-indigo-950/30 border-indigo-200 dark:border-indigo-500/40'
                                        : 'bg-slate-50 dark:bg-[#171a24] border-slate-200 dark:border-white/[0.09]'
                                    }`}
                                  >
                                    <div className="flex items-center justify-between gap-2">
                                      <div className="flex items-center gap-1.5 min-w-0">
                                        <GitFork className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
                                        <span className="font-semibold text-[11px] text-slate-900 dark:text-white truncate">
                                          {item.workspaceName} ({item.docs.length} files)
                                        </span>
                                      </div>
                                      <span
                                        className={`text-[9.5px] font-mono px-1.5 py-0.5 rounded border shrink-0 ${
                                          item.isActive
                                            ? 'bg-emerald-100 dark:bg-emerald-500/20 text-emerald-800 dark:text-emerald-200 border-emerald-300 dark:border-emerald-500/35'
                                            : 'bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-200 border-amber-300 dark:border-amber-500/35'
                                        }`}
                                      >
                                        {getRemainingShareTimeLabel(item.expiresAt)}
                                      </span>
                                    </div>
                                    <div className="text-[10px] font-mono text-slate-600 dark:text-slate-300 truncate bg-white/80 dark:bg-[#080a10] border border-slate-200/80 dark:border-white/[0.08] rounded px-2 py-1">
                                      {item.url}
                                    </div>
                                    <div className="flex items-center justify-between gap-1.5">
                                      <div className="flex items-center gap-1">
                                        <button
                                          type="button"
                                          onClick={() => handleCopyShareUrl(`all-tree-${item.treeSlug}`, item.url)}
                                          className="px-2 py-1 rounded-md bg-white dark:bg-[#222636] hover:bg-slate-100 dark:hover:bg-[#2c3145] border border-slate-200 dark:border-white/[0.12] text-slate-800 dark:text-slate-100 text-[10px] font-medium cursor-pointer flex items-center gap-1 transition-colors"
                                        >
                                          {copiedLinkKey === `all-tree-${item.treeSlug}` ? (
                                            <Check className="w-2.5 h-2.5 text-emerald-500 dark:text-emerald-400" />
                                          ) : (
                                            <Copy className="w-2.5 h-2.5" />
                                          )}
                                          <span>{copiedLinkKey === `all-tree-${item.treeSlug}` ? 'Copied' : 'Copy'}</span>
                                        </button>
                                        <button
                                          type="button"
                                          disabled={shareState.busy}
                                          onClick={() => handlePublishWithScope('tree', item.rootDoc.id)}
                                          className="px-2 py-1 rounded-md bg-indigo-600 hover:bg-indigo-500 text-white text-[10px] font-medium cursor-pointer flex items-center gap-1 transition-colors"
                                        >
                                          <RefreshCw className="w-2.5 h-2.5" />
                                          <span>Renew 7d</span>
                                        </button>
                                      </div>
                                      <div className="flex items-center gap-1">
                                        {item.isActive && onUnpublishShareLink && (
                                          <button
                                            type="button"
                                            onClick={() => onUnpublishShareLink('tree', item.rootDoc.id)}
                                            className="px-2 py-1 rounded-md bg-white dark:bg-[#10121b] hover:bg-rose-50 dark:hover:bg-rose-950/60 border border-slate-200 dark:border-white/[0.12] hover:border-rose-300 dark:hover:border-rose-500/40 text-slate-700 dark:text-slate-200 hover:text-rose-700 dark:hover:text-rose-200 text-[10px] cursor-pointer transition-colors"
                                          >
                                            Unshare
                                          </button>
                                        )}
                                        {item.isActive && (
                                          <a
                                            href={item.url}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="px-2 py-1 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white text-[10px] font-semibold flex items-center gap-1 transition-colors"
                                          >
                                            <span>Open</span>
                                            <ExternalLink className="w-2.5 h-2.5" />
                                          </a>
                                        )}
                                      </div>
                                    </div>
                                  </div>
                                ))}
                              </div>
                            )}

                            {fileShareItems.length > 0 && (
                              <div className="space-y-1.5">
                                <div className="text-[10px] font-semibold uppercase tracking-wider text-sky-700 dark:text-sky-300">
                                  Single-File Links ({fileShareItems.length})
                                </div>
                                {fileShareItems.map((item) => (
                                  <div
                                    key={item.doc.id}
                                    className={`p-2.5 rounded-xl border space-y-1.5 ${
                                      item.isActive
                                        ? 'bg-emerald-50/75 dark:bg-emerald-950/25 border-emerald-200 dark:border-emerald-500/35'
                                        : 'bg-slate-50 dark:bg-[#171a24] border-slate-200 dark:border-white/[0.09]'
                                    }`}
                                  >
                                    <div className="flex items-center justify-between gap-2">
                                      <div className="flex items-center gap-1.5 min-w-0">
                                        <FileText className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400 shrink-0" />
                                        <span className="font-semibold text-[11px] text-slate-900 dark:text-white truncate">
                                          {item.doc.title || 'Untitled Jotting'}
                                        </span>
                                      </div>
                                      <span
                                        className={`text-[9.5px] font-mono px-1.5 py-0.5 rounded border shrink-0 ${
                                          item.isActive
                                            ? 'bg-emerald-100 dark:bg-emerald-500/20 text-emerald-800 dark:text-emerald-200 border-emerald-300 dark:border-emerald-500/35'
                                            : 'bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-200 border-amber-300 dark:border-amber-500/35'
                                        }`}
                                      >
                                        {getRemainingShareTimeLabel(item.expiresAt)}
                                      </span>
                                    </div>
                                    <div className="text-[10px] font-mono text-slate-600 dark:text-slate-300 truncate bg-white/80 dark:bg-[#080a10] border border-slate-200/80 dark:border-white/[0.08] rounded px-2 py-1">
                                      {item.url}
                                    </div>
                                    <div className="flex items-center justify-between gap-1.5">
                                      <div className="flex items-center gap-1">
                                        <button
                                          type="button"
                                          onClick={() => handleCopyShareUrl(`all-file-${item.doc.id}`, item.url)}
                                          className="px-2 py-1 rounded-md bg-white dark:bg-[#222636] hover:bg-slate-100 dark:hover:bg-[#2c3145] border border-slate-200 dark:border-white/[0.12] text-slate-800 dark:text-slate-100 text-[10px] font-medium cursor-pointer flex items-center gap-1 transition-colors"
                                        >
                                          {copiedLinkKey === `all-file-${item.doc.id}` ? (
                                            <Check className="w-2.5 h-2.5 text-emerald-500 dark:text-emerald-400" />
                                          ) : (
                                            <Copy className="w-2.5 h-2.5" />
                                          )}
                                          <span>{copiedLinkKey === `all-file-${item.doc.id}` ? 'Copied' : 'Copy'}</span>
                                        </button>
                                        <button
                                          type="button"
                                          disabled={shareState.busy}
                                          onClick={() => handlePublishWithScope('file', item.doc.id)}
                                          className="px-2 py-1 rounded-md bg-sky-600 hover:bg-sky-500 text-white text-[10px] font-medium cursor-pointer flex items-center gap-1 transition-colors"
                                        >
                                          <RefreshCw className="w-2.5 h-2.5" />
                                          <span>Renew 7d</span>
                                        </button>
                                      </div>
                                      <div className="flex items-center gap-1">
                                        {item.isActive && onUnpublishShareLink && (
                                          <button
                                            type="button"
                                            onClick={() => onUnpublishShareLink('file', item.doc.id)}
                                            className="px-2 py-1 rounded-md bg-white dark:bg-[#10121b] hover:bg-rose-50 dark:hover:bg-rose-950/60 border border-slate-200 dark:border-white/[0.12] hover:border-rose-300 dark:hover:border-rose-500/40 text-slate-700 dark:text-slate-200 hover:text-rose-700 dark:hover:text-rose-200 text-[10px] cursor-pointer transition-colors"
                                          >
                                            Unshare
                                          </button>
                                        )}
                                        {item.isActive && (
                                          <a
                                            href={item.url}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="px-2 py-1 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white text-[10px] font-semibold flex items-center gap-1 transition-colors"
                                          >
                                            <span>Open</span>
                                            <ExternalLink className="w-2.5 h-2.5" />
                                          </a>
                                        )}
                                      </div>
                                    </div>
                                  </div>
                                ))}
                              </div>
                            )}
                          </>
                        )}
                      </div>
                    )}
                  </div>
                  )}
                </AnchoredPortal>
              </div>
            );
          })()}

          {/* Live Collaborator Presence Pills */}
          {activeCollaborators.length > 0 && (
            <div
              className="hidden md:flex items-center -space-x-1 h-[24px] px-1.5 py-0 rounded-lg bg-white dark:bg-[#14151c] border border-emerald-400/50 dark:border-emerald-500/30 shrink-0"
              title={activeCollaborators
                .map((c) => `${c.name}${c.activeDocId === activeTabDocId ? ' (viewing this note)' : ''}`)
                .join(', ')}
            >
              {activeCollaborators.slice(0, 4).map((peer) => {
                const initials = (peer.name || peer.email || 'U').slice(0, 2).toUpperCase();
                const onSameDoc = peer.activeDocId === activeTabDocId;
                return (
                  <span
                    key={peer.clientId}
                    className={`w-4 h-4 rounded-full flex items-center justify-center text-[8px] font-bold text-white border ${
                      onSameDoc ? 'border-emerald-400 ring-1 ring-emerald-400/50' : 'border-white dark:border-neutral-900'
                    }`}
                    style={{ backgroundColor: peer.color || '#6366f1' }}
                  >
                    {initials}
                  </span>
                );
              })}
              {activeCollaborators.length > 4 && (
                <span className="w-4 h-4 rounded-full flex items-center justify-center text-[8px] font-bold bg-slate-200 dark:bg-neutral-800 text-slate-800 dark:text-neutral-200 border border-white dark:border-neutral-900">
                  +{activeCollaborators.length - 4}
                </span>
              )}
            </div>
          )}

          {/* Divider between document controls and compact utility cluster (Admin/CMS live cleanly in Profile Menu) */}
          <div className="h-3.5 w-px bg-slate-200 dark:bg-white/[0.08] mx-0.5 hidden md:block" />

          {/* Dual Local + Paid Supabase Cloud Sync Breakdown Pill (hidden on <sm) */}
          {(onOpenSyncBreakdownModal || onOpenLocalVaultModal) && (() => {
            const localLabel =
              localFolderName ||
              (localVaultBinding?.mode !== 'cloud-supabase' ? localVaultBinding?.targetLabel : null) ||
              'Browser Vault';
            const phase = localVaultActivity?.phase || 'idle';
            const cleanedLocalError =
              localVaultError && /Browser folder API unavailable|showDirectoryPicker|cross origin sub frames/i.test(localVaultError)
                ? null
                : localVaultError;
            const hasLocalError = Boolean(cleanedLocalError) || phase === 'error';
            const hasCloudError = isProCloudMode && syncStatus === 'error';
            const isCloudOffline = isProCloudMode && (syncStatus === 'offline' || phase === 'offline-queued');
            const anyError = hasLocalError || hasCloudError;

            const localShortStatus = localFolderNeedsReconnect
              ? 'Reconnect'
              : hasLocalError
              ? 'Issue'
              : phase === 'hydrating'
              ? 'Reading...'
              : phase === 'syncing'
              ? 'Writing...'
              : phase === 'watching'
              ? 'Watching'
              : phase === 'synced'
              ? 'Synced'
              : phase === 'browser-autosave'
              ? 'Saved'
              : 'Saved';

            const cloudShortStatus = !isProCloudMode
              ? 'Paid Only'
              : syncStatus === 'saving' || phase === 'cloud-syncing'
              ? 'Syncing...'
              : isCloudOffline
              ? 'Offline'
              : hasCloudError
              ? 'Issue'
              : 'Synced';

            const isBusyPhase =
              phase === 'hydrating' || phase === 'syncing' || phase === 'cloud-syncing' || syncStatus === 'saving';
            const localIssueReason =
              localVaultError ||
              (phase === 'error' ? localVaultActivity?.detail : null) ||
              null;
            const cloudIssueReason = hasCloudError
              ? syncErrorDetail || 'Could not reach Supabase Cloud DB (click to inspect & retry)'
              : null;
            const activityLine =
              localVaultActivity?.detail ||
              localVaultBinding?.lastActivity ||
              'Ready';
            const modeDesc =
              localVaultBinding?.mode === 'electron-folder'
                ? 'Desktop Folder'
                : localVaultBinding?.mode === 'fsa-folder'
                ? 'Local Disk Folder'
                : localVaultBinding?.mode === 'imported-folder'
                ? 'Imported Folder (Browser Vault)'
                : 'Browser Local Vault';
            const fmtShortTs = (iso?: string | null) => {
              if (!iso) return 'Never';
              const d = new Date(iso);
              return Number.isNaN(d.getTime())
                ? 'Never'
                : d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
            };

            const tooltipLines = [
              `Local Storage: ${localLabel} (${modeDesc}) — ${localShortStatus}`,
              localIssueReason ? `Local Issue: ${localIssueReason}` : null,
              localVaultBinding?.directoryPath ? `Path: ${localVaultBinding.directoryPath}` : null,
              `Supabase Cloud (Paid): ${cloudShortStatus}`,
              cloudIssueReason ? `Cloud Issue: ${cloudIssueReason}` : null,
              `Activity: ${activityLine}`,
              `Local synced: ${fmtShortTs(localVaultLastSyncedAt)} · Cloud synced: ${fmtShortTs(lastCloudSyncedAt)}`,
              anyError ? 'Click to view full issue details & fix' : 'Click for full Sync Breakdown',
            ].filter(Boolean);

            return (
              <button
                type="button"
                onClick={() => {
                  setIsNotificationsOpen(false);
                  setIsProfileMenuOpen(false);
                  if (onOpenSyncBreakdownModal) {
                    onOpenSyncBreakdownModal();
                  } else {
                    onOpenLocalVaultModal?.();
                  }
                }}
                className={`hidden sm:inline-flex items-center gap-1.5 h-[24px] px-2 py-0 rounded-lg border text-[10.5px] leading-none font-medium transition-all active:scale-95 whitespace-nowrap shrink-0 cursor-pointer ${
                  anyError
                    ? 'bg-rose-50 dark:bg-rose-500/15 hover:bg-rose-100 dark:hover:bg-rose-500/25 border-rose-300 dark:border-rose-400/35 text-rose-800 dark:text-rose-200'
                    : localFolderNeedsReconnect || isCloudOffline
                    ? 'bg-amber-50 dark:bg-amber-500/15 hover:bg-amber-100 dark:hover:bg-amber-500/25 border-amber-300 dark:border-amber-400/35 text-amber-800 dark:text-amber-200'
                    : 'bg-white dark:bg-[#0d0e13] hover:bg-slate-100 dark:hover:bg-white/[0.06] border-slate-200 dark:border-white/[0.09] text-slate-800 dark:text-neutral-200 hover:text-slate-950 dark:hover:text-white'
                }`}
                title={tooltipLines.join('\n')}
              >
                {/* Local Storage Segment */}
                <span className="inline-flex items-center gap-1">
                  {isBusyPhase ? (
                    <RefreshCw className="w-3.5 h-3.5 shrink-0 text-sky-500 dark:text-sky-400 animate-spin" />
                  ) : (
                    <HardDrive
                      className={`w-3.5 h-3.5 shrink-0 ${
                        hasLocalError
                          ? 'text-rose-600 dark:text-rose-300'
                          : localFolderNeedsReconnect
                          ? 'text-amber-600 dark:text-amber-300'
                          : 'text-emerald-600 dark:text-emerald-400'
                      }`}
                    />
                  )}
                  <span className="max-w-[88px] truncate font-semibold">{localLabel}</span>
                  <span
                    className={`text-[9.5px] font-mono ${
                      hasLocalError
                        ? 'text-rose-700 dark:text-rose-300 font-semibold'
                        : localFolderNeedsReconnect
                        ? 'text-amber-700 dark:text-amber-300'
                        : 'text-emerald-700 dark:text-emerald-300'
                    }`}
                  >
                    {localShortStatus}
                  </span>
                </span>

                <span aria-hidden="true" className="h-3 w-px bg-slate-200 dark:bg-white/10" />

                {/* Paid Supabase Cloud Segment */}
                <span className="inline-flex items-center gap-1">
                  <Database
                    className={`w-3 h-3 shrink-0 ${
                      !isProCloudMode
                        ? 'text-slate-400 dark:text-neutral-500'
                        : isCloudOffline
                        ? 'text-amber-600 dark:text-amber-300'
                        : hasCloudError
                        ? 'text-rose-600 dark:text-rose-300'
                        : 'text-sky-600 dark:text-sky-400'
                    }`}
                  />
                  <span className="hidden lg:inline text-[9.5px] text-slate-600 dark:text-neutral-300">
                    Cloud
                  </span>
                  <span
                    className={`text-[9.5px] font-mono ${
                      !isProCloudMode
                        ? 'text-slate-500 dark:text-neutral-400'
                        : isCloudOffline
                        ? 'text-amber-700 dark:text-amber-300'
                        : hasCloudError
                        ? 'text-rose-700 dark:text-rose-300 font-semibold'
                        : 'text-sky-700 dark:text-sky-300'
                    }`}
                  >
                    {cloudShortStatus}
                  </span>
                </span>
              </button>
            );
          })()}

          {/* Realtime Local Voice Capture Toggle (Alt+V) */}
          {onToggleQuickVoice && (
            <button
              type="button"
              onClick={onToggleQuickVoice}
              className={`hidden md:flex items-center justify-center h-[24px] w-[24px] p-0 rounded-lg border transition-all active:scale-90 cursor-pointer shrink-0 ${
                isQuickVoiceOpen
                  ? 'border-indigo-400 dark:border-indigo-500/60 bg-indigo-50 dark:bg-indigo-500/20 text-indigo-700 dark:text-indigo-200'
                  : 'border-slate-200 dark:border-neutral-800/90 bg-white dark:bg-[#14151c] hover:bg-slate-100 dark:hover:bg-neutral-800 text-slate-700 dark:text-neutral-300 hover:text-slate-950 dark:hover:text-white'
              }`}
              title="Local Voice Capture (Alt+V)"
              aria-label={isQuickVoiceOpen ? 'Close Voice Capture' : 'Open Local Voice Capture'}
            >
              <Mic className="w-3.5 h-3.5" />
            </button>
          )}

          {/* JottingLabs Standalone Infinite Canvas & Tool Creator */}
          {onOpenJottingLabs && (
            <button
              type="button"
              onClick={onOpenJottingLabs}
              className="hidden md:flex items-center gap-1 h-[24px] px-2 rounded-lg border border-emerald-500/35 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 text-[11px] font-semibold transition-all active:scale-95 cursor-pointer shrink-0"
              title="Open JottingLabs — Infinite Canvas & Universal Tool Creator (/jottinglabs)"
              aria-label="Open JottingLabs Studio"
            >
              <Boxes className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden lg:inline">JottingLabs</span>
            </button>
          )}

          {/* Workspace Themes & Generator Quick Button */}
          {onOpenThemeStudio && (
            <button
              type="button"
              onClick={onOpenThemeStudio}
              className="hidden md:flex items-center justify-center h-[24px] w-[24px] p-0 rounded-lg border border-slate-200 dark:border-neutral-800/90 bg-white dark:bg-[#14151c] hover:bg-slate-100 dark:hover:bg-neutral-800 text-slate-700 dark:text-neutral-300 hover:text-slate-950 dark:hover:text-white transition-all active:scale-90 cursor-pointer shrink-0"
              title="Workspace Themes & Generator"
              aria-label="Open Workspace Themes and Generator"
            >
              <Palette className="w-3.5 h-3.5 text-indigo-500 dark:text-indigo-400" />
            </button>
          )}

          {/* Light / Dark Mode Quick Toggle (desktop; mobile has it in Bottom Bar -> More) */}
          <button
            type="button"
            onClick={(e) => handleToggleThemeClick(e)}
            className="hidden md:flex items-center justify-center h-[24px] w-[24px] p-0 rounded-lg border border-slate-200 dark:border-neutral-800/90 bg-white dark:bg-[#14151c] hover:bg-slate-100 dark:hover:bg-neutral-800 text-slate-700 dark:text-neutral-300 hover:text-slate-950 dark:hover:text-white transition-all active:scale-90 cursor-pointer shrink-0"
            title={isLightMode ? 'Switch to Dark Mode' : 'Switch to Light Mode'}
            aria-label={isLightMode ? 'Switch to Dark Mode' : 'Switch to Light Mode'}
          >
            {isLightMode ? (
              <Moon key="moon" className="w-3.5 h-3.5 text-indigo-600 theme-icon-pop" />
            ) : (
              <Sun key="sun" className="w-3.5 h-3.5 text-amber-400 theme-icon-pop" />
            )}
          </button>

          {/* Profile Pic Logo with Circular Supabase Space Limit Ring + Expanded Dropdown */}
          <div ref={profileMenuRef} className="relative">
            <button
              ref={profileBtnRef}
              type="button"
              data-tour-target="profile-help"
              onClick={() => {
                setIsProfileMenuOpen((prev) => !prev);
                setIsNotificationsOpen(false);
              }}
              className="relative flex items-center gap-1.5 h-11 md:h-[25px] pl-0.5 pr-1.5 py-0 rounded-full bg-white dark:bg-[#14151c] hover:bg-slate-100 dark:hover:bg-neutral-800/80 border border-slate-200 dark:border-neutral-800/90 transition-colors cursor-pointer group"
              title={`Supabase Space: ${formatBytesCompact(effectiveUsedBytes)} / ${formatBytesCompact(effectiveLimitBytes)} (${usedPercent}% used)`}
              aria-label={`Account menu (${usedPercent}% Supabase space used)`}
            >
              <div className="relative w-[20px] h-[20px] flex items-center justify-center shrink-0">
                <svg className="w-[20px] h-[20px] -rotate-90" viewBox="0 0 34 34">
                  <circle
                    cx="17"
                    cy="17"
                    r={ringRadius}
                    fill="none"
                    stroke={isLightMode ? '#cbd5e1' : '#262936'}
                    strokeWidth="3"
                  />
                  <circle
                    cx="17"
                    cy="17"
                    r={ringRadius}
                    fill="none"
                    stroke={ringColor}
                    strokeWidth="3"
                    strokeLinecap="round"
                    strokeDasharray={ringCircumference}
                    strokeDashoffset={ringOffset}
                  />
                </svg>
                <div className="absolute inset-[3px] rounded-full bg-white dark:bg-[#090b10] overflow-hidden flex items-center justify-center border border-slate-200 dark:border-neutral-800">
                  {user?.avatarUrl ? (
                    <img
                      src={user.avatarUrl}
                      alt={user.name || 'Profile'}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <img
                      src="/assets/aistudio/jottinglabs-monogram-white.png"
                      alt="JottingLabs Monogram"
                      className={`w-3 h-3 object-contain ${isLightMode ? 'brightness-0' : ''}`}
                    />
                  )}
                </div>
              </div>
              <span className="text-[9.5px] leading-none font-mono font-semibold text-slate-700 dark:text-neutral-300 tabular-nums">
                {usedPercent}%
              </span>
            </button>

            <AnchoredPortal
              isOpen={isProfileMenuOpen}
              anchorRef={profileBtnRef}
              portalRef={profilePortalRef}
              align="right"
              offsetY={6}
            >
              <div className="w-76 max-w-[calc(100vw-1rem)] max-h-[min(560px,calc(100dvh-76px-env(safe-area-inset-top)))] bg-white dark:bg-[#0b0d13] border border-slate-200/90 dark:border-white/[0.1] rounded-2xl shadow-2xl dark:shadow-[0_24px_64px_rgba(0,0,0,0.85)] flex flex-col overflow-hidden text-xs text-slate-700 dark:text-neutral-200">
                {/* Pinned Header: Modern Author Identity + Workspace + Storage Strip */}
                <div className="p-2.5 pb-2 space-y-2 shrink-0 border-b border-slate-200/80 dark:border-white/[0.08] bg-slate-50/70 dark:bg-white/[0.02]">
                  {/* Identity Row */}
                  <button
                    type="button"
                    onClick={() => {
                      setIsProfileMenuOpen(false);
                      if (onOpenProfileModal) {
                        onOpenProfileModal('profile');
                      } else {
                        onOpenUserSettings?.('profile');
                      }
                    }}
                    className="w-full flex items-center gap-2.5 p-2 rounded-xl bg-white dark:bg-[#0f121b] hover:bg-slate-100/80 dark:hover:bg-white/[0.05] border border-slate-200/80 dark:border-white/[0.08] transition-colors text-left cursor-pointer group"
                  >
                    <div className="relative w-9 h-9 rounded-xl bg-indigo-600 text-white font-semibold text-xs flex items-center justify-center overflow-hidden shrink-0 shadow-xs">
                      {user?.avatarUrl ? (
                        <img
                          src={user.avatarUrl}
                          alt={user.name || 'Profile'}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <span>
                          {(user?.name || user?.email || 'JL').slice(0, 2).toUpperCase()}
                        </span>
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="font-semibold text-slate-900 dark:text-white truncate leading-tight">
                        {user?.name || (isLocalGuestMode ? 'Local Author' : 'JottingLabs User')}
                      </div>
                      <div className="text-[11px] font-mono text-slate-500 dark:text-neutral-400 truncate mt-0.5">
                        {userProfileHandle
                          ? `@${userProfileHandle}`
                          : user?.email || 'Local Device Vault'}
                      </div>
                    </div>
                    <ChevronRightIcon className="w-3.5 h-3.5 text-slate-400 dark:text-neutral-500 group-hover:text-slate-800 dark:group-hover:text-white transition-colors shrink-0" />
                  </button>

                  {/* Current Workspace */}
                  <div className="rounded-xl bg-white dark:bg-[#0f121b] border border-slate-200/80 dark:border-white/[0.07] px-2.5 py-2 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-900 dark:text-white truncate leading-tight">
                        {resolvedWorkspaceName}
                      </div>
                      <div className="text-[10px] text-slate-500 dark:text-neutral-400 mt-0.5">{planDisplayLabel}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        if (workspaces.length > 1 && onSelectWorkspace) {
                          const idx = workspaces.findIndex((w) => w.id === activeWsObj?.id);
                          const next = workspaces[(idx + 1) % workspaces.length];
                          if (next) onSelectWorkspace(next.id);
                        } else {
                          setIsProfileMenuOpen(false);
                          onOpenUserSettings?.('workspaces');
                        }
                      }}
                      className="p-1.5 rounded-lg bg-slate-50 dark:bg-[#0a0c12] hover:bg-slate-100 dark:hover:bg-neutral-800 border border-slate-200 dark:border-neutral-700/80 text-slate-600 dark:text-neutral-300 hover:text-slate-950 dark:hover:text-white cursor-pointer shrink-0 transition-colors"
                      title={workspaces.length > 1 ? 'Switch workspace' : 'Manage Workspaces'}
                    >
                      <ArrowLeftRight className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {/* Compact Storage & Plan Strip */}
                  <div className="rounded-xl bg-white dark:bg-[#0f121b] border border-slate-200/80 dark:border-white/[0.07] px-2.5 py-2 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setIsProfileMenuOpen(false);
                          onOpenUserSettings?.('usage');
                        }}
                        className="flex items-center gap-1.5 text-left group cursor-pointer"
                        title="Inspect Usage & Storage Space"
                      >
                        <svg className="w-3.5 h-3.5 -rotate-90 shrink-0" viewBox="0 0 20 20">
                          <circle cx="10" cy="10" r="7" fill="none" stroke={isLightMode ? '#cbd5e1' : '#2a2f40'} strokeWidth="2.5" />
                          <circle
                            cx="10"
                            cy="10"
                            r="7"
                            fill="none"
                            stroke={ringColor}
                            strokeWidth="2.5"
                            strokeLinecap="round"
                            strokeDasharray={2 * Math.PI * 7}
                            strokeDashoffset={2 * Math.PI * 7 * (1 - Math.max(0.03, usedPercent / 100))}
                          />
                        </svg>
                        <span className="font-semibold text-slate-900 dark:text-white text-[11px] group-hover:text-indigo-600 dark:group-hover:text-indigo-300 transition-colors">
                          Vault Storage
                        </span>
                        <ChevronRightIcon className="w-3 h-3 text-slate-400 dark:text-neutral-500 group-hover:text-indigo-600 dark:group-hover:text-indigo-300 transition-colors" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setIsProfileMenuOpen(false);
                          onOpenPlanModal?.();
                        }}
                        data-keep-light-btn="true"
                        className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 text-white dark:bg-white dark:hover:bg-neutral-200 dark:text-neutral-950 text-[11px] font-bold cursor-pointer transition-colors"
                      >
                        {userPlan === 'free' ? 'Upgrade' : 'Plan'}
                      </button>
                    </div>

                    <div
                      onClick={() => {
                        setIsProfileMenuOpen(false);
                        onOpenUserSettings?.('usage');
                      }}
                      className="space-y-1 cursor-pointer group"
                      title="Open Usage & Storage breakdown"
                    >
                      <div className="w-full h-1.5 rounded-full bg-slate-200/80 dark:bg-white/[0.07] overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all duration-300"
                          style={{
                            width: `${Math.max(2, Math.min(100, usedPercent))}%`,
                            backgroundColor: ringColor,
                          }}
                        />
                      </div>
                      <div className="flex items-center justify-between text-[10px] font-mono tabular-nums text-slate-500 dark:text-neutral-400">
                        <span>
                          <span className="text-slate-800 dark:text-neutral-200 font-semibold">
                            {formatBytesCompact(effectiveUsedBytes)}
                          </span>{' '}
                          / {formatBytesCompact(effectiveLimitBytes)} ({usedPercent}%)
                        </span>
                        <span>
                          {effectiveDocCount} / {effectiveDocLimit === null ? '∞' : effectiveDocLimit} docs
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Scrollable Middle Actions */}
                <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar p-1.5 space-y-1.5">
                  {onOpenProfileModal && (
                    <div className="space-y-0.5">
                      <div className="px-2.5 pt-0.5 pb-0.5 text-[10px] font-medium uppercase tracking-wider text-slate-400 dark:text-neutral-500">
                        Author Profile
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setIsProfileMenuOpen(false);
                          onOpenProfileModal('profile');
                        }}
                        className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-white/[0.06] text-slate-700 dark:text-neutral-200 transition-colors cursor-pointer"
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <User className="w-3.5 h-3.5 text-indigo-500 dark:text-indigo-400 shrink-0" />
                          <span className="truncate font-medium">My Profile</span>
                        </span>
                        {userProfileHandle && (
                          <span className="text-[10px] font-mono text-indigo-600 dark:text-indigo-400 truncate max-w-[95px]">
                            @{userProfileHandle}
                          </span>
                        )}
                      </button>
                      {/* Live publishing actions: open for global release flag OR verified developer account */}
                      {(LIVE_PUBLISHING_ENABLED || isDevUser) && (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              setIsProfileMenuOpen(false);
                              onOpenProfileModal('publish-workspace');
                            }}
                            className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-white/[0.06] text-slate-700 dark:text-neutral-200 transition-colors cursor-pointer"
                          >
                            <span className="flex items-center gap-2">
                              <Radio className="w-3.5 h-3.5 text-emerald-500 dark:text-emerald-400" />
                              <span>Post Workspace Live</span>
                            </span>
                            <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-amber-600 dark:text-amber-300">
                              {isActiveWorkspaceLive ? (
                                <span className="text-emerald-600 dark:text-emerald-400">LIVE</span>
                              ) : isDevUser ? (
                                <span className="text-indigo-600 dark:text-indigo-300 font-mono">DEV</span>
                              ) : (
                                <>
                                  <Crown className="w-2.5 h-2.5" />
                                  PRO
                                </>
                              )}
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setIsProfileMenuOpen(false);
                              onOpenProfileModal('publish-jotting');
                            }}
                            className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-white/[0.06] text-slate-700 dark:text-neutral-200 transition-colors cursor-pointer"
                          >
                            <span className="flex items-center gap-2">
                              <FileText className="w-3.5 h-3.5 text-sky-500 dark:text-sky-400" />
                              <span>Post a Jotting Live</span>
                            </span>
                            {isActiveDocLive && (
                              <span className="text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">LIVE</span>
                            )}
                          </button>
                          {LIVE_PUBLISHING_ENABLED && (
                            <button
                              type="button"
                              onClick={() => {
                                setIsProfileMenuOpen(false);
                                onOpenProfileModal('explore');
                              }}
                              className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-white/[0.06] text-slate-700 dark:text-neutral-200 transition-colors cursor-pointer"
                            >
                              <span className="flex items-center gap-2">
                                <Compass className="w-3.5 h-3.5 text-slate-500 dark:text-neutral-400" />
                                <span>Explore Live Community</span>
                              </span>
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  )}

                  <div className="pt-1.5 border-t border-slate-200/80 dark:border-white/[0.07] space-y-0.5">
                    <div className="px-2.5 pt-0.5 pb-0.5 text-[10px] font-medium uppercase tracking-wider text-slate-400 dark:text-neutral-500">
                      Workspace &amp; Preferences
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setIsProfileMenuOpen(false);
                        onOpenUserSettings?.('workspaces');
                      }}
                      className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-white/[0.06] text-slate-700 dark:text-neutral-200 transition-colors cursor-pointer"
                    >
                      <span className="flex items-center gap-2">
                        <Folder className="w-3.5 h-3.5 text-slate-500 dark:text-neutral-400" />
                        <span>Workspaces</span>
                      </span>
                      <span className="text-[10px] font-mono tabular-nums text-slate-500 dark:text-neutral-500">
                        {workspaces.length}
                      </span>
                    </button>
                    {onOpenLocalVaultModal && (
                      <button
                        type="button"
                        onClick={() => {
                          setIsProfileMenuOpen(false);
                          onOpenLocalVaultModal();
                        }}
                        className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-white/[0.06] text-slate-700 dark:text-neutral-200 transition-colors cursor-pointer"
                      >
                        <span className="flex items-center gap-2">
                          <HardDrive className="w-3.5 h-3.5 text-emerald-500 dark:text-emerald-400" />
                          <span>Local Folder Sync</span>
                        </span>
                        <span className="text-[10px] text-slate-500 dark:text-neutral-400 truncate max-w-[110px]">
                          {localVaultBinding?.targetLabel || localFolderName || 'Browser Vault'}
                        </span>
                      </button>
                    )}
                    {onOpenMigrationModal && isProCloudMode && (
                      <button
                        type="button"
                        onClick={() => {
                          setIsProfileMenuOpen(false);
                          onOpenMigrationModal();
                        }}
                        className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg hover:bg-sky-50 dark:hover:bg-sky-500/10 text-sky-700 dark:text-sky-200 transition-colors cursor-pointer"
                      >
                        <span className="flex items-center gap-2">
                          <UploadCloud className="w-3.5 h-3.5 text-sky-500 dark:text-sky-400" />
                          <span>Migrate Local → Cloud</span>
                        </span>
                      </button>
                    )}
                    {isLocalGuestMode && onPromptSignInFromGuest && (
                      <button
                        type="button"
                        onClick={() => {
                          setIsProfileMenuOpen(false);
                          onPromptSignInFromGuest();
                        }}
                        className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-sky-50 hover:bg-sky-100 dark:bg-sky-500/15 dark:hover:bg-sky-500/25 text-sky-700 dark:text-sky-200 transition-colors cursor-pointer"
                      >
                        <span className="flex items-center gap-2">
                          <LogIn className="w-3.5 h-3.5 text-sky-600 dark:text-sky-300" />
                          <span>Sign In / Upgrade to Pro</span>
                        </span>
                      </button>
                    )}
                    {onOpenEditorSettings && (
                      <button
                        type="button"
                        onClick={() => {
                          setIsProfileMenuOpen(false);
                          onOpenEditorSettings();
                        }}
                        className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-white/[0.06] text-slate-700 dark:text-neutral-200 transition-colors cursor-pointer"
                      >
                        <span className="flex items-center gap-2">
                          <Edit3 className="w-3.5 h-3.5 text-slate-500 dark:text-neutral-400" />
                          <span>Editor Preferences</span>
                        </span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setIsProfileMenuOpen(false);
                        onOpenUserSettings?.('profile');
                      }}
                      className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-white/[0.06] text-slate-700 dark:text-neutral-200 transition-colors cursor-pointer"
                    >
                      <span className="flex items-center gap-2">
                        <SettingsIcon className="w-3.5 h-3.5 text-slate-500 dark:text-neutral-400" />
                        <span>Settings &amp; Usage</span>
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        handleToggleThemeClick(e);
                      }}
                      className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-white/[0.06] text-slate-700 dark:text-neutral-200 transition-colors cursor-pointer"
                    >
                      <span className="flex items-center gap-2">
                        {isLightMode ? (
                          <Moon key="menu-moon" className="w-3.5 h-3.5 text-indigo-500 theme-icon-pop" />
                        ) : (
                          <Sun key="menu-sun" className="w-3.5 h-3.5 text-amber-400 theme-icon-pop" />
                        )}
                        <span>{isLightMode ? 'Dark Mode' : 'Light Mode'}</span>
                      </span>
                      <span className="text-[10px] font-mono text-slate-400 dark:text-neutral-500">
                        {isLightMode ? 'Light' : 'Dark'}
                      </span>
                    </button>
                  </div>

                  {isDevUser && (onOpenAdminConsole || onOpenCmsConsole) && (
                    <div className="pt-1.5 border-t border-slate-200/80 dark:border-white/[0.07] space-y-0.5">
                      <div className="px-2.5 pt-0.5 pb-0.5 text-[10px] font-medium uppercase tracking-wider text-slate-400 dark:text-neutral-500">
                        Developer Consoles
                      </div>
                      {onOpenAdminConsole && (
                        <button
                          type="button"
                          onClick={() => {
                            setIsProfileMenuOpen(false);
                            onOpenAdminConsole();
                          }}
                          className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg hover:bg-indigo-50 dark:hover:bg-indigo-500/10 text-indigo-700 dark:text-indigo-200 transition-colors cursor-pointer"
                        >
                          <span className="flex items-center gap-2">
                            <ShieldCheck className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                            <span>Admin Ops Console</span>
                          </span>
                          <span className="text-[10px] font-mono text-indigo-600/80 dark:text-indigo-400/80">Ops</span>
                        </button>
                      )}
                      {onOpenCmsConsole && (
                        <button
                          type="button"
                          onClick={() => {
                            setIsProfileMenuOpen(false);
                            onOpenCmsConsole();
                          }}
                          className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg hover:bg-sky-50 dark:hover:bg-sky-500/10 text-sky-700 dark:text-sky-200 transition-colors cursor-pointer"
                        >
                          <span className="flex items-center gap-2">
                            <Database className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                            <span>CMS &amp; API Console</span>
                          </span>
                          <span className="text-[10px] font-mono text-sky-600/80 dark:text-sky-400/80">Dev</span>
                        </button>
                      )}
                    </div>
                  )}

                  <div className="pt-1.5 border-t border-slate-200/80 dark:border-white/[0.07] space-y-0.5">
                    {onStartOnboardingTour && (
                      <button
                        type="button"
                        onClick={() => {
                          setIsProfileMenuOpen(false);
                          onStartOnboardingTour();
                        }}
                        className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg hover:bg-indigo-50 dark:hover:bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 transition-colors cursor-pointer"
                      >
                        <span className="flex items-center gap-2">
                          <Compass className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                          <span className="font-medium">Interactive Feature Tour</span>
                        </span>
                        <span className="text-[10px] font-mono text-indigo-500">Guide</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setIsProfileMenuOpen(false);
                        onOpenHotkeys?.();
                      }}
                      className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-white/[0.06] text-slate-700 dark:text-neutral-200 transition-colors cursor-pointer"
                    >
                      <span className="flex items-center gap-2">
                        <BookOpen className="w-3.5 h-3.5 text-slate-500 dark:text-neutral-400" />
                        <span>Help, Markdown &amp; Shortcuts</span>
                      </span>
                      <ChevronRightIcon className="w-3.5 h-3.5 text-slate-400 dark:text-neutral-500" />
                    </button>
                    {onOpenFeedback && (
                      <button
                        type="button"
                        onClick={() => {
                          setIsProfileMenuOpen(false);
                          onOpenFeedback();
                        }}
                        className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-500/10 text-slate-700 dark:text-neutral-200 hover:text-rose-700 dark:hover:text-rose-300 transition-colors cursor-pointer"
                      >
                        <span className="flex items-center gap-2">
                          <Sparkles className="w-3.5 h-3.5 text-rose-500 dark:text-rose-400" />
                          <span>Report Bug / Send Feedback</span>
                        </span>
                        <span className="text-[9.5px] font-mono text-slate-400">⌘⇧⌥R</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setIsProfileMenuOpen(false);
                        onOpenLegalPortal?.('privacy-policy');
                      }}
                      className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-white/[0.06] text-slate-700 dark:text-neutral-200 transition-colors cursor-pointer"
                    >
                      <span className="flex items-center gap-2">
                        <ShieldCheck className="w-3.5 h-3.5 text-slate-500 dark:text-neutral-400" />
                        <span>Terms and privacy</span>
                      </span>
                      <ChevronRightIcon className="w-3.5 h-3.5 text-slate-400 dark:text-neutral-500" />
                    </button>
                  </div>
                </div>

                {/* Pinned Footer: Sign Out */}
                {onSignOut && (
                  <div className="p-1.5 pt-1 shrink-0 border-t border-slate-200/80 dark:border-white/[0.08]">
                    <button
                      type="button"
                      onClick={() => {
                        setIsProfileMenuOpen(false);
                        onSignOut();
                      }}
                      className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/50 text-slate-700 dark:text-neutral-200 hover:text-rose-700 dark:hover:text-rose-300 transition-colors cursor-pointer"
                    >
                      <LogOut className="w-3.5 h-3.5 text-slate-400 dark:text-neutral-400" />
                      <span>Sign out</span>
                    </button>
                  </div>
                )}
              </div>
            </AnchoredPortal>
          </div>
        </div>
      </div>
    </div>
  );
});

DocumentTabBar.displayName = 'DocumentTabBar';

