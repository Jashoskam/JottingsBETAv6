import { stateDirectory } from './stateDirectory';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type {
  AdminAuditLogEntry,
  AdminPermissionDefinition,
  AdminPermissionKey,
  AdminRoleDefinition,
  AdminRoleId,
  AdminRoutingConfig,
  AdminUserOverride,
  AuditLogCategory,
  BroadcastBannerConfig,
  DailyEgressBucket,
  DataRetentionPolicy,
  DsarRequestRecord,
  DsarRequestType,
  DsarStatus,
  EgressCategory,
  FeedbackCategory,
  FeedbackSeverity,
  FeedbackStatus,
  LegalProtocolDocument,
  LiveTrafficVisitor,
  MaintenanceModeConfig,
  OnboardingExperienceStatus,
  OperatorRoleAssignment,
  PlatformFeatureFlags,
  UserFeedbackReport,
  UserOnboardingRecord,
} from '../types/admin';

export function getPrimaryOwnerEmail(): string {
  const candidates = [
    process.env.PRIMARY_OWNER_EMAIL,
    process.env.ADMIN_EMAILS,
    process.env.DEVELOPER_EMAILS,
    process.env.DEVELOPER_EMAIL,
  ];
  for (const raw of candidates) {
    if (!raw) continue;
    const first = raw
      .split(',')
      .map((item) => item.trim().toLowerCase())
      .find((item) => item.includes('@'));
    if (first) return first;
  }
  return '';
}

export const ADMIN_PERMISSION_CATALOG: AdminPermissionDefinition[] = [
  {
    key: 'overview.view',
    label: 'Observe Telemetry & Analytics',
    domain: 'Observe',
    riskLevel: 'low',
    description: 'Read Overview pulse, heatmaps, egress budgets, bug reports, and live traffic.',
  },
  {
    key: 'feedback.triage',
    label: 'Triage Bug Reports',
    domain: 'Observe',
    riskLevel: 'low',
    description: 'Update bug report statuses, add triage notes, and resolve user feedback.',
  },
  {
    key: 'users.manage',
    label: 'Manage Users & Quotas',
    domain: 'Control',
    riskLevel: 'high',
    description: 'Override plan tiers, adjust quotas, suspend accounts, verify emails, and revoke sessions.',
  },
  {
    key: 'roles.assign',
    label: 'Distribute Power & Assign Roles',
    domain: 'Control',
    riskLevel: 'high',
    description: 'Assign, modify, or revoke operator roles and fine-grained admin capabilities.',
  },
  {
    key: 'flags.manage',
    label: 'Toggle Feature Flags & Maintenance',
    domain: 'Control',
    riskLevel: 'high',
    description: 'Enable maintenance mode, flip platform feature flags, and publish broadcast banners.',
  },
  {
    key: 'governance.manage',
    label: 'Control API Keys & CMS',
    domain: 'Control',
    riskLevel: 'medium',
    description: 'Revoke Canvas/CMS API keys, modify rate limits, and govern published CMS entries.',
  },
  {
    key: 'compliance.manage',
    label: 'Manage Legal & Privacy Protocols',
    domain: 'Govern',
    riskLevel: 'high',
    description: 'Process GDPR/CCPA/DPDP DSAR requests, update retention windows, and publish legal revisions.',
  },
  {
    key: 'audit.export',
    label: 'Inspect & Export Audit / Compliance Dossiers',
    domain: 'Govern',
    riskLevel: 'medium',
    description: 'View immutable audit streams and export user portability or compliance evidence bundles.',
  },
  {
    key: 'routing.manage',
    label: 'Configure Domains & Subdomain Routing',
    domain: 'Govern',
    riskLevel: 'medium',
    description: 'Modify production root domain settings, subdomain enforcement, and DNS verification.',
  },
];

export const ADMIN_ROLE_DEFINITIONS: AdminRoleDefinition[] = [
  {
    id: 'super_admin',
    label: 'Super Admin (Owner)',
    tierRank: 5,
    summary: 'Unrestricted platform authority including power distribution, kill switches, and legal governance.',
    defaultPermissions: [
      'overview.view',
      'feedback.triage',
      'users.manage',
      'roles.assign',
      'flags.manage',
      'governance.manage',
      'compliance.manage',
      'audit.export',
      'routing.manage',
    ],
    canAssignRoles: true,
    immutableForOwner: true,
  },
  {
    id: 'ops_admin',
    label: 'Operations Admin',
    tierRank: 4,
    summary: 'Day-to-day platform operations: users, feature flags, API governance, triage, and routing. Cannot assign Super Admin.',
    defaultPermissions: [
      'overview.view',
      'feedback.triage',
      'users.manage',
      'flags.manage',
      'governance.manage',
      'audit.export',
      'routing.manage',
    ],
    canAssignRoles: false,
  },
  {
    id: 'compliance_officer',
    label: 'Legal & Privacy Officer',
    tierRank: 3,
    summary: 'Dedicated legal authority for GDPR/CCPA/DPDP DSAR fulfillment, retention rules, legal doc revisions, and audit exports.',
    defaultPermissions: ['overview.view', 'compliance.manage', 'audit.export'],
    canAssignRoles: false,
  },
  {
    id: 'support_moderator',
    label: 'Support & Trust Moderator',
    tierRank: 2,
    summary: 'Triage user bug reports, inspect telemetry, and assist testers without touching destructive security controls.',
    defaultPermissions: ['overview.view', 'feedback.triage'],
    canAssignRoles: false,
  },
  {
    id: 'security_auditor',
    label: 'Read-Only Security Auditor',
    tierRank: 1,
    summary: 'Zero-mutation oversight role for external or internal auditors inspecting heatmaps, compliance posture, and audit trails.',
    defaultPermissions: ['overview.view', 'audit.export'],
    canAssignRoles: false,
  },
];

const ALL_PERMISSION_KEYS = new Set<AdminPermissionKey>(
  ADMIN_PERMISSION_CATALOG.map((p) => p.key)
);

export interface StoredOperatorRoleRecord {
  email: string;
  role: AdminRoleId;
  customGrants: AdminPermissionKey[];
  customRevokes: AdminPermissionKey[];
  notes: string;
  assignedBy: string;
  assignedAt: string;
  updatedAt: string;
}

interface StoredPinCredential {
  salt: string;
  hash: string;
  claimedBy: string;
  claimedAt: string;
}

export interface UserTrafficStats {
  userId: string;
  email?: string;
  totalBytes: number;
  requests: number;
  lastSeenAt: string;
  categoryBytes: Record<EgressCategory, number>;
}

export interface AdminPersistedState {
  pinCredential: StoredPinCredential | null;
  featureFlags: PlatformFeatureFlags;
  maintenanceMode: MaintenanceModeConfig;
  broadcastBanner: BroadcastBannerConfig;
  routingConfig: AdminRoutingConfig;
  grantedAdminEmails: string[];
  operatorRoles: Record<string, StoredOperatorRoleRecord>;
  hourlyHeatmap: number[][]; // 7 days (0=Sun..6=Sat) x 24 hours (UTC)
  retentionPolicy: DataRetentionPolicy;
  legalDocuments: LegalProtocolDocument[];
  dsarRequests: DsarRequestRecord[];
  userOverrides: Record<string, AdminUserOverride>;
  auditLogs: AdminAuditLogEntry[];
  egressDaily: Record<string, DailyEgressBucket>;
  userTraffic: Record<string, UserTrafficStats>;
  userOnboarding: Record<string, UserOnboardingRecord>;
  updatedAt: string;
}

