import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  BarChart3,
  Bug,
  CheckCircle2,
  Command,
  Globe,
  KeyRound,
  LayoutDashboard,
  Lock,
  Menu,
  Moon,
  RefreshCw,
  Scale,
  ScrollText,
  Sliders,
  Sun,
  UserCog,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import { useAppTheme } from '../../context/ThemeContext';
import { ensureSupabaseInitialized, supabase } from '../../lib/supabase';
import type {
  AdminAuditLogEntry,
  AdminBootstrapResponse,
  AdminCompliancePayload,
  AdminEgressAnalyticsPayload,
  AdminFeedbackPayload,
  AdminGovernancePayload,
  AdminModuleId,
  AdminOverviewPayload,
  AdminRolesPayload,
  AdminRoutingDetailsPayload,
  AdminUserRecord,
  BroadcastBannerConfig,
  MaintenanceModeConfig,
  PlatformFeatureFlags,
} from '../../types/admin';
import { buildConsumerAppUrl, detectAdminPortalContext } from '../../utils/adminRouting';
import { AppLogo } from '../AppLogo';
import { adminApi, AdminApiError } from './adminApiClient';
import { AdminAuditLogsView, AdminRoutingDomainView } from './AdminAuditRouting';
import { AdminDeniedGate, AdminSignInGate, AdminStepUpPinGate } from './AdminAuthGates';
import { AdminComplianceModule } from './AdminComplianceModule';
import { AdminGovernanceView, AdminPlatformControlsView } from './AdminControlsGovernance';
import { AdminFeedbackModule } from './AdminFeedbackModule';
import { AdminEgressAnalyticsView, AdminOverviewView } from './AdminOverviewAnalytics';
import { AdminRolesModule } from './AdminRolesModule';
import { AdminUsersModule } from './AdminUsersModule';

interface AdminOperationsConsoleProps {
  onExitToConsumerApp?: () => void;
}

interface NavItemDef {
  id: AdminModuleId;
  letter: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

const NAV_GROUPS: Array<{
  heading: string;
  items: NavItemDef[];
}> = [
  {
    heading: 'Observe',
    items: [
      { id: 'overview', letter: 'O', label: 'Overview & Pulse', icon: LayoutDashboard },
      { id: 'feedback', letter: 'B', label: 'Bugs & Live Traffic', icon: Bug },
      { id: 'analytics', letter: 'A', label: 'Usage & Egress', icon: BarChart3 },
    ],
  },
  {
    heading: 'Control',
    items: [
      { id: 'users', letter: 'U', label: 'Users & Quotas', icon: Users },
      { id: 'roles', letter: 'P', label: 'Power & Roles', icon: UserCog },
      { id: 'controls', letter: 'F', label: 'Flags & Maintenance', icon: Sliders },
      { id: 'governance', letter: 'G', label: 'API & CMS Control', icon: KeyRound },
    ],
  },
  {
    heading: 'Govern',
    items: [
      { id: 'compliance', letter: 'C', label: 'Legal & Compliance', icon: Scale },
      { id: 'audit', letter: 'L', label: 'Audit Logs', icon: ScrollText },
      { id: 'routing', letter: 'R', label: 'Routing & Domain', icon: Globe },
    ],
  },
];

const FLAT_NAV_ITEMS: NavItemDef[] = NAV_GROUPS.flatMap((g) => g.items);

const LETTER_TO_MODULE: Record<string, AdminModuleId> = FLAT_NAV_ITEMS.reduce(
  (acc, item) => {
    acc[item.letter.toLowerCase()] = item.id;
    return acc;
  },
  {} as Record<string, AdminModuleId>
);

const MODULE_LABELS: Record<AdminModuleId, string> = {
  overview: 'Overview & Pulse',
  feedback: 'Bug Reports & Live Traffic',
  analytics: 'Usage & Egress Analytics',
  users: 'Users & Quotas',
  roles: 'Power Distribution & Roles',
  controls: 'Feature Flags & Maintenance',
  governance: 'Canvas API & CMS Governance',
  compliance: 'Legal & Privacy Compliance',
  audit: 'Immutable Audit Logs',
  routing: 'Subdomain Routing & DNS',
};

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName.toLowerCase();
  return (
    tag === 'input' ||
    tag === 'textarea' ||
    tag === 'select' ||
    target.isContentEditable ||
    Boolean(target.closest('[contenteditable="true"]'))
  );
}

