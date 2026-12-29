import { SyncConflict } from './components/SyncConflict';
import { CLOUD_DOCUMENT_REVISION_EVENT } from './lib/supabase';
import { waitForLocalVaultCommit, LOCAL_VAULT_SAVE_EVENT } from './utils/offlineStorage';
import React, { useState, useEffect, useRef, useCallback, Suspense } from 'react';
import * as Y from 'yjs';
import { AnimatePresence, motion } from 'motion/react';
import { 
  JotDocument, 
  ContentBlock, 
  Attachment, 
  QuickLink, 
  Flashcard, 
  NoteComment,
  BlockType,
  DocumentVersionSnapshot,
  PlanTier,
  Workspace,
  WorkspaceCourse,
  WorkspaceNotepad,
  UnisonUser,
  ChatMessage,
  AssistantActionLog,
  DocumentProperty,
  DocumentPageLayout,
  CollaboratorPresence
} from './types';
import type { DocumentTemplate } from './components/TemplateGalleryModal';
import { JottingSettingsModal, DEFAULT_SETTINGS, JottingSettingsState } from './components/JottingSettingsModal';
import { INITIAL_QUICK_LINKS } from './utils/sampleData';
import { DocumentTabBar } from './components/DocumentTabBar';
import { LeftPanel } from './components/LeftPanel';
import type { LeftSidebarTab } from './components/JottingRightSidebar';
import { CenterPanel } from './components/CenterPanel';
import { RightPanel } from './components/RightPanel';
import type { WorkspaceMutationRequest, WorkspaceMutationResult } from './components/AiChatbot';
import { resolveWorkspaceDoc } from './utils/aiWorkspaceAgent';
import { SyncBreakdownModal } from './components/SyncBreakdownModal';
import { LoginPage } from './components/LoginPage';
import type { UserSettingsTab } from './components/UserSettingsModal';
import type { LegalDocumentId } from './data/unisonLegalDocs';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Trash2, X, Check, ShieldCheck, Lock, BookOpen, LogIn, UserPlus, ArrowLeft, Plus, FolderOpen, RefreshCw, Folder, HardDrive, PanelRight } from 'lucide-react';
import { AppLogo } from './components/AppLogo';
import { JottingLogoLoader } from './components/JottingLogoLoader';
import { WorkspaceEmptyCanvas } from './components/WorkspaceEmptyCanvas';
import { useAppTheme } from './context/ThemeContext';
import { generateRandomGrainyBanner } from './utils/grainyBannerGenerator';
import { WorkspaceThemeStudioModal } from './components/WorkspaceThemeStudioModal';

const VersionHistoryModal = React.lazy(() =>
  import('./components/VersionHistoryModal').then((m) => ({ default: m.VersionHistoryModal }))
);
const TemplateGalleryModal = React.lazy(() =>
  import('./components/TemplateGalleryModal').then((m) => ({ default: m.TemplateGalleryModal }))
);
const ImageSettingsPanel = React.lazy(() =>
  import('./components/ImageSettingsPanel').then((m) => ({ default: m.ImageSettingsPanel }))
);
const FullPageGraphView = React.lazy(() =>
  import('./components/FullPageGraphView').then((m) => ({ default: m.FullPageGraphView }))
);
const PublicLandingPage = React.lazy(() =>
  import('./components/PublicLandingPage').then((m) => ({ default: m.PublicLandingPage }))
);
const PublicLegalPage = React.lazy(() =>
  import('./components/PublicLegalPage').then((m) => ({ default: m.PublicLegalPage }))
);
const PublicContactPage = React.lazy(() =>
  import('./components/PublicContactPage').then((m) => ({ default: m.PublicContactPage }))
);
const ThankYouPage = React.lazy(() =>
  import('./components/ThankYouPage').then((m) => ({ default: m.ThankYouPage }))
);
const NotFoundPage = React.lazy(() =>
  import('./components/NotFoundPage').then((m) => ({ default: m.NotFoundPage }))
);
const UserSettingsModal = React.lazy(() =>
  import('./components/UserSettingsModal').then((m) => ({ default: m.UserSettingsModal }))
);
const LegalDocumentationPortal = React.lazy(() =>
  import('./components/LegalDocumentationPortal').then((m) => ({ default: m.LegalDocumentationPortal }))
);
const TrashBinModal = React.lazy(() =>
  import('./components/TrashBinModal').then((m) => ({ default: m.TrashBinModal }))
);
const CmsConsoleModal = React.lazy(() =>
  import('./components/CmsConsoleModal').then((m) => ({ default: m.CmsConsoleModal }))
);
const UserProfileModal = React.lazy(() =>
  import('./components/UserProfileModal').then((m) => ({ default: m.UserProfileModal }))
);
const LivePublicViewer = React.lazy(() =>
  import('./components/LivePublicViewer').then((m) => ({ default: m.LivePublicViewer }))
);
import { COMPANY_DETAILS } from './lib/companyInfo';
import { applyPageMeta, ROUTE_META_MAP } from './utils/seoManager';
import { trackAnalyticsEvent, trackAnalyticsPageView } from './lib/analytics';
import type { ProfileModalTab } from './components/UserProfileModal';
import type { PublicViewerRoute } from './components/LivePublicViewer';
import {
  consumePendingProfileSetup,
  fetchMyProfileBundle,
  LiveJottingSummary,
  LiveWorkspaceSummary,
  publishJottingLiveApi,
  publishWorkspaceLiveApi,
  resolveLiveWorkspaceDocuments,
  updateMyProfile,
  UserProfileRecord,
} from './lib/profileLiveApi';
import { LIVE_PUBLISHING_ENABLED } from './utils/featureFlags';
const DeleteWorkspaceModal = React.lazy(() =>
  import('./components/DeleteWorkspaceModal').then((m) => ({ default: m.DeleteWorkspaceModal }))
);
const ApiDocumentationModal = React.lazy(() =>
  import('./components/ApiDocumentationModal').then((m) => ({ default: m.ApiDocumentationModal }))
);
import type { ApiDocsSectionId } from './components/ApiDocumentationModal';
const EmbedCanvasHost = React.lazy(() =>
  import('./components/EmbedCanvasHost').then((m) => ({ default: m.EmbedCanvasHost }))
);
const AdminOperationsConsole = React.lazy(() =>
  import('./components/admin/AdminOperationsConsole').then((m) => ({
    default: m.AdminOperationsConsole,
  }))
);
const JottingLabsStudio = React.lazy(() =>
  import('./components/JottingLabsStudio').then((m) => ({
    default: m.JottingLabsStudio,
  }))
);
import {
  ParticleWaveTransition,
  captureDomParticleField,
  type CapturedParticleField,
  type ParticleMorphDirection,
} from './components/ParticleWaveTransition';
import { PlatformRuntimeOverlay } from './components/admin/PlatformRuntimeOverlay';
import { BugFeedbackReporter, triggerBugFeedbackReporter } from './components/BugFeedbackModal';
import { GlobalCustomTooltip } from './components/GlobalCustomTooltip';
import { SlateCopyHoverEnhancer } from './components/SlateCopyHoverEnhancer';
import { OnboardingTourOverlay } from './components/OnboardingTourOverlay';
import { MobileBottomBar } from './components/MobileBottomBar';
import { QuickVoiceCaptureBar } from './components/QuickVoiceCaptureBar';
import type { FinalSpeechSegment } from './hooks/useRealtimeLocalVoice';
import type { WorkspaceVoiceCommand } from './lib/workspaceVoiceCommands';
import { buildAdminPortalUrl, detectAdminPortalContext } from './utils/adminRouting';
import type { WorkspaceDocumentDisposition } from './components/DeleteWorkspaceModal';
import { VALID_CANVAS_WIDGETS, type CanvasWidgetType } from './utils/canvasApiConfig';
import { 
  supabase,
  ensureSupabaseInitialized,
  getSupabaseAuthHeaders,
  CLIENT_INSTANCE_ID,
  isRecentLocalDocWrite,
  isAuthenticatedSyncUser,
  canUseCloudStorage,
  getServerAuthCapabilities,
  mapRowToJotDocument,
  mapRowToWorkspace,
  mapRowToNoteComment,
  mapRowToUserAppState,
  resolveSyncUserId,
  ensureDefaultSyncUserProfile,
  publishDocumentForViewer,
  unpublishDocumentShare,
  isTreeShareActive,
  getPermanentFileShareSlug,
  mergeWorkspaceContextStates,
  resolveStrictTreeShareCandidates,
  signOut, 
  fetchUserNotebooks, 
  reconcileNotebooksWithSupabase,
  saveUserNotebook, 
  saveUserNotebooksBatch,
  saveWorkspaceFile,
  deleteUserNotebook, 
  fetchUserWorkspaces,
  reconcileWorkspacesWithSupabase,
  saveUserWorkspace,
  saveUserWorkspacesBatch,
  deleteUserWorkspace,
  DocumentVersion,
  fetchDocumentVersions,
  saveDocumentVersion,
  deleteDocumentVersion,
  reconcileCommentsWithSupabase,
  saveUserComment,
  deleteUserComment,
  fetchUserAppState,
  saveUserAppState,
  flushOfflineSyncQueue,
  flushPendingLegalConsent,
  fetchLegalStatus,
  recordLegalConsent,
  getLocalCookieConsent,
  LEGAL_DOC_VERSION,
  getRememberedLoginProfile,
  saveRememberedLoginProfile,
  getUserLegalCache,
  saveUserLegalCache,
  UserAppStatePayload,
  UsageSummaryData,
  fetchUsageSummary,
  getPlanStorageLimitBytes,
  isDeveloperAccount,
  isProGrantedAccount,
  syncServerAuthCapabilities,
  clearServerAuthCapabilities,
  formatBytesCompact,
  cloneSharedDocumentToUserWorkspace,
  CLOUD_SYNC_ISSUE_EVENT,
  getLastCloudSyncIssue,
  getSupabaseConfigIssue,
  isCloudTableMissing,
  resetCloudSchemaCaches,
  isSupabaseConfigured,
  CloudSyncIssue
} from './lib/supabase';
const PublicDocumentViewer = React.lazy(() =>
  import('./components/PublicDocumentViewer').then((m) => ({ default: m.PublicDocumentViewer }))
);
import { parseMarkdownTextToBlocks } from './utils/clipboardParser';
import { 
  saveDocsToLocalStorage,
  getDocsFromLocalStorage,
  isOnline as checkIsOnline,
  registerServiceWorker,
  enqueueOfflineAction,
  getOfflineQueue,
  clearOfflineQueue,
  exportCompleteVaultBackup,
  importCompleteVaultBackup,
  getCommentsFromLocalStorage,
  saveCommentsToLocalStorage,
  getBookmarksFromLocalStorage,
  saveBookmarksToLocalStorage,
  getCustomTemplatesFromLocalStorage,
  saveCustomTemplatesToLocalStorage,
  getAttachmentsFromLocalStorage,
  saveAttachmentsToLocalStorage,
  getSelectedSourcesFromLocalStorage,
  saveSelectedSourcesToLocalStorage,
  getQuickLinksFromLocalStorage,
  saveQuickLinksToLocalStorage,
  getFlashcardsFromLocalStorage,
  saveFlashcardsToLocalStorage,
  getCustomPluginsFromLocalStorage,
  saveCustomPluginsToLocalStorage,
  getEnabledPluginsFromLocalStorage,
  saveEnabledPluginsToLocalStorage,
  clearUserVaultLocalStorage,
  setActiveVaultCacheOwner,
  getActiveVaultCacheOwner,
  getRealtimeTreeStorageKey,
  saveWorkspacesToLocalStorage,
  getWorkspacesFromLocalStorage,
  OFFLINE_QUEUE_CHANGED_EVENT,
  removeOfflineActionsByTargets,
} from './utils/offlineStorage';
import {
  bumpDocLocalRevision,
  flushTempDraftPersistenceNow,
  getDocLocalRevision,
  getDocSyncedRevision,
  getPendingDirtyDocIds,
  isValidPersistentDocId,
  loadTempMemoryRecoveryFromIndexedDB,
  markDocRevisionSyncedToCloud,
  mergeDocumentsBlockLevel,
  resolveSafeNonRegressiveDocumentMerge,
  saveTempDocDraft,
  validateAndSanitizeDocument,
} from './utils/dataIntegrity';
import {
  CLOUD_APP_STATE_DEBOUNCE_MS,
  CLOUD_DOC_AUTOSAVE_DEBOUNCE_MS,
  CLOUD_DOC_AUTOSAVE_MAX_WAIT_MS,
  RECONCILE_COOLDOWN_MS,
  shouldRunBackgroundReconcile,
  shouldSendSupabaseRealtimeBroadcast,
} from './utils/supabaseEgressGuard';
import { NotepadAnchorMeta } from './components/WorkspaceNotepadLayer';
import type { FileTreeNode } from './components/RealtimeFileExplorer';
const DocumentReferenceViewer = React.lazy(() =>
  import('./components/DocumentReferenceViewer').then((m) => ({ default: m.DocumentReferenceViewer }))
);
import { exportDocumentToMarkdown, importMarkdownToDocument } from './utils/markdownUtils';
import { useGlobalHotkeys } from './hooks/useGlobalHotkeys';
import { useDocumentHistory } from './hooks/useDocumentHistory';
import { OfflineBanner } from './components/OfflineBanner';
import { OfflineIndicator } from './components/OfflineIndicator';
const LocalVaultModal = React.lazy(() =>
  import('./components/LocalVaultModal').then((m) => ({ default: m.LocalVaultModal }))
);
const LocalToCloudMigrationModal = React.lazy(() =>
  import('./components/LocalToCloudMigrationModal').then((m) => ({ default: m.LocalToCloudMigrationModal }))
);
import {
  detectLocalVaultDriver,
  disconnectLocalVaultFolder,
  exportVaultAsMarkdownZip,
  getPersistedVaultBinding,
  getSavedLocalVaultHint,
  inspectExistingLocalVault,
  isLocalGuestModeEnabled,
  loadVaultFromLocalFolder,
  pickLocalVaultFolder,
  reconnectLocalVaultFolder,
  setLocalGuestModeEnabled,
  startWatchingActiveLocalVault,
  syncVaultToLocalFolder,
  updatePersistedVaultBinding,
  type LocalVaultActivityPhase,
  type LocalVaultBindingRecord,
  type LocalVaultDriverKind,
  type LocalVaultPermissionState,
} from './utils/localFolderVault';
import { userDrive } from './utils/userDriveWrapper';
import { createWorkspaceSyncSocket, type WorkspaceSyncSocketHandle } from './lib/workspaceSyncClient';
import { pushWorkspaceSyncToBridge } from './lib/localBridgeClient';
const HotkeysModal = React.lazy(() =>
  import('./components/HotkeysModal').then((m) => ({ default: m.HotkeysModal }))
);
import { cleanRawMarkup } from './components/FormattedContent';
import {
  syncLocalDocToYjs,
  applyRemoteYjsUpdate,
  undoLocalYjsEdit,
  redoLocalYjsEdit,
  encodeYjsUpdateBase64,
  decodeYjsUpdateBase64,
  loadYjsSnapshotFromIdb,
  clearUserYjsSnapshots,
  getOrCreateYjsSession,
  projectYDocToJotDocument,
} from './utils/yjsCollabEngine';

interface WorkspaceAppProps {
  onRequestJottingLabs?: () => void;
  onReady?: () => void;
  isMorphDissolving?: boolean;
  isMorphStaged?: boolean;
  morphRevealActive?: boolean;
}

function WorkspaceApp({
  onRequestJottingLabs,
  onReady,
  isMorphDissolving = false,
  isMorphStaged = false,
  morphRevealActive = false,
}: WorkspaceAppProps) {
  const cachedBootUser = React.useMemo<UnisonUser | null>(() => {
    try {
      if (typeof window === 'undefined' || !window.localStorage) return null;
      const params = new URLSearchParams(window.location.search);
      if (
        params.get('logout') === '1' ||
        Boolean(params.get('code')) ||
        window.location.hash.includes('access_token=')
      ) {
        return null;
      }
      const rawUser = window.localStorage.getItem('current_unison_user');
      const ownerUid = getActiveVaultCacheOwner();
      if (!rawUser || !ownerUid) return null;
      const parsed = JSON.parse(rawUser) as UnisonUser;
      if (parsed && parsed.id && parsed.id === ownerUid) {
        return parsed;
      }
      return null;
    } catch {
      return null;
    }
  }, []);

  const [user, setUser] = useState<UnisonUser | null>(cachedBootUser);
  // Enable guest rendering only after the device vault owner has been restored.
  const [isLocalGuestMode, setIsLocalGuestMode] = useState<boolean>(false);
  const isLocalGuestModeRef = useRef<boolean>(false);
  isLocalGuestModeRef.current = isLocalGuestMode;
  const userRef = useRef<UnisonUser | null>(user);
  userRef.current = user;
  useEffect(() => {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('jottinglabs:auth-changed'));
    }
  }, [user?.email]);
  const [isUnisonAccountOpen, setIsUnisonAccountOpen] = useState(false);
  const [isAuthLoading, setIsAuthLoading] = useState(() => !cachedBootUser);
  const [unauthScreen, setUnauthScreen] = useState<'landing' | 'login'>(() => {
    if (typeof window === 'undefined') return 'landing';
    const path = window.location.pathname.toLowerCase().replace(/\/+$/, '');
    const authParam = new URLSearchParams(window.location.search).get('auth');
    if (path === '/login' || path === '/signup') return 'login';
    return authParam === 'login' || authParam === 'signup' ? 'login' : 'landing';
  });
  const [authInitialMode, setAuthInitialMode] = useState<'login' | 'signup'>(() => {
    if (typeof window === 'undefined') return 'login';
    const path = window.location.pathname.toLowerCase().replace(/\/+$/, '');
    if (path === '/signup') return 'signup';
    return new URLSearchParams(window.location.search).get('auth') === 'signup' ? 'signup' : 'login';
  });
  const [authTierHint, setAuthTierHint] = useState<'free' | 'pro' | 'team' | undefined>(undefined);
  const [myProfile, setMyProfile] = useState<UserProfileRecord | null>(null);
  const [myLiveWorkspaces, setMyLiveWorkspaces] = useState<LiveWorkspaceSummary[]>([]);
  const [myLiveJottings, setMyLiveJottings] = useState<LiveJottingSummary[]>([]);
  const [profileModalTab, setProfileModalTab] = useState<ProfileModalTab | null>(null);
  const lastLiveSyncFingerprintsRef = useRef<Record<string, string>>({});

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const syncAuthFromUrl = () => {
      const path = window.location.pathname.toLowerCase().replace(/\/+$/, '') || '/';
      const authParam = new URLSearchParams(window.location.search).get('auth');
      if (path === '/signup' || authParam === 'signup') {
        setAuthInitialMode('signup');
        setUnauthScreen('login');
      } else if (path === '/login' || authParam === 'login') {
        setAuthInitialMode('login');
        setUnauthScreen('login');
      } else if (path === '/') {
        setUnauthScreen('landing');
      }
    };
    window.addEventListener('popstate', syncAuthFromUrl);
    window.addEventListener('jottinglabs:portal-nav', syncAuthFromUrl);
    return () => {
      window.removeEventListener('popstate', syncAuthFromUrl);
      window.removeEventListener('jottinglabs:portal-nav', syncAuthFromUrl);
    };
  }, []);

  useEffect(() => {
    if (isAuthLoading) return;
    if (user) {
      applyPageMeta(ROUTE_META_MAP['/workspace']);
      trackAnalyticsPageView('/workspace', ROUTE_META_MAP['/workspace'].title);
      return;
    }
    const routeKey =
      unauthScreen === 'login'
        ? authInitialMode === 'signup'
          ? '/signup'
          : '/login'
        : '/';
    const meta = ROUTE_META_MAP[routeKey] || ROUTE_META_MAP['/'];
    applyPageMeta(meta);
    trackAnalyticsPageView(routeKey, meta.title);
  }, [isAuthLoading, user, unauthScreen, authInitialMode]);

  const handleNavigatePublicRoute = React.useCallback((searchQuery: string) => {
    if (typeof window === 'undefined') return;
    const target = searchQuery.startsWith('?') ? `/${searchQuery}` : searchQuery;
    window.history.pushState({}, '', target);
    window.dispatchEvent(new Event('jottinglabs:portal-nav'));
  }, []);
  const [localVaultDriver, setLocalVaultDriver] = useState<LocalVaultDriverKind>(() =>
    detectLocalVaultDriver()
  );
  const [localVaultPermission, setLocalVaultPermission] =
    useState<LocalVaultPermissionState>('unconfigured');
  const [localVaultBinding, setLocalVaultBinding] = useState<LocalVaultBindingRecord>(() =>
    getPersistedVaultBinding()
  );
  const [localVaultDirName, setLocalVaultDirName] = useState<string | null>(
    () => getSavedLocalVaultHint().directoryName || getPersistedVaultBinding().directoryName
  );
  const [localVaultDirPath, setLocalVaultDirPath] = useState<string | null>(
    () => getSavedLocalVaultHint().directoryPath || getPersistedVaultBinding().directoryPath
  );
  const [localVaultLastSyncedAt, setLocalVaultLastSyncedAt] = useState<string | null>(
    () => getPersistedVaultBinding().lastSyncedAt
  );
  const LAST_CLOUD_SYNC_KEY = 'jottinglabs_last_cloud_sync_at_v1';
  const [lastCloudSyncedAt, setLastCloudSyncedAt] = useState<string | null>(() => {
    try {
      return typeof window !== 'undefined' ? window.localStorage.getItem(LAST_CLOUD_SYNC_KEY) : null;
    } catch {
      return null;
    }
  });
  const markCloudSyncedNow = React.useCallback(() => {
    const nowIso = new Date().toISOString();
    setLastCloudSyncedAt(nowIso);
    try {
      if (typeof window !== 'undefined') {
        window.localStorage.setItem(LAST_CLOUD_SYNC_KEY, nowIso);
      }
    } catch {}
  }, []);
  const [localVaultActivity, setLocalVaultActivity] = useState<{
    phase: LocalVaultActivityPhase;
    detail: string;
    updatedAt: string;
  }>(() => {
    const initialBinding = getPersistedVaultBinding();
    return {
      phase: initialBinding.mode === 'browser-vault' || initialBinding.mode === 'imported-folder' ? 'browser-autosave' : 'idle',
      detail: initialBinding.lastActivity,
      updatedAt: initialBinding.lastSyncedAt || new Date().toISOString(),
    };
  });
  const setStorageActivity = React.useCallback((phase: LocalVaultActivityPhase, detail: string) => {
    setLocalVaultActivity({ phase, detail, updatedAt: new Date().toISOString() });
  }, []);
  const [localVaultBusy, setLocalVaultBusy] = useState<boolean>(false);
  const [localVaultError, setLocalVaultError] = useState<string | null>(null);
  const [isLocalVaultModalOpen, setIsLocalVaultModalOpen] = useState<boolean>(false);
  const [isSyncBreakdownModalOpen, setIsSyncBreakdownModalOpen] = useState<boolean>(false);
  const [isMigrationModalOpen, setIsMigrationModalOpen] = useState<boolean>(false);
  const localFolderHydratedRef = useRef<boolean>(false);
  const localFolderSyncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const setActiveView = (_view?: string) => {};
  const [legalPortalDocId, setLegalPortalDocId] = useState<LegalDocumentId | null>(null);
  const [needsLegalVerification, setNeedsLegalVerification] = useState(false);
  const [legalModalAgreed, setLegalModalAgreed] = useState(false);
  const [legalModalMarketingOptIn, setLegalModalMarketingOptIn] = useState(false);
  const [verifyingLegalModal, setVerifyingLegalModal] = useState(false);
  const preservedLegalVerificationsRef = useRef<Record<string, any> | null>(null);
  const [isTrashBinOpen, setIsTrashBinOpen] = useState(false);
  const [isTrashBusy, setIsTrashBusy] = useState(false);
  const [userSettingsModalTab, setUserSettingsModalTab] = useState<UserSettingsTab | null>(null);
  const [pendingDeleteWorkspaceId, setPendingDeleteWorkspaceId] = useState<string | null>(null);
  const [isApiDocsModalOpen, setIsApiDocsModalOpen] = useState<boolean>(false);
  const [apiDocsInitialSection, setApiDocsInitialSection] = useState<ApiDocsSectionId>('canvas-gallery');
  const [usageSummary, setUsageSummary] = useState<UsageSummaryData | null>(null);
  const LAST_SESSION_STORAGE_KEY = 'jotting_last_session_v1';
  const WORKSPACE_TABS_STORAGE_KEY = 'jotting_workspace_tabs_v1';
  type WorkspaceTabSnapshot = { tabIds: string[]; activeDocId: string };
  const getDocOwnerWorkspaceId = (doc: JotDocument, allWorkspaces: Workspace[]): string => {
    if (doc.workspaceId && allWorkspaces.some((w) => w.id === doc.workspaceId)) {
      return doc.workspaceId;
    }
    const ownerWs = allWorkspaces.find((w) => w.documentIds?.includes(doc.id));
    if (ownerWs) return ownerWs.id;
    return allWorkspaces[0]?.id || 'ws-default-my-workspace';
  };
  const readWorkspaceTabsSnapshot = (expectedUserId?: string): Record<string, WorkspaceTabSnapshot> => {
    try {
      const raw = localStorage.getItem(WORKSPACE_TABS_STORAGE_KEY);
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return {};
      if (parsed.userId && expectedUserId && parsed.userId !== expectedUserId) return {};
      const map = parsed.tabsByWorkspace;
      if (!map || typeof map !== 'object') return {};
      const clean: Record<string, WorkspaceTabSnapshot> = {};
      for (const [wsId, entry] of Object.entries(map as Record<string, any>)) {
        if (entry && Array.isArray(entry.tabIds)) {
          clean[wsId] = {
            tabIds: entry.tabIds.filter((id: unknown): id is string => typeof id === 'string' && id.length > 0),
            activeDocId: typeof entry.activeDocId === 'string' ? entry.activeDocId : '',
          };
        }
      }
      return clean;
    } catch {
      return {};
    }
  };
  const writeWorkspaceTabsSnapshot = (expectedUserId: string | undefined, map: Record<string, WorkspaceTabSnapshot>) => {
    if (!expectedUserId) return;
    try {
      localStorage.setItem(
        WORKSPACE_TABS_STORAGE_KEY,
        JSON.stringify({ userId: expectedUserId, tabsByWorkspace: map, updatedAt: Date.now() })
      );
    } catch {}
  };
  const readLastSessionSnapshot = (): {
    userId?: string;
    docId?: string;
    openTabDocIds?: string[];
    viewMode?: 'edit' | 'reading' | 'mindmap' | 'graph';
    selectedWorkspaceId?: string;
    editingMode?: 'live' | 'source';
  } | null => {
    try {
      const raw = localStorage.getItem(LAST_SESSION_STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : null;
    } catch {
      return null;
    }
  };

  const [selectedWorkspaceId, setSelectedWorkspaceId] = useState<string>(() => {
    if (!cachedBootUser?.id) return '';
    try {
      const snap = readLastSessionSnapshot();
      const sessionMatchedWs =
        !snap?.userId || snap.userId === cachedBootUser.id ? snap?.selectedWorkspaceId : '';
      return localStorage.getItem('jotting_selected_workspace_id') || sessionMatchedWs || '';
    } catch {
      return '';
    }
  });
  useEffect(() => {
    if (!user?.id) return;
    try {
      if (selectedWorkspaceId) {
        localStorage.setItem('jotting_selected_workspace_id', selectedWorkspaceId);
      }
    } catch {}
  }, [selectedWorkspaceId, user?.id]);
  const [viewMode, setViewMode] = useState<'edit' | 'reading' | 'mindmap' | 'graph'>(() => {
    if (!cachedBootUser?.id) return 'edit';
    const snap = readLastSessionSnapshot();
    const savedMode = !snap?.userId || snap.userId === cachedBootUser.id ? snap?.viewMode : undefined;
    if (savedMode === 'edit' || savedMode === 'reading' || savedMode === 'mindmap' || savedMode === 'graph') {
      return savedMode;
    }
    return 'edit';
  });
  const viewModeRef = useRef(viewMode);
  viewModeRef.current = viewMode;
  const [syncStatus, setSyncStatus] = useState<'saving' | 'saved' | 'idle' | 'offline' | 'error'>('idle');
  const [conflicts, setConflicts] = useState<string[]>([]);
  const [reviewConflict, setReviewConflict] = useState(false);
  useEffect(() => { setConflicts([]); setReviewConflict(false); }, [user?.id]);
  const [syncErrorDetail, setSyncErrorDetail] = useState<string | null>(null);
  const [supabaseConfigIssue, setSupabaseConfigIssue] = useState<string | null>(
    () => getSupabaseConfigIssue()?.message || null
  );
  const [isConfigNoticeDismissed, setIsConfigNoticeDismissed] = useState(false);
  const [isRetryingSupabaseConfig, setIsRetryingSupabaseConfig] = useState(false);
  const { theme, setTheme, toggleTheme } = useAppTheme();

  const [bookmarkedDocIds, setBookmarkedDocIds] = useState<string[]>(() => {
    if (!cachedBootUser?.id) return [];
    try {
      if (typeof window !== 'undefined' && window.localStorage?.getItem('jotting_bookmarks_v1') !== null) {
        return getBookmarksFromLocalStorage();
      }
    } catch {}
    return ['doc-adversity-paradox', 'doc-welcome'];
  });
  useEffect(() => {
    if (!user?.id) return;
    saveBookmarksToLocalStorage(bookmarkedDocIds);
  }, [bookmarkedDocIds, user?.id]);

  const handleToggleBookmark = (docId: string) => {
    setBookmarkedDocIds((prev) =>
      prev.includes(docId) ? prev.filter((id) => id !== docId) : [docId, ...prev]
    );
  };

  const [customTemplates, setCustomTemplates] = useState<DocumentTemplate[]>(() =>
    cachedBootUser?.id ? getCustomTemplatesFromLocalStorage() : []
  );
  const handleCustomTemplatesChange = (nextTemplates: DocumentTemplate[]) => {
    setCustomTemplates(nextTemplates);
    if (user?.id) {
      saveCustomTemplatesToLocalStorage(nextTemplates);
    }
  };

  const [isPlacingNotepad, setIsPlacingNotepad] = useState(false);
  const [focusedNotepadId, setFocusedNotepadId] = useState<string | null>(null);

  const [userPlan, setUserPlan] = useState<PlanTier>(() => {
    if (!cachedBootUser?.id) return 'free';
    const saved = localStorage.getItem('jot_user_plan');
    if (saved === 'pro' || saved === 'team' || saved === 'free') return saved;
    return 'free';
  });
  // Dual-Mode Storage Gate:
  // - Pro / Team / Developer (signed in) -> Supabase Cloud Database
  // - Free (guest or signed-in Free)     -> Local Desktop Folder / Browser Vault (never writes to Supabase DB)
  const isProCloudMode = Boolean(user && !isLocalGuestMode && userPlan !== 'free' && canUseCloudStorage(user.id));
  const syncUserId = isProCloudMode ? resolveSyncUserId(user?.id) : '';
  const startCheckout = async (tier: 'pro' | 'team') => {
    try {
      const response = await fetch('/api/billing/checkout', { method:'POST', headers: { 'Content-Type':'application/json', ...await getSupabaseAuthHeaders() }, body: JSON.stringify({tier}) });
      const result = await response.json();
      if (!response.ok) { setToastMessage(result.error || 'Checkout unavailable.'); return; }
      const url = new URL(result.url);
      if (url.protocol !== 'https:' || !['rzp.io','razorpay.com','pages.razorpay.com'].includes(url.hostname)) throw new Error();
      if (window.jottingDesktop) window.open(url.href,'_blank','noopener');
      else window.location.assign(url.href);
    } catch { setToastMessage('Unable to open verified checkout.'); }
  };
  const [isPlanModalOpen, setIsPlanModalOpen] = useState(false);
  const [isOnboardingPlanOpen, setIsOnboardingPlanOpen] = useState(false);

  const handleSelectPlan = (plan: PlanTier) => {
    const previousPlan = userPlan;
    const caps = getServerAuthCapabilities();
    const canHoldPaidTier = plan === 'free' || (caps.userId === user?.id && caps.cloudPlan === plan);
    const effectivePlan = canHoldPaidTier ? plan : 'free';
    setUserPlan(effectivePlan);
    if (user?.id) {
      localStorage.setItem('jot_user_plan', effectivePlan);
      localStorage.setItem('jot_plan_onboarded', 'true');
    }
    setIsOnboardingPlanOpen(false);
    if (
      previousPlan === 'free' &&
      effectivePlan !== 'free' &&
      user?.id &&
      latestDocumentsRef.current.some((d) => !d.isDeleted)
    ) {
      setIsMigrationModalOpen(true);
    }
  };

  useEffect(() => {
    const syncTierFromCapabilities = () => {
      if (!user?.id) return;
      const caps = getServerAuthCapabilities();
      const verifiedPlan = caps.userId === user.id ? caps.cloudPlan : 'free';
      if (userPlan !== verifiedPlan) {
        setUserPlan(verifiedPlan);
        try { localStorage.setItem('jot_user_plan', verifiedPlan); } catch {}
      }
      if (verifiedPlan !== 'free') setIsOnboardingPlanOpen(false);
    };
    syncTierFromCapabilities();
    if (typeof window === 'undefined') return;
    window.addEventListener('jottinglabs:capabilities-updated', syncTierFromCapabilities);
    return () => {
      window.removeEventListener('jottinglabs:capabilities-updated', syncTierFromCapabilities);
    };
  }, [user?.email, userPlan]);

  const [isOffline, setIsOffline] = useState<boolean>(!checkIsOnline());
  const [offlineQueueLength, setOfflineQueueLength] = useState<number>(() => getOfflineQueue().length);
  const [offlineFlushTick, setOfflineFlushTick] = useState<number>(0);
  const offlineFlushRetryCountRef = useRef<number>(0);
  const [isVersionHistoryOpen, setIsVersionHistoryOpen] = useState(false);
  const [isTemplateGalleryOpen, setIsTemplateGalleryOpen] = useState(false);
  const [isAdvancedLayoutOpen, setIsAdvancedLayoutOpen] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [isHotkeysModalOpen, setIsHotkeysModalOpen] = useState(false);
  const [helpModalTab, setHelpModalTab] = useState<'markdown' | 'shortcuts'>('markdown');
  const [isOnboardingTourOpen, setIsOnboardingTourOpen] = useState(false);
  const isOnboardingTourOpenRef = useRef(false);
  isOnboardingTourOpenRef.current = isOnboardingTourOpen;
  const [isQuickVoiceOpen, setIsQuickVoiceOpen] = useState(false);

  // Global Alt+V shortcut to summon or hide Quick Voice Capture Bar anywhere in the workspace
  useEffect(() => {
    if (!(user || isLocalGuestMode)) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.altKey && !e.metaKey && !e.ctrlKey && e.key.toLowerCase() === 'v') {
        e.preventDefault();
        setIsQuickVoiceOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [user, isLocalGuestMode]);
  const [isImagenModalOpen, setIsImagenModalOpen] = useState(false);

  // Launch step-by-step arrow walkthrough on open only when explicitly requested via ?tour=1 / ?onboarding=1 (manual launch remains available from Help/Settings)
  useEffect(() => {
    if (!(user || isLocalGuestMode) || needsLegalVerification) return;
    let forceLaunch = false;
    try {
      const params = new URLSearchParams(window.location.search);
      forceLaunch = params.get('onboarding') === '1' || params.get('tour') === '1';
    } catch {
      return;
    }
    if (!forceLaunch) return;
    const timer = window.setTimeout(() => {
      setIsOnboardingTourOpen(true);
    }, 650);
    return () => window.clearTimeout(timer);
  }, [user, isLocalGuestMode, needsLegalVerification]);
  const [isByokModalOpen, setIsByokModalOpen] = useState(false);
  const [isCourseImporterOpen, setIsCourseImporterOpen] = useState(false);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [isCmsConsoleOpen, setIsCmsConsoleOpen] = useState(false);
  const [activeCollaborators, setActiveCollaborators] = useState<CollaboratorPresence[]>([]);
  const activeFocusedBlockIdRef = useRef<string | null>(null);
  const myPresenceColor = React.useMemo(() => {
    const palette = ['#6366f1', '#ec4899', '#10b981', '#f59e0b', '#06b6d4', '#8b5cf6'];
    let hash = 0;
    for (let i = 0; i < CLIENT_INSTANCE_ID.length; i++) {
      hash = (hash * 31 + CLIENT_INSTANCE_ID.charCodeAt(i)) >>> 0;
    }
    return palette[hash % palette.length];
  }, []);

  // Workspaces state
  const [workspaces, setWorkspaces] = useState<Workspace[]>(() => {
    let loaded: Workspace[] = [];
    if (cachedBootUser?.id || isLocalGuestModeEnabled()) {
      const saved = localStorage.getItem('jotting_workspaces');
      if (saved) {
        try {
          loaded = JSON.parse(saved);
        } catch (e) {
          console.error('Failed to parse workspaces:', e);
        }
      }
    }

    const defaultWs: Workspace = {
      id: 'ws-default-my-workspace',
      name: 'My Workspace',
      description: 'Primary master folder for study modules and course generator',
      documentIds: [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    if (!Array.isArray(loaded) || loaded.length === 0) {
      return [defaultWs];
    }

    return loaded;
  });

  useEffect(() => {
    if (!user?.id && !isLocalGuestMode) return;
    localStorage.setItem('jotting_workspaces', JSON.stringify(workspaces));
  }, [workspaces, user?.id, isLocalGuestMode]);

  const handleCreateWorkspace = async (name: string, description: string, docIds: string[]) => {
    let createdDocIds = [...docIds];
    let starterDoc: JotDocument | null = null;
    const newWsId = `ws-${Date.now()}`;

    const isDev = isDeveloperAccount(user?.email);
    const isProGranted = isProGrantedAccount(user?.email);
    const currentActiveDocs = (documents || []).filter((d) => !d.isDeleted);
    if (createdDocIds.length === 0 && (!isProCloudMode || isDev || isProGranted || userPlan !== 'free' || currentActiveDocs.length < 5)) {
      const nowIso = new Date().toISOString();
      starterDoc = {
        id: `doc-${Date.now()}`,
        title: `${name} — Notes`,
        author: user?.name || user?.email?.split('@')[0] || 'Engineer',
        createdAt: nowIso,
        updatedAt: nowIso,
        tags: ['Jotting'],
        workspaceId: newWsId,
        blocks: [
          {
            id: `b-${Date.now()}-1`,
            type: 'heading',
            headingLevel: 1,
            content: `${name} Overview`,
          },
          {
            id: `b-${Date.now()}-2`,
            type: 'paragraph',
            content: `Workspace notes for ${name}. Start writing, add math equations, or insert code blocks below.`,
          },
        ],
      };
      createdDocIds = [starterDoc.id];
    }

    const newWs: Workspace = {
      id: newWsId,
      name,
      description,
      documentIds: createdDocIds,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    setWorkspaces((prev) => [newWs, ...prev]);

    if (docIds.length === 0) {
      const outgoingWsId = activeWorkspaceId;
      saveWorkspaceTabSnapshot(outgoingWsId, openTabDocIds, currentDocId);
      setSelectedWorkspaceId(newWs.id);
      if (starterDoc) {
        const committed = commitNewDocuments([starterDoc], { flushNow: true })[0] || starterDoc;
        workspaceTabsRef.current[newWs.id] = { tabIds: [committed.id], activeDocId: committed.id };
        writeWorkspaceTabsSnapshot(syncUserId, workspaceTabsRef.current);
        setOpenTabDocIds([committed.id]);
        setCurrentDocId(committed.id);
        setViewMode('edit');
        setActiveView('notebook');
      } else {
        workspaceTabsRef.current[newWs.id] = { tabIds: [], activeDocId: '' };
        writeWorkspaceTabsSnapshot(syncUserId, workspaceTabsRef.current);
        setOpenTabDocIds([]);
        setCurrentDocId('');
        setViewMode('edit');
        setActiveView('notebook');
      }
    }

    setToastMessage(`Created Master Workspace: "${name}"`);
    setTimeout(() => setToastMessage(null), 3000);

    // Sync to Supabase Realtime DB by default
    const wsSaved = await saveUserWorkspace(syncUserId, newWs);
    if (!wsSaved) {
      enqueueOfflineAction({ type: 'SAVE_WORKSPACE', userId: syncUserId, payload: newWs, entityId: newWs.id });
      setOfflineQueueLength(getOfflineQueue().length);
    }
  };

  const handleMoveJottingToWorkspace = async (docId: string, targetWorkspaceId: string) => {
    const updatedDoc = commitDocumentMutation(
      docId,
      (doc) => ({ ...doc, workspaceId: targetWorkspaceId }),
      { flushNow: true }
    );

    // Update workspaces' documentIds synchronously via workspacesRef
    const nowIso = new Date().toISOString();
    const updatedWsList = (workspacesRef.current || []).map((w) => {
      if (w.id === targetWorkspaceId) {
        const docIds = w.documentIds || [];
        if (!docIds.includes(docId)) {
          return { ...w, documentIds: [...docIds, docId], updatedAt: nowIso };
        }
      } else if (w.documentIds && w.documentIds.includes(docId)) {
        return { ...w, documentIds: w.documentIds.filter((id) => id !== docId), updatedAt: nowIso };
      }
      return w;
    });
    workspacesRef.current = updatedWsList;
    setWorkspaces(updatedWsList);
    if (userRef.current?.id) {
      try {
        localStorage.setItem('jotting_workspaces', JSON.stringify(updatedWsList));
        saveWorkspacesToLocalStorage(updatedWsList);
      } catch {}
    }

    setToastMessage('Moved Jotting to Master Workspace!');
    setTimeout(() => setToastMessage(null), 2500);

    if (updatedWsList.length > 0) {
      await saveUserWorkspacesBatch(syncUserId, updatedWsList);
    }
  };

  const handleBulkDeleteDocuments = (docIds: string[]) => {
    if (!docIds || docIds.length === 0) return;
    requestDeleteDocuments(docIds);
  };

  const handleBulkMoveDocuments = async (docIds: string[], targetWorkspaceId: string) => {
    if (!docIds || docIds.length === 0 || !targetWorkspaceId) return;
    const currentWsList = workspacesRef.current || workspaces;
    const targetWs = currentWsList.find((w) => w.id === targetWorkspaceId);
    const targetWsName = targetWs?.name || 'Workspace';

    const movedDocs: JotDocument[] = [];
    docIds.forEach((id) => {
      const updated = commitDocumentMutation(
        id,
        (doc) => ({ ...doc, workspaceId: targetWorkspaceId }),
        { flushNow: false }
      );
      if (updated) movedDocs.push(updated);
    });
    flushLocalDocsNow(latestDocumentsRef.current);

    const nowIso = new Date().toISOString();
    const updatedWsList = currentWsList.map((w) => {
      if (w.id === targetWorkspaceId) {
        const combined = Array.from(new Set([...(w.documentIds || []), ...docIds]));
        return { ...w, documentIds: combined, updatedAt: nowIso };
      } else {
        return {
          ...w,
          documentIds: (w.documentIds || []).filter((id) => !docIds.includes(id)),
        };
      }
    });
    workspacesRef.current = updatedWsList;
    setWorkspaces(updatedWsList);
    if (userRef.current?.id) {
      try {
        localStorage.setItem('jotting_workspaces', JSON.stringify(updatedWsList));
        saveWorkspacesToLocalStorage(updatedWsList);
      } catch {}
    }

    if (movedDocs.length > 0) {
      saveUserNotebooksBatch(syncUserId, movedDocs);
    }
    if (updatedWsList.length > 0) {
      saveUserWorkspacesBatch(syncUserId, updatedWsList);
    }

    setToastMessage(`Moved ${docIds.length} jottings to "${targetWsName}"!`);
    setTimeout(() => setToastMessage(null), 3000);
  };

  const handleUpdateWorkspaceDocs = async (workspaceId: string, docIds: string[]) => {
    const nowIso = new Date().toISOString();
    let updatedWorkspace: Workspace | null = null;
    const nextWorkspaces = (workspacesRef.current || []).map((w) => {
      if (w.id === workspaceId) {
        updatedWorkspace = { ...w, documentIds: docIds, updatedAt: nowIso };
        return updatedWorkspace;
      }
      return w;
    });
    workspacesRef.current = nextWorkspaces;
    setWorkspaces(nextWorkspaces);
    if (userRef.current?.id) {
      try {
        localStorage.setItem('jotting_workspaces', JSON.stringify(nextWorkspaces));
        saveWorkspacesToLocalStorage(nextWorkspaces);
      } catch {}
    }

    if (updatedWorkspace) {
      await saveUserWorkspace(syncUserId, updatedWorkspace);
    }
  };

  const handleDeleteWorkspace = async (workspaceId: string) => {
    const nextWorkspaces = (workspacesRef.current || []).filter((w) => w.id !== workspaceId);
    workspacesRef.current = nextWorkspaces;
    setWorkspaces(nextWorkspaces);
    delete workspaceTabsRef.current[workspaceId];
    writeWorkspaceTabsSnapshot(syncUserId, workspaceTabsRef.current);
    setWorkspaceContextByWs((prev) => {
      if (!prev[workspaceId]) return prev;
      const next = { ...prev };
      delete next[workspaceId];
      return next;
    });

    if (workspaceId === activeWorkspaceId) {
      const fallbackWsId = nextWorkspaces[0]?.id || '';
      setSelectedWorkspaceId(fallbackWsId);
      if (fallbackWsId) {
        const wsDocs = activeDocuments.filter((d) => getDocOwnerWorkspaceId(d, nextWorkspaces) === fallbackWsId);
        const saved = workspaceTabsRef.current[fallbackWsId];
        const nextTabs = saved
          ? saved.tabIds.filter((id) => id === 'view-graph' || wsDocs.some((d) => d.id === id))
          : wsDocs.length > 0
          ? [wsDocs[0].id]
          : [];
        const nextActiveId =
          saved && (saved.activeDocId === 'view-graph' || wsDocs.some((d) => d.id === saved.activeDocId))
            ? saved.activeDocId
            : nextTabs[0] || '';
        setOpenTabDocIds(nextTabs);
        setCurrentDocId(nextActiveId);
      } else {
        setOpenTabDocIds([]);
        setCurrentDocId('');
      }
    }

    if (userRef.current?.id) {
      try {
        localStorage.setItem('jotting_workspaces', JSON.stringify(nextWorkspaces));
        saveWorkspacesToLocalStorage(nextWorkspaces);
      } catch {}
    }
    const ok = await deleteUserWorkspace(syncUserId, workspaceId);
    if (!ok) {
      enqueueOfflineAction({ type: 'DELETE_WORKSPACE', userId: syncUserId, entityId: workspaceId });
      setOfflineQueueLength(getOfflineQueue().length);
    }
  };

  const handleRequestDeleteWorkspace = (workspaceId: string) => {
    const currentList = workspacesRef.current || workspaces;
    if (currentList.length <= 1) {
      setToastMessage('You need at least one workspace. Create another workspace before deleting this one.');
      setTimeout(() => setToastMessage(null), 3500);
      return;
    }
    setPendingDeleteWorkspaceId(workspaceId);
  };

  const handleConfirmDeleteWorkspace = async ({
    workspaceId,
    disposition,
    targetWorkspaceId,
  }: {
    workspaceId: string;
    disposition: WorkspaceDocumentDisposition;
    targetWorkspaceId?: string;
  }) => {
    const currentList = workspacesRef.current || workspaces;
    if (currentList.length <= 1) {
      setPendingDeleteWorkspaceId(null);
      return;
    }
    const targetWs = currentList.find((w) => w.id === workspaceId);
    const wsName = targetWs?.name || 'Workspace';
    const wsDocs = activeDocuments.filter((d) => getDocOwnerWorkspaceId(d, currentList) === workspaceId);
    const wsDocIds = wsDocs.map((d) => d.id);

    if (wsDocIds.length > 0) {
      if (disposition === 'reassign') {
        const destinationId =
          targetWorkspaceId && targetWorkspaceId !== workspaceId
            ? targetWorkspaceId
            : currentList.find((w) => w.id !== workspaceId)?.id;
        if (destinationId) {
          await handleBulkMoveDocuments(wsDocIds, destinationId);
        }
      } else if (disposition === 'permanent') {
        await permanentlyDeleteDocuments(wsDocIds);
      } else {
        await handleMoveDocumentsToTrash(wsDocIds);
      }
    }

    await handleDeleteWorkspace(workspaceId);
    setPendingDeleteWorkspaceId(null);

    if (wsDocIds.length === 0) {
      setToastMessage(`Deleted workspace "${wsName}".`);
    } else if (disposition === 'reassign') {
      const destName =
        currentList.find((w) => w.id === targetWorkspaceId)?.name || 'another workspace';
      setToastMessage(
        `Deleted "${wsName}" and reassigned ${wsDocIds.length} ${wsDocIds.length === 1 ? 'document' : 'documents'} to "${destName}".`
      );
    } else if (disposition === 'permanent') {
      setToastMessage(
        `Deleted "${wsName}" and permanently removed ${wsDocIds.length} ${wsDocIds.length === 1 ? 'document' : 'documents'}.`
      );
    } else {
      setToastMessage(
        `Deleted "${wsName}" and moved ${wsDocIds.length} ${wsDocIds.length === 1 ? 'document' : 'documents'} to Trash.`
      );
    }
    setTimeout(() => setToastMessage(null), 4000);
  };

  const handleSaveWorkspaceCourse = async (workspaceId: string, course: WorkspaceCourse) => {
    const nowIso = new Date().toISOString();
    let updatedWorkspace: Workspace | null = null;
    const nextWorkspaces = (workspacesRef.current || []).map((w) => {
      if (w.id === workspaceId) {
        updatedWorkspace = { ...w, course, updatedAt: nowIso };
        return updatedWorkspace;
      }
      return w;
    });
    workspacesRef.current = nextWorkspaces;
    setWorkspaces(nextWorkspaces);
    if (userRef.current?.id) {
      try {
        localStorage.setItem('jotting_workspaces', JSON.stringify(nextWorkspaces));
        saveWorkspacesToLocalStorage(nextWorkspaces);
      } catch {}
    }

    if (updatedWorkspace) {
      await saveUserWorkspace(syncUserId, updatedWorkspace);
    }
  };

  const handleRenameWorkspace = async (workspaceId: string, newName: string) => {
    const trimmed = newName.trim();
    if (!trimmed) return;
    const nowIso = new Date().toISOString();
    let updatedWorkspace: Workspace | null = null;
    const nextWorkspaces = (workspacesRef.current || []).map((w) => {
      if (w.id === workspaceId) {
        updatedWorkspace = { ...w, name: trimmed, updatedAt: nowIso };
        return updatedWorkspace;
      }
      return w;
    });

    if (!updatedWorkspace) return;

    workspacesRef.current = nextWorkspaces;
    setWorkspaces(nextWorkspaces);
    if (userRef.current?.id) {
      try {
        localStorage.setItem('jotting_workspaces', JSON.stringify(nextWorkspaces));
        saveWorkspacesToLocalStorage(nextWorkspaces);
      } catch {}
    }

    // Keep cached Realtime Explorer tree synchronized immediately
    try {
      const treeKey = getRealtimeTreeStorageKey(userRef.current?.id);
      const rawTree = localStorage.getItem(treeKey);
      if (rawTree) {
        const parsedTree = JSON.parse(rawTree);
        if (Array.isArray(parsedTree)) {
          const updatedTree = parsedTree.map((n: FileTreeNode) =>
            n.id === workspaceId || (n.parentId === null && n.workspaceId === workspaceId)
              ? { ...n, name: trimmed }
              : n
          );
          localStorage.setItem(treeKey, JSON.stringify(updatedTree));
        }
      }
    } catch {}

    setToastMessage(`Renamed workspace to "${trimmed}"`);
    window.setTimeout(() => setToastMessage(null), 2400);

    if (canUseCloudStorage(syncUserId)) {
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        enqueueOfflineAction({
          type: 'SAVE_WORKSPACE',
          userId: syncUserId,
          entityId: workspaceId,
          payload: updatedWorkspace,
        });
      } else {
        const savedOk = await saveUserWorkspace(syncUserId, updatedWorkspace);
        if (!savedOk) {
          enqueueOfflineAction({
            type: 'SAVE_WORKSPACE',
            userId: syncUserId,
            entityId: workspaceId,
            payload: updatedWorkspace,
          });
        }
      }
    }
  };

  const [isRulerVisible, setIsRulerVisible] = useState(true);
  const [showDetailedRuler, setShowDetailedRuler] = useState(false);
  const [showBlockBorders, setShowBlockBorders] = useState<boolean>(() => {
    if (typeof window === 'undefined') return true;
    try {
      const saved = window.localStorage.getItem('jotting_show_block_borders');
      return saved === null ? true : saved === 'true';
    } catch {
      return true;
    }
  });
  const [showPropertiesInReadingMode, setShowPropertiesInReadingMode] = useState<boolean>(() => {
    if (typeof window === 'undefined') return true;
    try {
      const saved = window.localStorage.getItem('jotting_show_properties_in_reading_mode');
      return saved === null ? true : saved === 'true';
    } catch {
      return true;
    }
  });
  const [isThemeStudioOpen, setIsThemeStudioOpen] = useState(false);
  const handleToggleBlockBorders = useCallback(() => {
    setShowBlockBorders((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem('jotting_show_block_borders', String(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }, []);
  const handleTogglePropertiesInReadingMode = useCallback(() => {
    setShowPropertiesInReadingMode((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem('jotting_show_properties_in_reading_mode', String(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }, []);
  const [isPluginsMarketplaceOpen, setIsPluginsMarketplaceOpen] = useState(false);
  const [loadingFileName, setLoadingFileName] = useState<string | null>(null);
  const [imageSettingsTarget, setImageSettingsTarget] = useState<{ docId: string; blockId: string } | null>(null);

  const [documents, setDocuments] = useState<JotDocument[]>(() => {
    if (!cachedBootUser?.id && !isLocalGuestModeEnabled()) return [];
    const local = getDocsFromLocalStorage();
    return local && local.length > 0 ? local : [];
  });
  const activeDocuments = React.useMemo(() => documents.filter((d) => !d.isDeleted), [documents]);
  const trashedDocuments = React.useMemo(() => documents.filter((d) => Boolean(d.isDeleted)), [documents]);
  const requestedDocParam = React.useMemo(() => {
    if (typeof window === 'undefined') return '';
    return (new URLSearchParams(window.location.search).get('doc') || '').trim();
  }, []);

  const workspaceTabsRef = useRef<Record<string, WorkspaceTabSnapshot>>(
    cachedBootUser?.id ? readWorkspaceTabsSnapshot(cachedBootUser.id) : {}
  );
  const saveWorkspaceTabSnapshot = (
    wsId: string,
    tabIds: string[],
    activeId: string,
    docsPool?: JotDocument[],
    wsPool?: Workspace[]
  ) => {
    if (!wsId) return;
    const pool = docsPool || activeDocuments;
    const allWs = wsPool || workspaces;
    const wsTabs = tabIds.filter((id) => {
      if (id === 'view-graph') return true;
      const doc = pool.find((d) => d.id === id);
      if (doc) return getDocOwnerWorkspaceId(doc, allWs) === wsId;
      return pool.length === 0;
    });
    const activeBelongs =
      activeId === 'view-graph' ||
      (() => {
        const doc = pool.find((d) => d.id === activeId);
        if (doc) return getDocOwnerWorkspaceId(doc, allWs) === wsId;
        return pool.length === 0 && Boolean(activeId);
      })();
    workspaceTabsRef.current[wsId] = {
      tabIds: Array.from(new Set(wsTabs)),
      activeDocId: activeBelongs ? activeId : wsTabs[0] || '',
    };
    writeWorkspaceTabsSnapshot(syncUserId, workspaceTabsRef.current);
  };

  const [currentDocId, setCurrentDocId] = useState<string>(() => {
    const local = getDocsFromLocalStorage().filter((d) => !d.isDeleted);
    if (requestedDocParam && local.some((d) => d.id === requestedDocParam)) {
      return requestedDocParam;
    }
    const bootWsId =
      (selectedWorkspaceId && workspaces.some((w) => w.id === selectedWorkspaceId) ? selectedWorkspaceId : workspaces[0]?.id) ||
      'ws-default-my-workspace';
    const wsSaved = workspaceTabsRef.current[bootWsId];
    if (wsSaved?.activeDocId) {
      if (wsSaved.activeDocId === 'view-graph') return 'view-graph';
      const match = local.find((d) => d.id === wsSaved.activeDocId && getDocOwnerWorkspaceId(d, workspaces) === bootWsId);
      if (match) return match.id;
    }
    const lastSession = readLastSessionSnapshot();
    const lastDocId = lastSession?.docId || '';
    if (lastDocId === 'view-graph') return 'view-graph';
    if (lastDocId && local.some((d) => d.id === lastDocId && getDocOwnerWorkspaceId(d, workspaces) === bootWsId)) {
      return lastDocId;
    }
    return '';
  });
  const [openTabDocIds, setOpenTabDocIds] = useState<string[]>(() => {
    const local = getDocsFromLocalStorage().filter((d) => !d.isDeleted);
    if (requestedDocParam && local.some((d) => d.id === requestedDocParam)) {
      return [requestedDocParam];
    }
    const bootWsId =
      (selectedWorkspaceId && workspaces.some((w) => w.id === selectedWorkspaceId) ? selectedWorkspaceId : workspaces[0]?.id) ||
      'ws-default-my-workspace';
    const wsSaved = workspaceTabsRef.current[bootWsId];
    if (wsSaved) {
      const validSaved = wsSaved.tabIds.filter(
        (id) => id === 'view-graph' || local.some((d) => d.id === id && getDocOwnerWorkspaceId(d, workspaces) === bootWsId)
      );
      return validSaved;
    }
    const lastSession = readLastSessionSnapshot();
    const validTabs = (lastSession?.openTabDocIds || []).filter(
      (id) => id === 'view-graph' || local.some((d) => d.id === id && getDocOwnerWorkspaceId(d, workspaces) === bootWsId)
    );
    const lastDocId = lastSession?.docId || '';
    if (
      lastDocId &&
      (lastDocId === 'view-graph' || local.some((d) => d.id === lastDocId && getDocOwnerWorkspaceId(d, workspaces) === bootWsId)) &&
      !validTabs.includes(lastDocId)
    ) {
      return [lastDocId, ...validTabs];
    }
    return validTabs;
  });
  useEffect(() => {
    if (!requestedDocParam || typeof window === 'undefined') return;
    const requestedDoc = activeDocuments.find((d) => d.id === requestedDocParam);
    if (requestedDoc) {
      const targetWsId = getDocOwnerWorkspaceId(requestedDoc, workspaces);
      if (targetWsId !== activeWorkspaceId) {
        saveWorkspaceTabSnapshot(activeWorkspaceId, openTabDocIds, currentDocId);
        setSelectedWorkspaceId(targetWsId);
        const savedTarget = workspaceTabsRef.current[targetWsId]?.tabIds || [];
        const wsValid = savedTarget.filter((id) => id === 'view-graph' || activeDocuments.some((d) => d.id === id && getDocOwnerWorkspaceId(d, workspaces) === targetWsId));
        setOpenTabDocIds(wsValid.includes(requestedDocParam) ? wsValid : [requestedDocParam, ...wsValid]);
      } else {
        setOpenTabDocIds((prev) => (prev.includes(requestedDocParam) ? prev : [requestedDocParam, ...prev]));
      }
      setCurrentDocId(requestedDocParam);
      setViewMode('edit');
      const url = new URL(window.location.href);
      url.searchParams.delete('doc');
      window.history.replaceState({}, '', url.pathname + url.search + url.hash);
    }
  }, [requestedDocParam, activeDocuments]);

  // Persist user's last active note, open tabs, viewMode & workspace locally
  useEffect(() => {
    if (!user?.id) return;
    if (!currentDocId && openTabDocIds.length === 0 && reconciledUserRef.current !== syncUserId) return;
    try {
      localStorage.setItem(
        LAST_SESSION_STORAGE_KEY,
        JSON.stringify({
          userId: syncUserId,
          docId: currentDocId,
          openTabDocIds,
          viewMode,
          selectedWorkspaceId,
          updatedAt: Date.now(),
        })
      );
    } catch {}
  }, [user?.id, syncUserId, currentDocId, openTabDocIds, viewMode, selectedWorkspaceId]);
  const [isSplitView, setIsSplitView] = useState<boolean>(false);

  const documentsRef = useRef<JotDocument[]>(documents);
  documentsRef.current = documents;
  const workspacesRef = useRef<Workspace[]>(workspaces);
  workspacesRef.current = workspaces;

  const [pendingDeleteConfirm, setPendingDeleteConfirm] = useState<{
    docIds: string[];
    titles: string[];
    strategy: 'trash' | 'permanent';
  } | null>(null);
  const [deleteConfirmInput, setDeleteConfirmInput] = useState('');
  const [isDeletingConfirmed, setIsDeletingConfirmed] = useState(false);
  const [quickLinks, setQuickLinks] = useState<QuickLink[]>(() => {
    if (!cachedBootUser?.id) return INITIAL_QUICK_LINKS;
    const saved = getQuickLinksFromLocalStorage();
    return saved && saved.length > 0 ? saved : INITIAL_QUICK_LINKS;
  });
  useEffect(() => {
    if (!user?.id) return;
    saveQuickLinksToLocalStorage(quickLinks);
  }, [quickLinks, user?.id]);
  const [activeSimulatorUrl, setActiveSimulatorUrl] = useState<string>(() => quickLinks[0]?.url || INITIAL_QUICK_LINKS[0].url);

  // Assistant Copilot Action Audit Logs State
  const [assistantActionLogs, setAssistantActionLogs] = useState<AssistantActionLog[]>(() => [
    {
      id: 'log-session-init',
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
      actionType: 'tool_call',
      description: 'Initialized AI Copilot Session & Realtime Audit Trail',
      reasoning: 'System initialized action logging pipeline to capture block edits, metadata operations, AI generations, and tool executions.',
      status: 'success',
    },
  ]);

  const addAssistantActionLog = (log: Omit<AssistantActionLog, 'id' | 'timestamp'>) => {
    const newLog: AssistantActionLog = {
      ...log,
      id: `log-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
      status: log.status || 'success',
    };
    setAssistantActionLogs((prev) => [newLog, ...prev]);
  };

  const handleClearActionLogs = () => {
    setAssistantActionLogs([]);
  };

  const handleRevertActionLog = (logToRevert: AssistantActionLog) => {
    if (!logToRevert || logToRevert.reverted) return;

    const targetDoc = documents.find((d) => d.id === logToRevert.targetDocId) || currentDoc;

    if (logToRevert.actionType === 'title_update') {
      const prevTitle = logToRevert.details?.previousTitle || logToRevert.previousState?.title || 'Untitled jotting';
      commitDocumentMutation(targetDoc.id, (d) => ({ ...d, title: prevTitle }), { flushNow: true });
      setToastMessage(`Reverted document title to "${prevTitle}"`);
    } else if (logToRevert.actionType === 'block_insert') {
      const insertedBlockId = logToRevert.details?.insertedBlockId || logToRevert.details?.blockId;
      if (insertedBlockId) {
        commitDocumentMutation(targetDoc.id, (d) => ({ ...d, blocks: d.blocks.filter((b) => b.id !== insertedBlockId) }), { flushNow: true });
      } else if (logToRevert.previousState?.blocks) {
        commitDocumentMutation(targetDoc.id, (d) => ({ ...d, blocks: logToRevert.previousState!.blocks! }), { flushNow: true });
      } else {
        commitDocumentMutation(
          targetDoc.id,
          (d) => (d.blocks.length > 0 ? { ...d, blocks: d.blocks.slice(0, -1) } : d),
          { flushNow: true }
        );
      }
      setToastMessage('Reverted block insertion.');
    } else if (logToRevert.actionType === 'block_delete') {
      if (logToRevert.previousState?.blocks) {
        commitDocumentMutation(targetDoc.id, (d) => ({ ...d, blocks: logToRevert.previousState!.blocks! }), { flushNow: true });
      }
      setToastMessage('Restored deleted block.');
    } else if (logToRevert.actionType === 'ai_generation' && logToRevert.previousState?.blocks) {
      commitDocumentMutation(targetDoc.id, (d) => ({ ...d, blocks: logToRevert.previousState!.blocks! }), { flushNow: true });
      setToastMessage('Reverted AI generation changes.');
    } else {
      setToastMessage('Rolled back action step.');
    }

    setAssistantActionLogs((prev) =>
      prev.map((l) =>
        l.id === logToRevert.id
          ? {
              ...l,
              reverted: true,
              revertedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
            }
          : l
      )
    );

    addAssistantActionLog({
      actionType: 'tool_call',
      description: `Reverted Action: ${logToRevert.description}`,
      reasoning: `Rolled back action log entry #${logToRevert.id} from timeline. Workspace document state restored.`,
      targetDocId: targetDoc.id,
      targetDocTitle: targetDoc.title,
    });

    setTimeout(() => setToastMessage(null), 3000);
  };

  // Register Service Worker and monitor network online/offline & offline queue status
  useEffect(() => {
    registerServiceWorker();

    const syncQueueLen = () => {
      const len = getOfflineQueue().length;
      setOfflineQueueLength(len);
      if (len === 0) {
        offlineFlushRetryCountRef.current = 0;
      }
    };

    const handleStorageQueueChange = (e: StorageEvent) => {
      if (!e.key || e.key === 'jottings_offline_sync_queue') {
        syncQueueLen();
      }
    };

    const handleOnline = async () => {
      setIsOffline(false);
      offlineFlushRetryCountRef.current = 0;
      setToastMessage('Network re-connected! Syncing offline updates to Supabase...');

      const queue = getOfflineQueue();
      if (queue.length > 0) {
        setSyncStatus('saving');
        const res = await flushOfflineSyncQueue(syncUserId);
        setOfflineQueueLength(res.remaining.length);
        await flushDirtyDocsToCloudRef.current?.();
        setSyncStatus(res.remaining.length === 0 ? 'saved' : 'error');
        setToastMessage(
          res.remaining.length === 0
            ? `Network re-connected! Synced ${res.processed} queued update(s) to Supabase.`
            : `Synced ${res.processed} update(s); ${res.remaining.length} still queued.`
        );
      } else {
        await flushDirtyDocsToCloudRef.current?.();
        setToastMessage('Network re-connected! Workspace in sync with Supabase.');
      }
      setTimeout(() => setToastMessage(null), 3500);
    };

    const handleOffline = () => {
      setIsOffline(true);
      setToastMessage('Offline mode active. Edits will auto-sync to Supabase on reconnect.');
      setTimeout(() => setToastMessage(null), 4000);
    };

    const handleSyncIssue = (e: Event) => {
      const detail = (e as CustomEvent<CloudSyncIssue | null>).detail ?? null;
      if (detail?.kind === 'conflict' && detail.documentId && detail.ownerId === syncUserId) {
        const id = detail.documentId;
        setConflicts(list => list.includes(id) ? list : [...list, id]);
      }
      setSyncErrorDetail(detail?.message || null);
      if (detail?.kind === 'invalid_config') {
        setSupabaseConfigIssue(detail.message);
        setIsConfigNoticeDismissed(false);
      } else if (detail === null) {
        setSupabaseConfigIssue(null);
      }
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    window.addEventListener(OFFLINE_QUEUE_CHANGED_EVENT, syncQueueLen);
    window.addEventListener('storage', handleStorageQueueChange);
    window.addEventListener(CLOUD_SYNC_ISSUE_EVENT, handleSyncIssue);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener(OFFLINE_QUEUE_CHANGED_EVENT, syncQueueLen);
      window.removeEventListener('storage', handleStorageQueueChange);
      window.removeEventListener(CLOUD_SYNC_ISSUE_EVENT, handleSyncIssue);
    };
  }, [syncUserId]);

  useEffect(() => {
    if (syncStatus === 'saved') {
      setSyncErrorDetail(null);
    }
  }, [syncStatus]);

  // Background auto-flush with exponential backoff whenever online & queued changes remain
  useEffect(() => {
    if (!user || !canUseCloudStorage(syncUserId)) return;
    if (isOffline || !checkIsOnline()) return;
    if (reconciledUserRef.current !== syncUserId) return;
    if (offlineQueueLength <= 0) {
      offlineFlushRetryCountRef.current = 0;
      return;
    }

    const attempt = offlineFlushRetryCountRef.current;
    const delayMs = attempt === 0 ? 1200 : Math.min(20000, 2500 * Math.pow(2, attempt - 1));
    const timer = window.setTimeout(async () => {
      if (isOffline || !checkIsOnline() || isReconcilingRef.current) return;
      setSyncStatus('saving');
      const res = await flushOfflineSyncQueue(syncUserId);
      setOfflineQueueLength(res.remaining.length);
      if (res.remaining.length === 0) {
        offlineFlushRetryCountRef.current = 0;
        setSyncStatus('saved');
        markCloudSyncedNow();
      } else {
        offlineFlushRetryCountRef.current = attempt + 1;
        setSyncStatus('error');
        setOfflineFlushTick((t) => t + 1);
      }
    }, delayMs);

    return () => window.clearTimeout(timer);
  }, [user, syncUserId, isOffline, offlineQueueLength, offlineFlushTick]);

  // Fast debounced local persistence with max-wait cap + instant durability flush on tab hide / switch / unload
  const localSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const localSaveMaxWaitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latestDocumentsRef = useRef<JotDocument[]>(documents);
  latestDocumentsRef.current = documents;

  const flushLocalDocsNow = React.useCallback((docsOverride?: JotDocument[]) => {
    if (localSaveTimerRef.current) {
      clearTimeout(localSaveTimerRef.current);
      localSaveTimerRef.current = null;
    }
    if (localSaveMaxWaitTimerRef.current) {
      clearTimeout(localSaveMaxWaitTimerRef.current);
      localSaveMaxWaitTimerRef.current = null;
    }
    flushTempDraftPersistenceNow();
    const targetDocs = docsOverride || latestDocumentsRef.current;
    if ((userRef.current?.id || isLocalGuestModeRef.current) && targetDocs && targetDocs.length > 0) {
      saveDocsToLocalStorage(targetDocs, { immediate: true });
    }
  }, []);

  useEffect(() => {
    if ((!user?.id && !isLocalGuestMode) || !documents || documents.length === 0) return;
    if (localSaveTimerRef.current) {
      clearTimeout(localSaveTimerRef.current);
    }
    const persistLocalNow = async () => {
      const owner = getActiveVaultCacheOwner();
      saveDocsToLocalStorage(latestDocumentsRef.current);
      try { await waitForLocalVaultCommit(); } catch { return; }
      if (getActiveVaultCacheOwner() !== owner) return;
      if (!isProCloudMode && localVaultPermission !== 'granted') {
        const savedAt = new Date().toISOString();
        const currentBinding = getPersistedVaultBinding();
        const nextMode =
          currentBinding.mode === 'imported-folder' && currentBinding.directoryName
            ? 'imported-folder'
            : 'browser-vault';
        const activityText =
          nextMode === 'imported-folder' && currentBinding.directoryName
            ? `Saved in Browser Vault (from “${currentBinding.directoryName}”)`
            : 'Auto-saved to Browser Local Vault';
        const updated = updatePersistedVaultBinding({
          mode: nextMode,
          targetLabel:
            nextMode === 'imported-folder' && currentBinding.directoryName
              ? currentBinding.directoryName
              : 'Browser Local Vault',
          lastSyncedAt: savedAt,
          lastActivity: activityText,
        });
        setLocalVaultBinding(updated);
        setLocalVaultLastSyncedAt(savedAt);
        setStorageActivity('browser-autosave', activityText);
      }
    };

    localSaveTimerRef.current = setTimeout(() => {
      localSaveTimerRef.current = null;
      if (localSaveMaxWaitTimerRef.current) {
        clearTimeout(localSaveMaxWaitTimerRef.current);
        localSaveMaxWaitTimerRef.current = null;
      }
      if (userRef.current?.id || isLocalGuestModeRef.current) {
        persistLocalNow();
      }
    }, 400);

    if (!localSaveMaxWaitTimerRef.current) {
      localSaveMaxWaitTimerRef.current = setTimeout(() => {
        localSaveMaxWaitTimerRef.current = null;
        if (localSaveTimerRef.current) {
          clearTimeout(localSaveTimerRef.current);
          localSaveTimerRef.current = null;
        }
        if (userRef.current?.id || isLocalGuestModeRef.current) {
          persistLocalNow();
        }
      }, 1500);
    }

    return () => {
      if (localSaveTimerRef.current) {
        clearTimeout(localSaveTimerRef.current);
        localSaveTimerRef.current = null;
      }
    };
  }, [documents, user?.id, isLocalGuestMode, isProCloudMode, localVaultPermission, setStorageActivity]);

  // Helper: create or activate a workspace named after an opened local folder
  const ensureWorkspaceForLocalFolder = (
    folderName: string,
    folderDocs: JotDocument[],
    replaceDocsForFolder = false
  ): { workspace: Workspace; allWorkspaces: Workspace[]; allDocs: JotDocument[] } => {
    const cleanName = folderName.trim() || 'Local Folder';
    const nowIso = new Date().toISOString();
    const existingList = workspacesRef.current;
    const matched = existingList.find(
      (w) => w.name.trim().toLowerCase() === cleanName.toLowerCase()
    );
    const workspaceId =
      matched?.id ||
      `ws-local-${cleanName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'folder'}-${Date.now()}`;

    const reassignedFolderDocs = folderDocs.map((d) => ({
      ...d,
      workspaceId,
    }));

    const existingDocs = latestDocumentsRef.current;
    const folderDocIds = new Set(reassignedFolderDocs.map((d) => d.id));
    const mergedDocs = replaceDocsForFolder
      ? [
          ...reassignedFolderDocs,
          ...existingDocs.filter((d) => !folderDocIds.has(d.id) && d.workspaceId !== workspaceId),
        ]
      : [
          ...reassignedFolderDocs,
          ...existingDocs.filter((d) => !folderDocIds.has(d.id)),
        ];

    const workspaceDocIds = mergedDocs
      .filter((d) => !d.isDeleted && d.workspaceId === workspaceId)
      .map((d) => d.id);

    const targetWorkspace: Workspace = matched
      ? {
          ...matched,
          name: cleanName,
          description: matched.description || `Local folder workspace (${cleanName})`,
          documentIds: Array.from(new Set([...workspaceDocIds, ...(matched.documentIds || [])])),
          updatedAt: nowIso,
        }
      : {
          id: workspaceId,
          name: cleanName,
          description: `Local folder workspace (${cleanName})`,
          documentIds: workspaceDocIds,
          createdAt: nowIso,
          updatedAt: nowIso,
        };

    const nextWorkspaces = matched
      ? existingList.map((w) => (w.id === workspaceId ? targetWorkspace : w))
      : [targetWorkspace, ...existingList];

    return {
      workspace: targetWorkspace,
      allWorkspaces: nextWorkspaces,
      allDocs: mergedDocs,
    };
  };

  // Dual-Mode Local Folder Vault Hydration & Automatic Markdown + Sidecar Disk Sync
  const hydrateFromConnectedLocalFolder = async (
    reason?: string,
    explicitFolderName?: string,
    options?: { createFolderWorkspace?: boolean }
  ) => {
    const activeDriver = detectLocalVaultDriver();
    const targetName =
      explicitFolderName ||
      localVaultDirName ||
      getPersistedVaultBinding().targetLabel ||
      'Local Folder';
    setStorageActivity(
      'hydrating',
      reason || `Reading Markdown & metadata from “${targetName}”...`
    );
    try {
      const loaded = await loadVaultFromLocalFolder();
      if (!loaded.ok) {
        setLocalVaultError(loaded.error || 'Unable to read files from your local vault folder.');
        setStorageActivity('error', loaded.error || `Error reading “${targetName}”`);
        return;
      }

      const shouldBindNamedWorkspace = Boolean(options?.createFolderWorkspace && targetName);

      if (loaded.documents.length > 0) {
        if (shouldBindNamedWorkspace) {
          // Two-way connect: load all existing files from the folder AND preserve/dump any new JottingLabs notes
          const { workspace, allWorkspaces, allDocs } = ensureWorkspaceForLocalFolder(
            targetName,
            loaded.documents,
            false
          );
          setWorkspaces(allWorkspaces);
          setDocuments(allDocs);
          saveWorkspacesToLocalStorage(allWorkspaces);
          saveDocsToLocalStorage(allDocs, { immediate: true });
          setSelectedWorkspaceId(workspace.id);
          const firstInFolder = allDocs.find((d) => !d.isDeleted && d.workspaceId === workspace.id);
          if (firstInFolder) {
            setCurrentDocId(firstInFolder.id);
            setOpenTabDocIds((prev) => (prev.includes(firstInFolder.id) ? prev : [firstInFolder.id, ...prev]));
          }
          setStorageActivity('syncing', `Syncing existing & new notes with “${targetName}”...`);
          await syncVaultToLocalFolder(allWorkspaces, allDocs);
        } else {
          const loadedWorkspaces =
            loaded.workspaces.length > 0
              ? loaded.workspaces
              : [
                  {
                    id: `ws-local-${targetName.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'vault'}`,
                    name: targetName,
                    description: `Local Folder Vault (${targetName})`,
                    documentIds: loaded.documents.filter((d) => !d.isDeleted).map((d) => d.id),
                    createdAt: new Date().toISOString(),
                    updatedAt: new Date().toISOString(),
                  },
                ];
          setWorkspaces(loadedWorkspaces);
          setDocuments(loaded.documents);
          saveWorkspacesToLocalStorage(loadedWorkspaces);
          saveDocsToLocalStorage(loaded.documents, { immediate: true });
          const firstActive = loaded.documents.find((d) => !d.isDeleted);
          if (firstActive) {
            setSelectedWorkspaceId(firstActive.workspaceId || loadedWorkspaces[0].id);
            setCurrentDocId(firstActive.id);
            setOpenTabDocIds([firstActive.id]);
          }
        }
      } else {
        if (shouldBindNamedWorkspace) {
          // Empty local folder opened -> open a dedicated workspace named after this folder
          const { workspace, allWorkspaces, allDocs } = ensureWorkspaceForLocalFolder(
            targetName,
            [],
            false
          );
          // If the new folder workspace has no notes yet, seed a clean welcome note in it
          const existingInWs = allDocs.filter((d) => !d.isDeleted && d.workspaceId === workspace.id);
          let finalDocs = allDocs;
          let finalWorkspaces = allWorkspaces;
          let focusDocId = existingInWs[0]?.id;
          if (existingInWs.length === 0) {
            const nowIso = new Date().toISOString();
            const isLightNow = theme === 'light';
            const starterBanner = generateRandomGrainyBanner(isLightNow ? 'light' : 'dark');
            const starterDoc: JotDocument = {
              id: `doc-local-${Date.now()}`,
              title: `${targetName} Notes`,
              author: user?.name || 'Local Author',
              createdAt: nowIso,
              updatedAt: nowIso,
              tags: ['LocalFolder', targetName],
              workspaceId: workspace.id,
              blocks: [
                {
                  id: `b-banner-${Date.now()}`,
                  type: 'banner',
                  bannerTitle: targetName,
                  imageUrl: starterBanner.url,
                  bannerBgOverlay: isLightNow ? 'light' : 'dark',
                  bannerBorderColor: isLightNow ? '#0284c7' : '#38bdf8',
                  bannerBorderWidth: '1px',
                  bannerBadgeText: 'LOCAL FOLDER WORKSPACE',
                  useCustomSummary: true,
                  customSummary: `Synced directly with your local folder “${targetName}”.${isProCloudMode ? ' Cloud sync to Supabase is also active for your paid account.' : ''}`,
                  content: `Synced directly with your local folder “${targetName}”.`,
                },
                {
                  id: `b-p-${Date.now()}-1`,
                  type: 'paragraph',
                  content: 'Start writing Markdown notes here — every change writes straight to disk.',
                },
              ],
            };
            finalDocs = [starterDoc, ...allDocs];
            finalWorkspaces = allWorkspaces.map((w) =>
              w.id === workspace.id
                ? { ...w, documentIds: [starterDoc.id, ...(w.documentIds || [])] }
                : w
            );
            focusDocId = starterDoc.id;
          }
          setWorkspaces(finalWorkspaces);
          setDocuments(finalDocs);
          saveWorkspacesToLocalStorage(finalWorkspaces);
          saveDocsToLocalStorage(finalDocs, { immediate: true });
          setSelectedWorkspaceId(workspace.id);
          if (focusDocId) {
            setCurrentDocId(focusDocId);
            setOpenTabDocIds((prev) => (prev.includes(focusDocId!) ? prev : [focusDocId!, ...prev]));
          }
          setStorageActivity('syncing', `Initializing “${targetName}” with workspace notes...`);
          await syncVaultToLocalFolder(finalWorkspaces, finalDocs);
        } else if (latestDocumentsRef.current.length > 0) {
          setStorageActivity('syncing', `Mirroring current workspace notes into “${targetName}”...`);
          await syncVaultToLocalFolder(workspacesRef.current, latestDocumentsRef.current);
        }
      }
      localFolderHydratedRef.current = true;
      const syncedNow = new Date().toISOString();
      setLocalVaultLastSyncedAt(syncedNow);
      const nextBinding = getPersistedVaultBinding();
      setLocalVaultBinding(nextBinding);
      setStorageActivity(
        activeDriver === 'electron' ? 'watching' : 'synced',
        activeDriver === 'electron'
          ? `Watching “${nextBinding.targetLabel}” for disk & editor changes`
          : `Synced locally with “${nextBinding.targetLabel}” (${loaded.documents.length || latestDocumentsRef.current.length} notes)`
      );
    } catch (err: any) {
      const msg = err?.message || 'Unable to read files from your local vault folder.';
      setLocalVaultError(msg);
      setStorageActivity('error', msg);
    }
  };

  useEffect(() => {
    if (!user && !isLocalGuestMode) return;
    let active = true;
    (async () => {
      const inspected = await inspectExistingLocalVault();
      if (!active) return;
      setLocalVaultDriver(inspected.driver);
      setLocalVaultPermission(inspected.permission);
      setLocalVaultBinding(inspected.binding);
      setLocalVaultDirName(inspected.directoryName || inspected.binding.directoryName || null);
      setLocalVaultDirPath(inspected.directoryPath || inspected.binding.directoryPath || null);
      if (inspected.binding.lastSyncedAt) {
        setLocalVaultLastSyncedAt(inspected.binding.lastSyncedAt);
      }
      if (inspected.permission === 'granted') {
        if (!localFolderHydratedRef.current && !isProCloudMode) {
          await hydrateFromConnectedLocalFolder();
        } else {
          setStorageActivity(
            inspected.driver === 'electron' ? 'watching' : 'synced',
            inspected.driver === 'electron'
              ? `Watching “${inspected.binding.targetLabel}”`
              : `Connected locally to “${inspected.binding.targetLabel}”`
          );
        }
      } else if (inspected.permission === 'needs-reconnect') {
        setLocalVaultError(null);
        setStorageActivity(
          'needs-reconnect',
          `Waiting for permission to resume “${inspected.directoryName || inspected.binding.targetLabel}”`
        );
      } else {
        setLocalVaultError(null);
        setStorageActivity('browser-autosave', inspected.binding.lastActivity);
      }
    })();
    return () => {
      active = false;
    };
  }, [isProCloudMode, user?.id, isLocalGuestMode]);

  // Reflect live Supabase Cloud sync activity when operating in Paid Cloud Mode without falsely marking local storage as broken
  useEffect(() => {
    if (!isProCloudMode) return;
    if (localVaultPermission === 'granted') return; // Keep local folder sync status visible alongside cloud status
    if (syncStatus === 'saving') {
      setStorageActivity('cloud-syncing', 'Syncing changes to Supabase Cloud DB...');
    } else if (syncStatus === 'offline') {
      setStorageActivity('offline-queued', 'Offline · Queuing edits locally until reconnected');
    } else if (syncStatus === 'error') {
      setStorageActivity('browser-autosave', 'Saved safely in Browser Vault · Cloud sync paused');
    } else if (syncStatus === 'saved') {
      setStorageActivity('cloud-synced', 'Synced to Browser Vault + Supabase Cloud');
    } else {
      setStorageActivity('cloud-synced', 'Connected to Browser Vault + Supabase Cloud');
    }
  }, [isProCloudMode, localVaultPermission, syncStatus, setStorageActivity]);

  // Dual-Sync: write Markdown + sidecars to connected local folder for BOTH Free Local Mode and Paid Cloud Workspaces
  useEffect(() => {
    if (localVaultPermission !== 'granted') return;
    if (!user && !isLocalGuestMode) return;
    if (localFolderSyncTimerRef.current) {
      clearTimeout(localFolderSyncTimerRef.current);
    }
    const targetName = localVaultDirName || localVaultBinding.targetLabel || 'local folder';
    setStorageActivity('syncing', `Queued Markdown write to “${targetName}”...`);
    localFolderSyncTimerRef.current = setTimeout(() => {
      localFolderSyncTimerRef.current = null;
      setStorageActivity('syncing', `Writing updated .md files to “${targetName}”...`);
      syncVaultToLocalFolder(workspacesRef.current, latestDocumentsRef.current)
        .then((res) => {
          if (!res.ok) {
            const errMsg = res.error || 'Could not write changes to your local folder.';
            setLocalVaultError(errMsg);
            setStorageActivity('error', errMsg);
            return;
          }
          setLocalVaultLastSyncedAt(res.syncedAt);
          setLocalVaultError(null);
          const refreshedBinding = getPersistedVaultBinding();
          setLocalVaultBinding(refreshedBinding);
          setStorageActivity(
            localVaultDriver === 'electron' ? 'watching' : 'synced',
            res.writtenCount > 0
              ? `Saved ${res.writtenCount} note${res.writtenCount === 1 ? '' : 's'} to “${targetName}” (${res.durationMs}ms)`
              : localVaultDriver === 'electron'
              ? `Watching “${targetName}” · Up to date`
              : `Synced with “${targetName}” · Up to date`
          );
        })
        .catch((err) => {
          console.warn('Local folder vault sync notice:', err);
          const errMsg = err?.message || 'Could not write changes to your local folder.';
          setLocalVaultError(errMsg);
          setStorageActivity('error', errMsg);
        });
    }, 450);
    return () => {
      if (localFolderSyncTimerRef.current) {
        clearTimeout(localFolderSyncTimerRef.current);
        localFolderSyncTimerRef.current = null;
      }
    };
  }, [documents, workspaces, isProCloudMode, localVaultPermission, localVaultDriver, localVaultDirName, user?.id, isLocalGuestMode, setStorageActivity]);

  // Bidirectional AI Agent Harness Sync (`workspace.sync` WebSocket + Local Bridge relay for Claude Code & ChatGPT extensions)
  const [harnessSyncStatus, setHarnessSyncStatus] = useState<'connecting' | 'connected' | 'disconnected'>('disconnected');
  const [harnessSyncRevision, setHarnessSyncRevision] = useState<number>(0);
  const workspaceSyncSocketRef = useRef<WorkspaceSyncSocketHandle | null>(null);
  const isApplyingRemoteHarnessRef = useRef(false);
  const harnessPushTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!isProCloudMode || !user?.id) {
      setHarnessSyncStatus('disconnected');
      return;
    }

    const handle = createWorkspaceSyncSocket({
      onStatusChange: (status, rev) => {
        setHarnessSyncStatus(status);
        if (typeof rev === 'number' && rev > 0) setHarnessSyncRevision(rev);
        if (status === 'connected') {
          handle.pushSnapshot({
            workspaces: workspacesRef.current,
            documents: latestDocumentsRef.current,
            activeDocumentId: currentDocId || undefined,
            opId: `init-push-${Date.now()}`,
          });
        }
      },
      onRemoteDocUpsert: ({ document: remoteDoc, workspaces: remoteWorkspaces, activeDocumentId, actor, message, revision }) => {
        setHarnessSyncRevision(revision);
        isApplyingRemoteHarnessRef.current = true;
        try {
          const currentDocs = latestDocumentsRef.current;
          const exists = currentDocs.some((d) => d.id === remoteDoc.id);
          const nextDocs = exists
            ? currentDocs.map((d) => (d.id === remoteDoc.id ? remoteDoc : d))
            : [remoteDoc, ...currentDocs];
          latestDocumentsRef.current = nextDocs;
          setDocuments(nextDocs);
          saveDocsToLocalStorage(nextDocs, { immediate: true });

          const nextWorkspaces = remoteWorkspaces.length > 0 ? remoteWorkspaces : workspacesRef.current;
          if (remoteWorkspaces.length > 0) {
            workspacesRef.current = remoteWorkspaces;
            setWorkspaces(remoteWorkspaces);
            saveWorkspacesToLocalStorage(remoteWorkspaces);
          }

          if (!exists && activeDocumentId === remoteDoc.id) {
            setCurrentDocId(remoteDoc.id);
            setOpenTabDocIds((prev) => (prev.includes(remoteDoc.id) ? prev : [remoteDoc.id, ...prev]));
          }

          if (localVaultPermission === 'granted') {
            void syncVaultToLocalFolder(nextWorkspaces, nextDocs);
          }

          setToastMessage(`${actor}: ${message || `Updated "${remoteDoc.title}"`}`);
          setTimeout(() => setToastMessage(null), 3200);
        } finally {
          queueMicrotask(() => {
            isApplyingRemoteHarnessRef.current = false;
          });
        }
      },
      onRemoteSnapshot: ({ workspaces: remoteWs, documents: remoteDocs, actor, revision }) => {
        setHarnessSyncRevision(revision);
        if (remoteDocs.length === 0) return;
        isApplyingRemoteHarnessRef.current = true;
        try {
          latestDocumentsRef.current = remoteDocs;
          setDocuments(remoteDocs);
          saveDocsToLocalStorage(remoteDocs, { immediate: true });
          const nextWs = remoteWs.length > 0 ? remoteWs : workspacesRef.current;
          if (remoteWs.length > 0) {
            workspacesRef.current = remoteWs;
            setWorkspaces(remoteWs);
            saveWorkspacesToLocalStorage(remoteWs);
          }
          if (localVaultPermission === 'granted') {
            void syncVaultToLocalFolder(nextWs, remoteDocs);
          }
          if (actor && !actor.includes('Browser Editor')) {
            setToastMessage(`${actor} synced workspace (${remoteDocs.filter((d) => !d.isDeleted).length} notes)`);
            setTimeout(() => setToastMessage(null), 2800);
          }
        } finally {
          queueMicrotask(() => {
            isApplyingRemoteHarnessRef.current = false;
          });
        }
      },
    });

    workspaceSyncSocketRef.current = handle;
    return () => {
      workspaceSyncSocketRef.current = null;
      handle.close();
    };
  }, [user?.id, isProCloudMode]);

  useEffect(() => {
    if (!isProCloudMode) return;
    if (isApplyingRemoteHarnessRef.current) return;

    if (harnessPushTimerRef.current) {
      clearTimeout(harnessPushTimerRef.current);
    }
    harnessPushTimerRef.current = setTimeout(() => {
      harnessPushTimerRef.current = null;
      if (isApplyingRemoteHarnessRef.current) return;
      const payload = {
        workspaces: workspacesRef.current,
        documents: latestDocumentsRef.current,
        activeDocumentId: currentDocId || undefined,
        opId: `ed-push-${Date.now().toString(36)}`,
      };
      workspaceSyncSocketRef.current?.pushSnapshot(payload);
      void pushWorkspaceSyncToBridge(payload);
    }, 400);

    return () => {
      if (harnessPushTimerRef.current) {
        clearTimeout(harnessPushTimerRef.current);
        harnessPushTimerRef.current = null;
      }
    };
  }, [documents, workspaces, currentDocId, user?.id, isProCloudMode]);

  // Live external filesystem watcher (Electron native fs.watch)
  useEffect(() => {
    if (isProCloudMode || localVaultPermission !== 'granted' || localVaultDriver !== 'electron') return;
    if (!user && !isLocalGuestMode) return;
    let cleanup: (() => void) | null = null;
    let cancelled = false;

    startWatchingActiveLocalVault((changedFile) => {
      if (cancelled || localFolderSyncTimerRef.current) return;
      hydrateFromConnectedLocalFolder(
        changedFile ? `Reloading external edit (${changedFile})...` : 'Reloading external disk edit...'
      ).then(() => {
        if (changedFile) {
          setToastMessage(`Reloaded external change from disk (${changedFile})`);
          setTimeout(() => setToastMessage(null), 2600);
        }
      });
    }).then((unsub) => {
      if (cancelled) {
        unsub();
      } else {
        cleanup = unsub;
      }
    });

    return () => {
      cancelled = true;
      if (cleanup) cleanup();
    };
  }, [isProCloudMode, localVaultPermission, localVaultDriver, localVaultDirPath, user?.id, isLocalGuestMode]);

  const handleEnterLocalGuestMode = async () => {
    const ownerChange = await setActiveVaultCacheOwner('local-guest-vault');
    setLocalGuestModeEnabled(true);
    setIsLocalGuestMode(true);
    trackAnalyticsEvent('guest_open');
    if (ownerChange.switchedOwner) hydrateDeviceVault();
    setIsAuthLoading(false);

    // Ensure at least one starter welcome note exists if the local vault is brand new
    const existingLocal = getDocsFromLocalStorage();
    if ((!existingLocal || existingLocal.length === 0) && latestDocumentsRef.current.length === 0) {
      const nowIso = new Date().toISOString();
      const welcomeDocId = `doc-local-${Date.now()}`;
      const starterDoc: JotDocument = {
        id: welcomeDocId,
        title: 'Welcome to Your Notes',
        author: 'My Computer',
        createdAt: nowIso,
        updatedAt: nowIso,
        tags: ['Getting Started'],
        workspaceId: workspacesRef.current[0]?.id || 'ws-default-my-workspace',
        blocks: [
          {
            id: `b-banner-${Date.now()}`,
            type: 'banner',
            bannerTitle: 'Welcome to Your Notes',
            bannerBadgeText: 'Saved on Your Computer',
            customSummary:
              'Write freely, work offline, and keep your notes right on your own computer.',
            bannerHeight: 'compact',
            bannerRadius: 'xl',
            bannerBorderStyle: 'solid',
            bannerBorderColor: '#10b981',
          },
          {
            id: `b-intro-${Date.now() + 1}`,
            type: 'paragraph',
            content:
              'Click **My Folder** in the top bar anytime to connect a folder on your computer, open files from your drive, or save a copy of your notes.',
          },
        ],
      };
      setDocuments([starterDoc]);
      setWorkspaces((prev) =>
        prev.map((w, idx) =>
          idx === 0 ? { ...w, documentIds: Array.from(new Set([welcomeDocId, ...(w.documentIds || [])])) } : w
        )
      );
      setCurrentDocId(welcomeDocId);
      setOpenTabDocIds([welcomeDocId]);
      saveDocsToLocalStorage([starterDoc], { immediate: true });
    }

    const inspected = await inspectExistingLocalVault();
    setLocalVaultDriver(inspected.driver);
    setLocalVaultPermission(inspected.permission);
    setLocalVaultBinding(inspected.binding);
    setLocalVaultDirName(inspected.directoryName || inspected.binding.directoryName || null);
    setLocalVaultDirPath(inspected.directoryPath || inspected.binding.directoryPath || null);
    if (inspected.permission === 'granted') {
      await hydrateFromConnectedLocalFolder();
    } else {
      setStorageActivity('browser-autosave', inspected.binding.lastActivity);
      // Browser storage is sufficient for guests. Folder linking is optional.
    }
  };

  const handleChooseLocalFolder = async () => {
    setLocalVaultBusy(true);
    setLocalVaultError(null);
    setStorageActivity('hydrating', 'Opening folder picker...');
    try {
      const picked = await pickLocalVaultFolder();
      if (!picked.ok) {
        if (!picked.canceled && picked.error) {
          setLocalVaultError(picked.error);
          setStorageActivity('error', picked.error);
        } else {
          const prev = getPersistedVaultBinding();
          setStorageActivity(localVaultPermission === 'granted' ? 'synced' : 'browser-autosave', prev.lastActivity);
        }
        return;
      }
      const folderName = picked.directoryName || 'Local Folder';
      setLocalVaultDriver(picked.driver);
      setLocalVaultPermission('granted');
      setLocalVaultDirName(folderName);
      setLocalVaultDirPath(picked.directoryPath || null);
      setLocalVaultBinding(getPersistedVaultBinding());
      localFolderHydratedRef.current = false;
      await hydrateFromConnectedLocalFolder(
        `Opening local workspace “${folderName}”...`,
        folderName,
        { createFolderWorkspace: true }
      );
      setToastMessage(
        isProCloudMode
          ? `Opened workspace “${folderName}” — mirroring locally to disk & syncing to Supabase Cloud.`
          : `Opened local workspace “${folderName}” — writing Markdown files directly to disk.`
      );
      setTimeout(() => setToastMessage(null), 4000);
    } catch (err: any) {
      const msg = err?.message || 'Unable to link the selected directory.';
      setLocalVaultError(msg);
      setStorageActivity('error', msg);
    } finally {
      setLocalVaultBusy(false);
    }
  };

  const handleImportLocalFolderFiles = async () => {
    setLocalVaultBusy(true);
    setLocalVaultError(null);
    setStorageActivity('hydrating', 'Reading folder files into Local Workspace...');
    try {
      const imported = await userDrive.importFolderFromComputer();
      if (!imported.ok) {
        if (!imported.canceled && imported.error) {
          setLocalVaultError(imported.error);
          setStorageActivity('error', imported.error);
        } else {
          setStorageActivity('browser-autosave', getPersistedVaultBinding().lastActivity);
        }
        return;
      }
      const folderName = imported.directoryName || 'Imported Folder';
      if (imported.documents.length === 0) {
        setToastMessage(`No .md or .txt notes found inside “${folderName}”.`);
        setTimeout(() => setToastMessage(null), 3200);
        setStorageActivity('browser-autosave', getPersistedVaultBinding().lastActivity);
        return;
      }

      const existingIds = new Set(latestDocumentsRef.current.map((d) => d.id));
      const docsToAdd = imported.documents.map((d) =>
        existingIds.has(d.id)
          ? { ...d, id: `doc-import-${Date.now()}-${Math.random().toString(36).slice(2, 6)}` }
          : d
      );

      // Open/create a workspace named after the opened local folder
      const { workspace, allWorkspaces, allDocs } = ensureWorkspaceForLocalFolder(
        folderName,
        docsToAdd,
        false
      );
      setDocuments(allDocs);
      setWorkspaces(allWorkspaces);
      saveDocsToLocalStorage(allDocs, { immediate: true });
      saveWorkspacesToLocalStorage(allWorkspaces);
      setSelectedWorkspaceId(workspace.id);

      const firstDoc = allDocs.find((d) => !d.isDeleted && d.workspaceId === workspace.id) || docsToAdd[0];
      if (firstDoc) {
        setCurrentDocId(firstDoc.id);
        setOpenTabDocIds((prev) => (prev.includes(firstDoc.id) ? prev : [firstDoc.id, ...prev]));
      }
      setLocalVaultDirName(folderName);
      const syncedNow = new Date().toISOString();
      setLocalVaultLastSyncedAt(syncedNow);
      const refreshedBinding = getPersistedVaultBinding();
      setLocalVaultBinding(refreshedBinding);
      setStorageActivity('browser-autosave', refreshedBinding.lastActivity);
      setToastMessage(
        `Opened workspace “${folderName}” with ${docsToAdd.length} imported note${docsToAdd.length === 1 ? '' : 's'}.`
      );
      setTimeout(() => setToastMessage(null), 3800);
    } finally {
      setLocalVaultBusy(false);
    }
  };

  const handleReconnectLocalFolder = async () => {
    setLocalVaultBusy(true);
    setLocalVaultError(null);
    setStorageActivity('hydrating', `Requesting permission for “${localVaultDirName || 'Local Folder'}”...`);
    try {
      const ok = await reconnectLocalVaultFolder();
      if (ok) {
        setLocalVaultPermission('granted');
        setLocalVaultBinding(getPersistedVaultBinding());
        localFolderHydratedRef.current = false;
        await hydrateFromConnectedLocalFolder(`Resuming “${localVaultDirName || 'Vault'}”...`);
        setToastMessage(`Reconnected to local folder "${localVaultDirName || 'Vault'}".`);
        setTimeout(() => setToastMessage(null), 3200);
      } else {
        const msg = 'Folder permission was not granted. Please pick your folder again.';
        setLocalVaultError(msg);
        setStorageActivity('needs-reconnect', msg);
      }
    } catch (err: any) {
      const msg = err?.message || 'Could not reconnect to the saved local folder.';
      setLocalVaultError(msg);
      setStorageActivity('error', msg);
    } finally {
      setLocalVaultBusy(false);
    }
  };

  const handleDisconnectLocalFolder = async () => {
    setLocalVaultBusy(true);
    try {
      await disconnectLocalVaultFolder();
      setLocalVaultPermission('unconfigured');
      setLocalVaultDirName(null);
      setLocalVaultDirPath(null);
      const nextBinding = getPersistedVaultBinding();
      setLocalVaultBinding(nextBinding);
      setStorageActivity('browser-autosave', nextBinding.lastActivity);
      localFolderHydratedRef.current = false;
      setToastMessage('Folder disconnected. Your notes are still saved safely on this device.');
      setTimeout(() => setToastMessage(null), 3200);
    } finally {
      setLocalVaultBusy(false);
    }
  };

  const handleRevealLocalFolder = async () => {
    await userDrive.openFolderInOs();
  };

  const handleReloadLocalFolderFromDisk = async () => {
    setLocalVaultBusy(true);
    setLocalVaultError(null);
    try {
      await hydrateFromConnectedLocalFolder('Reloading notes from computer folder...');
      setToastMessage('Refreshed notes from your computer folder.');
      setTimeout(() => setToastMessage(null), 2600);
    } finally {
      setLocalVaultBusy(false);
    }
  };

  const handleForceSyncLocalFolderNow = async () => {
    if (localVaultPermission === 'needs-reconnect' && localVaultDriver === 'fsa') {
      await handleReconnectLocalFolder();
      return;
    }

    setLocalVaultBusy(true);
    setLocalVaultError(null);
    const isLiveDiskFolder =
      localVaultPermission === 'granted' &&
      (localVaultDriver === 'electron' || localVaultDriver === 'fsa');
    const targetName =
      (isLiveDiskFolder ? localVaultDirName : null) ||
      localVaultBinding.targetLabel ||
      'Browser Local Vault';
    setStorageActivity(
      'syncing',
      isLiveDiskFolder
        ? `Syncing existing & new notes with “${targetName}”...`
        : `Saving all notes to Browser Local Vault...`
    );
    try {
      // Always flush localStorage first so nothing is ever lost
      saveWorkspacesToLocalStorage(workspacesRef.current);
      saveDocsToLocalStorage(latestDocumentsRef.current, { immediate: true });
      await waitForLocalVaultCommit();

      // If connected to a real disk folder, also pull any newly added external .md files before dumping new notes
      let nextWorkspaces = workspacesRef.current;
      let nextDocs = latestDocumentsRef.current;
      if (isLiveDiskFolder) {
        const diskScan = await loadVaultFromLocalFolder();
        if (diskScan.ok && diskScan.documents.length > 0) {
          const existingIds = new Set(nextDocs.map((d) => d.id));
          const existingTitles = new Set(
            nextDocs.filter((d) => !d.isDeleted).map((d) => d.title.trim().toLowerCase())
          );
          const brandNewDiskDocs = diskScan.documents.filter(
            (d) =>
              !d.isDeleted &&
              !existingIds.has(d.id) &&
              !existingTitles.has(d.title.trim().toLowerCase())
          );
          if (brandNewDiskDocs.length > 0) {
            const merged = ensureWorkspaceForLocalFolder(targetName, brandNewDiskDocs, false);
            nextWorkspaces = merged.allWorkspaces;
            nextDocs = merged.allDocs;
            setWorkspaces(nextWorkspaces);
            setDocuments(nextDocs);
            saveWorkspacesToLocalStorage(nextWorkspaces);
            saveDocsToLocalStorage(nextDocs, { immediate: true });
          }
        }
      }

      const res = await syncVaultToLocalFolder(nextWorkspaces, nextDocs, {
        forceFullSync: true,
      });
      if (!res.ok) {
        const msg = res.error || 'Could not save notes to local storage.';
        setLocalVaultError(msg);
        setStorageActivity('error', msg);
        return;
      }
      setLocalVaultLastSyncedAt(res.syncedAt);
      setLocalVaultError(null);
      const nextBinding = getPersistedVaultBinding();
      setLocalVaultBinding(nextBinding);
      setStorageActivity(
        isLiveDiskFolder
          ? localVaultDriver === 'electron'
            ? 'watching'
            : 'synced'
          : 'browser-autosave',
        isLiveDiskFolder
          ? `Synced ${res.writtenCount} note${res.writtenCount === 1 ? '' : 's'} with “${targetName}” (${res.durationMs}ms)`
          : `Saved ${res.writtenCount} note${res.writtenCount === 1 ? '' : 's'} to Browser Local Vault (${res.durationMs}ms)`
      );
      setToastMessage(
        isLiveDiskFolder
          ? `Synced ${res.writtenCount} note${res.writtenCount === 1 ? '' : 's'} with folder “${targetName}”.`
          : `Saved ${res.writtenCount} note${res.writtenCount === 1 ? '' : 's'} safely to Browser Local Vault.`
      );
      setTimeout(() => setToastMessage(null), 2800);
    } finally {
      setLocalVaultBusy(false);
    }
  };

  const handleOpenFileFromComputer = async () => {
    setLocalVaultBusy(true);
    setLocalVaultError(null);
    try {
      const picked = await userDrive.openFileFromComputer();
      if (!picked.ok) {
        if (!picked.canceled && picked.error) {
          setLocalVaultError(picked.error);
        }
        return;
      }
      const imported = importMarkdownToDocument(picked.content || '', picked.fileName || 'Opened Note.md');
      const targetWorkspaceId = selectedWorkspaceId || workspacesRef.current[0]?.id || 'ws-default-my-workspace';
      const newDoc: JotDocument = {
        ...imported,
        id: `doc-file-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        workspaceId: targetWorkspaceId,
        updatedAt: new Date().toISOString(),
      };
      const nextDocs = [newDoc, ...latestDocumentsRef.current];
      setDocuments(nextDocs);
      setWorkspaces((prev) =>
        prev.map((w) =>
          w.id === targetWorkspaceId
            ? { ...w, documentIds: Array.from(new Set([newDoc.id, ...(w.documentIds || [])])) }
            : w
        )
      );
      setCurrentDocId(newDoc.id);
      setOpenTabDocIds((prev) => (prev.includes(newDoc.id) ? prev : [...prev, newDoc.id]));
      saveDocsToLocalStorage(nextDocs, { immediate: true });
      setToastMessage(`Opened “${picked.fileName}” from your computer.`);
      setTimeout(() => setToastMessage(null), 3000);
    } finally {
      setLocalVaultBusy(false);
    }
  };

  const handleSaveCurrentNoteToComputer = async () => {
    const activeDoc =
      latestDocumentsRef.current.find((d) => d.id === currentDocId && !d.isDeleted) ||
      latestDocumentsRef.current.find((d) => !d.isDeleted);
    if (!activeDoc) {
      setLocalVaultError('Create or open a note first to save it to your computer.');
      return;
    }
    setLocalVaultBusy(true);
    setLocalVaultError(null);
    try {
      const markdown = exportDocumentToMarkdown(activeDoc);
      const saved = await userDrive.saveFileToComputer(`${activeDoc.title || 'Note'}.md`, markdown);
      if (!saved.ok) {
        if (!saved.canceled && saved.error) {
          setLocalVaultError(saved.error);
        }
        return;
      }
      setToastMessage(`Saved “${saved.fileName}” to your computer.`);
      setTimeout(() => setToastMessage(null), 3000);
    } finally {
      setLocalVaultBusy(false);
    }
  };

  const handleExportLocalVaultZip = async () => {
    try {
      const result = await exportVaultAsMarkdownZip(
        workspacesRef.current,
        latestDocumentsRef.current,
        localVaultDirName || 'JottingLabs-Vault'
      );
      setToastMessage(
        `Exported ${result.docCount} Markdown note${result.docCount === 1 ? '' : 's'} to ${result.filename}.`
      );
      setTimeout(() => setToastMessage(null), 3600);
    } catch (err: any) {
      setLocalVaultError(err?.message || 'Failed to export Markdown ZIP archive.');
    }
  };

  const handlePromptSignInFromGuest = () => {
    setLocalGuestModeEnabled(false);
    setIsLocalGuestMode(false);
    setAuthInitialMode('signup');
    setAuthTierHint('pro');
    setUnauthScreen('login');
  };

  useEffect(() => {
    return () => {
      if (localSaveMaxWaitTimerRef.current) {
        clearTimeout(localSaveMaxWaitTimerRef.current);
        localSaveMaxWaitTimerRef.current = null;
      }
    };
  }, []);

  // Flush pending local & cloud saves immediately on visibility hidden, pagehide, or beforeunload
  useEffect(() => {
    const handleFlushOnLeave = () => {
      flushLocalDocsNow();
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        if (cloudDocDebounceTimerRef.current) {
          clearTimeout(cloudDocDebounceTimerRef.current);
          cloudDocDebounceTimerRef.current = null;
        }
        if (cloudDocMaxWaitTimerRef.current) {
          clearTimeout(cloudDocMaxWaitTimerRef.current);
          cloudDocMaxWaitTimerRef.current = null;
        }
        void flushDirtyDocsToCloudRef.current?.();
      }
    };
    const handleBeforeUnload = () => {
      flushLocalDocsNow();
      if (cloudDocDebounceTimerRef.current) {
        clearTimeout(cloudDocDebounceTimerRef.current);
        cloudDocDebounceTimerRef.current = null;
      }
      if (cloudDocMaxWaitTimerRef.current) {
        clearTimeout(cloudDocMaxWaitTimerRef.current);
        cloudDocMaxWaitTimerRef.current = null;
      }
      void flushDirtyDocsToCloudRef.current?.();
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    window.addEventListener('pagehide', handleBeforeUnload);
    document.addEventListener('visibilitychange', handleFlushOnLeave);
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
      window.removeEventListener('pagehide', handleBeforeUnload);
      document.removeEventListener('visibilitychange', handleFlushOnLeave);
    };
  }, [flushLocalDocsNow]);

  useEffect(() => {
    const report = (event: Event) => {
      const { ok, ownerUid } = (event as CustomEvent<{ ok: boolean; ownerUid: string }>).detail;
      if (!ok && ownerUid === getActiveVaultCacheOwner()) {
        setSyncStatus('error');
        setToastMessage('Device storage is full or unavailable. Keep this tab open and export your notes.');
      }
    };
    window.addEventListener(LOCAL_VAULT_SAVE_EVENT, report);
    return () => window.removeEventListener(LOCAL_VAULT_SAVE_EVENT, report);
  }, []);

  useEffect(() => {
    const update = (event: Event) => {
      const { ownerUid, id, baseRevision, revision } = (event as CustomEvent<{ownerUid: string; id: string; baseRevision: number; revision: number}>).detail;
      if (ownerUid !== getActiveVaultCacheOwner()) return;
      const apply = (docs: JotDocument[]) => docs.map(d => d.id === id && (d.revision ?? 0) === baseRevision ? { ...d, revision } : d);
      latestDocumentsRef.current = apply(latestDocumentsRef.current);
      setDocuments(apply);
      saveDocsToLocalStorage(latestDocumentsRef.current, { immediate: true });
    };
    window.addEventListener(CLOUD_DOCUMENT_REVISION_EVENT, update);
    return () => window.removeEventListener(CLOUD_DOCUMENT_REVISION_EVENT, update);
  }, []);

  // Recover any uncommitted IndexedDB drafts/vault items (e.g., large pastes after localStorage quota limits)
  useEffect(() => {
    if (!user?.id && !isLocalGuestMode) return;
    let cancelled = false;
    (async () => {
      const ownerUid = user?.id || 'local-guest-vault';
      const { vaultDocs, drafts } = await loadTempMemoryRecoveryFromIndexedDB(ownerUid);
      if (cancelled || (vaultDocs.length === 0 && drafts.length === 0)) return;

      const draftById = new Map(drafts.map((d) => [d.docId, d]));
      const vaultById = new Map(vaultDocs.map((d) => [d.id, d]));

      let recoveredAnyDirty = false;
      setDocuments((prev) => {
        let changed = false;
        const nextMap = new Map(prev.map((d) => [d.id, d]));

        for (const [docId, draft] of draftById.entries()) {
          const existing = nextMap.get(docId);
          if (!existing) {
            nextMap.set(docId, draft.doc);
            dirtyDocIdsRef.current.add(docId);
            changed = true;
            recoveredAnyDirty = true;
          } else if (draft.localRev > getDocSyncedRevision(docId)) {
            const mergeRes = resolveSafeNonRegressiveDocumentMerge(draft.doc, existing, {
              isLocalDirty: true,
              localRev: draft.localRev,
            });
            if (mergeRes.preferLocal && getDocFingerprint(mergeRes.winner) !== getDocFingerprint(existing)) {
              nextMap.set(docId, mergeRes.winner);
              dirtyDocIdsRef.current.add(docId);
              changed = true;
              recoveredAnyDirty = true;
            }
          }
        }

        for (const [docId, idbDoc] of vaultById.entries()) {
          const existing = nextMap.get(docId);
          if (!existing) {
            nextMap.set(docId, idbDoc);
            changed = true;
          } else {
            const mergeRes = resolveSafeNonRegressiveDocumentMerge(idbDoc, existing, {
              isLocalDirty: dirtyDocIdsRef.current.has(docId),
            });
            if (mergeRes.preferLocal && getDocFingerprint(mergeRes.winner) !== getDocFingerprint(existing)) {
              nextMap.set(docId, mergeRes.winner);
              dirtyDocIdsRef.current.add(docId);
              changed = true;
              recoveredAnyDirty = true;
            }
          }
        }

        if (!changed) return prev;
        const recoveredList = Array.from(nextMap.values());
        latestDocumentsRef.current = recoveredList;
        return recoveredList;
      });

      if (recoveredAnyDirty) {
        scheduleCloudDocSync(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [user?.id, isLocalGuestMode]);

  const handleToggleTheme = toggleTheme;

  const [isMobileViewport, setIsMobileViewport] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  );

  // Panel Collapsing State (always start collapsed when opening the app)
  const [isLeftPanelOpen, setIsLeftPanelOpen] = useState<boolean>(false);
  const [leftPanelActiveTab, setLeftPanelActiveTab] = useState<LeftSidebarTab>('files');
  const getWorkspaceContextStorageKey = (uid: string) =>
    `jotting_workspace_context_v1_${uid || 'anon'}`;
  const getWorkspaceContextMetaStorageKey = (uid: string) =>
    `jotting_workspace_context_meta_v1_${uid || 'anon'}`;
  const readWorkspaceContextFromStorage = (uid: string): Record<string, string[]> => {
    if (!uid) return {};
    try {
      const raw = localStorage.getItem(getWorkspaceContextStorageKey(uid));
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
      const cleaned: Record<string, string[]> = {};
      for (const [wsId, list] of Object.entries(parsed)) {
        if (Array.isArray(list)) {
          cleaned[wsId] = Array.from(
            new Set(list.filter((id): id is string => typeof id === 'string' && id.trim().length > 0))
          );
        }
      }
      return cleaned;
    } catch {
      return {};
    }
  };
  const readWorkspaceContextMetaFromStorage = (uid: string): Record<string, number> => {
    if (!uid) return {};
    try {
      const raw = localStorage.getItem(getWorkspaceContextMetaStorageKey(uid));
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
      const cleaned: Record<string, number> = {};
      for (const [wsId, ts] of Object.entries(parsed)) {
        if (typeof ts === 'number' && Number.isFinite(ts) && ts > 0) {
          cleaned[wsId] = ts;
        }
      }
      return cleaned;
    } catch {
      return {};
    }
  };
  const writeWorkspaceContextToStorage = (
    uid: string,
    contextMap: Record<string, string[]>,
    metaMap: Record<string, number>
  ) => {
    if (!uid) return;
    try {
      localStorage.setItem(getWorkspaceContextStorageKey(uid), JSON.stringify(contextMap));
      localStorage.setItem(getWorkspaceContextMetaStorageKey(uid), JSON.stringify(metaMap));
    } catch {}
  };

  const bootContextUid = cachedBootUser?.id ? resolveSyncUserId(cachedBootUser.id) : '';
  const [workspaceContextByWs, setWorkspaceContextByWs] = useState<Record<string, string[]>>(() =>
    bootContextUid ? readWorkspaceContextFromStorage(bootContextUid) : {}
  );
  const workspaceContextByWsRef = useRef<Record<string, string[]>>(workspaceContextByWs);
  workspaceContextByWsRef.current = workspaceContextByWs;
  const workspaceContextUpdatedAtRef = useRef<Record<string, number>>(
    bootContextUid ? readWorkspaceContextMetaFromStorage(bootContextUid) : {}
  );
  const hydratedContextUidRef = useRef<string | null>(bootContextUid || null);
  const contextCloudSaveTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (!user?.id) {
      hydratedContextUidRef.current = null;
      return;
    }
    const uid = resolveSyncUserId(user.id);
    if (!uid) return;
    if (hydratedContextUidRef.current !== uid) {
      const storedMap = readWorkspaceContextFromStorage(uid);
      const storedMeta = readWorkspaceContextMetaFromStorage(uid);
      const currentMem = workspaceContextByWsRef.current;
      const { mergedMap, mergedMeta, localWonAny } = mergeWorkspaceContextStates(
        currentMem,
        workspaceContextUpdatedAtRef.current,
        storedMap,
        storedMeta
      );
      workspaceContextUpdatedAtRef.current = mergedMeta;
      workspaceContextByWsRef.current = mergedMap;
      hydratedContextUidRef.current = uid;
      setWorkspaceContextByWs(mergedMap);
      if (localWonAny) {
        writeWorkspaceContextToStorage(uid, mergedMap, mergedMeta);
      }
      return;
    }
    writeWorkspaceContextToStorage(uid, workspaceContextByWs, workspaceContextUpdatedAtRef.current);
  }, [workspaceContextByWs, user?.id, syncUserId]);

  const [isRightPanelOpen, setIsRightPanelOpen] = useState<boolean>(false);
  const [rightPanelActiveTab, setRightPanelActiveTab] = useState<string>('outline');
  const [isCodeRunnerMaximized, setIsCodeRunnerMaximized] = useState<boolean>(false);

  const handleUpdateWorkspaceContext = React.useCallback(
    (workspaceId: string, nextDocIds: string[]) => {
      const targetWsId = workspaceId || 'ws-default-my-workspace';
      const deduped: string[] = [];
      const seen = new Set<string>();
      for (const id of nextDocIds) {
        if (typeof id === 'string' && id.trim() && !seen.has(id)) {
          seen.add(id);
          deduped.push(id);
        }
      }
      const nowMs = Date.now();
      const nextMap: Record<string, string[]> = {
        ...workspaceContextByWsRef.current,
        [targetWsId]: deduped,
      };
      const nextMeta: Record<string, number> = {
        ...workspaceContextUpdatedAtRef.current,
        [targetWsId]: nowMs,
      };

      workspaceContextByWsRef.current = nextMap;
      workspaceContextUpdatedAtRef.current = nextMeta;
      setWorkspaceContextByWs(nextMap);

      const activeUid = resolveSyncUserId(userRef.current?.id);
      if (activeUid) {
        hydratedContextUidRef.current = activeUid;
        writeWorkspaceContextToStorage(activeUid, nextMap, nextMeta);
      }

      // Promptly persist context choice to cloud user_app_state so quick reloads never lose it
      if (canUseCloudStorage(activeUid)) {
        if (contextCloudSaveTimerRef.current !== null) {
          window.clearTimeout(contextCloudSaveTimerRef.current);
        }
        contextCloudSaveTimerRef.current = window.setTimeout(async () => {
          contextCloudSaveTimerRef.current = null;
          if (!canUseCloudStorage(activeUid)) return;
          const payload = buildCurrentAppStatePayload({
            uiState: {
              isLeftPanelOpen,
              isRightPanelOpen,
              isRulerVisible,
              showDetailedRuler,
              currentDocId: currentDocIdRef.current,
              openTabDocIds,
              workspaceContextByWs: workspaceContextByWsRef.current,
              workspaceContextUpdatedAtByWs: workspaceContextUpdatedAtRef.current,
            },
          });
          const fp = JSON.stringify(payload);
          if (isOffline || !navigator.onLine) {
            enqueueOfflineAction({
              type: 'SAVE_APP_STATE',
              userId: activeUid,
              entityId: activeUid,
              payload,
            });
            setOfflineQueueLength(getOfflineQueue().length);
            return;
          }
          const ok = await saveUserAppState(activeUid, payload);
          if (ok || isCloudTableMissing('user_app_state')) {
            lastSavedAppStateFpRef.current = fp;
            removeOfflineActionsByTargets([{ domain: 'app_state' }]);
            setOfflineQueueLength(getOfflineQueue().length);
          } else {
            enqueueOfflineAction({
              type: 'SAVE_APP_STATE',
              userId: activeUid,
              entityId: activeUid,
              payload,
            });
            setOfflineQueueLength(getOfflineQueue().length);
          }
        }, 200);
      }

      // If this workspace currently has an active Share Mode tree, keep Share Mode strictly synced to this context block
      if (isProCloudMode) {
        const liveActiveDocs = latestDocumentsRef.current.filter((d) => !d.isDeleted);
        const activeTreeDoc = liveActiveDocs.find(
          (d) => (d.workspaceId || workspaces[0]?.id) === targetWsId && isTreeShareActive(d)
        );
        if (activeTreeDoc) {
          void (async () => {
            const firstContextDoc = deduped
              .map((id) => liveActiveDocs.find((d) => d.id === id))
              .find((d): d is JotDocument => Boolean(d));

            const syncResult = firstContextDoc
              ? await publishDocumentForViewer(activeUid, firstContextDoc, {
                  scope: 'tree',
                  allDocs: liveActiveDocs,
                  contextDocIds: deduped,
                })
              : await unpublishDocumentShare(activeUid, activeTreeDoc, {
                  scope: 'tree',
                  allDocs: liveActiveDocs,
                });

            if (!syncResult) return;
            const updatedById = new Map(syncResult.updatedDocs.map((d) => [d.id, d]));
            const syncedSet = new Set(syncResult.syncedIds || []);
            syncResult.updatedDocs.forEach((d) => {
              const nextRev = bumpDocLocalRevision(d.id);
              saveTempDocDraft(d, activeUid, nextRev);
              if (syncedSet.has(d.id)) {
                markDocRevisionSyncedToCloud(d.id, nextRev);
                lastSavedContentRef.current[d.id] = getDocFingerprint(d);
                dirtyDocIdsRef.current.delete(d.id);
              } else {
                markLocalDirty(d.id);
                enqueueOfflineAction({ type: 'SAVE_DOC', userId: activeUid, entityId: d.id, docData: d });
              }
            });
            const nextSnapshot = latestDocumentsRef.current.map((d) => updatedById.get(d.id) || d);
            latestDocumentsRef.current = nextSnapshot;
            flushLocalDocsNow(nextSnapshot);
            setDocuments(nextSnapshot);
          })();
        }
      }
    },
    [
      isProCloudMode,
      isOffline,
      isLeftPanelOpen,
      isRightPanelOpen,
      isRulerVisible,
      showDetailedRuler,
      openTabDocIds,
      workspaces,
    ]
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(max-width: 767px)');
    const syncViewport = () => {
      const mobile = mq.matches;
      setIsMobileViewport(mobile);
      if (mobile) {
        setIsLeftPanelOpen(false);
        setIsRightPanelOpen(false);
      }
    };
    syncViewport();
    mq.addEventListener('change', syncViewport);
    return () => mq.removeEventListener('change', syncViewport);
  }, []);

  useEffect(() => {
    if (isMobileViewport) return;
    try {
      localStorage.setItem('jotting_left_sidebar_open', String(isLeftPanelOpen));
    } catch {
      // ignore storage errors
    }
  }, [isLeftPanelOpen, isMobileViewport]);

  useEffect(() => {
    if (isMobileViewport) return;
    try {
      localStorage.setItem('jotting_right_sidebar_open', String(isRightPanelOpen));
    } catch {
      // ignore storage errors
    }
  }, [isRightPanelOpen, isMobileViewport]);

  const [isSettingsModalOpen, setIsSettingsModalOpen] = useState(false);

  // Jotting Vault Global Settings State
  const [jottingSettings, setJottingSettings] = useState<JottingSettingsState>(() => {
    try {
      const saved = localStorage.getItem('jotting_settings_v1') || localStorage.getItem('obsidian_settings_v1');
      return saved ? JSON.parse(saved) : DEFAULT_SETTINGS;
    } catch {
      return DEFAULT_SETTINGS;
    }
  });

  const [editingMode, setEditingMode] = useState<'live' | 'source'>(() => {
    return jottingSettings?.defaultEditingMode || 'live';
  });

  useEffect(() => {
    if (jottingSettings?.defaultEditingMode) {
      setEditingMode(jottingSettings.defaultEditingMode);
    }
  }, [jottingSettings?.defaultEditingMode]);

  useEffect(() => {
    setJottingSettings((prev) => (prev.theme === theme ? prev : { ...prev, theme }));
  }, [theme]);

  const handleUpdateSettings = (updatedPartial: Partial<JottingSettingsState>) => {
    if (updatedPartial.theme === 'light' || updatedPartial.theme === 'dark') {
      setTheme(updatedPartial.theme);
    }
    setJottingSettings((prev) => {
      const next = { ...prev, ...updatedPartial };
      if (user?.id) {
        localStorage.setItem('jotting_settings_v1', JSON.stringify(next));
      }
      if (updatedPartial.defaultEditingMode) {
        setEditingMode(updatedPartial.defaultEditingMode);
      }
      return next;
    });
  };

  // Sources selection for Context view (Left Panel)
  const [attachments, setAttachments] = useState<Attachment[]>(() => getAttachmentsFromLocalStorage());
  const [selectedSourceIds, setSelectedSourceIds] = useState<string[]>(() => getSelectedSourcesFromLocalStorage());
  useEffect(() => {
    if (!user?.id) return;
    saveAttachmentsToLocalStorage(attachments);
  }, [attachments, user?.id]);
  useEffect(() => {
    if (!user?.id) return;
    saveSelectedSourcesToLocalStorage(selectedSourceIds);
  }, [selectedSourceIds, user?.id]);

  // Studio Notes & Comments (Right Panel, persisted locally + synced to Supabase)
  const [notesComments, setNotesComments] = useState<NoteComment[]>(() => getCommentsFromLocalStorage());
  const commentsRef = useRef<NoteComment[]>(notesComments);
  commentsRef.current = notesComments;
  useEffect(() => {
    if (!user?.id) return;
    saveCommentsToLocalStorage(notesComments);
  }, [notesComments, user?.id]);
  const [activeStudioTool, setActiveStudioTool] = useState<string | null>('colab');

  // Flashcards state (persisted locally + synced to Supabase)
  const [flashcards, setFlashcards] = useState<Flashcard[]>(() => {
    const saved = getFlashcardsFromLocalStorage();
    if (saved && saved.length > 0) return saved;
    return [
      {
        id: 'fc1',
        front: 'What is the setup time constraint formula for synchronous logic?',
        back: 't_clk >= t_cq + t_comb + t_setup. Total clock period must accommodate clock-to-Q delay, logic propagation, and register setup time.',
        question: 'What is the setup time constraint formula for synchronous logic?',
        answer: 't_clk >= t_cq + t_comb + t_setup. Total clock period must accommodate clock-to-Q delay, logic propagation, and register setup time.',
        topic: 'Digital Logic',
        category: 'Digital Logic',
        difficulty: 'Medium',
      },
      {
        id: 'fc2',
        front: 'What is the characteristic impedance of a lossless transmission line?',
        back: 'Z_0 = sqrt(L / C). For standard PCB microstrips, this is targeted at 50 Ohms.',
        question: 'What is the characteristic impedance of a lossless transmission line?',
        answer: 'Z_0 = sqrt(L / C). For standard PCB microstrips, this is targeted at 50 Ohms.',
        topic: 'RF / Circuits',
        category: 'RF / Circuits',
        difficulty: 'Easy',
      },
      {
        id: 'fc3',
        front: 'How do local .md files stay synced with rich metadata inside the Local Vault?',
        back: 'Each document writes portable Markdown with YAML frontmatter while structured layout, comments, and banners live in the lossless .jottinglabs/ sidecar.',
        question: 'How do local .md files stay synced with rich metadata inside the Local Vault?',
        answer: 'Each document writes portable Markdown with YAML frontmatter while structured layout, comments, and banners live in the lossless .jottinglabs/ sidecar.',
        topic: 'Local Vault',
        category: 'Architecture',
        difficulty: 'Easy',
      },
      {
        id: 'fc4',
        front: 'Why does the SM-2 algorithm scale interval factors by easeFactor after each successful recall?',
        back: 'Easier concepts steadily space out to prevent over-reviewing, whereas low-confidence ratings shrink easeFactor so difficult cards reappear sooner.',
        question: 'Why does the SM-2 algorithm scale interval factors by easeFactor after each successful recall?',
        answer: 'Easier concepts steadily space out to prevent over-reviewing, whereas low-confidence ratings shrink easeFactor so difficult cards reappear sooner.',
        topic: 'Memory Systems',
        category: 'Learning Science',
        difficulty: 'Hard',
      },
      {
        id: 'fc5',
        front: 'What causes metastability in flip-flop synchronizer chains and how is MTBF improved?',
        back: 'Violating setup/hold windows forces a latch near its threshold voltage. Adding 2+ cascaded synchronizer stages raises Mean Time Between Failures exponentially.',
        question: 'What causes metastability in flip-flop synchronizer chains and how is MTBF improved?',
        answer: 'Violating setup/hold windows forces a latch near its threshold voltage. Adding 2+ cascaded synchronizer stages raises Mean Time Between Failures exponentially.',
        topic: 'Digital Logic',
        category: 'Hardware',
        difficulty: 'Hard',
      },
    ];
  });
  useEffect(() => {
    if (!user?.id) return;
    saveFlashcardsToLocalStorage(flashcards);
  }, [flashcards, user?.id]);
  const [isGeneratingFlashcards, setIsGeneratingFlashcards] = useState(false);

  const lastSavedContentRef = useRef<Record<string, string>>({});
  const localDirtyDocAtRef = useRef<Record<string, number>>({});
  const dirtyDocIdsRef = useRef<Set<string>>(getPendingDirtyDocIds());
  const lastSavedWorkspaceRef = useRef<Record<string, string>>({});
  const lastSavedAppStateFpRef = useRef<string>('');
  const isApplyingRemoteAppStateRef = useRef<boolean>(false);
  const reconciledUserRef = useRef<string | null>(null);
  const isReconcilingRef = useRef<boolean>(false);
  const docFingerprintCacheRef = useRef<WeakMap<JotDocument, string>>(new WeakMap());
  const workspaceFingerprintCacheRef = useRef<WeakMap<Workspace, string>>(new WeakMap());
  const docByteSizeCacheRef = useRef<WeakMap<JotDocument, number>>(new WeakMap());
  const cloudDocDebounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cloudDocMaxWaitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cloudRetryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isCloudDocFlushInFlightRef = useRef<boolean>(false);
  const pendingCloudDocFlushRef = useRef<boolean>(false);
  const flushDirtyDocsToCloudRef = useRef<(() => Promise<void>) | null>(null);
  const docSyncBroadcastChannelRef = useRef<BroadcastChannel | null>(null);
  const docLiveSupaChannelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const activePeerCountRef = useRef<number>(0);
  const lastReconcileAtRef = useRef<number>(0);

  // Reference File Viewer State (Right Floating Sidebar & Expanded Tabs)
  const [floatingRefFile, setFloatingRefFile] = useState<FileTreeNode | null>(null);
  const [referenceTabsById, setReferenceTabsById] = useState<Record<string, FileTreeNode>>({});
  const referenceTabsByIdRef = useRef<Record<string, FileTreeNode>>({});
  referenceTabsByIdRef.current = referenceTabsById;

  const markLocalDirty = (docId?: string) => {
    if (isValidPersistentDocId(docId)) {
      localDirtyDocAtRef.current[docId] = Date.now();
      dirtyDocIdsRef.current.add(docId);
    }
  };

  const emitRealtimeDocSync = React.useCallback(
    (docsToEmit: JotDocument[], yjsDeltasByDocId?: Record<string, string>) => {
      const ownerUid = resolveSyncUserId(userRef.current?.id);
      if (!ownerUid || docsToEmit.length === 0) return;
      const lightweightDocs = docsToEmit.map((doc) =>
        doc.versionHistory && doc.versionHistory.length > 0
          ? { ...doc, versionHistory: undefined }
          : doc
      );
      const payload = {
        type: 'doc_mutation',
        origin: CLIENT_INSTANCE_ID,
        userId: ownerUid,
        docs: lightweightDocs,
        emittedAt: Date.now(),
      };
      // Instant same-browser multi-tab sync via native BroadcastChannel (0 Supabase egress)
      try {
        docSyncBroadcastChannelRef.current?.postMessage(payload);
      } catch {}

      const canBroadcastToPeers = shouldSendSupabaseRealtimeBroadcast({
        activePeerCount: activePeerCountRef.current,
        isAuthenticated: isAuthenticatedSyncUser(ownerUid),
        isOnline: navigator.onLine,
      });

      const yjsEntries = yjsDeltasByDocId
        ? Object.entries(yjsDeltasByDocId).filter(([, updateB64]) => Boolean(updateB64))
        : [];

      // Only send over Supabase Realtime when another device/collaborator is actually connected.
      // When Yjs binary deltas exist, send ONLY the compact deltas instead of full JSON documents.
      if (canBroadcastToPeers && yjsEntries.length === 0) {
        try {
          docLiveSupaChannelRef.current?.send({
            type: 'broadcast',
            event: 'doc_mutation',
            payload,
          });
        } catch {}
      }

      for (const [docId, updateB64] of yjsEntries) {
        const yjsPacket = {
          type: 'yjs_update',
          origin: CLIENT_INSTANCE_ID,
          userId: ownerUid,
          docId,
          updateB64,
          emittedAt: Date.now(),
        };
        try {
          docSyncBroadcastChannelRef.current?.postMessage(yjsPacket);
        } catch {}
        if (canBroadcastToPeers) {
          try {
            docLiveSupaChannelRef.current?.send({
              type: 'broadcast',
              event: 'yjs_update',
              payload: yjsPacket,
            });
          } catch {}
        }
      }
    },
    []
  );

  const handleFlushLocalSave = React.useCallback(() => {
    flushLocalDocsNow(latestDocumentsRef.current);
    if (cloudDocDebounceTimerRef.current) {
      clearTimeout(cloudDocDebounceTimerRef.current);
      cloudDocDebounceTimerRef.current = null;
    }
    if (cloudDocMaxWaitTimerRef.current) {
      clearTimeout(cloudDocMaxWaitTimerRef.current);
      cloudDocMaxWaitTimerRef.current = null;
    }
    if (userRef.current && navigator.onLine) {
      void flushDirtyDocsToCloudRef.current?.();
    }
  }, [flushLocalDocsNow]);

  const scheduleCloudDocSync = React.useCallback((immediate = false) => {
    const activeUser = userRef.current;
    if (!activeUser) return;
    if (!navigator.onLine) {
      setSyncStatus('offline');
      return;
    }
    setSyncStatus((prev) => (prev === 'saving' ? prev : 'saving'));

    if (cloudRetryTimerRef.current) {
      clearTimeout(cloudRetryTimerRef.current);
      cloudRetryTimerRef.current = null;
    }

    if (immediate) {
      if (cloudDocDebounceTimerRef.current) {
        clearTimeout(cloudDocDebounceTimerRef.current);
        cloudDocDebounceTimerRef.current = null;
      }
      if (cloudDocMaxWaitTimerRef.current) {
        clearTimeout(cloudDocMaxWaitTimerRef.current);
        cloudDocMaxWaitTimerRef.current = null;
      }
      window.setTimeout(() => {
        void flushDirtyDocsToCloudRef.current?.();
      }, 0);
      return;
    }

    if (cloudDocDebounceTimerRef.current) {
      clearTimeout(cloudDocDebounceTimerRef.current);
    }
    cloudDocDebounceTimerRef.current = setTimeout(() => {
      cloudDocDebounceTimerRef.current = null;
      if (cloudDocMaxWaitTimerRef.current) {
        clearTimeout(cloudDocMaxWaitTimerRef.current);
        cloudDocMaxWaitTimerRef.current = null;
      }
      void flushDirtyDocsToCloudRef.current?.();
    }, CLOUD_DOC_AUTOSAVE_DEBOUNCE_MS);

    // Guarantee cloud sync periodically during uninterrupted rapid typing without spamming Postgres
    if (!cloudDocMaxWaitTimerRef.current) {
      cloudDocMaxWaitTimerRef.current = setTimeout(() => {
        cloudDocMaxWaitTimerRef.current = null;
        if (cloudDocDebounceTimerRef.current) {
          clearTimeout(cloudDocDebounceTimerRef.current);
          cloudDocDebounceTimerRef.current = null;
        }
        void flushDirtyDocsToCloudRef.current?.();
      }, CLOUD_DOC_AUTOSAVE_MAX_WAIT_MS);
    }
  }, []);

  const currentDocIdRef = useRef<string>(currentDocId);
  currentDocIdRef.current = currentDocId;

  const commitDocumentMutation = React.useCallback(
    (
      targetDocId: string | undefined,
      updater: (doc: JotDocument) => JotDocument | null,
      options?: { flushNow?: boolean; touchTimestamp?: boolean; skipYjsSync?: boolean }
    ): JotDocument | null => {
      const resolvedDocId = targetDocId || currentDocIdRef.current;
      if (!isValidPersistentDocId(resolvedDocId)) return null;

      const baseDoc = latestDocumentsRef.current.find((d) => d.id === resolvedDocId);
      if (!baseDoc) return null;

      const candidate = updater(baseDoc);
      if (!candidate || candidate === baseDoc) return baseDoc;

      const touchTs = options?.touchTimestamp !== false;
      const stampedCandidate: JotDocument = touchTs
        ? { ...candidate, updatedAt: new Date().toISOString(), updatedBy: CLIENT_INSTANCE_ID }
        : candidate;

      const validation = validateAndSanitizeDocument(stampedCandidate);
      if (!validation.valid || !validation.value) {
        const errMsg = validation.errors.join('; ') || 'Invalid document state';
        console.warn('[DataIntegrity] Blocked invalid document mutation:', errMsg);
        setToastMessage(`Data check prevented invalid edit: ${errMsg}`);
        setTimeout(() => setToastMessage(null), 3500);
        return null;
      }

      const cleanDoc = validation.value;
      const ownerUid = resolveSyncUserId(userRef.current?.id);
      const nextRev = bumpDocLocalRevision(resolvedDocId);
      markLocalDirty(resolvedDocId);

      // Compute compact Yjs CRDT character-level delta for collaborative merge
      let yjsDeltas: Record<string, string> | undefined;
      if (!options?.skipYjsSync && ownerUid) {
        const deltaBytes = syncLocalDocToYjs(ownerUid, cleanDoc, 'local');
        if (deltaBytes && deltaBytes.length > 0) {
          yjsDeltas = { [cleanDoc.id]: encodeYjsUpdateBase64(deltaBytes) };
        }
      }

      // 1. Synchronous RAM temp memory + coalesced durable draft journal / IndexedDB
      saveTempDocDraft(cleanDoc, ownerUid, nextRev, { skipValidation: true });

      // 2. Keep latestDocumentsRef synchronously accurate for consecutive calls in the same tick
      const nextSnapshot = latestDocumentsRef.current.map((d) =>
        d.id === resolvedDocId ? cleanDoc : d
      );
      latestDocumentsRef.current = nextSnapshot;

      if (options?.flushNow) {
        flushLocalDocsNow(nextSnapshot);
      }

      setDocuments((prev) =>
        prev.map((d) => (d.id === resolvedDocId ? cleanDoc : d))
      );

      // Broadcast instantaneously to sibling browser tabs & connected devices
      emitRealtimeDocSync([cleanDoc], yjsDeltas);

      // 3. Coalesced non-blocking Supabase sync with max-wait guarantee
      scheduleCloudDocSync(Boolean(options?.flushNow));
      return cleanDoc;
    },
    [flushLocalDocsNow, scheduleCloudDocSync, emitRealtimeDocSync]
  );

  const commitNewDocuments = React.useCallback(
    (
      newDocs: JotDocument[],
      options?: { prepend?: boolean; flushNow?: boolean }
    ): JotDocument[] => {
      const validatedDocs = newDocs
        .map((d) => validateAndSanitizeDocument(d, { allowEmptyIdFallback: true }).value)
        .filter((d): d is JotDocument => Boolean(d));
      if (validatedDocs.length === 0) return [];

      const ownerUid = resolveSyncUserId(userRef.current?.id);
      const validatedById = new Map(validatedDocs.map((d) => [d.id, d]));

      for (const doc of validatedDocs) {
        const nextRev = bumpDocLocalRevision(doc.id);
        markLocalDirty(doc.id);
        saveTempDocDraft(doc, ownerUid, nextRev, { skipValidation: true });
      }

      const prevList = latestDocumentsRef.current;
      const filteredPrev = prevList.filter((d) => !validatedById.has(d.id));
      const nextSnapshot =
        options?.prepend !== false
          ? [...validatedDocs, ...filteredPrev]
          : [...filteredPrev, ...validatedDocs];
      latestDocumentsRef.current = nextSnapshot;

      if (options?.flushNow) {
        flushLocalDocsNow(nextSnapshot);
      }

      setDocuments((prev) => {
        const filtered = prev.filter((d) => !validatedById.has(d.id));
        return options?.prepend !== false
          ? [...validatedDocs, ...filtered]
          : [...filtered, ...validatedDocs];
      });

      emitRealtimeDocSync(validatedDocs);
      scheduleCloudDocSync(Boolean(options?.flushNow));
      return validatedDocs;
    },
    [flushLocalDocsNow, scheduleCloudDocSync, emitRealtimeDocSync]
  );

  const getDocFingerprint = (doc: JotDocument) => {
    if (!doc) return '';
    const cached = docFingerprintCacheRef.current.get(doc);
    if (cached !== undefined) return cached;
    const fp = `${doc.id}::${doc.title || ''}::${(doc.tags || []).join(',')}::${doc.workspaceId || ''}::${doc.isPublic ? '1' : '0'}::${doc.shareSlug || ''}::${doc.shareScope || ''}::${doc.shareExpiresAt || ''}::${doc.fileShareExpiresAt || ''}::${doc.treeShareSlug || ''}::${doc.treeShareExpiresAt || ''}::${doc.treeRootDocId || ''}::${doc.isDeleted ? '1' : '0'}::${doc.deletedAt || ''}::${doc.deletedFromWorkspaceId || ''}::${JSON.stringify(doc.properties || [])}::${JSON.stringify(doc.blocks || [])}::${JSON.stringify(doc.notepads || [])}`;
    docFingerprintCacheRef.current.set(doc, fp);
    return fp;
  };

  const getWorkspaceFingerprint = (ws: Workspace) => {
    if (!ws) return '';
    const cached = workspaceFingerprintCacheRef.current.get(ws);
    if (cached !== undefined) return cached;
    const fp = `${ws.id}::${ws.name || ''}::${ws.description || ''}::${ws.icon || ''}::${ws.color || ''}::${(ws.documentIds || []).join(',')}::${JSON.stringify(ws.course || null)}::${JSON.stringify(ws.chatMessages || [])}::${JSON.stringify(ws.notepads || [])}`;
    workspaceFingerprintCacheRef.current.set(ws, fp);
    return fp;
  };

  const buildCurrentAppStatePayload = (overrides?: Partial<UserAppStatePayload>): UserAppStatePayload => ({
    settings: preservedLegalVerificationsRef.current
      ? ({ ...jottingSettings, legalVerifications: preservedLegalVerificationsRef.current } as any)
      : jottingSettings,
    theme,
    userPlan,
    editingMode,
    uiState: {
      isLeftPanelOpen,
      isRightPanelOpen,
      isRulerVisible,
      showDetailedRuler,
      currentDocId,
      openTabDocIds,
      workspaceContextByWs: workspaceContextByWsRef.current,
      workspaceContextUpdatedAtByWs: workspaceContextUpdatedAtRef.current,
    },
    bookmarkedDocIds,
    customTemplates,
    customPlugins: getCustomPluginsFromLocalStorage(),
    enabledPluginIds: getEnabledPluginsFromLocalStorage(),
    attachments,
    selectedSourceIds,
    quickLinks,
    flashcards,
    ...overrides,
  });

  const applyRemoteAppState = (remoteState: UserAppStatePayload) => {
    isApplyingRemoteAppStateRef.current = true;
    let localContextWon = false;
    let resolvedMergedContext = workspaceContextByWsRef.current;
    let resolvedMergedMeta = workspaceContextUpdatedAtRef.current;
    try {
      const remoteLegalVerifications = (remoteState.settings as any)?.legalVerifications;
      if (remoteLegalVerifications && typeof remoteLegalVerifications === 'object') {
        preservedLegalVerificationsRef.current = {
          ...(preservedLegalVerificationsRef.current || {}),
          ...remoteLegalVerifications,
        };
      }
      if (remoteState.settings && Object.keys(remoteState.settings).length > 0) {
        setJottingSettings((prev) => {
          const { legalVerifications: _ignoredLegal, ...cleanRemoteSettings } = remoteState.settings as any;
          const resolvedTheme =
            cleanRemoteSettings.theme === 'light' || cleanRemoteSettings.theme === 'dark'
              ? cleanRemoteSettings.theme
              : prev.theme || theme;
          const merged = { ...prev, ...cleanRemoteSettings, theme: resolvedTheme };
          try {
            localStorage.setItem('jotting_settings_v1', JSON.stringify(merged));
          } catch {}
          return merged;
        });
      }
      if (
        remoteState.userPlan === 'free' ||
        remoteState.userPlan === 'pro' ||
        remoteState.userPlan === 'team' ||
        remoteState.userPlan === 'developer'
      ) {
        const isDev = isDeveloperAccount(user?.email);
        const isProGranted = isProGrantedAccount(user?.email);
        const effectiveRemotePlan: PlanTier = isDev
          ? remoteState.userPlan
          : isProGranted
          ? 'pro'
          : 'free';
        setUserPlan(effectiveRemotePlan);
        try {
          localStorage.setItem('jot_user_plan', effectiveRemotePlan);
        } catch {}
      }
      if (remoteState.editingMode === 'live' || remoteState.editingMode === 'source') {
        setEditingMode(remoteState.editingMode);
      }
      if (remoteState.uiState && !isOnboardingTourOpenRef.current) {
        if (typeof remoteState.uiState.isRulerVisible === 'boolean') {
          setIsRulerVisible(remoteState.uiState.isRulerVisible);
        }
        if (typeof remoteState.uiState.showDetailedRuler === 'boolean') {
          setShowDetailedRuler(remoteState.uiState.showDetailedRuler);
        }
        const remoteCtxRaw =
          remoteState.uiState.workspaceContextByWs &&
          typeof remoteState.uiState.workspaceContextByWs === 'object' &&
          !Array.isArray(remoteState.uiState.workspaceContextByWs)
            ? remoteState.uiState.workspaceContextByWs
            : {};
        const remoteMetaRaw =
          remoteState.uiState.workspaceContextUpdatedAtByWs &&
          typeof remoteState.uiState.workspaceContextUpdatedAtByWs === 'object' &&
          !Array.isArray(remoteState.uiState.workspaceContextUpdatedAtByWs)
            ? remoteState.uiState.workspaceContextUpdatedAtByWs
            : {};
        const activeUid = resolveSyncUserId(userRef.current?.id) || syncUserId;
        const storedLocal = readWorkspaceContextFromStorage(activeUid);
        const storedLocalMeta = readWorkspaceContextMetaFromStorage(activeUid);
        const localBase = mergeWorkspaceContextStates(
          workspaceContextByWsRef.current,
          workspaceContextUpdatedAtRef.current,
          storedLocal,
          storedLocalMeta
        );
        const mergedResult = mergeWorkspaceContextStates(
          localBase.mergedMap,
          localBase.mergedMeta,
          remoteCtxRaw,
          remoteMetaRaw
        );
        resolvedMergedContext = mergedResult.mergedMap;
        resolvedMergedMeta = mergedResult.mergedMeta;
        localContextWon = mergedResult.localWonAny;
        workspaceContextUpdatedAtRef.current = resolvedMergedMeta;
        workspaceContextByWsRef.current = resolvedMergedContext;
        if (activeUid) {
          hydratedContextUidRef.current = activeUid;
          writeWorkspaceContextToStorage(activeUid, resolvedMergedContext, resolvedMergedMeta);
        }
        setWorkspaceContextByWs(resolvedMergedContext);
      }
      if (Array.isArray(remoteState.bookmarkedDocIds)) {
        setBookmarkedDocIds(remoteState.bookmarkedDocIds);
        saveBookmarksToLocalStorage(remoteState.bookmarkedDocIds);
      }
      if (Array.isArray(remoteState.customTemplates)) {
        setCustomTemplates(remoteState.customTemplates);
        saveCustomTemplatesToLocalStorage(remoteState.customTemplates);
      }
      if (Array.isArray(remoteState.customPlugins)) {
        saveCustomPluginsToLocalStorage(remoteState.customPlugins);
      }
      if (Array.isArray(remoteState.enabledPluginIds)) {
        saveEnabledPluginsToLocalStorage(remoteState.enabledPluginIds);
      }
      if (Array.isArray(remoteState.attachments)) {
        setAttachments(remoteState.attachments);
        saveAttachmentsToLocalStorage(remoteState.attachments);
      }
      if (Array.isArray(remoteState.selectedSourceIds)) {
        setSelectedSourceIds(remoteState.selectedSourceIds);
        saveSelectedSourcesToLocalStorage(remoteState.selectedSourceIds);
      }
      if (Array.isArray(remoteState.quickLinks) && remoteState.quickLinks.length > 0) {
        setQuickLinks(remoteState.quickLinks);
        saveQuickLinksToLocalStorage(remoteState.quickLinks);
      }
      if (Array.isArray(remoteState.flashcards) && remoteState.flashcards.length > 0) {
        setFlashcards(remoteState.flashcards);
        saveFlashcardsToLocalStorage(remoteState.flashcards);
      }
      const fpSettings =
        remoteState.settings && Object.keys(remoteState.settings).length > 0
          ? { ...jottingSettings, ...(remoteState.settings as any) }
          : {
              ...jottingSettings,
              ...(preservedLegalVerificationsRef.current
                ? { legalVerifications: preservedLegalVerificationsRef.current }
                : {}),
            };
      lastSavedAppStateFpRef.current = localContextWon
        ? ''
        : JSON.stringify({
            settings: fpSettings,
            theme: remoteState.theme || theme,
            userPlan: remoteState.userPlan || userPlan,
            editingMode: remoteState.editingMode || editingMode,
            uiState: {
              isLeftPanelOpen,
              isRightPanelOpen,
              isRulerVisible: remoteState.uiState?.isRulerVisible ?? isRulerVisible,
              showDetailedRuler: remoteState.uiState?.showDetailedRuler ?? showDetailedRuler,
              currentDocId,
              openTabDocIds,
              workspaceContextByWs: resolvedMergedContext,
              workspaceContextUpdatedAtByWs: resolvedMergedMeta,
            },
            bookmarkedDocIds: remoteState.bookmarkedDocIds ?? bookmarkedDocIds,
            customTemplates: remoteState.customTemplates ?? customTemplates,
            customPlugins: remoteState.customPlugins ?? getCustomPluginsFromLocalStorage(),
            enabledPluginIds: remoteState.enabledPluginIds ?? getEnabledPluginsFromLocalStorage(),
            attachments: remoteState.attachments ?? attachments,
            selectedSourceIds: remoteState.selectedSourceIds ?? selectedSourceIds,
            quickLinks: (remoteState.quickLinks && remoteState.quickLinks.length > 0) ? remoteState.quickLinks : quickLinks,
            flashcards: (remoteState.flashcards && remoteState.flashcards.length > 0) ? remoteState.flashcards : flashcards,
          });
    } finally {
      window.setTimeout(() => {
        isApplyingRemoteAppStateRef.current = false;
      }, 250);
    }
  };

  const resetInMemoryWorkspaceState = () => {
    const defaultWs: Workspace = {
      id: 'ws-default-my-workspace',
      name: 'My Workspace',
      description: 'Primary master folder for study modules and course generator',
      documentIds: [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    lastSavedContentRef.current = {};
    lastSavedWorkspaceRef.current = {};
    lastSavedAppStateFpRef.current = '';
    preservedLegalVerificationsRef.current = null;
    reconciledUserRef.current = null;
    setDocuments([]);
    latestDocumentsRef.current = [];
    setWorkspaces([defaultWs]);
    setSelectedWorkspaceId('');
    try {
      localStorage.removeItem('jotting_selected_workspace_id');
      localStorage.removeItem(LAST_SESSION_STORAGE_KEY);
      localStorage.removeItem(WORKSPACE_TABS_STORAGE_KEY);
    } catch {}
    workspaceTabsRef.current = {};
    setWorkspaceContextByWs({});
    setLeftPanelActiveTab('files');
    setNotesComments([]);
    setAttachments([]);
    setSelectedSourceIds([]);
    setCurrentDocId('');
    setOpenTabDocIds([]);
    setFloatingRefFile(null);
    setReferenceTabsById({});
    setActiveCollaborators([]);
    void clearUserYjsSnapshots();
  };

  const hydrateDeviceVault = () => {
    const docs = getDocsFromLocalStorage();
    const spaces = getWorkspacesFromLocalStorage();
    latestDocumentsRef.current = docs;
    setDocuments(docs);
    const nextSpaces = spaces.length ? spaces : [{ id: 'ws-default-my-workspace', name: 'My Workspace', description: 'Local workspace', documentIds: [], createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() }];
    workspacesRef.current = nextSpaces;
    setWorkspaces(nextSpaces);
    setCurrentDocId('');
    setOpenTabDocIds([]);
    setNotesComments(getCommentsFromLocalStorage());
    setAttachments(getAttachmentsFromLocalStorage());
    setSelectedSourceIds(getSelectedSourcesFromLocalStorage());
    setQuickLinks(getQuickLinksFromLocalStorage());
    setFlashcards(getFlashcardsFromLocalStorage());
  };

  const reconcileAllWithSupabase = async (explicitUser?: UnisonUser | null) => {
    const targetUser = explicitUser ?? user;
    const isTargetProCloud = Boolean(targetUser && canUseCloudStorage(targetUser.id));
    // Free-plan accounts store notes in Local Folder Mode, not Supabase DB.
    if (!isTargetProCloud) return;
    const activeUid = resolveSyncUserId(targetUser?.id);
    if (!canUseCloudStorage(activeUid)) return;
    if (isReconcilingRef.current) return;
    isReconcilingRef.current = true;
    const reconcileStartedAt = Date.now();
    try {
      const { switchedOwner } = await setActiveVaultCacheOwner(activeUid);
      if (switchedOwner) {
        lastSavedContentRef.current = {};
        lastSavedWorkspaceRef.current = {};
        lastSavedAppStateFpRef.current = '';
        hydratedContextUidRef.current = activeUid;
        workspaceContextUpdatedAtRef.current = readWorkspaceContextMetaFromStorage(activeUid);
        const loadedCtx = readWorkspaceContextFromStorage(activeUid);
        workspaceContextByWsRef.current = loadedCtx;
        setWorkspaceContextByWs(loadedCtx);
      }

      await ensureDefaultSyncUserProfile(explicitUser ?? user ?? null);

      // 1. Flush any queued offline mutations first so newer offline edits win cleanly
      if (checkIsOnline()) {
        const flushed = await flushOfflineSyncQueue(activeUid);
        setOfflineQueueLength(flushed.remaining.length);
      }

      const localDocsForReconcile = switchedOwner ? [] : documentsRef.current;
      const localWsForReconcile = switchedOwner ? [] : workspacesRef.current;
      const localCommentsForReconcile = switchedOwner ? [] : commentsRef.current;

      // 2-5. Reconcile Jottings, Workspaces, Comments & App State in parallel
      const wsResult = await reconcileWorkspacesWithSupabase(activeUid, localWsForReconcile);
      const [docResult, mergedComments, remoteAppState] = await Promise.all([
        wsResult.remoteFetchOk ? reconcileNotebooksWithSupabase(activeUid, localDocsForReconcile, {
          dirtyDocIds: dirtyDocIdsRef.current,
        }) : Promise.resolve({ docs: localDocsForReconcile, confirmedSyncedIds: new Set<string>(), remoteFetchOk: false }),
        reconcileCommentsWithSupabase(activeUid, localCommentsForReconcile),
        fetchUserAppState(activeUid),
      ]);

      const baseDocs = docResult.docs;
      const liveDocs = switchedOwner ? [] : latestDocumentsRef.current;
      const liveById = new Map(liveDocs.map((d) => [d.id, d]));
      const overriddenByLive = new Set<string>();

      const nextDocs = baseDocs.map((remoteDoc) => {
        const sanitizedRemote = validateAndSanitizeDocument(remoteDoc).value || remoteDoc;
        const liveDoc = liveById.get(sanitizedRemote.id);
        if (liveDoc) {
          const sanitizedLive = validateAndSanitizeDocument(liveDoc).value || liveDoc;
          const isLiveDirty =
            dirtyDocIdsRef.current.has(sanitizedLive.id) ||
            getDocLocalRevision(sanitizedLive.id) > getDocSyncedRevision(sanitizedLive.id) ||
            (localDirtyDocAtRef.current[sanitizedLive.id] || 0) >= reconcileStartedAt ||
            (lastSavedContentRef.current[sanitizedLive.id] !== undefined &&
              getDocFingerprint(sanitizedLive) !== lastSavedContentRef.current[sanitizedLive.id]);

          const mergeRes = resolveSafeNonRegressiveDocumentMerge(sanitizedLive, sanitizedRemote, {
            isLocalDirty: isLiveDirty,
          });
          if (mergeRes.preferLocal) {
            overriddenByLive.add(sanitizedLive.id);
            dirtyDocIdsRef.current.add(sanitizedLive.id);
          }
          return validateAndSanitizeDocument(mergeRes.winner).value || mergeRes.winner;
        }
        return sanitizedRemote;
      });

      for (const liveDoc of liveDocs) {
        if (!liveDoc || !isValidPersistentDocId(liveDoc.id)) continue;
        const alreadyPresent = nextDocs.some((d) => d.id === liveDoc.id);
        if (alreadyPresent) continue;
        const isUnsyncedOrLocalNew =
          dirtyDocIdsRef.current.has(liveDoc.id) ||
          getDocLocalRevision(liveDoc.id) > getDocSyncedRevision(liveDoc.id) ||
          (localDirtyDocAtRef.current[liveDoc.id] || 0) >= reconcileStartedAt ||
          lastSavedContentRef.current[liveDoc.id] === undefined ||
          !docResult.remoteFetchOk;
        if (isUnsyncedOrLocalNew) {
          const sanitizedLive = validateAndSanitizeDocument(liveDoc).value || liveDoc;
          overriddenByLive.add(sanitizedLive.id);
          dirtyDocIdsRef.current.add(sanitizedLive.id);
          nextDocs.unshift(sanitizedLive);
        }
      }

      const nextActiveDocs = nextDocs.filter((d) => !d.isDeleted);
      const selectionPool = nextActiveDocs.length > 0 ? nextActiveDocs : nextDocs;

      const docsChangedFromLive =
        switchedOwner ||
        nextDocs.length !== liveDocs.length ||
        nextDocs.some((d, idx) => getDocFingerprint(d) !== getDocFingerprint(liveDocs[idx]));

      if (docsChangedFromLive) {
        latestDocumentsRef.current = nextDocs;
        setDocuments(nextDocs);
      }

      nextDocs.forEach((d) => {
        if (!overriddenByLive.has(d.id) && docResult.confirmedSyncedIds.has(d.id)) {
          lastSavedContentRef.current[d.id] = getDocFingerprint(d);
          if (getDocLocalRevision(d.id) <= getDocSyncedRevision(d.id)) {
            dirtyDocIdsRef.current.delete(d.id);
          }
        }
      });

      const effectiveWsPool = wsResult.workspaces.length > 0 ? wsResult.workspaces : workspacesRef.current;
      const savedSession = readLastSessionSnapshot();
      const sessionBelongsToUser = !savedSession?.userId || savedSession.userId === activeUid;
      if (switchedOwner) {
        workspaceTabsRef.current = readWorkspaceTabsSnapshot(activeUid);
      }
      const requestedDocMatch = requestedDocParam
        ? selectionPool.find((d) => d.id === requestedDocParam)
        : undefined;
      const requestedDocWsId = requestedDocMatch
        ? getDocOwnerWorkspaceId(requestedDocMatch, effectiveWsPool)
        : '';
      if (requestedDocWsId && effectiveWsPool.some((w) => w.id === requestedDocWsId)) {
        setSelectedWorkspaceId(requestedDocWsId);
      }
      const effectiveWsId =
        (requestedDocWsId && effectiveWsPool.some((w) => w.id === requestedDocWsId)
          ? requestedDocWsId
          : selectedWorkspaceId && effectiveWsPool.some((w) => w.id === selectedWorkspaceId)
          ? selectedWorkspaceId
          : sessionBelongsToUser && savedSession?.selectedWorkspaceId && effectiveWsPool.some((w) => w.id === savedSession.selectedWorkspaceId)
          ? savedSession.selectedWorkspaceId
          : effectiveWsPool[0]?.id) || 'ws-default-my-workspace';
      const isInEffectiveWs = (docId: string) => {
        if (docId === 'view-graph') return true;
        const d = selectionPool.find((item) => item.id === docId);
        return d ? getDocOwnerWorkspaceId(d, effectiveWsPool) === effectiveWsId : false;
      };
      const wsSavedSnapshot = workspaceTabsRef.current[effectiveWsId];
      const fallbackDocCandidate =
        (wsSavedSnapshot?.activeDocId && isInEffectiveWs(wsSavedSnapshot.activeDocId) ? wsSavedSnapshot.activeDocId : undefined) ||
        (sessionBelongsToUser ? savedSession?.docId : undefined) ||
        remoteAppState?.uiState?.currentDocId ||
        '';
      const resolvedFallbackDocId =
        fallbackDocCandidate === 'view-graph' ||
        (fallbackDocCandidate && isInEffectiveWs(fallbackDocCandidate))
          ? fallbackDocCandidate
          : '';

      setCurrentDocId((prev) => {
        if (requestedDocMatch) {
          return requestedDocMatch.id;
        }
        if (prev === 'view-graph') return prev;
        if (prev && selectionPool.some((d) => d.id === prev)) return prev;
        return resolvedFallbackDocId;
      });
      setOpenTabDocIds((prev) => {
        const valid = prev.filter((id) => isInEffectiveWs(id) || selectionPool.some((d) => d.id === id));
        const restoredPool =
          valid.length > 0
            ? valid
            : (
                wsSavedSnapshot?.tabIds ||
                (sessionBelongsToUser ? savedSession?.openTabDocIds : undefined) ||
                remoteAppState?.uiState?.openTabDocIds ||
                []
              ).filter((id) => isInEffectiveWs(id));

        const nextTabs = [...restoredPool];
        if (
          resolvedFallbackDocId &&
          !nextTabs.includes(resolvedFallbackDocId) &&
          !requestedDocParam
        ) {
          nextTabs.unshift(resolvedFallbackDocId);
        }
        if (requestedDocParam && selectionPool.some((d) => d.id === requestedDocParam) && !nextTabs.includes(requestedDocParam)) {
          return [requestedDocParam, ...nextTabs];
        }
        return nextTabs;
      });
      if (requestedDocParam && selectionPool.some((d) => d.id === requestedDocParam)) {
        setViewMode('edit');
      } else if (!currentDocIdRef.current && sessionBelongsToUser && savedSession?.viewMode) {
        setViewMode(savedSession.viewMode);
      }

      if (wsResult.workspaces.length > 0) {
        const liveWs = switchedOwner ? [] : workspacesRef.current;
        const wsChanged =
          switchedOwner ||
          wsResult.workspaces.length !== liveWs.length ||
          wsResult.workspaces.some((w, idx) => getWorkspaceFingerprint(w) !== getWorkspaceFingerprint(liveWs[idx]));
        if (wsChanged) {
          setWorkspaces(wsResult.workspaces);
        }
        wsResult.workspaces.forEach((w) => {
          if (wsResult.confirmedSyncedIds.has(w.id)) {
            lastSavedWorkspaceRef.current[w.id] = getWorkspaceFingerprint(w);
          }
        });
      }

      setNotesComments(mergedComments);

      if (remoteAppState) {
        applyRemoteAppState(remoteAppState);
      } else {
        const initialStatePayload = buildCurrentAppStatePayload();
        const savedOk = await saveUserAppState(activeUid, initialStatePayload);
        if (savedOk) {
          lastSavedAppStateFpRef.current = JSON.stringify(initialStatePayload);
        }
      }

      reconciledUserRef.current = activeUid;
      lastReconcileAtRef.current = Date.now();
      const shouldFlushDirtyAfterReconcile = overriddenByLive.size > 0 || dirtyDocIdsRef.current.size > 0;
      if (shouldFlushDirtyAfterReconcile) {
        pendingCloudDocFlushRef.current = true;
      } else if (docResult.remoteFetchOk) {
        setSyncStatus('saved');
        markCloudSyncedNow();
      }
    } catch (err) {
      console.warn('Reconcile all with Supabase notice:', err);
      // Do not lock out auto-save or temp memory sync if initial reconcile threw on flaky network
      if (canUseCloudStorage(activeUid)) {
        reconciledUserRef.current = activeUid;
      }
    } finally {
      isReconcilingRef.current = false;
      if (pendingCloudDocFlushRef.current || dirtyDocIdsRef.current.size > 0) {
        pendingCloudDocFlushRef.current = false;
        queueMicrotask(() => {
          void flushDirtyDocsToCloudRef.current?.();
        });
      }
    }
  };

  // Authoritative Supabase Auth Session Restore
  useEffect(() => {
    let isMounted = true;

    const buildUserFromSession = (session: any): UnisonUser => {
      const savedUnisonId =
        localStorage.getItem('unison_id') ||
        session.user.user_metadata?.unison_id ||
        `USN-${Math.abs((parseInt(session.user.id.slice(0, 5), 16) % 900000) + 100000)}`;
      return {
        id: session.user.id,
        email: session.user.email,
        name: session.user.user_metadata?.full_name || session.user.email?.split('@')[0],
        avatarUrl:
          session.user.user_metadata?.avatar_url ||
          session.user.user_metadata?.picture ||
          undefined,
        unisonId: savedUnisonId,
        ssoSessionStatus: 'active',
      };
    };

    const syncRememberedAndLegalMetadataFromSession = (session: any, authUser: UnisonUser, forceRemember = false) => {
      const meta = (session?.user?.user_metadata || {}) as Record<string, any>;
      const acceptedAt =
        meta.terms_accepted_at ||
        meta.legal_accepted_at ||
        getUserLegalCache(authUser.id)?.termsAcceptedAt;

      if (acceptedAt) {
        saveUserLegalCache(authUser.id, {
          version: meta.legal_accepted_version || LEGAL_DOC_VERSION,
          termsAcceptedAt: String(acceptedAt),
          privacyAcceptedAt: String(meta.privacy_accepted_at || acceptedAt),
          marketingConsent: typeof meta.marketing_consent === 'boolean' ? meta.marketing_consent : undefined,
        });
      }

      const existingRemembered = getRememberedLoginProfile();
      const shouldUpdateRemembered =
        forceRemember ||
        (existingRemembered &&
          authUser.email &&
          existingRemembered.email.toLowerCase() === authUser.email.toLowerCase());

      if (shouldUpdateRemembered && authUser.email) {
        saveRememberedLoginProfile({
          userId: authUser.id,
          email: authUser.email,
          name: authUser.name,
          avatarUrl: authUser.avatarUrl,
          provider: session?.user?.app_metadata?.provider || existingRemembered?.provider || 'email',
          legalAcceptedVersion: acceptedAt ? (meta.legal_accepted_version || LEGAL_DOC_VERSION) : existingRemembered?.legalAcceptedVersion,
          legalAcceptedAt: acceptedAt ? String(acceptedAt) : existingRemembered?.legalAcceptedAt,
          marketingConsent:
            typeof meta.marketing_consent === 'boolean'
              ? meta.marketing_consent
              : existingRemembered?.marketingConsent,
        });
      }
    };

    let subscription: any = null;

    const bootstrapAuth = async () => {
      try {
        const supaReady = await ensureSupabaseInitialized();

        const AUTH_CUTOVER_KEY = 'jottings_prod_auth_cutover_v1';
        const urlParams = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
        const hasOAuthCallback =
          typeof window !== 'undefined' &&
          (window.location.hash.includes('access_token=') || Boolean(urlParams?.get('code')));
        const wantsExplicitLogout = urlParams?.get('logout') === '1';
        const needsOneTimeCutover =
          !hasOAuthCallback &&
          typeof window !== 'undefined' &&
          window.localStorage?.getItem(AUTH_CUTOVER_KEY) !== '1';

        const restoreGuest = async () => {
          const change = await setActiveVaultCacheOwner('local-guest-vault');
          if (!isMounted) return;
          if (change.switchedOwner) hydrateDeviceVault();
          setIsLocalGuestMode(true);
        };
        if (wantsExplicitLogout) {
          setLocalGuestModeEnabled(false);
          setIsLocalGuestMode(false);
          if (typeof window !== 'undefined' && window.localStorage) {
            window.localStorage.setItem(AUTH_CUTOVER_KEY, '1');
          }
          if (typeof window !== 'undefined') {
            urlParams?.delete('logout');
            const cleanQuery = urlParams?.toString();
            const nextUrl = `${window.location.pathname}${cleanQuery ? `?${cleanQuery}` : ''}${window.location.hash}`;
            window.history.replaceState({}, '', nextUrl);
          }
          await signOut();
          if (isMounted) {
            setUser(null);
            resetInMemoryWorkspaceState();
            setIsAuthLoading(false);
          }
        } else if (!supaReady) {
          if (!userRef.current && isLocalGuestModeEnabled()) await restoreGuest();
          // Do not wipe cached local workspace or active edits if /api/supabase-config failed temporarily
          if (isMounted) {
            setIsAuthLoading(false);
          }
        } else {
          const oauthCode = urlParams?.get('code');
          if (oauthCode) {
            try {
              await supabase.auth.exchangeCodeForSession(oauthCode);
            } catch (exErr) {
              console.warn('Supabase OAuth code exchange notice:', exErr);
            }
            if (typeof window !== 'undefined' && urlParams) {
              urlParams.delete('code');
              urlParams.delete('state');
              const cleanQuery = urlParams.toString();
              const nextUrl = `${window.location.pathname}${cleanQuery ? `?${cleanQuery}` : ''}${window.location.hash}`;
              window.history.replaceState({}, '', nextUrl);
            }
          }
          const { data: { session } } = await supabase.auth.getSession();
          if (typeof window !== 'undefined' && window.localStorage) {
            window.localStorage.setItem(AUTH_CUTOVER_KEY, '1');
          }
          if (session?.user && isMounted) {
            const authUser = buildUserFromSession(session);
            await syncServerAuthCapabilities(session.access_token, authUser.email);
            if (!isMounted) return;
            const ownerChange = await setActiveVaultCacheOwner(authUser.id);
            setLocalGuestModeEnabled(false);
            setIsLocalGuestMode(false);
            if (ownerChange.switchedOwner) hydrateDeviceVault();
            syncRememberedAndLegalMetadataFromSession(session, authUser, hasOAuthCallback);
            setUser(authUser);
            localStorage.setItem('current_unison_user', JSON.stringify(authUser));
            reconcileAllWithSupabase(authUser);
            setIsAuthLoading(false);
          } else {
            clearServerAuthCapabilities();
            if (needsOneTimeCutover) {
              await signOut().catch(() => {});
            }
            const inGuestVault = isLocalGuestModeEnabled();
            if (inGuestVault) {
              await restoreGuest();
            } else {
              const hasPendingDirtyEdits =
                dirtyDocIdsRef.current.size > 0 || getPendingDirtyDocIds().size > 0;
              if (!hasPendingDirtyEdits || needsOneTimeCutover) {
                await clearUserVaultLocalStorage();
                if (isMounted) {
                  resetInMemoryWorkspaceState();
                }
              }
            }
            if (isMounted) {
              setUser(null);
              setIsAuthLoading(false);
            }
          }
        }

        if (!isMounted) return;
        const res = supabase.auth.onAuthStateChange(async (event: string, session: any) => {
          if (!isMounted) return;
          if (event === 'SIGNED_OUT') {
            if (isLocalGuestModeEnabled() && !userRef.current) return;
            clearServerAuthCapabilities();
            await clearUserVaultLocalStorage();
            resetInMemoryWorkspaceState();
            setUser(null);
            setIsAuthLoading(false);
            return;
          }
          if (!session?.user) {
            clearServerAuthCapabilities();
            if (!userRef.current) {
              setIsAuthLoading(false);
            }
            return;
          }
          if (event === 'TOKEN_REFRESHED' || event === 'USER_UPDATED') {
            if (session.access_token) {
              void syncServerAuthCapabilities(session.access_token, session.user?.email);
            }
            return;
          }
          const authUser = buildUserFromSession(session);
          void syncServerAuthCapabilities(session.access_token, authUser.email).then(async () => {
            if (!isMounted) return;
            if (userRef.current?.id === authUser.id && reconciledUserRef.current === authUser.id) {
              localStorage.setItem('current_unison_user', JSON.stringify(authUser));
              setIsAuthLoading(false);
              return;
            }
            const ownerChange = await setActiveVaultCacheOwner(authUser.id);
            setLocalGuestModeEnabled(false);
            setIsLocalGuestMode(false);
            if (ownerChange.switchedOwner) hydrateDeviceVault();
            syncRememberedAndLegalMetadataFromSession(session, authUser, hasOAuthCallback && event === 'SIGNED_IN');
            setUser((prev) => (prev?.id === authUser.id && prev?.email === authUser.email ? prev : authUser));
            localStorage.setItem('current_unison_user', JSON.stringify(authUser));
            if (reconciledUserRef.current !== authUser.id && !isReconcilingRef.current) {
              reconcileAllWithSupabase(authUser);
            }
            setIsAuthLoading(false);
          });
        });
        subscription = res?.data?.subscription;
      } catch (err) {
        console.warn('Supabase session check notice:', err);
        if (isMounted) setIsAuthLoading(false);
      }
    };

    // Hard safety timeout so slow cold starts or unreachable auth endpoints never lock the splash loader
    const authBootSafetyTimer = window.setTimeout(() => {
      if (isMounted) {
        setIsAuthLoading(false);
      }
    }, 5000);

    bootstrapAuth().finally(() => {
      window.clearTimeout(authBootSafetyTimer);
    });

    return () => {
      isMounted = false;
      window.clearTimeout(authBootSafetyTimer);
      if (subscription?.unsubscribe) subscription.unsubscribe();
    };
  }, []);

  // Reconcile pending legal consent & verify UNISON Terms/Privacy acceptance after authentication
  useEffect(() => {
    if (!user?.id) {
      setNeedsLegalVerification(false);
      return;
    }
    const immediateCache = getUserLegalCache(user.id);
    if (immediateCache?.termsAcceptedAt) {
      setNeedsLegalVerification(false);
    }
    let cancelled = false;
    (async () => {
      try {
        await flushPendingLegalConsent();
        const status = await fetchLegalStatus();
        const latestCache = getUserLegalCache(user.id);
        const acceptedAt = status?.termsAcceptedAt || latestCache?.termsAcceptedAt || null;
        if (!cancelled) {
          setNeedsLegalVerification(!acceptedAt);
          if (status) {
            setLegalModalMarketingOptIn(Boolean(status.marketingConsent));
          }
          if (acceptedAt && !preservedLegalVerificationsRef.current) {
            preservedLegalVerificationsRef.current = {
              termsAcceptedAt: acceptedAt,
              termsVersion: status?.termsVersion || LEGAL_DOC_VERSION,
              privacyAcceptedAt: status?.privacyAcceptedAt || acceptedAt,
              marketingConsent: Boolean(status?.marketingConsent ?? latestCache?.marketingConsent),
            };
          }
        }
      } catch (err) {
        console.warn('UNISON legal status check notice:', err);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [user?.id]);

  const loadUserDocs = async (userId: string) => {
    const remoteDocs = await fetchUserNotebooks(resolveSyncUserId(userId));
    if (remoteDocs && remoteDocs.length > 0) {
      setDocuments(remoteDocs);
      remoteDocs.forEach((d) => {
        lastSavedContentRef.current[d.id] = getDocFingerprint(d);
      });
      setCurrentDocId((prev) => (prev && remoteDocs.some((d) => d.id === prev) ? prev : ''));
    }
  };

  const loadUserWorkspaces = async (userId: string) => {
    const remoteWorkspaces = await fetchUserWorkspaces(resolveSyncUserId(userId));
    if (remoteWorkspaces && remoteWorkspaces.length > 0) {
      setWorkspaces(remoteWorkspaces);
      remoteWorkspaces.forEach((w) => {
        lastSavedWorkspaceRef.current[w.id] = getWorkspaceFingerprint(w);
      });
    }
  };

  // Realtime Multi-Tab BroadcastChannel + Supabase Live Broadcast + Postgres Subscriptions + Reconnect Catch-Up
  useEffect(() => {
    const scopeId = resolveSyncUserId(user?.id);
    const applyIncomingRemoteDocument = (rawIncoming: JotDocument, markCleanIfConverged = true) => {
      const incomingDoc = validateAndSanitizeDocument(rawIncoming).value || rawIncoming;
      if (!incomingDoc?.id || !isValidPersistentDocId(incomingDoc.id)) return;

      const ownerUid = resolveSyncUserId(userRef.current?.id);
      setDocuments((prev) => {
        const exists = prev.some((d) => d.id === incomingDoc.id);
        if (!exists) {
          if (markCleanIfConverged) {
            lastSavedContentRef.current[incomingDoc.id] = getDocFingerprint(incomingDoc);
          }
          const next = [incomingDoc, ...prev];
          latestDocumentsRef.current = next;
          if (ownerUid) saveDocsToLocalStorage(next);
          return next;
        }

        let changed = false;
        const next = prev.map((d) => {
          if (d.id !== incomingDoc.id) return d;
          const isLocalDirty =
            dirtyDocIdsRef.current.has(d.id) ||
            getDocLocalRevision(d.id) > getDocSyncedRevision(d.id) ||
            (lastSavedContentRef.current[d.id] !== undefined &&
              getDocFingerprint(d) !== lastSavedContentRef.current[d.id]);

          const activeEl = typeof document !== 'undefined' ? document.activeElement : null;
          const activeBlockMatch = activeEl?.id?.startsWith('block-input-')
            ? activeEl.id.slice('block-input-'.length)
            : null;
          const protectedIds = activeBlockMatch ? new Set([activeBlockMatch]) : undefined;

          const mergedCandidate = isLocalDirty
            ? mergeDocumentsBlockLevel(d, incomingDoc, { isLocalDirty: true, protectedBlockIds: protectedIds })
            : resolveSafeNonRegressiveDocumentMerge(d, incomingDoc, { isLocalDirty: false }).winner;

          const sanitizedMerged = validateAndSanitizeDocument(mergedCandidate).value || mergedCandidate;
          if (getDocFingerprint(sanitizedMerged) === getDocFingerprint(d)) return d;
          changed = true;
          if (markCleanIfConverged && !isLocalDirty) {
            lastSavedContentRef.current[sanitizedMerged.id] = getDocFingerprint(sanitizedMerged);
          }
          return sanitizedMerged;
        });

        if (changed) {
          latestDocumentsRef.current = next;
          if (ownerUid) saveDocsToLocalStorage(next);
          return next;
        }
        return prev;
      });
    };

    const applyIncomingYjsDelta = (docId: string, updateB64: string) => {
      if (!docId || !updateB64 || !isValidPersistentDocId(docId)) return;
      const ownerUid = resolveSyncUserId(userRef.current?.id) || scopeId || 'anon';
      const bytes = decodeYjsUpdateBase64(updateB64);
      setDocuments((prev) => {
        let changed = false;
        const next = prev.map((d) => {
          if (d.id !== docId) return d;
          const mergedYjsDoc = applyRemoteYjsUpdate(ownerUid, d, bytes);
          if (!mergedYjsDoc) return d;
          const sanitized = validateAndSanitizeDocument(mergedYjsDoc).value || mergedYjsDoc;
          if (getDocFingerprint(sanitized) === getDocFingerprint(d)) return d;
          changed = true;
          return sanitized;
        });
        if (changed) {
          latestDocumentsRef.current = next;
          if (ownerUid) saveDocsToLocalStorage(next);
          return next;
        }
        return prev;
      });
    };

    // Instant Multi-Tab BroadcastChannel (strictly scoped by scopeId)
    let bc: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== 'undefined' && scopeId) {
      try {
        bc = new BroadcastChannel(`jottings_doc_sync_${scopeId}`);
        docSyncBroadcastChannelRef.current = bc;
        bc.onmessage = (event) => {
          const data = event.data;
          if (
            data?.type === 'yjs_update' &&
            data?.origin !== CLIENT_INSTANCE_ID &&
            data?.userId === scopeId &&
            typeof data.docId === 'string' &&
            typeof data.updateB64 === 'string'
          ) {
            applyIncomingYjsDelta(data.docId, data.updateB64);
            return;
          }
          if (
            data?.type === 'doc_mutation' &&
            data?.origin !== CLIENT_INSTANCE_ID &&
            data?.userId === scopeId &&
            Array.isArray(data.docs)
          ) {
            data.docs.forEach((doc: JotDocument) => applyIncomingRemoteDocument(doc, false));
          }
        };
      } catch {}
    }

    if (!user || !canUseCloudStorage(syncUserId)) {
      return () => {
        if (bc) bc.close();
        docSyncBroadcastChannelRef.current = null;
        setActiveCollaborators([]);
      };
    }

    let cancelled = false;
    let liveBroadcastChannel: any = null;

    const unsubscribeChannel = (ch: any) => {
      if (!ch) return;
      if (typeof ch.unsubscribe === 'function') {
        ch.unsubscribe();
      } else {
        try { supabase.removeChannel(ch); } catch {}
      }
    };

    const runCatchUp = (force: boolean) => {
      if (cancelled || !userRef.current || !navigator.onLine) return;
      if (
        !shouldRunBackgroundReconcile({
          lastReconcileAtMs: lastReconcileAtRef.current,
          nowMs: Date.now(),
          cooldownMs: RECONCILE_COOLDOWN_MS,
          force,
        })
      ) {
        return;
      }
      void (async () => {
        await flushDirtyDocsToCloudRef.current?.();
        await reconcileAllWithSupabase(userRef.current);
      })();
    };

    const handleOnlineReconnect = () => {
      runCatchUp(true);
    };

    const handleVisibilityResume = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        runCatchUp(false);
      }
    };

    // Only catch up on actual network reconnect or after 5+ min tab inactivity (no window 'focus' storm)
    window.addEventListener('online', handleOnlineReconnect);
    document.addEventListener('visibilitychange', handleVisibilityResume);

    (async () => {
      const supaReady = await ensureSupabaseInitialized();
      if (cancelled || !supaReady) return;

      // Single lightweight Realtime Presence + peer-gated Broadcast channel.
      // Full-row Postgres WAL listeners (postgres_changes) are intentionally omitted to eliminate
      // self-echo egress where every autosave was echoed back as full JSONB over Realtime.
      try {
        liveBroadcastChannel = supabase
          .channel(`jottings-live-${syncUserId}`, {
            config: {
              presence: { key: CLIENT_INSTANCE_ID },
            },
          })
          .on('broadcast', { event: 'yjs_update' }, (msg: any) => {
            const p = msg?.payload;
            if (
              !p ||
              p.origin === CLIENT_INSTANCE_ID ||
              p.userId !== syncUserId ||
              typeof p.docId !== 'string' ||
              typeof p.updateB64 !== 'string'
            ) {
              return;
            }
            applyIncomingYjsDelta(p.docId, p.updateB64);
          })
          .on('broadcast', { event: 'doc_mutation' }, (msg: any) => {
            const p = msg?.payload;
            if (!p || p.origin === CLIENT_INSTANCE_ID || p.userId !== syncUserId || !Array.isArray(p.docs)) return;
            p.docs.forEach((doc: JotDocument) => applyIncomingRemoteDocument(doc, false));
          })
          .on('presence', { event: 'sync' }, () => {
            try {
              const rawState = liveBroadcastChannel?.presenceState?.() || {};
              const peers: CollaboratorPresence[] = [];
              for (const [key, entries] of Object.entries(rawState)) {
                if (key === CLIENT_INSTANCE_ID || !Array.isArray(entries) || entries.length === 0) continue;
                const latest = entries[entries.length - 1] as any;
                if (latest && latest.clientId !== CLIENT_INSTANCE_ID) {
                  peers.push({
                    clientId: String(latest.clientId || key),
                    userId: String(latest.userId || syncUserId),
                    name: String(latest.name || latest.email || 'Collaborator'),
                    email: latest.email ? String(latest.email) : undefined,
                    color: String(latest.color || '#6366f1'),
                    activeDocId: latest.activeDocId ? String(latest.activeDocId) : undefined,
                    activeBlockId: latest.activeBlockId ? String(latest.activeBlockId) : undefined,
                    lastActiveAt: Number(latest.lastActiveAt || Date.now()),
                  });
                }
              }
              const prevPeerCount = activePeerCountRef.current;
              activePeerCountRef.current = peers.length;
              setActiveCollaborators(peers);
              // When transitioning from solo -> multi-device, publish current cursor location once
              if (prevPeerCount === 0 && peers.length > 0 && liveBroadcastChannel) {
                const curUser = userRef.current;
                void liveBroadcastChannel.track({
                  clientId: CLIENT_INSTANCE_ID,
                  userId: syncUserId,
                  name: curUser?.name || curUser?.email?.split('@')[0] || 'You',
                  email: curUser?.email,
                  color: myPresenceColor,
                  activeDocId: currentDocIdRef.current || undefined,
                  activeBlockId: activeFocusedBlockIdRef.current || undefined,
                  lastActiveAt: Date.now(),
                });
              }
            } catch {}
          })
          .subscribe((status: string) => {
            if (status === 'SUBSCRIBED' && liveBroadcastChannel) {
              const curUser = userRef.current;
              void liveBroadcastChannel.track({
                clientId: CLIENT_INSTANCE_ID,
                userId: syncUserId,
                name: curUser?.name || curUser?.email?.split('@')[0] || 'You',
                email: curUser?.email,
                color: myPresenceColor,
                activeDocId: currentDocIdRef.current || undefined,
                activeBlockId: activeFocusedBlockIdRef.current || undefined,
                lastActiveAt: Date.now(),
              });
            }
          });
        docLiveSupaChannelRef.current = liveBroadcastChannel;
      } catch {}
    })();

    return () => {
      cancelled = true;
      activePeerCountRef.current = 0;
      window.removeEventListener('online', handleOnlineReconnect);
      document.removeEventListener('visibilitychange', handleVisibilityResume);
      if (bc) bc.close();
      docSyncBroadcastChannelRef.current = null;
      docLiveSupaChannelRef.current = null;
      unsubscribeChannel(liveBroadcastChannel);
    };
  }, [user?.id, syncUserId]);



  // Active selected document (null when no tab/jotting is open so synthetic untitled docs are never auto-created)
  const currentDoc: JotDocument | null = React.useMemo(() => {
    if (!currentDocId || currentDocId === 'view-graph') return null;
    return activeDocuments.find((doc) => doc.id === currentDocId) || null;
  }, [activeDocuments, currentDocId]);

  // Dedicated Document Undo / Redo History System (Ctrl+Z & Ctrl+Shift+Z / Ctrl+Y)
  const {
    canUndo,
    canRedo,
    pushSnapshot,
    undo: performUndo,
    redo: performRedo,
    switchDocument,
    isTopUndoLayout,
    isTopRedoLayout,
    resetLastSnapshotMeta,
  } = useDocumentHistory();

  useEffect(() => {
    if (currentDocId) {
      switchDocument(currentDocId);
    }
  }, [currentDocId, switchDocument]);

  const pendingScaleSnapRef = useRef<{ doc: JotDocument; label: string } | null>(null);
  const isScaleTransactionActiveRef = useRef(false);
  const batchLayoutLockRef = useRef(false);

  const handleResizeTransactionStart = React.useCallback((label = 'Resize layout') => {
    const activeId = currentDoc?.id || currentDocId;
    const liveDoc = latestDocumentsRef.current.find((d) => d.id === activeId) || currentDoc;
    if (!liveDoc) return;
    pendingScaleSnapRef.current = { doc: liveDoc, label };
    isScaleTransactionActiveRef.current = false;
  }, [currentDoc, currentDocId]);

  const handleResizeTransactionEnd = React.useCallback(() => {
    pendingScaleSnapRef.current = null;
    isScaleTransactionActiveRef.current = false;
    resetLastSnapshotMeta();
  }, [resetLastSnapshotMeta]);

  const commitPendingScaleSnapshotIfNeeded = React.useCallback(() => {
    if (pendingScaleSnapRef.current) {
      pushSnapshot(
        pendingScaleSnapRef.current.doc,
        pendingScaleSnapRef.current.label,
        false,
        { kind: 'layout', force: true }
      );
      pendingScaleSnapRef.current = null;
      isScaleTransactionActiveRef.current = true;
      return true;
    }
    return false;
  }, [pushSnapshot]);

  const handlePushLayoutSnapshot = React.useCallback((label = 'Resize layout') => {
    const activeId = currentDoc?.id || currentDocId;
    const liveDoc = latestDocumentsRef.current.find((d) => d.id === activeId) || currentDoc;
    if (!liveDoc) return;
    pushSnapshot(liveDoc, label, false, { kind: 'layout', force: true });
    batchLayoutLockRef.current = true;
    queueMicrotask(() => {
      batchLayoutLockRef.current = false;
      resetLastSnapshotMeta();
    });
  }, [currentDoc, currentDocId, pushSnapshot, resetLastSnapshotMeta]);

  const handleUpdatePageLayout = React.useCallback((layout: DocumentPageLayout) => {
    const docIdToTarget = currentDoc?.id || currentDocId;
    if (!docIdToTarget) return;
    const liveDoc = latestDocumentsRef.current.find((d) => d.id === docIdToTarget) || currentDoc;
    if (!isScaleTransactionActiveRef.current && !batchLayoutLockRef.current) {
      const committedDragSnap = commitPendingScaleSnapshotIfNeeded();
      if (!committedDragSnap && liveDoc) {
        pushSnapshot(liveDoc, 'Resize page layout', false, { kind: 'layout' });
      }
    }
    commitDocumentMutation(
      docIdToTarget,
      (doc) => ({
        ...doc,
        pageLayout: layout,
      }),
      { flushNow: false }
    );
  }, [currentDoc, currentDocId, commitPendingScaleSnapshotIfNeeded, pushSnapshot, commitDocumentMutation]);

  const handleActiveBlockFocusChange = React.useCallback(
    (blockId: string | null) => {
      if (activeFocusedBlockIdRef.current === blockId) return;
      activeFocusedBlockIdRef.current = blockId;
      const curUser = userRef.current;
      // Only push live block cursor updates over Supabase Presence when another peer is connected
      if (docLiveSupaChannelRef.current && curUser?.id && activePeerCountRef.current > 0) {
        try {
          void docLiveSupaChannelRef.current.track({
            clientId: CLIENT_INSTANCE_ID,
            userId: resolveSyncUserId(curUser.id),
            name: curUser.name || curUser.email?.split('@')[0] || 'You',
            email: curUser.email,
            color: myPresenceColor,
            activeDocId: currentDocIdRef.current || undefined,
            activeBlockId: blockId || undefined,
            lastActiveAt: Date.now(),
          });
        } catch {}
      }
    },
    [myPresenceColor]
  );

  // Hydrate Yjs CRDT session from IndexedDB on doc switch and broadcast active doc presence when peers exist
  useEffect(() => {
    const curUser = userRef.current;
    if (!curUser?.id) return;
    const ownerUid = resolveSyncUserId(curUser.id);

    if (docLiveSupaChannelRef.current && activePeerCountRef.current > 0) {
      try {
        void docLiveSupaChannelRef.current.track({
          clientId: CLIENT_INSTANCE_ID,
          userId: ownerUid,
          name: curUser.name || curUser.email?.split('@')[0] || 'You',
          email: curUser.email,
          color: myPresenceColor,
          activeDocId: currentDocId || undefined,
          activeBlockId: activeFocusedBlockIdRef.current || undefined,
          lastActiveAt: Date.now(),
        });
      } catch {}
    }

    if (!isValidPersistentDocId(currentDocId)) return;
    let cancelled = false;
    void (async () => {
      const snap = await loadYjsSnapshotFromIdb(ownerUid, currentDocId);
      if (cancelled || !snap || snap.length === 0) return;
      const baseDoc = latestDocumentsRef.current.find((d) => d.id === currentDocId);
      if (!baseDoc) return;
      const session = getOrCreateYjsSession(ownerUid, currentDocId);
      Y.applyUpdate(session.ydoc, snap, 'bootstrap');
      const merged = projectYDocToJotDocument(session, baseDoc);
      if (getDocFingerprint(merged) !== getDocFingerprint(baseDoc)) {
        // Keep baseDoc's newer title/blocks if baseDoc is already hydrated, and ensure Y.Doc reflects current state
        syncLocalDocToYjs(ownerUid, baseDoc, 'bootstrap');
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [currentDocId, user?.id, myPresenceColor]);

  const handleUndo = () => {
    if (!currentDoc || !isValidPersistentDocId(currentDoc.id)) return;
    const ownerUid = resolveSyncUserId(userRef.current?.id);
    const hasPeerOnDoc = activeCollaborators.some((c) => c.activeDocId === currentDoc.id);
    if (hasPeerOnDoc) {
      const yjsUndone = undoLocalYjsEdit(ownerUid, currentDoc);
      if (yjsUndone) {
        const updateB64 = yjsUndone.update ? encodeYjsUpdateBase64(yjsUndone.update) : undefined;
        const committed = commitDocumentMutation(
          yjsUndone.doc.id,
          () => yjsUndone.doc,
          { flushNow: true, skipYjsSync: true }
        );
        if (committed && updateB64) {
          emitRealtimeDocSync([committed], { [committed.id]: updateB64 });
        }
        setToastMessage('Undone your recent edit (collaborator-safe Ctrl+Z)');
        setTimeout(() => setToastMessage(null), 2200);
        return;
      }
    }

    const restored = performUndo(currentDoc);
    if (restored) {
      commitDocumentMutation(
        restored.docId,
        (d) => ({
          ...d,
          title: restored.title,
          blocks: restored.blocks,
          tags: restored.tags || d.tags,
          pageLayout: restored.pageLayout,
        }),
        { flushNow: true }
      );
      setToastMessage(`Undone: ${restored.description || 'Previous change'} (Ctrl+Z)`);
      setTimeout(() => setToastMessage(null), 2200);
    }
  };

  const handleRedo = () => {
    if (!currentDoc || !isValidPersistentDocId(currentDoc.id)) return;
    const ownerUid = resolveSyncUserId(userRef.current?.id);
    const hasPeerOnDoc = activeCollaborators.some((c) => c.activeDocId === currentDoc.id);
    if (hasPeerOnDoc) {
      const yjsRedone = redoLocalYjsEdit(ownerUid, currentDoc);
      if (yjsRedone) {
        const updateB64 = yjsRedone.update ? encodeYjsUpdateBase64(yjsRedone.update) : undefined;
        const committed = commitDocumentMutation(
          yjsRedone.doc.id,
          () => yjsRedone.doc,
          { flushNow: true, skipYjsSync: true }
        );
        if (committed && updateB64) {
          emitRealtimeDocSync([committed], { [committed.id]: updateB64 });
        }
        setToastMessage('Redone your edit (Ctrl+Shift+Z)');
        setTimeout(() => setToastMessage(null), 2200);
        return;
      }
    }

    const redone = performRedo(currentDoc);
    if (redone) {
      commitDocumentMutation(
        redone.docId,
        (d) => ({
          ...d,
          title: redone.title,
          blocks: redone.blocks,
          tags: redone.tags || d.tags,
          pageLayout: redone.pageLayout,
        }),
        { flushNow: true }
      );
      setToastMessage(`Redone: ${redone.description || 'Action'} (Ctrl+Shift+Z)`);
      setTimeout(() => setToastMessage(null), 2200);
    }
  };

  const handleDuplicateBlock = (blockId: string) => {
    if (!currentDocId || !currentDoc) return;
    const blockIndex = currentDoc.blocks.findIndex((b) => b.id === blockId);
    if (blockIndex === -1) return;
    const original = currentDoc.blocks[blockIndex];
    const cloned: ContentBlock = {
      ...JSON.parse(JSON.stringify(original)),
      id: `blk-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
    };
    handleInsertBlocks([cloned], blockId);
    setToastMessage('Duplicated block (Ctrl+D)');
    setTimeout(() => setToastMessage(null), 2000);
  };

  const activeWorkspaceId =
    (selectedWorkspaceId && workspaces.some((w) => w.id === selectedWorkspaceId)
      ? selectedWorkspaceId
      : currentDoc?.workspaceId) ||
    workspaces[0]?.id ||
    'ws-default-my-workspace';
  const activeWorkspace = workspaces.find((w) => w.id === activeWorkspaceId) || workspaces[0];

  useEffect(() => {
    if (!user?.id || !activeWorkspaceId) return;
    if (!currentDocId && openTabDocIds.length === 0 && reconciledUserRef.current !== syncUserId) return;
    saveWorkspaceTabSnapshot(activeWorkspaceId, openTabDocIds, currentDocId);
  }, [user?.id, syncUserId, activeWorkspaceId, openTabDocIds, currentDocId, activeDocuments, workspaces]);

  const activeWorkspaceChatMessages = React.useMemo(() => {
    if (activeWorkspace?.chatMessages && activeWorkspace.chatMessages.length > 0) {
      return activeWorkspace.chatMessages;
    }
    try {
      const local =
        localStorage.getItem(`unison_workspace_chat_${syncUserId}_${activeWorkspaceId}`) ||
        (getActiveVaultCacheOwner() === syncUserId
          ? localStorage.getItem(`unison_workspace_chat_${activeWorkspaceId}`)
          : null);
      if (local) {
        const parsed = JSON.parse(local);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch (e) {
      console.warn('Error loading workspace chat from localStorage:', e);
    }
    return undefined;
  }, [activeWorkspaceId, activeWorkspace?.chatMessages, syncUserId]);

  const handleUpdateChatMessages = async (newMessages: ChatMessage[]) => {
    if (!activeWorkspaceId) return;

    if (user?.id) {
      try {
        localStorage.setItem(`unison_workspace_chat_${syncUserId}_${activeWorkspaceId}`, JSON.stringify(newMessages));
      } catch (e) {
        console.warn('Failed to save workspace chat to localStorage:', e);
      }
    }

    const nowIso = new Date().toISOString();
    let updatedWs: Workspace | null = null;
    const nextWorkspaces = (workspacesRef.current || []).map((w) => {
      if (w.id === activeWorkspaceId) {
        updatedWs = {
          ...w,
          chatMessages: newMessages,
          updatedAt: nowIso,
        };
        return updatedWs;
      }
      return w;
    });
    workspacesRef.current = nextWorkspaces;
    setWorkspaces(nextWorkspaces);
    if (userRef.current?.id) {
      try {
        localStorage.setItem('jotting_workspaces', JSON.stringify(nextWorkspaces));
        saveWorkspacesToLocalStorage(nextWorkspaces);
      } catch {}
    }

    if (updatedWs) {
      await saveUserWorkspace(syncUserId, updatedWs);
    }
  };

  // 1. Single-flight coalesced cloud auto-save for ALL modified Jottings (zero overlapping writes, never drops mid-flight edits)
  const flushDirtyDocsToCloud = React.useCallback(async () => {
    const activeUser = userRef.current;
    const activeUid = resolveSyncUserId(activeUser?.id);
    if (!activeUser || !canUseCloudStorage(activeUid)) return;
    if (isReconcilingRef.current) {
      pendingCloudDocFlushRef.current = true;
      return;
    }

    if (cloudDocMaxWaitTimerRef.current) {
      clearTimeout(cloudDocMaxWaitTimerRef.current);
      cloudDocMaxWaitTimerRef.current = null;
    }

    if (isCloudDocFlushInFlightRef.current) {
      pendingCloudDocFlushRef.current = true;
      return;
    }

    const collectDirtyDocs = () => {
      const dirty: Array<{ doc: JotDocument; fp: string; sentRev: number }> = [];
      for (const rawDoc of latestDocumentsRef.current) {
        if (!rawDoc || !isValidPersistentDocId(rawDoc.id)) continue;
        const checked = validateAndSanitizeDocument(rawDoc);
        const d = checked.valid && checked.value ? checked.value : rawDoc;
        const fp = getDocFingerprint(d);
        const localRev = getDocLocalRevision(d.id);
        const syncedRev = getDocSyncedRevision(d.id);
        const isDirty =
          dirtyDocIdsRef.current.has(d.id) ||
          localRev > syncedRev ||
          lastSavedContentRef.current[d.id] !== fp;
        if (isDirty) {
          dirty.push({ doc: d, fp, sentRev: localRev });
        }
      }
      return dirty;
    };

    const initialDirty = collectDirtyDocs();
    if (initialDirty.length === 0) return;

    if (isOffline || !navigator.onLine) {
      setSyncStatus('offline');
      initialDirty.forEach(({ doc }) => {
        enqueueOfflineAction({
          type: 'SAVE_DOC',
          userId: activeUid,
          entityId: doc.id,
          docData: doc,
        });
      });
      setOfflineQueueLength(getOfflineQueue().length);
      return;
    }

    isCloudDocFlushInFlightRef.current = true;
    let hadError = false;
    try {
      let batch = initialDirty;

      while (batch.length > 0) {
        pendingCloudDocFlushRef.current = false;
        setSyncStatus('saving');
        try {
          const succeededIds = new Set(
            await saveUserNotebooksBatch(
              activeUid,
              batch.map((item) => item.doc)
            )
          );
          if (getActiveVaultCacheOwner() !== activeUid) return;
          if (succeededIds.size > 0) {
            removeOfflineActionsByTargets(
              Array.from(succeededIds).map((id) => ({ domain: 'doc', key: id }))
            );
          }
          batch.forEach(({ doc, fp, sentRev }) => {
            if (succeededIds.has(doc.id)) {
              const liveRevNow = getDocLocalRevision(doc.id);
              const liveDocNow = latestDocumentsRef.current.find((ld) => ld.id === doc.id);
              const liveFpNow = liveDocNow ? getDocFingerprint(liveDocNow) : fp;
              if (liveRevNow <= sentRev && liveFpNow === fp) {
                lastSavedContentRef.current[doc.id] = fp;
                dirtyDocIdsRef.current.delete(doc.id);
              } else {
                pendingCloudDocFlushRef.current = true;
              }
            } else {
              hadError = true;
              enqueueOfflineAction({
                type: 'SAVE_DOC',
                userId: activeUid,
                entityId: doc.id,
                docData: doc,
              });
            }
          });
        } catch {
          hadError = true;
          batch.forEach(({ doc }) => {
            enqueueOfflineAction({
              type: 'SAVE_DOC',
              userId: activeUid,
              entityId: doc.id,
              docData: doc,
            });
          });
        }

        if (hadError || !navigator.onLine) {
          break;
        }

        const followUpDirty = collectDirtyDocs();
        if (followUpDirty.length > 0 || pendingCloudDocFlushRef.current) {
          batch = followUpDirty;
        } else {
          batch = [];
        }
      }

      setOfflineQueueLength(getOfflineQueue().length);
      if (hadError) {
        setSyncStatus(!navigator.onLine ? 'offline' : 'error');
        if (navigator.onLine && !cloudRetryTimerRef.current && getLastCloudSyncIssue()?.kind !== 'conflict') {
          cloudRetryTimerRef.current = setTimeout(() => {
            cloudRetryTimerRef.current = null;
            void flushDirtyDocsToCloudRef.current?.();
          }, 15000);
        }
      } else {
        setSyncStatus('saved');
        markCloudSyncedNow();
      }
    } finally {
      const shouldTriggerFollowUp = pendingCloudDocFlushRef.current;
      isCloudDocFlushInFlightRef.current = false;
      pendingCloudDocFlushRef.current = false;
      if (shouldTriggerFollowUp && !hadError && navigator.onLine) {
        queueMicrotask(() => {
          void flushDirtyDocsToCloudRef.current?.();
        });
      }
    }
  }, [isOffline]);

  flushDirtyDocsToCloudRef.current = flushDirtyDocsToCloud;

  useEffect(() => {
    if (!user || !canUseCloudStorage(syncUserId)) return;

    let hasDirty = false;
    for (const d of documents) {
      if (!d || !isValidPersistentDocId(d.id)) continue;
      if (
        dirtyDocIdsRef.current.has(d.id) ||
        getDocLocalRevision(d.id) > getDocSyncedRevision(d.id) ||
        lastSavedContentRef.current[d.id] !== getDocFingerprint(d)
      ) {
        hasDirty = true;
        break;
      }
    }
    if (!hasDirty) return;

    setSyncStatus((prev) => (isOffline || !navigator.onLine ? 'offline' : prev === 'saving' ? prev : 'saving'));
    if (!cloudDocDebounceTimerRef.current && navigator.onLine) {
      cloudDocDebounceTimerRef.current = setTimeout(() => {
        cloudDocDebounceTimerRef.current = null;
        void flushDirtyDocsToCloud();
      }, CLOUD_DOC_AUTOSAVE_DEBOUNCE_MS);
    }
    if (!cloudDocMaxWaitTimerRef.current && navigator.onLine) {
      cloudDocMaxWaitTimerRef.current = setTimeout(() => {
        cloudDocMaxWaitTimerRef.current = null;
        if (cloudDocDebounceTimerRef.current) {
          clearTimeout(cloudDocDebounceTimerRef.current);
          cloudDocDebounceTimerRef.current = null;
        }
        void flushDirtyDocsToCloud();
      }, CLOUD_DOC_AUTOSAVE_MAX_WAIT_MS);
    }
  }, [documents, user, syncUserId, isOffline, flushDirtyDocsToCloud]);

  useEffect(() => {
    return () => {
      if (cloudDocDebounceTimerRef.current) clearTimeout(cloudDocDebounceTimerRef.current);
      if (cloudDocMaxWaitTimerRef.current) clearTimeout(cloudDocMaxWaitTimerRef.current);
      if (cloudRetryTimerRef.current) clearTimeout(cloudRetryTimerRef.current);
    };
  }, []);

  // 2. Debounced realtime batch auto-save for ALL Workspaces (handles courses, chats, documentIds cleanly)
  useEffect(() => {
    if (!user || reconciledUserRef.current !== syncUserId) return;

    const dirtyWs: Array<{ ws: Workspace; fp: string }> = [];
    for (const w of workspaces) {
      if (!w || !w.id) continue;
      const fp = getWorkspaceFingerprint(w);
      if (lastSavedWorkspaceRef.current[w.id] !== fp) {
        dirtyWs.push({ ws: w, fp });
      }
    }
    if (dirtyWs.length === 0) return;

    const timer = setTimeout(async () => {
      if (isOffline || !navigator.onLine) {
        dirtyWs.forEach(({ ws }) => {
          enqueueOfflineAction({
            type: 'SAVE_WORKSPACE',
            userId: syncUserId,
            entityId: ws.id,
            payload: ws,
          });
        });
        setOfflineQueueLength(getOfflineQueue().length);
        return;
      }

      try {
        const succeededIds = new Set(
          await saveUserWorkspacesBatch(
            syncUserId,
            dirtyWs.map((item) => item.ws)
          )
        );
        if (succeededIds.size > 0) {
          removeOfflineActionsByTargets(
            Array.from(succeededIds).map((id) => ({ domain: 'workspace', key: id }))
          );
        }
        dirtyWs.forEach(({ ws, fp }) => {
          if (succeededIds.has(ws.id)) {
            lastSavedWorkspaceRef.current[ws.id] = fp;
          } else {
            enqueueOfflineAction({
              type: 'SAVE_WORKSPACE',
              userId: syncUserId,
              entityId: ws.id,
              payload: ws,
            });
          }
        });
        setOfflineQueueLength(getOfflineQueue().length);
      } catch {
        dirtyWs.forEach(({ ws }) => {
          enqueueOfflineAction({
            type: 'SAVE_WORKSPACE',
            userId: syncUserId,
            entityId: ws.id,
            payload: ws,
          });
        });
        setOfflineQueueLength(getOfflineQueue().length);
      }
    }, 2000);

    return () => clearTimeout(timer);
  }, [workspaces, user, syncUserId, isOffline]);

  // 3. Debounced auto-save for durable global App State (settings, theme, plan, bookmarks, templates, sources, links, flashcards).
  // Ephemeral UI chrome (tab switches, panel toggles, ruler toggles) stays localStorage-only to avoid cloud write storms.
  useEffect(() => {
    if (!user || reconciledUserRef.current !== syncUserId || isApplyingRemoteAppStateRef.current) return;

    const timer = setTimeout(async () => {
      if (isApplyingRemoteAppStateRef.current) return;
      const payload = buildCurrentAppStatePayload();
      const fp = JSON.stringify(payload);
      if (lastSavedAppStateFpRef.current === fp) return;

      if (isOffline || !navigator.onLine) {
        enqueueOfflineAction({
          type: 'SAVE_APP_STATE',
          userId: syncUserId,
          entityId: syncUserId,
          payload,
        });
        setOfflineQueueLength(getOfflineQueue().length);
        return;
      }

      const ok = await saveUserAppState(syncUserId, payload);
      if (ok || isCloudTableMissing('user_app_state')) {
        lastSavedAppStateFpRef.current = fp;
        removeOfflineActionsByTargets([{ domain: 'app_state' }]);
        setOfflineQueueLength(getOfflineQueue().length);
      } else {
        enqueueOfflineAction({
          type: 'SAVE_APP_STATE',
          userId: syncUserId,
          entityId: syncUserId,
          payload,
        });
        setOfflineQueueLength(getOfflineQueue().length);
      }
    }, CLOUD_APP_STATE_DEBOUNCE_MS);

    return () => clearTimeout(timer);
  }, [
    user,
    syncUserId,
    isOffline,
    jottingSettings,
    theme,
    userPlan,
    editingMode,
    workspaceContextByWs,
    bookmarkedDocIds,
    customTemplates,
    attachments,
    selectedSourceIds,
    quickLinks,
    flashcards,
  ]);

  const handleRetrySync = async () => {
    setSyncStatus('saving');
    resetCloudSchemaCaches();
    const queue = getOfflineQueue();
    if (queue.length > 0) {
      const res = await flushOfflineSyncQueue(syncUserId);
      setOfflineQueueLength(res.remaining.length);
      if (res.failed === 0 && res.remaining.length === 0) {
        setSyncStatus('saved');
        markCloudSyncedNow();
        setSyncErrorDetail(null);
        setToastMessage(
          res.processed > 0
            ? `Synced ${res.processed} queued update(s) to Supabase!`
            : 'All pending changes are already synced!'
        );
      } else {
        const issueMsg = getLastCloudSyncIssue()?.message || null;
        setSyncErrorDetail(issueMsg);
        setSyncStatus('error');
        setToastMessage(issueMsg || `Synced ${res.processed} item(s); ${res.remaining.length} still queued.`);
      }
    } else {
      const validDocs = documentsRef.current.filter((d) => isValidPersistentDocId(d?.id));
      const wsIds = await saveUserWorkspacesBatch(syncUserId, workspacesRef.current);
      const [docIds, appOk] = await Promise.all([
        wsIds.length === workspacesRef.current.length ? saveUserNotebooksBatch(syncUserId, validDocs) : Promise.resolve([] as string[]),
        saveUserAppState(syncUserId, buildCurrentAppStatePayload()),
      ]);
      const appSatisfied = appOk || isCloudTableMissing('user_app_state');
      if (docIds.length === validDocs.length && wsIds.length === workspacesRef.current.length && appSatisfied) {
        setSyncStatus('saved');
        markCloudSyncedNow();
        setSyncErrorDetail(null);
        setToastMessage('All notes & workspaces synced to Supabase!');
      } else {
        const issueMsg = getLastCloudSyncIssue()?.message || null;
        setSyncErrorDetail(issueMsg);
        setSyncStatus('error');
        setToastMessage(issueMsg || 'Some items failed to sync to Supabase.');
      }
    }
    setTimeout(() => setToastMessage(null), 3500);
  };

  const handleCreateVersionSnapshot = (label?: string) => {
    const activeDoc = latestDocumentsRef.current.find((d) => d.id === (currentDoc?.id || currentDocId)) || currentDoc;
    if (!activeDoc || !isValidPersistentDocId(activeDoc.id)) return;
    const newSnap: DocumentVersionSnapshot = {
      id: `snap-${Date.now()}`,
      timestamp: new Date().toISOString(),
      label: label || `Snapshot ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`,
      author: user?.name || user?.email || 'User',
      blocksCount: activeDoc.blocks.length,
      blocks: JSON.parse(JSON.stringify(activeDoc.blocks)),
    };

    commitDocumentMutation(
      activeDoc.id,
      (doc) => ({
        ...doc,
        versionHistory: [newSnap, ...(doc.versionHistory || [])],
      }),
      { flushNow: true }
    );
    saveDocumentVersion(
      activeDoc.id,
      activeDoc.title,
      newSnap.blocks,
      newSnap.label,
      syncUserId,
      newSnap.id
    ).then((saved) => {
      if (!saved) {
        enqueueOfflineAction({
          type: 'SAVE_VERSION',
          userId: syncUserId,
          entityId: newSnap.id,
          payload: {
            id: newSnap.id,
            jotting_id: activeDoc.id,
            title: activeDoc.title,
            blocks: newSnap.blocks,
            version_name: newSnap.label,
          },
        });
      }
    });
    setToastMessage(`Saved snapshot: "${newSnap.label}"`);
    setTimeout(() => setToastMessage(null), 2500);
  };

  const handleRestoreVersionSnapshot = (snap: DocumentVersionSnapshot) => {
    const activeDoc = latestDocumentsRef.current.find((d) => d.id === (currentDoc?.id || currentDocId)) || currentDoc;
    if (!activeDoc || !isValidPersistentDocId(activeDoc.id)) return;
    const backupSnap: DocumentVersionSnapshot = {
      id: `snap-backup-${Date.now()}`,
      timestamp: new Date().toISOString(),
      label: `Pre-restore auto-backup (${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })})`,
      author: user?.name || user?.email || 'System',
      blocksCount: activeDoc.blocks.length,
      blocks: JSON.parse(JSON.stringify(activeDoc.blocks)),
    };

    commitDocumentMutation(
      activeDoc.id,
      (doc) => ({
        ...doc,
        blocks: JSON.parse(JSON.stringify(snap.blocks)),
        versionHistory: [backupSnap, ...(doc.versionHistory || [])],
      }),
      { flushNow: true }
    );
  };

  const handleDeleteVersionSnapshot = (snapshotId: string) => {
    const targetDocId = currentDoc?.id || currentDocId;
    if (!isValidPersistentDocId(targetDocId)) return;
    commitDocumentMutation(
      targetDocId,
      (doc) => ({
        ...doc,
        versionHistory: (doc.versionHistory || []).filter((s) => s.id !== snapshotId),
      }),
      { flushNow: true }
    );
    deleteDocumentVersion(snapshotId, syncUserId);
  };

  const handleSignOut = async () => {
    flushLocalDocsNow();
    try { await waitForLocalVaultCommit(); await signOut(); } catch {
      setToastMessage("Unable to close the device vault safely. Export your notes and try again.");
      return;
    }
    setLocalGuestModeEnabled(false);
    setIsLocalGuestMode(false);
    resetInMemoryWorkspaceState();
    setUser(null);
    setUnauthScreen('landing');
  };

  // Document & Workspace Switching Operations
  const handleSelectWorkspace = (wsId: string) => {
    const targetWs = workspaces.find((w) => w.id === wsId);
    if (!targetWs) return;

    const outgoingWsId = activeWorkspaceId;
    if (outgoingWsId === wsId) return;

    flushLocalDocsNow();
    if (dirtyDocIdsRef.current.size > 0 || cloudDocDebounceTimerRef.current !== null || cloudDocMaxWaitTimerRef.current !== null) {
      if (cloudDocDebounceTimerRef.current) {
        clearTimeout(cloudDocDebounceTimerRef.current);
        cloudDocDebounceTimerRef.current = null;
      }
      if (cloudDocMaxWaitTimerRef.current) {
        clearTimeout(cloudDocMaxWaitTimerRef.current);
        cloudDocMaxWaitTimerRef.current = null;
      }
      void flushDirtyDocsToCloudRef.current?.();
    }

    // Save outgoing workspace tabs strictly scoped to outgoingWsId
    saveWorkspaceTabSnapshot(outgoingWsId, openTabDocIds, currentDocId);

    setSelectedWorkspaceId(wsId);
    const wsDocs = activeDocuments.filter((d) => getDocOwnerWorkspaceId(d, workspaces) === wsId);
    const savedTargetTabs = workspaceTabsRef.current[wsId];

    let nextTabs: string[];
    let nextActiveDocId: string;

    if (savedTargetTabs) {
      nextTabs = savedTargetTabs.tabIds.filter(
        (id) => id === 'view-graph' || wsDocs.some((d) => d.id === id)
      );
      if (
        savedTargetTabs.activeDocId &&
        (savedTargetTabs.activeDocId === 'view-graph' ||
          wsDocs.some((d) => d.id === savedTargetTabs.activeDocId))
      ) {
        nextActiveDocId = savedTargetTabs.activeDocId;
        if (!nextTabs.includes(nextActiveDocId)) {
          nextTabs = [nextActiveDocId, ...nextTabs];
        }
      } else {
        nextActiveDocId = nextTabs[0] || '';
      }
    } else {
      nextTabs = wsDocs.length > 0 ? [wsDocs[0].id] : [];
      nextActiveDocId = wsDocs.length > 0 ? wsDocs[0].id : '';
    }

    setOpenTabDocIds(nextTabs);
    setCurrentDocId(nextActiveDocId);

    if (nextActiveDocId === 'view-graph') {
      setViewMode('graph');
    } else if (nextActiveDocId) {
      const targetDoc = wsDocs.find((d) => d.id === nextActiveDocId);
      const isCanvasFile =
        targetDoc?.type === 'mindmap' ||
        nextActiveDocId.endsWith('-mindmap') ||
        targetDoc?.title?.toLowerCase().endsWith('.canvas') ||
        targetDoc?.tags?.includes('Canvas');
      setViewMode(isCanvasFile ? 'mindmap' : 'edit');
    } else {
      setViewMode('edit');
    }
    setActiveView('notebook');

    setToastMessage(`Switched to workspace "${targetWs.name}"`);
    setTimeout(() => setToastMessage(null), 2400);
  };

  const handleExpandReferenceToTab = React.useCallback((node: FileTreeNode) => {
    const tabId = `ref-file:${node.id}`;
    setReferenceTabsById((prev) => ({ ...prev, [tabId]: node }));
    setOpenTabDocIds((prev) => (prev.includes(tabId) ? prev : [...prev, tabId]));
    setFloatingRefFile((prev) => (prev?.id === node.id ? null : prev));
    setCurrentDocId(tabId);
    setViewMode('edit');
    setActiveView('notebook');
  }, []);

  const handleOpenReferenceFile = React.useCallback(
    (node: FileTreeNode) => {
      const tabId = `ref-file:${node.id}`;
      if (referenceTabsByIdRef.current[tabId]) {
        setReferenceTabsById((prev) => ({ ...prev, [tabId]: node }));
        setCurrentDocId(tabId);
        setActiveView('notebook');
        return;
      }
      if (!currentDocIdRef.current || currentDocIdRef.current === 'view-graph' || node.openAsTab) {
        handleExpandReferenceToTab(node);
        return;
      }
      setFloatingRefFile(node);
    },
    [handleExpandReferenceToTab]
  );

  const handleFloatReferenceTab = React.useCallback(
    (node: FileTreeNode) => {
      const tabId = `ref-file:${node.id}`;
      setFloatingRefFile(node);
      setOpenTabDocIds((prev) => {
        const remaining = prev.filter((id) => id !== tabId);
        if (currentDocIdRef.current === tabId) {
          const fallbackNote = remaining.find((id) => !id.startsWith('ref-file:')) || remaining[remaining.length - 1] || '';
          setCurrentDocId(fallbackNote);
          setViewMode('edit');
        }
        return remaining;
      });
    },
    []
  );

  const handleInsertReferenceIntoDoc = React.useCallback(
    (node: FileTreeNode) => {
      const targetDocId =
        currentDocIdRef.current &&
        !currentDocIdRef.current.startsWith('ref-file:') &&
        currentDocIdRef.current !== 'view-graph'
          ? currentDocIdRef.current
          : openTabDocIds.find(
              (id) =>
                !id.startsWith('ref-file:') &&
                id !== 'view-graph' &&
                latestDocumentsRef.current.some((d) => !d.isDeleted && d.id === id)
            );

      const citationLine = node.publicUrl
        ? `Source Reference: [[${node.name}]] ([Download](${node.publicUrl}))`
        : `Source Reference: [[${node.name}]]`;

      if (targetDocId && latestDocumentsRef.current.some((d) => d.id === targetDocId)) {
        const newBlock: ContentBlock = {
          id: `b-ref-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          type: 'paragraph',
          content: citationLine,
        };
        commitDocumentMutation(
          targetDocId,
          (doc) => ({
            ...doc,
            blocks: [...doc.blocks, newBlock],
          }),
          { flushNow: true }
        );
        setToastMessage(`Inserted reference to "${node.name}" into your note`);
        setTimeout(() => setToastMessage(null), 2600);
      } else {
        try {
          navigator.clipboard?.writeText(citationLine);
        } catch {}
        setToastMessage(`Copied reference "${node.name}" — open a note to paste it`);
        setTimeout(() => setToastMessage(null), 2800);
      }
    },
    [commitDocumentMutation, openTabDocIds]
  );

  const handleSaveReferenceFileContent = React.useCallback(
    (fileId: string, newContent: string) => {
      const nowTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      const sizeBytes = new TextEncoder().encode(newContent).length;
      const sizeLabel = `${Math.max(0.1, sizeBytes / 1024).toFixed(1)} KB`;
      const tabId = `ref-file:${fileId}`;
      let savedNode: FileTreeNode | undefined;

      setFloatingRefFile((prev) => {
        if (!prev || prev.id !== fileId) return prev;
        const { autoEdit: _drop, ...rest } = prev;
        savedNode = { ...rest, content: newContent, sizeBytes, size: sizeLabel, updatedAt: nowTime };
        return savedNode;
      });
      setReferenceTabsById((prev) => {
        const existing = prev[tabId];
        if (!existing) return prev;
        const { autoEdit: _drop, ...rest } = existing;
        savedNode = { ...rest, content: newContent, sizeBytes, size: sizeLabel, updatedAt: nowTime };
        return { ...prev, [tabId]: savedNode };
      });

      const treeKey = getRealtimeTreeStorageKey(isAuthenticatedSyncUser(user?.id) ? user?.id : null);
      try {
        const raw = localStorage.getItem(treeKey);
        if (raw) {
          const parsed: FileTreeNode[] = JSON.parse(raw);
          if (Array.isArray(parsed)) {
            const updatedTree = parsed.map((n) => {
              if (n.id !== fileId) return n;
              const { autoEdit: _drop, ...rest } = n;
              savedNode = { ...rest, content: newContent, sizeBytes, size: sizeLabel, updatedAt: nowTime };
              return savedNode;
            });
            localStorage.setItem(treeKey, JSON.stringify(updatedTree));
            try {
              const bc = new BroadcastChannel(`jottings_workspace_tree_${syncUserId || 'anon'}`);
              bc.postMessage({
                type: 'file_tree_sync',
                origin: `ref-viewer-${CLIENT_INSTANCE_ID}`,
                userId: syncUserId || 'anon',
                tree: updatedTree,
              });
              bc.close();
            } catch {}
          }
        }
      } catch {}

      if (savedNode && canUseCloudStorage(syncUserId)) {
        const record = {
          id: savedNode.id,
          workspaceId: savedNode.workspaceId,
          parentId: savedNode.parentId ?? null,
          name: savedNode.name,
          nodeType: savedNode.type,
          mimeType: savedNode.mimeType,
          language: savedNode.language,
          content: newContent,
          storagePath: savedNode.storagePath,
          publicUrl: savedNode.publicUrl,
          sizeBytes,
          sizeLabel,
          isExpanded: savedNode.isExpanded ?? true,
          isStarred: Boolean(savedNode.isStarred),
          isJottingFile: false,
        };
        if (isOffline || !checkIsOnline()) {
          enqueueOfflineAction({
            type: 'SAVE_WORKSPACE_FILE',
            userId: syncUserId,
            entityId: record.id,
            payload: record,
          });
          setOfflineQueueLength(getOfflineQueue().length);
        } else {
          void saveWorkspaceFile(syncUserId, record)
            .then((ok) => {
              if (ok) {
                removeOfflineActionsByTargets([{ domain: 'workspace_file', key: record.id }]);
              } else {
                enqueueOfflineAction({
                  type: 'SAVE_WORKSPACE_FILE',
                  userId: syncUserId,
                  entityId: record.id,
                  payload: record,
                });
              }
              setOfflineQueueLength(getOfflineQueue().length);
            })
            .catch(() => {});
        }
      }

      setToastMessage('Saved reference file changes');
      setTimeout(() => setToastMessage(null), 2200);
    },
    [syncUserId, isOffline]
  );

  const handleSelectDocument = (docId: string, options?: { preserveReadingMode?: boolean }) => {
    flushLocalDocsNow();
    if (dirtyDocIdsRef.current.size > 0 || cloudDocDebounceTimerRef.current !== null || cloudDocMaxWaitTimerRef.current !== null) {
      if (cloudDocDebounceTimerRef.current) {
        clearTimeout(cloudDocDebounceTimerRef.current);
        cloudDocDebounceTimerRef.current = null;
      }
      if (cloudDocMaxWaitTimerRef.current) {
        clearTimeout(cloudDocMaxWaitTimerRef.current);
        cloudDocMaxWaitTimerRef.current = null;
      }
      void flushDirtyDocsToCloudRef.current?.();
    }

    if (docId.startsWith('ref-file:')) {
      if (referenceTabsByIdRef.current[docId]) {
        setOpenTabDocIds((prev) => (prev.includes(docId) ? prev : [...prev, docId]));
        setCurrentDocId(docId);
        setViewMode('edit');
        setActiveView('notebook');
      }
      return;
    }

    if (docId === 'view-graph') {
      setCurrentDocId('view-graph');
      setOpenTabDocIds((prev) => (prev.includes('view-graph') ? prev : ['view-graph', ...prev]));
      setViewMode('graph');
      setActiveView('notebook');
      return;
    }

    const selectedDoc = documents.find((d) => d.id === docId);
    const targetWsId = selectedDoc ? getDocOwnerWorkspaceId(selectedDoc, workspaces) : activeWorkspaceId;

    if (selectedDoc && targetWsId && targetWsId !== activeWorkspaceId && workspaces.some((w) => w.id === targetWsId)) {
      saveWorkspaceTabSnapshot(activeWorkspaceId, openTabDocIds, currentDocId);
      setSelectedWorkspaceId(targetWsId);
      const targetWsDocs = activeDocuments.filter((d) => getDocOwnerWorkspaceId(d, workspaces) === targetWsId);
      const savedTarget = workspaceTabsRef.current[targetWsId]?.tabIds || [];
      const validTargetTabs = savedTarget.filter(
        (id) => id === 'view-graph' || targetWsDocs.some((d) => d.id === id)
      );
      setOpenTabDocIds(validTargetTabs.includes(docId) ? validTargetTabs : [...validTargetTabs, docId]);
    } else {
      setOpenTabDocIds((prev) => (prev.includes(docId) ? prev : [...prev, docId]));
    }

    setCurrentDocId(docId);
    setActiveView('notebook');

    const isCanvasFile =
      selectedDoc?.type === 'mindmap' ||
      docId.endsWith('-mindmap') ||
      selectedDoc?.title?.toLowerCase().endsWith('.canvas') ||
      selectedDoc?.tags?.includes('Canvas');

    const shouldKeepReadingMode =
      Boolean(options?.preserveReadingMode) && viewMode === 'reading' && !isCanvasFile;
    setViewMode(isCanvasFile ? 'mindmap' : shouldKeepReadingMode ? 'reading' : 'edit');
    if (isMobileViewport) {
      setIsLeftPanelOpen(false);
    }
  };

  // Preserve user's current left/right sidebar state when toggling Edit <-> Reading Mode
  // so entering Reading Mode never forcibly opens sidebars or shifts page width.

  const [isGraphTransitioning, setIsGraphTransitioning] = useState(false);

  const handleOpenFullGraphAnimated = () => {
    setIsGraphTransitioning(true);
    handleSetViewMode('graph');
    setTimeout(() => setIsGraphTransitioning(false), 850);
  };

  const handleSetViewMode = (mode: 'edit' | 'reading' | 'mindmap' | 'graph', targetDocIdInput?: string) => {
    if (mode === 'graph') {
      setViewMode('graph');
      setActiveView('notebook');
      setOpenTabDocIds((prev) => (prev.includes('view-graph') ? prev : ['view-graph', ...prev]));
      setCurrentDocId('view-graph');
      return;
    }

    if (mode === 'mindmap') {
      const activeDoc =
        latestDocumentsRef.current.find((d) => d.id === (targetDocIdInput || currentDocId)) ||
        currentDoc;
      if (!activeDoc) {
        setViewMode('mindmap');
        setActiveView('notebook');
        return;
      }

      // If already on a Mindmap document
      if (activeDoc.tags?.includes('Mindmap') || activeDoc.id.includes('-mindmap') || activeDoc.title?.toLowerCase().endsWith('.canvas') || activeDoc.blocks.some((b) => b.type === 'mindmap')) {
        setViewMode('mindmap');
        setActiveView('notebook');
        return;
      }

      // Check if a dedicated Mind Map document tab already exists for this document
      const mindmapDocId = `${activeDoc.id}-mindmap`;
      const existingMindmapDoc = latestDocumentsRef.current.find((d) => d.id === mindmapDocId);

      if (existingMindmapDoc) {
        if (!openTabDocIds.includes(existingMindmapDoc.id)) {
          setOpenTabDocIds((prev) => [...prev, existingMindmapDoc.id]);
        }
        setCurrentDocId(existingMindmapDoc.id);
        setViewMode('mindmap');
        setActiveView('notebook');
      } else {
        // Create new dedicated Mind Map document tab & save it as a new file with .canvas extension
        let canvasTitle = activeDoc.title || 'Untitled';
        if (!canvasTitle.toLowerCase().endsWith('.canvas')) {
          canvasTitle = `${canvasTitle.replace(/\s*\((Mind Map|Canvas)\)/i, '')}.canvas`;
        }

        const mindmapDoc: JotDocument = {
          id: mindmapDocId,
          title: canvasTitle,
          author: activeDoc.author || user?.name || 'User',
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          tags: [...(activeDoc.tags || []).filter((t) => t !== 'Mindmap'), 'Mindmap'],
          workspaceId: activeDoc.workspaceId,
          blocks: [
            {
              id: `blk-mm-${Date.now()}`,
              type: 'mindmap',
              content: canvasTitle.replace(/\.canvas$/i, ''),
              mindmapData: {
                id: 'node-root',
                text: canvasTitle.replace(/\.canvas$/i, ''),
                children: (activeDoc.blocks || [])
                  .filter((b) => b.type === 'heading' || (b.type === 'paragraph' && b.content?.trim()))
                  .slice(0, 12)
                  .map((b, idx) => ({
                    id: `node-${idx}-${Math.random().toString(36).substring(2, 5)}`,
                    text: b.content?.slice(0, 50) || `Branch ${idx + 1}`,
                  })),
              },
            },
          ],
        };

        const committed = commitNewDocuments([mindmapDoc], { flushNow: true })[0] || mindmapDoc;
        setOpenTabDocIds((prev) => (prev.includes(committed.id) ? prev : [...prev, committed.id]));
        setCurrentDocId(committed.id);
        setViewMode('mindmap');
        setActiveView('notebook');

        setToastMessage(`Saved & opened dedicated Interactive Mind Map Canvas tab "${committed.title}"`);
        setTimeout(() => setToastMessage(null), 3000);
      }
    } else if (mode === 'reading') {
      if (targetDocIdInput && targetDocIdInput !== 'view-graph') {
        const targetDoc = latestDocumentsRef.current.find((d) => d.id === targetDocIdInput);
        if (targetDoc) {
          const targetWsId = getDocOwnerWorkspaceId(targetDoc, workspacesRef.current);
          if (
            targetWsId &&
            targetWsId !== activeWorkspaceId &&
            workspacesRef.current.some((w) => w.id === targetWsId)
          ) {
            saveWorkspaceTabSnapshot(activeWorkspaceId, openTabDocIds, currentDocId);
            setSelectedWorkspaceId(targetWsId);
            const targetWsDocs = activeDocuments.filter(
              (d) => getDocOwnerWorkspaceId(d, workspacesRef.current) === targetWsId
            );
            const savedTarget = workspaceTabsRef.current[targetWsId]?.tabIds || [];
            const validTargetTabs = savedTarget.filter(
              (id) => id === 'view-graph' || targetWsDocs.some((d) => d.id === id)
            );
            setOpenTabDocIds(
              validTargetTabs.includes(targetDocIdInput)
                ? validTargetTabs
                : [...validTargetTabs, targetDocIdInput]
            );
          } else {
            setOpenTabDocIds((prev) =>
              prev.includes(targetDocIdInput) ? prev : [...prev, targetDocIdInput]
            );
          }
          setCurrentDocId(targetDocIdInput);
        }
      }
      setViewMode('reading');
      setActiveView('notebook');
    } else {
      setViewMode(mode);
      setActiveView('notebook');
    }
  };

  const handleCloseTab = (docId: string) => {
    if (docId.startsWith('ref-file:')) {
      setReferenceTabsById((prev) => {
        if (!prev[docId]) return prev;
        const copy = { ...prev };
        delete copy[docId];
        return copy;
      });
    }
    setOpenTabDocIds((prev) => {
      const filtered = prev.filter((id) => id !== docId);
      if (filtered.length === 0) {
        if (currentDocId === docId || currentDocId) {
          setCurrentDocId('');
          setViewMode('edit');
        }
        return [];
      }
      if (currentDocId === docId) {
        const nextDocId = filtered[filtered.length - 1];
        setCurrentDocId(nextDocId);
        if (nextDocId === 'view-graph') {
          setViewMode('graph');
        } else if (nextDocId.startsWith('ref-file:')) {
          setViewMode('edit');
        } else {
          const nextDoc = activeDocuments.find((d) => d.id === nextDocId);
          const isCanvas =
            nextDoc?.type === 'mindmap' ||
            nextDocId.endsWith('-mindmap') ||
            nextDoc?.title?.toLowerCase().endsWith('.canvas') ||
            nextDoc?.tags?.includes('Canvas');
          setViewMode(isCanvas ? 'mindmap' : 'edit');
        }
      }
      return filtered;
    });
  };

  const handleReorderTabs = (newTabIds: string[]) => {
    setOpenTabDocIds(newTabIds);
  };

  const handleMoveDocumentsToTrash = async (docIds: string[]) => {
    if (!docIds || docIds.length === 0) return;
    const nowIso = new Date().toISOString();
    const trashedDocs: JotDocument[] = [];
    let nextActiveDocs: JotDocument[] = [];

    docIds.forEach((id) => markLocalDirty(id));

    setDocuments((prev) => {
      const updated = prev.map((d) => {
        if (!docIds.includes(d.id)) return d;
        const trashed: JotDocument = {
          ...d,
          isDeleted: true,
          deletedAt: nowIso,
          deletedFromWorkspaceId: d.workspaceId || d.deletedFromWorkspaceId,
          updatedAt: nowIso,
          updatedBy: CLIENT_INSTANCE_ID,
        };
        trashedDocs.push(trashed);
        return trashed;
      });
      nextActiveDocs = updated.filter((d) => !d.isDeleted);
      saveDocsToLocalStorage(updated);
      return updated;
    });

    setOpenTabDocIds((prev) => prev.filter((id) => !docIds.includes(id)));
    for (const [wsKey, snap] of Object.entries(workspaceTabsRef.current)) {
      const nextTabs = snap.tabIds.filter((id) => !docIds.includes(id));
      workspaceTabsRef.current[wsKey] = {
        tabIds: nextTabs,
        activeDocId: docIds.includes(snap.activeDocId) ? nextTabs[0] || '' : snap.activeDocId,
      };
    }
    writeWorkspaceTabsSnapshot(syncUserId, workspaceTabsRef.current);

    let updatedWsList: Workspace[] = [];
    setWorkspaces((prev) => {
      updatedWsList = prev.map((w) => {
        const hadAny = (w.documentIds || []).some((id) => docIds.includes(id));
        if (!hadAny) return w;
        return {
          ...w,
          documentIds: (w.documentIds || []).filter((id) => !docIds.includes(id)),
          updatedAt: nowIso,
        };
      });
      return updatedWsList;
    });

    if (docIds.includes(currentDocId)) {
      const remainingOpen = openTabDocIds.filter((id) => !docIds.includes(id));
      setCurrentDocId(remainingOpen[remainingOpen.length - 1] || '');
    }

    if (trashedDocs.length > 0) {
      const syncedIds = await saveUserNotebooksBatch(syncUserId, trashedDocs);
      const syncedSet = new Set(syncedIds);
      trashedDocs.forEach((td) => {
        if (syncedSet.has(td.id)) {
          lastSavedContentRef.current[td.id] = getDocFingerprint(td);
        } else {
          enqueueOfflineAction({ type: 'SAVE_DOC', userId: syncUserId, entityId: td.id, docData: td });
        }
      });
      setOfflineQueueLength(getOfflineQueue().length);
    }

    setToastMessage(
      trashedDocs.length === 1
        ? `Moved "${trashedDocs[0].title || 'Untitled Jotting'}" to Trash Bin.`
        : `Moved ${trashedDocs.length} jottings to Trash Bin.`
    );
    setTimeout(() => setToastMessage(null), 3200);
  };

  const permanentlyDeleteDocuments = async (docIds: string[]) => {
    if (!docIds || docIds.length === 0) return;
    const requestedIds = [...docIds];
    const confirmedIds: string[] = [];
    for (const id of requestedIds) {
      const doc = latestDocumentsRef.current.find(d => d.id === id);
      if (await deleteUserNotebook(getActiveVaultCacheOwner() || syncUserId, id, doc?.revision ?? 0)) confirmedIds.push(id);
    }
    docIds = confirmedIds;
    if (confirmedIds.length !== requestedIds.length) setToastMessage('Some notes could not be safely deleted. They remain in Trash.');
    if (docIds.length === 0) return;
    setDocuments((prev) => {
      const nextAll = prev.filter((d) => !docIds.includes(d.id));
      saveDocsToLocalStorage(nextAll);
      return nextAll;
    });

    setOpenTabDocIds((prev) => prev.filter((id) => !docIds.includes(id)));
    for (const [wsKey, snap] of Object.entries(workspaceTabsRef.current)) {
      const nextTabs = snap.tabIds.filter((id) => !docIds.includes(id));
      workspaceTabsRef.current[wsKey] = {
        tabIds: nextTabs,
        activeDocId: docIds.includes(snap.activeDocId) ? nextTabs[0] || '' : snap.activeDocId,
      };
    }
    writeWorkspaceTabsSnapshot(syncUserId, workspaceTabsRef.current);
    setWorkspaces((prev) =>
      prev.map((w) => ({
        ...w,
        documentIds: (w.documentIds || []).filter((id) => !docIds.includes(id)),
        updatedAt: new Date().toISOString(),
      }))
    );

    if (docIds.includes(currentDocId)) {
      const remainingOpen = openTabDocIds.filter((id) => !docIds.includes(id));
      setCurrentDocId(remainingOpen[remainingOpen.length - 1] || '');
    }

    for (const id of docIds) delete lastSavedContentRef.current[id];
    removeOfflineActionsByTargets(docIds.map(id => ({ domain: 'doc', key: id })));
    setOfflineQueueLength(getOfflineQueue().length);
  };

  const handleRestoreFromTrash = async (docIds: string[]) => {
    if (!docIds || docIds.length === 0) return;
    setIsTrashBusy(true);
    try {
      const nowIso = new Date().toISOString();
      const restoredDocs: JotDocument[] = [];
      const fallbackWsId = activeWorkspaceId || workspacesRef.current[0]?.id || 'ws-default-my-workspace';

      docIds.forEach((id) => markLocalDirty(id));

      setDocuments((prev) => {
        const nextAll = prev.map((d) => {
          if (!docIds.includes(d.id)) return d;
          const targetWsId =
            (d.deletedFromWorkspaceId && workspacesRef.current.some((w) => w.id === d.deletedFromWorkspaceId)
              ? d.deletedFromWorkspaceId
              : d.workspaceId && workspacesRef.current.some((w) => w.id === d.workspaceId)
              ? d.workspaceId
              : fallbackWsId);
          const restored: JotDocument = {
            ...d,
            isDeleted: false,
            deletedAt: undefined,
            deletedFromWorkspaceId: undefined,
            workspaceId: targetWsId,
            updatedAt: nowIso,
            updatedBy: CLIENT_INSTANCE_ID,
          };
          restoredDocs.push(restored);
          return restored;
        });
        saveDocsToLocalStorage(nextAll);
        return nextAll;
      });

      const changedWorkspaces: Workspace[] = [];
      setWorkspaces((prev) =>
        prev.map((w) => {
          const toAdd = restoredDocs
            .filter((rd) => rd.workspaceId === w.id && !(w.documentIds || []).includes(rd.id))
            .map((rd) => rd.id);
          if (toAdd.length === 0) return w;
          const updatedWs = {
            ...w,
            documentIds: [...(w.documentIds || []), ...toAdd],
            updatedAt: nowIso,
          };
          changedWorkspaces.push(updatedWs);
          return updatedWs;
        })
      );

      if (restoredDocs.length > 0) {
        const syncedIds = await saveUserNotebooksBatch(syncUserId, restoredDocs);
        const syncedSet = new Set(syncedIds);
        restoredDocs.forEach((rd) => {
          if (syncedSet.has(rd.id)) {
            lastSavedContentRef.current[rd.id] = getDocFingerprint(rd);
          } else {
            enqueueOfflineAction({ type: 'SAVE_DOC', userId: syncUserId, entityId: rd.id, docData: rd });
          }
        });
        if (changedWorkspaces.length > 0) {
          await saveUserWorkspacesBatch(syncUserId, changedWorkspaces);
        }
        setOfflineQueueLength(getOfflineQueue().length);
      }

      if (restoredDocs.length === 1) {
        setCurrentDocId(restoredDocs[0].id);
        setOpenTabDocIds((prev) => (prev.includes(restoredDocs[0].id) ? prev : [...prev, restoredDocs[0].id]));
        setActiveView('notebook');
        setIsTrashBinOpen(false);
      } else if (trashedDocuments.length <= docIds.length) {
        setIsTrashBinOpen(false);
      }

      setToastMessage(
        restoredDocs.length === 1
          ? `Restored "${restoredDocs[0].title || 'Untitled Jotting'}" from Trash.`
          : `Restored ${restoredDocs.length} jottings from Trash.`
      );
      setTimeout(() => setToastMessage(null), 3200);
    } finally {
      setIsTrashBusy(false);
    }
  };

  const handlePermanentDeleteFromTrash = async (docIds: string[]) => {
    if (!docIds || docIds.length === 0) return;
    setIsTrashBusy(true);
    try {
      await permanentlyDeleteDocuments(docIds);
      setToastMessage(
        docIds.length === 1
          ? 'Jotting permanently deleted.'
          : `${docIds.length} jottings permanently deleted.`
      );
      setTimeout(() => setToastMessage(null), 3000);
    } finally {
      setIsTrashBusy(false);
    }
  };

  const handleEmptyTrash = async () => {
    const ids = trashedDocuments.map((d) => d.id);
    if (ids.length === 0) return;
    setIsTrashBusy(true);
    try {
      await permanentlyDeleteDocuments(ids);
      setIsTrashBinOpen(false);
      setToastMessage(`Trash Bin emptied (${ids.length} jotting(s) permanently deleted).`);
      setTimeout(() => setToastMessage(null), 3200);
    } finally {
      setIsTrashBusy(false);
    }
  };

  const requestDeleteDocuments = (docIds: string[]) => {
    if (!docIds || docIds.length === 0) return;
    const targets = activeDocuments.filter((d) => docIds.includes(d.id));
    if (targets.length === 0) return;
    const strategy: 'trash' | 'permanent' =
      jottingSettings.deleteStrategy === 'permanent' ? 'permanent' : 'trash';
    setDeleteConfirmInput('');
    setPendingDeleteConfirm({
      docIds: targets.map((t) => t.id),
      titles: targets.map((t) => t.title || 'Untitled Jotting'),
      strategy,
    });
  };

  const executeConfirmedDelete = async () => {
    if (!pendingDeleteConfirm || isDeletingConfirmed) return;
    const { docIds, titles, strategy } = pendingDeleteConfirm;
    const expectedConfirmText =
      docIds.length === 1
        ? (titles[0] || 'Untitled Jotting').trim()
        : `DELETE ${docIds.length} JOTTINGS`;
    if (deleteConfirmInput.trim() !== expectedConfirmText) {
      return;
    }

    setIsDeletingConfirmed(true);
    try {
      if (strategy === 'permanent') {
        await permanentlyDeleteDocuments(docIds);
        setToastMessage(
          docIds.length === 1
            ? 'Jotting permanently deleted.'
            : `${docIds.length} jottings permanently deleted.`
        );
        setTimeout(() => setToastMessage(null), 3000);
      } else {
        await handleMoveDocumentsToTrash(docIds);
      }
      setPendingDeleteConfirm(null);
      setDeleteConfirmInput('');
    } finally {
      setIsDeletingConfirmed(false);
    }
  };

  const handleDeleteNotebook = (docId: string) => {
    requestDeleteDocuments([docId]);
  };

  const handleDeleteMultipleNotebooks = (docIds: string[]) => {
    requestDeleteDocuments(docIds);
  };

  const handleNewDocument = (targetWorkspaceId?: string) => {
    const isDev = isDeveloperAccount(user?.email);
    const activeCap = getPlanStorageLimitBytes(userPlan, user?.email);
    const currentBytes = storageUsedBytes;

    // Only enforce Supabase Cloud DB storage quotas when actively using Pro Cloud Mode.
    // Free Local Folder Mode stores unlimited notes directly in the user's desktop folder.
    if (isProCloudMode && !isDev && currentBytes >= activeCap) {
      setToastMessage(
        `Cloud storage limit reached (${formatBytesCompact(currentBytes)} / ${formatBytesCompact(activeCap)}). Clean up files or upgrade your plan to expand space.`
      );
      setTimeout(() => setToastMessage(null), 4500);
      setIsPlanModalOpen(true);
      return;
    }


    const defaultTitle = 'Untitled jotting';
    const chosenWsId = targetWorkspaceId || activeWorkspaceId || 'ws-default-my-workspace';
    const newId = `doc-${Date.now()}`;
    const newDoc: JotDocument = {
      id: newId,
      title: defaultTitle,
      author: user?.name || user?.email?.split('@')[0] || 'Engineer',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      tags: ['Jotting'],
      workspaceId: chosenWsId,
      blocks: [
        {
          id: `b-banner-${Date.now()}`,
          type: 'banner',
          bannerTitle: defaultTitle,
          imageUrl: generateRandomGrainyBanner(theme === 'light' ? 'light' : 'dark').url,
          bannerBgOverlay: theme === 'light' ? 'light' : 'dark',
          bannerBorderColor: theme === 'light' ? '#0284c7' : '#38bdf8',
          bannerBorderWidth: '1px',
          useCustomSummary: true,
          customSummary: 'Write your notes here...',
          content: 'Write your notes here...',
        },
        {
          id: `b-${Date.now()}-1`,
          type: 'heading',
          headingLevel: 1,
          content: '1. Introduction & Objectives',
        },
        {
          id: `b-${Date.now()}-2`,
          type: 'paragraph',
          content: 'Type engineering notes, equations, or insert code blocks below.',
        },
      ],
    };

    const committedDoc = commitNewDocuments([newDoc], { flushNow: true })[0] || newDoc;
    if (chosenWsId !== activeWorkspaceId && workspaces.some((w) => w.id === chosenWsId)) {
      saveWorkspaceTabSnapshot(activeWorkspaceId, openTabDocIds, currentDocId);
      setSelectedWorkspaceId(chosenWsId);
      const targetWsDocs = activeDocuments.filter((d) => getDocOwnerWorkspaceId(d, workspaces) === chosenWsId);
      const savedTarget = (workspaceTabsRef.current[chosenWsId]?.tabIds || []).filter(
        (id) => id === 'view-graph' || targetWsDocs.some((d) => d.id === id)
      );
      setOpenTabDocIds(savedTarget.includes(committedDoc.id) ? savedTarget : [...savedTarget, committedDoc.id]);
    } else {
      setOpenTabDocIds((prev) => (prev.includes(committedDoc.id) ? prev : [...prev, committedDoc.id]));
    }

    let updatedTargetWs: Workspace | null = null;
    setWorkspaces((prev) =>
      prev.map((w) => {
        if (w.id === chosenWsId) {
          const docIds = w.documentIds || [];
          if (!docIds.includes(committedDoc.id)) {
            updatedTargetWs = { ...w, documentIds: [...docIds, committedDoc.id], updatedAt: new Date().toISOString() };
            return updatedTargetWs;
          }
        }
        return w;
      })
    );

    setCurrentDocId(committedDoc.id);
    setViewMode('edit');
    setActiveView('notebook');
    setIsLeftPanelOpen(false);
    setIsRightPanelOpen(false);

    if (updatedTargetWs) {
      saveUserWorkspace(syncUserId, updatedTargetWs);
    }

  };

  const handleCreateLinkedDocument = async (
    title: string,
    parentDocId?: string,
    explicitWorkspaceId?: string,
    customInitialBlocks?: ContentBlock[]
  ) => {
    const isDev = isDeveloperAccount(user?.email);
    const activeCap = getPlanStorageLimitBytes(userPlan, user?.email);
    const currentBytes = storageUsedBytes;

    if (isProCloudMode && !isDev && currentBytes >= activeCap) {
      setToastMessage(
        `Storage limit reached (${formatBytesCompact(currentBytes)} / ${formatBytesCompact(activeCap)}). Clean up files or upgrade your plan to expand space.`
      );
      setTimeout(() => setToastMessage(null), 4500);
      setIsPlanModalOpen(true);
      return;
    }

    const defaultTitle = title.trim() || 'Untitled Jotting';
    const isCanvasTitle = defaultTitle.toLowerCase().endsWith('.canvas');
    const parentDoc = parentDocId ? latestDocumentsRef.current.find((d) => d.id === parentDocId) : undefined;
    const chosenWsId = explicitWorkspaceId || parentDoc?.workspaceId || activeWorkspaceId || 'ws-default-my-workspace';
    const linkedDocId = `doc-${Date.now()}${isCanvasTitle ? '-mindmap' : ''}`;
    const newDoc: JotDocument = {
      id: linkedDocId,
      title: defaultTitle,
      author: user?.name || user?.email?.split('@')[0] || 'Engineer',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      tags: isCanvasTitle ? ['Mindmap', 'Canvas'] : parentDoc ? ['Concept', 'Linked'] : ['Jotting'],
      ...(isCanvasTitle ? { type: 'mindmap' } : {}),
      workspaceId: chosenWsId,
      blocks:
        isCanvasTitle
          ? [
              {
                id: `b-mindmap-${Date.now()}`,
                type: 'mindmap' as const,
                content: defaultTitle,
                mindmapData: {
                  id: 'root',
                  text: defaultTitle.replace(/\.canvas$/i, ''),
                  children: [],
                },
              },
            ]
          : customInitialBlocks && customInitialBlocks.length > 0
          ? customInitialBlocks
          : parentDoc
          ? [
              {
                id: `b-banner-${Date.now()}`,
                type: 'banner',
                bannerTitle: defaultTitle,
                imageUrl: generateRandomGrainyBanner(theme === 'light' ? 'light' : 'dark').url,
                bannerBgOverlay: theme === 'light' ? 'light' : 'dark',
                bannerBorderColor: theme === 'light' ? '#0284c7' : '#38bdf8',
                bannerBorderWidth: '1px',
                useCustomSummary: true,
                customSummary: `Linked concept created from Knowledge Graph. Linked parent: [[${parentDoc.title}]]`,
                content: `Linked concept created from Knowledge Graph. Linked parent: [[${parentDoc.title}]]`,
              },
              {
                id: `b-${Date.now()}-1`,
                type: 'paragraph',
                content: `This concept notebook is bi-directionally linked to [[${parentDoc.title}]].`,
              },
            ]
          : [
              {
                id: `b-${Date.now()}-1`,
                type: 'heading',
                headingLevel: 1,
                content: defaultTitle,
              },
              {
                id: `b-${Date.now()}-2`,
                type: 'paragraph',
                content: '',
              },
            ],
    };

    if (parentDoc) {
      const linkBlock: ContentBlock = {
        id: `b-wikilink-${Date.now()}`,
        type: 'paragraph',
        content: `Linked concept star: [[${defaultTitle}]]`,
      };
      commitDocumentMutation(
        parentDoc.id,
        (doc) => ({
          ...doc,
          blocks: [...doc.blocks, linkBlock],
        }),
        { flushNow: false }
      );
    }

    const committedDoc = commitNewDocuments([newDoc], { flushNow: true })[0] || newDoc;

    if (chosenWsId !== activeWorkspaceId && workspaces.some((w) => w.id === chosenWsId)) {
      saveWorkspaceTabSnapshot(activeWorkspaceId, openTabDocIds, currentDocId);
      setSelectedWorkspaceId(chosenWsId);
      const targetWsDocs = activeDocuments.filter((d) => getDocOwnerWorkspaceId(d, workspaces) === chosenWsId);
      const savedTarget = (workspaceTabsRef.current[chosenWsId]?.tabIds || []).filter(
        (id) => id === 'view-graph' || targetWsDocs.some((d) => d.id === id)
      );
      setOpenTabDocIds(savedTarget.includes(committedDoc.id) ? savedTarget : [...savedTarget, committedDoc.id]);
    } else {
      setOpenTabDocIds((prev) => (prev.includes(committedDoc.id) ? prev : [...prev, committedDoc.id]));
    }
    setCurrentDocId(committedDoc.id);
    setViewMode(isCanvasTitle ? 'mindmap' : 'edit');
    setActiveView('notebook');

    let updatedWs: Workspace | null = null;
    setWorkspaces((prev) =>
      prev.map((w) => {
        if (w.id === chosenWsId) {
          const docIds = w.documentIds || [];
          if (!docIds.includes(committedDoc.id)) {
            updatedWs = { ...w, documentIds: [...docIds, committedDoc.id], updatedAt: new Date().toISOString() };
            return updatedWs;
          }
        }
        return w;
      })
    );

    if (updatedWs) {
      await saveUserWorkspace(syncUserId, updatedWs);
    }
    setToastMessage(`Created note "${defaultTitle}" (${defaultTitle}.md)`);
    setTimeout(() => setToastMessage(null), 3000);
    return committedDoc;
  };

  const handleCreateDailyNote = async () => {
    const today = new Date().toISOString().slice(0, 10);
    const title = `Daily Note · ${today}`;
    const existing = latestDocumentsRef.current.find(
      (d) => !d.isDeleted && getDocOwnerWorkspaceId(d, workspaces) === activeWorkspaceId && d.title === title
    );
    if (existing) {
      handleSelectDocument(existing.id);
      return;
    }
    const nowId = Date.now();
    await handleCreateLinkedDocument(title, undefined, activeWorkspaceId, [
      { id: `b-daily-h-${nowId}`, type: 'heading', headingLevel: 1, content: title },
      { id: `b-daily-goals-${nowId}`, type: 'todo', checked: false, content: 'Top priority for today' },
      { id: `b-daily-log-${nowId}`, type: 'paragraph', content: '' },
    ]);
  };

  const handleOpenReferenceAttachment = React.useCallback(
    (att: Attachment) => {
      handleOpenReferenceFile({
        id: att.id,
        name: att.name,
        type: 'file',
        parentId: null,
        workspaceId: activeWorkspaceId,
        publicUrl: att.publicUrl || att.url,
        storagePath: att.storagePath,
        mimeType: att.mimeType || (att.type === 'pdf' ? 'application/pdf' : undefined),
        sizeBytes: att.sizeBytes,
        size: att.size,
        updatedAt: att.uploadedAt || att.addedAt,
      });
    },
    [activeWorkspaceId, handleOpenReferenceFile]
  );

  const handleAddConceptWikilink = async (conceptTitle: string, targetDocId?: string) => {
    const targetId = targetDocId || currentDocIdRef.current;
    if (!targetId || !conceptTitle.trim()) return;

    const newBlock: ContentBlock = {
      id: `b-wikilink-${Date.now()}`,
      type: 'paragraph',
      content: `Realtime concept link: [[${conceptTitle.trim()}]]`,
    };
    commitDocumentMutation(
      targetId,
      (doc) => ({
        ...doc,
        blocks: [...doc.blocks, newBlock],
      }),
      { flushNow: true }
    );
    setToastMessage(`Added [[${conceptTitle.trim()}]] link in realtime!`);
    setTimeout(() => setToastMessage(null), 3000);
  };

  const handleApplyTemplate = (templateBlocks: ContentBlock[], title: string, mode: 'new' | 'replace' | 'append') => {
    if (mode === 'new' || !currentDocIdRef.current) {
      const newDoc: JotDocument = {
        id: `doc-tmpl-${Date.now()}`,
        title: title || 'New Jotting from Template',
        author: user?.name || user?.email?.split('@')[0] || 'Engineer',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        tags: ['Template', 'Jotting'],
        workspaceId: activeWorkspaceId,
        blocks: JSON.parse(JSON.stringify(templateBlocks)),
      };
      const committed = commitNewDocuments([newDoc], { flushNow: true })[0] || newDoc;
      setOpenTabDocIds((prev) => (prev.includes(committed.id) ? prev : [...prev, committed.id]));
      setCurrentDocId(committed.id);
      setActiveView('notebook');
    } else {
      commitDocumentMutation(
        currentDocIdRef.current,
        (doc) => {
          const clonedBlocks = JSON.parse(JSON.stringify(templateBlocks));
          return {
            ...doc,
            blocks: mode === 'replace' ? clonedBlocks : [...doc.blocks, ...clonedBlocks],
          };
        },
        { flushNow: true }
      );
      setActiveView('notebook');
    }
    setToastMessage(`Applied template "${title}" successfully!`);
    setTimeout(() => setToastMessage(null), 3000);
  };

  const handleAppendImagenImageBlock = (imageUrl: string, caption?: string) => {
    const newBlock: ContentBlock = {
      id: `blk-img-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      type: 'image',
      imageUrl,
      caption: caption || 'Imagen 3 Generated Asset',
      imageWidth: 600,
      imageWrap: 'center',
    };
    commitDocumentMutation(
      currentDoc?.id || currentDocIdRef.current,
      (doc) => ({
        ...doc,
        blocks: [...doc.blocks, newBlock],
      }),
      { flushNow: true }
    );
    setToastMessage('AI Image block appended to document!');
    setTimeout(() => setToastMessage(null), 3000);
  };

  const handleUpdateTitle = (newTitle: string) => {
    const targetId = currentDoc?.id || currentDocIdRef.current;
    const liveDoc = latestDocumentsRef.current.find((d) => d.id === targetId) || currentDoc;
    if (liveDoc) {
      pushSnapshot(liveDoc, 'Rename title', true);
    }
    commitDocumentMutation(
      targetId,
      (doc) => ({
        ...doc,
        title: newTitle,
        blocks: doc.blocks.map((b) =>
          b.type === 'banner' ? { ...b, bannerTitle: newTitle } : b
        ),
      }),
      { flushNow: false }
    );
    addAssistantActionLog({
      actionType: 'title_update',
      description: `Updated document title to "${newTitle}"`,
      reasoning: 'Document title was renamed to reflect new topic scope.',
      targetDocId: targetId,
      targetDocTitle: newTitle,
    });
  };

  const handleUpdateTags = (newTags: string[]) => {
    commitDocumentMutation(
      currentDoc?.id || currentDocIdRef.current,
      (doc) => ({ ...doc, tags: newTags }),
      { flushNow: false }
    );
  };

  const handleUpdateProperties = (properties: DocumentProperty[]) => {
    commitDocumentMutation(
      currentDoc?.id || currentDocIdRef.current,
      (doc) => {
        const tagsProp = properties.find((p) => p.type === 'tags' || p.key.toLowerCase() === 'tags');
        const nextTags = tagsProp && Array.isArray(tagsProp.value) ? tagsProp.value : doc.tags;
        return {
          ...doc,
          properties,
          tags: nextTags,
        };
      },
      { flushNow: false }
    );
  };

  const handleUpdateTagsAndWorkspace = (docId: string, newTags: string[], targetWorkspaceIdOrName?: string) => {
    let matchedWsId = targetWorkspaceIdOrName;
    if (targetWorkspaceIdOrName) {
      const found = workspaces.find((w) => w.id === targetWorkspaceIdOrName || w.name.toLowerCase() === targetWorkspaceIdOrName.toLowerCase());
      if (found) {
        matchedWsId = found.id;
      }
    }

    commitDocumentMutation(
      docId,
      (doc) => ({
        ...doc,
        tags: Array.isArray(newTags) ? newTags : doc.tags,
        workspaceId: matchedWsId || doc.workspaceId,
      }),
      { flushNow: false }
    );

    if (matchedWsId) {
      setWorkspaces((prev) =>
        prev.map((w) => {
          if (w.id === matchedWsId) {
            const docIds = w.documentIds || [];
            if (!docIds.includes(docId)) {
              return { ...w, documentIds: [...docIds, docId], updatedAt: new Date().toISOString() };
            }
          }
          return w;
        })
      );
    }
  };

  const handleReplaceDocBlocks = (docId: string, newBlocks: ContentBlock[], newTitle?: string) => {
    commitDocumentMutation(
      docId,
      (doc) => {
        const nextTitle = typeof newTitle === 'string' && newTitle.trim() ? newTitle.trim() : doc.title;
        const blocksWithTitle =
          typeof newTitle === 'string' && newTitle.trim()
            ? newBlocks.map((b) => (b.type === 'banner' ? { ...b, bannerTitle: nextTitle } : b))
            : newBlocks;
        return {
          ...doc,
          title: nextTitle,
          blocks: blocksWithTitle,
        };
      },
      { flushNow: false }
    );
  };

  const handleReplaceActiveDocBlocks = (newBlocks: ContentBlock[], newTitle?: string, targetDocId?: string) => {
    const resolvedDocId = targetDocId || currentDoc?.id || currentDocIdRef.current;
    if (!resolvedDocId) return;
    const liveDoc = latestDocumentsRef.current.find((d) => d.id === resolvedDocId) || currentDoc;
    if (liveDoc) {
      pushSnapshot(liveDoc, 'Edit source markdown', true, { kind: 'edit' });
    }
    handleReplaceDocBlocks(resolvedDocId, newBlocks, newTitle);
  };

  const handleUpdateBlock = (blockId: string, updatedBlock: Partial<ContentBlock>) => {
    const docIdToTarget = currentDoc?.id || currentDocIdRef.current;
    if (!docIdToTarget) return;

    const liveDoc = latestDocumentsRef.current.find((d) => d.id === docIdToTarget) || currentDoc;
    const layoutOnlyKeys = new Set([
      'blockWidthPx',
      'blockLeftMarginPx',
      'blockRightMarginPx',
      'blockHeightPx',
      'layoutRowId',
      'imageWidth',
      'imageWrap',
    ]);
    const updatedKeys = Object.keys(updatedBlock);
    const isLayoutUpdate =
      updatedKeys.length > 0 && updatedKeys.every((k) => layoutOnlyKeys.has(k));

    if (liveDoc) {
      if (isLayoutUpdate) {
        if (!isScaleTransactionActiveRef.current && !batchLayoutLockRef.current) {
          const committedDragSnap = commitPendingScaleSnapshotIfNeeded();
          if (!committedDragSnap) {
            pushSnapshot(liveDoc, 'Resize block', false, { kind: 'layout' });
          }
        }
      } else {
        pushSnapshot(liveDoc, 'Edit block text', true, { kind: 'edit' });
      }
    }

    commitDocumentMutation(
      docIdToTarget,
      (doc) => ({
        ...doc,
        blocks: doc.blocks.map((block) =>
          block.id === blockId ? { ...block, ...updatedBlock } : block
        ),
      }),
      { flushNow: false }
    );
  };

  const handleInsertBlocks = (
    newBlocks: ContentBlock[],
    targetBlockId?: string,
    options?: { replaceIfEmpty?: boolean }
  ) => {
    const docIdToTarget = currentDoc?.id || currentDocIdRef.current;
    const liveDoc = latestDocumentsRef.current.find((d) => d.id === docIdToTarget) || currentDoc;
    if (liveDoc) {
      pushSnapshot(liveDoc, 'Insert content blocks', false);
    }
    const shouldReplaceIfEmpty = options?.replaceIfEmpty ?? true;
    commitDocumentMutation(
      docIdToTarget,
      (doc) => {
        const existing = [...doc.blocks];
        const targetIdx = targetBlockId ? existing.findIndex((b) => b.id === targetBlockId) : -1;

        if (targetIdx !== -1) {
          const targetBlock = existing[targetIdx];
          if (
            shouldReplaceIfEmpty &&
            targetBlock.type === 'paragraph' &&
            (!targetBlock.content || targetBlock.content.trim() === '')
          ) {
            existing.splice(targetIdx, 1, ...newBlocks);
          } else {
            existing.splice(targetIdx + 1, 0, ...newBlocks);
          }
        } else {
          existing.push(...newBlocks);
        }

        return {
          ...doc,
          blocks: existing,
        };
      },
      { flushNow: false }
    );
    addAssistantActionLog({
      actionType: 'block_insert',
      description: `Inserted ${newBlocks.length} content block(s) into current notebook`,
      reasoning: 'Appended content blocks (code, math, paragraph, or callouts) based on user or assistant edit action.',
      targetDocId: docIdToTarget,
      targetDocTitle: liveDoc?.title,
      details: { count: newBlocks.length, types: newBlocks.map((b) => b.type) },
    });
  };

  const handleAiWorkspaceMutation = async (
    mutation: WorkspaceMutationRequest
  ): Promise<WorkspaceMutationResult> => {
    const { type, payload } = mutation;
    const allLiveDocs = latestDocumentsRef.current;

    if (type === 'create_document') {
      const title = String(payload.title || 'AI Generated Note').trim() || 'AI Generated Note';
      const markdown = String(payload.markdown || payload.content || '');
      const parsed = parseMarkdownTextToBlocks(markdown);
      const blocks: ContentBlock[] =
        parsed.length > 0
          ? parsed.map((b, i) => ({
              id: `b-ai-${Date.now()}-${i}`,
              type: (b.type || 'paragraph') as ContentBlock['type'],
              content: b.content || '',
              ...b,
            }))
          : [{ id: `b-ai-${Date.now()}`, type: 'paragraph', content: markdown }];
      await handleCreateLinkedDocument(title, undefined, activeWorkspaceId, blocks);
      return { ok: true, summary: `Created note "${title}"` };
    }

    if (type === 'create_flashcards') {
      const rawCards = Array.isArray(payload.cards)
        ? payload.cards
        : payload.question && payload.answer
        ? [{ question: payload.question, answer: payload.answer }]
        : [];
      if (rawCards.length === 0) {
        return { ok: false, summary: 'No flashcard items provided.' };
      }
      const topic = String(payload.topic || currentDoc?.title || 'Study Note');
      const created: Flashcard[] = rawCards.map((c: any, idx: number) => {
        const q = String(c.question || c.front || '').trim();
        const a = String(c.answer || c.back || '').trim();
        return {
          id: `fc-ai-${Date.now()}-${idx}`,
          front: q,
          back: a,
          question: q,
          answer: a,
          topic,
          difficulty: (c.difficulty as any) || 'Medium',
          category: 'concept',
          repetitions: 0,
          interval: 0,
          easeFactor: 2.5,
          dueDate: new Date().toISOString(),
          masteryScore: 0,
        };
      });
      setFlashcards((prev) => [...created, ...prev]);
      return { ok: true, summary: `Added ${created.length} flashcard(s)` };
    }

    const targetDoc = resolveWorkspaceDoc(
      payload.docIdOrTitle || payload.docId || payload.title,
      allLiveDocs,
      currentDoc ?? undefined
    );
    if (!targetDoc) {
      return { ok: false, summary: 'Target document not found in workspace.' };
    }

    if (type === 'rename_document') {
      const nextTitle = String(payload.newTitle || payload.title || '').trim();
      if (!nextTitle) return { ok: false, summary: 'Missing new title.' };
      pushSnapshot(targetDoc, `AI rename note to "${nextTitle}"`, false);
      commitDocumentMutation(
        targetDoc.id,
        (d) => ({
          ...d,
          title: nextTitle,
          blocks: d.blocks.map((b) =>
            b.type === 'banner' ? { ...b, bannerTitle: nextTitle } : b
          ),
        }),
        { flushNow: false }
      );
      return { ok: true, summary: `Renamed to "${nextTitle}"`, targetDocId: targetDoc.id };
    }

    if (type === 'update_tags') {
      const rawTags = Array.isArray(payload.tags)
        ? payload.tags.map((t: any) => String(t).replace(/^#/, '').trim()).filter(Boolean)
        : String(payload.tags || '')
            .split(',')
            .map((t) => t.replace(/^#/, '').trim())
            .filter(Boolean);
      handleUpdateTagsAndWorkspace(targetDoc.id, rawTags);
      return { ok: true, summary: `Updated tags on "${targetDoc.title}"`, targetDocId: targetDoc.id };
    }

    if (type === 'insert_blocks') {
      const md = String(payload.markdown || payload.content || '');
      const parsed = parseMarkdownTextToBlocks(md);
      const newBlocks: ContentBlock[] =
        parsed.length > 0
          ? parsed.map((b, i) => ({
              id: `b-ai-${Date.now()}-${i}`,
              type: (b.type || 'paragraph') as ContentBlock['type'],
              content: b.content || '',
              ...b,
            }))
          : [{ id: `b-ai-${Date.now()}`, type: 'paragraph', content: md }];

      pushSnapshot(targetDoc, 'AI insert blocks', false);
      commitDocumentMutation(
        targetDoc.id,
        (doc) => {
          const existing = [...doc.blocks];
          if (payload.position === 'start') {
            return { ...doc, blocks: [...newBlocks, ...existing] };
          }
          return { ...doc, blocks: [...existing, ...newBlocks] };
        },
        { flushNow: false }
      );
      return {
        ok: true,
        summary: `Inserted ${newBlocks.length} block(s) into "${targetDoc.title}"`,
        targetDocId: targetDoc.id,
      };
    }

    if (type === 'update_block') {
      const blockId = String(payload.blockId || '').trim();
      const nextContent = String(payload.content ?? '');
      if (!blockId) return { ok: false, summary: 'Missing blockId for update.' };
      const exists = targetDoc.blocks.some((b) => b.id === blockId);
      if (!exists) return { ok: false, summary: `Block "${blockId}" not found.` };

      pushSnapshot(targetDoc, `AI update block ${blockId.slice(0, 8)}`, false);
      commitDocumentMutation(
        targetDoc.id,
        (doc) => ({
          ...doc,
          blocks: doc.blocks.map((b) => {
            if (b.id !== blockId) return b;
            const nextType = (payload.blockType || b.type) as ContentBlock['type'];
            return {
              ...b,
              type: nextType,
              content: nextContent,
              ...(nextType === 'latex' ? { equationLatex: nextContent } : {}),
            };
          }),
        }),
        { flushNow: false }
      );
      return { ok: true, summary: `Updated block in "${targetDoc.title}"`, targetDocId: targetDoc.id };
    }

    if (type === 'delete_block') {
      const blockId = String(payload.blockId || '').trim();
      if (!blockId) return { ok: false, summary: 'Missing blockId for deletion.' };
      const exists = targetDoc.blocks.some((b) => b.id === blockId);
      if (!exists) return { ok: false, summary: `Block "${blockId}" not found.` };

      pushSnapshot(targetDoc, `AI delete block ${blockId.slice(0, 8)}`, false);
      commitDocumentMutation(
        targetDoc.id,
        (doc) => ({
          ...doc,
          blocks: doc.blocks.filter((b) => b.id !== blockId),
        }),
        { flushNow: false }
      );
      return { ok: true, summary: `Removed block from "${targetDoc.title}"`, targetDocId: targetDoc.id };
    }

    return { ok: false, summary: `Unsupported workspace mutation "${type}".` };
  };

  const normalizeOrphanLayoutRows = (blocks: ContentBlock[]): ContentBlock[] => {
    const rowCounts: Record<string, number> = {};
    blocks.forEach((b) => {
      if (b.layoutRowId) {
        rowCounts[b.layoutRowId] = (rowCounts[b.layoutRowId] || 0) + 1;
      }
    });
    return blocks.map((b) =>
      b.layoutRowId && (rowCounts[b.layoutRowId] || 0) <= 1
        ? { ...b, layoutRowId: undefined }
        : b
    );
  };

  const createDefaultContentBlock = (type: BlockType): ContentBlock => {
    const newBlockId = `b-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;
    return {
      id: newBlockId,
      type,
      content: type === 'heading' ? 'New Heading Section' :
               type === 'code' ? '// Write or paste code — language auto-detects\n#include <stdio.h>\nint main() {\n  printf("Hello\\n");\n  return 0;\n}' :
               type === 'latex' ? 'E = mc^2' :
               type === 'callout' ? 'Key engineering insight or callout note.' :
               type === 'question' ? 'What is the core idea or question?' :
               type === 'table' ? '| Column 1 | Column 2 | Column 3 |\n| --- | --- | --- |\n| Item 1 | Value 1 | Active |\n| Item 2 | Value 2 | Pending |' :
               '',
      headingLevel: type === 'heading' ? 2 : undefined,
      language: undefined,
      calloutType: type === 'callout' ? 'tip' : undefined,
      interactiveTitle: type === 'interactive' ? '' : undefined,
      interactiveHtml: type === 'interactive' ? '' : undefined,
      interactiveCss: undefined,
      interactiveJs: undefined,
      interactiveMode: type === 'interactive' ? 'code' : undefined,
      questionItems: type === 'question' ? [
        {
          id: `q-${Date.now()}-0`,
          question: 'What is the core idea or question?',
          subtitle: '',
          answer:
            'Write your answer here using **Markdown**, `inline code`, fenced ```code blocks```, ==highlights==, and math ($1 \\times 10^{19}$).\n\n- **Key Point 1:** Core principle or definition\n- **Key Point 2:** Practical formula or takeaway',
          isExpanded: true,
        },
        {
          id: `q-${Date.now()}-1`,
          question: 'Related follow-up question?',
          subtitle: '',
          answer: 'Click to write the follow-up answer with Markdown or `inline code`.',
          isExpanded: false,
        },
      ] : undefined,
      tableData: type === 'table' ? {
        headers: ['Column 1', 'Column 2', 'Column 3'],
        rows: [
          ['Item 1', 'Value 1', 'Active'],
          ['Item 2', 'Value 2', 'Pending'],
        ]
      } : undefined,
      capsuleName: type === 'capsule' ? 'model_training_notebook.ipynb' : undefined,
      capsuleUrl: type === 'capsule' ? 'https://colab.research.google.com' : undefined,
      capsulePlatform: type === 'capsule' ? 'colab' : undefined,
      capsuleNotes: type === 'capsule' ? 'Contains PyTorch model training and evaluation pipeline.' : undefined,
      capsuleProgress: type === 'capsule' ? 85 : undefined,
      capsuleProgressLabel: type === 'capsule' ? '85% • Epoch 17/20' : undefined,
      capsuleButtonText: type === 'capsule' ? 'Open in Colab' : undefined,
      capsuleShowProgress: type === 'capsule' ? true : undefined,
      bannerTitle: type === 'banner' ? 'Engineering Workspace Banner' : undefined,
      imageUrl: type === 'banner' ? generateRandomGrainyBanner(theme === 'light' ? 'light' : 'dark').url : undefined,
      bannerBgOverlay: type === 'banner' ? (theme === 'light' ? 'light' : 'dark') : undefined,
      bannerBorderColor: type === 'banner' ? (theme === 'light' ? '#0284c7' : '#38bdf8') : undefined,
      bannerBorderWidth: type === 'banner' ? '1px' : undefined,
      useCustomSummary: type === 'banner' ? true : undefined,
      customSummary: type === 'banner' ? 'Interactive workspace overview and documentation summary.' : undefined,
    };
  };

  const handleAddBlock = (type: BlockType, index?: number): string => {
    const docIdToTarget = currentDoc?.id || currentDocIdRef.current;
    const liveDoc = latestDocumentsRef.current.find((d) => d.id === docIdToTarget) || currentDoc;
    if (liveDoc) {
      pushSnapshot(liveDoc, `Add ${type} block`, false);
    }
    const newBlock = createDefaultContentBlock(type);

    commitDocumentMutation(
      docIdToTarget,
      (doc) => {
        const blocks = [...doc.blocks];
        if (index !== undefined && index >= -1) {
          blocks.splice(index + 1, 0, newBlock);
        } else {
          blocks.push(newBlock);
        }
        return {
          ...doc,
          blocks,
        };
      },
      { flushNow: false }
    );

    return newBlock.id;
  };

  const handleInsertSideBlock = (
    anchorBlockId: string,
    side: 'left' | 'right',
    type: BlockType,
    options?: {
      anchorUpdates?: Partial<ContentBlock>;
      newBlockUpdates?: Partial<ContentBlock>;
      rowId?: string;
    }
  ): string => {
    const docIdToTarget = currentDoc?.id || currentDocIdRef.current;
    const liveDoc = latestDocumentsRef.current.find((d) => d.id === docIdToTarget) || currentDoc;
    if (liveDoc) {
      pushSnapshot(liveDoc, `Add ${type} block to ${side}`, false);
    }
    const baseBlock = createDefaultContentBlock(type);

    commitDocumentMutation(
      docIdToTarget,
      (doc) => {
        const blocks = [...doc.blocks];
        const anchorIdx = blocks.findIndex((b) => b.id === anchorBlockId);
        if (anchorIdx === -1) {
          blocks.push(baseBlock);
          return { ...doc, blocks };
        }

        const anchor = blocks[anchorIdx];
        const rowId =
          options?.rowId ||
          anchor.layoutRowId ||
          `row-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;

        blocks[anchorIdx] = {
          ...anchor,
          layoutRowId: rowId,
          ...(options?.anchorUpdates || {}),
        };

        const insertedBlock: ContentBlock = {
          ...baseBlock,
          layoutRowId: rowId,
          ...(options?.newBlockUpdates || {}),
        };

        const insertPos = side === 'left' ? anchorIdx : anchorIdx + 1;
        blocks.splice(insertPos, 0, insertedBlock);

        return {
          ...doc,
          blocks,
        };
      },
      { flushNow: false }
    );

    return baseBlock.id;
  };

  const handleRemoveBlock = (blockId: string) => {
    const docIdToTarget = currentDoc?.id || currentDocIdRef.current;
    const liveDoc = latestDocumentsRef.current.find((d) => d.id === docIdToTarget) || currentDoc;
    if (liveDoc) {
      pushSnapshot(liveDoc, 'Delete block', false);
    }
    commitDocumentMutation(
      docIdToTarget,
      (doc) => {
        const filtered = doc.blocks.filter((b) => b.id !== blockId);
        return {
          ...doc,
          blocks: normalizeOrphanLayoutRows(filtered),
        };
      },
      { flushNow: false }
    );
  };

  const handleRetrySupabaseConfig = async () => {
    setIsRetryingSupabaseConfig(true);
    try {
      const ok = await ensureSupabaseInitialized(true);
      if (ok) {
        setSupabaseConfigIssue(null);
        setIsConfigNoticeDismissed(false);
        setToastMessage('Cloud connection restored! Resuming sync...');
        setTimeout(() => setToastMessage(null), 3000);
        if (user && canUseCloudStorage(syncUserId)) {
          handleManualSync();
        }
      } else {
        const latestIssue =
          getSupabaseConfigIssue()?.message ||
          'Cloud sync paused (offline mode): Supabase URL is still invalid or unconfigured.';
        setSupabaseConfigIssue(latestIssue);
        setIsConfigNoticeDismissed(false);
        setToastMessage('Still in offline fallback — check your Supabase URL configuration.');
        setTimeout(() => setToastMessage(null), 3200);
      }
    } finally {
      setIsRetryingSupabaseConfig(false);
    }
  };

  const handleManualSync = async () => {
    if (cloudDocDebounceTimerRef.current) {
      clearTimeout(cloudDocDebounceTimerRef.current);
      cloudDocDebounceTimerRef.current = null;
    }
    if (cloudDocMaxWaitTimerRef.current) {
      clearTimeout(cloudDocMaxWaitTimerRef.current);
      cloudDocMaxWaitTimerRef.current = null;
    }

    flushLocalDocsNow(latestDocumentsRef.current);

    const activeDoc = latestDocumentsRef.current.find((d) => d.id === currentDocIdRef.current) || currentDoc;
    if (!checkIsOnline()) {
      setIsOffline(true);
      if (activeDoc && isValidPersistentDocId(activeDoc.id)) {
        enqueueOfflineAction({ type: 'SAVE_DOC', userId: syncUserId, entityId: activeDoc.id, docData: activeDoc });
      }
      enqueueOfflineAction({
        type: 'SAVE_APP_STATE',
        userId: syncUserId,
        entityId: syncUserId,
        payload: buildCurrentAppStatePayload(),
      });
      setOfflineQueueLength(getOfflineQueue().length);
      setSyncStatus('offline');
      setToastMessage('Offline Mode: Saved locally & queued for Supabase auto-sync.');
      setTimeout(() => setToastMessage(null), 3000);
      return;
    }

    const supaReady = await ensureSupabaseInitialized();
    const validDocs = latestDocumentsRef.current.filter((d) => isValidPersistentDocId(d?.id));
    if (!supaReady || !canUseCloudStorage(syncUserId)) {
      try { await waitForLocalVaultCommit(); } catch {
        setSyncStatus('error');
        setToastMessage('Local save failed. Export your notes before closing.');
        return;
      }
      setSyncStatus('saved');
      setToastMessage('Saved to device vault!');
      setTimeout(() => setToastMessage(null), 2600);
      return;
    }

    setSyncStatus('saving');
    resetCloudSchemaCaches();
    await flushOfflineSyncQueue(syncUserId);
    const appStatePayload = buildCurrentAppStatePayload();
    const syncedWsIds = await saveUserWorkspacesBatch(syncUserId, workspacesRef.current);
    const [syncedDocIds, appSaved] = await Promise.all([
      syncedWsIds.length === workspacesRef.current.length ? saveUserNotebooksBatch(syncUserId, validDocs) : Promise.resolve([] as string[]),
      saveUserAppState(syncUserId, appStatePayload),
    ]);

    validDocs.forEach((d) => {
      if (syncedDocIds.includes(d.id)) {
        lastSavedContentRef.current[d.id] = getDocFingerprint(d);
        dirtyDocIdsRef.current.delete(d.id);
      }
    });
    workspacesRef.current.forEach((w) => {
      if (syncedWsIds.includes(w.id)) {
        lastSavedWorkspaceRef.current[w.id] = getWorkspaceFingerprint(w);
      }
    });

    const appStateMissingTable = isCloudTableMissing('user_app_state');
    const appStateSatisfied = appSaved || appStateMissingTable;
    const wsSatisfied = syncedWsIds.length === workspacesRef.current.length;

    const pruneTargets: Array<{ domain: string; key?: string }> = [
      ...syncedDocIds.map((id) => ({ domain: 'doc', key: id })),
      ...syncedWsIds.map((id) => ({ domain: 'workspace', key: id })),
      ...(appStateSatisfied ? [{ domain: 'app_state' }] : []),
    ];
    if (pruneTargets.length > 0) {
      removeOfflineActionsByTargets(pruneTargets);
    }

    const remainingQueue = getOfflineQueue();
    setOfflineQueueLength(remainingQueue.length);

    if (syncedDocIds.length === validDocs.length && wsSatisfied && appStateSatisfied && remainingQueue.length === 0) {
      lastSavedAppStateFpRef.current = JSON.stringify(appStatePayload);
      setSyncStatus('saved');
      markCloudSyncedNow();
      setSyncErrorDetail(null);
      setIsOffline(false);
      setToastMessage(
        appSaved
          ? `Saved ${syncedDocIds.length} note(s), ${syncedWsIds.length} workspace(s) & settings!`
          : `Saved ${syncedDocIds.length} note(s) & ${syncedWsIds.length} workspace(s) to cloud!`
      );
    } else {
      if (activeDoc && isValidPersistentDocId(activeDoc.id) && !syncedDocIds.includes(activeDoc.id)) {
        enqueueOfflineAction({ type: 'SAVE_DOC', userId: syncUserId, entityId: activeDoc.id, docData: activeDoc });
      }
      setOfflineQueueLength(getOfflineQueue().length);
      const issueMsg = getLastCloudSyncIssue()?.message || null;
      setSyncErrorDetail(issueMsg);
      setSyncStatus('error');
      setToastMessage(issueMsg || 'Saved locally; remaining cloud sync queued.');
    }
    setTimeout(() => setToastMessage(null), 3500);
  };

  // Register Global Hotkeys: Cmd+S (Save), Cmd+Z (Undo), Cmd+Shift+Z / Cmd+Y (Redo), Cmd+K (AI Prompts), Cmd+F (Search), Cmd+/ (Cheat sheet)
  useGlobalHotkeys({
    onSave: () => {
      handleManualSync();
    },
    onUndo: handleUndo,
    onRedo: handleRedo,
    shouldOverrideInputUndo: () => isTopUndoLayout(currentDoc?.id || currentDocId),
    shouldOverrideInputRedo: () => isTopRedoLayout(currentDoc?.id || currentDocId),
    onAiPrompt: () => {
      setIsRightPanelOpen(true);
      setActiveStudioTool('chat');
      setToastMessage('AI Studio Prompt Activated (Cmd+K)');
      setTimeout(() => setToastMessage(null), 2500);
    },
    onAddBlock: () => {
      handleAddBlock('paragraph');
      setToastMessage('New Paragraph Block Added (Ctrl+Shift+Enter)');
      setTimeout(() => setToastMessage(null), 2500);
    },
    onSearch: () => {
      setIsSearchOpen((prev) => !prev);
    },
    onToggleHotkeysHelp: () => {
      setHelpModalTab('shortcuts');
      setIsHotkeysModalOpen((prev) => (prev && helpModalTab === 'shortcuts' ? false : true));
    },
    onToggleMarkdownManual: () => {
      setHelpModalTab('markdown');
      setIsHotkeysModalOpen((prev) => (prev && helpModalTab === 'markdown' ? false : true));
    },
    onLatex: () => {
      handleAddBlock('latex');
      setToastMessage('LaTeX Formula Block Added (Ctrl+Shift+M)');
      setTimeout(() => setToastMessage(null), 2200);
    },
    onDuplicateBlock: () => {
      if (currentDoc && currentDoc.blocks.length > 0) {
        handleDuplicateBlock(currentDoc.blocks[currentDoc.blocks.length - 1].id);
      }
    },
    onDeleteBlock: () => {
      if (currentDoc && currentDoc.blocks.length > 1) {
        const lastBlock = currentDoc.blocks[currentDoc.blocks.length - 1];
        handleRemoveBlock(lastBlock.id);
        setToastMessage('Deleted active block (Ctrl+Shift+D)');
        setTimeout(() => setToastMessage(null), 2000);
      }
    },
    onToggleReadEditMode: () => {
      if (viewMode === 'graph' || viewMode === 'mindmap') {
        handleSetViewMode('edit');
        setToastMessage('Switched to Document Edit Mode (Ctrl+E)');
      } else {
        const nextMode = viewMode === 'reading' ? 'edit' : 'reading';
        handleSetViewMode(nextMode);
        setToastMessage(nextMode === 'reading' ? '📖 Switched to Reading Mode (Ctrl+E)' : '✍️ Switched to Edit Mode (Ctrl+E)');
      }
      setTimeout(() => setToastMessage(null), 2200);
    },
  });

  const handleMoveBlock = (blockId: string, direction: 'up' | 'down') => {
    const targetId = currentDoc?.id || currentDocIdRef.current;
    const liveDoc = latestDocumentsRef.current.find((d) => d.id === targetId) || currentDoc;
    if (liveDoc) {
      pushSnapshot(liveDoc, `Move block ${direction}`, false);
    }
    commitDocumentMutation(
      targetId,
      (doc) => {
        const blocks = [...doc.blocks];
        const idx = blocks.findIndex((b) => b.id === blockId);
        if (idx < 0) return doc;

        const targetIdx = direction === 'up' ? idx - 1 : idx + 1;
        if (targetIdx < 0 || targetIdx >= blocks.length) return doc;

        const movingBlock = blocks[idx];
        const targetBlock = blocks[targetIdx];
        const sameRow = Boolean(movingBlock.layoutRowId && movingBlock.layoutRowId === targetBlock.layoutRowId);

        blocks[idx] = targetBlock;
        blocks[targetIdx] = sameRow
          ? movingBlock
          : { ...movingBlock, layoutRowId: undefined };

        return {
          ...doc,
          blocks: normalizeOrphanLayoutRows(blocks),
        };
      },
      { flushNow: false }
    );
  };

  const handleReorderBlocks = (dragIndex: number, hoverIndex: number) => {
    const targetId = currentDoc?.id || currentDocIdRef.current;
    const liveDoc = latestDocumentsRef.current.find((d) => d.id === targetId) || currentDoc;
    if (liveDoc) {
      pushSnapshot(liveDoc, 'Reorder blocks', false);
    }
    commitDocumentMutation(
      targetId,
      (doc) => {
        if (dragIndex === hoverIndex) return doc;
        const blocks = [...doc.blocks];
        const [draggedBlock] = blocks.splice(dragIndex, 1);
        if (!draggedBlock) return doc;
        blocks.splice(hoverIndex, 0, draggedBlock);
        return {
          ...doc,
          blocks,
        };
      },
      { flushNow: false }
    );
  };

  // Toggle Source Context checkbox selection
  const handleToggleSourceContext = (id: string) => {
    setSelectedSourceIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  // Add / Delete / Reply / Resolve Side-by-Side Review Comments (Synced to Supabase)
  const handleAddNoteComment = (
    content: string,
    tag?: string,
    blockId?: string,
    selectedText?: string
  ) => {
    const avatarColors = ['#f59e0b', '#10b981', '#06b6d4', '#a855f7', '#ec4899', '#3b82f6'];
    const chosenColor = avatarColors[Math.floor(Math.random() * avatarColors.length)];
    const newNote: NoteComment = {
      id: `nc-${Date.now()}`,
      content,
      createdAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      tag: tag || 'Review',
      author: user?.name || user?.email?.split('@')[0] || 'Reviewer',
      avatarColor: chosenColor,
      blockId,
      selectedText,
      docId: currentDocId,
      isResolved: false,
      replies: [],
    };
    setNotesComments((prev) => [newNote, ...prev]);
    saveUserComment(syncUserId, newNote, { skipLocalWrite: true }).then((ok) => {
      if (!ok && !isCloudTableMissing('document_comments')) {
        enqueueOfflineAction({ type: 'SAVE_COMMENT', userId: syncUserId, entityId: newNote.id, payload: newNote });
        setOfflineQueueLength(getOfflineQueue().length);
      }
    });
  };

  const handleReplyNoteComment = (commentId: string, replyText: string) => {
    const newReply = {
      id: `rep-${Date.now()}`,
      content: replyText,
      author: user?.name || user?.email?.split('@')[0] || 'Reviewer',
      createdAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };
    const existing = commentsRef.current.find((c) => c.id === commentId);
    const updatedComment = existing
      ? { ...existing, replies: [...(existing.replies || []), newReply] }
      : null;

    setNotesComments((prev) =>
      prev.map((c) =>
        c.id === commentId
          ? { ...c, replies: [...(c.replies || []), newReply] }
          : c
      )
    );
    if (updatedComment) {
      saveUserComment(syncUserId, updatedComment, { skipLocalWrite: true }).then((ok) => {
        if (!ok && !isCloudTableMissing('document_comments')) {
          enqueueOfflineAction({
            type: 'SAVE_COMMENT',
            userId: syncUserId,
            entityId: updatedComment.id,
            payload: updatedComment,
          });
        }
      });
    }
  };

  const handleResolveNoteComment = (commentId: string) => {
    const existing = commentsRef.current.find((c) => c.id === commentId);
    const updatedComment = existing ? { ...existing, isResolved: !existing.isResolved } : null;

    setNotesComments((prev) =>
      prev.map((c) =>
        c.id === commentId ? { ...c, isResolved: !c.isResolved } : c
      )
    );
    if (updatedComment) {
      saveUserComment(syncUserId, updatedComment, { skipLocalWrite: true }).then((ok) => {
        if (!ok && !isCloudTableMissing('document_comments')) {
          enqueueOfflineAction({
            type: 'SAVE_COMMENT',
            userId: syncUserId,
            entityId: updatedComment.id,
            payload: updatedComment,
          });
        }
      });
    }
  };

  const handleDeleteNoteComment = (id: string) => {
    setNotesComments((prev) => prev.filter((n) => n.id !== id));
    deleteUserComment(syncUserId, id).then((ok) => {
      if (!ok && !isCloudTableMissing('document_comments')) {
        enqueueOfflineAction({ type: 'DELETE_COMMENT', userId: syncUserId, entityId: id });
      }
    });
  };

  // Export Document as JSON File
  const handleSaveDocumentJson = () => {
    if (!currentDoc) return;
    const jsonStr = JSON.stringify(currentDoc, null, 2);
    const blob = new Blob([jsonStr], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${currentDoc.title.toLowerCase().replace(/[^a-z0-0]/gi, '_')}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Export Document as Markdown File with YAML Frontmatter Metadata
  const handleSaveDocumentMarkdown = () => {
    if (!currentDoc) return;
    const md = exportDocumentToMarkdown(currentDoc);
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const sanitizedTitle = (currentDoc.title || 'untitled').toLowerCase().replace(/[^a-z0-9_-]/gi, '_');
    a.download = `${sanitizedTitle}.md`;
    a.click();
    URL.revokeObjectURL(url);
    setToastMessage(`Saved "${currentDoc.title}" with YAML metadata as .md file!`);
    setTimeout(() => setToastMessage(null), 2500);
  };

  // Load Document or Vault Backup from File (.json, .canvas, .md, .markdown, .ipynb)
  const handleLoadDocumentFile = async (file: File) => {
    setLoadingFileName(file.name);
    try {
      await new Promise((resolve) => window.setTimeout(resolve, 260));
      if (file.name.endsWith('.json') || file.name.endsWith('.canvas')) {
        try {
          const text = await file.text();
          const parsed = JSON.parse(text);

          // Case A: Full Vault Backup Payload
          if (parsed && (Array.isArray(parsed.documents) || Array.isArray(parsed.workspaces))) {
            const restored = importCompleteVaultBackup(text);
            if (restored) {
              if (Array.isArray(restored.documents) && restored.documents.length > 0) {
                const committed = commitNewDocuments(restored.documents, { flushNow: true });
                if (committed.length > 0) {
                  setCurrentDocId(committed[0].id);
                  setOpenTabDocIds(committed.slice(0, 3).map((d) => d.id));
                }
              }
              if (Array.isArray(restored.workspaces) && restored.workspaces.length > 0) {
                setWorkspaces(restored.workspaces);
              }
              setToastMessage(`Restored complete vault backup (${restored.documents?.length || 0} notes, ${restored.workspaces?.length || 0} workspaces)!`);
              setTimeout(() => setToastMessage(null), 3500);
              return;
            }
          }

          // Case B: Canvas / Mindmap File
          if (file.name.endsWith('.canvas') || parsed.nodes || parsed.mindmapData) {
            const canvasTitle = file.name.replace(/\.canvas$/i, '').replace(/\.json$/i, '');
            const newCanvasDoc: JotDocument = {
              id: `doc-canvas-${Date.now()}`,
              title: canvasTitle || 'Visual Canvas',
              author: user?.email || 'User',
              tags: ['Canvas', 'Visual'],
              workspaceId: activeWorkspaceId,
              createdAt: new Date().toISOString(),
              updatedAt: new Date().toISOString(),
              blocks: [
                {
                  id: `b-canvas-${Date.now()}`,
                  type: 'mindmap',
                  mindmapData: parsed.nodes ? parsed : (parsed.mindmapData || { id: 'root', text: canvasTitle, children: [] }),
                  fileName: file.name,
                } as any
              ]
            };
            const committedCanvas = commitNewDocuments([newCanvasDoc], { flushNow: true })[0] || newCanvasDoc;
            setOpenTabDocIds((prev) => (prev.includes(committedCanvas.id) ? prev : [...prev, committedCanvas.id]));
            setCurrentDocId(committedCanvas.id);
            setActiveView('notebook');
            setViewMode('mindmap');
            setToastMessage(`Loaded visual canvas "${committedCanvas.title}"!`);
            setTimeout(() => setToastMessage(null), 2500);
            return;
          }

          // Case C: Single Notebook Document
          const loadedDoc: JotDocument = parsed;
          if (loadedDoc.title && loadedDoc.blocks) {
            loadedDoc.id = `doc-${Date.now()}`;
            loadedDoc.workspaceId = loadedDoc.workspaceId || activeWorkspaceId;
            const committedLoaded = commitNewDocuments([loadedDoc], { flushNow: true })[0] || loadedDoc;
            setOpenTabDocIds((prev) => (prev.includes(committedLoaded.id) ? prev : [...prev, committedLoaded.id]));
            setCurrentDocId(committedLoaded.id);
            setActiveView('notebook');
            setToastMessage(`Imported notebook "${committedLoaded.title}"`);
            setTimeout(() => setToastMessage(null), 2500);
          } else {
            setToastMessage('Invalid document JSON structure.');
            setTimeout(() => setToastMessage(null), 3000);
          }
        } catch (err) {
          console.error("Failed to parse JSON/Canvas file:", err);
          setToastMessage('Invalid file format.');
          setTimeout(() => setToastMessage(null), 3000);
        }
      } else if (file.name.endsWith('.md') || file.name.endsWith('.markdown') || file.name.endsWith('.txt')) {
        try {
          const text = await file.text();
          const importedDoc = {
            ...importMarkdownToDocument(text, file.name),
            workspaceId: activeWorkspaceId,
          };

          const committedMd = commitNewDocuments([importedDoc], { flushNow: true })[0] || importedDoc;
          setOpenTabDocIds((prev) => (prev.includes(committedMd.id) ? prev : [...prev, committedMd.id]));
          setCurrentDocId(committedMd.id);
          setActiveView('notebook');

          setToastMessage(`Imported Markdown "${committedMd.title}" with metadata!`);
          setTimeout(() => setToastMessage(null), 3000);
        } catch (err) {
          console.error("Failed to parse Markdown file:", err);
          setToastMessage('Failed to parse Markdown file.');
          setTimeout(() => setToastMessage(null), 3000);
        }
      }
    } finally {
      setLoadingFileName(null);
    }
  };

  // Import parsed cells from .ipynb into current document
  const handleImportBlocksToDocument = (blocks: ContentBlock[]) => {
    commitDocumentMutation(
      currentDoc?.id || currentDocIdRef.current,
      (doc) => ({
        ...doc,
        blocks: [...doc.blocks, ...blocks],
      }),
      { flushNow: true }
    );
  };

  // Insert Web Citation into current document
  const handleInsertWebCitation = (title: string, url: string) => {
    const citationBlock: ContentBlock = {
      id: `citation-${Date.now()}`,
      type: 'callout',
      calloutType: 'info',
      content: `Embedded Source Reference: [${title}](${url})`,
    };

    commitDocumentMutation(
      currentDoc?.id || currentDocIdRef.current,
      (doc) => ({
        ...doc,
        blocks: [...doc.blocks, citationBlock],
      }),
      { flushNow: false }
    );
  };

  // Append Snapshot image to Document
  const handleAppendSnapshotToDocument = (imageUrl: string, caption: string) => {
    const snapshotBlock: ContentBlock = {
      id: `snapshot-${Date.now()}`,
      type: 'image',
      content: '',
      imageUrl,
      caption,
    };

    commitDocumentMutation(
      currentDoc?.id || currentDocIdRef.current,
      (doc) => ({
        ...doc,
        blocks: [...doc.blocks, snapshotBlock],
      }),
      { flushNow: true }
    );
  };

  // Document Versions State & Load Effect
  const [docVersions, setDocVersions] = useState<DocumentVersion[]>([]);

  const loadDocVersions = async (docId: string) => {
    if (!docId || docId === 'view-graph' || docId === 'empty-jotting') return;
    const list = await fetchDocumentVersions(docId, syncUserId);
    setDocVersions(list || []);
  };

  useEffect(() => {
    if (currentDocId) {
      loadDocVersions(currentDocId);
    }
  }, [currentDocId, syncUserId]);

  const handleSaveVersion = async (versionName?: string) => {
    if (!currentDocId || !currentDoc) return;
    const name = versionName || `Snapshot ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
    await saveDocumentVersion(currentDocId, currentDoc.title, currentDoc.blocks, name, syncUserId);
    await loadDocVersions(currentDocId);
  };

  const handleRestoreVersion = (ver: DocumentVersion) => {
    if (!ver.blocks) return;
    commitDocumentMutation(
      currentDoc?.id || currentDocIdRef.current,
      (doc) => ({
        ...doc,
        blocks: JSON.parse(JSON.stringify(ver.blocks)),
      }),
      { flushNow: true }
    );
  };

  const handleDeleteVersion = async (versionId: string) => {
    setDocVersions((prev) => prev.filter((v) => v.id !== versionId));
    await deleteDocumentVersion(versionId, syncUserId);
  };

  // Generate Flashcards from current Document via Gemini API
  const handleGenerateFlashcards = async () => {
    if (!currentDoc) return;
    setIsGeneratingFlashcards(true);
    setIsRightPanelOpen(true);
    setActiveStudioTool('flashcards');

    const docTextContent = currentDoc.blocks
      .map((b) => `${b.type.toUpperCase()}: ${b.content}`)
      .join('\n');

    try {
      const authHeaders = await getSupabaseAuthHeaders();
      const response = await fetch('/api/ai/generate-flashcards', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        body: JSON.stringify({ content: docTextContent }),
      });

      const data = await response.json();

      if (data.flashcards && Array.isArray(data.flashcards) && data.flashcards.length > 0) {
        const formattedFlashcards: Flashcard[] = data.flashcards.map((f: any, i: number) => ({
          id: `fc-gen-${Date.now()}-${i}`,
          front: f.question,
          back: f.answer,
          question: f.question,
          answer: f.answer,
          topic: f.topic || currentDoc.title || 'Study Notes',
          difficulty: f.difficulty || 'Medium',
        }));
        setFlashcards(formattedFlashcards);
      }
    } catch (err) {
      console.error("Flashcard generation error:", err);
    } finally {
      setIsGeneratingFlashcards(false);
    }
  };

  const refreshUsageSummary = React.useCallback(async () => {
    if (!user || !isProCloudMode) { setUsageSummary(null); return; }
    const summary = await fetchUsageSummary();
    if (summary) setUsageSummary(summary);
  }, [user?.id, isProCloudMode]);

  useEffect(() => {
    refreshUsageSummary();
  }, [refreshUsageSummary, documents.length, workspaces.length, userPlan]);

  const storageLimitBytes = usageSummary?.storageLimitBytes || getPlanStorageLimitBytes(userPlan, user?.email);
  const nonDocStorageBytes = React.useMemo(() => {
    try {
      return new Blob([
        JSON.stringify(workspaces),
        JSON.stringify(attachments),
        JSON.stringify(flashcards),
      ]).size;
    } catch {
      return 0;
    }
  }, [workspaces, attachments, flashcards]);

  const localStorageUsedBytes = React.useMemo(() => {
    try {
      let total = nonDocStorageBytes;
      for (const d of documents) {
        if (!d) continue;
        let cachedBytes = docByteSizeCacheRef.current.get(d);
        if (cachedBytes === undefined) {
          cachedBytes = new Blob([JSON.stringify(d)]).size;
          docByteSizeCacheRef.current.set(d, cachedBytes);
        }
        total += cachedBytes;
      }
      return total;
    } catch {
      return 0;
    }
  }, [documents, nonDocStorageBytes]);
  const storageUsedBytes = Math.max(localStorageUsedBytes, usageSummary?.storageUsedBytes ?? 0);

  useEffect(() => {
    if (!isSplitView && imageSettingsTarget && imageSettingsTarget.docId !== currentDocId) {
      setImageSettingsTarget(null);
    }
  }, [currentDocId, isSplitView, imageSettingsTarget]);

  useEffect(() => {
    if (viewMode !== 'edit' && imageSettingsTarget) {
      setImageSettingsTarget(null);
    }
  }, [viewMode, imageSettingsTarget]);

  const activeImageSettingsDoc = React.useMemo(() => {
    if (!imageSettingsTarget || viewMode !== 'edit') return null;
    if (!isSplitView && imageSettingsTarget.docId !== currentDoc?.id) return null;
    return activeDocuments.find((d) => d.id === imageSettingsTarget.docId) || null;
  }, [imageSettingsTarget, viewMode, isSplitView, currentDoc?.id, activeDocuments]);

  const activeImageSettingsBlock = React.useMemo(() => {
    if (!activeImageSettingsDoc || !imageSettingsTarget) return null;
    return (
      activeImageSettingsDoc.blocks.find(
        (b) => b.id === imageSettingsTarget.blockId && b.type === 'image'
      ) || null
    );
  }, [activeImageSettingsDoc, imageSettingsTarget]);

  // Load logged-in user's personal profile & live posts (and apply any pending sign-up handle/name)
  useEffect(() => {
    if (!user?.id || !isProCloudMode) {
      setMyProfile(null);
      setMyLiveWorkspaces([]);
      setMyLiveJottings([]);
      return;
    }
    let cancelled = false;
    (async () => {
      const pending = consumePendingProfileSetup();
      if (pending && (pending.displayName || pending.handle)) {
        await updateMyProfile({
          displayName: pending.displayName,
          handle: pending.handle,
        });
      }
      const bundle = await fetchMyProfileBundle();
      if (!cancelled && bundle) {
        setMyProfile(bundle.profile);
        setMyLiveWorkspaces(bundle.liveWorkspaces);
        setMyLiveJottings(bundle.liveJottings);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [user?.id, isProCloudMode]);

  // Keep Pro users' live-published workspaces and live-published jottings automatically in sync as they edit
  useEffect(() => {
    if (!user?.id || !isProCloudMode) return;
    if (myLiveWorkspaces.length === 0 && myLiveJottings.length === 0) return;

    const timer = window.setTimeout(async () => {
      const activeDocsList = documents.filter((d) => !d.isDeleted);
      let anySynced = false;

      for (const liveWs of myLiveWorkspaces) {
        const wsObj = workspaces.find((w) => w.id === liveWs.workspaceId);
        if (!wsObj) continue;
        const mode = liveWs.contextMode || 'all';
        const wsContextIds = workspaceContextByWs[wsObj.id] || [];
        const wsDocs = resolveLiveWorkspaceDocuments({
          workspaceId: wsObj.id,
          fallbackWorkspaceId: workspaces[0]?.id,
          allDocuments: activeDocsList,
          contextMode: mode,
          workspaceContextDocIds: wsContextIds,
          selectedDocIds: liveWs.selectedDocIds,
        });
        const fp = `ws:${wsObj.name}|${mode}|${wsContextIds.join(',')}|${(
          liveWs.selectedDocIds || []
        ).join(',')}|${wsDocs
          .map((d) => `${d.id}:${d.title}:${d.updatedAt}:${d.blocks?.length || 0}`)
          .join(',')}`;
        if (lastLiveSyncFingerprintsRef.current[`ws:${wsObj.id}`] === fp) continue;
        lastLiveSyncFingerprintsRef.current[`ws:${wsObj.id}`] = fp;
        await publishWorkspaceLiveApi({
          workspace: wsObj,
          documents: wsDocs,
          description: liveWs.description,
          themeAccent: myProfile?.accentColor,
          contextMode: mode,
          contextDocIds: wsContextIds,
          selectedDocIds: mode === 'custom' ? liveWs.selectedDocIds : undefined,
        });
        anySynced = true;
      }

      for (const liveJot of myLiveJottings) {
        const docObj = activeDocsList.find((d) => d.id === liveJot.docId);
        if (!docObj) continue;
        const fp = `doc:${docObj.title}|${docObj.updatedAt}|${docObj.blocks?.length || 0}|${(
          docObj.tags || []
        ).join(',')}|${JSON.stringify(docObj.properties || [])}|${JSON.stringify(docObj.notepads || [])}`;
        if (lastLiveSyncFingerprintsRef.current[`doc:${docObj.id}`] === fp) continue;
        lastLiveSyncFingerprintsRef.current[`doc:${docObj.id}`] = fp;
        const wsName =
          workspaces.find((w) => w.id === docObj.workspaceId)?.name || 'My Workspace';
        await publishJottingLiveApi({
          doc: docObj,
          workspaceName: wsName,
        });
        anySynced = true;
      }

      if (anySynced) {
        const fresh = await fetchMyProfileBundle();
        if (fresh) {
          setMyProfile(fresh.profile);
          setMyLiveWorkspaces(fresh.liveWorkspaces);
          setMyLiveJottings(fresh.liveJottings);
        }
      }
    }, 2200);

    return () => window.clearTimeout(timer);
  }, [user?.id, isProCloudMode, documents, workspaces, workspaceContextByWs, myLiveWorkspaces, myLiveJottings, myProfile?.accentColor]);

  const onWorkspaceReadyRef = useRef(onReady);
  onWorkspaceReadyRef.current = onReady;
  useEffect(() => {
    if (isAuthLoading) return;
    let raf1 = 0;
    let raf2 = 0;
    raf1 = window.requestAnimationFrame(() => {
      raf2 = window.requestAnimationFrame(() => {
        onWorkspaceReadyRef.current?.();
      });
    });
    return () => {
      window.cancelAnimationFrame(raf1);
      window.cancelAnimationFrame(raf2);
    };
  }, [isAuthLoading]);

  if (isAuthLoading) {
    return (
      <JottingLogoLoader
        fullScreen
        size="lg"
        variant="liquid"
        label="Loading JottingLabs..."
        sublabel="Restoring your workspace and last open note"
      />
    );
  }

  const activeConfigNotice = !isConfigNoticeDismissed ? supabaseConfigIssue : null;

  if (!user && !isLocalGuestMode) {
    if (unauthScreen === 'landing') {
      return (
        <>
          {activeConfigNotice && (
            <OfflineBanner
              isOffline={false}
              configIssueMessage={activeConfigNotice}
              isRetryingConfig={isRetryingSupabaseConfig}
              onRetryConfig={handleRetrySupabaseConfig}
              onDismissConfigIssue={() => setIsConfigNoticeDismissed(true)}
              toastMessage={toastMessage}
            />
          )}
          <Suspense
            fallback={
              <JottingLogoLoader
                fullScreen
                size="md"
                variant="write"
                label="Loading JottingLabs..."
              />
            }
          >
            <PublicLandingPage
              onGuest={() => handleEnterLocalGuestMode().catch(() => {
                window.alert('Could not open your local vault. Check browser storage permissions and available space.');
              })}
              onGetStarted={(mode, tierHint) => {
                setAuthInitialMode(mode);
                setAuthTierHint(tierHint);
                setUnauthScreen('login');
                if (typeof window !== 'undefined') {
                  window.history.pushState({}, '', mode === 'signup' ? '/signup' : '/login');
                }
              }}
              onExploreLive={LIVE_PUBLISHING_ENABLED ? () => handleNavigatePublicRoute('?explore=live') : undefined}
              onNavigatePath={(path) => handleNavigatePublicRoute(path)}
            />
          </Suspense>
        </>
      );
    }
    return (
      <>
        {activeConfigNotice && (
          <OfflineBanner
            isOffline={false}
            configIssueMessage={activeConfigNotice}
            isRetryingConfig={isRetryingSupabaseConfig}
            onRetryConfig={handleRetrySupabaseConfig}
            onDismissConfigIssue={() => setIsConfigNoticeDismissed(true)}
            toastMessage={toastMessage}
          />
        )}
        <LoginPage
          initialMode={authInitialMode}
          selectedTierHint={authTierHint}
          onBackToLanding={() => {
            setUnauthScreen('landing');
            if (typeof window !== 'undefined') {
              const p = window.location.pathname.toLowerCase().replace(/\/+$/, '');
              if (p === '/login' || p === '/signup' || window.location.search.includes('auth=')) {
                window.history.pushState({}, '', '/');
              }
            }
          }}
          onExploreLive={LIVE_PUBLISHING_ENABLED ? () => handleNavigatePublicRoute('?explore=live') : undefined}
          onLoginSuccess={(loggedUser) => {
            setLocalGuestModeEnabled(false);
            setIsLocalGuestMode(false);
            setUser(loggedUser);
            if (
              typeof window !== 'undefined' &&
              (window.location.search.includes('auth=') ||
                window.location.pathname === '/login' ||
                window.location.pathname === '/signup')
            ) {
              window.history.replaceState({}, '', '/');
            }
            if (authTierHint === 'pro' || authTierHint === 'team') {
              handleSelectPlan(authTierHint);
            }
            reconcileAllWithSupabase(loggedUser);
            setActiveView('dashboard');
          }}
        />
      </>
    );
  }

  const handleImportCourseCurriculumComplete = (
    masterDoc: JotDocument,
    subDocs: JotDocument[],
    courseWorkspace: Workspace,
    newAttachments: Attachment[]
  ) => {
    const currentDoc = documents.find((d) => d.id === currentDocId) || documents[0];
    const targetWorkspaceId = currentDoc?.workspaceId || workspaces[0]?.id || 'ws-default-my-workspace';

    const updatedMasterDoc = { ...masterDoc, workspaceId: targetWorkspaceId };
    const updatedSubDocs = subDocs.map((d) => ({ ...d, workspaceId: targetWorkspaceId }));

    commitNewDocuments([updatedMasterDoc, ...updatedSubDocs], { flushNow: true });

    let updatedTargetWs: Workspace | null = null;
    setWorkspaces((prev) =>
      prev.map((w) => {
        if (w.id === targetWorkspaceId) {
          const existingDocIds = w.documentIds || [];
          const newDocIds = [updatedMasterDoc.id, ...updatedSubDocs.map((d) => d.id)];
          const combinedDocIds = Array.from(new Set([...newDocIds, ...existingDocIds]));

          updatedTargetWs = {
            ...w,
            documentIds: combinedDocIds,
            course: courseWorkspace.course || w.course,
            updatedAt: new Date().toISOString(),
          };
          return updatedTargetWs;
        }
        return w;
      })
    );

    if (newAttachments.length > 0) {
      setAttachments((prev) => [...newAttachments, ...prev]);
      setSelectedSourceIds((prev) => [...newAttachments.map((a) => a.id), ...prev]);
    }

    setOpenTabDocIds((prev) => (prev.includes(updatedMasterDoc.id) ? prev : [...prev, updatedMasterDoc.id]));
    setCurrentDocId(updatedMasterDoc.id);
    setActiveView('notebook');

    if (updatedTargetWs) {
      saveUserWorkspace(syncUserId, updatedTargetWs).catch((e) =>
        console.warn('Error saving imported course workspace to Supabase:', e)
      );
    }

    const targetWs = workspaces.find((w) => w.id === targetWorkspaceId);
    setToastMessage(
      `Course added to "${targetWs?.name || 'Current Workspace'}"! Master Node & ${subDocs.length} Sub-Nodes saved to Supabase Cloud & Local Vault.`
    );
    setTimeout(() => setToastMessage(null), 4000);
  };

  const handleBuildCourseCurriculumFromRawText = async (
    rawText: string,
    customCourseTitle?: string
  ) => {
    try {
      const authHeaders = await getSupabaseAuthHeaders();
      const res = await fetch('/api/ai/parse-course-curriculum', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        body: JSON.stringify({
          rawText,
          customCourseTitle: customCourseTitle || 'Python & Data Science Master Course',
        }),
      });

      let data: any;
      if (res.ok) {
        data = await res.json();
      } else {
        let text = rawText.trim();
        text = text.replace(/^(create|build|make|generate)\s+(a\s+)?(course|curriculum|outline|workspace|master\s+node)[^:]*:\s*/i, '');
        text = text.replace(/^inside\s+my\s+(active\s+)?workspace:?\s*/i, '');

        let extractedTitle = customCourseTitle || '';
        const courseTitleMatch = text.match(/(?:Master\s+Course|Course\s+Title|Course):\s*([^:\n]+?)(?=\s*(?:Module|Chapter|Unit|Topic|\d+\.|\n|$))/i);
        if (courseTitleMatch) {
          if (!extractedTitle) extractedTitle = courseTitleMatch[1].trim();
          text = text.replace(courseTitleMatch[0], '').trim();
        }

        if (!text.includes('\n')) {
          text = text
            .replace(/\s+(Module\s+\d+:?|Chapter\s+\d+:?|Unit\s+\d+:?|Topic\s+\d+:?|Step\s+\d+:?|\d+\.)/gi, '\n$1')
            .replace(/;\s*/g, '\n')
            .replace(/\|\s*/g, '\n');
        }

        const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
        const finalTitle = extractedTitle || customCourseTitle || 'Python & Data Science Master Course';

        const items = lines.map((line, idx) => {
          const urlMatch = line.match(/https?:\/\/[^\s\)\>]+/i);
          const url = urlMatch ? urlMatch[0] : '';
          let clean = line.replace(/https?:\/\/[^\s\)\>]+/i, '').replace(/\(\s*\)/, '').trim();
          const parts = clean.split(/\t+|\s{2,}/).map((p) => p.trim()).filter(Boolean);

          let subNodeTitle = parts[1] || clean.replace(/^(Module|Chapter|Unit|Topic|Step)\s*\d*[\.\)\:]?\s*/i, '').replace(/^\d+[\.\)\t]?\s*/, '').trim() || `Module ${idx + 1}`;
          let resourceTitle = parts[2] || parts[1] || `${subNodeTitle} Reference`;

          return {
            index: idx + 1,
            subNodeTitle: subNodeTitle.trim(),
            resourceTitle: resourceTitle.trim(),
            url,
            description: `Master key concepts and practical implementations for ${subNodeTitle}.`,
            keyTopics: [`${subNodeTitle} Fundamentals`, `Hands-on Exercises`, `Core Concepts`],
            suggestedCodeOrMathSnippet: subNodeTitle.toLowerCase().includes('math') || subNodeTitle.toLowerCase().includes('calculus')
              ? 'f(x) = \\int_{-\\infty}^{\\infty} e^{-x^2} dx'
              : `# Starter code for ${subNodeTitle}\nprint("Learning ${subNodeTitle}")`,
          };
        });

        data = {
          courseTitle: finalTitle,
          courseDescription: 'Curriculum structured with central node, sub-nodes, and automated video references.',
          items,
          parsedVia: 'local_smart_fallback',
          apiKeyUsed: false,
          statusMessage: 'Parsed using Local Deterministic Smart Regex Engine.',
        };
      }

      const timestamp = new Date().toISOString();
      const courseTitle = customCourseTitle || data.courseTitle || 'Python & Data Science Master Course';
      const currentDoc = documents.find((d) => d.id === currentDocId) || documents[0];
      const targetWorkspaceId = currentDoc?.workspaceId || workspaces[0]?.id || 'ws-default-my-workspace';

      const wikilinksList = data.items
        .map((item: any) => `- [[${item.subNodeTitle}]] — *${item.resourceTitle}* ${item.url ? `([Watch Video](${item.url}))` : ''}`)
        .join('\n');

      const masterBlocks: ContentBlock[] = [
        {
          id: `b-banner-${Date.now()}`,
          type: 'banner',
          bannerTitle: `Master Course: ${courseTitle}`,
          imageUrl: generateRandomGrainyBanner(theme === 'light' ? 'light' : 'dark').url,
          bannerBgOverlay: theme === 'light' ? 'light' : 'dark',
          customSummary: data.courseDescription,
          bannerBadgeText: 'Central Hub Node',
          bannerHeight: 'standard',
          bannerRadius: 'xl',
          bannerBorderStyle: 'solid',
          bannerBorderColor: theme === 'light' ? '#0284c7' : '#6366f1',
          bannerBorderWidth: '1px',
        },
        {
          id: `b-toc-${Date.now()}`,
          type: 'callout',
          calloutType: 'info',
          content: `### 🎓 Course Hub Overview & Syllabus\nThis central master node links all constituent sub-nodes together into a single structured curriculum.\n\n**Total Sub-Node Notebooks:** ${data.items.length}\n**Course Workspace:** ${courseTitle}\n\n#### Sub-Nodes Index & Quick Navigation\n${wikilinksList}`,
        },
        {
          id: `b-mindmap-${Date.now()}`,
          type: 'mindmap',
          mindmapData: {
            id: 'root-course',
            text: courseTitle,
            color: '#6366f1',
            shape: 'pill',
            children: data.items.map((item: any, idx: number) => ({
              id: `node-sub-${idx}`,
              text: `${item.index}. ${item.subNodeTitle}`,
              color: '#10b981',
              shape: 'rounded',
              hyperlink: item.url,
            })),
          },
        },
      ];

      const masterDoc: JotDocument = {
        id: `doc-master-${Date.now()}`,
        title: `Master Course: ${courseTitle}`,
        author: 'AI Curriculum Builder',
        createdAt: timestamp,
        updatedAt: timestamp,
        tags: ['MasterCourse', 'Syllabus', 'CurriculumHub', 'CentralNode'],
        workspaceId: targetWorkspaceId,
        blocks: masterBlocks,
      };

      const subDocs: JotDocument[] = [];
      const newAttachments: Attachment[] = [];

      for (const item of data.items) {
        const subDocId = `doc-sub-${item.index}-${Date.now()}`;

        if (item.url) {
          newAttachments.push({
            id: `att-vid-${item.index}-${Date.now()}`,
            name: `${item.subNodeTitle} - ${item.resourceTitle}`,
            type: 'weblink',
            url: item.url,
            addedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          });
        }

        const subDocBlocks: ContentBlock[] = [
          {
            id: `b-sub-banner-${Date.now()}-${item.index}`,
            type: 'banner',
            bannerTitle: item.subNodeTitle,
            customSummary: item.description,
            bannerBadgeText: `Module ${item.index} of ${data.items.length}`,
            bannerHeight: 'compact',
            bannerRadius: 'lg',
          },
          {
            id: `b-sub-nav-${Date.now()}-${item.index}`,
            type: 'callout',
            calloutType: 'tip',
            content: `🔗 **Parent Course Hub:** [[Master Course: ${courseTitle}]]\n📌 **Module Resource:** <cite title="${item.resourceTitle}" url="${item.url}" note="Primary Video Reference">${item.resourceTitle}</cite> (${item.url})`,
          },
        ];

        if (item.url) {
          subDocBlocks.push({
            id: `b-sub-capsule-${Date.now()}-${item.index}`,
            type: 'capsule',
            capsuleName: item.resourceTitle,
            capsuleUrl: item.url,
            capsulePlatform: item.url.includes('youtube') ? 'colab' : 'custom',
            capsuleNotes: `Watch course video: ${item.resourceTitle}`,
            capsuleButtonText: 'Open Course Video Resource',
          });
        }

        subDocBlocks.push({
          id: `b-sub-topics-${Date.now()}-${item.index}`,
          type: 'heading',
          headingLevel: 2,
          content: `Key Topics in ${item.subNodeTitle}`,
        });

        const topicsList = (item.keyTopics || [])
          .map((tp: string) => `- **${tp}:** Core concept definition, practical examples, and exercises.`)
          .join('\n');

        subDocBlocks.push({
          id: `b-sub-para-${Date.now()}-${item.index}`,
          type: 'paragraph',
          content: topicsList || `Notes and research for ${item.subNodeTitle}.`,
        });

        if (item.suggestedCodeOrMathSnippet) {
          if (item.subNodeTitle.toLowerCase().includes('math') || item.subNodeTitle.toLowerCase().includes('stat')) {
            subDocBlocks.push({
              id: `b-sub-latex-${Date.now()}-${item.index}`,
              type: 'latex',
              equationLatex: item.suggestedCodeOrMathSnippet,
            });
          } else {
            subDocBlocks.push({
              id: `b-sub-code-${Date.now()}-${item.index}`,
              type: 'code',
              language: 'python',
              content: item.suggestedCodeOrMathSnippet,
            });
          }
        }

        const subDoc: JotDocument = {
          id: subDocId,
          title: item.subNodeTitle,
          author: 'AI Curriculum Builder',
          createdAt: timestamp,
          updatedAt: timestamp,
          tags: [item.subNodeTitle.replace(/\s+/g, ''), 'CourseSubNode', 'VideoLinked'],
          workspaceId: targetWorkspaceId,
          blocks: subDocBlocks,
        };

        subDocs.push(subDoc);
      }

      let updatedTargetWorkspace: Workspace | null = null;

      setWorkspaces((prev) =>
        prev.map((w) => {
          if (w.id === targetWorkspaceId) {
            const existingDocIds = w.documentIds || [];
            const newDocIds = [masterDoc.id, ...subDocs.map((d) => d.id)];
            const combinedDocIds = Array.from(new Set([...newDocIds, ...existingDocIds]));

            const newCourseData: WorkspaceCourse = {
              title: `${courseTitle} - Master Curriculum`,
              overview: data.courseDescription,
              targetAudience: 'Learners & Engineers mastering Python, Data Science, and Mathematics',
              totalDuration: `${data.items.length * 2.5} Hours`,
              modules: [
                ...(w.course?.modules || []),
                ...data.items.map((item: any, idx: number) => ({
                  id: `mod-${Date.now()}-${idx}`,
                  title: `Module ${item.index}: ${item.subNodeTitle}`,
                  description: item.description,
                  associatedDocIds: [subDocs[idx]?.id || ''],
                  topics: item.keyTopics || ['Core Fundamentals'],
                  estimatedMinutes: 60,
                  completed: false,
                })),
              ],
              unifiedFlashcards: [
                ...(w.course?.unifiedFlashcards || []),
                ...data.items.map((item: any, idx: number) => ({
                  id: `fc-course-${Date.now()}-${idx}`,
                  question: `What are the core concepts covered in ${item.subNodeTitle}?`,
                  answer: `Key resource: ${item.resourceTitle}. Focuses on ${item.keyTopics?.join(', ')}.`,
                  sourceDocTitle: item.subNodeTitle,
                  difficulty: 'Medium' as const,
                })),
              ],
              unifiedQuiz: [
                ...(w.course?.unifiedQuiz || []),
                ...data.items.map((item: any, idx: number) => ({
                  id: `q-course-${Date.now()}-${idx}`,
                  question: `Which learning module covers ${item.resourceTitle}?`,
                  options: [
                    item.subNodeTitle,
                    `Auxiliary Topic ${idx + 1}`,
                    'General Scratchpad',
                    'External Reference',
                  ],
                  answerIndex: 0,
                  explanation: `${item.resourceTitle} is the primary linked resource for ${item.subNodeTitle}.`,
                  sourceDocTitle: item.subNodeTitle,
                })),
              ],
            };

            updatedTargetWorkspace = {
              ...w,
              documentIds: combinedDocIds,
              course: newCourseData,
              updatedAt: timestamp,
            };
            return updatedTargetWorkspace;
          }
          return w;
        })
      );

      commitNewDocuments([masterDoc, ...subDocs], { flushNow: true });

      if (newAttachments.length > 0) {
        setAttachments((prev) => [...newAttachments, ...prev]);
        setSelectedSourceIds((prev) => [...newAttachments.map((a) => a.id), ...prev]);
      }

      setOpenTabDocIds((prev) => (prev.includes(masterDoc.id) ? prev : [...prev, masterDoc.id]));
      setCurrentDocId(masterDoc.id);
      setActiveView('notebook');

      if (updatedTargetWorkspace) {
        saveUserWorkspace(syncUserId, updatedTargetWorkspace).catch((e) =>
          console.warn('Error saving generated course workspace to Supabase:', e)
        );
      }

      const targetWsName = workspaces.find((w) => w.id === targetWorkspaceId)?.name || 'Current Workspace';
      setToastMessage(
        `Course added to "${targetWsName}"! Master Node & ${subDocs.length} Sub-Nodes saved to Supabase Cloud & Local Vault.`
      );
      setTimeout(() => setToastMessage(null), 4000);

      return {
        masterDoc,
        subDocs,
        courseWorkspace: updatedTargetWorkspace || {
          id: targetWorkspaceId,
          name: targetWsName,
          description: data.courseDescription,
          documentIds: [masterDoc.id, ...subDocs.map((d) => d.id)],
          createdAt: timestamp,
          updatedAt: timestamp,
        },
        newAttachments,
        parsedVia: data.parsedVia,
        statusMessage: data.statusMessage || (data.apiKeyUsed ? 'Parsed via Gemini 3.6 Flash AI service.' : 'Parsed using Local Smart Regex Engine.'),
        apiKeyUsed: data.apiKeyUsed,
      };
    } catch (err: any) {
      console.error('Failed building course curriculum:', err);
      throw err;
    }
  };

  const activeDocNotepads: WorkspaceNotepad[] = currentDoc?.notepads || [];

  const updateDocumentNotepads = (
    targetDocId: string | undefined,
    updater: (prevPads: WorkspaceNotepad[]) => WorkspaceNotepad[],
    flushNow = false
  ) => {
    const resolvedDocId = targetDocId || currentDoc?.id || currentDocIdRef.current;
    if (!resolvedDocId) return;
    commitDocumentMutation(
      resolvedDocId,
      (doc) => {
        const currentPads = doc.notepads || [];
        const nextPads = updater(currentPads);
        if (nextPads === currentPads) return doc;
        return {
          ...doc,
          notepads: nextPads,
        };
      },
      { flushNow }
    );
  };

  const handlePlaceNotepadAt = (
    x: number,
    y: number,
    targetDocId?: string,
    anchor?: NotepadAnchorMeta
  ) => {
    const nowIso = new Date().toISOString();
    const newId = `pad-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    updateDocumentNotepads(
      targetDocId,
      (pads) => {
        const maxZ = pads.reduce((max, p) => Math.max(max, p.zIndex ?? 1), 1);
        return [
          ...pads,
          {
            id: newId,
            x,
            y,
            width: 340,
            height: 200,
            content: '',
            collapsed: false,
            zIndex: maxZ + 1,
            anchorBlockId: anchor?.anchorBlockId,
            anchorOffsetX: anchor?.anchorOffsetX,
            anchorOffsetY: anchor?.anchorOffsetY,
            createdAt: nowIso,
            updatedAt: nowIso,
          },
        ];
      },
      true
    );
    setIsPlacingNotepad(false);
    setFocusedNotepadId(newId);
  };

  const handleAddNotepadCenter = () => {
    const count = activeDocNotepads.length;
    const offset = (count % 5) * 26;
    const canvasEl = document.getElementById('main-document-workspace-canvas');
    const scrollParent = canvasEl?.closest('.overflow-y-auto') as HTMLElement | null;
    let startX = 220 + offset;
    let startY = 120 + offset;
    if (canvasEl) {
      const canvasRect = canvasEl.getBoundingClientRect();
      const parentRect = scrollParent?.getBoundingClientRect();
      const visibleTop = parentRect ? Math.max(0, parentRect.top - canvasRect.top) : 0;
      const visibleHeight = parentRect ? parentRect.height : window.innerHeight;
      startX = Math.max(24, Math.round((canvasRect.width - 340) / 2) + offset);
      startY = Math.max(24, Math.round(visibleTop + Math.min(200, visibleHeight * 0.25) + offset));
    }
    handlePlaceNotepadAt(startX, startY, currentDoc?.id);
  };

  const handleUpdateDocumentNotepad = (padId: string, updates: Partial<WorkspaceNotepad>, targetDocId?: string) => {
    const nowIso = new Date().toISOString();
    updateDocumentNotepads(targetDocId, (pads) =>
      pads.map((p) => (p.id === padId ? { ...p, ...updates, updatedAt: nowIso } : p))
    );
  };

  const handleCommitDocumentNotepad = (padId: string, updates: Partial<WorkspaceNotepad>, targetDocId?: string) => {
    const nowIso = new Date().toISOString();
    updateDocumentNotepads(
      targetDocId,
      (pads) => pads.map((p) => (p.id === padId ? { ...p, ...updates, updatedAt: nowIso } : p)),
      true
    );
  };

  const handleDeleteDocumentNotepad = (padId: string, targetDocId?: string) => {
    updateDocumentNotepads(targetDocId, (pads) => pads.filter((p) => p.id !== padId), true);
  };

  const handleBringNotepadToFront = (padId: string, targetDocId?: string) => {
    updateDocumentNotepads(targetDocId, (pads) => {
      const maxZ = pads.reduce((max, p) => Math.max(max, p.zIndex ?? 1), 1);
      const target = pads.find((p) => p.id === padId);
      if (!target || (target.zIndex ?? 1) >= maxZ) return pads;
      return pads.map((p) => (p.id === padId ? { ...p, zIndex: maxZ + 1 } : p));
    });
  };

  const handleToggleCollapseAllNotepads = (collapsed: boolean) => {
    updateDocumentNotepads(currentDoc?.id, (pads) =>
      pads.map((p) => ({ ...p, collapsed }))
    );
  };

  const handleFocusNotepad = (padId: string) => {
    updateDocumentNotepads(currentDoc?.id, (pads) => {
      const maxZ = pads.reduce((max, p) => Math.max(max, p.zIndex ?? 1), 1);
      return pads.map((p) =>
        p.id === padId ? { ...p, collapsed: false, zIndex: maxZ + 1 } : p
      );
    });
    setFocusedNotepadId(padId);
    window.setTimeout(() => {
      document.querySelector(`[data-notepad-id="${padId}"]`)?.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
      });
    }, 40);
  };

  const handleGenerateViewerShareLink = async (
    scope?: 'file' | 'tree',
    targetDocId?: string
  ): Promise<{
    shareUrl: string;
    fileShareUrl: string;
    treeShareUrl: string;
    syncedToCloud: boolean;
    shareScope: 'file' | 'tree';
    sharedCount: number;
    expiresAt: string;
  } | null> => {
    if (!isProCloudMode) {
      setToastMessage('Free Plan stores files 100% locally — upgrade to Pro for cloud share links.');
      setTimeout(() => setToastMessage(null), 3200);
      return null;
    }

    const liveActiveDocs = latestDocumentsRef.current.filter((d) => !d.isDeleted);
    const targetDoc = targetDocId
      ? liveActiveDocs.find((d) => d.id === targetDocId) || currentDoc
      : currentDoc;
    if (!targetDoc || !targetDoc.id || targetDoc.id === 'empty-jotting') {
      setToastMessage('Open or select a jotting first to share it.');
      setTimeout(() => setToastMessage(null), 2800);
      return null;
    }

    const chosenScope: 'file' | 'tree' = scope || targetDoc.shareScope || 'file';
    const targetWsId = targetDoc.workspaceId || activeWorkspaceId || workspaces[0]?.id || '';
    const wsContextOrder =
      (targetWsId ? workspaceContextByWsRef.current[targetWsId] : undefined) || [];

    if (chosenScope === 'tree') {
      const { included } = resolveStrictTreeShareCandidates(
        targetDoc,
        liveActiveDocs,
        wsContextOrder
      );
      if (included.length === 0) {
        setIsLeftPanelOpen(true);
        setLeftPanelActiveTab('context');
        setToastMessage(
          'Add at least one note to the Workspace Context block first — Share Mode only shares notes inside Workspace Context.'
        );
        setTimeout(() => setToastMessage(null), 4000);
        return null;
      }
    }

    const result = await publishDocumentForViewer(syncUserId, targetDoc, {
      scope: chosenScope,
      allDocs: liveActiveDocs,
      contextDocIds: chosenScope === 'tree' ? wsContextOrder : undefined,
    });
    if (!result) return null;

    const updatedById = new Map(result.updatedDocs.map((d) => [d.id, d]));
    const syncedSet = new Set(result.syncedIds || []);
    const ownerUid = resolveSyncUserId(userRef.current?.id);

    result.updatedDocs.forEach((d) => {
      const nextRev = bumpDocLocalRevision(d.id);
      saveTempDocDraft(d, ownerUid, nextRev);
      if (syncedSet.has(d.id)) {
        markDocRevisionSyncedToCloud(d.id, nextRev);
        lastSavedContentRef.current[d.id] = getDocFingerprint(d);
        dirtyDocIdsRef.current.delete(d.id);
      } else {
        markLocalDirty(d.id);
        enqueueOfflineAction({ type: 'SAVE_DOC', userId: syncUserId, entityId: d.id, docData: d });
      }
    });

    const nextSnapshot = latestDocumentsRef.current.map((d) => updatedById.get(d.id) || d);
    latestDocumentsRef.current = nextSnapshot;
    flushLocalDocsNow(nextSnapshot);
    setDocuments(nextSnapshot);
    if (!result.syncedToCloud) {
      setOfflineQueueLength(getOfflineQueue().length);
      scheduleCloudDocSync(true);
    }

    setToastMessage(
      result.shareScope === 'tree'
        ? result.syncedToCloud
          ? `Shared Workspace Context (${result.sharedCount} note${result.sharedCount === 1 ? '' : 's'}) · Active for 7 days!`
          : `Shared Workspace Context (${result.sharedCount} note${result.sharedCount === 1 ? '' : 's'} · syncing remaining...)`
        : result.syncedToCloud
        ? 'Single-file permanent link copied · Active for 7 days!'
        : 'Single-file permanent link copied (7d · cached locally until synced).'
    );
    setTimeout(() => setToastMessage(null), 3200);

    return {
      shareUrl: result.shareUrl,
      fileShareUrl: result.fileShareUrl,
      treeShareUrl: result.treeShareUrl,
      syncedToCloud: result.syncedToCloud,
      shareScope: result.shareScope,
      sharedCount: result.updatedDocs.length,
      expiresAt: result.expiresAt,
    };
  };

  const handleUnpublishViewerShareLink = async (
    scope?: 'file' | 'tree' | 'all',
    targetDocId?: string
  ) => {
    const liveActiveDocs = latestDocumentsRef.current.filter((d) => !d.isDeleted);
    const targetDoc = targetDocId
      ? liveActiveDocs.find((d) => d.id === targetDocId) || currentDoc
      : currentDoc;
    if (!targetDoc || !targetDoc.id || targetDoc.id === 'empty-jotting') return;
    const { updatedDocs, syncedIds, syncedToCloud } = await unpublishDocumentShare(syncUserId, targetDoc, {
      scope: scope || 'all',
      allDocs: liveActiveDocs,
    });
    const updatedById = new Map(updatedDocs.map((d) => [d.id, d]));
    const syncedSet = new Set(syncedIds || []);
    const ownerUid = resolveSyncUserId(userRef.current?.id);

    updatedDocs.forEach((d) => {
      const nextRev = bumpDocLocalRevision(d.id);
      saveTempDocDraft(d, ownerUid, nextRev);
      if (syncedSet.has(d.id)) {
        markDocRevisionSyncedToCloud(d.id, nextRev);
        lastSavedContentRef.current[d.id] = getDocFingerprint(d);
        dirtyDocIdsRef.current.delete(d.id);
      } else {
        markLocalDirty(d.id);
        enqueueOfflineAction({ type: 'SAVE_DOC', userId: syncUserId, entityId: d.id, docData: d });
      }
    });

    const nextSnapshot = latestDocumentsRef.current.map((d) => updatedById.get(d.id) || d);
    latestDocumentsRef.current = nextSnapshot;
    flushLocalDocsNow(nextSnapshot);
    setDocuments(nextSnapshot);
    if (!syncedToCloud) {
      setOfflineQueueLength(getOfflineQueue().length);
      scheduleCloudDocSync(true);
    }

    setToastMessage(
      scope === 'tree'
        ? 'File tree link unpublished (permanent tree URL preserved).'
        : scope === 'file'
        ? 'Single-file link unpublished (permanent file URL preserved).'
        : 'Document reading link unpublished (now private).'
    );
    setTimeout(() => setToastMessage(null), 2600);
  };

  const handleNavigateToAdminPortal = (targetModule?: 'overview' | 'users') => {
    if (typeof window === 'undefined') return;
    const dest = buildAdminPortalUrl({
      currentOrigin: window.location.origin,
      currentHostname: window.location.host,
    });
    const moduleSuffix =
      typeof targetModule === 'string' && targetModule.length > 0
        ? `?module=${encodeURIComponent(targetModule)}`
        : '';
    if (dest.external) {
      window.location.assign(`${dest.url}${moduleSuffix}`);
    } else {
      window.history.pushState({}, '', `${dest.url}${moduleSuffix}`);
      window.dispatchEvent(new Event('jottinglabs:portal-nav'));
    }
  };

  return (
    <div
      data-morph-stage={isMorphDissolving ? 'source' : isMorphStaged || morphRevealActive ? 'destination' : undefined}
      className={`jot-workspace h-[100dvh] w-full flex flex-col font-sans overflow-hidden select-none bg-black text-white relative ${
        isMorphDissolving
          ? 'morph-stage-dissolve'
          : isMorphStaged
          ? 'morph-stage-hidden'
          : morphRevealActive
          ? 'morph-stage-reveal'
          : ''
      }`}
    >
      <PlatformRuntimeOverlay
        isAdminUser={isDeveloperAccount(user?.email)}
        onOpenAdminPortal={() => handleNavigateToAdminPortal()}
      />
      {/* Branded JottingLabs Overlay when importing/loading a file */}
      {loadingFileName && (
        <div className="fixed inset-0 z-[120] bg-black/85 backdrop-blur-md flex items-center justify-center">
          <JottingLogoLoader
            size="lg"
            variant="liquid"
            label={`Opening ${loadingFileName}...`}
            sublabel="Preparing blocks and formatting workspace"
          />
        </div>
      )}
      {/* Offline Persistence & Toast Notification Banner */}
      <OfflineBanner
        isOffline={isOffline}
        onRetrySync={handleManualSync}
        toastMessage={toastMessage}
        pendingSyncCount={offlineQueueLength}
        syncStatus={syncStatus}
        syncErrorDetail={syncErrorDetail}
        configIssueMessage={activeConfigNotice}
        isRetryingConfig={isRetryingSupabaseConfig}
        onRetryConfig={handleRetrySupabaseConfig}
        onDismissConfigIssue={() => setIsConfigNoticeDismissed(true)}
      />

      {/* 3-Column Layout Workspace with Non-overlapping Sidebars & Mobile Slide-Over Drawers */}
      <div className="flex-1 flex overflow-hidden relative bg-black min-h-0">
        {/* Mobile Backdrop Scrim when either Drawer is open */}
        {isMobileViewport && (isLeftPanelOpen || isRightPanelOpen) && (
          <div
            onClick={() => {
              setIsLeftPanelOpen(false);
              setIsRightPanelOpen(false);
            }}
            className="fixed inset-0 z-[85] bg-black/55 backdrop-blur-xs md:hidden"
            aria-hidden="true"
          />
        )}

        {/* Left Sidebar (Inline on Desktop, Slide-Over Drawer on Mobile) */}
        <motion.div
          initial={false}
          animate={
            isMobileViewport
              ? {
                  x: isLeftPanelOpen ? 0 : -360,
                  width: 320,
                }
              : {
                  x: 0,
                  width: isLeftPanelOpen ? 340 : 48,
                }
          }
          transition={{ duration: 0.2, ease: 'easeInOut' }}
          className={
            isMobileViewport
              ? `jot-drawer fixed inset-y-0 left-0 z-[90] max-w-[86vw] h-full bg-[#0c0d12] border-r border-neutral-800/80 shadow-2xl flex flex-col overflow-hidden ${
                  isLeftPanelOpen ? 'pointer-events-auto' : 'pointer-events-none'
                }`
              : 'shrink-0 overflow-hidden h-full z-20 bg-[#0c0d12] border-r border-neutral-800/80 relative flex flex-col'
          }
        >
          <div data-tour-target="local-files" className="h-full w-full">
            <LeftPanel
              isCollapsed={!isLeftPanelOpen}
              onTogglePanel={() => setIsLeftPanelOpen((prev) => !prev)}
              blocks={currentDoc?.blocks || []}
              documentTitle={currentDoc?.title || ''}
              currentDocument={currentDoc ?? undefined}
              activeDocId={currentDocId}
              allDocs={activeDocuments}
              trashedCount={trashedDocuments.length}
              onOpenTrashBin={() => setIsTrashBinOpen(true)}
              workspaces={workspaces}
              activeWorkspaceId={activeWorkspaceId}
              activeTab={leftPanelActiveTab}
              onActiveTabChange={setLeftPanelActiveTab}
              workspaceContextDocIds={workspaceContextByWs[activeWorkspaceId] || []}
              onUpdateWorkspaceContextDocIds={(nextIds) =>
                handleUpdateWorkspaceContext(activeWorkspaceId, nextIds)
              }
              onSelectWorkspace={handleSelectWorkspace}
              onCreateWorkspace={(name) => handleCreateWorkspace(name, 'Workspace created from sidebar switcher', [])}
              onRenameWorkspace={handleRenameWorkspace}
              onDeleteWorkspace={handleRequestDeleteWorkspace}
              attachments={attachments}
              quickLinks={quickLinks}
              activeSimulatorUrl={activeSimulatorUrl}
              selectedSourceIds={selectedSourceIds}
              onToggleSourceContext={handleToggleSourceContext}
              onSelectDocument={handleSelectDocument}
              onCreateDocument={(title, wsId, initialContent) => {
                const parsedBlocks: ContentBlock[] | undefined =
                  initialContent && initialContent.trim().length > 0
                    ? parseMarkdownTextToBlocks(initialContent).map((b, i) => ({
                        id: b.id || `b-init-${Date.now()}-${i}`,
                        type: b.type || 'paragraph',
                        content: b.content || '',
                        ...b,
                      }))
                    : undefined;
                return handleCreateLinkedDocument(title, undefined, wsId, parsedBlocks);
              }}
              onOpenReferenceFile={handleOpenReferenceFile}
              onDeleteDocument={handleDeleteNotebook}
              onBulkDeleteDocuments={handleBulkDeleteDocuments}
              onBulkMoveDocuments={handleBulkMoveDocuments}
              onRenameDocument={(docId, newTitle) => {
                commitDocumentMutation(
                  docId,
                  (d) => ({
                    ...d,
                    title: newTitle,
                    blocks: d.blocks.map((b) => (b.type === 'banner' ? { ...b, bannerTitle: newTitle } : b)),
                  }),
                  { flushNow: true }
                );
              }}
              // Menu Bar & Header Props
              userPlan={userPlan}
              user={user}
              syncStatus={syncStatus}
              onOpenPlanModal={() => setIsPlanModalOpen(true)}
              onOpenUnisonAccount={() => setIsUnisonAccountOpen(true)}
              onSignOut={handleSignOut}
              theme={theme}
              viewMode={viewMode}
              onSetViewMode={handleSetViewMode}
              onToggleTheme={handleToggleTheme}
              onUpdateTags={handleUpdateTags}
              onSaveDocumentJson={handleSaveDocumentJson}
              onSaveDocumentMarkdown={handleSaveDocumentMarkdown}
              onLoadDocumentFile={handleLoadDocumentFile}
              isRightPanelOpen={isRightPanelOpen}
              onToggleRightPanel={() => {
                setIsRightPanelOpen((prev) => !prev);
              }}
              onGoHome={() => {
                setActiveView('notebook');
                if (activeDocuments.length > 0 && !currentDocId) {
                  setCurrentDocId(activeDocuments[0].id);
                }
              }}
              onOpenVersionHistory={() => setIsVersionHistoryOpen(true)}
              onOpenTemplateGallery={() => setIsTemplateGalleryOpen(true)}
              onOpenAdvancedLayout={() => setIsAdvancedLayoutOpen(true)}
              onOpenPluginsModal={() => setIsPluginsMarketplaceOpen(true)}
              onAddBlock={(type) => handleAddBlock(type)}
              onToggleSearch={() => setIsSearchOpen((prev) => !prev)}
              onOpenHotkeys={() => {
                setHelpModalTab('markdown');
                setIsHotkeysModalOpen(true);
              }}
              onOpenAiChat={() => {
                setIsRightPanelOpen(true);
                setActiveStudioTool('chat');
              }}
              onOpenImagenModal={() => setIsImagenModalOpen(true)}
              onOpenCodeRunner={() => {
                setIsRightPanelOpen(true);
                setActiveStudioTool('code');
              }}
              onOpenFlashcards={() => {
                setIsRightPanelOpen(true);
                setActiveStudioTool('flashcards');
              }}
              onGenerateFlashcards={handleGenerateFlashcards}
              onOpenSimulator={() => {
                setIsRightPanelOpen(true);
                setActiveStudioTool('simulator');
              }}
              isRulerVisible={isRulerVisible}
              onToggleRuler={() => setIsRulerVisible((prev) => !prev)}
              showDetailedRuler={showDetailedRuler}
              onToggleDetailedRuler={() => setShowDetailedRuler((prev) => !prev)}
              showBlockBorders={showBlockBorders}
              onToggleBlockBorders={handleToggleBlockBorders}
              showPropertiesInReadingMode={showPropertiesInReadingMode}
              onTogglePropertiesInReadingMode={handleTogglePropertiesInReadingMode}
              onOpenPropertiesExplorer={() => {
                setIsRightPanelOpen(true);
                setActiveStudioTool('tags');
              }}
              onOpenThemeStudio={() => setIsThemeStudioOpen(true)}
              onUpdatePageLayout={handleUpdatePageLayout}
              onOpenJottingLabs={
                isDeveloperAccount(user?.email)
                  ? () => {
                      if (onRequestJottingLabs) {
                        onRequestJottingLabs();
                      } else if (typeof window !== 'undefined') {
                        window.history.pushState({}, '', '/jottinglabs');
                        window.dispatchEvent(new Event('jottinglabs:portal-nav'));
                      }
                    }
                  : () => window.location.assign('/labs')
              }
              onOpenSettingsModal={() => setIsSettingsModalOpen(true)}
              canUndo={canUndo}
              canRedo={canRedo}
              onUndo={handleUndo}
              onRedo={handleRedo}
              onCreateWorkspaceDir={(wsName) => handleCreateWorkspace(wsName, 'Created from Workspace Explorer', [])}
              bookmarkedDocIds={bookmarkedDocIds}
              onToggleBookmark={handleToggleBookmark}
              onCreateDailyNote={handleCreateDailyNote}
              dailyNotesEnabled={jottingSettings.enabledPlugins?.dailyNotes !== false}
            />
          </div>
        </motion.div>

        {/* Center Workspace Column (Tab Bar + Editor Canvas) */}
        <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden bg-slate-100 dark:bg-black relative">
          {/* Top of Middle Section: Document Tab Bar */}
          {conflicts.length > 0 && canUseCloudStorage(syncUserId) && (() => {
            const local = documents.find(d => conflicts.includes(d.id));
            if (!local) return null;
            return reviewConflict ? <SyncConflict key={syncUserId+local.id} owner={syncUserId} local={local}
              dismiss={() => setReviewConflict(false)}
              resolve={choice => {
                if (getActiveVaultCacheOwner() !== syncUserId) return;
                removeOfflineActionsByTargets([{ domain: 'doc', key: local.id }]);
                commitDocumentMutation(local.id, () => choice, { flushNow: true });
                setConflicts(list => list.filter(id => id !== local.id));
                setReviewConflict(false);
              }} /> : <button className="bg-amber-100 py-2 text-sm text-amber-950" onClick={() => setReviewConflict(true)}>Review sync conflict · {local.title}</button>;
          })()}
          <DocumentTabBar
            openTabDocIds={openTabDocIds}
            activeTabDocId={currentDocId}
            documents={activeDocuments}
            referenceFilesById={referenceTabsById}
            onSelectTab={handleSelectDocument}
            onCloseTab={handleCloseTab}
            onNewTab={() => handleNewDocument()}
            onReorderTabs={handleReorderTabs}
            viewMode={viewMode}
            onSetViewMode={handleSetViewMode}
            notepads={activeDocNotepads}
            isPlacingNotepad={isPlacingNotepad}
            onTogglePlaceNotepad={() => setIsPlacingNotepad((prev) => !prev)}
            onAddNotepadCenter={handleAddNotepadCenter}
            onToggleCollapseAllNotepads={handleToggleCollapseAllNotepads}
            onFocusNotepad={handleFocusNotepad}
            onDeleteNotepad={(padId) => handleDeleteDocumentNotepad(padId, currentDoc?.id)}
            onGenerateShareLink={handleGenerateViewerShareLink}
            onUnpublishShareLink={handleUnpublishViewerShareLink}
            user={user}
            userPlan={userPlan}
            workspaces={workspaces}
            activeWorkspaceId={activeWorkspaceId}
            workspaceContextDocIds={workspaceContextByWs[activeWorkspaceId] || []}
            onOpenWorkspaceContext={() => {
              setIsLeftPanelOpen(true);
              setLeftPanelActiveTab('context');
            }}
            storageUsedBytes={storageUsedBytes}
            storageLimitBytes={storageLimitBytes}
            documentsCount={activeDocuments.length}
            monthlyDocLimit={
              !isProCloudMode || isProGrantedAccount(user?.email) || isDeveloperAccount(user?.email)
                ? null
                : usageSummary?.monthlyLimit ?? (userPlan === 'free' ? 5 : null)
            }
            onOpenAiChat={() => {
              setIsRightPanelOpen(true);
              setActiveStudioTool('chat');
            }}
            onSelectWorkspace={handleSelectWorkspace}
            onCreateWorkspace={(name) => {
              handleCreateWorkspace(name, 'Workspace created from switcher', []);
            }}
            onRenameWorkspace={handleRenameWorkspace}
            onDeleteWorkspace={handleRequestDeleteWorkspace}
            onOpenUserSettings={(tab) => setUserSettingsModalTab(tab || 'profile')}
            onOpenEditorSettings={() => setIsSettingsModalOpen(true)}
            onOpenPlanModal={() => setIsPlanModalOpen(true)}
            onOpenLegalPortal={(docId) => setLegalPortalDocId(docId || 'privacy-policy')}
            onOpenHotkeys={() => {
              setHelpModalTab('markdown');
              setIsHotkeysModalOpen(true);
            }}
            onOpenCmsConsole={
              isDeveloperAccount(user?.email) ? () => setIsCmsConsoleOpen(true) : undefined
            }
            onOpenAdminConsole={
              isDeveloperAccount(user?.email) ? () => handleNavigateToAdminPortal() : undefined
            }
            onSignOut={handleSignOut}
            activeCollaborators={activeCollaborators}
            isProCloudMode={isProCloudMode}
            localFolderName={localVaultDirName}
            localFolderNeedsReconnect={localVaultPermission === 'needs-reconnect'}
            localVaultBinding={localVaultBinding}
            localVaultActivity={localVaultActivity}
            localVaultError={localVaultError}
            syncStatus={syncStatus}
            syncErrorDetail={syncErrorDetail}
            isLocalGuestMode={isLocalGuestMode && !user}
            onOpenLocalVaultModal={() => setIsLocalVaultModalOpen(true)}
            onOpenSyncBreakdownModal={() => setIsSyncBreakdownModalOpen(true)}
            localVaultLastSyncedAt={localVaultLastSyncedAt}
            lastCloudSyncedAt={lastCloudSyncedAt}
            onOpenMigrationModal={() => {
              if (!user) {
                handlePromptSignInFromGuest();
              } else if (!isProCloudMode) {
                setIsPlanModalOpen(true);
              } else {
                setIsMigrationModalOpen(true);
              }
            }}
            onPromptSignInFromGuest={handlePromptSignInFromGuest}
            onOpenThemeStudio={() => setIsThemeStudioOpen(true)}
            onOpenJottingLabs={
              isDeveloperAccount(user?.email)
                ? () => {
                    if (onRequestJottingLabs) {
                      onRequestJottingLabs();
                    } else if (typeof window !== 'undefined') {
                      window.history.pushState({}, '', '/jottinglabs');
                      window.dispatchEvent(new Event('jottinglabs:portal-nav'));
                    }
                  }
                : () => window.location.assign('/labs')
            }
            theme={theme}
            onToggleTheme={handleToggleTheme}
            userProfileHandle={myProfile?.handle}
            isActiveWorkspaceLive={myLiveWorkspaces.some((lw) => lw.workspaceId === activeWorkspaceId)}
            isActiveDocLive={Boolean(currentDocId && myLiveJottings.some((lj) => lj.docId === currentDocId))}
            onOpenProfileModal={(tab) => setProfileModalTab(tab || 'profile')}
            onStartOnboardingTour={() => setIsOnboardingTourOpen(true)}
            onOpenFeedback={() => triggerBugFeedbackReporter()}
            isQuickVoiceOpen={isQuickVoiceOpen}
            onToggleQuickVoice={() => setIsQuickVoiceOpen((prev) => !prev)}
          />

          {localVaultPermission === 'needs-reconnect' && (
            <div className="shrink-0 flex items-center justify-between gap-3 px-4 py-2 bg-amber-50 dark:bg-amber-950/40 border-b border-amber-200 dark:border-amber-500/25 text-xs text-amber-900 dark:text-amber-100">
              <div className="flex items-center gap-2 min-w-0">
                <FolderOpen className="w-3.5 h-3.5 text-amber-600 dark:text-amber-300 shrink-0" />
                <span className="truncate">
                  Click Reconnect to keep syncing notes locally in{' '}
                  <strong className="font-semibold text-amber-950 dark:text-white">
                    {localVaultDirName || 'your folder'}
                  </strong>
                  .
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleReconnectLocalFolder}
                  disabled={localVaultBusy}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-[11px] transition-colors cursor-pointer disabled:opacity-60"
                >
                  <RefreshCw className={`w-3 h-3 ${localVaultBusy ? 'animate-spin' : ''}`} />
                  Reconnect
                </button>
                <button
                  type="button"
                  onClick={() => setIsLocalVaultModalOpen(true)}
                  className="px-2 py-1 rounded-md border border-amber-300 dark:border-amber-400/30 hover:bg-amber-100 dark:hover:bg-amber-500/15 text-amber-900 dark:text-amber-200 text-[11px] font-medium transition-colors cursor-pointer"
                >
                  My Folder
                </button>
              </div>
            </div>
          )}

          {/* Center Pane Content Body */}
          <div
            data-tour-target="canvas-area"
            className="flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden relative"
          >
            {/* Cinematic Animated Expansion Overlay from Right Sidebar into Main Canvas */}
            <AnimatePresence>
              {isGraphTransitioning && (
                <motion.div
                  key="graph-expanding-portal"
                  initial={{ opacity: 0.95, x: 260, scale: 0.85, filter: 'blur(6px)' }}
                  animate={{ opacity: [0.95, 0.95, 0], x: 0, scale: 1, filter: 'blur(0px)' }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.75, ease: [0.16, 1, 0.3, 1] }}
                  className="absolute inset-0 z-50 pointer-events-none bg-gradient-to-l from-indigo-950/60 via-purple-950/40 to-transparent flex items-center justify-center border-l-2 border-indigo-500/70"
                >
                  <div className="flex items-center gap-3 px-4 py-2 bg-[#0c0d12]/95 border border-indigo-500/80 rounded-2xl shadow-2xl text-indigo-200 text-xs font-semibold backdrop-blur-md">
                    <div className="w-2.5 h-2.5 rounded-full bg-indigo-500 animate-ping" />
                    <span>Opening Vault...</span>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {isSplitView &&
            openTabDocIds.some((id) =>
              activeDocuments.some((d) => d.id === id && getDocOwnerWorkspaceId(d, workspaces) === activeWorkspaceId)
            ) ? (
              <div className="flex-1 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 p-3 overflow-y-auto bg-black custom-scrollbar min-h-0">
                {openTabDocIds.map((docId) => {
                  const doc = activeDocuments.find(
                    (d) => d.id === docId && getDocOwnerWorkspaceId(d, workspaces) === activeWorkspaceId
                  );
                  if (!doc) return null;
                  const isActive = docId === currentDocId;
                  return (
                    <div 
                      key={docId} 
                      onClick={() => setCurrentDocId(docId)}
                      className={`flex flex-col h-[750px] bg-neutral-950 border rounded-2xl overflow-hidden shadow-2xl relative transition-all ${
                        isActive ? 'border-indigo-500 ring-1 ring-indigo-500' : 'border-neutral-800 opacity-90 hover:opacity-100'
                      }`}
                    >
                      <div className="px-3 py-2 bg-[#12131a] border-b border-neutral-800 flex items-center justify-between text-xs font-bold text-white shrink-0">
                        <span className="truncate max-w-[200px]">{doc.title}</span>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            handleCloseTab(docId);
                          }}
                          className="p-1 text-neutral-400 hover:text-rose-400 hover:bg-neutral-800 rounded cursor-pointer"
                          title="Close pane"
                        >
                          ✕
                        </button>
                      </div>
                      <div className="flex-1 overflow-hidden relative">
                        <ErrorBoundary fallbackTitle="Document Pane Error">
                          <CenterPanel
                            document={doc}
                            allDocuments={activeDocuments}
                            workspaces={workspaces}
                            workspaceContextDocIds={workspaceContextByWs[activeWorkspaceId] || []}
                            userId={syncUserId}
                            onSelectDocument={handleSelectDocument}
                            onCreateLinkedDocument={(title, parentId) => handleCreateLinkedDocument(title, parentId)}
                            onUpdateTagsAndWorkspace={handleUpdateTagsAndWorkspace}
                            selectedSourceCount={selectedSourceIds.length}
                            userPlan={userPlan}
                            theme={theme}
                            viewMode={viewMode}
                            onSetViewMode={handleSetViewMode}
                            onUpdateTitle={handleUpdateTitle}
                            onUpdateBlock={handleUpdateBlock}
                            onInsertBlocks={handleInsertBlocks}
                            onAddBlock={handleAddBlock}
                            onInsertSideBlock={handleInsertSideBlock}
                            onRemoveBlock={handleRemoveBlock}
                            onMoveBlock={handleMoveBlock}
                            onReorderBlocks={handleReorderBlocks}
                            onReplaceBlocks={(newBlocks, newTitle) =>
                              handleReplaceActiveDocBlocks(newBlocks, newTitle, doc.id)
                            }
                            isSearchOpen={isSearchOpen}
                            onToggleSearch={() => setIsSearchOpen((prev) => !prev)}
                            isRulerVisible={false}
                            onToggleRuler={() => {}}
                            showDetailedRuler={false}
                            onToggleDetailedRuler={() => {}}
                            showBlockBorders={showBlockBorders}
                            onToggleBlockBorders={() => setShowBlockBorders((prev) => !prev)}
                            showPropertiesInReadingMode={showPropertiesInReadingMode}
                            onTogglePropertiesInReadingMode={handleTogglePropertiesInReadingMode}
                            onOpenPropertiesExplorer={() => {
                              setIsRightPanelOpen(true);
                              setActiveStudioTool('tags');
                            }}
                            onUpdateProperties={handleUpdateProperties}
                            isLeftPanelOpen={false}
                            isRightPanelOpen={false}
                            comments={notesComments}
                            onAddComment={handleAddNoteComment}
                            onReplyComment={handleReplyNoteComment}
                            onResolveComment={handleResolveNoteComment}
                            onDeleteComment={handleDeleteNoteComment}
                            jottingSettings={jottingSettings}
                            editingMode={editingMode}
                            onSetEditingMode={setEditingMode}
                            onAiAssistPrompt={async (prompt) => {
                              handleAddNoteComment(`Prompt query: "${prompt}" asked with ${selectedSourceIds.length} context sources.`, 'AI Chat');
                            }}
                            isPlacingNotepad={isPlacingNotepad}
                            onCancelPlacingNotepad={() => setIsPlacingNotepad(false)}
                            onPlaceNotepadAt={(x, y, anchor) => handlePlaceNotepadAt(x, y, doc.id, anchor)}
                            onUpdateNotepad={(padId, updates) => handleUpdateDocumentNotepad(padId, updates, doc.id)}
                            onCommitNotepad={(padId, updates) => handleCommitDocumentNotepad(padId, updates, doc.id)}
                            onDeleteNotepad={(padId) => handleDeleteDocumentNotepad(padId, doc.id)}
                            onBringNotepadToFront={(padId) => handleBringNotepadToFront(padId, doc.id)}
                            focusedNotepadId={focusedNotepadId}
                            onClearFocusedNotepad={() => setFocusedNotepadId(null)}
                            onUpdatePageLayout={handleUpdatePageLayout}
                            onResizeTransactionStart={handleResizeTransactionStart}
                            onResizeTransactionEnd={handleResizeTransactionEnd}
                            onPushLayoutSnapshot={handlePushLayoutSnapshot}
                            activeImageSettingsBlockId={
                              activeImageSettingsDoc?.id === doc.id ? activeImageSettingsBlock?.id ?? null : null
                            }
                            onOpenImageSettings={(blockId, docId) => setImageSettingsTarget({ docId, blockId })}
                            onCloseImageSettings={() => setImageSettingsTarget(null)}
                            onFlushLocalSave={handleFlushLocalSave}
                            syncStatus={syncStatus}
                            activeCollaborators={activeCollaborators}
                            onActiveBlockFocusChange={handleActiveBlockFocusChange}
                            attachments={attachments}
                            flashcards={flashcards}
                            onOpenReferenceAttachment={handleOpenReferenceAttachment}
                            onOpenFlashcards={() => {
                              setIsRightPanelOpen(true);
                              setActiveStudioTool('flashcards');
                            }}
                            onOpenSyncModal={() => setIsSyncBreakdownModalOpen(true)}
                          />
                        </ErrorBoundary>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : currentDocId.startsWith('ref-file:') && referenceTabsById[currentDocId] ? (
              <div className="flex-1 flex flex-col min-h-0 overflow-hidden bg-black">
                <Suspense fallback={<div className="flex-1 flex items-center justify-center text-xs text-neutral-400">Loading document viewer...</div>}>
                  <DocumentReferenceViewer
                    file={referenceTabsById[currentDocId]}
                    userId={syncUserId}
                    mode="tab"
                    onClose={() => handleCloseTab(currentDocId)}
                    onFloatSideBySide={handleFloatReferenceTab}
                    onInsertReferenceIntoDoc={handleInsertReferenceIntoDoc}
                    onSaveFileContent={handleSaveReferenceFileContent}
                  />
                </Suspense>
              </div>
            ) : viewMode === 'graph' && !currentDoc ? (
              <div className="flex-1 bg-black flex flex-col min-h-0 overflow-hidden">
                <Suspense fallback={<div className="flex-1 flex items-center justify-center text-xs text-neutral-400">Loading vault...</div>}>
                  <FullPageGraphView
                    mode="full"
                    document={activeDocuments[0]}
                    allDocuments={activeDocuments}
                    onSelectDocument={handleSelectDocument}
                    onSetViewMode={handleSetViewMode}
                    onCollapse={() => handleSetViewMode('edit')}
                    onCreateNewNote={async (title) => {
                      handleCreateLinkedDocument(title);
                      return undefined;
                    }}
                  />
                </Suspense>
              </div>
            ) : !currentDoc ? (
              <WorkspaceEmptyCanvas
                userName={user?.name}
                wsDocCount={
                  activeDocuments.filter(
                    (d) => getDocOwnerWorkspaceId(d, workspaces) === activeWorkspaceId
                  ).length
                }
                isLeftPanelOpen={isLeftPanelOpen}
                onOpenSidebar={() => setIsLeftPanelOpen(true)}
                onNewJotting={() => handleNewDocument()}
                onOpenQuickVoice={() => setIsQuickVoiceOpen(true)}
              />
            ) : (
              <ErrorBoundary fallbackTitle="Document Editor Error">
                <CenterPanel
                  document={currentDoc}
                  allDocuments={activeDocuments}
                  workspaces={workspaces}
                  workspaceContextDocIds={workspaceContextByWs[activeWorkspaceId] || []}
                  userId={syncUserId}
                  onSelectDocument={handleSelectDocument}
                  onCreateLinkedDocument={(title, parentId) => handleCreateLinkedDocument(title, parentId)}
                  onUpdateTagsAndWorkspace={handleUpdateTagsAndWorkspace}
                  onUpdateProperties={handleUpdateProperties}
                  selectedSourceCount={selectedSourceIds.length}
                  userPlan={userPlan}
                  theme={theme}
                  viewMode={viewMode}
                  onSetViewMode={handleSetViewMode}
                  onUpdateTitle={handleUpdateTitle}
                  onUpdateBlock={handleUpdateBlock}
                  onInsertBlocks={handleInsertBlocks}
                  onAddBlock={handleAddBlock}
                  onInsertSideBlock={handleInsertSideBlock}
                  onRemoveBlock={handleRemoveBlock}
                  onMoveBlock={handleMoveBlock}
                  onReorderBlocks={handleReorderBlocks}
                  onReplaceBlocks={(newBlocks, newTitle) =>
                    handleReplaceActiveDocBlocks(newBlocks, newTitle, currentDoc.id)
                  }
                  isSearchOpen={isSearchOpen}
                  onToggleSearch={() => setIsSearchOpen((prev) => !prev)}
                  isRulerVisible={isRulerVisible}
                  onToggleRuler={() => setIsRulerVisible((prev) => !prev)}
                  showDetailedRuler={showDetailedRuler}
                  onToggleDetailedRuler={() => setShowDetailedRuler((prev) => !prev)}
                  showBlockBorders={showBlockBorders}
                  onToggleBlockBorders={() => setShowBlockBorders((prev) => !prev)}
                  showPropertiesInReadingMode={showPropertiesInReadingMode}
                  onTogglePropertiesInReadingMode={handleTogglePropertiesInReadingMode}
                  onOpenPropertiesExplorer={() => {
                    setIsRightPanelOpen(true);
                    setActiveStudioTool('tags');
                  }}
                  isLeftPanelOpen={isLeftPanelOpen}
                  onToggleLeftPanel={() => setIsLeftPanelOpen((prev) => !prev)}
                  isRightPanelOpen={isRightPanelOpen}
                  onToggleRightPanel={() => {
                    setIsRightPanelOpen((prev) => !prev);
                  }}
                  comments={notesComments}
                  onAddComment={handleAddNoteComment}
                  onReplyComment={handleReplyNoteComment}
                  onResolveComment={handleResolveNoteComment}
                  onDeleteComment={handleDeleteNoteComment}
                  jottingSettings={jottingSettings}
                  editingMode={editingMode}
                  onSetEditingMode={setEditingMode}
                  onAiAssistPrompt={async (prompt) => {
                    handleAddNoteComment(`Prompt query: "${prompt}" asked with ${selectedSourceIds.length} context sources.`, 'AI Chat');
                  }}
                  isPlacingNotepad={isPlacingNotepad}
                  onCancelPlacingNotepad={() => setIsPlacingNotepad(false)}
                  onPlaceNotepadAt={(x, y, anchor) => handlePlaceNotepadAt(x, y, currentDoc?.id, anchor)}
                  onUpdateNotepad={(padId, updates) => handleUpdateDocumentNotepad(padId, updates, currentDoc?.id)}
                  onCommitNotepad={(padId, updates) => handleCommitDocumentNotepad(padId, updates, currentDoc?.id)}
                  onDeleteNotepad={(padId) => handleDeleteDocumentNotepad(padId, currentDoc?.id)}
                  onBringNotepadToFront={(padId) => handleBringNotepadToFront(padId, currentDoc?.id)}
                  focusedNotepadId={focusedNotepadId}
                  onClearFocusedNotepad={() => setFocusedNotepadId(null)}
                  onUpdatePageLayout={handleUpdatePageLayout}
                  onResizeTransactionStart={handleResizeTransactionStart}
                  onResizeTransactionEnd={handleResizeTransactionEnd}
                  onPushLayoutSnapshot={handlePushLayoutSnapshot}
                  activeImageSettingsBlockId={
                    activeImageSettingsDoc?.id === currentDoc.id ? activeImageSettingsBlock?.id ?? null : null
                  }
                  onOpenImageSettings={(blockId, docId) => setImageSettingsTarget({ docId, blockId })}
                  onCloseImageSettings={() => setImageSettingsTarget(null)}
                  onFlushLocalSave={handleFlushLocalSave}
                  syncStatus={syncStatus}
                  activeCollaborators={activeCollaborators}
                  onActiveBlockFocusChange={handleActiveBlockFocusChange}
                  attachments={attachments}
                  flashcards={flashcards}
                  onOpenReferenceAttachment={handleOpenReferenceAttachment}
                  onOpenFlashcards={() => {
                    setIsRightPanelOpen(true);
                    setActiveStudioTool('flashcards');
                  }}
                  onOpenSyncModal={() => setIsSyncBreakdownModalOpen(true)}
                  isProCloudMode={isProCloudMode}
                  localVaultTargetLabel={localVaultDirName || localVaultBinding.targetLabel || 'Browser Vault'}
                  localVaultActivityLabel={
                    localVaultPermission === 'needs-reconnect' || localVaultActivity.phase === 'needs-reconnect'
                      ? 'Reconnect'
                      : localVaultActivity.phase === 'syncing' || localVaultActivity.phase === 'hydrating'
                      ? 'Syncing...'
                      : localVaultActivity.phase === 'offline-queued'
                      ? 'Queued'
                      : localVaultActivity.phase === 'error'
                      ? 'Error'
                      : 'Synced'
                  }
                />
              </ErrorBoundary>
            )}
          </div>
        </div>

        {/* Right Floating Reference Sidebar (PDFs, Images, CSV, Code & Documents Side-by-Side) */}
        <AnimatePresence initial={false}>
          {floatingRefFile && (
            <motion.aside
              key="floating-reference-sidebar"
              aria-label="Reference Document Viewer"
              initial={{ width: 0, opacity: 0 }}
              animate={{ width: 'auto', opacity: 1 }}
              exit={{ width: 0, opacity: 0 }}
              transition={{ type: 'spring', damping: 28, stiffness: 280 }}
              className={
                isMobileViewport
                  ? 'fixed inset-y-0 right-0 z-[95] w-[min(94vw,400px)] h-full bg-black/95 shadow-2xl overflow-hidden'
                  : 'shrink-0 overflow-hidden h-full z-25 bg-black/95'
              }
            >
              <div className="h-full p-2.5 pl-2 flex flex-col">
                <Suspense fallback={<div className="w-[320px] sm:w-[380px] flex-1 flex items-center justify-center text-xs text-neutral-400">Loading document viewer...</div>}>
                  <DocumentReferenceViewer
                    file={floatingRefFile}
                    userId={syncUserId}
                    mode="floating-sidebar"
                    onClose={() => setFloatingRefFile(null)}
                    onExpandToTab={handleExpandReferenceToTab}
                    onInsertReferenceIntoDoc={handleInsertReferenceIntoDoc}
                    onSaveFileContent={handleSaveReferenceFileContent}
                  />
                </Suspense>
              </div>
            </motion.aside>
          )}
        </AnimatePresence>

        {/* Right Panel: AI Copilot, Tools, Notes & Inspector */}
        <AnimatePresence initial={false}>
          {isRightPanelOpen && (
            <motion.div
              key="right-panel-drawer"
              initial={isMobileViewport ? { x: 380, opacity: 0 } : { width: 0, opacity: 0 }}
              animate={
                isMobileViewport
                  ? { x: 0, opacity: 1 }
                  : {
                      width:
                        rightPanelActiveTab === 'code' || activeStudioTool === 'code'
                          ? isCodeRunnerMaximized
                            ? 760
                            : 560
                          : rightPanelActiveTab === 'flashcards' || activeStudioTool === 'flashcards'
                          ? 380
                          : 340,
                      opacity: 1,
                    }
              }
              exit={isMobileViewport ? { x: 380, opacity: 0 } : { width: 0, opacity: 0 }}
              transition={{ type: 'spring', damping: 28, stiffness: 280 }}
              className={
                isMobileViewport
                  ? 'jot-drawer fixed inset-y-0 right-0 z-[90] w-[min(92vw,380px)] h-full bg-white dark:bg-black border-l border-slate-200 dark:border-neutral-800/80 shadow-2xl overflow-hidden'
                  : 'shrink-0 overflow-hidden h-full z-20 bg-white dark:bg-black border-l border-slate-200 dark:border-neutral-800/80'
              }
            >
              <div
                style={
                  isMobileViewport
                    ? undefined
                    : {
                        width:
                          rightPanelActiveTab === 'code' || activeStudioTool === 'code'
                            ? isCodeRunnerMaximized
                              ? 760
                              : 560
                            : rightPanelActiveTab === 'flashcards' || activeStudioTool === 'flashcards'
                            ? 380
                            : 340,
                      }
                }
                className="h-full w-full"
                data-tour-target="ai-panel"
              >
                <RightPanel
                  currentDocument={currentDoc ?? undefined}
                  allDocs={activeDocuments}
                  workspaces={workspaces}
                  activeWorkspaceId={activeWorkspaceId}
                  attachments={attachments}
                  flashcards={flashcards}
                  isGeneratingFlashcards={isGeneratingFlashcards}
                  onGenerateFlashcards={handleGenerateFlashcards}
                  onUpdateFlashcards={setFlashcards}
                  user={user}
                  workspaceId={activeWorkspaceId}
                  viewMode={viewMode}
                  activeStudioTool={activeStudioTool}
                  onSelectStudioTool={setActiveStudioTool}
                  onActiveTabChange={(tab) => setRightPanelActiveTab(tab)}
                  isCodeMaximized={isCodeRunnerMaximized}
                  onToggleCodeMaximize={() => setIsCodeRunnerMaximized((v) => !v)}
                  onSelectDocument={handleSelectDocument}
                  onCreateDocument={(title, initialBlocks) =>
                    handleCreateLinkedDocument(title, undefined, activeWorkspaceId, initialBlocks)
                  }
                  onCreateDocumentWithContent={(title, markdownContent) => {
                    const parsed = parseMarkdownTextToBlocks(markdownContent);
                    const blocks: ContentBlock[] =
                      parsed.length > 0
                        ? parsed.map((b, i) => ({
                            id: `b-ai-${Date.now()}-${i}`,
                            type: (b.type || 'paragraph') as ContentBlock['type'],
                            content: b.content || '',
                            ...b,
                          }))
                        : [{ id: `b-ai-${Date.now()}`, type: 'paragraph', content: markdownContent }];
                    handleCreateLinkedDocument(title, undefined, activeWorkspaceId, blocks);
                  }}
                  onInsertMarkdownBlocks={(markdownContent) => {
                    const parsed = parseMarkdownTextToBlocks(markdownContent);
                    const blocks: ContentBlock[] =
                      parsed.length > 0
                        ? parsed.map((b, i) => ({
                            id: `b-ai-${Date.now()}-${i}`,
                            type: (b.type || 'paragraph') as ContentBlock['type'],
                            content: b.content || '',
                            ...b,
                          }))
                        : [{ id: `b-ai-${Date.now()}`, type: 'paragraph', content: markdownContent }];
                    handleInsertBlocks(blocks);
                  }}
                  onWorkspaceMutation={handleAiWorkspaceMutation}
                  onDeleteDocument={handleDeleteNotebook}
                  onRenameDocument={(docId, newTitle) => {
                    commitDocumentMutation(
                      docId,
                      (d) => ({ ...d, title: newTitle }),
                      { flushNow: false }
                    );
                  }}
                  onTogglePanel={() => setIsRightPanelOpen(false)}
                  onAddBlockToDoc={(type, content, extra) => handleInsertBlocks([{ id: `b-${Date.now()}-${Math.random()}`, type, content, ...extra }])}
                  onAddConceptWikilink={handleAddConceptWikilink}
                  onOpenFullGraph={handleOpenFullGraphAnimated}
                  onUpdateTags={handleUpdateTags}
                  onUpdateProperties={handleUpdateProperties}
                  showPropertiesInReadingMode={showPropertiesInReadingMode}
                  onTogglePropertiesInReadingMode={handleTogglePropertiesInReadingMode}
                />
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Outermost-Right Floating Image Settings Box — Spaced outside everything & shifts entire workspace left */}
        <AnimatePresence initial={false}>
          {activeImageSettingsBlock && activeImageSettingsDoc && (
            <motion.aside
              key="outer-image-settings-drawer"
              aria-label="Image Settings"
              initial={{ width: 0, opacity: 0 }}
              animate={{ width: 'auto', opacity: 1 }}
              exit={{ width: 0, opacity: 0 }}
              transition={{ type: 'spring', damping: 28, stiffness: 280 }}
              className={
                isMobileViewport
                  ? 'fixed inset-y-0 right-0 z-[95] w-[min(94vw,380px)] h-full bg-black shadow-2xl overflow-hidden'
                  : 'shrink-0 overflow-hidden h-full z-25 bg-black'
              }
            >
              <div className="w-full md:w-[376px] h-full p-3 pl-2 flex flex-col">
                <Suspense fallback={null}>
                  <ImageSettingsPanel
                    block={activeImageSettingsBlock}
                    onUpdateBlock={(blockId, updates) => {
                      if (activeImageSettingsDoc.id === currentDoc?.id) {
                        handleUpdateBlock(blockId, updates);
                      } else {
                        commitDocumentMutation(
                          activeImageSettingsDoc.id,
                          (d) => ({
                            ...d,
                            blocks: d.blocks.map((b) =>
                              b.id === blockId ? { ...b, ...updates } : b
                            ),
                          }),
                          { flushNow: false }
                        );
                      }
                    }}
                    onDeleteBlock={(blockId) => {
                      if (activeImageSettingsDoc.id === currentDoc?.id) {
                        handleRemoveBlock(blockId);
                      } else {
                        commitDocumentMutation(
                          activeImageSettingsDoc.id,
                          (d) => ({
                            ...d,
                            blocks: normalizeOrphanLayoutRows(
                              d.blocks.filter((b) => b.id !== blockId)
                            ),
                          }),
                          { flushNow: false }
                        );
                      }
                      setImageSettingsTarget(null);
                    }}
                    onClose={() => setImageSettingsTarget(null)}
                  />
                </Suspense>
              </div>
            </motion.aside>
          )}
        </AnimatePresence>
      </div>

      {/* Fixed Modern Mobile Bottom Navigation Bar + Workspace Tools Sheet */}
      <MobileBottomBar
        activeTab={
          isLeftPanelOpen ? 'files' : isRightPanelOpen ? 'ai' : 'write'
        }
        onSelectFiles={() => {
          setIsRightPanelOpen(false);
          setIsLeftPanelOpen((prev) => !prev);
        }}
        onSelectWrite={() => {
          setIsLeftPanelOpen(false);
          setIsRightPanelOpen(false);
        }}
        onCreateNew={() => {
          setIsLeftPanelOpen(false);
          setIsRightPanelOpen(false);
          handleNewDocument();
        }}
        onSelectAi={() => {
          setIsLeftPanelOpen(false);
          setActiveStudioTool('chat');
          setIsRightPanelOpen((prev) => !prev || activeStudioTool !== 'chat');
        }}
        onOpenOutline={() => {
          setIsLeftPanelOpen(false);
          setActiveStudioTool('outline');
          setIsRightPanelOpen(true);
        }}
        onOpenLocalStorage={() => {
          setIsLeftPanelOpen(false);
          setIsRightPanelOpen(false);
          setIsLocalVaultModalOpen(true);
        }}
        onOpenHelp={() => {
          setHelpModalTab('markdown');
          setIsHotkeysModalOpen(true);
        }}
        onStartTour={() => {
          setIsLeftPanelOpen(false);
          setIsRightPanelOpen(false);
          setIsOnboardingTourOpen(true);
        }}
        onOpenFeedback={() => triggerBugFeedbackReporter()}
        onOpenVoice={() => {
          setIsLeftPanelOpen(false);
          setIsRightPanelOpen(false);
          setIsQuickVoiceOpen(true);
        }}
        isDark={theme === 'dark'}
        onToggleTheme={handleToggleTheme}
      />

      {/* Workspace Theme Studio & Procedural Theme Generator */}
      <WorkspaceThemeStudioModal
        isOpen={isThemeStudioOpen}
        onClose={() => setIsThemeStudioOpen(false)}
      />

      {/* Persistent Floating Quick Voice Capture Bar (100% Browser-Local Web Speech API + Workspace Commander) */}
      <QuickVoiceCaptureBar
        isOpen={isQuickVoiceOpen}
        hasActiveDocument={Boolean(currentDoc)}
        activeDocumentId={currentDoc?.id}
        activeDocumentTitle={currentDoc?.title}
        documents={activeDocuments}
        workspaces={workspaces}
        onClose={() => setIsQuickVoiceOpen(false)}
        onExecuteWorkspaceCommand={(cmd: WorkspaceVoiceCommand) => {
          switch (cmd.type) {
            case 'sidebar-left':
              setIsLeftPanelOpen((prev) => (cmd.open === 'toggle' ? !prev : cmd.open));
              return;
            case 'sidebar-right':
              setIsRightPanelOpen((prev) => (cmd.open === 'toggle' ? !prev : cmd.open));
              return;
            case 'panels-all':
              setIsLeftPanelOpen(cmd.open);
              setIsRightPanelOpen(cmd.open);
              return;
            case 'switch-tool':
              setIsRightPanelOpen(true);
              setActiveStudioTool(cmd.tool);
              return;
            case 'switch-view':
              if (cmd.view === 'graph') {
                handleSetViewMode('graph');
              } else {
                handleSetViewMode(cmd.view);
              }
              return;
            case 'theme':
              if (
                cmd.mode === 'toggle' ||
                (cmd.mode === 'dark' && theme !== 'dark') ||
                (cmd.mode === 'light' && theme === 'dark')
              ) {
                handleToggleTheme();
              }
              return;
            case 'new-note':
              if (cmd.title) {
                void handleCreateLinkedDocument(cmd.title, undefined, activeWorkspaceId);
              } else {
                handleNewDocument();
              }
              return;
            case 'open-note':
              handleSelectDocument(cmd.docId);
              return;
            case 'switch-workspace':
              handleSelectWorkspace(cmd.workspaceId);
              return;
            case 'tab-nav': {
              if (cmd.direction === 'close') {
                if (currentDocId) {
                  handleCloseTab(currentDocId);
                } else {
                  return 'No active tab to close';
                }
                return;
              }
              const validTabs = openTabDocIds.filter(
                (id) => id === 'view-graph' || activeDocuments.some((d) => d.id === id)
              );
              if (validTabs.length <= 1) return 'Only one tab open';
              const curIdx = currentDocId ? validTabs.indexOf(currentDocId) : 0;
              const nextIdx =
                cmd.direction === 'next'
                  ? (curIdx + 1) % validTabs.length
                  : (curIdx - 1 + validTabs.length) % validTabs.length;
              const targetId = validTabs[nextIdx];
              if (targetId === 'view-graph') {
                handleSetViewMode('graph');
              } else {
                handleSelectDocument(targetId);
              }
              return;
            }
            case 'undo':
              handleUndo();
              return;
            case 'redo':
              handleRedo();
              return;
            case 'insert-block': {
              if (!currentDoc) {
                const title = cmd.text || 'Voice Note';
                const firstBlock: ContentBlock =
                  cmd.blockType === 'heading'
                    ? { id: `b-vc-${Date.now()}`, type: 'heading', headingLevel: 2, content: cmd.text }
                    : cmd.blockType === 'todo'
                    ? { id: `b-vc-${Date.now()}`, type: 'todo', content: cmd.text, checked: false, todoChecked: false }
                    : cmd.blockType === 'code'
                    ? { id: `b-vc-${Date.now()}`, type: 'code', language: 'python', content: cmd.text }
                    : cmd.blockType === 'quote'
                    ? { id: `b-vc-${Date.now()}`, type: 'quote', content: cmd.text }
                    : { id: `b-vc-${Date.now()}`, type: 'callout', calloutType: 'info', content: cmd.text };
                void handleCreateLinkedDocument(title, undefined, activeWorkspaceId, [firstBlock]);
                return `Created note with ${cmd.blockType} block`;
              }
              const anchorId =
                activeFocusedBlockIdRef.current || currentDoc.blocks[currentDoc.blocks.length - 1]?.id;
              const block: ContentBlock =
                cmd.blockType === 'heading'
                  ? { id: `b-vc-${Date.now()}`, type: 'heading', headingLevel: 2, content: cmd.text }
                  : cmd.blockType === 'todo'
                  ? { id: `b-vc-${Date.now()}`, type: 'todo', content: cmd.text, checked: false, todoChecked: false }
                  : cmd.blockType === 'code'
                  ? { id: `b-vc-${Date.now()}`, type: 'code', language: 'python', content: cmd.text }
                  : cmd.blockType === 'quote'
                  ? { id: `b-vc-${Date.now()}`, type: 'quote', content: cmd.text }
                  : { id: `b-vc-${Date.now()}`, type: 'callout', calloutType: 'info', content: cmd.text };
              handleInsertBlocks([block], anchorId);
              return;
            }
            case 'scroll': {
              const scroller =
                (document.querySelector('.editor-scroll-container') as HTMLElement | null) ||
                document.getElementById('main-document-workspace-canvas');
              if (scroller) {
                scroller.scrollTo({
                  top: cmd.direction === 'top' ? 0 : scroller.scrollHeight,
                  behavior: 'smooth',
                });
              }
              return;
            }
            case 'open-modal':
              if (cmd.modal === 'settings') {
                if (user) {
                  setUserSettingsModalTab('profile');
                } else {
                  setIsSettingsModalOpen(true);
                }
              } else {
                setHelpModalTab('shortcuts');
                setIsHotkeysModalOpen(true);
              }
              return;
            default:
              return;
          }
        }}
        onStreamDirectSegment={(segment: FinalSpeechSegment) => {
          if (!currentDoc) return;
          const targetId = activeFocusedBlockIdRef.current;
          const targetBlock =
            currentDoc.blocks.find(
              (b) =>
                b.id === targetId &&
                (b.type === 'paragraph' || b.type === 'heading' || b.type === 'quote' || b.type === 'callout')
            ) ||
            [...currentDoc.blocks]
              .reverse()
              .find((b) => b.type === 'paragraph' || b.type === 'heading');

          if (segment.command === 'new-paragraph') {
            handleAddBlock('paragraph');
            return;
          }
          if (segment.command === 'heading' && segment.text) {
            const cleanHeading = segment.text.replace(/^##\s+/, '').trim();
            if (cleanHeading) {
              handleInsertBlocks(
                [{ id: `b-qvh-${Date.now()}`, type: 'heading', headingLevel: 2, content: cleanHeading }],
                targetBlock?.id
              );
            }
            return;
          }
          if (segment.command === 'bullet' && segment.text) {
            handleInsertBlocks(
              [{ id: `b-qvb-${Date.now()}`, type: 'paragraph', content: segment.text }],
              targetBlock?.id
            );
            return;
          }
          if (segment.command === 'new-line' && targetBlock) {
            handleUpdateBlock(targetBlock.id, {
              content: `${String(targetBlock.content || '').trimEnd()}\n`,
            });
            return;
          }
          if (!segment.text) return;

          if (targetBlock) {
            const existing = String(targetBlock.content || '');
            const sep = !existing || existing.endsWith('\n') || existing.endsWith(' ') ? '' : ' ';
            handleUpdateBlock(targetBlock.id, { content: `${existing}${sep}${segment.text}` });
          } else {
            handleInsertBlocks([
              {
                id: `b-qvp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                type: 'paragraph',
                content: segment.text,
              },
            ]);
          }
        }}
        onInsertTranscript={(transcriptText: string) => {
          if (!currentDoc) return;
          const chunks = transcriptText
            .split(/\n{2,}/)
            .map((c) => c.trim())
            .filter(Boolean);
          if (chunks.length === 0) return;
          const newBlocks: ContentBlock[] = chunks.map((chunk, idx) =>
            chunk.startsWith('## ')
              ? {
                  id: `b-voice-ins-h-${Date.now()}-${idx}`,
                  type: 'heading',
                  headingLevel: 2,
                  content: chunk.replace(/^##\s+/, '').trim(),
                }
              : {
                  id: `b-voice-ins-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
                  type: 'paragraph',
                  content: chunk,
                }
          );
          const anchorId =
            activeFocusedBlockIdRef.current || currentDoc.blocks[currentDoc.blocks.length - 1]?.id;
          handleInsertBlocks(newBlocks, anchorId);
          setToastMessage(`Inserted ${newBlocks.length} spoken block${newBlocks.length > 1 ? 's' : ''}`);
        }}
        onCreateNoteFromTranscript={(transcriptText: string) => {
          const chunks = transcriptText
            .split(/\n{2,}/)
            .map((c) => c.trim())
            .filter(Boolean);
          const firstWords = (chunks[0] || 'Voice Note')
            .replace(/^[#*\-\s]+/, '')
            .split(/\s+/)
            .slice(0, 6)
            .join(' ');
          const title = firstWords ? `${firstWords}${firstWords.length >= 34 ? '' : ''}` : 'Voice Note';
          const blocks: ContentBlock[] = chunks.map((chunk, idx) => ({
            id: `b-voice-new-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
            type: chunk.startsWith('## ') ? 'heading' : 'paragraph',
            headingLevel: chunk.startsWith('## ') ? 2 : undefined,
            content: chunk.startsWith('## ') ? chunk.replace(/^##\s+/, '').trim() : chunk,
          }));
          void handleCreateLinkedDocument(title, undefined, activeWorkspaceId, blocks);
          setToastMessage(`Created note “${title}” from voice capture`);
        }}
      />

      {/* SaaS Account, Workspaces, Trial Space & GDPR Settings Modal */}
      {user && userSettingsModalTab && (
        <Suspense fallback={null}>
          <UserSettingsModal
            isOpen={Boolean(userSettingsModalTab)}
            initialTab={userSettingsModalTab}
            onClose={() => setUserSettingsModalTab(null)}
            user={user}
            userPlan={userPlan}
            workspaces={workspaces}
            activeWorkspaceId={activeWorkspaceId}
            onSelectWorkspace={handleSelectWorkspace}
            onCreateWorkspace={(name) => {
              handleCreateWorkspace(name, 'Workspace created from settings', []);
            }}
            onRenameWorkspace={handleRenameWorkspace}
            onDeleteWorkspace={handleRequestDeleteWorkspace}
            documents={activeDocuments}
            storageUsedBytes={storageUsedBytes}
            storageLimitBytes={storageLimitBytes}
            usageSummary={usageSummary}
            onRefreshUsage={refreshUsageSummary}
            onUpdateUserLocal={(updates) => {
              setUser((prev) => (prev ? { ...prev, ...updates } : prev));
            }}
            onOpenPlanModal={() => setIsPlanModalOpen(true)}
            onOpenEditorSettings={() => setIsSettingsModalOpen(true)}
            onOpenLegalPortal={(docId) => setLegalPortalDocId(docId || 'privacy-policy')}
            onOpenApiDocs={(section) => {
              setUserSettingsModalTab(null);
              setApiDocsInitialSection(section || 'canvas-gallery');
              setIsApiDocsModalOpen(true);
            }}
            onAccountDeleted={async () => {
              await signOut();
              setUserSettingsModalTab(null);
              setUser(null);
              setNeedsLegalVerification(false);
            }}
            onOpenAiChat={() => {
              setIsRightPanelOpen(true);
              setActiveStudioTool('chat');
            }}
            onOpenHotkeys={() => {
              setHelpModalTab('markdown');
              setIsHotkeysModalOpen(true);
            }}
            onOpenAdminConsole={
              isDeveloperAccount(user?.email)
                ? (mod) => {
                    setUserSettingsModalTab(null);
                    handleNavigateToAdminPortal(mod);
                  }
                : undefined
            }
            onShowToast={(msg) => {
              setToastMessage(msg);
              setTimeout(() => setToastMessage(null), 3000);
            }}
          />
        </Suspense>
      )}

      {/* Delete Workspace Confirmation Modal (Trash / Reassign / Permanent Delete) */}
      {pendingDeleteWorkspaceId && (
        <Suspense fallback={null}>
          <DeleteWorkspaceModal
            workspace={workspaces.find((w) => w.id === pendingDeleteWorkspaceId) || null}
            documentCount={
              activeDocuments.filter(
                (d) => getDocOwnerWorkspaceId(d, workspaces) === pendingDeleteWorkspaceId
              ).length
            }
            otherWorkspaces={workspaces.filter((w) => w.id !== pendingDeleteWorkspaceId)}
            onClose={() => setPendingDeleteWorkspaceId(null)}
            onConfirmDelete={handleConfirmDeleteWorkspace}
          />
        </Suspense>
      )}

      {/* Canvas & Widgets API + SDK Documentation Modal for logged-in users */}
      {isApiDocsModalOpen && (
        <Suspense fallback={null}>
          <ApiDocumentationModal
            isOpen={isApiDocsModalOpen}
            initialSection={apiDocsInitialSection}
            onClose={() => setIsApiDocsModalOpen(false)}
          />
        </Suspense>
      )}

      {/* Subscription Plan Modal (Minimalist Studio Design: Free ₹0, Pro ₹799, Team ₹1,599) */}
      {isPlanModalOpen && (
        <div
          className="fixed inset-0 bg-black/80 backdrop-blur-md z-[120] flex items-center justify-center p-4"
          onClick={() => setIsPlanModalOpen(false)}
        >
          <div
            className="bg-[#06070a] border border-white/[0.08] rounded-2xl max-w-4xl w-full p-6 sm:p-8 space-y-7 shadow-[0_32px_96px_rgba(0,0,0,0.85)] text-white"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4 pb-5 border-b border-white/[0.06]">
              <div>
                <h3 className="text-lg font-semibold tracking-tight text-white">
                  Plans &amp; Space Allocation
                </h3>
                <p className="text-xs text-neutral-500 mt-1 max-w-2xl leading-relaxed">
                  Free notes stay on your device. Pro and Team include dedicated cloud storage and sync.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsPlanModalOpen(false)}
                aria-label="Close plans dialog"
                className="p-1.5 rounded-lg text-neutral-500 hover:text-white hover:bg-white/[0.06] transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {/* Free Tier */}
              <div
                className={`rounded-xl border p-5 flex flex-col justify-between space-y-6 transition-colors ${
                  userPlan === 'free'
                    ? 'border-white/25 bg-[#0a0b0f]'
                    : 'border-white/[0.07] bg-[#0a0b0f]/60'
                }`}
              >
                <div className="space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-medium text-neutral-200">Free</span>
                    {userPlan === 'free' && (
                      <span className="text-[11px] font-mono text-emerald-400">Active</span>
                    )}
                  </div>
                  <div className="text-3xl font-semibold font-mono tabular-nums tracking-tight text-white">
                    ₹0
                    <span className="text-xs font-sans font-normal text-neutral-500"> / mo</span>
                  </div>
                  <ul className="space-y-2.5 text-xs text-neutral-400 pt-2 border-t border-white/[0.06]">
                    <li className="flex items-center gap-2">
                      <Check className="w-3.5 h-3.5 text-neutral-300 shrink-0" />
                      <span>Local documents (device capacity)</span>
                    </li>
                    <li className="flex items-center gap-2">
                      <Check className="w-3.5 h-3.5 text-neutral-300 shrink-0" />
                      <span>No cloud storage</span>
                    </li>
                    <li className="flex items-center gap-2">
                      <Check className="w-3.5 h-3.5 text-neutral-300 shrink-0" />
                      <span>Local workspaces &amp; CSV/JSON exports</span>
                    </li>
                  </ul>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      const headers = await getSupabaseAuthHeaders();
                      if (userPlan === 'pro' || userPlan === 'team') {
                        if (!window.confirm('Cancel your subscription at the end of this billing cycle?')) return;
                        const cancel = await fetch('/api/billing/cancel', {method:'POST', headers});
                        if (cancel.ok) { setIsPlanModalOpen(false); setToastMessage('Cancellation scheduled for the end of the billing cycle.'); return; }
                        if (cancel.status !== 404 && cancel.status !== 503) throw new Error('Cancellation failed');
                      }
                      const response = await fetch('/api/profile', {
                        method: 'PATCH',
                        headers: { 'Content-Type': 'application/json', ...headers },
                        body: JSON.stringify({ plan_tier: 'free' }),
                      });
                      if (!response.ok) throw new Error('Plan change failed');
                      const { data: { session } } = await supabase.auth.getSession();
                      const caps = await syncServerAuthCapabilities(session?.access_token, user?.email);
                      if (caps.cloudPlan !== 'free') throw new Error('Your account still has a paid grant');
                      handleSelectPlan('free');
                    } catch { setToastMessage('Could not change plan. Your existing plan is unchanged.'); return; }
                    setIsPlanModalOpen(false);
                    setToastMessage('Active plan: Free (device storage only)');
                    setTimeout(() => setToastMessage(null), 2600);
                  }}
                  className="w-full py-2.5 rounded-lg border border-white/[0.1] hover:bg-white/[0.05] text-neutral-200 text-xs font-medium transition-colors cursor-pointer"
                >
                  {userPlan === 'free' ? 'Current plan' : 'Switch to Free'}
                </button>
              </div>

              {/* Pro Tier */}
              <div
                className={`rounded-xl border p-5 flex flex-col justify-between space-y-6 transition-colors ${
                  userPlan === 'pro'
                    ? 'border-white/30 bg-[#0d0f15]'
                    : 'border-white/[0.15] bg-[#0c0e14]'
                }`}
              >
                <div className="space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-medium text-white">Pro</span>
                    <span className="text-[11px] font-mono text-neutral-400">
                      {userPlan === 'pro' ? 'Active' : 'Recommended'}
                    </span>
                  </div>
                  <div className="text-3xl font-semibold font-mono tabular-nums tracking-tight text-white">
                    ₹799
                    <span className="text-xs font-sans font-normal text-neutral-500"> / mo</span>
                  </div>
                  <p className="text-[11px] font-mono text-neutral-400">
                    incl. 18% GST / regional VAT
                  </p>
                  <ul className="space-y-2.5 text-xs text-neutral-300 pt-2 border-t border-white/[0.06]">
                    <li className="flex items-center gap-2">
                      <Check className="w-3.5 h-3.5 text-white shrink-0" />
                      <span>Unlimited documents &amp; vaults</span>
                    </li>
                    <li className="flex items-center gap-2">
                      <Check className="w-3.5 h-3.5 text-white shrink-0" />
                      <span>15 MB dedicated storage limit</span>
                    </li>
                    <li className="flex items-center gap-2">
                      <Check className="w-3.5 h-3.5 text-white shrink-0" />
                      <span>AI synthesis &amp; multi-language runner</span>
                    </li>
                  </ul>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    if (isDeveloperAccount(user?.email) || isProGrantedAccount(user?.email)) {
                      handleSelectPlan('pro');
                      setIsPlanModalOpen(false);
                      setToastMessage('Active plan: Pro');
                    } else {
                      setIsPlanModalOpen(false);
                      void startCheckout('pro');
                    }
                    setTimeout(() => setToastMessage(null), 2800);
                  }}
                  className="w-full py-2.5 rounded-lg bg-white hover:bg-neutral-200 text-neutral-950 text-xs font-medium transition-colors cursor-pointer"
                >
                  {userPlan === 'pro' ? 'Current plan' : 'Subscribe to Pro · 12 months'}
                </button>
              </div>

              {/* Team Tier */}
              <div
                className={`rounded-xl border p-5 flex flex-col justify-between space-y-6 transition-colors ${
                  userPlan === 'team' || userPlan === 'developer'
                    ? 'border-white/25 bg-[#0a0b0f]'
                    : 'border-white/[0.07] bg-[#0a0b0f]/60'
                }`}
              >
                <div className="space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-medium text-neutral-200">Team</span>
                    {(userPlan === 'team' || userPlan === 'developer') && (
                      <span className="text-[11px] font-mono text-emerald-400">Active</span>
                    )}
                  </div>
                  <div className="text-3xl font-semibold font-mono tabular-nums tracking-tight text-white">
                    ₹1,599
                    <span className="text-xs font-sans font-normal text-neutral-500"> / mo</span>
                  </div>
                  <p className="text-[11px] font-mono text-neutral-400">
                    incl. 18% GST / regional VAT
                  </p>
                  <ul className="space-y-2.5 text-xs text-neutral-400 pt-2 border-t border-white/[0.06]">
                    <li className="flex items-center gap-2">
                      <Check className="w-3.5 h-3.5 text-neutral-300 shrink-0" />
                      <span>Everything in Pro included</span>
                    </li>
                    <li className="flex items-center gap-2">
                      <Check className="w-3.5 h-3.5 text-neutral-300 shrink-0" />
                      <span>30 MB team storage + 5 seats</span>
                    </li>
                    <li className="flex items-center gap-2">
                      <Check className="w-3.5 h-3.5 text-neutral-300 shrink-0" />
                      <span>RBAC governance &amp; Realtime sync</span>
                    </li>
                  </ul>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    if (isDeveloperAccount(user?.email)) {
                      handleSelectPlan('developer');
                      setIsPlanModalOpen(false);
                      setToastMessage('Active plan: Developer / Team');
                    } else {
                      setIsPlanModalOpen(false);
                      void startCheckout('team');
                    }
                    setTimeout(() => setToastMessage(null), 2800);
                  }}
                  className="w-full py-2.5 rounded-lg border border-white/[0.1] hover:bg-white/[0.05] text-neutral-200 text-xs font-medium transition-colors cursor-pointer"
                >
                  {userPlan === 'team' || userPlan === 'developer'
                    ? 'Current plan'
                    : 'Subscribe to Team · 12 months'}
                </button>
              </div>
            </div>

            <div className="pt-4 border-t border-white/[0.06] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[11px] text-neutral-400">
              <span>
                <strong className="text-neutral-200 font-medium">VAT &amp; Cancellation Rights:</strong>{' '}
                {COMPANY_DETAILS.cancellationNotice}
              </span>
              <span className="font-mono text-neutral-500 shrink-0">
                GSTIN: {COMPANY_DETAILS.gstin}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Global Markdown Manual & Hotkeys Modal */}
      {isHotkeysModalOpen && (
        <Suspense fallback={null}>
          <HotkeysModal
            isOpen={isHotkeysModalOpen}
            initialTab={helpModalTab}
            onClose={() => setIsHotkeysModalOpen(false)}
            onStartOnboardingTour={() => setIsOnboardingTourOpen(true)}
            onOpenFeedback={() => triggerBugFeedbackReporter()}
          />
        </Suspense>
      )}

      {/* Minimal Spotlight Click-Anywhere Onboarding Walkthrough */}
      <OnboardingTourOverlay
        isOpen={isOnboardingTourOpen}
        onClose={() => setIsOnboardingTourOpen(false)}
        onPrepareStep={(stepId) => {
          if (stepId === 'local-files') {
            setIsLeftPanelOpen(true);
            setLeftPanelActiveTab('files');
            if (isMobileViewport) setIsRightPanelOpen(false);
          } else if (stepId === 'file-menus') {
            // DocumentMenuBar (File, View, Insert) renders inside the expanded Left Sidebar
            setIsLeftPanelOpen(true);
            if (isMobileViewport) setIsRightPanelOpen(false);
          } else if (stepId === 'canvas-editor') {
            if (isMobileViewport) {
              setIsLeftPanelOpen(false);
              setIsRightPanelOpen(false);
            }
          } else if (stepId === 'ai-panel') {
            setIsRightPanelOpen(true);
            setActiveStudioTool('chat');
            if (isMobileViewport) setIsLeftPanelOpen(false);
          } else if (stepId === 'profile-help' || stepId === 'feedback-btn') {
            if (isMobileViewport) {
              setIsLeftPanelOpen(false);
              setIsRightPanelOpen(false);
            }
          }
        }}
        isProCloudMode={isProCloudMode}
        userId={user?.id || null}
        userEmail={user?.email || null}
        onOpenHelp={() => {
          setHelpModalTab('markdown');
          setIsHotkeysModalOpen(true);
        }}
        onOpenFeedback={() => triggerBugFeedbackReporter()}
      />

      {/* Version History & Snapshots Modal */}
      {isVersionHistoryOpen && (
        <Suspense fallback={null}>
          <VersionHistoryModal
            isOpen={isVersionHistoryOpen}
            onClose={() => setIsVersionHistoryOpen(false)}
            document={currentDoc}
            onCreateSnapshot={handleCreateVersionSnapshot}
            onRestoreSnapshot={handleRestoreVersionSnapshot}
            onDeleteSnapshot={handleDeleteVersionSnapshot}
          />
        </Suspense>
      )}

      {/* Template Gallery Modal */}
      {isTemplateGalleryOpen && (
        <Suspense fallback={null}>
          <TemplateGalleryModal
            isOpen={isTemplateGalleryOpen}
            onClose={() => setIsTemplateGalleryOpen(false)}
            currentDoc={currentDoc ?? undefined}
            onApplyTemplate={handleApplyTemplate}
            customTemplates={customTemplates}
            onCustomTemplatesChange={handleCustomTemplatesChange}
          />
        </Suspense>
      )}

      {/* Jotting Authentic Settings Modal */}
      <JottingSettingsModal
        isOpen={isSettingsModalOpen}
        onClose={() => setIsSettingsModalOpen(false)}
        settings={jottingSettings}
        onUpdateSettings={handleUpdateSettings}
        onToggleTheme={handleToggleTheme}
      />

      {/* Recoverable Trash Bin Modal */}
      {isTrashBinOpen && (
        <Suspense fallback={null}>
          <TrashBinModal
            isOpen={isTrashBinOpen}
            onClose={() => setIsTrashBinOpen(false)}
            trashedDocuments={trashedDocuments}
            workspaces={workspaces}
            onRestoreDocuments={handleRestoreFromTrash}
            onPermanentDeleteDocuments={handlePermanentDeleteFromTrash}
            onEmptyTrash={handleEmptyTrash}
            isBusy={isTrashBusy}
          />
        </Suspense>
      )}

      {/* Personal User Profile & Pro Live Workspace / Jotting Publisher */}
      {profileModalTab && user && (
        <Suspense fallback={null}>
          <UserProfileModal
            isOpen={Boolean(profileModalTab)}
            initialTab={profileModalTab}
            user={user}
            userPlan={userPlan}
            isProUser={isProCloudMode}
            workspaces={workspaces}
            activeWorkspaceId={activeWorkspaceId}
            documents={documents}
            currentDocId={currentDocId}
            workspaceContextByWs={workspaceContextByWs}
            profile={myProfile}
            liveWorkspaces={myLiveWorkspaces}
            liveJottings={myLiveJottings}
            onClose={() => setProfileModalTab(null)}
            onProfileBundleUpdated={(bundle) => {
              setMyProfile(bundle.profile);
              setMyLiveWorkspaces(bundle.liveWorkspaces);
              setMyLiveJottings(bundle.liveJottings);
            }}
            onOpenPlanModal={() => {
              setProfileModalTab(null);
              setIsPlanModalOpen(true);
            }}
            onNavigateToPublicRoute={handleNavigatePublicRoute}
          />
        </Suspense>
      )}

      {/* Developer-Only CMS & Public App API Console */}
      {isDeveloperAccount(user?.email) && isCmsConsoleOpen && (
        <Suspense fallback={null}>
          <CmsConsoleModal
            isOpen={isCmsConsoleOpen}
            onClose={() => setIsCmsConsoleOpen(false)}
            documents={activeDocuments}
            workspaces={workspaces}
            activeWorkspaceId={activeWorkspaceId}
            user={user}
            onSelectDocument={handleSelectDocument}
            onShowToast={(msg) => {
              setToastMessage(msg);
              setTimeout(() => setToastMessage(null), 2800);
            }}
          />
        </Suspense>
      )}

      {/* Explicit Permission & Typed File-Name Confirmation Modal for Deleting Jottings */}
      {pendingDeleteConfirm && (() => {
        const isSingle = pendingDeleteConfirm.docIds.length === 1;
        const isPermanent = pendingDeleteConfirm.strategy === 'permanent';
        const expectedText = isSingle
          ? (pendingDeleteConfirm.titles[0] || 'Untitled Jotting').trim()
          : `DELETE ${pendingDeleteConfirm.docIds.length} JOTTINGS`;
        const isMatch = deleteConfirmInput.trim() === expectedText;

        return (
          <div
            className="fixed inset-0 bg-black/80 backdrop-blur-md z-[120] flex items-center justify-center p-4"
            onClick={() => {
              if (!isDeletingConfirmed) {
                setPendingDeleteConfirm(null);
                setDeleteConfirmInput('');
              }
            }}
          >
            <div
              className="bg-neutral-950 border border-neutral-800 rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3 text-rose-500">
                  <div className="p-2.5 bg-rose-950/50 border border-rose-900/50 rounded-xl shrink-0">
                    <Trash2 className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="font-extrabold text-base text-white">
                      {isSingle
                        ? isPermanent
                          ? 'Permanently Delete Jotting?'
                          : 'Delete Jotting?'
                        : isPermanent
                        ? `Permanently Delete ${pendingDeleteConfirm.docIds.length} Jottings?`
                        : `Delete ${pendingDeleteConfirm.docIds.length} Jottings?`}
                    </h3>
                    <p className="text-xs text-neutral-400">
                      {isPermanent
                        ? 'Permission required: this permanently removes the jotting.'
                        : 'Permission required: confirm by typing the file name to move to Trash Bin.'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={isDeletingConfirmed}
                  onClick={() => {
                    setPendingDeleteConfirm(null);
                    setDeleteConfirmInput('');
                  }}
                  className="text-neutral-500 hover:text-white p-1 rounded-lg cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="text-xs text-neutral-300 bg-neutral-900 p-3 rounded-xl border border-neutral-800 leading-relaxed space-y-2">
                {isSingle ? (
                  <p>
                    {isPermanent ? 'Permanently delete' : 'Move to Trash Bin'}{' '}
                    <strong className="text-white">&ldquo;{pendingDeleteConfirm.titles[0]}&rdquo;</strong>?
                  </p>
                ) : (
                  <div>
                    <p className="mb-1.5">
                      {isPermanent ? 'Permanently delete' : 'Move to Trash Bin'} these{' '}
                      {pendingDeleteConfirm.docIds.length} jottings?
                    </p>
                    <ul className="list-disc pl-4 space-y-0.5 text-neutral-200 max-h-28 overflow-y-auto custom-scrollbar">
                      {pendingDeleteConfirm.titles.map((t, idx) => (
                        <li key={idx} className="truncate">{t}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs text-neutral-300">
                  Type <span className="font-mono font-bold text-white select-all break-all">{expectedText}</span> to confirm:
                </label>
                <input
                  type="text"
                  value={deleteConfirmInput}
                  onChange={(e) => setDeleteConfirmInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && isMatch && !isDeletingConfirmed) {
                      e.preventDefault();
                      executeConfirmedDelete();
                    }
                  }}
                  placeholder={expectedText}
                  autoFocus
                  className="w-full bg-neutral-900 border border-neutral-700 focus:border-rose-500 rounded-xl px-3 py-2 text-xs text-white placeholder-neutral-500 focus:outline-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  disabled={isDeletingConfirmed}
                  onClick={() => {
                    setPendingDeleteConfirm(null);
                    setDeleteConfirmInput('');
                  }}
                  className="px-4 py-2 bg-neutral-900 hover:bg-neutral-800 text-neutral-300 font-bold text-xs rounded-xl cursor-pointer disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={isDeletingConfirmed || !isMatch}
                  onClick={executeConfirmedDelete}
                  className="px-4 py-2 bg-rose-600 hover:bg-rose-500 disabled:opacity-40 disabled:cursor-not-allowed text-white font-bold text-xs rounded-xl cursor-pointer shadow-lg flex items-center gap-1.5"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>
                    {isDeletingConfirmed
                      ? 'Deleting...'
                      : isPermanent
                      ? 'Delete Permanently'
                      : 'Move to Trash'}
                  </span>
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* UNISON Mandatory Legal Verification Gate (for OAuth / existing accounts lacking v2026.1 acceptance) */}
      {user && needsLegalVerification && !legalPortalDocId && (
        <div className="fixed inset-0 bg-black/85 backdrop-blur-md z-[130] flex items-center justify-center p-4">
          <div className="bg-neutral-950 border border-neutral-800 rounded-2xl max-w-lg w-full p-6 space-y-5 shadow-2xl text-white">
            <div className="flex items-start gap-3">
              <div className="p-2.5 bg-indigo-950/60 border border-indigo-800/60 rounded-xl shrink-0 text-indigo-400">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-extrabold text-base tracking-tight text-white">
                  UNISON Legal Agreement Verification (v{LEGAL_DOC_VERSION})
                </h3>
                <p className="text-xs text-neutral-400 mt-1 leading-relaxed">
                  To continue using your UNISON workspace, please review and verify acceptance of our Privacy Policy and Terms &amp; Conditions. Marketing communications remain optional and disabled by default.
                </p>
              </div>
            </div>

            <div className="space-y-3 bg-neutral-900/70 border border-neutral-800 rounded-xl p-4">
              <label className="flex items-start gap-3 text-xs text-neutral-200 leading-relaxed cursor-pointer">
                <input
                  type="checkbox"
                  checked={legalModalAgreed}
                  onChange={(e) => setLegalModalAgreed(e.target.checked)}
                  className="mt-0.5 rounded border-neutral-700 bg-neutral-950 text-white focus:ring-white/30 cursor-pointer shrink-0"
                />
                <span>
                  I have read and agree to the UNISON{' '}
                  <button
                    type="button"
                    onClick={() => setLegalPortalDocId('terms-conditions')}
                    className="underline text-white hover:text-indigo-300 font-semibold cursor-pointer"
                  >
                    Terms &amp; Conditions
                  </button>{' '}
                  and{' '}
                  <button
                    type="button"
                    onClick={() => setLegalPortalDocId('privacy-policy')}
                    className="underline text-white hover:text-indigo-300 font-semibold cursor-pointer"
                  >
                    Privacy Policy
                  </button>{' '}
                  (including GDPR Compliance and Cookie Consent controls).
                </span>
              </label>

              <label className="flex items-start gap-3 text-xs text-neutral-400 leading-relaxed cursor-pointer pt-2 border-t border-neutral-800/80">
                <input
                  type="checkbox"
                  checked={legalModalMarketingOptIn}
                  onChange={(e) => setLegalModalMarketingOptIn(e.target.checked)}
                  className="mt-0.5 rounded border-neutral-700 bg-neutral-950 text-white focus:ring-white/30 cursor-pointer shrink-0"
                />
                <span>
                  Optional: Send me product release notes and educational updates from UNISON (see{' '}
                  <button
                    type="button"
                    onClick={() => setLegalPortalDocId('marketing-consent')}
                    className="underline text-neutral-200 hover:text-white cursor-pointer"
                  >
                    Marketing Consent
                  </button>
                  ). Unchecked by default; you may withdraw at any time.
                </span>
              </label>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <button
                type="button"
                onClick={() => setLegalPortalDocId('privacy-policy')}
                className="px-3.5 py-2 rounded-xl border border-neutral-800 bg-neutral-900 hover:bg-neutral-800 text-xs font-semibold text-neutral-200 transition-colors cursor-pointer"
              >
                Inspect All 15 Legal Docs
              </button>
              <button
                type="button"
                disabled={!legalModalAgreed || verifyingLegalModal}
                onClick={async () => {
                  if (!legalModalAgreed) return;
                  setVerifyingLegalModal(true);
                  const result = await recordLegalConsent({
                    termsAccepted: true,
                    privacyAccepted: true,
                    marketingConsent: legalModalMarketingOptIn,
                    cookieConsent: getLocalCookieConsent(),
                    documentCode: '01-02',
                    action: 'POST_AUTH_LEGAL_VERIFICATION',
                  });
                  if (result?.verified) {
                    const acceptedAt =
                      result.legalStatus?.termsAcceptedAt || new Date().toISOString();
                    preservedLegalVerificationsRef.current = {
                      termsAcceptedAt: acceptedAt,
                      termsVersion: result.legalStatus?.termsVersion || LEGAL_DOC_VERSION,
                      privacyAcceptedAt: result.legalStatus?.privacyAcceptedAt || acceptedAt,
                      marketingConsent: legalModalMarketingOptIn,
                    };
                    setNeedsLegalVerification(false);
                    setToastMessage('UNISON legal acceptance verified and recorded.');
                    setTimeout(() => setToastMessage(null), 3000);
                  } else {
                    setToastMessage('Unable to record legal acceptance right now. Please try again.');
                    setTimeout(() => setToastMessage(null), 3500);
                  }
                  setVerifyingLegalModal(false);
                }}
                className="px-4 py-2 rounded-xl bg-white hover:bg-neutral-200 disabled:opacity-45 text-neutral-950 text-xs font-bold transition-colors cursor-pointer"
              >
                {verifyingLegalModal ? 'Recording Verification...' : 'Verify & Continue'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Full UNISON 15-Document Legal & Compliance Portal */}
      {legalPortalDocId && (
        <Suspense fallback={null}>
          <LegalDocumentationPortal
            initialDocId={legalPortalDocId}
            user={user}
            onClose={() => setLegalPortalDocId(null)}
            onLegalStatusUpdated={(nextStatus) => {
              if (nextStatus.termsAcceptedAt) {
                preservedLegalVerificationsRef.current = {
                  ...(preservedLegalVerificationsRef.current || {}),
                  termsAcceptedAt: nextStatus.termsAcceptedAt,
                  termsVersion: nextStatus.termsVersion || LEGAL_DOC_VERSION,
                  privacyAcceptedAt: nextStatus.privacyAcceptedAt || nextStatus.termsAcceptedAt,
                  marketingConsent: Boolean(nextStatus.marketingConsent),
                };
                setNeedsLegalVerification(false);
              }
            }}
            onAccountDeleted={async () => {
              await signOut();
              resetInMemoryWorkspaceState();
              setLegalPortalDocId(null);
              setUser(null);
              setNeedsLegalVerification(false);
              setActiveView('dashboard');
            }}
          />
        </Suspense>
      )}

      {/* Local Folder Vault Management Modal (Free Local Mode + Portable Backup) */}
      {isLocalVaultModalOpen && (
        <Suspense fallback={null}>
          <LocalVaultModal
            isOpen={isLocalVaultModalOpen}
            onClose={() => {
              setIsLocalVaultModalOpen(false);
              setLocalVaultError(null);
            }}
            driver={localVaultDriver}
            permission={localVaultPermission}
            directoryName={localVaultDirName}
            directoryPath={localVaultDirPath}
            lastSyncedAt={localVaultLastSyncedAt}
            binding={localVaultBinding}
            activity={localVaultActivity}
            docCount={activeDocuments.length}
            workspaceCount={workspaces.length}
            currentNoteTitle={activeDocuments.find((d) => d.id === currentDocId)?.title || null}
            isProCloudMode={isProCloudMode}
            isBusy={localVaultBusy}
            errorMessage={localVaultError}
            onChooseFolder={handleChooseLocalFolder}
            onImportFolder={handleImportLocalFolderFiles}
            onReconnectFolder={handleReconnectLocalFolder}
            onDisconnectFolder={handleDisconnectLocalFolder}
            onRevealFolder={localVaultDriver === 'electron' ? handleRevealLocalFolder : undefined}
            onReloadFromDisk={handleReloadLocalFolderFromDisk}
            onForceSyncNow={handleForceSyncLocalFolderNow}
            onOpenFileFromComputer={handleOpenFileFromComputer}
            onSaveCurrentNoteToComputer={handleSaveCurrentNoteToComputer}
            onExportZip={handleExportLocalVaultZip}
            harnessSyncStatus={harnessSyncStatus}
            harnessSyncRevision={harnessSyncRevision}
            onOpenMigrationOrUpgrade={() => {
              setIsLocalVaultModalOpen(false);
              if (!user) {
                handlePromptSignInFromGuest();
              } else if (!isProCloudMode) {
                setIsPlanModalOpen(true);
              } else {
                setIsMigrationModalOpen(true);
              }
            }}
          />
        </Suspense>
      )}

      {/* Detailed Sync Status Breakdown Modal (Local Storage + Paid Supabase Cloud) */}
      {isSyncBreakdownModalOpen && (
        <SyncBreakdownModal
          isOpen={isSyncBreakdownModalOpen}
          onClose={() => setIsSyncBreakdownModalOpen(false)}
          isProCloudMode={isProCloudMode}
          isOffline={isOffline}
          userEmail={user?.email || null}
          syncStatus={syncStatus}
          syncErrorDetail={syncErrorDetail}
          localVaultBinding={localVaultBinding}
          localVaultActivity={localVaultActivity}
          localVaultError={localVaultError}
          localVaultLastSyncedAt={localVaultLastSyncedAt}
          lastCloudSyncedAt={lastCloudSyncedAt}
          localFolderNeedsReconnect={localVaultPermission === 'needs-reconnect'}
          pendingOfflineQueueCount={offlineQueueLength}
          pendingDirtyDocsCount={dirtyDocIdsRef.current.size}
          documentsCount={activeDocuments.length}
          onSyncLocalNow={() => {
            flushLocalDocsNow(latestDocumentsRef.current);
            return handleForceSyncLocalFolderNow();
          }}
          onReconnectLocalFolder={handleReconnectLocalFolder}
          onSyncCloudNow={handleManualSync}
          onOpenLocalVaultSettings={() => setIsLocalVaultModalOpen(true)}
          onOpenPlanModal={() => setIsPlanModalOpen(true)}
          onPromptSignIn={handlePromptSignInFromGuest}
        />
      )}

      {/* One-Click Local-to-Cloud Migration Modal (Pro Cloud Upgrade) */}
      {isMigrationModalOpen && user?.id && (
        <Suspense fallback={null}>
          <LocalToCloudMigrationModal
            isOpen={isMigrationModalOpen}
            onClose={() => setIsMigrationModalOpen(false)}
            userId={resolveSyncUserId(user.id)}
            workspaces={workspaces}
            documents={documents}
            localFolderName={localVaultDirName}
            onMigrationComplete={(migratedCount) => {
              setIsMigrationModalOpen(false);
              setStorageActivity('cloud-synced', `Migrated ${migratedCount} note${migratedCount === 1 ? '' : 's'} to Supabase Cloud DB`);
              setToastMessage(
                `Migrated ${migratedCount} local note${migratedCount === 1 ? '' : 's'} to Supabase Cloud DB!`
              );
              setTimeout(() => setToastMessage(null), 4200);
            }}
          />
        </Suspense>
      )}

      {/* Offline Status Toast (Local Folder Mode vs Cloud Sync Mode) */}
      <OfflineIndicator
        isLocalVaultMode={!isProCloudMode}
        vaultFolderName={localVaultDirName}
        localVaultBinding={localVaultBinding}
        localVaultActivity={localVaultActivity}
      />
    </div>
  );
}

function ReadingModeGate({
  viewParam = '',
  liveRoute,
  onNavigatePortal,
}: {
  viewParam?: string;
  liveRoute?: { kind: 'live-workspace' | 'live-jotting'; slug: string };
  onNavigatePortal?: (queryOrPath: string) => void;
}) {
  const [viewerUser, setViewerUser] = useState<UnisonUser | null>(null);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [pendingRemixDoc, setPendingRemixDoc] = useState<JotDocument | null>(null);
  const [isCloningAfterLogin, setIsCloningAfterLogin] = useState(false);

  useEffect(() => {
    let active = true;

    const toUser = (sessionUser: any): UnisonUser => ({
      id: sessionUser.id,
      email: sessionUser.email,
      name: sessionUser.user_metadata?.full_name || sessionUser.email?.split('@')[0],
      avatarUrl:
        sessionUser.user_metadata?.avatar_url ||
        sessionUser.user_metadata?.picture ||
        undefined,
      unisonId:
        sessionUser.user_metadata?.unison_id ||
        `USN-${Math.abs((parseInt(sessionUser.id.slice(0, 5), 16) % 900000) + 100000)}`,
      ssoSessionStatus: 'active',
    });

    let subData: any = null;

    const initViewerAuth = async () => {
      try {
        await ensureSupabaseInitialized();
        const { data: { session } } = await supabase.auth.getSession();
        if (!active) return;
        if (session?.user) {
          const authUser = toUser(session.user);
          setViewerUser(authUser);
        } else {
          setViewerUser(null);
        }
        if (active) {
          setCheckingAuth(false);
        }

        const res = supabase.auth.onAuthStateChange((event, session) => {
          if (!active) return;
          if (event === 'SIGNED_OUT' || !session?.user) {
            setViewerUser(null);
          } else {
            const authUser = toUser(session.user);
            setViewerUser(authUser);
          }
          setCheckingAuth(false);
        });
        subData = res?.data;
      } catch {
        if (active) {
          setViewerUser(null);
          setCheckingAuth(false);
        }
      }
    };

    initViewerAuth();

    return () => {
      active = false;
      subData?.subscription?.unsubscribe();
    };
  }, [viewParam, liveRoute?.kind, liveRoute?.slug]);

  const performCloneAndOpenEditor = async (targetUser: UnisonUser, docToClone: JotDocument) => {
    const cloned = await cloneSharedDocumentToUserWorkspace(targetUser, docToClone);
    if (cloned && typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      url.searchParams.delete('view');
      url.searchParams.delete('share');
      url.searchParams.delete('live-workspace');
      url.searchParams.delete('live-jotting');
      url.searchParams.delete('note');
      url.searchParams.set('doc', cloned.id);
      window.location.assign(url.toString());
    }
  };

  if (checkingAuth) {
    return (
      <JottingLogoLoader
        fullScreen
        size="md"
        variant="write"
        label={liveRoute ? 'Loading live jotting...' : 'Loading shared jotting...'}
      />
    );
  }

  if (isCloningAfterLogin) {
    return (
      <JottingLogoLoader
        fullScreen
        size="md"
        variant="liquid"
        label="Saving your remix to your workspace..."
      />
    );
  }

  return (
    <>
      <Suspense
        fallback={
          <JottingLogoLoader
            fullScreen
            size="md"
            variant="write"
            label={liveRoute ? 'Loading live jotting...' : 'Loading shared jotting...'}
          />
        }
      >
        <PublicDocumentViewer
          viewParam={viewParam}
          liveRoute={liveRoute}
          viewerUser={viewerUser}
          onNavigatePortal={onNavigatePortal}
          onCopyToWorkspace={async (docToClone) => {
            if (!viewerUser) {
              setPendingRemixDoc(docToClone);
              setIsAuthModalOpen(true);
              return;
            }
            await performCloneAndOpenEditor(viewerUser, docToClone);
          }}
          onRequestSignIn={(docForPendingRemix) => {
            setPendingRemixDoc(docForPendingRemix || null);
            setIsAuthModalOpen(true);
          }}
          onSignOut={
            viewerUser
              ? async () => {
                  await signOut();
                  setViewerUser(null);
                }
              : undefined
          }
        />
      </Suspense>

      {isAuthModalOpen && (
        <div className="fixed inset-0 z-[120] bg-black/90 backdrop-blur-xl overflow-y-auto">
          <LoginPage
            reason="reading_mode"
            sharedDocumentTitle={pendingRemixDoc?.title}
            backLabel="Back to Shared Doc"
            onBackToLanding={() => {
              setIsAuthModalOpen(false);
              setPendingRemixDoc(null);
            }}
            onLoginSuccess={async (loggedUser) => {
              await setActiveVaultCacheOwner(loggedUser.id);
              setViewerUser(loggedUser);
              setIsAuthModalOpen(false);
              if (pendingRemixDoc) {
                const targetDoc = pendingRemixDoc;
                setPendingRemixDoc(null);
                setIsCloningAfterLogin(true);
                try {
                  await performCloneAndOpenEditor(loggedUser, targetDoc);
                } finally {
                  setIsCloningAfterLogin(false);
                }
              }
            }}
          />
        </div>
      )}
    </>
  );
}

export default function App() {
  const embedConfig = React.useMemo(() => {
    if (typeof window === 'undefined') return null;
    const params = new URLSearchParams(window.location.search);
    const embedParam = (params.get('embed') || '').trim().toLowerCase();
    if (embedParam !== 'canvas' && embedParam !== 'widget') return null;
    const rawWidget = (params.get('widget') || 'canvas').trim().toLowerCase() as CanvasWidgetType;
    const initialWidget: CanvasWidgetType = (VALID_CANVAS_WIDGETS as readonly string[]).includes(rawWidget)
      ? rawWidget
      : 'canvas';
    const sessionToken = params.get('session') || null;
    const sandbox = params.get('sandbox') === '1' || params.get('sandbox') === 'true';
    const initialToolbox = params.get('toolbox') !== '0' && params.get('toolbox') !== 'false';
    const initialReadOnly = params.get('readOnly') === '1' || params.get('readOnly') === 'true';
    const initialTheme: 'dark' | 'light' = params.get('theme') === 'light' ? 'light' : 'dark';
    const parentOriginParam = params.get('parentOrigin') || null;
    return {
      embedMode: embedParam as 'canvas' | 'widget',
      initialWidget,
      sessionToken,
      sandbox,
      initialToolbox,
      initialReadOnly,
      initialTheme,
      parentOriginParam,
    };
  }, []);

  const [portalTick, setPortalTick] = React.useState(0);

  React.useEffect(() => {
    if (typeof window === 'undefined') return;
    const onPortalNav = () => setPortalTick((t) => t + 1);
    window.addEventListener('popstate', onPortalNav);
    window.addEventListener('jottinglabs:portal-nav', onPortalNav);
    return () => {
      window.removeEventListener('popstate', onPortalNav);
      window.removeEventListener('jottinglabs:portal-nav', onPortalNav);
    };
  }, []);

  const adminPortalCtx = React.useMemo(() => {
    if (typeof window === 'undefined') {
      return { isAdminPortal: false };
    }
    return detectAdminPortalContext(
      window.location.host,
      window.location.pathname,
      window.location.search
    );
  }, [portalTick]);

  const sharedViewParam = React.useMemo(() => {
    if (typeof window === 'undefined') return '';
    const params = new URLSearchParams(window.location.search);
    return (params.get('view') || params.get('share') || '').trim();
  }, [portalTick]);

  const publicViewerRoute = React.useMemo<PublicViewerRoute | null>(() => {
    if (typeof window === 'undefined') return null;
    const params = new URLSearchParams(window.location.search);
    const liveWorkspaceSlug = (params.get('live-workspace') || '').trim();
    if (liveWorkspaceSlug) return { kind: 'live-workspace', slug: liveWorkspaceSlug };
    const liveJottingSlug = (params.get('live-jotting') || '').trim();
    if (liveJottingSlug) return { kind: 'live-jotting', slug: liveJottingSlug };
    if (LIVE_PUBLISHING_ENABLED) {
      const exploreParam = (params.get('explore') || '').trim().toLowerCase();
      if (exploreParam === 'live') return { kind: 'explore' };
    }
    const profileHandle = (params.get('profile') || '').trim();
    if (profileHandle) return { kind: 'profile', handle: profileHandle };
    return null;
  }, [portalTick]);

  const navigatePortal = React.useCallback((searchOrPath: string) => {
    if (typeof window === 'undefined') return;
    const nextUrl = searchOrPath.startsWith('?') ? `/${searchOrPath}` : searchOrPath;
    window.history.pushState({}, '', nextUrl);
    window.dispatchEvent(new Event('jottinglabs:portal-nav'));
  }, []);

  const isJottingLabsRoute = React.useMemo(() => {
    if (typeof window === 'undefined') return false;
    const p = window.location.pathname.toLowerCase().replace(/\/+$/, '');
    const params = new URLSearchParams(window.location.search);
    return (
      p === '/jottinglabs' ||
      p.startsWith('/jottinglabs/') ||
      params.get('studio') === 'jottinglabs'
    );
  }, [portalTick]);

  // Strict server-verified developer-only access check for JottingLabs
  const [devAuthState, setDevAuthState] = React.useState<{
    checked: boolean;
    isDev: boolean;
  }>({ checked: false, isDev: false });

  React.useEffect(() => {
    let active = true;
    let sub: any = null;

    const verifyDevSession = async () => {
      try {
        const ready = await ensureSupabaseInitialized();
        if (!active) return;
        if (ready && isSupabaseConfigured) {
          const {
            data: { session },
          } = await supabase.auth.getSession();
          if (!active) return;
          if (session?.access_token && session?.user?.email) {
            const caps = await syncServerAuthCapabilities(session.access_token, session.user.email);
            if (!active) return;
            setDevAuthState({
              checked: true,
              isDev: Boolean(caps.authenticated && caps.isDeveloper && isDeveloperAccount(session.user.email)),
            });
          } else {
            clearServerAuthCapabilities();
            setDevAuthState({ checked: true, isDev: false });
          }
          const res = supabase.auth.onAuthStateChange((_evt: string, nextSession: any) => {
            if (!active) return;
            if (nextSession?.access_token && nextSession?.user?.email) {
              void syncServerAuthCapabilities(nextSession.access_token, nextSession.user.email).then((caps) => {
                if (!active) return;
                setDevAuthState({
                  checked: true,
                  isDev: Boolean(caps.authenticated && caps.isDeveloper && isDeveloperAccount(nextSession.user.email)),
                });
              });
            } else {
              clearServerAuthCapabilities();
              setDevAuthState({ checked: true, isDev: false });
            }
          });
          sub = res?.data?.subscription;
        } else {
          clearServerAuthCapabilities();
          setDevAuthState({ checked: true, isDev: false });
        }
      } catch {
        clearServerAuthCapabilities();
        if (active) setDevAuthState({ checked: true, isDev: false });
      }
    };

    void verifyDevSession();
    const onAuthChanged = () => {
      void verifyDevSession();
    };
    window.addEventListener('jottinglabs:auth-changed', onAuthChanged);
    window.addEventListener('jottinglabs:capabilities-updated', onAuthChanged);
    return () => {
      active = false;
      window.removeEventListener('jottinglabs:auth-changed', onAuthChanged);
      window.removeEventListener('jottinglabs:capabilities-updated', onAuthChanged);
      sub?.unsubscribe?.();
    };
  }, [portalTick]);

  // Element-to-Particle Disintegration -> Suspended Curl Flow -> Destination Reassembly Controller
  const [morphState, setMorphState] = React.useState<{
    active: boolean;
    direction: ParticleMorphDirection;
    sourceField: CapturedParticleField | null;
    dissolving: boolean;
    staged: boolean;
    revealing: boolean;
    destinationReady: boolean;
  }>({
    active: false,
    direction: 'to-labs',
    sourceField: null,
    dissolving: false,
    staged: false,
    revealing: false,
    destinationReady: false,
  });

  const triggerJottingLabsMorph = React.useCallback(
    (direction: ParticleMorphDirection) => {
      if (morphState.active) return;
      if (direction === 'to-labs') {
        if (!devAuthState.isDev) return;
        // Preload JottingLabsStudio chunk immediately only for verified developers
        void import('./components/JottingLabsStudio');
      }
      const sourceField = captureDomParticleField();
      setMorphState({
        active: true,
        direction,
        sourceField,
        dissolving: true,
        staged: false,
        revealing: false,
        destinationReady: false,
      });
    },
    [morphState.active, devAuthState.isDev]
  );

  const handleMorphSwapRoute = React.useCallback(() => {
    const targetPath = morphState.direction === 'to-labs' ? '/jottinglabs' : '/';
    if (typeof window !== 'undefined') {
      window.history.pushState({}, '', targetPath);
      window.dispatchEvent(new Event('jottinglabs:portal-nav'));
    }
    setMorphState((prev) => ({
      ...prev,
      dissolving: false,
      staged: true,
      revealing: false,
    }));
  }, [morphState.direction]);

  const handleDestinationReady = React.useCallback(() => {
    setMorphState((prev) => {
      if (!prev.active || prev.destinationReady) return prev;
      return { ...prev, destinationReady: true };
    });
  }, []);

  const handleMorphBeginReveal = React.useCallback(() => {
    setMorphState((prev) => (prev.active ? { ...prev, staged: false, revealing: true } : prev));
  }, []);

  const handleMorphComplete = React.useCallback(() => {
    setMorphState({
      active: false,
      direction: 'to-labs',
      sourceField: null,
      dissolving: false,
      staged: false,
      revealing: false,
      destinationReady: false,
    });
  }, []);

  const normalizedPath = React.useMemo(() => {
    if (typeof window === 'undefined') return '/';
    return window.location.pathname.toLowerCase().replace(/\/+$/, '') || '/';
  }, [portalTick]);

  const publicLegalDocId = React.useMemo<LegalDocumentId | null>(() => {
    switch (normalizedPath) {
      case '/privacy':
      case '/privacy-policy':
        return 'privacy-policy';
      case '/terms':
      case '/terms-conditions':
        return 'terms-conditions';
      case '/cookies':
      case '/cookie-policy':
        return 'cookie-consent';
      case '/gdpr':
        return 'gdpr-compliance';
      case '/dpa':
        return 'data-processing-agreements';
      default:
        return null;
    }
  }, [normalizedPath]);

  const isKnownWorkspacePath =
    normalizedPath === '/' ||
    normalizedPath === '/workspace' ||
    normalizedPath === '/login' ||
    normalizedPath === '/signup';

  const isDedicatedPublicPage =
    Boolean(publicLegalDocId) ||
    normalizedPath === '/contact' ||
    normalizedPath === '/thank-you';

  const isNotFoundPath =
    !isJottingLabsRoute &&
    !adminPortalCtx.isAdminPortal &&
    !embedConfig &&
    !publicViewerRoute &&
    !sharedViewParam &&
    !isDedicatedPublicPage &&
    !isKnownWorkspacePath;

  React.useEffect(() => {
    if (typeof window === 'undefined') return;
    if (isJottingLabsRoute || adminPortalCtx.isAdminPortal || embedConfig || publicViewerRoute || sharedViewParam) {
      return;
    }
    if (publicLegalDocId) {
      const metaKey =
        publicLegalDocId === 'privacy-policy'
          ? '/privacy'
          : publicLegalDocId === 'terms-conditions'
          ? '/terms'
          : publicLegalDocId === 'cookie-consent'
          ? '/cookies'
          : publicLegalDocId === 'gdpr-compliance'
          ? '/gdpr'
          : '/dpa';
      const meta = ROUTE_META_MAP[metaKey] || ROUTE_META_MAP['/'];
      applyPageMeta(meta);
      trackAnalyticsPageView(normalizedPath, meta.title);
      window.scrollTo({ top: 0 });
      return;
    }
    if (normalizedPath === '/contact' || normalizedPath === '/thank-you') {
      const meta = ROUTE_META_MAP[normalizedPath] || ROUTE_META_MAP['/'];
      applyPageMeta(meta);
      trackAnalyticsPageView(normalizedPath, meta.title);
      window.scrollTo({ top: 0 });
      return;
    }
    if (isNotFoundPath) {
      const meta = ROUTE_META_MAP['/404'];
      applyPageMeta(meta);
      trackAnalyticsPageView('/404', meta.title);
      window.scrollTo({ top: 0 });
    }
  }, [
    portalTick,
    normalizedPath,
    publicLegalDocId,
    isNotFoundPath,
    isJottingLabsRoute,
    adminPortalCtx.isAdminPortal,
    embedConfig,
    publicViewerRoute,
    sharedViewParam,
  ]);

  let routeContent: React.ReactNode = null;

  if (isJottingLabsRoute) {
    if (!devAuthState.checked) {
      routeContent = (
        <div
          className={`min-h-screen w-full flex items-center justify-center text-xs font-mono ${
            morphState.active ? 'bg-transparent' : 'bg-[#F7F6F2] dark:bg-[#0B0D0C] text-neutral-600 dark:text-slate-300'
          }`}
        >
          {morphState.active ? null : 'Verifying developer access...'}
        </div>
      );
    } else if (devAuthState.isDev) {
      routeContent = (
        <ErrorBoundary fallbackTitle="JottingLabs Studio Error">
          <Suspense
            fallback={
              <div
                className={`min-h-screen w-full flex items-center justify-center text-xs font-mono ${
                  morphState.active ? 'bg-transparent' : 'bg-[#F7F6F2] dark:bg-[#0B0D0C] text-neutral-600 dark:text-slate-300'
                }`}
              >
                {morphState.active ? null : 'Loading JottingLabs Infinite Canvas...'}
              </div>
            }
          >
            <JottingLabsStudio
              onReady={handleDestinationReady}
              isMorphStaged={morphState.staged && morphState.direction === 'to-labs'}
              morphRevealActive={morphState.revealing && morphState.direction === 'to-labs'}
              isMorphDissolving={morphState.dissolving && morphState.direction === 'to-jottings'}
              onBackToEditor={() => triggerJottingLabsMorph('to-jottings')}
            />
          </Suspense>
          <BugFeedbackReporter />
        </ErrorBoundary>
      );
    } else {
      routeContent = (
        <div className="min-h-screen w-full bg-[#F7F6F2] dark:bg-[#0B0D0C] text-slate-900 dark:text-slate-100 flex items-center justify-center p-6">
          <div className="max-w-md w-full rounded-2xl border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#11151C] p-7 shadow-xl text-center space-y-4">
            <div className="mx-auto w-11 h-11 rounded-xl bg-amber-500/10 border border-amber-500/25 text-amber-600 dark:text-amber-400 flex items-center justify-center">
              <Lock className="w-5 h-5" />
            </div>
            <div className="text-[11px] font-mono uppercase tracking-[0.18em] text-amber-600 dark:text-amber-400">
              403 · Out of Bounds
            </div>
            <h1 className="text-xl font-semibold tracking-tight">
              Developer tools require access
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              This experimental studio environment is restricted to authorized developer accounts configured on the server.
            </p>
            <a className="inline-block underline font-medium" href="/labs">Open local JottingLabs</a>
            <div className="pt-2 flex items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => navigatePortal('/')}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold hover:opacity-90 transition-opacity cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Return to Workspace</span>
              </button>
            </div>
          </div>
        </div>
      );
    }
  } else if (adminPortalCtx.isAdminPortal) {
    routeContent = (
      <ErrorBoundary fallbackTitle="Admin Operations Console Error">
        <Suspense
          fallback={
            <div className="min-h-screen w-full bg-[#090D16] text-slate-300 flex items-center justify-center text-xs font-mono">
              Loading JottingLabs Admin Operations Console...
            </div>
          }
        >
          <AdminOperationsConsole
            onExitToConsumerApp={() => {
              navigatePortal('/');
            }}
          />
        </Suspense>
      </ErrorBoundary>
    );
  } else if (embedConfig) {
    routeContent = (
      <ErrorBoundary>
        <Suspense
          fallback={
            <div className="min-h-screen w-full bg-[#0A0B0F] text-slate-300 flex items-center justify-center text-xs font-mono">
              Loading JottingLabs Embed Runtime...
            </div>
          }
        >
          <EmbedCanvasHost {...embedConfig} />
        </Suspense>
      </ErrorBoundary>
    );
  } else if (publicViewerRoute && (publicViewerRoute.kind === 'live-workspace' || publicViewerRoute.kind === 'live-jotting')) {
    routeContent = (
      <ErrorBoundary fallbackTitle="Live Reading View Error">
        <ReadingModeGate
          liveRoute={publicViewerRoute}
          onNavigatePortal={(q) => navigatePortal(q)}
        />
        <BugFeedbackReporter />
      </ErrorBoundary>
    );
  } else if (publicViewerRoute) {
    routeContent = (
      <ErrorBoundary fallbackTitle="Live Viewer Error">
        <Suspense
          fallback={
            <JottingLogoLoader
              fullScreen
              size="md"
              variant="write"
              label="Loading live view..."
            />
          }
        >
          <LivePublicViewer
            route={publicViewerRoute}
            onNavigate={(q) => navigatePortal(q)}
            onSignIn={() => navigatePortal('/login')}
            onReturnHome={() => navigatePortal('/')}
          />
        </Suspense>
        <BugFeedbackReporter />
      </ErrorBoundary>
    );
  } else if (sharedViewParam) {
    routeContent = (
      <ErrorBoundary>
        <ReadingModeGate viewParam={sharedViewParam} />
        <BugFeedbackReporter />
      </ErrorBoundary>
    );
  } else if (publicLegalDocId) {
    routeContent = (
      <ErrorBoundary fallbackTitle="Legal Document Error">
        <Suspense
          fallback={
            <JottingLogoLoader
              fullScreen
              size="md"
              variant="write"
              label="Loading policy document..."
            />
          }
        >
          <PublicLegalPage
            docId={publicLegalDocId}
            onNavigate={navigatePortal}
            onGetStarted={(mode) => navigatePortal(mode === 'signup' ? '/signup' : '/login')}
          />
        </Suspense>
      </ErrorBoundary>
    );
  } else if (normalizedPath === '/contact') {
    routeContent = (
      <ErrorBoundary fallbackTitle="Contact Page Error">
        <Suspense
          fallback={
            <JottingLogoLoader
              fullScreen
              size="md"
              variant="write"
              label="Loading contact form..."
            />
          }
        >
          <PublicContactPage
            onNavigate={navigatePortal}
            onGetStarted={(mode) => navigatePortal(mode === 'signup' ? '/signup' : '/login')}
          />
        </Suspense>
      </ErrorBoundary>
    );
  } else if (normalizedPath === '/thank-you') {
    routeContent = (
      <ErrorBoundary fallbackTitle="Confirmation Page Error">
        <Suspense
          fallback={
            <JottingLogoLoader
              fullScreen
              size="md"
              variant="write"
              label="Loading confirmation..."
            />
          }
        >
          <ThankYouPage
            onNavigate={navigatePortal}
            onGetStarted={(mode) => navigatePortal(mode === 'signup' ? '/signup' : '/login')}
          />
        </Suspense>
      </ErrorBoundary>
    );
  } else if (isNotFoundPath) {
    routeContent = (
      <ErrorBoundary fallbackTitle="Page Not Found">
        <Suspense
          fallback={
            <JottingLogoLoader
              fullScreen
              size="md"
              variant="write"
              label="Loading..."
            />
          }
        >
          <NotFoundPage
            requestedPath={typeof window !== 'undefined' ? window.location.pathname : '/404'}
            onNavigate={navigatePortal}
            onGetStarted={(mode) => navigatePortal(mode === 'signup' ? '/signup' : '/login')}
          />
        </Suspense>
      </ErrorBoundary>
    );
  }

  if (!routeContent) {
    routeContent = (
      <ErrorBoundary>
        <WorkspaceApp
          onRequestJottingLabs={() => triggerJottingLabsMorph('to-labs')}
          onReady={handleDestinationReady}
          isMorphDissolving={morphState.dissolving && morphState.direction === 'to-labs'}
          isMorphStaged={morphState.staged && morphState.direction === 'to-jottings'}
          morphRevealActive={morphState.revealing && morphState.direction === 'to-jottings'}
        />
        <BugFeedbackReporter />
      </ErrorBoundary>
    );
  }

  return (
    <>
      {routeContent}
      <ParticleWaveTransition
        key="global-jottinglabs-morph"
        active={morphState.active}
        direction={morphState.direction}
        destinationReady={morphState.destinationReady}
        sourceField={morphState.sourceField}
        onSwapRoute={handleMorphSwapRoute}
        onBeginReveal={handleMorphBeginReveal}
        onComplete={handleMorphComplete}
      />
      <GlobalCustomTooltip />
      <SlateCopyHoverEnhancer />
    </>
  );
}