const ADMIN_STORE_DIR = stateDirectory('.jottinglabs-admin');
const ADMIN_STORE_FILE = path.join(ADMIN_STORE_DIR, 'store.json');
const ADMIN_FEEDBACK_FILE = path.join(ADMIN_STORE_DIR, 'feedback.json');
const MAX_STORED_FEEDBACK_REPORTS = 250;
const MAX_LIVE_VISITORS = 200;

let cachedFeedbackReports: UserFeedbackReport[] | null = null;
const liveVisitorsMap = new Map<string, LiveTrafficVisitor>();

// Session signing secret read from process.env with ephemeral random fallback (never hardcoded)
const ADMIN_ELEVATION_SECRET =
  (process.env.ADMIN_SESSION_SECRET || '').trim() || crypto.randomBytes(32).toString('hex');

const ELEVATION_TTL_MS = 30 * 60 * 1000; // 30 minutes
const revokedElevationIds = new Set<string>();

// In-memory brute-force lockout for step-up PIN attempts per admin email
const pinAttemptsMap = new Map<string, { count: number; resetAt: number }>();
const PIN_MAX_ATTEMPTS = 6;
const PIN_WINDOW_MS = 10 * 60 * 1000;

let cachedState: AdminPersistedState | null = null;
let saveDebounceTimer: NodeJS.Timeout | null = null;

function createEmptyCategoryRecord(): Record<EgressCategory, number> {
  return {
    documents: 0,
    authProfile: 0,
    canvasApi: 0,
    codeRunner: 0,
    ai: 0,
    cmsAssets: 0,
    other: 0,
  };
}

function createEmptyHourlyHeatmap(): number[][] {
  return Array.from({ length: 7 }, () => Array.from({ length: 24 }, () => 0));
}

function normalizeHourlyHeatmap(raw: unknown): number[][] {
  const empty = createEmptyHourlyHeatmap();
  if (!Array.isArray(raw) || raw.length !== 7) return empty;
  return empty.map((row, dayIdx) => {
    const srcRow = raw[dayIdx];
    if (!Array.isArray(srcRow)) return row;
    return row.map((_, hourIdx) => {
      const val = Number(srcRow[hourIdx]);
      return Number.isFinite(val) && val > 0 ? Math.round(val) : 0;
    });
  });
}

function getDefaultRetentionPolicy(): DataRetentionPolicy {
  const primaryOwner = getPrimaryOwnerEmail();
  return {
    auditLogRetentionDays: 365,
    visitorTelemetryRetentionDays: 14,
    feedbackScreenshotRetentionDays: 90,
    trashedDocumentRetentionDays: 30,
    anonymizeVisitorIps: true,
    requireReconsentOnPolicyBump: true,
    dpoContactEmail: primaryOwner || 'privacy@jottinglabs.local',
    legalEntityName: 'JottingLabs',
    activeFrameworks: ['GDPR (EU)', 'CCPA/CPRA (US)', 'DPDP Act (India)', 'SOC 2 Audit Trail'],
    updatedAt: new Date().toISOString(),
    updatedBy: 'system',
  };
}

function getDefaultLegalDocuments(): LegalProtocolDocument[] {
  const now = new Date().toISOString();
  const updatedBy = getPrimaryOwnerEmail() || 'system';
  return [
    {
      id: 'doc_privacy',
      slug: 'privacy-policy',
      title: 'Privacy Policy & Data Minimization Notice',
      version: '2.1.0',
      effectiveAt: now,
      mandatoryConsent: true,
      frameworks: ['GDPR Art. 13', 'CCPA/CPRA', 'DPDP Sec. 5'],
      summary: 'Discloses personal data categories, lawful bases, IP minimization, and user erasure/portability rights.',
      updatedBy,
    },
    {
      id: 'doc_terms',
      slug: 'terms-of-service',
      title: 'Terms of Service & Workspace License',
      version: '2.0.0',
      effectiveAt: now,
      mandatoryConsent: true,
      frameworks: ['Global Commercial', 'IT Act'],
      summary: 'Defines account eligibility, user content ownership, service uptime expectations, and termination rules.',
      updatedBy,
    },
    {
      id: 'doc_dpa',
      slug: 'data-processing-agreement',
      title: 'Data Processing Agreement (DPA) & SCCs',
      version: '1.2.0',
      effectiveAt: now,
      mandatoryConsent: false,
      frameworks: ['GDPR Art. 28', 'EU SCCs'],
      summary: 'Contractual safeguards for Team and Developer workspaces storing customer records in JottingLabs.',
      updatedBy,
    },
    {
      id: 'doc_cookies',
      slug: 'cookie-storage-policy',
      title: 'Cookie & Local Browser Storage Policy',
      version: '1.1.0',
      effectiveAt: now,
      mandatoryConsent: true,
      frameworks: ['ePrivacy', 'GDPR'],
      summary: 'Enumerates strictly necessary auth tokens, IndexedDB local vault storage, and zero third-party ad trackers.',
      updatedBy,
    },
    {
      id: 'doc_aup',
      slug: 'acceptable-use-policy',
      title: 'Acceptable Use & Sandbox Abuse Policy',
      version: '1.0.0',
      effectiveAt: now,
      mandatoryConsent: false,
      frameworks: ['Platform Safety', 'Code Runner Sandbox'],
      summary: 'Prohibits malware execution, credential stuffing, and abusive API scraping across Canvas and Code Runner.',
      updatedBy,
    },
    {
      id: 'doc_subprocessors',
      slug: 'subprocessor-registry',
      title: 'Subprocessor & Infrastructure Registry',
      version: '1.0.0',
      effectiveAt: now,
      mandatoryConsent: false,
      frameworks: ['GDPR Art. 28(2)', 'SOC 2'],
      summary: 'Transparent list of infrastructure processors (Supabase Auth/DB, Google Gemini AI, Resend transactional email, Render/Cloud Run).',
      updatedBy,
    },
  ];
}

function getDefaultOperatorRoles(): Record<string, StoredOperatorRoleRecord> {
  const now = new Date().toISOString();
  const primaryOwner = getPrimaryOwnerEmail();
  if (!primaryOwner) return {};
  return {
    [primaryOwner]: {
      email: primaryOwner,
      role: 'super_admin',
      customGrants: [],
      customRevokes: [],
      notes: 'Immutable platform owner and root administrator.',
      assignedBy: 'system',
      assignedAt: now,
      updatedAt: now,
    },
  };
}