export const AdminOperationsConsole: React.FC<AdminOperationsConsoleProps> = ({
  onExitToConsumerApp,
}) => {
  const { isLight, toggleTheme } = useAppTheme();

  // Elevation token is kept strictly in React memory (never localStorage/sessionStorage)
  const [elevationToken, setElevationToken] = useState<string | null>(null);
  const [elevationExpiresAt, setElevationExpiresAt] = useState<string | null>(null);

  const [bootstrap, setBootstrap] = useState<AdminBootstrapResponse | null>(null);
  const [bootLoading, setBootLoading] = useState(true);
  const [bootError, setBootError] = useState<string | null>(null);

  const [activeModule, setActiveModule] = useState<AdminModuleId>(() => {
    if (typeof window === 'undefined') return 'overview';
    const m = new URLSearchParams(window.location.search).get('module') as AdminModuleId | null;
    if (m && m in MODULE_LABELS) return m;
    return 'overview';
  });
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [cmdOpen, setCmdOpen] = useState(false);
  const [cmdQuery, setCmdQuery] = useState('');
  const [cmdActiveIndex, setCmdActiveIndex] = useState(0);

  // Module datasets
  const [overviewData, setOverviewData] = useState<AdminOverviewPayload | null>(null);
  const [feedbackData, setFeedbackData] = useState<AdminFeedbackPayload | null>(null);
  const [usersData, setUsersData] = useState<AdminUserRecord[]>([]);
  const [egressData, setEgressData] = useState<AdminEgressAnalyticsPayload | null>(null);
  const [egressDays, setEgressDays] = useState<7 | 14 | 30>(14);
  const [controlsData, setControlsData] = useState<{
    featureFlags: PlatformFeatureFlags;
    maintenanceMode: MaintenanceModeConfig;
    broadcastBanner: BroadcastBannerConfig;
  } | null>(null);
  const [governanceData, setGovernanceData] = useState<AdminGovernancePayload | null>(null);
  const [rolesData, setRolesData] = useState<AdminRolesPayload | null>(null);
  const [complianceData, setComplianceData] = useState<AdminCompliancePayload | null>(null);
  const [auditLogs, setAuditLogs] = useState<AdminAuditLogEntry[]>([]);
  const [routingData, setRoutingData] = useState<AdminRoutingDetailsPayload | null>(null);

  const [moduleLoading, setModuleLoading] = useState(false);
  const [selectedInspectUserId, setSelectedInspectUserId] = useState<string | null>(null);
  const [toast, setToast] = useState<{ msg: string; tone: 'success' | 'error' } | null>(null);

  const portalCtx = useMemo(() => {
    if (typeof window === 'undefined') {
      return detectAdminPortalContext('localhost:3000', '/admin');
    }
    return detectAdminPortalContext(
      window.location.host,
      window.location.pathname,
      window.location.search
    );
  }, []);

  const showToast = useCallback((msg: string, tone: 'success' | 'error' = 'success') => {
    setToast({ msg, tone });
    window.setTimeout(() => {
      setToast((prev) => (prev?.msg === msg ? null : prev));
    }, 3600);
  }, []);

  const handleReturnToApp = useCallback(() => {
    if (typeof window === 'undefined') return;
    const dest = buildConsumerAppUrl({
      currentOrigin: window.location.origin,
      currentHostname: window.location.host,
      configuredRootDomain: bootstrap?.hostContext.productionRootDomain,
    });
    if (dest.external) {
      window.location.assign(dest.url);
    } else if (onExitToConsumerApp) {
      onExitToConsumerApp();
    } else {
      window.history.pushState({}, '', '/');
      window.dispatchEvent(new Event('jottinglabs:portal-nav'));
    }
  }, [bootstrap?.hostContext.productionRootDomain, onExitToConsumerApp]);

  const loadBootstrap = useCallback(
    async (tokenOverride?: string | null) => {
      setBootLoading(true);
      setBootError(null);
      try {
        const resp = await adminApi.bootstrap(tokenOverride ?? elevationToken);
        setBootstrap(resp);
        if (resp.pinElevated && resp.elevationExpiresAt) {
          setElevationExpiresAt(resp.elevationExpiresAt);
        }
        if (
          typeof window !== 'undefined' &&
          resp.hostContext.enforceSubdomainRedirect &&
          resp.hostContext.isCustomDomain &&
          !resp.hostContext.isAdminSubdomain &&
          resp.hostContext.productionRootDomain
        ) {
          const target = `https://admin.${resp.hostContext.productionRootDomain}/`;
          if (window.location.origin !== `https://admin.${resp.hostContext.productionRootDomain}`) {
            window.location.replace(target);
          }
        }
      } catch (err: any) {
        if (err instanceof AdminApiError && err.status === 401) {
          setBootstrap({
            authenticated: false,
            email: null,
            userId: null,
            isAllowlistedAdmin: false,
            pinStatus: 'claimed',
            pinElevated: false,
            elevationExpiresAt: null,
            hostContext: {
              detectedHost: typeof window !== 'undefined' ? window.location.host : 'localhost',
              isAdminSubdomain: portalCtx.mode === 'subdomain',
              isCustomDomain: portalCtx.isCustomDomain,
              productionRootDomain: '',
              enforceSubdomainRedirect: false,
            },
            supabaseAdminConnected: false,
          });
        } else {
          setBootError(err?.message || 'Failed to reach Admin Operations API.');
        }
      } finally {
        setBootLoading(false);
      }
    },
    [elevationToken, portalCtx.isCustomDomain, portalCtx.mode]
  );

  useEffect(() => {
    loadBootstrap();
  }, [loadBootstrap]);

  const allCmdItems = useMemo(() => {
    const q = cmdQuery.trim().toLowerCase();
    if (!q) return FLAT_NAV_ITEMS;
    return FLAT_NAV_ITEMS.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        item.letter.toLowerCase() === q ||
        item.id.toLowerCase().includes(q)
    );
  }, [cmdQuery]);

  useEffect(() => {
    setCmdActiveIndex(0);
  }, [cmdQuery, cmdOpen]);

  const stepModule = useCallback((delta: -1 | 1) => {
    setActiveModule((curr) => {
      const idx = FLAT_NAV_ITEMS.findIndex((i) => i.id === curr);
      const nextIdx = (idx + delta + FLAT_NAV_ITEMS.length) % FLAT_NAV_ITEMS.length;
      return FLAT_NAV_ITEMS[nextIdx].id;
    });
  }, []);

  // Global keyboard directions: Cmd/Ctrl+K, Left/Right arrows, Alt+Up/Down, and single-letter jumps (O,B,A,U,F,G,L,R)
  useEffect(() => {
    if (!elevationToken) return;

    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCmdOpen((prev) => !prev);
        return;
      }

      if (cmdOpen) {
        if (e.key === 'Escape') {
          e.preventDefault();
          setCmdOpen(false);
        } else if (e.key === 'ArrowDown') {
          e.preventDefault();
          setCmdActiveIndex((idx) => (allCmdItems.length ? (idx + 1) % allCmdItems.length : 0));
        } else if (e.key === 'ArrowUp') {
          e.preventDefault();
          setCmdActiveIndex((idx) =>
            allCmdItems.length ? (idx - 1 + allCmdItems.length) % allCmdItems.length : 0
          );
        } else if (e.key === 'Enter' && allCmdItems[cmdActiveIndex]) {
          e.preventDefault();
          setActiveModule(allCmdItems[cmdActiveIndex].id);
          setCmdOpen(false);
          setCmdQuery('');
        }
        return;
      }

      if (e.key === 'Escape') {
        setMobileNavOpen(false);
        setSelectedInspectUserId(null);
        return;
      }

      // Skip navigation hotkeys when typing in inputs or when a slide-over drawer is open
      if (isEditableElement(e.target) || selectedInspectUserId) return;
      if (e.metaKey || e.ctrlKey) return;

      if (e.key === 'ArrowLeft' || (e.altKey && e.key === 'ArrowUp')) {
        e.preventDefault();
        stepModule(-1);
        return;
      }
      if (e.key === 'ArrowRight' || (e.altKey && e.key === 'ArrowDown')) {
        e.preventDefault();
        stepModule(1);
        return;
      }

      if (!e.altKey && !e.shiftKey && e.key.length === 1) {
        const mapped = LETTER_TO_MODULE[e.key.toLowerCase()];
        if (mapped) {
          e.preventDefault();
          setActiveModule(mapped);
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [elevationToken, cmdOpen, allCmdItems, cmdActiveIndex, selectedInspectUserId, stepModule]);

  const handleApiError = useCallback(
    (err: any) => {
      if (err instanceof AdminApiError && (err.status === 428 || err.code === 'ADMIN_PIN_REQUIRED')) {
        setElevationToken(null);
        setElevationExpiresAt(null);
        showToast('Operator PIN session expired. Re-enter PIN to continue.', 'error');
        return;
      }
      showToast(err?.message || 'Operation failed.', 'error');
    },
    [showToast]
  );

  const loadModuleData = useCallback(
    async (mod: AdminModuleId, token: string, daysOverride?: 7 | 14 | 30) => {
      setModuleLoading(true);
      try {
        if (mod === 'overview') {
          const data = await adminApi.getOverview(token);
          setOverviewData(data);
        } else if (mod === 'feedback') {
          const res = await adminApi.getFeedback(token);
          setFeedbackData(res);
        } else if (mod === 'users') {
          const res = await adminApi.getUsers(token);
          setUsersData(res.users);
        } else if (mod === 'analytics') {
          const res = await adminApi.getEgressAnalytics(token, daysOverride ?? egressDays);
          setEgressData(res);
        } else if (mod === 'controls') {
          const res = await adminApi.getControls(token);
          setControlsData(res);
        } else if (mod === 'governance') {
          const res = await adminApi.getGovernance(token);
          setGovernanceData(res);
        } else if (mod === 'roles') {
          const res = await adminApi.getRoles(token);
          setRolesData(res);
        } else if (mod === 'compliance') {
          const res = await adminApi.getCompliance(token);
          setComplianceData(res);
        } else if (mod === 'audit') {
          const res = await adminApi.getAuditLogs(token);
          setAuditLogs(res.logs);
        } else if (mod === 'routing') {
          const res = await adminApi.getRouting(token);
          setRoutingData(res);
        }
      } catch (err: any) {
        handleApiError(err);
      } finally {
        setModuleLoading(false);
      }
    },
    [egressDays, handleApiError]
  );

  useEffect(() => {
    if (!elevationToken) return;
    loadModuleData(activeModule, elevationToken);
  }, [activeModule, elevationToken, loadModuleData]);

  const handleLockConsole = async () => {
    try {
      await adminApi.lockPin(elevationToken);
    } catch {
      // always clear local memory token even if server lock call fails
    }
    setElevationToken(null);
    setElevationExpiresAt(null);
    setSelectedInspectUserId(null);
    showToast('Admin Operations Console locked.', 'success');
  };

  const handleSignOut = async () => {
    try {
      await ensureSupabaseInitialized();
      if (supabase) await supabase.auth.signOut();
    } catch {
      // ignore
    }
    setElevationToken(null);
    setElevationExpiresAt(null);
    loadBootstrap(null);
  };

  const handleJumpInspectUser = (userId: string) => {
    setActiveModule('users');
    setSelectedInspectUserId(userId);
  };

  // Document title sync while inside Admin Portal
  useEffect(() => {
    const prev = document.title;
    document.title = `Admin Ops · ${MODULE_LABELS[activeModule]} | JottingLabs`;
    return () => {
      document.title = prev;
    };
  }, [activeModule]);

  // 1. Loading Bootstrap
  if (bootLoading && !bootstrap) {
    return (
      <div className="min-h-screen bg-[#f8f9fc] dark:bg-[#06070a] text-slate-600 dark:text-neutral-300 flex items-center justify-center p-6">
        <div className="flex items-center gap-3 text-xs font-mono">
          <RefreshCw className="w-4 h-4 animate-spin text-indigo-600 dark:text-indigo-400" />
          <span>Initializing JottingLabs Admin Operations Console...</span>
        </div>
      </div>
    );
  }

  // 2. Network / Server Error
  if (bootError && !bootstrap) {
    return (
      <div className="min-h-screen bg-[#f8f9fc] dark:bg-[#06070a] text-slate-900 dark:text-neutral-100 flex items-center justify-center p-6">
        <div className="max-w-md w-full border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#0d1018] rounded-2xl p-6 space-y-4 shadow-sm dark:shadow-none">
          <div className="text-sm font-bold text-red-600 dark:text-red-400">
            Admin Console Connection Error
          </div>
          <p className="text-xs text-slate-600 dark:text-neutral-400">{bootError}</p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => loadBootstrap()}
              className="h-9 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-xs font-semibold text-white cursor-pointer"
            >
              Retry
            </button>
            <button
              type="button"
              onClick={handleReturnToApp}
              className="h-9 px-3.5 rounded-xl border border-slate-200 dark:border-white/[0.1] text-xs font-medium text-slate-700 dark:text-neutral-300 cursor-pointer"
            >
              Back to Main App
            </button>
          </div>
        </div>
      </div>
    );
  }

  // 3. Gate 1 — Unauthenticated
  if (!bootstrap || !bootstrap.authenticated) {
    return (
      <AdminSignInGate
        detectedHost={bootstrap?.hostContext.detectedHost || portalCtx.normalizedHost}
        onSignedIn={() => loadBootstrap(null)}
        onReturnToApp={handleReturnToApp}
      />
    );
  }

  // 4. Gate 1B — Authenticated but NOT on Admin Allowlist
  if (!bootstrap.isAllowlistedAdmin) {
    return (
      <AdminDeniedGate
        email={bootstrap.email || 'unknown'}
        onReturnToApp={handleReturnToApp}
        onSignOut={handleSignOut}
      />
    );
  }

  // 5. Gate 2 — Step-Up PIN Verification (or First-Run Claim)
  if (!elevationToken) {
    return (
      <AdminStepUpPinGate
        email={bootstrap.email || ''}
        pinStatus={bootstrap.pinStatus}
        detectedHost={bootstrap.hostContext.detectedHost}
        onUnlocked={(token, expiresAt) => {
          setElevationToken(token);
          setElevationExpiresAt(expiresAt);
          setBootstrap((prev) =>
            prev
              ? {
                  ...prev,
                  pinElevated: true,
                  pinStatus: prev.pinStatus === 'unclaimed' ? 'claimed' : prev.pinStatus,
                  elevationExpiresAt: expiresAt,
                }
              : prev
          );
          showToast('Operator session unlocked for 30 minutes.', 'success');
        }}
        onReturnToApp={handleReturnToApp}
      />
    );
  }

  const activeIndex = FLAT_NAV_ITEMS.findIndex((i) => i.id === activeModule);
  const currentNavItem = FLAT_NAV_ITEMS[activeIndex] || FLAT_NAV_ITEMS[0];
  const prevNavItem =
    FLAT_NAV_ITEMS[(activeIndex - 1 + FLAT_NAV_ITEMS.length) % FLAT_NAV_ITEMS.length];
  const nextNavItem = FLAT_NAV_ITEMS[(activeIndex + 1) % FLAT_NAV_ITEMS.length];

  const hostBadgeLabel =
    portalCtx.mode === 'subdomain'
      ? portalCtx.normalizedHost
      : bootstrap.hostContext.productionRootDomain
      ? `admin.${bootstrap.hostContext.productionRootDomain} (preview /admin)`
      : '/admin preview';

  const SidebarContent = (
    <div className="h-full flex flex-col bg-white dark:bg-[#0b0d13] border-r border-slate-200 dark:border-white/[0.08] w-64 shrink-0 transition-colors">
      {/* Brand Header */}
      <div className="h-14 px-4 border-b border-slate-200 dark:border-white/[0.08] flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <AppLogo variant="wordmark" size="sm" />
          <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400 border-l border-slate-200 dark:border-white/[0.12] pl-2 shrink-0">
            OPS
          </span>
        </div>
        <button
          type="button"
          onClick={() => setMobileNavOpen(false)}
          className="lg:hidden p-1 text-slate-500 dark:text-neutral-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Navigation Groups with Letter Hotkeys & Active Arrow */}
      <nav className="flex-1 overflow-y-auto py-4 px-3 space-y-5">
        {NAV_GROUPS.map((group) => (
          <div key={group.heading}>
            <div className="px-2.5 mb-1.5 text-[10px] font-mono font-semibold uppercase tracking-widest text-slate-400 dark:text-neutral-500">
              {group.heading}
            </div>
            <div className="space-y-0.5">
              {group.items.map((item) => {
                const Icon = item.icon;
                const active = activeModule === item.id;
                const openBugCount =
                  feedbackData?.summary.open ?? overviewData?.kpis.openFeedbackCount ?? 0;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveModule(item.id);
                      setMobileNavOpen(false);
                    }}
                    title={`Press ${item.letter} to open ${item.label}`}
                    className={`w-full h-9 px-2.5 rounded-lg flex items-center justify-between gap-2 text-xs font-medium transition-colors cursor-pointer ${
                      active
                        ? 'bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-200 border border-indigo-200/90 dark:border-indigo-500/35'
                        : 'text-slate-600 dark:text-neutral-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100/80 dark:hover:bg-white/[0.04] border border-transparent'
                    }`}
                  >
                    <span className="flex items-center gap-2 min-w-0 truncate">
                      <Icon
                        className={`w-3.5 h-3.5 shrink-0 ${
                          active
                            ? 'text-indigo-600 dark:text-indigo-400'
                            : 'text-slate-400 dark:text-neutral-500'
                        }`}
                      />
                      <span className="truncate">{item.label}</span>
                    </span>

                    <span className="flex items-center gap-1.5 shrink-0">
                      {item.id === 'controls' && overviewData?.runtime.maintenanceEnabled && (
                        <span className="text-[10px] font-mono font-semibold text-amber-600 dark:text-amber-400">
                          MAINT
                        </span>
                      )}
                      {item.id === 'feedback' && openBugCount > 0 && (
                        <span className="text-[10px] font-mono font-bold tabular-nums text-rose-600 dark:text-rose-400">
                          {openBugCount}
                        </span>
                      )}
                      {item.id === 'users' &&
                        overviewData &&
                        overviewData.kpis.suspendedUsers > 0 && (
                          <span className="text-[10px] font-mono font-bold tabular-nums text-red-600 dark:text-red-400">
                            {overviewData.kpis.suspendedUsers}
                          </span>
                        )}
                      <kbd
                        className={`inline-flex items-center justify-center min-w-[19px] h-[19px] px-1 rounded text-[10px] font-mono font-bold border ${
                          active
                            ? 'bg-indigo-600 border-indigo-600 text-white'
                            : 'bg-slate-100 dark:bg-white/[0.05] border-slate-200 dark:border-white/[0.1] text-slate-500 dark:text-neutral-400'
                        }`}
                      >
                        {item.letter}
                      </kbd>
                      {active && (
                        <ArrowRight className="w-3 h-3 text-indigo-600 dark:text-indigo-400 shrink-0" />
                      )}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      {/* Directional Key Guide + Operator Identity */}
      <div className="p-3 border-t border-slate-200 dark:border-white/[0.08] space-y-2.5 bg-slate-50/70 dark:bg-[#080a0f]">
        {/* Arrow & Letter Directions Hint */}
        <div className="px-2.5 py-2 rounded-xl border border-slate-200/80 dark:border-white/[0.08] bg-white dark:bg-[#0d1018] space-y-1.5">
          <div className="text-[9px] font-mono font-semibold uppercase tracking-wider text-slate-400 dark:text-neutral-500">
            Keyboard Directions
          </div>
          <div className="flex items-center justify-between text-[10px] text-slate-600 dark:text-neutral-400">
            <span className="inline-flex items-center gap-1">
              <kbd className="px-1 py-0.5 rounded bg-slate-100 dark:bg-white/[0.06] border border-slate-200 dark:border-white/[0.1] font-mono text-[9px] text-slate-700 dark:text-neutral-200">
                ←
              </kbd>
              <kbd className="px-1 py-0.5 rounded bg-slate-100 dark:bg-white/[0.06] border border-slate-200 dark:border-white/[0.1] font-mono text-[9px] text-slate-700 dark:text-neutral-200">
                →
              </kbd>
              <span>Step</span>
            </span>
            <span className="inline-flex items-center gap-1">
              <kbd className="px-1 py-0.5 rounded bg-slate-100 dark:bg-white/[0.06] border border-slate-200 dark:border-white/[0.1] font-mono text-[9px] text-slate-700 dark:text-neutral-200">
                O–R
              </kbd>
              <span>Jump</span>
            </span>
            <span className="inline-flex items-center gap-1">
              <kbd className="px-1 py-0.5 rounded bg-slate-100 dark:bg-white/[0.06] border border-slate-200 dark:border-white/[0.1] font-mono text-[9px] text-slate-700 dark:text-neutral-200">
                ⌘K
              </kbd>
            </span>
          </div>
        </div>

        <div className="px-2.5 py-2 rounded-xl border border-slate-200/80 dark:border-white/[0.08] bg-white dark:bg-[#0d1018]">
          <div className="flex items-center justify-between gap-1 text-[10px] font-mono uppercase text-slate-400 dark:text-neutral-500">
            <span>Active Operator</span>
            {bootstrap.operatorRoleLabel && (
              <span className="text-indigo-600 dark:text-indigo-400 font-semibold truncate">
                {bootstrap.operatorRoleLabel.split(' ')[0]}
              </span>
            )}
          </div>
          <div className="text-[11px] font-mono font-medium text-slate-800 dark:text-neutral-200 truncate">
            {bootstrap.email}
          </div>
          {elevationExpiresAt && (
            <div className="text-[10px] font-mono tabular-nums text-slate-500 dark:text-neutral-500 mt-0.5">
              Session until{' '}
              {new Date(elevationExpiresAt).toLocaleTimeString([], {
                hour: '2-digit',
                minute: '2-digit',
              })}
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={handleReturnToApp}
          className="w-full h-8 px-2.5 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#0d1018] hover:border-slate-300 dark:hover:border-white/20 text-xs font-medium text-slate-700 dark:text-neutral-300 hover:text-slate-900 dark:hover:text-white inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to Main App</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#f8f9fc] dark:bg-[#06070a] text-slate-900 dark:text-neutral-100 flex transition-colors">
      {/* Desktop Sidebar */}
      <div className="hidden lg:block sticky top-0 h-screen">{SidebarContent}</div>

      {/* Mobile Drawer Sidebar */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex bg-black/50 backdrop-blur-[1px]">
          {SidebarContent}
          <div className="flex-1" onClick={() => setMobileNavOpen(false)} />
        </div>
      )}

      {/* Main Operations Viewport */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar Contract: Breadcrumb + Direction Arrows Left, Theme & Controls Right */}
        <header className="h-14 px-4 sm:px-6 border-b border-slate-200 dark:border-white/[0.08] bg-white/95 dark:bg-[#0b0d13]/95 backdrop-blur-sm flex items-center justify-between gap-3 sticky top-0 z-30 transition-colors">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="lg:hidden p-1.5 rounded-lg border border-slate-200 dark:border-white/[0.1] text-slate-600 dark:text-neutral-300 cursor-pointer"
              aria-label="Open navigation"
            >
              <Menu className="w-4 h-4" />
            </button>

            <div className="flex items-center gap-2 text-xs min-w-0">
              <span className="text-slate-500 dark:text-neutral-400 font-mono hidden sm:inline shrink-0">
                Admin Ops
              </span>
              <ArrowRight className="w-3 h-3 text-slate-400 dark:text-neutral-600 hidden sm:inline shrink-0" />
              <kbd className="inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-md bg-indigo-600 text-white font-mono text-[10px] font-bold shrink-0">
                {currentNavItem.letter}
              </kbd>
              <span className="font-semibold text-slate-900 dark:text-white truncate">
                {MODULE_LABELS[activeModule]}
              </span>
            </div>

            {/* Compact Arrow Step Controls */}
            <div className="hidden md:inline-flex items-center rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50 dark:bg-[#090b10] p-0.5 shrink-0">
              <button
                type="button"
                onClick={() => stepModule(-1)}
                title={`Previous: ${prevNavItem.label} (${prevNavItem.letter}) — Arrow Left`}
                aria-label="Previous module"
                className="h-6 w-6 rounded-md flex items-center justify-center text-slate-500 dark:text-neutral-400 hover:text-slate-900 dark:hover:text-white hover:bg-white dark:hover:bg-white/[0.08] transition-colors cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => stepModule(1)}
                title={`Next: ${nextNavItem.label} (${nextNavItem.letter}) — Arrow Right`}
                aria-label="Next module"
                className="h-6 w-6 rounded-md flex items-center justify-center text-slate-500 dark:text-neutral-400 hover:text-slate-900 dark:hover:text-white hover:bg-white dark:hover:bg-white/[0.08] transition-colors cursor-pointer"
              >
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <span className="hidden xl:inline-flex items-center gap-1.5 text-[11px] font-mono text-slate-500 dark:text-neutral-400 truncate max-w-[240px]">
              <Activity className="w-3 h-3 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span className="truncate">{hostBadgeLabel}</span>
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setCmdOpen(true)}
              className="hidden sm:inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg border border-slate-200 dark:border-white/[0.1] hover:border-slate-300 dark:hover:border-white/20 bg-slate-50 dark:bg-[#090b10] text-xs text-slate-600 dark:text-neutral-300 hover:text-slate-900 dark:hover:text-white whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Command className="w-3 h-3" />
              <span>Jump</span>
              <kbd className="font-mono text-[10px] text-slate-400 dark:text-neutral-500 ml-0.5">
                ⌘K
              </kbd>
            </button>

            <button
              type="button"
              disabled={moduleLoading}
              onClick={() => loadModuleData(activeModule, elevationToken)}
              className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-white/[0.1] hover:border-slate-300 dark:hover:border-white/20 bg-slate-50 dark:bg-[#090b10] text-xs font-medium text-slate-700 dark:text-neutral-200 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${moduleLoading ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Refresh</span>
            </button>

            {/* Light / Dark Mode Switcher matching JottingLabs App */}
            <button
              type="button"
              onClick={(e) => toggleTheme(e)}
              title={isLight ? 'Switch to Dark Mode' : 'Switch to Light Mode'}
              aria-label={isLight ? 'Switch to Dark Mode' : 'Switch to Light Mode'}
              className="h-8 w-8 rounded-lg border border-slate-200 dark:border-white/[0.1] hover:border-slate-300 dark:hover:border-white/20 bg-slate-50 dark:bg-[#090b10] text-slate-600 dark:text-neutral-300 hover:text-slate-900 dark:hover:text-white flex items-center justify-center shrink-0 transition-colors cursor-pointer"
            >
              {isLight ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5" />}
            </button>

            <button
              type="button"
              onClick={handleLockConsole}
              className="h-8 px-3 rounded-lg border border-amber-300 dark:border-amber-500/40 bg-amber-50 dark:bg-amber-500/10 hover:bg-amber-100 dark:hover:bg-amber-500/20 text-xs font-semibold text-amber-800 dark:text-amber-200 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Lock className="w-3.5 h-3.5" />
              <span>Lock PIN</span>
            </button>
          </div>
        </header>

        {/* Compact Module Switcher Bar (tablet/mobile viewports) */}
        <div className="lg:hidden border-b border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#0b0d13] px-3 py-2 flex items-center gap-1.5 overflow-x-auto">
          {FLAT_NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeModule === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveModule(item.id)}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-indigo-600 text-white'
                    : 'bg-slate-50 dark:bg-[#090b10] text-slate-600 dark:text-neutral-400 border border-slate-200 dark:border-white/[0.08]'
                }`}
              >
                <span
                  className={`font-mono text-[10px] font-bold ${
                    active ? 'text-indigo-100' : 'text-slate-400 dark:text-neutral-500'
                  }`}
                >
                  {item.letter}
                </span>
                <Icon className="w-3.5 h-3.5" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        {/* Active Module Body */}
        <main className="flex-1 p-4 sm:p-6 max-w-[1520px] w-full mx-auto flex flex-col">
          <div className="flex-1">
            {activeModule === 'overview' && (
              <AdminOverviewView
                data={overviewData}
                loading={moduleLoading}
                onNavigate={(m) => setActiveModule(m)}
              />
            )}

            {activeModule === 'feedback' && (
              <AdminFeedbackModule
                elevationToken={elevationToken}
                data={feedbackData}
                loading={moduleLoading}
                onRefresh={() => loadModuleData('feedback', elevationToken)}
                onToast={showToast}
              />
            )}

            {activeModule === 'users' && (
              <AdminUsersModule
                elevationToken={elevationToken}
                users={usersData}
                loading={moduleLoading}
                selectedInspectUserId={selectedInspectUserId}
                onSelectInspectUser={setSelectedInspectUserId}
                onRefreshUsers={() => loadModuleData('users', elevationToken)}
                onElevationRefreshed={(nextToken, nextExpiresAt) => {
                  setElevationToken(nextToken);
                  setElevationExpiresAt(nextExpiresAt);
                }}
                onToast={showToast}
              />
            )}

            {activeModule === 'analytics' && (
              <AdminEgressAnalyticsView
                data={egressData}
                loading={moduleLoading}
                days={egressDays}
                onChangeDays={(d) => {
                  setEgressDays(d);
                  loadModuleData('analytics', elevationToken, d);
                }}
                onInspectUser={handleJumpInspectUser}
              />
            )}

            {activeModule === 'roles' && (
              <AdminRolesModule
                elevationToken={elevationToken}
                data={rolesData}
                loading={moduleLoading}
                onRefresh={() => loadModuleData('roles', elevationToken)}
                onToast={showToast}
              />
            )}

            {activeModule === 'controls' && (
              <AdminPlatformControlsView
                elevationToken={elevationToken}
                initialFlags={controlsData?.featureFlags || null}
                initialMaintenance={controlsData?.maintenanceMode || null}
                initialBanner={controlsData?.broadcastBanner || null}
                loading={moduleLoading}
                onRefresh={() => loadModuleData('controls', elevationToken)}
                onToast={showToast}
              />
            )}

            {activeModule === 'governance' && (
              <AdminGovernanceView
                elevationToken={elevationToken}
                data={governanceData}
                loading={moduleLoading}
                onRefresh={() => loadModuleData('governance', elevationToken)}
                onToast={showToast}
              />
            )}

            {activeModule === 'compliance' && (
              <AdminComplianceModule
                elevationToken={elevationToken}
                data={complianceData}
                loading={moduleLoading}
                onRefresh={() => loadModuleData('compliance', elevationToken)}
                onToast={showToast}
              />
            )}

            {activeModule === 'audit' && (
              <AdminAuditLogsView logs={auditLogs} loading={moduleLoading} />
            )}

            {activeModule === 'routing' && (
              <AdminRoutingDomainView
                elevationToken={elevationToken}
                data={routingData}
                loading={moduleLoading}
                onRefresh={() => loadModuleData('routing', elevationToken)}
                onToast={showToast}
              />
            )}
          </div>

          {/* Directional Footer Stepper (Arrow + Letter Navigation) */}
          <div className="mt-8 pt-4 border-t border-slate-200 dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-3 text-xs">
            <button
              type="button"
              onClick={() => setActiveModule(prevNavItem.id)}
              className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#0d1018] hover:border-indigo-400 dark:hover:border-indigo-500/50 text-slate-600 dark:text-neutral-300 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
              <kbd className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-white/[0.06] border border-slate-200 dark:border-white/[0.1] font-mono text-[10px] font-bold">
                {prevNavItem.letter}
              </kbd>
              <span className="font-medium">{prevNavItem.label}</span>
            </button>

            <span className="hidden sm:inline-flex items-center gap-1.5 text-[11px] font-mono text-slate-400 dark:text-neutral-500">
              <span>Use</span>
              <kbd className="px-1 py-0.5 rounded border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#0d1018]">
                ←
              </kbd>
              <kbd className="px-1 py-0.5 rounded border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#0d1018]">
                →
              </kbd>
              <span>or module letter</span>
            </span>

            <button
              type="button"
              onClick={() => setActiveModule(nextNavItem.id)}
              className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#0d1018] hover:border-indigo-400 dark:hover:border-indigo-500/50 text-slate-600 dark:text-neutral-300 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
            >
              <span className="font-medium">{nextNavItem.label}</span>
              <kbd className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-white/[0.06] border border-slate-200 dark:border-white/[0.1] font-mono text-[10px] font-bold">
                {nextNavItem.letter}
              </kbd>
              <ArrowRight className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
            </button>
          </div>
        </main>
      </div>

      {/* Cmd+K Quick Jump Palette with Up/Down Arrows & Letter Keys */}
      {cmdOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/45 dark:bg-black/65 backdrop-blur-[2px] flex items-start justify-center pt-24 p-4"
          onClick={() => setCmdOpen(false)}
        >
          <div
            className="w-full max-w-md border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#0d1018] rounded-2xl overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-3.5 py-3 border-b border-slate-200 dark:border-white/[0.08] flex items-center gap-2">
              <Command className="w-4 h-4 text-slate-400 dark:text-neutral-400" />
              <input
                autoFocus
                type="text"
                value={cmdQuery}
                onChange={(e) => setCmdQuery(e.target.value)}
                placeholder="Type module name or letter (O, B, A, U, P, F, G, C, L, R)..."
                className="flex-1 bg-transparent text-xs text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-neutral-500 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setCmdOpen(false)}
                className="text-[10px] font-mono text-slate-500 dark:text-neutral-400 px-1.5 py-0.5 border border-slate-200 dark:border-white/[0.12] rounded-md cursor-pointer"
              >
                ESC
              </button>
            </div>
            <div className="p-1.5 max-h-72 overflow-y-auto space-y-0.5">
              {allCmdItems.length === 0 ? (
                <div className="py-6 text-center text-xs text-slate-500 dark:text-neutral-400">
                  No matching admin modules.
                </div>
              ) : (
                allCmdItems.map((item, idx) => {
                  const Icon = item.icon;
                  const highlighted = idx === cmdActiveIndex;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onMouseEnter={() => setCmdActiveIndex(idx)}
                      onClick={() => {
                        setActiveModule(item.id);
                        setCmdOpen(false);
                        setCmdQuery('');
                      }}
                      className={`w-full px-3 py-2 rounded-xl text-left text-xs flex items-center justify-between gap-2.5 transition-colors cursor-pointer ${
                        highlighted
                          ? 'bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-200'
                          : 'text-slate-700 dark:text-neutral-200 hover:bg-slate-100 dark:hover:bg-white/[0.05]'
                      }`}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <Icon className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
                        <span className="font-medium truncate">{item.label}</span>
                      </span>
                      <span className="inline-flex items-center gap-1.5 shrink-0">
                        <kbd className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-white/[0.08] border border-slate-200 dark:border-white/[0.1] font-mono text-[10px] font-bold">
                          {item.letter}
                        </kbd>
                        {highlighted && (
                          <ArrowRight className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                        )}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
            <div className="px-3.5 py-2 border-t border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#090b10] flex items-center justify-between text-[10px] font-mono text-slate-500 dark:text-neutral-400">
              <span className="inline-flex items-center gap-1">
                <ArrowUp className="w-3 h-3" />
                <ArrowDown className="w-3 h-3" />
                <span>Select</span>
              </span>
              <span className="inline-flex items-center gap-1">
                <span>Enter</span>
                <ArrowRight className="w-3 h-3" />
                <span>Open</span>
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Action Confirmation Toast */}
      {toast && (
        <div
          className={`fixed bottom-5 right-5 z-50 px-4 py-2.5 rounded-xl border text-xs font-medium flex items-center gap-2 shadow-lg ${
            toast.tone === 'error'
              ? 'border-red-200 dark:border-red-500/40 bg-red-50 dark:bg-[#1B0E14] text-red-800 dark:text-red-200'
              : 'border-emerald-200 dark:border-emerald-500/40 bg-emerald-50 dark:bg-[#0C1D17] text-emerald-800 dark:text-emerald-200'
          }`}
        >
          {toast.tone === 'error' ? (
            <XCircle className="w-4 h-4 text-red-500 dark:text-red-400 shrink-0" />
          ) : (
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
          )}
          <span>{toast.msg}</span>
        </div>
      )}
    </div>
  );
};