function getDefaultState(): AdminPersistedState {
  const primaryOwner = getPrimaryOwnerEmail();
  return {
    pinCredential: null,
    featureFlags: {
      codeRunner: true,
      aiAssistant: true,
      canvasEmbeds: true,
      newSignups: true,
      publicSharing: true,
    },
    maintenanceMode: {
      enabled: false,
      message: 'JottingLabs is undergoing scheduled infrastructure maintenance. We will be back shortly.',
      scheduledWindow: '',
      allowAdmins: true,
    },
    broadcastBanner: {
      enabled: false,
      severity: 'info',
      message: '',
      ctaLabel: '',
      ctaUrl: '',
    },
    routingConfig: {
      productionRootDomain: (process.env.ADMIN_ROOT_DOMAIN || '').trim().toLowerCase(),
      enforceSubdomainRedirect: false,
    },
    grantedAdminEmails: primaryOwner ? [primaryOwner] : [],
    operatorRoles: getDefaultOperatorRoles(),
    hourlyHeatmap: createEmptyHourlyHeatmap(),
    retentionPolicy: getDefaultRetentionPolicy(),
    legalDocuments: getDefaultLegalDocuments(),
    dsarRequests: [],
    userOverrides: {},
    auditLogs: [],
    egressDaily: {},
    userTraffic: {},
    userOnboarding: {},
    updatedAt: new Date().toISOString(),
  };
}

function pruneOldDailyBuckets(buckets: Record<string, DailyEgressBucket>): Record<string, DailyEgressBucket> {
  const cutoff = Date.now() - 35 * 24 * 60 * 60 * 1000;
  const pruned: Record<string, DailyEgressBucket> = {};
  for (const [dateKey, bucket] of Object.entries(buckets || {})) {
    const ts = Date.parse(`${dateKey}T00:00:00Z`);
    if (!Number.isNaN(ts) && ts >= cutoff) {
      pruned[dateKey] = {
        date: dateKey,
        totalBytes: Number(bucket.totalBytes) || 0,
        requests: Number(bucket.requests) || 0,
        categories: {
          ...createEmptyCategoryRecord(),
          ...(bucket.categories || {}),
        },
        activeUserIds: Array.isArray(bucket.activeUserIds) ? bucket.activeUserIds.slice(0, 5000) : [],
      };
    }
  }
  return pruned;
}

export function loadAdminState(): AdminPersistedState {
  if (cachedState) return cachedState;
  const fallback = getDefaultState();
  try {
    if (fs.existsSync(ADMIN_STORE_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(ADMIN_STORE_FILE, 'utf8'));
      cachedState = {
        pinCredential: parsed?.pinCredential?.hash ? parsed.pinCredential : null,
        featureFlags: {
          ...fallback.featureFlags,
          ...(parsed?.featureFlags || {}),
        },
        maintenanceMode: {
          ...fallback.maintenanceMode,
          ...(parsed?.maintenanceMode || {}),
        },
        broadcastBanner: {
          ...fallback.broadcastBanner,
          ...(parsed?.broadcastBanner || {}),
        },
        routingConfig: {
          ...fallback.routingConfig,
          ...(parsed?.routingConfig || {}),
        },
        grantedAdminEmails: Array.isArray(parsed?.grantedAdminEmails)
          ? Array.from(
              new Set([
                ...(getPrimaryOwnerEmail() ? [getPrimaryOwnerEmail()] : []),
                ...parsed.grantedAdminEmails
                  .map((e: unknown) => String(e || '').trim().toLowerCase())
                  .filter(Boolean),
              ])
            )
          : fallback.grantedAdminEmails,
        operatorRoles: (() => {
          const primaryOwner = getPrimaryOwnerEmail();
          const base = getDefaultOperatorRoles();
          const rawRoles =
            parsed?.operatorRoles && typeof parsed.operatorRoles === 'object'
              ? parsed.operatorRoles
              : {};
          for (const [k, v] of Object.entries(rawRoles)) {
            const norm = String(k || '').trim().toLowerCase();
            if (!norm || !v || typeof v !== 'object') continue;
            const rec = v as Partial<StoredOperatorRoleRecord>;
            const validRole = ADMIN_ROLE_DEFINITIONS.some((r) => r.id === rec.role)
              ? (rec.role as AdminRoleId)
              : 'ops_admin';
            const isPrimary = Boolean(primaryOwner && norm === primaryOwner);
            base[norm] = {
              email: norm,
              role: isPrimary ? 'super_admin' : validRole,
              customGrants: Array.isArray(rec.customGrants)
                ? rec.customGrants.filter((p): p is AdminPermissionKey => ALL_PERMISSION_KEYS.has(p as AdminPermissionKey))
                : [],
              customRevokes:
                isPrimary
                  ? []
                  : Array.isArray(rec.customRevokes)
                  ? rec.customRevokes.filter((p): p is AdminPermissionKey => ALL_PERMISSION_KEYS.has(p as AdminPermissionKey))
                  : [],
              notes: typeof rec.notes === 'string' ? rec.notes.slice(0, 400) : '',
              assignedBy: typeof rec.assignedBy === 'string' ? rec.assignedBy : 'system',
              assignedAt: typeof rec.assignedAt === 'string' ? rec.assignedAt : fallback.updatedAt,
              updatedAt: typeof rec.updatedAt === 'string' ? rec.updatedAt : fallback.updatedAt,
            };
          }
          // Backfill any legacy grantedAdminEmails without an explicit role entry
          const grantedList = Array.isArray(parsed?.grantedAdminEmails)
            ? parsed.grantedAdminEmails
            : [];
          for (const rawEmail of grantedList) {
            const norm = String(rawEmail || '').trim().toLowerCase();
            if (norm && !base[norm]) {
              const isPrimary = Boolean(primaryOwner && norm === primaryOwner);
              base[norm] = {
                email: norm,
                role: isPrimary ? 'super_admin' : 'ops_admin',
                customGrants: [],
                customRevokes: [],
                notes: 'Migrated from legacy admin allowlist.',
                assignedBy: 'system',
                assignedAt: fallback.updatedAt,
                updatedAt: fallback.updatedAt,
              };
            }
          }
          return base;
        })(),
        hourlyHeatmap: normalizeHourlyHeatmap(parsed?.hourlyHeatmap),
        retentionPolicy: {
          ...fallback.retentionPolicy,
          ...(parsed?.retentionPolicy && typeof parsed.retentionPolicy === 'object'
            ? parsed.retentionPolicy
            : {}),
        },
        legalDocuments:
          Array.isArray(parsed?.legalDocuments) && parsed.legalDocuments.length > 0
            ? parsed.legalDocuments
            : fallback.legalDocuments,
        dsarRequests: Array.isArray(parsed?.dsarRequests) ? parsed.dsarRequests.slice(0, 500) : [],
        userOverrides:
          parsed?.userOverrides && typeof parsed.userOverrides === 'object'
            ? parsed.userOverrides
            : {},
        auditLogs: Array.isArray(parsed?.auditLogs) ? parsed.auditLogs.slice(0, 2000) : [],
        egressDaily: pruneOldDailyBuckets(parsed?.egressDaily || {}),
        userTraffic:
          parsed?.userTraffic && typeof parsed.userTraffic === 'object'
            ? parsed.userTraffic
            : {},
        userOnboarding:
          parsed?.userOnboarding && typeof parsed.userOnboarding === 'object'
            ? parsed.userOnboarding
            : {},
        updatedAt: typeof parsed?.updatedAt === 'string' ? parsed.updatedAt : fallback.updatedAt,
      };
      return cachedState;
    }
  } catch (err) {
    console.warn('[AdminStore] Failed loading persisted state, initializing defaults:', err);
  }
  cachedState = fallback;
  return cachedState;
}

export function persistAdminStateImmediate(state: AdminPersistedState): void {
  cachedState = {
    ...state,
    auditLogs: state.auditLogs.slice(0, 2000),
    egressDaily: pruneOldDailyBuckets(state.egressDaily),
    updatedAt: new Date().toISOString(),
  };
  try {
    if (!fs.existsSync(ADMIN_STORE_DIR)) {
      fs.mkdirSync(ADMIN_STORE_DIR, { recursive: true, mode: 0o700 });
    }
    const tmpFile = `${ADMIN_STORE_FILE}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify(cachedState, null, 2), { encoding: 'utf8', mode: 0o600 });
    fs.renameSync(tmpFile, ADMIN_STORE_FILE);
  } catch (err) {
    console.warn('[AdminStore] Failed writing state:', err);
  }
}

export function scheduleAdminStatePersist(state: AdminPersistedState): void {
  cachedState = state;
  if (saveDebounceTimer) return;
  saveDebounceTimer = setTimeout(() => {
    saveDebounceTimer = null;
    if (cachedState) {
      persistAdminStateImmediate(cachedState);
    }
  }, 2500);
}

export function appendAdminAuditLog(entry: {
  actorEmail: string;
  action: string;
  category: AuditLogCategory;
  targetType: string;
  targetId: string;
  summary: string;
  metadata?: Record<string, unknown>;
  ipSummary?: string;
}): AdminAuditLogEntry {
  const state = loadAdminState();
  const record: AdminAuditLogEntry = {
    id: `aud_${crypto.randomBytes(6).toString('hex')}`,
    timestamp: new Date().toISOString(),
    actorEmail: entry.actorEmail.trim().toLowerCase(),
    action: entry.action,
    category: entry.category,
    targetType: entry.targetType,
    targetId: entry.targetId,
    summary: entry.summary,
    metadata: entry.metadata,
    ipSummary: entry.ipSummary,
  };
  state.auditLogs = [record, ...state.auditLogs].slice(0, 2000);
  persistAdminStateImmediate(state);
  return record;
}

// ============================================================================
// Step-Up PIN Security (scrypt + env override + first-run claim)
// ============================================================================

export function getStepUpPinStatus(): 'env_configured' | 'claimed' | 'unclaimed' {
  const envPin = (process.env.ADMIN_STEP_UP_PIN || '').trim();
  if (envPin.length >= 4) return 'env_configured';
  const state = loadAdminState();
  if (state.pinCredential?.hash && state.pinCredential?.salt) return 'claimed';
  return 'unclaimed';
}

function deriveScryptHex(pin: string, salt: string): string {
  return crypto.scryptSync(pin, salt, 64).toString('hex');
}

export function claimFirstRunStepUpPin(
  pin: string,
  actorEmail: string
): { ok: true } | { ok: false; error: string; status: number } {
  const currentStatus = getStepUpPinStatus();
  if (currentStatus !== 'unclaimed') {
    return {
      ok: false,
      error:
        currentStatus === 'env_configured'
          ? 'Step-up PIN is managed by server environment configuration.'
          : 'Step-up PIN has already been claimed. Enter your existing PIN to unlock.',
      status: 409,
    };
  }

  const trimmed = String(pin || '').trim();
  if (!/^\d{6,10}$/.test(trimmed)) {
    return {
      ok: false,
      error: 'Step-up PIN must be 6 to 10 numeric digits.',
      status: 400,
    };
  }

  const salt = crypto.randomBytes(16).toString('hex');
  const hash = deriveScryptHex(trimmed, salt);
  const state = loadAdminState();
  state.pinCredential = {
    salt,
    hash,
    claimedBy: actorEmail.trim().toLowerCase(),
    claimedAt: new Date().toISOString(),
  };
  persistAdminStateImmediate(state);
  return { ok: true };
}

export function verifyStepUpPin(
  pin: string,
  actorEmail: string
): { ok: true } | { ok: false; error: string; status: number } {
  const key = actorEmail.trim().toLowerCase();
  const now = Date.now();
  const tracker = pinAttemptsMap.get(key);
  if (tracker && tracker.resetAt > now && tracker.count >= PIN_MAX_ATTEMPTS) {
    const waitMin = Math.ceil((tracker.resetAt - now) / 60000);
    return {
      ok: false,
      error: `Too many invalid PIN attempts. Try again in ${waitMin} minute(s).`,
      status: 429,
    };
  }

  const trimmed = String(pin || '').trim();
  if (!trimmed || trimmed.length > 64) {
    return { ok: false, error: 'Invalid PIN format.', status: 400 };
  }

  const recordFailure = () => {
    const existing = pinAttemptsMap.get(key);
    if (!existing || existing.resetAt <= now) {
      pinAttemptsMap.set(key, { count: 1, resetAt: now + PIN_WINDOW_MS });
    } else {
      existing.count += 1;
      pinAttemptsMap.set(key, existing);
    }
  };

  const envPin = (process.env.ADMIN_STEP_UP_PIN || '').trim();
  if (envPin.length >= 4) {
    // Timing-safe digest comparison against configured env PIN
    const providedDigest = crypto.createHash('sha256').update(trimmed).digest();
    const expectedDigest = crypto.createHash('sha256').update(envPin).digest();
    if (!crypto.timingSafeEqual(providedDigest, expectedDigest)) {
      recordFailure();
      return { ok: false, error: 'Incorrect step-up PIN.', status: 401 };
    }
    pinAttemptsMap.delete(key);
    return { ok: true };
  }

  const state = loadAdminState();
  if (!state.pinCredential?.hash || !state.pinCredential?.salt) {
    return {
      ok: false,
      error: 'No step-up PIN has been configured yet. Complete first-run PIN setup.',
      status: 428,
    };
  }

  const derived = deriveScryptHex(trimmed, state.pinCredential.salt);
  const a = Buffer.from(derived, 'hex');
  const b = Buffer.from(state.pinCredential.hash, 'hex');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    recordFailure();
    return { ok: false, error: 'Incorrect step-up PIN.', status: 401 };
  }

  pinAttemptsMap.delete(key);
  return { ok: true };
}

// ============================================================================
// Short-Lived Signed Operator Elevation Tokens (held in client memory only)
// ============================================================================

export interface AdminElevationPayload {
  jti: string;
  email: string;
  uid: string;
  iat: number;
  exp: number;
}

export function issueAdminElevationToken(email: string, uid: string): {
  token: string;
  expiresAt: string;
} {
  const now = Date.now();
  const exp = now + ELEVATION_TTL_MS;
  const payload: AdminElevationPayload = {
    jti: crypto.randomBytes(12).toString('hex'),
    email: email.trim().toLowerCase(),
    uid,
    iat: now,
    exp,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', ADMIN_ELEVATION_SECRET)
    .update(encoded)
    .digest('base64url');
  return {
    token: `jla_${encoded}.${sig}`,
    expiresAt: new Date(exp).toISOString(),
  };
}

export function verifyAdminElevationToken(
  token: string | undefined | null,
  expectedEmail: string
): AdminElevationPayload | null {
  if (!token || typeof token !== 'string' || !token.startsWith('jla_')) return null;
  const body = token.slice(4);
  const dotIdx = body.lastIndexOf('.');
  if (dotIdx <= 0) return null;
  const encoded = body.slice(0, dotIdx);
  const providedSig = body.slice(dotIdx + 1);
  const expectedSig = crypto
    .createHmac('sha256', ADMIN_ELEVATION_SECRET)
    .update(encoded)
    .digest('base64url');

  const a = Buffer.from(providedSig, 'utf8');
  const b = Buffer.from(expectedSig, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;

  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, 'base64url').toString('utf8')
    ) as AdminElevationPayload;
    if (!parsed?.jti || !parsed?.email || !parsed?.exp) return null;
    if (revokedElevationIds.has(parsed.jti)) return null;
    if (Date.now() > Number(parsed.exp)) return null;
    if (parsed.email.toLowerCase() !== expectedEmail.trim().toLowerCase()) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function revokeAdminElevationToken(token: string | undefined | null): void {
  if (!token || !token.startsWith('jla_')) return;
  const body = token.slice(4);
  const dotIdx = body.lastIndexOf('.');
  if (dotIdx <= 0) return;
  try {
    const parsed = JSON.parse(
      Buffer.from(body.slice(0, dotIdx), 'base64url').toString('utf8')
    ) as AdminElevationPayload;
    if (parsed?.jti) {
      revokedElevationIds.add(parsed.jti);
      if (revokedElevationIds.size > 1000) {
        const first = revokedElevationIds.values().next().value;
        if (first) revokedElevationIds.delete(first);
      }
    }
  } catch {
    // ignore invalid token
  }
}

// ============================================================================
// Live Egress & User Activity Metering
// ============================================================================

export function classifyRequestEgressCategory(pathname: string): EgressCategory {
  const p = String(pathname || '').toLowerCase();
  if (p.startsWith('/api/v1/canvas') || p.startsWith('/api/developer') || p.startsWith('/sdk')) {
    return 'canvasApi';
  }
  if (p.startsWith('/api/cms') || p.startsWith('/api/v1') || p.startsWith('/assets/')) {
    return 'cmsAssets';
  }
  if (p.startsWith('/api/execute') || p.startsWith('/api/code') || p.startsWith('/api/runner')) {
    return 'codeRunner';
  }
  if (p.startsWith('/api/ai') || p.startsWith('/api/gemini') || p.startsWith('/api/chat')) {
    return 'ai';
  }
  if (
    p.startsWith('/api/profile') ||
    p.startsWith('/api/auth') ||
    p.startsWith('/api/legal') ||
    p.startsWith('/api/account')
  ) {
    return 'authProfile';
  }
  if (
    p.startsWith('/api/documents') ||
    p.startsWith('/api/notebooks') ||
    p.startsWith('/api/workspaces') ||
    p.startsWith('/api/shared')
  ) {
    return 'documents';
  }
  return 'other';
}

export function recordEgressSample(sample: {
  bytes: number;
  category: EgressCategory;
  userId?: string | null;
  email?: string | null;
}): void {
  const bytes = Math.max(0, Math.round(sample.bytes || 0));
  const state = loadAdminState();
  const nowDate = new Date();
  const today = nowDate.toISOString().slice(0, 10);

  // Increment 7x24 UTC Day-of-Week x Hour-of-Day activity heatmap matrix
  if (!Array.isArray(state.hourlyHeatmap) || state.hourlyHeatmap.length !== 7) {
    state.hourlyHeatmap = createEmptyHourlyHeatmap();
  }
  const dayIdx = nowDate.getUTCDay();
  const hourIdx = nowDate.getUTCHours();
  state.hourlyHeatmap[dayIdx][hourIdx] = (state.hourlyHeatmap[dayIdx][hourIdx] || 0) + 1;

  let bucket = state.egressDaily[today];
  if (!bucket) {
    bucket = {
      date: today,
      totalBytes: 0,
      requests: 0,
      categories: createEmptyCategoryRecord(),
      activeUserIds: [],
    };
    state.egressDaily[today] = bucket;
  }

  bucket.totalBytes += bytes;
  bucket.requests += 1;
  bucket.categories[sample.category] = (bucket.categories[sample.category] || 0) + bytes;

  const uid = sample.userId?.trim();
  if (uid) {
    if (!bucket.activeUserIds.includes(uid) && bucket.activeUserIds.length < 5000) {
      bucket.activeUserIds.push(uid);
    }
    const existing = state.userTraffic[uid] || {
      userId: uid,
      email: sample.email || undefined,
      totalBytes: 0,
      requests: 0,
      lastSeenAt: nowDate.toISOString(),
      categoryBytes: createEmptyCategoryRecord(),
    };
    existing.totalBytes += bytes;
    existing.requests += 1;
    existing.lastSeenAt = nowDate.toISOString();
    if (sample.email) existing.email = sample.email;
    existing.categoryBytes[sample.category] =
      (existing.categoryBytes[sample.category] || 0) + bytes;
    state.userTraffic[uid] = existing;
  }

  scheduleAdminStatePersist(state);
}

export function getUserOverride(userId: string): AdminUserOverride | null {
  if (!userId) return null;
  const state = loadAdminState();
  return state.userOverrides[userId] || null;
}

export function isGrantedAdminEmail(email?: string | null): boolean {
  if (!email) return false;
  const normalized = email.trim().toLowerCase();
  const state = loadAdminState();
  return state.grantedAdminEmails.includes(normalized);
}

export function listGrantedAdminEmails(): string[] {
  return [...loadAdminState().grantedAdminEmails];
}

export function grantAdminEmail(email: string, role: AdminRoleId = 'ops_admin', actorEmail = 'system'): string[] {
  const normalized = email.trim().toLowerCase();
  const primaryOwner = getPrimaryOwnerEmail();
  const state = loadAdminState();
  if (normalized) {
    if (!state.grantedAdminEmails.includes(normalized)) {
      state.grantedAdminEmails = [...state.grantedAdminEmails, normalized];
    }
    if (!state.operatorRoles[normalized]) {
      const now = new Date().toISOString();
      state.operatorRoles[normalized] = {
        email: normalized,
        role: primaryOwner && normalized === primaryOwner ? 'super_admin' : role,
        customGrants: [],
        customRevokes: [],
        notes: '',
        assignedBy: actorEmail,
        assignedAt: now,
        updatedAt: now,
      };
    }
    persistAdminStateImmediate(state);
  }
  return [...state.grantedAdminEmails];
}

export function revokeAdminEmail(email: string): { ok: boolean; emails: string[]; error?: string } {
  const normalized = email.trim().toLowerCase();
  const primaryOwner = getPrimaryOwnerEmail();
  if (primaryOwner && normalized === primaryOwner) {
    return {
      ok: false,
      emails: listGrantedAdminEmails(),
      error: `Primary owner account ${primaryOwner} cannot be removed from admin controls.`,
    };
  }
  const state = loadAdminState();
  state.grantedAdminEmails = state.grantedAdminEmails.filter((e) => e !== normalized);
  delete state.operatorRoles[normalized];
  persistAdminStateImmediate(state);
  return { ok: true, emails: [...state.grantedAdminEmails] };
}

// ============================================================================
// Power Distribution & Granular RBAC Helpers
// ============================================================================

export function getRoleDefinition(roleId: AdminRoleId): AdminRoleDefinition {
  return ADMIN_ROLE_DEFINITIONS.find((r) => r.id === roleId) || ADMIN_ROLE_DEFINITIONS[ADMIN_ROLE_DEFINITIONS.length - 1];
}

export function computeEffectivePermissions(record: StoredOperatorRoleRecord): AdminPermissionKey[] {
  const primaryOwner = getPrimaryOwnerEmail();
  if (primaryOwner && record.email === primaryOwner) {
    return [...getRoleDefinition('super_admin').defaultPermissions];
  }
  const def = getRoleDefinition(record.role);
  const permSet = new Set<AdminPermissionKey>(def.defaultPermissions);
  for (const grant of record.customGrants || []) {
    if (ALL_PERMISSION_KEYS.has(grant)) permSet.add(grant);
  }
  for (const revoke of record.customRevokes || []) {
    permSet.delete(revoke);
  }
  // Every operator always retains basic overview visibility
  permSet.add('overview.view');
  return Array.from(permSet);
}

export function resolveOperatorRoleAndPermissions(email?: string | null): {
  role: AdminRoleId;
  roleLabel: string;
  tierRank: number;
  permissions: AdminPermissionKey[];
  isPrimaryOwner: boolean;
} {
  const norm = String(email || '').trim().toLowerCase();
  const primaryOwner = getPrimaryOwnerEmail();
  const state = loadAdminState();
  if (primaryOwner && norm === primaryOwner) {
    const def = getRoleDefinition('super_admin');
    return {
      role: 'super_admin',
      roleLabel: def.label,
      tierRank: def.tierRank,
      permissions: [...def.defaultPermissions],
      isPrimaryOwner: true,
    };
  }
  const stored = state.operatorRoles[norm];
  if (stored) {
    const def = getRoleDefinition(stored.role);
    return {
      role: stored.role,
      roleLabel: def.label,
      tierRank: def.tierRank,
      permissions: computeEffectivePermissions(stored),
      isPrimaryOwner: false,
    };
  }
  // Fallback for env-allowlisted admins who haven't been explicitly assigned a delegated role yet
  const envAdminList = (process.env.ADMIN_EMAILS || '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  if (envAdminList.includes(norm)) {
    const def = getRoleDefinition('super_admin');
    return {
      role: 'super_admin',
      roleLabel: def.label,
      tierRank: def.tierRank,
      permissions: [...def.defaultPermissions],
      isPrimaryOwner: false,
    };
  }
  const fallbackDef = getRoleDefinition('ops_admin');
  return {
    role: 'ops_admin',
    roleLabel: fallbackDef.label,
    tierRank: fallbackDef.tierRank,
    permissions: [...fallbackDef.defaultPermissions],
    isPrimaryOwner: false,
  };
}

export function listOperatorRoles(): OperatorRoleAssignment[] {
  const state = loadAdminState();
  const primaryOwner = getPrimaryOwnerEmail();
  const envAdmins = (process.env.ADMIN_EMAILS || '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);

  const allEmails = new Set<string>([
    ...(primaryOwner ? [primaryOwner] : []),
    ...state.grantedAdminEmails,
    ...Object.keys(state.operatorRoles),
    ...envAdmins,
  ]);

  const list: OperatorRoleAssignment[] = [];
  for (const email of allEmails) {
    if (!email) continue;
    const isPrimary = Boolean(primaryOwner && email === primaryOwner);
    const stored = state.operatorRoles[email];
    const now = state.updatedAt || new Date().toISOString();
    const record: StoredOperatorRoleRecord = stored || {
      email,
      role: isPrimary || envAdmins.includes(email) ? 'super_admin' : 'ops_admin',
      customGrants: [],
      customRevokes: [],
      notes: envAdmins.includes(email) && !isPrimary ? 'Configured via ADMIN_EMAILS env var.' : '',
      assignedBy: 'system',
      assignedAt: now,
      updatedAt: now,
    };
    list.push({
      ...record,
      isPrimaryOwner: isPrimary,
      effectivePermissions: computeEffectivePermissions(record),
    });
  }

  return list.sort((a, b) => {
    if (a.isPrimaryOwner !== b.isPrimaryOwner) return a.isPrimaryOwner ? -1 : 1;
    const rankDiff = getRoleDefinition(b.role).tierRank - getRoleDefinition(a.role).tierRank;
    if (rankDiff !== 0) return rankDiff;
    return a.email.localeCompare(b.email);
  });
}

export function upsertOperatorRole(input: {
  email: string;
  role: AdminRoleId;
  customGrants?: AdminPermissionKey[];
  customRevokes?: AdminPermissionKey[];
  notes?: string;
  actorEmail: string;
}): { ok: true; assignment: OperatorRoleAssignment } | { ok: false; error: string } {
  const norm = input.email.trim().toLowerCase();
  const primaryOwner = getPrimaryOwnerEmail();
  const isPrimary = Boolean(primaryOwner && norm === primaryOwner);
  if (!norm || !norm.includes('@')) {
    return { ok: false, error: 'A valid operator email address is required.' };
  }
  if (isPrimary && input.role !== 'super_admin') {
    return {
      ok: false,
      error: `Primary owner ${primaryOwner} is permanently protected as Super Admin.`,
    };
  }
  const state = loadAdminState();
  const prev = state.operatorRoles[norm];
  const now = new Date().toISOString();
  const grants = (input.customGrants || []).filter((p) => ALL_PERMISSION_KEYS.has(p));
  const revokes =
    isPrimary
      ? []
      : (input.customRevokes || []).filter((p) => ALL_PERMISSION_KEYS.has(p) && !grants.includes(p));

  const stored: StoredOperatorRoleRecord = {
    email: norm,
    role: isPrimary ? 'super_admin' : input.role,
    customGrants: Array.from(new Set(grants)),
    customRevokes: Array.from(new Set(revokes)),
    notes: String(input.notes ?? prev?.notes ?? '').trim().slice(0, 400),
    assignedBy: input.actorEmail.trim().toLowerCase(),
    assignedAt: prev?.assignedAt || now,
    updatedAt: now,
  };

  state.operatorRoles[norm] = stored;
  if (!state.grantedAdminEmails.includes(norm)) {
    state.grantedAdminEmails = [...state.grantedAdminEmails, norm];
  }
  persistAdminStateImmediate(state);

  return {
    ok: true,
    assignment: {
      ...stored,
      isPrimaryOwner: isPrimary,
      effectivePermissions: computeEffectivePermissions(stored),
    },
  };
}

// ============================================================================
// Legal Compliance, Retention & DSAR Store Helpers
// ============================================================================

export function maskIpForPrivacy(rawIp: string, forceMask?: boolean): string {
  const cleaned = String(rawIp || 'unknown').trim() || 'unknown';
  const state = loadAdminState();
  const shouldMask = forceMask ?? Boolean(state.retentionPolicy?.anonymizeVisitorIps);
  if (!shouldMask || cleaned === 'unknown' || cleaned === '::1' || cleaned === '127.0.0.1') {
    return cleaned.slice(0, 64);
  }
  // IPv4: mask last octet (GDPR Art. 5(1)(c) IP minimization)
  const ipv4Match = cleaned.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4Match) {
    return `${ipv4Match[1]}.${ipv4Match[2]}.${ipv4Match[3]}.0/24`;
  }
  // IPv6: preserve first 3 hextets only
  if (cleaned.includes(':')) {
    const parts = cleaned.split(':').filter(Boolean);
    return `${parts.slice(0, 3).join(':')}::/48`;
  }
  return cleaned.slice(0, 64);
}

export function updateRetentionPolicy(
  patch: Partial<DataRetentionPolicy>,
  actorEmail: string
): DataRetentionPolicy {
  const state = loadAdminState();
  state.retentionPolicy = {
    ...state.retentionPolicy,
    ...patch,
    updatedAt: new Date().toISOString(),
    updatedBy: actorEmail.trim().toLowerCase(),
  };
  persistAdminStateImmediate(state);
  return state.retentionPolicy;
}

export function bumpLegalDocumentVersion(
  docId: string,
  input: { version?: string; summary?: string; mandatoryConsent?: boolean },
  actorEmail: string
): LegalProtocolDocument | null {
  const state = loadAdminState();
  const idx = state.legalDocuments.findIndex((d) => d.id === docId);
  if (idx === -1) return null;
  const current = state.legalDocuments[idx];
  let nextVersion = (input.version || '').trim();
  if (!nextVersion) {
    const parts = current.version.split('.').map((n) => Number(n));
    if (parts.length === 3 && parts.every((n) => Number.isFinite(n))) {
      nextVersion = `${parts[0]}.${parts[1] + 1}.0`;
    } else {
      nextVersion = `${current.version}.1`;
    }
  }
  const updated: LegalProtocolDocument = {
    ...current,
    version: nextVersion.slice(0, 24),
    summary: input.summary !== undefined ? input.summary.trim().slice(0, 400) : current.summary,
    mandatoryConsent:
      input.mandatoryConsent !== undefined ? input.mandatoryConsent : current.mandatoryConsent,
    effectiveAt: new Date().toISOString(),
    updatedBy: actorEmail.trim().toLowerCase(),
  };
  state.legalDocuments[idx] = updated;
  persistAdminStateImmediate(state);
  return updated;
}

export function createDsarRequest(input: {
  subjectEmail: string;
  subjectUserId?: string | null;
  requestType: DsarRequestType;
  jurisdiction: 'GDPR' | 'CCPA/CPRA' | 'DPDP India' | 'General';
  notes?: string;
  actorEmail: string;
}): DsarRequestRecord {
  const state = loadAdminState();
  const now = new Date();
  const due = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000); // Statutory 30-day SLA
  const record: DsarRequestRecord = {
    id: `dsar_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`,
    subjectEmail: input.subjectEmail.trim().toLowerCase(),
    subjectUserId: input.subjectUserId || null,
    requestType: input.requestType,
    jurisdiction: input.jurisdiction,
    status: 'pending',
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
    dueAt: due.toISOString(),
    requestedBy: input.actorEmail.trim().toLowerCase(),
    assignedTo: input.actorEmail.trim().toLowerCase(),
    notes: String(input.notes || '').trim().slice(0, 600),
    fulfilledAt: null,
    fulfilledBy: null,
  };
  state.dsarRequests = [record, ...state.dsarRequests].slice(0, 500);
  persistAdminStateImmediate(state);
  return record;
}

export function updateDsarRequest(
  id: string,
  patch: { status?: DsarStatus; notes?: string; assignedTo?: string },
  actorEmail: string
): DsarRequestRecord | null {
  const state = loadAdminState();
  const idx = state.dsarRequests.findIndex((r) => r.id === id);
  if (idx === -1) return null;
  const current = state.dsarRequests[idx];
  const now = new Date().toISOString();
  const nextStatus = patch.status ?? current.status;
  const updated: DsarRequestRecord = {
    ...current,
    status: nextStatus,
    notes: patch.notes !== undefined ? patch.notes.trim().slice(0, 600) : current.notes,
    assignedTo: patch.assignedTo !== undefined ? patch.assignedTo.trim().toLowerCase() : current.assignedTo,
    updatedAt: now,
    fulfilledAt:
      nextStatus === 'fulfilled' || nextStatus === 'rejected'
        ? current.fulfilledAt || now
        : null,
    fulfilledBy:
      nextStatus === 'fulfilled' || nextStatus === 'rejected'
        ? actorEmail.trim().toLowerCase()
        : null,
  };
  state.dsarRequests[idx] = updated;
  persistAdminStateImmediate(state);
  return updated;
}

export function loadFeedbackReports(): UserFeedbackReport[] {
  if (cachedFeedbackReports) return cachedFeedbackReports;
  try {
    if (fs.existsSync(ADMIN_FEEDBACK_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(ADMIN_FEEDBACK_FILE, 'utf8'));
      if (Array.isArray(parsed)) {
        cachedFeedbackReports = parsed.slice(0, MAX_STORED_FEEDBACK_REPORTS);
        return cachedFeedbackReports;
      }
    }
  } catch (err) {
    console.warn('[AdminStore] Failed loading feedback reports, starting empty:', err);
  }
  cachedFeedbackReports = [];
  return cachedFeedbackReports;
}

function persistFeedbackReports(reports: UserFeedbackReport[]): void {
  cachedFeedbackReports = reports.slice(0, MAX_STORED_FEEDBACK_REPORTS);
  try {
    if (!fs.existsSync(ADMIN_STORE_DIR)) {
      fs.mkdirSync(ADMIN_STORE_DIR, { recursive: true, mode: 0o700 });
    }
    const tmpFile = `${ADMIN_FEEDBACK_FILE}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify(cachedFeedbackReports, null, 2), {
      encoding: 'utf8',
      mode: 0o600,
    });
    fs.renameSync(tmpFile, ADMIN_FEEDBACK_FILE);
  } catch (err) {
    console.warn('[AdminStore] Failed writing feedback reports:', err);
  }
}

export function createFeedbackReport(input: {
  category: FeedbackCategory;
  severity: FeedbackSeverity;
  title: string;
  description: string;
  stepsToReproduce: string;
  screenshotDataUrl: string | null;
  reporterEmail: string | null;
  reporterName: string | null;
  reporterUserId: string | null;
  pageUrl: string;
  routePath: string;
  viewport: string;
  themeMode: string;
  userAgent: string;
  ipSummary: string;
  consoleErrors: string[];
}): UserFeedbackReport {
  const now = new Date().toISOString();
  const report: UserFeedbackReport = {
    id: `fb_${Date.now().toString(36)}_${crypto.randomBytes(4).toString('hex')}`,
    createdAt: now,
    updatedAt: now,
    status: 'open',
    category: input.category,
    severity: input.severity,
    title: input.title,
    description: input.description,
    stepsToReproduce: input.stepsToReproduce,
    screenshotDataUrl: input.screenshotDataUrl,
    reporterEmail: input.reporterEmail,
    reporterName: input.reporterName,
    reporterUserId: input.reporterUserId,
    pageUrl: input.pageUrl,
    routePath: input.routePath,
    viewport: input.viewport,
    themeMode: input.themeMode,
    userAgent: input.userAgent,
    ipSummary: input.ipSummary,
    consoleErrors: input.consoleErrors.slice(0, 12),
    adminNotes: '',
    resolvedAt: null,
    resolvedBy: null,
  };
  const existing = loadFeedbackReports();
  persistFeedbackReports([report, ...existing]);
  return report;
}

export function updateFeedbackReport(
  id: string,
  patch: { status?: FeedbackStatus; adminNotes?: string },
  actorEmail: string
): UserFeedbackReport | null {
  const reports = [...loadFeedbackReports()];
  const idx = reports.findIndex((r) => r.id === id);
  if (idx === -1) return null;
  const now = new Date().toISOString();
  const current = reports[idx];
  const nextStatus = patch.status ?? current.status;
  const updated: UserFeedbackReport = {
    ...current,
    status: nextStatus,
    adminNotes: patch.adminNotes !== undefined ? patch.adminNotes : current.adminNotes,
    updatedAt: now,
    resolvedAt:
      nextStatus === 'resolved' || nextStatus === 'dismissed'
        ? current.resolvedAt || now
        : null,
    resolvedBy:
      nextStatus === 'resolved' || nextStatus === 'dismissed'
        ? actorEmail
        : null,
  };
  reports[idx] = updated;
  persistFeedbackReports(reports);
  return updated;
}

export function deleteFeedbackReport(id: string): boolean {
  const reports = loadFeedbackReports();
  const next = reports.filter((r) => r.id !== id);
  if (next.length === reports.length) return false;
  persistFeedbackReports(next);
  return true;
}

export function getFeedbackSummaryCounts(): {
  total: number;
  open: number;
  inProgress: number;
  resolved: number;
  dismissed: number;
} {
  const reports = loadFeedbackReports();
  let open = 0;
  let inProgress = 0;
  let resolved = 0;
  let dismissed = 0;
  for (const r of reports) {
    if (r.status === 'open') open += 1;
    else if (r.status === 'in_progress') inProgress += 1;
    else if (r.status === 'resolved') resolved += 1;
    else if (r.status === 'dismissed') dismissed += 1;
  }
  return { total: reports.length, open, inProgress, resolved, dismissed };
}

function summarizeUserAgent(rawUa: string): string {
  const ua = String(rawUa || '').trim();
  if (!ua) return 'Unknown';
  const browser = /Edg\//i.test(ua)
    ? 'Edge'
    : /Chrome\//i.test(ua) && !/Edg\//i.test(ua)
    ? 'Chrome'
    : /Firefox\//i.test(ua)
    ? 'Firefox'
    : /Safari\//i.test(ua) && !/Chrome\//i.test(ua)
    ? 'Safari'
    : 'Client';
  const os = /Mac OS X/i.test(ua)
    ? 'macOS'
    : /Windows/i.test(ua)
    ? 'Windows'
    : /Android/i.test(ua)
    ? 'Android'
    : /iPhone|iPad/i.test(ua)
    ? 'iOS'
    : /Linux/i.test(ua)
    ? 'Linux'
    : 'Web';
  return `${browser} · ${os}`;
}

export function recordLiveTrafficVisitor(sample: {
  ipSummary: string;
  country?: string | null;
  userId?: string | null;
  userEmail?: string | null;
  path: string;
  method: string;
  statusCode: number;
  userAgent?: string;
  bytes: number;
}): void {
  const ip = maskIpForPrivacy((sample.ipSummary || 'unknown').trim() || 'unknown');
  const key = sample.userId ? `u:${sample.userId}` : `ip:${ip}`;
  const now = new Date().toISOString();
  const existing = liveVisitorsMap.get(key);
  if (existing) {
    existing.ipSummary = ip;
    if (sample.country) existing.country = sample.country;
    if (sample.userId) existing.userId = sample.userId;
    if (sample.userEmail) existing.userEmail = sample.userEmail;
    existing.lastPath = sample.path.slice(0, 140);
    existing.lastMethod = sample.method.slice(0, 12);
    existing.lastStatusCode = sample.statusCode;
    if (sample.userAgent) existing.userAgentShort = summarizeUserAgent(sample.userAgent);
    existing.requests += 1;
    existing.bytes += Math.max(0, Math.round(sample.bytes || 0));
    existing.lastSeenAt = now;
    liveVisitorsMap.delete(key);
    liveVisitorsMap.set(key, existing);
  } else {
    liveVisitorsMap.set(key, {
      key,
      ipSummary: ip,
      country: sample.country || null,
      userId: sample.userId || null,
      userEmail: sample.userEmail || null,
      lastPath: sample.path.slice(0, 140),
      lastMethod: sample.method.slice(0, 12),
      lastStatusCode: sample.statusCode,
      userAgentShort: summarizeUserAgent(sample.userAgent || ''),
      requests: 1,
      bytes: Math.max(0, Math.round(sample.bytes || 0)),
      firstSeenAt: now,
      lastSeenAt: now,
    });
    if (liveVisitorsMap.size > MAX_LIVE_VISITORS) {
      const oldestKey = liveVisitorsMap.keys().next().value;
      if (oldestKey) liveVisitorsMap.delete(oldestKey);
    }
  }
}

export function listLiveTrafficVisitors(): LiveTrafficVisitor[] {
  return Array.from(liveVisitorsMap.values()).sort(
    (a, b) => Date.parse(b.lastSeenAt) - Date.parse(a.lastSeenAt)
  );
}

export function recordUserOnboardingProgress(input: {
  userId?: string | null;
  email?: string | null;
  status: OnboardingExperienceStatus;
  stepReached: number;
  totalSteps: number;
}): UserOnboardingRecord | null {
  const normEmail = input.email ? input.email.trim().toLowerCase() : '';
  const key = (input.userId || '').trim() || (normEmail ? `email:${normEmail}` : '');
  if (!key) return null;

  const state = loadAdminState();
  if (!state.userOnboarding || typeof state.userOnboarding !== 'object') {
    state.userOnboarding = {};
  }

  const now = new Date().toISOString();
  const prev = state.userOnboarding[key];
  const totalSteps = Math.max(1, Math.min(20, Math.round(input.totalSteps || 6)));
  const stepReached = Math.max(0, Math.min(totalSteps, Math.round(input.stepReached || 0)));

  // Preserve completed status if a user who already completed onboarding later replays & skips
  const finalStatus: OnboardingExperienceStatus =
    prev?.status === 'completed' && input.status !== 'completed' ? 'completed' : input.status;

  const nextRecord: UserOnboardingRecord = {
    userId: (input.userId || prev?.userId || key).trim(),
    email: normEmail || prev?.email || undefined,
    status: finalStatus,
    stepReached: Math.max(prev?.stepReached || 0, stepReached),
    totalSteps,
    startedAt: prev?.startedAt || now,
    completedAt:
      finalStatus === 'completed'
        ? prev?.completedAt || now
        : prev?.completedAt || null,
    updatedAt: now,
  };

  state.userOnboarding[key] = nextRecord;
  state.updatedAt = now;
  scheduleAdminStatePersist(state);
  return nextRecord;
}

export function resetAdminStoreForTests(): void {
  cachedState = getDefaultState();
  cachedFeedbackReports = [];
  liveVisitorsMap.clear();
  pinAttemptsMap.clear();
  revokedElevationIds.clear();
}
