import { launchSnapshot } from './launchMetrics';
import express, { Express, NextFunction, Request, Response } from 'express';
import dns from 'dns/promises';
import { distributedRateLimit } from "./distributedRateLimit";
import { z } from 'zod';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { CmsEntryStatus, PlanTier } from '../types';
import type {
  ActivityHeatmapPayload,
  AdminBootstrapResponse,
  AdminCompliancePayload,
  AdminEgressAnalyticsPayload,
  AdminFeedbackPayload,
  AdminGovernancePayload,
  AdminLaunchReadinessCheck,
  AdminLaunchReadinessPayload,
  AdminLaunchReadinessTableCheck,
  AdminOverviewPayload,
  AdminPermissionKey,
  AdminRoleId,
  AdminRolesPayload,
  AdminRoutingDetailsPayload,
  AdminUserInspectionPayload,
  AdminUserRecord,
  CalendarHeatmapCell,
  ComplianceControlCheck,
  EgressCategory,
  LegalConsentRecord,
  PlatformRuntimePublicConfig,
} from '../types/admin';
import {
  buildAdminPortalUrl,
  buildConsumerAppUrl,
  detectAdminPortalContext,
  isValidCustomDomain,
  normalizeRootDomainInput,
  stripPortFromHost,
  validateSafeHttpUrl,
} from '../utils/adminRouting';
import {
  ADMIN_PERMISSION_CATALOG,
  ADMIN_ROLE_DEFINITIONS,
  getPrimaryOwnerEmail,
  appendAdminAuditLog,
  bumpLegalDocumentVersion,
  claimFirstRunStepUpPin,
  classifyRequestEgressCategory,
  createDsarRequest,
  createFeedbackReport,
  deleteFeedbackReport,
  getFeedbackSummaryCounts,
  getRoleDefinition,
  getStepUpPinStatus,
  grantAdminEmail,
  issueAdminElevationToken,
  listGrantedAdminEmails,
  listLiveTrafficVisitors,
  listOperatorRoles,
  loadAdminState,
  loadFeedbackReports,
  maskIpForPrivacy,
  persistAdminStateImmediate,
  recordEgressSample,
  recordUserOnboardingProgress,
  recordLiveTrafficVisitor,
  resolveOperatorRoleAndPermissions,
  revokeAdminElevationToken,
  revokeAdminEmail,
  updateDsarRequest,
  updateFeedbackReport,
  updateRetentionPolicy,
  upsertOperatorRole,
  verifyAdminElevationToken,
  verifyStepUpPin,
} from './adminStore';
import { detectSandboxCapabilities } from './processSandbox';
import {
  adminRevokeCanvasKey,
  adminUpdateCanvasKeyRateLimit,
  getCanvasAdminSnapshot,
} from './canvasApiRoutes';
import {
  adminRevokeCmsKey,
  adminUpdateCmsEntryStatus,
  getCmsAdminSnapshot,
} from './cmsRoutes';

export interface AdminAuthRequest extends Request {
  authUser?: { id: string; email?: string };
  authToken?: string;
  cloudPlan?: PlanTier;
}

export interface RegisterAdminRoutesOptions {
  requireAuth: (req: AdminAuthRequest, res: Response, next: NextFunction) => void;
  isAdminAccount: (email?: string | null) => boolean;
  getSupabaseServerClient: (userJwt?: string) => SupabaseClient | null;
  hasSupabaseServiceRole: () => boolean;
}

const SUPABASE_FREE_DB_LIMIT_BYTES = 500 * 1024 * 1024; // 500 MB
const SUPABASE_FREE_EGRESS_LIMIT_BYTES = 5 * 1024 * 1024 * 1024; // 5 GB

const PLAN_DEFAULT_QUOTA_BYTES: Record<PlanTier, number> = {
  free: 0,
  pro: 15 * 1024 * 1024,
  team: 30 * 1024 * 1024,
  developer: 500 * 1024 * 1024,
};

const EGRESS_CATEGORY_LABELS: Record<EgressCategory, string> = {
  documents: 'Documents & Workspaces',
  authProfile: 'Auth & User Profiles',
  canvasApi: 'Canvas Embed API & SDK',
  codeRunner: 'Code Execution Runner',
  ai: 'AI Synthesis & Chat',
  cmsAssets: 'CMS & Static Assets',
  other: 'Other Traffic',
};

function getEffectiveHost(req: Request): string {
  const forwarded = req.headers['x-forwarded-host'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim();
  }
  return String(req.headers.host || 'localhost:3000').trim();
}

function getEffectiveProtocol(req: Request): string {
  const forwardedProto = req.headers['x-forwarded-proto'];
  if (typeof forwardedProto === 'string' && forwardedProto.trim()) {
    return forwardedProto.split(',')[0].trim();
  }
  return req.protocol || 'http';
}

function getClientIpSummary(req: Request): string {
  const xff = req.headers['x-forwarded-for'];
  const raw = typeof xff === 'string' ? xff.split(',')[0].trim() : req.ip || 'unknown';
  return maskIpForPrivacy(raw.slice(0, 64));
}

function buildComplianceChecks(state: ReturnType<typeof loadAdminState>): ComplianceControlCheck[] {
  const pinStatus = getStepUpPinStatus();
  const operators = listOperatorRoles();
  const superAdmins = operators.filter((o) => o.role === 'super_admin');
  const overdueDsars = state.dsarRequests.filter(
    (r) =>
      (r.status === 'pending' || r.status === 'in_review') &&
      Date.parse(r.dueAt) < Date.now()
  );

  return [
    {
      id: 'ip_minimization',
      framework: 'GDPR Art. 5(1)(c)',
      articleRef: 'Data Minimization',
      title: 'Visitor IP Address Anonymization',
      status: state.retentionPolicy.anonymizeVisitorIps ? 'pass' : 'warn',
      detail: state.retentionPolicy.anonymizeVisitorIps
        ? 'Live traffic and audit IP records mask the final IPv4 octet (/24) and truncate IPv6 prefixes (/48).'
        : 'Raw IP logging is currently active. Enable IP anonymization below to minimize personal telemetry.',
    },
    {
      id: 'step_up_mfa',
      framework: 'SOC 2 CC6.1',
      articleRef: 'Privileged Access',
      title: 'Operator Step-Up PIN Verification',
      status: pinStatus !== 'unclaimed' ? 'pass' : 'warn',
      detail:
        pinStatus !== 'unclaimed'
          ? 'Step-up operator PIN with 30-minute memory-only HMAC elevation tokens is enforced on all admin mutations.'
          : 'First-run step-up PIN has not been claimed yet.',
    },
    {
      id: 'audit_trail',
      framework: 'GDPR Art. 30 / SOC 2',
      articleRef: 'Accountability',
      title: 'Immutable Operator Audit Stream',
      status: 'pass',
      detail: `${state.auditLogs.length.toLocaleString()} operator events recorded with ${state.retentionPolicy.auditLogRetentionDays}-day retention policy.`,
    },
    {
      id: 'dsar_sla',
      framework: 'GDPR Art. 12 / CCPA',
      articleRef: '30-Day Statutory SLA',
      title: 'DSAR Processing & Portability Workflow',
      status: overdueDsars.length === 0 ? 'pass' : 'warn',
      detail:
        overdueDsars.length === 0
          ? `0 overdue data subject requests (${state.dsarRequests.filter((r) => r.status === 'pending' || r.status === 'in_review').length} active in queue).`
          : `${overdueDsars.length} data subject request(s) exceeded the 30-day statutory response window.`,
    },
    {
      id: 'dpo_contact',
      framework: 'GDPR Art. 37 / DPDP Sec. 10',
      articleRef: 'Grievance / DPO',
      title: 'Designated Privacy Officer Contact',
      status: state.retentionPolicy.dpoContactEmail.includes('@') ? 'pass' : 'warn',
      detail: state.retentionPolicy.dpoContactEmail.includes('@')
        ? `Privacy & grievance desk routed to ${state.retentionPolicy.dpoContactEmail}.`
        : 'Configure a valid Data Protection Officer / grievance contact email.',
    },
    {
      id: 'separation_of_duties',
      framework: 'SOC 2 CC6.3 / ISO 27001',
      articleRef: 'Least Privilege',
      title: 'Power Distribution & Role Separation',
      status: superAdmins.length <= 3 ? 'pass' : 'warn',
      detail: `${superAdmins.length} Super Admin(s) and ${Math.max(0, operators.length - superAdmins.length)} delegated least-privilege operator(s). ${
        getPrimaryOwnerEmail()
          ? `Primary owner ${getPrimaryOwnerEmail()} is locked.`
          : 'Configure ADMIN_EMAILS to lock a primary owner.'
      }`,
    },
    {
      id: 'legal_versioning',
      framework: 'GDPR Art. 7 / DPDP Sec. 6',
      articleRef: 'Verifiable Consent',
      title: 'Version-Controlled Legal Protocols & Subprocessors',
      status: state.legalDocuments.length >= 4 ? 'pass' : 'warn',
      detail: `${state.legalDocuments.length} published legal agreements tracked with effective timestamps and re-consent policy (${state.retentionPolicy.requireReconsentOnPolicyBump ? 'enabled' : 'optional'}).`,
    },
  ];
}

function normalizePlanTier(raw: unknown, isAdmin: boolean): PlanTier {
  if (raw === 'developer' || raw === 'team' || raw === 'pro' || raw === 'free') {
    return raw;
  }
  return isAdmin ? 'developer' : 'free';
}

function formatDayLabel(isoDate: string): string {
  const parsed = new Date(`${isoDate}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return isoDate;
  return parsed.toLocaleDateString('en-US', { month: 'short', day: '2-digit', timeZone: 'UTC' });
}

function getLastNDates(days: number): string[] {
  const result: string[] = [];
  const now = new Date();
  for (let i = days - 1; i >= 0; i -= 1) {
    const d = new Date(now.getTime() - i * 24 * 60 * 60 * 1000);
    result.push(d.toISOString().slice(0, 10));
  }
  return result;
}

// ============================================================================
// Lightweight Live Egress & User Activity Metering Middleware
// ============================================================================

export function createEgressMeteringMiddleware() {
  return (req: AdminAuthRequest, res: Response, next: NextFunction) => {
    const pathname = req.path || '';
    // Do not inflate consumer egress metrics with admin console polling or health checks
    if (pathname.startsWith('/api/admin') || pathname === '/api/health') {
      return next();
    }

    let measuredBytes = 0;
    const origWrite = res.write.bind(res);
    const origEnd = res.end.bind(res);

    (res as any).write = function (chunk: any, ...rest: any[]) {
      if (chunk) {
        measuredBytes += Buffer.isBuffer(chunk) ? chunk.length : Buffer.byteLength(String(chunk));
      }
      return (origWrite as any)(chunk, ...rest);
    };

    (res as any).end = function (chunk?: any, ...rest: any[]) {
      if (chunk) {
        measuredBytes += Buffer.isBuffer(chunk) ? chunk.length : Buffer.byteLength(String(chunk));
      }
      const headerLen = Number(res.getHeader('content-length') || 0);
      const finalBytes = Math.max(measuredBytes, Number.isFinite(headerLen) ? headerLen : 0);
      const trackAccount = Boolean(req.cloudPlan && req.cloudPlan !== "free");
      if (finalBytes > 0 || pathname.startsWith('/api/')) {
        recordEgressSample({
          bytes: finalBytes,
          category: classifyRequestEgressCategory(pathname),
          userId: trackAccount ? req.authUser?.id || null : null,
          email: trackAccount ? req.authUser?.email || null : null,
        });
      }

      const isStaticNoise =
        pathname.startsWith('/@') ||
        pathname.startsWith('/node_modules') ||
        pathname.startsWith('/src/') ||
        /\.(js|mjs|cjs|css|map|png|jpg|jpeg|webp|svg|ico|woff2?|ttf|eot)$/i.test(pathname);
      if (!isStaticNoise && trackAccount) {
        const countryHeader =
          (req.headers['cf-ipcountry'] as string | undefined) ||
          (req.headers['x-appengine-country'] as string | undefined) ||
          (req.headers['x-vercel-ip-country'] as string | undefined) ||
          null;
        recordLiveTrafficVisitor({
          ipSummary: getClientIpSummary(req),
          country: countryHeader ? String(countryHeader).slice(0, 8).toUpperCase() : null,
          userId: req.authUser?.id || null,
          userEmail: req.authUser?.email || null,
          path: pathname || '/',
          method: req.method || 'GET',
          statusCode: res.statusCode || 200,
          userAgent: String(req.headers['user-agent'] || ''),
          bytes: finalBytes,
        });
      }
      return (origEnd as any)(chunk, ...rest);
    };

    return next();
  };
}

// ============================================================================
// Live User Directory Aggregator (Supabase Auth + DB + Traffic + Overrides)
// ============================================================================

async function aggregateLiveUsers(options: {
  sb: SupabaseClient | null;
  hasServiceRole: boolean;
  isAdminAccount: (email?: string | null) => boolean;
  currentAdmin?: { id: string; email?: string };
}): Promise<{
  users: AdminUserRecord[];
  totalWorkspaces: number;
  totalDocuments: number;
  totalStorageBytes: number;
  sourceMode: 'supabase_live' | 'hybrid_fallback';
}> {
  const { sb, hasServiceRole, isAdminAccount, currentAdmin } = options;
  const state = loadAdminState();
  const canvasSnap = getCanvasAdminSnapshot();

  const keysByOwner = new Map<string, number>();
  for (const k of canvasSnap.keys) {
    if (k.status === 'active') {
      keysByOwner.set(k.ownerId, (keysByOwner.get(k.ownerId) || 0) + 1);
    }
  }

  const userMap = new Map<string, AdminUserRecord>();
  let totalWorkspaces = 0;
  let totalDocuments = 0;
  let totalStorageBytes = 0;
  let sourceMode: 'supabase_live' | 'hybrid_fallback' = 'hybrid_fallback';

  const ensureUser = (id: string, email: string): AdminUserRecord => {
    const existing = userMap.get(id);
    if (existing) {
      if (!existing.email && email) existing.email = email;
      return existing;
    }
    const isAdmin = isAdminAccount(email);
    const primaryOwner = getPrimaryOwnerEmail();
    const isPrimaryOwner = Boolean(primaryOwner && email && email.trim().toLowerCase() === primaryOwner);
    const override = state.userOverrides[id];
    const basePlanTier = normalizePlanTier(undefined, isAdmin);
    const planTier = override?.planTierOverride || basePlanTier;
    const customStorageMb =
      typeof override?.storageQuotaMb === 'number' && override.storageQuotaMb > 0
        ? override.storageQuotaMb
        : null;
    const traffic = state.userTraffic[id];
    const onboardingRec =
      state.userOnboarding?.[id] ||
      (email ? state.userOnboarding?.[`email:${email.toLowerCase()}`] : undefined);
    const record: AdminUserRecord = {
      id,
      email: email || `user-${id.slice(0, 8)}@unknown`,
      fullName: email ? email.split('@')[0] : 'Workspace User',
      avatarUrl: null,
      planTier,
      basePlanTier,
      isAdmin,
      isPrimaryOwner,
      status: override?.suspended ? 'suspended' : 'active',
      suspendedReason: override?.suspendedReason || undefined,
      emailConfirmedAt: null,
      emailVerified: false,
      authProviders: [],
      createdAt: null,
      lastSignInAt: null,
      lastSeenAt: traffic?.lastSeenAt || null,
      workspaceCount: 0,
      documentCount: 0,
      storageBytes: 0,
      storageQuotaBytes: customStorageMb
        ? customStorageMb * 1024 * 1024
        : PLAN_DEFAULT_QUOTA_BYTES[planTier],
      customStorageQuotaMb: customStorageMb,
      apiDailyLimit:
        typeof override?.apiDailyLimit === 'number' && override.apiDailyLimit > 0
          ? override.apiDailyLimit
          : null,
      apiKeyCount: keysByOwner.get(id) || 0,
      egressBytes30d: traffic?.totalBytes || 0,
      requests30d: traffic?.requests || 0,
      adminNotes: override?.adminNotes || '',
      onboardingStatus: onboardingRec?.status || 'not_started',
      onboardingStepReached: onboardingRec?.stepReached || 0,
      onboardingTotalSteps: onboardingRec?.totalSteps || 6,
      onboardingCompletedAt: onboardingRec?.completedAt || null,
      onboardingUpdatedAt: onboardingRec?.updatedAt || null,
    };
    userMap.set(id, record);
    return record;
  };

  if (sb && hasServiceRole) {
    try {
      const authListResp = await sb.auth.admin.listUsers({ page: 1, perPage: 200 });
      const authUsers = authListResp.data?.users || [];
      if (!authListResp.error) {
        sourceMode = 'supabase_live';
        for (const u of authUsers) {
          const rec = ensureUser(u.id, u.email || '');
          rec.fullName =
            String(
              u.user_metadata?.full_name ||
                u.user_metadata?.name ||
                (u.email ? u.email.split('@')[0] : 'Workspace User')
            );
          rec.avatarUrl = u.user_metadata?.avatar_url || null;
          rec.emailConfirmedAt = u.email_confirmed_at || (u as any).confirmed_at || null;
          rec.emailVerified = Boolean(rec.emailConfirmedAt);
          const rawProviders = (u.app_metadata as any)?.providers;
          rec.authProviders = Array.isArray(rawProviders)
            ? rawProviders.map((p: unknown) => String(p))
            : (u.app_metadata as any)?.provider
            ? [String((u.app_metadata as any).provider)]
            : [];
          rec.createdAt = u.created_at || null;
          rec.lastSignInAt = u.last_sign_in_at || null;
          if (!rec.lastSeenAt && u.last_sign_in_at) {
            rec.lastSeenAt = u.last_sign_in_at;
          }
          if ((u as any).banned_until && Date.parse(String((u as any).banned_until)) > Date.now()) {
            rec.status = 'suspended';
          }
        }
      }
    } catch (err) {
      console.warn('[AdminRoutes] Auth admin listUsers fallback:', (err as any)?.message || err);
    }

    // Aggregate workspaces, notebooks, and user_app_state footprints in parallel
    try {
      const [wsResp, docResp, stateResp] = await Promise.all([
        sb.from('workspaces').select('id, user_id').limit(2000),
        sb.from('notebooks').select('id, user_id, title, content, blocks, updated_at, is_trashed').limit(2000),
        sb.from('user_app_state').select('user_id, plan_tier, settings, updated_at').limit(1000),
      ]);

      if (!wsResp.error && Array.isArray(wsResp.data)) {
        for (const ws of wsResp.data as any[]) {
          if (!ws?.user_id) continue;
          const rec = ensureUser(String(ws.user_id), '');
          rec.workspaceCount += 1;
          totalWorkspaces += 1;
        }
      }

      if (!docResp.error && Array.isArray(docResp.data)) {
        for (const doc of docResp.data as any[]) {
          if (!doc?.user_id) continue;
          const rec = ensureUser(String(doc.user_id), '');
          if (!doc.is_trashed) {
            rec.documentCount += 1;
            totalDocuments += 1;
          }
          const rawStr = JSON.stringify(doc.blocks || doc.content || '');
          const bytes = Buffer.byteLength(rawStr, 'utf8');
          rec.storageBytes += bytes;
          totalStorageBytes += bytes;
          if (doc.updated_at && (!rec.lastSeenAt || Date.parse(doc.updated_at) > Date.parse(rec.lastSeenAt))) {
            rec.lastSeenAt = doc.updated_at;
          }
        }
      }

      if (!stateResp.error && Array.isArray(stateResp.data)) {
        for (const row of stateResp.data as any[]) {
          if (!row?.user_id) continue;
          const uid = String(row.user_id);
          const rec = ensureUser(uid, '');
          const rowPlan = row.plan_tier || row.settings?.planTier;
          if (rowPlan === 'free' || rowPlan === 'pro' || rowPlan === 'team' || rowPlan === 'developer') {
            rec.basePlanTier = rowPlan;
            const override = state.userOverrides[uid];
            if (!override?.planTierOverride) {
              rec.planTier = rowPlan;
              if (!rec.customStorageQuotaMb) {
                rec.storageQuotaBytes = PLAN_DEFAULT_QUOTA_BYTES[rowPlan];
              }
            }
          }
          if (row.updated_at && (!rec.lastSeenAt || Date.parse(row.updated_at) > Date.parse(rec.lastSeenAt))) {
            rec.lastSeenAt = row.updated_at;
          }
        }
      }
    } catch (err) {
      console.warn('[AdminRoutes] Supabase footprint aggregation fallback:', (err as any)?.message || err);
    }
  }

  // Merge any users seen in traffic metering or overrides or current admin session
  for (const [uid, traffic] of Object.entries(state.userTraffic)) {
    const rec = ensureUser(uid, traffic.email || '');
    rec.egressBytes30d = traffic.totalBytes;
    rec.requests30d = traffic.requests;
    if (traffic.lastSeenAt && (!rec.lastSeenAt || Date.parse(traffic.lastSeenAt) > Date.parse(rec.lastSeenAt))) {
      rec.lastSeenAt = traffic.lastSeenAt;
    }
  }

  for (const [uid] of Object.entries(state.userOverrides)) {
    ensureUser(uid, '');
  }

  if (currentAdmin?.id) {
    const rec = ensureUser(currentAdmin.id, currentAdmin.email || '');
    rec.lastSeenAt = new Date().toISOString();
  }

  // Reconcile onboarding progress records onto matched users (by userId or normalized email)
  const onboardingEntries = Object.values(state.userOnboarding || {});
  const onboardingByEmail = new Map<string, (typeof onboardingEntries)[number]>();
  for (const ob of onboardingEntries) {
    if (ob.email) onboardingByEmail.set(ob.email.toLowerCase(), ob);
  }
  for (const u of userMap.values()) {
    const matched =
      state.userOnboarding?.[u.id] ||
      (u.email ? onboardingByEmail.get(u.email.toLowerCase()) : undefined);
    if (matched) {
      u.onboardingStatus = matched.status;
      u.onboardingStepReached = matched.stepReached;
      u.onboardingTotalSteps = matched.totalSteps;
      u.onboardingCompletedAt = matched.completedAt;
      u.onboardingUpdatedAt = matched.updatedAt;
    }
  }

  const users = Array.from(userMap.values()).sort((a, b) => {
    const aTime = Date.parse(a.lastSeenAt || a.lastSignInAt || a.createdAt || '') || 0;
    const bTime = Date.parse(b.lastSeenAt || b.lastSignInAt || b.createdAt || '') || 0;
    return bTime - aTime;
  });

  return {
    users,
    totalWorkspaces,
    totalDocuments,
    totalStorageBytes,
    sourceMode,
  };
}

// ============================================================================
// Validation Schemas
// ============================================================================

const pinBodySchema = z.object({
  pin: z.string().trim().min(4).max(32),
});

const userControlsPatchSchema = z.object({
  planTierOverride: z.enum(['free', 'pro', 'team', 'developer']).nullable().optional(),
  storageQuotaMb: z.number().min(1).max(10240).nullable().optional(),
  apiDailyLimit: z.number().int().min(10).max(500000).nullable().optional(),
  suspended: z.boolean().optional(),
  suspendedReason: z.string().max(240).optional(),
  adminNotes: z.string().max(1000).optional(),
});

const userCredentialsPatchSchema = z
  .object({
    newEmail: z.string().trim().email().max(254).optional(),
    markEmailVerified: z.boolean().optional(),
    newPassword: z.string().min(8, 'Password must be at least 8 characters.').max(128).optional(),
  })
  .refine((v) => Boolean(v.newEmail || v.newPassword), {
    message: 'Provide a new email address and/or a new password.',
  });

const userAdminRoleSchema = z.object({
  grantAdmin: z.boolean(),
  email: z.string().trim().email().max(254),
});

const platformControlsPatchSchema = z.object({
  featureFlags: z
    .object({
      codeRunner: z.boolean().optional(),
      aiAssistant: z.boolean().optional(),
      canvasEmbeds: z.boolean().optional(),
      newSignups: z.boolean().optional(),
      publicSharing: z.boolean().optional(),
    })
    .optional(),
  maintenanceMode: z
    .object({
      enabled: z.boolean().optional(),
      message: z.string().max(400).optional(),
      scheduledWindow: z.string().max(120).optional(),
      allowAdmins: z.boolean().optional(),
    })
    .optional(),
  broadcastBanner: z
    .object({
      enabled: z.boolean().optional(),
      severity: z.enum(['info', 'warning', 'incident']).optional(),
      message: z.string().max(320).optional(),
      ctaLabel: z.string().max(60).optional(),
      ctaUrl: z.string().max(300).optional(),
    })
    .optional(),
});

const routingPatchSchema = z.object({
  productionRootDomain: z.string().max(120).optional(),
  enforceSubdomainRedirect: z.boolean().optional(),
});

const keyLimitPatchSchema = z.object({
  customDailyLimit: z.number().int().min(10).max(500000).nullable(),
});

const cmsStatusPatchSchema = z.object({
  status: z.enum(['draft', 'published', 'archived']),
});

const SAFE_IMAGE_DATA_URL_RE = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;

const feedbackSubmitSchema = z.object({
  category: z.enum(['bug', 'ui', 'performance', 'feature', 'other']).default('bug'),
  severity: z.enum(['low', 'medium', 'high', 'critical']).default('medium'),
  title: z.string().trim().min(2, 'Please add a short title.').max(160),
  description: z.string().trim().min(3, 'Please describe the issue or feedback.').max(4000),
  stepsToReproduce: z.string().trim().max(4000).optional().default(''),
  reporterEmail: z.string().trim().email().max(160).optional().or(z.literal('')),
  reporterName: z.string().trim().max(120).optional().default(''),
  screenshotDataUrl: z
    .string()
    .max(3_500_000, 'Screenshot image is too large (max ~2.5 MB).')
    .refine((v) => !v || SAFE_IMAGE_DATA_URL_RE.test(v), 'Screenshot must be a valid PNG, JPEG, or WebP image.')
    .nullable()
    .optional(),
  pageUrl: z.string().trim().max(500).optional().default(''),
  routePath: z.string().trim().max(240).optional().default(''),
  viewport: z.string().trim().max(64).optional().default(''),
  themeMode: z.string().trim().max(32).optional().default(''),
  consoleErrors: z.array(z.string().max(400)).max(12).optional().default([]),
});

const feedbackPatchSchema = z.object({
  status: z.enum(['open', 'in_progress', 'resolved', 'dismissed']).optional(),
  adminNotes: z.string().max(2000).optional(),
});

function escapeHtmlBasic(str: string): string {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

async function notifyAdminsOfFeedbackReport(report: {
  id: string;
  title: string;
  category: string;
  severity: string;
  description: string;
  stepsToReproduce: string;
  reporterEmail: string | null;
  reporterName: string | null;
  routePath: string;
  ipSummary: string;
  hasScreenshot: boolean;
}): Promise<void> {
  const apiKey = (process.env.RESEND_API_KEY || '').trim();
  if (!apiKey) return;
  const fromEmail =
    (process.env.NOTIFICATION_FROM_EMAIL || '').trim() || 'JottingLabs <onboarding@resend.dev>';
  const envAdmins = (process.env.ADMIN_EMAILS || '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  const recipients = Array.from(new Set([...envAdmins, ...listGrantedAdminEmails()])).filter((e) =>
    e.includes('@')
  );
  if (recipients.length === 0) return;

  const subject = `[JottingLabs ${report.severity.toUpperCase()} ${report.category}] ${report.title.slice(0, 80)}`;
  const html = `
    <div style="font-family:system-ui,sans-serif;max-width:600px;margin:0 auto;color:#0f172a;">
      <h2 style="margin:0 0 8px;">New User ${escapeHtmlBasic(report.category.toUpperCase())} Report</h2>
      <p style="margin:0 0 12px;color:#475569;font-size:13px;">
        <strong>ID:</strong> ${escapeHtmlBasic(report.id)} &nbsp;·&nbsp;
        <strong>Severity:</strong> ${escapeHtmlBasic(report.severity.toUpperCase())} &nbsp;·&nbsp;
        <strong>Screenshot:</strong> ${report.hasScreenshot ? 'Attached in Admin Console' : 'None'}
      </p>
      <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;padding:14px;margin-bottom:12px;">
        <div style="font-weight:700;margin-bottom:6px;">${escapeHtmlBasic(report.title)}</div>
        <p style="margin:0 0 10px;white-space:pre-wrap;font-size:14px;">${escapeHtmlBasic(report.description)}</p>
        ${
          report.stepsToReproduce
            ? `<div style="font-size:12px;font-weight:700;margin:8px 0 4px;color:#334155;">How they faced it / Steps to reproduce:</div>
               <p style="margin:0;white-space:pre-wrap;font-size:13px;color:#334155;">${escapeHtmlBasic(report.stepsToReproduce)}</p>`
            : ''
        }
      </div>
      <p style="font-size:12px;color:#64748b;margin:0;">
        Reporter: ${escapeHtmlBasic(report.reporterName || 'Anonymous')} (${escapeHtmlBasic(report.reporterEmail || 'No email')}) · Route: ${escapeHtmlBasic(report.routePath || '/')} · IP: ${escapeHtmlBasic(report.ipSummary)}
      </p>
      <p style="font-size:12px;color:#4f46e5;margin-top:12px;">Open your JottingLabs Admin Console (/admin → Bug Reports &amp; Traffic) to view the full screenshot and triage this report.</p>
    </div>
  `;

  try {
    await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: fromEmail,
        to: recipients.slice(0, 5),
        subject,
        html,
      }),
    });
  } catch (err) {
    console.warn('[Feedback] Optional Resend alert failed:', err);
  }
}

// ============================================================================
// Route Registration
// ============================================================================

export function registerAdminRoutes(app: Express, options: RegisterAdminRoutesOptions): void {
  const { requireAuth, isAdminAccount, getSupabaseServerClient, hasSupabaseServiceRole } = options;

  const pinRateLimiter = distributedRateLimit("adminRoutes:pinRateLimiter", {
    windowMs: 10 * 60 * 1000,
    max: 15,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many PIN verification attempts. Please wait a few minutes.' },
  });

  // 1. Public Platform Runtime Controls (consumed by the main app on load)
  app.get('/api/platform/runtime', (req, res) => {
    const state = loadAdminState();
    const detectedHost = getEffectiveHost(req);
    const protocol = getEffectiveProtocol(req);
    const currentOrigin = `${protocol}://${detectedHost}`;
    const ctx = detectAdminPortalContext(detectedHost, req.path);
    const adminUrl = buildAdminPortalUrl({
      currentOrigin,
      currentHostname: detectedHost,
      configuredRootDomain: state.routingConfig.productionRootDomain,
    });
    const appUrl = buildConsumerAppUrl({
      currentOrigin,
      currentHostname: detectedHost,
      configuredRootDomain: state.routingConfig.productionRootDomain,
    });

    const payload: PlatformRuntimePublicConfig = {
      featureFlags: state.featureFlags,
      maintenanceMode: state.maintenanceMode,
      broadcastBanner: state.broadcastBanner,
      routingConfig: state.routingConfig,
      hostInfo: {
        detectedHost,
        isAdminSubdomain: ctx.mode === 'subdomain',
        isCustomDomain: ctx.isCustomDomain,
        suggestedAdminUrl: adminUrl.url,
        suggestedAppUrl: appUrl.url,
      },
      updatedAt: state.updatedAt,
    };

    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).json(payload);
  });

  // 1B. Public Bug Report & User Feedback Intake (Ctrl+Shift+Alt+R screenshot reporter)
  const feedbackRateLimiter = distributedRateLimit("adminRoutes:feedbackRateLimiter", {
    windowMs: 15 * 60 * 1000,
    max: 12,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many feedback submissions in a short time. Please try again in a few minutes.' },
  });

  const onboardingTelemetrySchema = z.object({
    status: z.enum(['in_progress', 'completed', 'skipped']),
    stepReached: z.number().int().min(0).max(20),
    totalSteps: z.number().int().min(1).max(20).optional(),
    userId: z.string().trim().max(128).optional(),
    userEmail: z.string().trim().email().max(254).optional(),
  });

  app.post('/api/telemetry/onboarding', feedbackRateLimiter, async (req: AdminAuthRequest, res) => {
    const parsed = onboardingTelemetrySchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid onboarding telemetry payload.' });
    }

    let verifiedUserId: string | null = null;
    let verifiedEmail: string | null = null;
    try {
      const authHeader = String(req.headers.authorization || '');
      if (authHeader.startsWith('Bearer ')) {
        const jwt = authHeader.slice(7).trim();
        const sb = getSupabaseServerClient(jwt);
        if (sb && jwt) {
          const { data } = await sb.auth.getUser(jwt);
          if (data?.user) {
            verifiedUserId = data.user.id;
            verifiedEmail = data.user.email || null;
          }
        }
      }
    } catch {
      // Allow anonymous/local fallback attribution if token unavailable
    }

    const d = parsed.data;
    const saved = recordUserOnboardingProgress({
      userId: verifiedUserId || d.userId || null,
      email: verifiedEmail || d.userEmail || null,
      status: d.status,
      stepReached: d.stepReached,
      totalSteps: d.totalSteps || 6,
    });

    return res.status(200).json({ ok: true, recorded: Boolean(saved) });
  });

  app.post('/api/feedback/report', feedbackRateLimiter, async (req: AdminAuthRequest, res) => {
    const parsed = feedbackSubmitSchema.safeParse(req.body);
    if (!parsed.success) {
      const firstErr = parsed.error.issues[0]?.message || 'Invalid bug report payload.';
      return res.status(400).json({ error: firstErr });
    }

    // Optional Bearer auth verification so signed-in users are reliably identified without blocking guest testers
    let verifiedUserId: string | null = null;
    let verifiedEmail: string | null = null;
    let verifiedName: string | null = null;
    try {
      const authHeader = String(req.headers.authorization || '');
      if (authHeader.startsWith('Bearer ')) {
        const jwt = authHeader.slice(7).trim();
        const sb = getSupabaseServerClient(jwt);
        if (sb && jwt) {
          const { data } = await sb.auth.getUser(jwt);
          if (data?.user) {
            verifiedUserId = data.user.id;
            verifiedEmail = data.user.email || null;
            verifiedName =
              (data.user.user_metadata?.full_name as string | undefined) ||
              (data.user.user_metadata?.name as string | undefined) ||
              null;
          }
        }
      }
    } catch {
      // Proceed as unauthenticated tester if token could not be verified
    }

    const d = parsed.data;
    const saved = createFeedbackReport({
      category: d.category,
      severity: d.severity,
      title: d.title,
      description: d.description,
      stepsToReproduce: d.stepsToReproduce || '',
      screenshotDataUrl: d.screenshotDataUrl || null,
      reporterEmail: verifiedEmail || (d.reporterEmail ? d.reporterEmail.toLowerCase() : null),
      reporterName: verifiedName || (d.reporterName || null),
      reporterUserId: verifiedUserId,
      pageUrl: d.pageUrl || '',
      routePath: d.routePath || '/',
      viewport: d.viewport || '',
      themeMode: d.themeMode || 'unknown',
      userAgent: String(req.headers['user-agent'] || '').slice(0, 240),
      ipSummary: getClientIpSummary(req),
      consoleErrors: d.consoleErrors || [],
    });

    // Fire-and-forget email notification if RESEND_API_KEY is configured
    notifyAdminsOfFeedbackReport({
      id: saved.id,
      title: saved.title,
      category: saved.category,
      severity: saved.severity,
      description: saved.description,
      stepsToReproduce: saved.stepsToReproduce,
      reporterEmail: saved.reporterEmail,
      reporterName: saved.reporterName,
      routePath: saved.routePath,
      ipSummary: saved.ipSummary,
      hasScreenshot: Boolean(saved.screenshotDataUrl),
    }).catch(() => {});

    return res.status(201).json({
      ok: true,
      id: saved.id,
      createdAt: saved.createdAt,
    });
  });

  // 2. Admin Router (All routes strictly require verified Supabase Bearer auth + allowlisted admin email)
  const adminRouter = express.Router();

  adminRouter.use((_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    next();
  });

  const requireAllowlistedAdmin = (req: AdminAuthRequest, res: Response, next: NextFunction) => {
    const email = req.authUser?.email;
    if (!email || !isAdminAccount(email)) {
      return res.status(403).json({
        error: 'Access denied. This account is not on the JottingLabs administrator allowlist.',
      });
    }
    return next();
  };

  const requireElevatedAdmin = (req: AdminAuthRequest, res: Response, next: NextFunction) => {
    const email = req.authUser?.email || '';
    const elevationHeader = String(req.headers['x-admin-elevation'] || '').trim();
    const verified = verifyAdminElevationToken(elevationHeader, email);
    if (!verified) {
      return res.status(428).json({
        error: 'Step-up operator PIN verification is required to perform admin operations.',
        code: 'ADMIN_PIN_REQUIRED',
      });
    }
    return next();
  };

  const requirePermission = (permission: AdminPermissionKey) => {
    return (req: AdminAuthRequest, res: Response, next: NextFunction) => {
      const email = req.authUser?.email || '';
      const resolved = resolveOperatorRoleAndPermissions(email);
      if (!resolved.permissions.includes(permission)) {
        return res.status(403).json({
          error: `Insufficient operator privileges. Role "${resolved.roleLabel}" does not hold the "${permission}" permission.`,
          code: 'ADMIN_PERMISSION_DENIED',
          requiredPermission: permission,
        });
      }
      return next();
    };
  };

  // Bootstrap endpoint: checks identity + PIN status + role + host context without requiring elevation yet
  adminRouter.get('/bootstrap', requireAuth, (req: AdminAuthRequest, res) => {
    const email = req.authUser?.email || null;
    const userId = req.authUser?.id || null;
    const allowlisted = Boolean(email && isAdminAccount(email));
    const state = loadAdminState();
    const detectedHost = getEffectiveHost(req);
    const ctx = detectAdminPortalContext(detectedHost, req.path);

    let pinElevated = false;
    let elevationExpiresAt: string | null = null;
    let operatorRole: AdminRoleId | undefined;
    let operatorRoleLabel: string | undefined;
    let operatorPermissions: AdminPermissionKey[] | undefined;

    if (allowlisted && email) {
      const resolved = resolveOperatorRoleAndPermissions(email);
      operatorRole = resolved.role;
      operatorRoleLabel = resolved.roleLabel;
      operatorPermissions = resolved.permissions;

      const elevationHeader = String(req.headers['x-admin-elevation'] || '').trim();
      const verified = verifyAdminElevationToken(elevationHeader, email);
      if (verified) {
        pinElevated = true;
        elevationExpiresAt = new Date(verified.exp).toISOString();
      }
    }

    const payload: AdminBootstrapResponse = {
      authenticated: Boolean(userId),
      email,
      userId,
      isAllowlistedAdmin: allowlisted,
      operatorRole,
      operatorRoleLabel,
      operatorPermissions,
      pinStatus: allowlisted ? getStepUpPinStatus() : 'claimed',
      pinElevated,
      elevationExpiresAt,
      hostContext: {
        detectedHost,
        isAdminSubdomain: ctx.mode === 'subdomain',
        isCustomDomain: ctx.isCustomDomain,
        productionRootDomain: state.routingConfig.productionRootDomain,
        enforceSubdomainRedirect: state.routingConfig.enforceSubdomainRedirect,
      },
      supabaseAdminConnected: hasSupabaseServiceRole(),
    };

    return res.status(200).json(payload);
  });

  // One-time First-Run PIN Claim (locked once claimed or if ADMIN_STEP_UP_PIN env var is set)
  adminRouter.post(
    '/pin/claim',
    pinRateLimiter,
    requireAuth,
    requireAllowlistedAdmin,
    (req: AdminAuthRequest, res) => {
      const parsed = pinBodySchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: 'Enter a valid 6 to 10 digit numeric PIN.' });
      }
      const actorEmail = req.authUser!.email!;
      const result = claimFirstRunStepUpPin(parsed.data.pin, actorEmail);
      if (result.ok === false) {
        return res.status(result.status).json({ error: result.error });
      }
      const elevation = issueAdminElevationToken(actorEmail, req.authUser!.id);
      appendAdminAuditLog({
        actorEmail,
        action: 'admin.pin_claimed',
        category: 'security',
        targetType: 'admin_console',
        targetId: 'step_up_pin',
        summary: 'Claimed first-run operator step-up PIN and unlocked console.',
        ipSummary: getClientIpSummary(req),
      });
      return res.status(201).json({
        elevationToken: elevation.token,
        expiresAt: elevation.expiresAt,
        pinStatus: getStepUpPinStatus(),
      });
    }
  );

  // Verify Step-Up PIN and issue short-lived elevation token
  adminRouter.post(
    '/pin/verify',
    pinRateLimiter,
    requireAuth,
    requireAllowlistedAdmin,
    (req: AdminAuthRequest, res) => {
      const parsed = pinBodySchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: 'Enter a valid PIN.' });
      }
      const actorEmail = req.authUser!.email!;
      const result = verifyStepUpPin(parsed.data.pin, actorEmail);
      if (result.ok === false) {
        appendAdminAuditLog({
          actorEmail,
          action: 'admin.pin_failed',
          category: 'auth',
          targetType: 'admin_console',
          targetId: 'step_up_pin',
          summary: 'Failed step-up PIN verification attempt.',
          ipSummary: getClientIpSummary(req),
        });
        return res.status(result.status).json({ error: result.error });
      }

      const elevation = issueAdminElevationToken(actorEmail, req.authUser!.id);
      appendAdminAuditLog({
        actorEmail,
        action: 'admin.session_unlocked',
        category: 'auth',
        targetType: 'admin_console',
        targetId: 'elevation_session',
        summary: 'Unlocked privileged Admin Operations Console session via step-up PIN.',
        ipSummary: getClientIpSummary(req),
      });
      return res.status(200).json({
        elevationToken: elevation.token,
        expiresAt: elevation.expiresAt,
        pinStatus: getStepUpPinStatus(),
      });
    }
  );

  // Lock Console (revoke current elevation token)
  adminRouter.post(
    '/pin/lock',
    requireAuth,
    requireAllowlistedAdmin,
    (req: AdminAuthRequest, res) => {
      const elevationHeader = String(req.headers['x-admin-elevation'] || '').trim();
      revokeAdminElevationToken(elevationHeader);
      appendAdminAuditLog({
        actorEmail: req.authUser!.email!,
        action: 'admin.session_locked',
        category: 'auth',
        targetType: 'admin_console',
        targetId: 'elevation_session',
        summary: 'Manually locked Admin Operations Console session.',
        ipSummary: getClientIpSummary(req),
      });
      return res.status(200).json({ locked: true });
    }
  );

  // All routes below require full allowlisted admin + verified step-up PIN elevation
  const elevated = [requireAuth, requireAllowlistedAdmin, requireElevatedAdmin] as const;

  // 3. Overview & Live Pulse
  adminRouter.get('/overview', ...elevated, async (req: AdminAuthRequest, res) => {
    try {
      const sb = getSupabaseServerClient(req.authToken);
      const state = loadAdminState();
      const aggregated = await aggregateLiveUsers({
        sb,
        hasServiceRole: hasSupabaseServiceRole(),
        isAdminAccount,
        currentAdmin: req.authUser,
      });

      const nowMs = Date.now();
      const dayMs = 24 * 60 * 60 * 1000;
      const activeUsers24h = aggregated.users.filter(
        (u) => u.lastSeenAt && nowMs - Date.parse(u.lastSeenAt) <= dayMs
      ).length;
      const activeUsers7d = aggregated.users.filter(
        (u) => u.lastSeenAt && nowMs - Date.parse(u.lastSeenAt) <= 7 * dayMs
      ).length;
      const activeUsers30d = aggregated.users.filter(
        (u) => u.lastSeenAt && nowMs - Date.parse(u.lastSeenAt) <= 30 * dayMs
      ).length;

      const dates14 = getLastNDates(14);
      const dates30 = getLastNDates(30);
      const dates35 = getLastNDates(35);

      let egressBytes30d = 0;
      let totalRequests30d = 0;
      const subsystemTotals: Record<EgressCategory, number> = {
        documents: 0,
        authProfile: 0,
        canvasApi: 0,
        codeRunner: 0,
        ai: 0,
        cmsAssets: 0,
        other: 0,
      };
      for (const d of dates30) {
        const b = state.egressDaily[d];
        if (b) {
          egressBytes30d += b.totalBytes;
          totalRequests30d += b.requests;
          for (const key of Object.keys(subsystemTotals) as EgressCategory[]) {
            subsystemTotals[key] += b.categories?.[key] || 0;
          }
        }
      }

      const dailySeries = dates14.map((date) => {
        const b = state.egressDaily[date];
        const egressBytes = b?.totalBytes || 0;
        return {
          date,
          label: formatDayLabel(date),
          activeUsers: b?.activeUserIds?.length || 0,
          requests: b?.requests || 0,
          egressBytes,
          egressMb: Number((egressBytes / (1024 * 1024)).toFixed(3)),
        };
      });

      // Build 7x24 Activity Heatmap combining live HTTP hourly matrix + real audit/feedback timestamps
      const dayLabels = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
      const matrix = Array.from({ length: 7 }, (_, dIdx) =>
        Array.from({ length: 24 }, (_, hIdx) => Number(state.hourlyHeatmap?.[dIdx]?.[hIdx] || 0))
      );
      for (const log of state.auditLogs.slice(0, 400)) {
        const dt = new Date(log.timestamp);
        if (!Number.isNaN(dt.getTime())) {
          matrix[dt.getUTCDay()][dt.getUTCHours()] += 1;
        }
      }
      for (const fb of loadFeedbackReports().slice(0, 200)) {
        const dt = new Date(fb.createdAt);
        if (!Number.isNaN(dt.getTime())) {
          matrix[dt.getUTCDay()][dt.getUTCHours()] += 1;
        }
      }
      let maxCell = 0;
      let totalHeatmapEvents = 0;
      let peakDayIdx = 0;
      let peakHourIdx = 0;
      for (let d = 0; d < 7; d += 1) {
        for (let h = 0; h < 24; h += 1) {
          const v = matrix[d][h];
          totalHeatmapEvents += v;
          if (v > maxCell) {
            maxCell = v;
            peakDayIdx = d;
            peakHourIdx = h;
          }
        }
      }
      const activityHeatmap: ActivityHeatmapPayload = {
        days: dayLabels,
        matrix,
        maxCell,
        totalEvents: totalHeatmapEvents,
        peakDayLabel: maxCell > 0 ? dayLabels[peakDayIdx] : '—',
        peakHourLabel: maxCell > 0 ? `${String(peakHourIdx).padStart(2, '0')}:00 UTC` : '—',
      };

      // Build 35-Day Calendar Traffic Intensity Heatmap
      const rawCalendar = dates35.map((date) => {
        const b = state.egressDaily[date];
        return {
          date,
          label: formatDayLabel(date),
          requests: b?.requests || 0,
          egressBytes: b?.totalBytes || 0,
          activeUsers: b?.activeUserIds?.length || 0,
        };
      });
      const maxDailyReq = Math.max(1, ...rawCalendar.map((c) => c.requests));
      const calendarHeatmap: CalendarHeatmapCell[] = rawCalendar.map((c) => {
        const ratio = c.requests / maxDailyReq;
        const level: 0 | 1 | 2 | 3 | 4 =
          c.requests <= 0
            ? 0
            : ratio < 0.25
            ? 1
            : ratio < 0.5
            ? 2
            : ratio < 0.78
            ? 3
            : 4;
        return { ...c, level };
      });

      // Plan Tier Distribution
      const planLabels: Record<PlanTier, string> = {
        free: 'Free',
        pro: 'Pro',
        team: 'Team',
        developer: 'Developer',
      };
      const planMap: Record<PlanTier, { count: number; storageBytes: number }> = {
        free: { count: 0, storageBytes: 0 },
        pro: { count: 0, storageBytes: 0 },
        team: { count: 0, storageBytes: 0 },
        developer: { count: 0, storageBytes: 0 },
      };
      for (const u of aggregated.users) {
        planMap[u.planTier].count += 1;
        planMap[u.planTier].storageBytes += u.storageBytes;
      }
      const planDistribution = (['free', 'pro', 'team', 'developer'] as PlanTier[]).map((tier) => ({
        tier,
        label: planLabels[tier],
        count: planMap[tier].count,
        storageBytes: planMap[tier].storageBytes,
      }));

      // Subsystem Utilization Radar
      const totalSubBytes = Object.values(subsystemTotals).reduce((a, b) => a + b, 0);
      const radarKeys: Array<{ key: EgressCategory; label: string }> = [
        { key: 'documents', label: 'Documents' },
        { key: 'canvasApi', label: 'Canvas API' },
        { key: 'ai', label: 'AI Synthesis' },
        { key: 'codeRunner', label: 'Code Runner' },
        { key: 'cmsAssets', label: 'CMS Assets' },
        { key: 'authProfile', label: 'Auth & Profile' },
      ];
      const subsystemRadar = radarKeys.map(({ key, label }) => ({
        subsystem: label,
        category: key,
        bytes: subsystemTotals[key],
        sharePct:
          totalSubBytes > 0
            ? Number(((subsystemTotals[key] / totalSubBytes) * 100).toFixed(1))
            : 0,
      }));

      // Governance & Legal Compliance Summary
      const allOperators = listOperatorRoles();
      const complianceChecks = buildComplianceChecks(state);
      const pendingDsarCount = state.dsarRequests.filter(
        (r) => r.status === 'pending' || r.status === 'in_review'
      ).length;

      const canvasSnap = getCanvasAdminSnapshot();
      const cmsSnap = getCmsAdminSnapshot();
      const mem = process.memoryUsage();
      const disabledFlagsCount = Object.values(state.featureFlags).filter((v) => !v).length;

      const payload: AdminOverviewPayload = {
        launch: launchSnapshot(),
        kpis: {
          totalUsers: aggregated.users.length,
          activeUsers24h,
          activeUsers7d,
          activeUsers30d,
          suspendedUsers: aggregated.users.filter((u) => u.status === 'suspended').length,
          paidOrElevatedUsers: aggregated.users.filter((u) => u.planTier !== 'free').length,
          totalWorkspaces: aggregated.totalWorkspaces,
          totalDocuments: aggregated.totalDocuments,
          totalStorageBytes: aggregated.totalStorageBytes,
          supabaseDbLimitBytes: SUPABASE_FREE_DB_LIMIT_BYTES,
          egressBytes30d,
          supabaseEgressLimitBytes: SUPABASE_FREE_EGRESS_LIMIT_BYTES,
          totalRequests30d,
          activeCanvasKeys: canvasSnap.activeKeys,
          publishedCmsEntries: cmsSnap.publishedEntries,
          openFeedbackCount: getFeedbackSummaryCounts().open,
          liveVisitorsCount: listLiveTrafficVisitors().filter(
            (v) => Date.now() - Date.parse(v.lastSeenAt) <= 15 * 60 * 1000
          ).length,
        },
        dailySeries,
        activityHeatmap,
        calendarHeatmap,
        planDistribution,
        subsystemRadar,
        governanceSummary: {
          totalOperators: allOperators.length,
          superAdminCount: allOperators.filter((o) => o.role === 'super_admin').length,
          pendingDsarCount,
          compliancePassedCount: complianceChecks.filter((c) => c.status === 'pass').length,
          complianceTotalCount: complianceChecks.length,
          ipAnonymizationEnabled: state.retentionPolicy.anonymizeVisitorIps,
        },
        runtime: {
          maintenanceEnabled: state.maintenanceMode.enabled,
          bannerEnabled: state.broadcastBanner.enabled,
          disabledFlagsCount,
          uptimeSec: Math.round(process.uptime()),
          rssMb: Math.round(mem.rss / 1024 / 1024),
          heapUsedMb: Math.round(mem.heapUsed / 1024 / 1024),
          supabaseAdminConnected: hasSupabaseServiceRole(),
          aiConfigured: Boolean(process.env.GEMINI_API_KEY),
          emailConfigured: Boolean(process.env.RESEND_API_KEY),
          environment: process.env.NODE_ENV || 'development',
        },
        recentAuditLogs: state.auditLogs.slice(0, 10),
        generatedAt: new Date().toISOString(),
      };

      return res.status(200).json(payload);
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to compute admin overview.' });
    }
  });

  // 4. User Directory
  adminRouter.get('/users', ...elevated, async (req: AdminAuthRequest, res) => {
    try {
      const sb = getSupabaseServerClient(req.authToken);
      const aggregated = await aggregateLiveUsers({
        sb,
        hasServiceRole: hasSupabaseServiceRole(),
        isAdminAccount,
        currentAdmin: req.authUser,
      });

      const q = String(req.query.q || '').trim().toLowerCase();
      const planFilter = String(req.query.plan || 'all').trim().toLowerCase();
      const statusFilter = String(req.query.status || 'all').trim().toLowerCase();
      const onboardingFilter = String(req.query.onboarding || 'all').trim().toLowerCase();

      const filtered = aggregated.users.filter((u) => {
        if (planFilter !== 'all' && u.planTier !== planFilter) return false;
        if (statusFilter !== 'all' && u.status !== statusFilter) return false;
        if (onboardingFilter !== 'all' && (u.onboardingStatus || 'not_started') !== onboardingFilter) {
          return false;
        }
        if (q) {
          const hay = `${u.email} ${u.fullName} ${u.id} ${u.adminNotes}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });

      return res.status(200).json({
        users: filtered,
        totalCount: aggregated.users.length,
        sourceMode: aggregated.sourceMode,
      });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to load user directory.' });
    }
  });

  // 5. Read-Only User Inspector
  adminRouter.get('/users/:userId/inspect', ...elevated, async (req: AdminAuthRequest, res) => {
    try {
      const userId = String(req.params.userId || '').trim();
      if (!userId || userId.length > 128) {
        return res.status(400).json({ error: 'Invalid user ID.' });
      }

      const sb = getSupabaseServerClient(req.authToken);
      const state = loadAdminState();
      const aggregated = await aggregateLiveUsers({
        sb,
        hasServiceRole: hasSupabaseServiceRole(),
        isAdminAccount,
        currentAdmin: req.authUser,
      });

      const user = aggregated.users.find((u) => u.id === userId);
      if (!user) {
        return res.status(404).json({ error: 'User not found.' });
      }

      const workspaces: AdminUserInspectionPayload['workspaces'] = [];
      const documents: AdminUserInspectionPayload['documents'] = [];

      if (sb && hasSupabaseServiceRole()) {
        try {
          const [wsResp, docResp] = await Promise.all([
            sb.from('workspaces').select('id, name, description, created_at').eq('user_id', userId).limit(100),
            sb
              .from('notebooks')
              .select('id, title, workspace_id, blocks, content, updated_at, is_trashed')
              .eq('user_id', userId)
              .order('updated_at', { ascending: false })
              .limit(150),
          ]);

          const docCountByWs = new Map<string, number>();
          if (!docResp.error && Array.isArray(docResp.data)) {
            for (const d of docResp.data as any[]) {
              const blocksArr = Array.isArray(d.blocks) ? d.blocks : [];
              const rawBytes = Buffer.byteLength(JSON.stringify(d.blocks || d.content || ''), 'utf8');
              if (d.workspace_id && !d.is_trashed) {
                docCountByWs.set(String(d.workspace_id), (docCountByWs.get(String(d.workspace_id)) || 0) + 1);
              }
              documents.push({
                id: String(d.id),
                title: String(d.title || 'Untitled Document'),
                workspaceId: d.workspace_id ? String(d.workspace_id) : null,
                blockCount: blocksArr.length,
                sizeBytes: rawBytes,
                updatedAt: d.updated_at || null,
                isTrashed: Boolean(d.is_trashed),
              });
            }
          }

          if (!wsResp.error && Array.isArray(wsResp.data)) {
            for (const w of wsResp.data as any[]) {
              workspaces.push({
                id: String(w.id),
                name: String(w.name || 'Workspace'),
                description: w.description ? String(w.description) : undefined,
                documentCount: docCountByWs.get(String(w.id)) || 0,
                createdAt: w.created_at || null,
              });
            }
          }
        } catch (err) {
          console.warn('[AdminInspect] Supabase detail fetch fallback:', (err as any)?.message || err);
        }
      }

      const canvasSnap = getCanvasAdminSnapshot();
      const canvasApiKeys = canvasSnap.keys
        .filter((k) => k.ownerId === userId)
        .map((k) => ({
          id: k.id,
          name: k.name,
          maskedKey: k.maskedKey,
          tier: k.tier,
          status: k.status,
          requestCount: k.requestCount,
          customDailyLimit: k.customDailyLimit,
          createdAt: k.createdAt,
          lastUsedAt: k.lastUsedAt,
        }));

      const recentAuditLogs = state.auditLogs
        .filter((log) => log.targetId === userId)
        .slice(0, 15);

      appendAdminAuditLog({
        actorEmail: req.authUser!.email!,
        action: 'user.inspected_readonly',
        category: 'users',
        targetType: 'user',
        targetId: userId,
        summary: `Opened read-only inspector for ${user.email}.`,
        ipSummary: getClientIpSummary(req),
      });

      const payload: AdminUserInspectionPayload = {
        user,
        workspaces,
        documents,
        canvasApiKeys,
        recentAuditLogs,
        sourceMode: aggregated.sourceMode,
      };

      return res.status(200).json(payload);
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to inspect user.' });
    }
  });

  // 6. User Governance Controls (Plan Override, Storage/API Quota, Suspension, Admin Notes)
  adminRouter.patch('/users/:userId/controls', ...elevated, requirePermission('users.manage'), async (req: AdminAuthRequest, res) => {
    try {
      const userId = String(req.params.userId || '').trim();
      if (!userId || userId.length > 128) {
        return res.status(400).json({ error: 'Invalid user ID.' });
      }
      const parsed = userControlsPatchSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({
          error: 'Invalid user control values.',
          details: parsed.error.flatten().fieldErrors,
        });
      }

      const data = parsed.data;
      const actorEmail = req.authUser!.email!;

      // Guard against an admin accidentally suspending themselves
      if (data.suspended === true && userId === req.authUser?.id) {
        return res.status(400).json({ error: 'You cannot suspend your own active administrator account.' });
      }

      const state = loadAdminState();
      const prev = state.userOverrides[userId] || {
        userId,
        updatedAt: new Date().toISOString(),
        updatedBy: actorEmail,
      };

      const nextOverride = {
        ...prev,
        userId,
        ...(data.planTierOverride !== undefined ? { planTierOverride: data.planTierOverride } : {}),
        ...(data.storageQuotaMb !== undefined ? { storageQuotaMb: data.storageQuotaMb } : {}),
        ...(data.apiDailyLimit !== undefined ? { apiDailyLimit: data.apiDailyLimit } : {}),
        ...(data.suspended !== undefined
          ? {
              suspended: data.suspended,
              suspendedAt: data.suspended ? new Date().toISOString() : null,
            }
          : {}),
        ...(data.suspendedReason !== undefined ? { suspendedReason: data.suspendedReason.trim() } : {}),
        ...(data.adminNotes !== undefined ? { adminNotes: data.adminNotes.trim() } : {}),
        updatedAt: new Date().toISOString(),
        updatedBy: actorEmail,
      };

      state.userOverrides[userId] = nextOverride;
      persistAdminStateImmediate(state);

      // Mirror plan tier & suspension to Supabase Auth/DB when Service Role key is configured
      const sb = getSupabaseServerClient(req.authToken);
      if (sb && hasSupabaseServiceRole()) {
        try {
          if (data.planTierOverride) {
            await sb
              .from('user_app_state')
              .upsert(
                {
                  user_id: userId,
                  plan_tier: data.planTierOverride,
                  updated_at: new Date().toISOString(),
                },
                { onConflict: 'user_id' }
              );
          }
          if (data.suspended !== undefined) {
            await sb.auth.admin.updateUserById(userId, {
              ban_duration: data.suspended ? '876000h' : 'none',
            });
          }
        } catch (err) {
          console.warn('[AdminControls] Supabase sync note:', (err as any)?.message || err);
        }
      }

      const changedKeys = Object.keys(data);
      const actionName =
        data.suspended === true
          ? 'user.suspended'
          : data.suspended === false
          ? 'user.reinstated'
          : data.planTierOverride !== undefined
          ? 'user.plan_updated'
          : 'user.quota_updated';

      appendAdminAuditLog({
        actorEmail,
        action: actionName,
        category: 'users',
        targetType: 'user',
        targetId: userId,
        summary: `Updated user controls (${changedKeys.join(', ')}) for user ${userId.slice(0, 12)}.`,
        metadata: data as Record<string, unknown>,
        ipSummary: getClientIpSummary(req),
      });

      return res.status(200).json({ ok: true, override: nextOverride });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to update user controls.' });
    }
  });

  // 7. Remote Session Revocation
  adminRouter.post('/users/:userId/revoke-sessions', ...elevated, requirePermission('users.manage'), async (req: AdminAuthRequest, res) => {
    try {
      const userId = String(req.params.userId || '').trim();
      if (!userId || userId.length > 128) {
        return res.status(400).json({ error: 'Invalid user ID.' });
      }
      const actorEmail = req.authUser!.email!;
      const state = loadAdminState();
      const prev = state.userOverrides[userId] || {
        userId,
        updatedAt: new Date().toISOString(),
        updatedBy: actorEmail,
      };
      const revokedAt = new Date().toISOString();
      state.userOverrides[userId] = {
        ...prev,
        sessionRevokedAfter: revokedAt,
        updatedAt: revokedAt,
        updatedBy: actorEmail,
      };
      persistAdminStateImmediate(state);

      let supabaseRevoked = false;
      const sb = getSupabaseServerClient(req.authToken);
      if (sb && hasSupabaseServiceRole()) {
        try {
          const signOutFn = (sb.auth.admin as any)?.signOut;
          if (typeof signOutFn === 'function') {
            await signOutFn.call(sb.auth.admin, userId, 'global');
            supabaseRevoked = true;
          }
        } catch (err) {
          console.warn('[AdminRevoke] Supabase signOut note:', (err as any)?.message || err);
        }
      }

      appendAdminAuditLog({
        actorEmail,
        action: 'user.sessions_revoked',
        category: 'security',
        targetType: 'user',
        targetId: userId,
        summary: `Revoked all active sessions for user ${userId.slice(0, 12)}.`,
        metadata: { supabaseRevoked, revokedAt },
        ipSummary: getClientIpSummary(req),
      });

      return res.status(200).json({
        ok: true,
        revokedAt,
        supabaseRevoked,
      });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to revoke sessions.' });
    }
  });

  // 7B. Instant Account Email Verification (Supabase Auth Admin)
  adminRouter.post('/users/:userId/verify-email', ...elevated, requirePermission('users.manage'), async (req: AdminAuthRequest, res) => {
    try {
      const userId = String(req.params.userId || '').trim();
      if (!userId || userId.length > 128) {
        return res.status(400).json({ error: 'Invalid user ID.' });
      }
      const sb = getSupabaseServerClient(req.authToken);
      if (!sb || !hasSupabaseServiceRole()) {
        return res.status(503).json({
          error:
            'SUPABASE_SECRET_KEY (Service Role Key) must be configured on the server to verify user emails.',
        });
      }

      const { data: updated, error: updateErr } = await sb.auth.admin.updateUserById(userId, {
        email_confirm: true,
      });
      if (updateErr) {
        return res.status(400).json({ error: updateErr.message || 'Failed to verify email.' });
      }

      const verifiedEmail = updated?.user?.email || userId;
      appendAdminAuditLog({
        actorEmail: req.authUser!.email!,
        action: 'user.email_verified',
        category: 'security',
        targetType: 'user',
        targetId: userId,
        summary: `Verified email address for ${verifiedEmail}.`,
        metadata: { emailConfirmedAt: updated?.user?.email_confirmed_at || new Date().toISOString() },
        ipSummary: getClientIpSummary(req),
      });

      return res.status(200).json({
        ok: true,
        email: verifiedEmail,
        emailConfirmedAt: updated?.user?.email_confirmed_at || new Date().toISOString(),
      });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to verify user email.' });
    }
  });

  // 7C. Account Email & Password Credentials Update (Never logs plaintext password)
  adminRouter.patch('/users/:userId/credentials', ...elevated, requirePermission('users.manage'), async (req: AdminAuthRequest, res) => {
    try {
      const userId = String(req.params.userId || '').trim();
      if (!userId || userId.length > 128) {
        return res.status(400).json({ error: 'Invalid user ID.' });
      }
      const parsed = userCredentialsPatchSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({
          error: parsed.error.issues[0]?.message || 'Invalid email or password input.',
        });
      }

      const sb = getSupabaseServerClient(req.authToken);
      if (!sb || !hasSupabaseServiceRole()) {
        return res.status(503).json({
          error:
            'SUPABASE_SECRET_KEY (Service Role Key) must be configured on the server to change account email or password.',
        });
      }

      const { newEmail, markEmailVerified, newPassword } = parsed.data;
      const normalizedEmail = newEmail ? newEmail.trim().toLowerCase() : undefined;

      // Inspect current user email first so admin privileges transfer seamlessly if changing an admin's email
      const { data: existingResp } = await sb.auth.admin.getUserById(userId);
      const oldEmail = existingResp?.user?.email?.trim().toLowerCase() || '';
      const wasAdmin = Boolean(oldEmail && isAdminAccount(oldEmail));

      const updatePayload: {
        email?: string;
        email_confirm?: boolean;
        password?: string;
      } = {};

      if (normalizedEmail) {
        updatePayload.email = normalizedEmail;
        updatePayload.email_confirm = markEmailVerified !== false;
      }
      if (newPassword) {
        updatePayload.password = newPassword;
      }

      const { data: updatedResp, error: updateErr } = await sb.auth.admin.updateUserById(
        userId,
        updatePayload
      );
      if (updateErr) {
        return res.status(400).json({
          error: updateErr.message || 'Supabase rejected credential update.',
        });
      }

      // Sync local traffic email & preserve admin allowlist if updating an admin account's email
      const state = loadAdminState();
      if (normalizedEmail) {
        if (wasAdmin) {
          grantAdminEmail(normalizedEmail);
        }
        if (state.userTraffic[userId]) {
          state.userTraffic[userId].email = normalizedEmail;
          persistAdminStateImmediate(state);
        }
        try {
          await sb.from('profiles').update({ email: normalizedEmail }).eq('id', userId);
        } catch {
          // profiles mirror is best-effort
        }
      }

      // If admin updated their own email, re-issue elevation token bound to new email
      let refreshedElevation: { token: string; expiresAt: string } | null = null;
      if (normalizedEmail && userId === req.authUser?.id) {
        refreshedElevation = issueAdminElevationToken(normalizedEmail, userId);
      }

      const changes: string[] = [];
      if (normalizedEmail) changes.push('email');
      if (newPassword) changes.push('password');

      appendAdminAuditLog({
        actorEmail: req.authUser!.email!,
        action: 'user.credentials_updated',
        category: 'security',
        targetType: 'user',
        targetId: userId,
        summary: `Updated account ${changes.join(' & ')} for ${normalizedEmail || oldEmail || userId.slice(0, 12)}.`,
        metadata: {
          emailChanged: Boolean(normalizedEmail),
          emailVerified: normalizedEmail ? markEmailVerified !== false : undefined,
          passwordChanged: Boolean(newPassword),
        },
        ipSummary: getClientIpSummary(req),
      });

      return res.status(200).json({
        ok: true,
        email: updatedResp?.user?.email || normalizedEmail || oldEmail,
        emailConfirmedAt: updatedResp?.user?.email_confirmed_at || null,
        passwordChanged: Boolean(newPassword),
        refreshedElevationToken: refreshedElevation?.token || null,
        refreshedElevationExpiresAt: refreshedElevation?.expiresAt || null,
      });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to update credentials.' });
    }
  });

  // 7D. Grant or Revoke Full Admin Operator Controls for an Account
  adminRouter.post('/users/:userId/admin-role', ...elevated, requirePermission('roles.assign'), async (req: AdminAuthRequest, res) => {
    const parsed = userAdminRoleSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Valid account email and grantAdmin boolean required.' });
    }
    const { grantAdmin, email } = parsed.data;
    const normalized = email.trim().toLowerCase();
    const actorEmail = req.authUser!.email!;

    if (grantAdmin) {
      grantAdminEmail(normalized, 'ops_admin', actorEmail);
      appendAdminAuditLog({
        actorEmail,
        action: 'admin.role_granted',
        category: 'security',
        targetType: 'user',
        targetId: String(req.params.userId || normalized),
        summary: `Granted full Admin Operations Console controls to ${normalized}.`,
        ipSummary: getClientIpSummary(req),
      });
      return res.status(200).json({ ok: true, isAdmin: true });
    }

    const revoked = revokeAdminEmail(normalized);
    if (!revoked.ok) {
      return res.status(400).json({ error: revoked.error || 'Cannot revoke primary owner.' });
    }
    appendAdminAuditLog({
      actorEmail,
      action: 'admin.role_revoked',
      category: 'security',
      targetType: 'user',
      targetId: String(req.params.userId || normalized),
      summary: `Revoked Admin Operations Console controls from ${normalized}.`,
      ipSummary: getClientIpSummary(req),
    });
    return res.status(200).json({ ok: true, isAdmin: false });
  });

  // 8. Usage, Storage & Supabase Egress Analytics
  adminRouter.get('/analytics/egress', ...elevated, async (req: AdminAuthRequest, res) => {
    try {
      const daysRaw = Number(req.query.days || 14);
      const days = daysRaw === 7 || daysRaw === 30 ? daysRaw : 14;
      const state = loadAdminState();
      const sb = getSupabaseServerClient(req.authToken);
      const aggregated = await aggregateLiveUsers({
        sb,
        hasServiceRole: hasSupabaseServiceRole(),
        isAdminAccount,
        currentAdmin: req.authUser,
      });

      const dateKeys = getLastNDates(days);
      const categoryTotalsMap: Record<EgressCategory, number> = {
        documents: 0,
        authProfile: 0,
        canvasApi: 0,
        codeRunner: 0,
        ai: 0,
        cmsAssets: 0,
        other: 0,
      };

      let totalPeriodBytes = 0;
      let totalRequests = 0;

      const dailyBreakdown = dateKeys.map((date) => {
        const b = state.egressDaily[date];
        const totalBytes = b?.totalBytes || 0;
        const requests = b?.requests || 0;
        totalPeriodBytes += totalBytes;
        totalRequests += requests;

        const cats = b?.categories || {
          documents: 0,
          authProfile: 0,
          canvasApi: 0,
          codeRunner: 0,
          ai: 0,
          cmsAssets: 0,
          other: 0,
        };
        (Object.keys(categoryTotalsMap) as EgressCategory[]).forEach((k) => {
          categoryTotalsMap[k] += cats[k] || 0;
        });

        const toMb = (bytes: number) => Number((bytes / (1024 * 1024)).toFixed(3));
        return {
          date,
          label: formatDayLabel(date),
          totalBytes,
          totalMb: toMb(totalBytes),
          requests,
          activeUsers: b?.activeUserIds?.length || 0,
          documentsMb: toMb(cats.documents || 0),
          authProfileMb: toMb(cats.authProfile || 0),
          canvasApiMb: toMb(cats.canvasApi || 0),
          codeRunnerMb: toMb(cats.codeRunner || 0),
          aiMb: toMb(cats.ai || 0),
          cmsAssetsMb: toMb(cats.cmsAssets || 0),
          otherMb: toMb(cats.other || 0),
        };
      });

      const dates30 = getLastNDates(30);
      const used30dBytes = dates30.reduce(
        (acc, d) => acc + (state.egressDaily[d]?.totalBytes || 0),
        0
      );
      const avgDailyEgressBytes = days > 0 ? Math.round(totalPeriodBytes / days) : 0;

      const categoryTotals = (Object.keys(categoryTotalsMap) as EgressCategory[])
        .map((category) => ({
          category,
          label: EGRESS_CATEGORY_LABELS[category],
          bytes: categoryTotalsMap[category],
          sharePct:
            totalPeriodBytes > 0
              ? Number(((categoryTotalsMap[category] / totalPeriodBytes) * 100).toFixed(1))
              : 0,
        }))
        .sort((a, b) => b.bytes - a.bytes);

      const topConsumers = aggregated.users
        .slice()
        .sort((a, b) => b.egressBytes30d + b.storageBytes - (a.egressBytes30d + a.storageBytes))
        .slice(0, 15)
        .map((u) => ({
          userId: u.id,
          email: u.email,
          planTier: u.planTier,
          egressBytes: u.egressBytes30d,
          storageBytes: u.storageBytes,
          requests: u.requests30d,
          lastSeenAt: u.lastSeenAt,
        }));

      const payload: AdminEgressAnalyticsPayload = {
        days,
        cycleSummary: {
          usedEgressBytes: used30dBytes,
          freeTierEgressLimitBytes: SUPABASE_FREE_EGRESS_LIMIT_BYTES,
          egressPctUsed: Number(
            Math.min(100, (used30dBytes / SUPABASE_FREE_EGRESS_LIMIT_BYTES) * 100).toFixed(2)
          ),
          usedDbStorageBytes: aggregated.totalStorageBytes,
          freeTierDbLimitBytes: SUPABASE_FREE_DB_LIMIT_BYTES,
          dbPctUsed: Number(
            Math.min(100, (aggregated.totalStorageBytes / SUPABASE_FREE_DB_LIMIT_BYTES) * 100).toFixed(2)
          ),
          totalRequests,
          avgDailyEgressBytes,
          projected30dEgressBytes: avgDailyEgressBytes * 30,
        },
        dailyBreakdown,
        categoryTotals,
        topConsumers,
      };

      return res.status(200).json(payload);
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to compute egress analytics.' });
    }
  });

  // 9. Global Feature Flags, Maintenance Mode & Broadcast Banners
  adminRouter.get('/controls', ...elevated, (_req, res) => {
    const state = loadAdminState();
    return res.status(200).json({
      featureFlags: state.featureFlags,
      maintenanceMode: state.maintenanceMode,
      broadcastBanner: state.broadcastBanner,
      updatedAt: state.updatedAt,
    });
  });

  adminRouter.patch('/controls', ...elevated, requirePermission('flags.manage'), (req: AdminAuthRequest, res) => {
    const parsed = platformControlsPatchSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: 'Invalid platform control payload.',
        details: parsed.error.flatten().fieldErrors,
      });
    }

    const data = parsed.data;
    if (data.broadcastBanner?.ctaUrl && !validateSafeHttpUrl(data.broadcastBanner.ctaUrl)) {
      return res.status(400).json({
        error: 'Broadcast CTA URL must be a safe http://, https://, or relative / path.',
      });
    }

    const state = loadAdminState();
    if (data.featureFlags) {
      state.featureFlags = { ...state.featureFlags, ...data.featureFlags };
    }
    if (data.maintenanceMode) {
      state.maintenanceMode = { ...state.maintenanceMode, ...data.maintenanceMode };
    }
    if (data.broadcastBanner) {
      state.broadcastBanner = { ...state.broadcastBanner, ...data.broadcastBanner };
    }

    persistAdminStateImmediate(state);

    const sections: string[] = [];
    if (data.featureFlags) sections.push('featureFlags');
    if (data.maintenanceMode) sections.push('maintenanceMode');
    if (data.broadcastBanner) sections.push('broadcastBanner');

    appendAdminAuditLog({
      actorEmail: req.authUser!.email!,
      action: data.maintenanceMode?.enabled !== undefined
        ? data.maintenanceMode.enabled
          ? 'platform.maintenance_enabled'
          : 'platform.maintenance_disabled'
        : data.broadcastBanner
        ? 'platform.banner_updated'
        : 'platform.flags_updated',
      category: 'controls',
      targetType: 'platform_config',
      targetId: sections.join(',') || 'controls',
      summary: `Updated platform controls (${sections.join(', ')}).`,
      metadata: data as Record<string, unknown>,
      ipSummary: getClientIpSummary(req),
    });

    return res.status(200).json({
      featureFlags: state.featureFlags,
      maintenanceMode: state.maintenanceMode,
      broadcastBanner: state.broadcastBanner,
      updatedAt: state.updatedAt,
    });
  });

  // 10. Canvas API Keys & CMS Governance
  adminRouter.get('/governance', ...elevated, async (req: AdminAuthRequest, res) => {
    try {
      const sb = getSupabaseServerClient(req.authToken);
      const aggregated = await aggregateLiveUsers({
        sb,
        hasServiceRole: hasSupabaseServiceRole(),
        isAdminAccount,
        currentAdmin: req.authUser,
      });
      const emailByUid = new Map(aggregated.users.map((u) => [u.id, u.email]));

      const canvasSnap = getCanvasAdminSnapshot();
      const cmsSnap = getCmsAdminSnapshot();

      const payload: AdminGovernancePayload = {
        canvas: {
          ...canvasSnap,
          keys: canvasSnap.keys.map((k) => ({
            ...k,
            ownerEmail: emailByUid.get(k.ownerId) || `uid:${k.ownerId.slice(0, 8)}`,
          })),
        },
        cms: cmsSnap,
      };

      return res.status(200).json(payload);
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to load API & CMS governance.' });
    }
  });

  adminRouter.post('/governance/canvas-keys/:keyId/revoke', ...elevated, requirePermission('governance.manage'), (req: AdminAuthRequest, res) => {
    const keyId = String(req.params.keyId || '').trim();
    const result = adminRevokeCanvasKey(keyId);
    if (!result.ok) {
      return res.status(404).json({ error: 'Canvas API key not found.' });
    }
    appendAdminAuditLog({
      actorEmail: req.authUser!.email!,
      action: 'canvas_key.revoked',
      category: 'governance',
      targetType: 'canvas_api_key',
      targetId: keyId,
      summary: `Revoked Canvas API key "${result.name || keyId}".`,
      ipSummary: getClientIpSummary(req),
    });
    return res.status(200).json({ ok: true });
  });

  adminRouter.patch('/governance/canvas-keys/:keyId/limit', ...elevated, requirePermission('governance.manage'), (req: AdminAuthRequest, res) => {
    const keyId = String(req.params.keyId || '').trim();
    const parsed = keyLimitPatchSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Enter a valid daily limit between 10 and 500,000 (or null for default).' });
    }
    const result = adminUpdateCanvasKeyRateLimit(keyId, parsed.data.customDailyLimit);
    if (!result.ok) {
      return res.status(404).json({ error: 'Canvas API key not found.' });
    }
    appendAdminAuditLog({
      actorEmail: req.authUser!.email!,
      action: 'canvas_key.rate_limit_updated',
      category: 'governance',
      targetType: 'canvas_api_key',
      targetId: keyId,
      summary: `Set daily rate limit for Canvas key "${result.name || keyId}" to ${
        parsed.data.customDailyLimit ?? 'plan default'
      }.`,
      metadata: { customDailyLimit: parsed.data.customDailyLimit },
      ipSummary: getClientIpSummary(req),
    });
    return res.status(200).json({ ok: true });
  });

  adminRouter.patch('/governance/cms-entries/:entryId/status', ...elevated, requirePermission('governance.manage'), (req: AdminAuthRequest, res) => {
    const entryId = String(req.params.entryId || '').trim();
    const parsed = cmsStatusPatchSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid CMS entry status.' });
    }
    const result = adminUpdateCmsEntryStatus(entryId, parsed.data.status as CmsEntryStatus);
    if (!result.ok) {
      return res.status(404).json({ error: 'CMS entry not found.' });
    }
    appendAdminAuditLog({
      actorEmail: req.authUser!.email!,
      action: 'cms.entry_status_updated',
      category: 'governance',
      targetType: 'cms_entry',
      targetId: entryId,
      summary: `Changed CMS entry "${result.title || entryId}" status to ${parsed.data.status}.`,
      metadata: { status: parsed.data.status },
      ipSummary: getClientIpSummary(req),
    });
    return res.status(200).json({ ok: true });
  });

  adminRouter.post('/governance/cms-keys/:keyId/revoke', ...elevated, requirePermission('governance.manage'), (req: AdminAuthRequest, res) => {
    const keyId = String(req.params.keyId || '').trim();
    const result = adminRevokeCmsKey(keyId);
    if (!result.ok) {
      return res.status(404).json({ error: 'CMS API key not found.' });
    }
    appendAdminAuditLog({
      actorEmail: req.authUser!.email!,
      action: 'cms_key.revoked',
      category: 'governance',
      targetType: 'cms_api_key',
      targetId: keyId,
      summary: `Revoked CMS API key "${result.name || keyId}".`,
      ipSummary: getClientIpSummary(req),
    });
    return res.status(200).json({ ok: true });
  });

  // 11. Immutable Audit Logs
  adminRouter.get('/audit-logs', ...elevated, (req, res) => {
    const state = loadAdminState();
    const q = String(req.query.q || '').trim().toLowerCase();
    const category = String(req.query.category || 'all').trim().toLowerCase();
    const limit = Math.min(500, Math.max(10, Number(req.query.limit || 150)));

    const filtered = state.auditLogs.filter((entry) => {
      if (category !== 'all' && entry.category !== category) return false;
      if (q) {
        const hay = `${entry.actorEmail} ${entry.action} ${entry.targetType} ${entry.targetId} ${entry.summary}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return res.status(200).json({
      logs: filtered.slice(0, limit),
      totalCount: state.auditLogs.length,
    });
  });

  // 12. Routing & Subdomain (`admin.myapp.com`) Configuration + Live DNS Check
  adminRouter.get('/routing', ...elevated, (req, res) => {
    const state = loadAdminState();
    const detectedHost = getEffectiveHost(req);
    const detectedProtocol = getEffectiveProtocol(req);
    const ctx = detectAdminPortalContext(detectedHost, req.path);
    const configuredRoot = state.routingConfig.productionRootDomain || ctx.rootDomain || '';
    const displayRoot = configuredRoot || 'myapp.com';
    const hostWithoutPort = stripPortFromHost(detectedHost);

    const payload: AdminRoutingDetailsPayload = {
      detectedHost,
      detectedProtocol,
      isAdminSubdomain: ctx.mode === 'subdomain',
      isCustomDomain: ctx.isCustomDomain,
      isPreviewHost: ctx.isPreviewHost,
      productionRootDomain: state.routingConfig.productionRootDomain,
      enforceSubdomainRedirect: state.routingConfig.enforceSubdomainRedirect,
      targetAdminDomain: `admin.${displayRoot}`,
      targetAppDomain: displayRoot,
      dnsRecords: [
        {
          type: 'CNAME',
          host: 'admin',
          value: ctx.isPreviewHost ? hostWithoutPort : displayRoot,
          purpose: `Routes https://admin.${displayRoot} directly to your JottingLabs Express server.`,
        },
        {
          type: 'CNAME',
          host: 'www',
          value: ctx.isPreviewHost ? hostWithoutPort : displayRoot,
          purpose: `Optional canonical alias for the main consumer workspace.`,
        },
      ],
      supabaseRedirectUrls: [
        `https://${displayRoot}/**`,
        `https://admin.${displayRoot}/**`,
        `http://localhost:3000/**`,
        `http://admin.localhost:3000/**`,
      ],
      corsAllowlistSuggestion: `https://${displayRoot},https://admin.${displayRoot}`,
    };

    return res.status(200).json(payload);
  });

  adminRouter.patch('/routing', ...elevated, requirePermission('routing.manage'), (req: AdminAuthRequest, res) => {
    const parsed = routingPatchSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid routing settings.' });
    }

    const state = loadAdminState();
    if (parsed.data.productionRootDomain !== undefined) {
      const raw = parsed.data.productionRootDomain.trim();
      if (!raw) {
        state.routingConfig.productionRootDomain = '';
      } else {
        const normalized = normalizeRootDomainInput(raw);
        if (!normalized || !isValidCustomDomain(normalized)) {
          return res.status(400).json({
            error: 'Enter a valid root domain like "myapp.com" (without protocol or admin. prefix).',
          });
        }
        state.routingConfig.productionRootDomain = normalized;
      }
    }

    if (parsed.data.enforceSubdomainRedirect !== undefined) {
      state.routingConfig.enforceSubdomainRedirect = parsed.data.enforceSubdomainRedirect;
    }

    persistAdminStateImmediate(state);

    appendAdminAuditLog({
      actorEmail: req.authUser!.email!,
      action: 'routing.config_updated',
      category: 'routing',
      targetType: 'domain_routing',
      targetId: state.routingConfig.productionRootDomain || 'default',
      summary: `Updated admin subdomain routing config (root domain: "${
        state.routingConfig.productionRootDomain || 'auto'
      }", enforce redirect: ${state.routingConfig.enforceSubdomainRedirect}).`,
      metadata: state.routingConfig as unknown as Record<string, unknown>,
      ipSummary: getClientIpSummary(req),
    });

    return res.status(200).json({ ok: true, routingConfig: state.routingConfig });
  });

  // Live DNS Check for admin.<productionRootDomain>
  adminRouter.post('/routing/verify-dns', ...elevated, async (req: AdminAuthRequest, res) => {
    const state = loadAdminState();
    const domainInput =
      typeof req.body?.domain === 'string' && req.body.domain.trim()
        ? req.body.domain.trim()
        : state.routingConfig.productionRootDomain;
    const normalized = normalizeRootDomainInput(domainInput);
    if (!normalized || !isValidCustomDomain(normalized)) {
      return res.status(400).json({
        error: 'Configure a valid custom root domain (e.g., myapp.com) before checking DNS.',
      });
    }

    const adminHost = `admin.${normalized}`;
    try {
      const [cnames, aRecords] = await Promise.allSettled([
        dns.resolveCname(adminHost),
        dns.resolve4(adminHost),
      ]);
      const cnameList = cnames.status === 'fulfilled' ? cnames.value : [];
      const aList = aRecords.status === 'fulfilled' ? aRecords.value : [];
      const resolved = cnameList.length > 0 || aList.length > 0;
      return res.status(200).json({
        checkedHost: adminHost,
        resolved,
        cnameRecords: cnameList,
        aRecords: aList,
        message: resolved
          ? `DNS is active for ${adminHost}.`
          : `No CNAME or A record found yet for ${adminHost}. Add the CNAME record at your DNS registrar.`,
      });
    } catch {
      return res.status(200).json({
        checkedHost: adminHost,
        resolved: false,
        cnameRecords: [],
        aRecords: [],
        message: `DNS lookup did not resolve ${adminHost} yet.`,
      });
    }
  });

  // 13. Production Launch Readiness Diagnostics (Returns booleans & safe status metadata ONLY — never secrets)
  adminRouter.get('/launch-readiness', ...elevated, async (req: AdminAuthRequest, res) => {
    try {
      const state = loadAdminState();
      const detectedHost = getEffectiveHost(req);
      const ctx = detectAdminPortalContext(detectedHost, req.path);
      const configuredRoot = state.routingConfig.productionRootDomain || process.env.ADMIN_ROOT_DOMAIN?.trim() || ctx.rootDomain || '';
      const displayRoot = configuredRoot || 'myapp.com';

      const hasSupabaseUrl = Boolean(
        process.env.SUPABASE_URL?.trim() || process.env.VITE_SUPABASE_URL?.trim()
      );
      const hasSupabaseAnon = Boolean(
        process.env.SUPABASE_PUBLISHABLE_KEY?.trim() ||
          process.env.SUPABASE_ANON_KEY?.trim() ||
          process.env.VITE_SUPABASE_ANON_KEY?.trim()
      );
      const hasServiceRole = hasSupabaseServiceRole();
      const pinStatus = getStepUpPinStatus();
      const appUrlVal = process.env.APP_URL?.trim() || '';
      const hasCustomAppUrl = Boolean(appUrlVal && !/localhost|127\.0\.0\.1/i.test(appUrlVal));
      const allowedOriginsVal = process.env.ALLOWED_ORIGINS?.trim() || '';
      const hasAllowedOrigins = Boolean(allowedOriginsVal);
      const hasGeminiKey = Boolean(
        process.env.GEMINI_API_KEY?.trim() || process.env.API_KEY?.trim()
      );
      const hasAdminEmailsEnv = Boolean(process.env.ADMIN_EMAILS?.trim());

      const checks: AdminLaunchReadinessCheck[] = [
        {
          id: 'supabase_url',
          label: 'Supabase Project URL',
          envKey: 'SUPABASE_URL',
          required: true,
          status: hasSupabaseUrl ? 'pass' : 'fail',
          detail: hasSupabaseUrl
            ? 'Configured on server runtime.'
            : 'Missing SUPABASE_URL in environment.',
          remediation: hasSupabaseUrl
            ? undefined
            : 'Set SUPABASE_URL to your Supabase project URL (https://<ref>.supabase.co).',
        },
        {
          id: 'supabase_anon',
          label: 'Supabase Publishable / Anon Key',
          envKey: 'SUPABASE_PUBLISHABLE_KEY',
          required: true,
          status: hasSupabaseAnon ? 'pass' : 'fail',
          detail: hasSupabaseAnon
            ? 'Client & server auth verification key present.'
            : 'Missing SUPABASE_PUBLISHABLE_KEY / VITE_SUPABASE_ANON_KEY.',
          remediation: hasSupabaseAnon
            ? undefined
            : 'Add SUPABASE_PUBLISHABLE_KEY from Supabase Dashboard → Project Settings → API.',
        },
        {
          id: 'supabase_service_role',
          label: 'Supabase Service Role Key',
          envKey: 'SUPABASE_SECRET_KEY',
          required: true,
          status: hasServiceRole ? 'pass' : 'warn',
          detail: hasServiceRole
            ? 'Connected — full user directory, email verification & credential ops enabled.'
            : 'Not set — admin directory runs in hybrid fallback without Auth Admin mutations.',
          remediation: hasServiceRole
            ? undefined
            : 'Set SUPABASE_SECRET_KEY (server-only, never VITE_) to enable full user management.',
        },
        {
          id: 'admin_pin',
          label: 'Admin Step-Up PIN Protection',
          envKey: 'ADMIN_STEP_UP_PIN',
          required: true,
          status: pinStatus === 'env_configured' ? 'pass' : pinStatus === 'claimed' ? 'pass' : 'warn',
          detail:
            pinStatus === 'env_configured'
              ? 'Locked via ADMIN_STEP_UP_PIN environment secret.'
              : pinStatus === 'claimed'
              ? 'Claimed and salted-scrypt hashed in persistent admin store.'
              : 'Not claimed yet.',
          remediation:
            pinStatus === 'unclaimed'
              ? 'Claim your step-up PIN or set ADMIN_STEP_UP_PIN in production env.'
              : undefined,
        },
        {
          id: 'admin_root_domain',
          label: 'Production Root Domain (admin.<domain>)',
          envKey: 'ADMIN_ROOT_DOMAIN',
          required: true,
          status: configuredRoot && isValidCustomDomain(configuredRoot) ? 'pass' : 'warn',
          detail:
            configuredRoot && isValidCustomDomain(configuredRoot)
              ? `Configured for admin.${configuredRoot} (${ctx.mode === 'subdomain' ? 'active on subdomain' : 'fallback /admin active'}).`
              : 'Using preview/localhost fallback (/admin).',
          remediation:
            configuredRoot && isValidCustomDomain(configuredRoot)
              ? undefined
              : 'Enter your root domain below and add a CNAME record for "admin".',
        },
        {
          id: 'app_url',
          label: 'Canonical APP_URL',
          envKey: 'APP_URL',
          required: false,
          status: hasCustomAppUrl ? 'pass' : 'warn',
          detail: hasCustomAppUrl
            ? 'Production HTTPS origin configured.'
            : appUrlVal
            ? 'Currently pointing to localhost/preview.'
            : 'Not set — falls back to request Host header.',
          remediation: hasCustomAppUrl
            ? undefined
            : `Set APP_URL=https://${displayRoot} in production deployment variables.`,
        },
        {
          id: 'allowed_origins',
          label: 'CORS Allowed Origins',
          envKey: 'ALLOWED_ORIGINS',
          required: false,
          status: hasAllowedOrigins ? 'pass' : 'warn',
          detail: hasAllowedOrigins
            ? 'Explicit production origin allowlist configured.'
            : 'Using same-origin defaults — add both app & admin subdomains before custom-domain launch.',
          remediation: hasAllowedOrigins
            ? undefined
            : `Set ALLOWED_ORIGINS=https://${displayRoot},https://admin.${displayRoot}`,
        },
        {
          id: 'admin_emails',
          label: 'Allowlisted Admin Emails Env',
          envKey: 'ADMIN_EMAILS',
          required: false,
          status: hasAdminEmailsEnv ? 'pass' : 'pass',
          detail: hasAdminEmailsEnv
            ? 'ADMIN_EMAILS env allowlist active alongside runtime store.'
            : 'Using built-in primary owner + runtime admin allowlist.',
        },
        {
          id: 'gemini_ai',
          label: 'AI Synthesis Provider Key',
          envKey: 'GEMINI_API_KEY',
          required: false,
          status: hasGeminiKey ? 'pass' : 'warn',
          detail: hasGeminiKey
            ? 'Configured server-side for AI notes & synthesis.'
            : 'Not configured — AI assistant features will prompt when invoked.',
          remediation: hasGeminiKey
            ? undefined
            : 'Set GEMINI_API_KEY in server environment if enabling AI synthesis.',
        },
        (() => {
          const caps = detectSandboxCapabilities();
          const kernelIsolated = caps.networkNamespaceIsolation && caps.privilegeDropIsolation;
          const isIsolated = caps.remoteSandboxConfigured || kernelIsolated;
          return {
            id: 'code_runner_sandbox',
            label: 'Code Runner Kernel / Worker Isolation',
            envKey: 'CODE_RUNNER_SANDBOX_URL',
            required: false,
            status: isIsolated ? ('pass' as const) : ('warn' as const),
            detail: caps.remoteSandboxConfigured
              ? 'External remote sandbox worker configured (CODE_RUNNER_SANDBOX_URL).'
              : kernelIsolated
              ? `Linux kernel isolation active: unshare --net + prlimit + setpriv uid=${caps.sandboxUid} (--no-new-privs).`
              : 'Local child execution lacks full kernel namespace/UID isolation — set CODE_RUNNER_SANDBOX_URL for public multi-tenant execution.',
            remediation: isIsolated
              ? undefined
              : 'Enable Linux unshare/setpriv or deploy an isolated code runner worker and set CODE_RUNNER_SANDBOX_URL.',
          };
        })(),
        (() => {
          const hasAdminSecret = Boolean(process.env.ADMIN_SESSION_SECRET?.trim());
          const hasCanvasSecret = Boolean(process.env.CANVAS_EMBED_SECRET?.trim());
          const bothSet = hasAdminSecret && hasCanvasSecret;
          return {
            id: 'session_signing_secrets',
            label: 'Persistent Admin & Canvas Signing Secrets',
            envKey: 'ADMIN_SESSION_SECRET',
            required: false,
            status: bothSet ? ('pass' as const) : ('warn' as const),
            detail: bothSet
              ? 'Dedicated ADMIN_SESSION_SECRET and CANVAS_EMBED_SECRET configured.'
              : 'Using ephemeral/persisted local keys — configure dedicated secrets before multi-instance production scaling.',
            remediation: bothSet
              ? undefined
              : 'Set strong random 32+ byte hex values for ADMIN_SESSION_SECRET and CANVAS_EMBED_SECRET.',
          };
        })(),
      ];

      // Probe real tables defined in supabase_schema.sql using lightweight head-only counts (zero row egress)
      const SCHEMA_TABLES: Array<{ table: string; required: boolean }> = [
        { table: 'profiles', required: true },
        { table: 'workspaces', required: true },
        { table: 'jottings', required: true },
        { table: 'user_app_state', required: true },
        { table: 'workspace_members', required: false },
        { table: 'usage_events', required: false },
        { table: 'legal_consent_logs', required: false },
        { table: 'document_versions', required: false },
      ];

      const sb = getSupabaseServerClient(req.authToken);
      const tables: AdminLaunchReadinessTableCheck[] = await Promise.all(
        SCHEMA_TABLES.map(async ({ table, required }) => {
          if (!sb) {
            return {
              table,
              required,
              exists: false,
              rowCount: null,
              detail: 'Supabase client unavailable',
            };
          }
          try {
            const { count, error } = await sb
              .from(table)
              .select('*', { count: 'exact', head: true });
            if (error) {
              return {
                table,
                required,
                exists: false,
                rowCount: null,
                detail: error.code === '42P01' ? 'Table not migrated yet' : error.message || 'Unavailable',
              };
            }
            return {
              table,
              required,
              exists: true,
              rowCount: typeof count === 'number' ? count : 0,
              detail: 'Live & reachable',
            };
          } catch {
            return {
              table,
              required,
              exists: false,
              rowCount: null,
              detail: 'Connection check failed',
            };
          }
        })
      );

      const tableFailCount = tables.filter((t) => t.required && !t.exists).length;
      const tableWarnCount = tables.filter((t) => !t.required && !t.exists).length;
      const envPassCount = checks.filter((c) => c.status === 'pass').length;
      const envWarnCount = checks.filter((c) => c.status === 'warn').length;
      const envFailCount = checks.filter((c) => c.status === 'fail').length;
      const tablePassCount = tables.filter((t) => t.exists).length;

      const readyCount = envPassCount + tablePassCount;
      const warnCount = envWarnCount + tableWarnCount;
      const failCount = envFailCount + tableFailCount;
      const totalChecks = checks.length + tables.length;

      const overallStatus: AdminLaunchReadinessPayload['overallStatus'] =
        failCount > 0 ? 'blocked' : warnCount > 0 ? 'action_required' : 'ready';

      const envTemplate = [
        `# JottingLabs Production Environment (${displayRoot})`,
        `APP_URL=https://${displayRoot}`,
        `ADMIN_ROOT_DOMAIN=${displayRoot}`,
        `ALLOWED_ORIGINS=https://${displayRoot},https://admin.${displayRoot}`,
        `SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co`,
        `SUPABASE_PUBLISHABLE_KEY=YOUR_SUPABASE_PUBLISHABLE_KEY`,
        `SUPABASE_SECRET_KEY=YOUR_SUPABASE_SERVICE_ROLE_KEY`,
        `ADMIN_EMAILS=owner@yourdomain.com`,
        `DEVELOPER_EMAILS=owner@yourdomain.com`,
        `ADMIN_STEP_UP_PIN=CHANGE_TO_6_TO_12_DIGIT_PIN`,
        `ADMIN_SESSION_SECRET=GENERATE_64_CHAR_RANDOM_HEX`,
        `CANVAS_EMBED_SECRET=GENERATE_64_CHAR_RANDOM_HEX`,
        `# Optional dedicated external zero-network code runner worker`,
        `# CODE_RUNNER_SANDBOX_URL=https://sandbox-worker.internal`,
        `# CODE_RUNNER_SANDBOX_TOKEN=GENERATE_RANDOM_TOKEN`,
        `GEMINI_API_KEY=YOUR_GEMINI_API_KEY`,
      ].join('\n');

      const payload: AdminLaunchReadinessPayload = {
        overallStatus,
        readyCount,
        warnCount,
        failCount,
        totalChecks,
        checks,
        tables,
        envTemplate,
        checkedAt: new Date().toISOString(),
      };

      return res.status(200).json(payload);
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to run launch readiness diagnostics.' });
    }
  });

  // 11. Bug Reports, User Feedback & Live Visitor/IP Traffic Pulse
  adminRouter.get('/feedback', ...elevated, (req: AdminAuthRequest, res) => {
    const statusFilter = String(req.query.status || 'all').trim().toLowerCase();
    const categoryFilter = String(req.query.category || 'all').trim().toLowerCase();
    const q = String(req.query.q || '').trim().toLowerCase();

    const allReports = loadFeedbackReports();
    const filtered = allReports.filter((r) => {
      if (statusFilter !== 'all' && r.status !== statusFilter) return false;
      if (categoryFilter !== 'all' && r.category !== categoryFilter) return false;
      if (q) {
        const hay = `${r.id} ${r.title} ${r.description} ${r.stepsToReproduce} ${r.reporterEmail || ''} ${r.reporterName || ''} ${r.routePath} ${r.ipSummary}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const visitors = listLiveTrafficVisitors();
    const fifteenMinAgo = Date.now() - 15 * 60 * 1000;
    const payload: AdminFeedbackPayload = {
      reports: filtered,
      summary: getFeedbackSummaryCounts(),
      liveVisitors: visitors,
      trafficSummary: {
        uniqueIpsTracked: new Set(visitors.map((v) => v.ipSummary)).size,
        activeLast15m: visitors.filter((v) => Date.parse(v.lastSeenAt) >= fifteenMinAgo).length,
        authenticatedVisitors: visitors.filter((v) => Boolean(v.userId)).length,
        totalObservedRequests: visitors.reduce((acc, v) => acc + v.requests, 0),
      },
      generatedAt: new Date().toISOString(),
    };

    return res.status(200).json(payload);
  });

  adminRouter.patch('/feedback/:id', ...elevated, requirePermission('feedback.triage'), (req: AdminAuthRequest, res) => {
    const id = String(req.params.id || '').trim();
    const parsed = feedbackPatchSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid feedback update payload.' });
    }
    const actorEmail = req.authUser?.email || 'admin';
    const updated = updateFeedbackReport(id, parsed.data, actorEmail);
    if (!updated) {
      return res.status(404).json({ error: 'Feedback report not found.' });
    }
    appendAdminAuditLog({
      actorEmail,
      action: 'feedback.updated',
      category: 'feedback',
      targetType: 'feedback_report',
      targetId: id,
      summary: `Updated report "${updated.title.slice(0, 60)}" to status ${updated.status}.`,
      ipSummary: getClientIpSummary(req),
    });
    return res.status(200).json({ ok: true, report: updated });
  });

  adminRouter.delete('/feedback/:id', ...elevated, requirePermission('feedback.triage'), (req: AdminAuthRequest, res) => {
    const id = String(req.params.id || '').trim();
    const removed = deleteFeedbackReport(id);
    if (!removed) {
      return res.status(404).json({ error: 'Feedback report not found.' });
    }
    appendAdminAuditLog({
      actorEmail: req.authUser?.email || 'admin',
      action: 'feedback.deleted',
      category: 'feedback',
      targetType: 'feedback_report',
      targetId: id,
      summary: `Deleted feedback report ${id}.`,
      ipSummary: getClientIpSummary(req),
    });
    return res.status(200).json({ ok: true });
  });

  // ============================================================================
  // 12. Power Distribution & Role-Based Access Control (RBAC)
  // ============================================================================

  const validPermissionKeys = [
    'overview.view',
    'users.manage',
    'roles.assign',
    'flags.manage',
    'governance.manage',
    'compliance.manage',
    'audit.export',
    'feedback.triage',
    'routing.manage',
  ] as const;

  const roleAssignSchema = z.object({
    email: z.string().trim().email().max(160),
    role: z.enum([
      'super_admin',
      'ops_admin',
      'compliance_officer',
      'support_moderator',
      'security_auditor',
    ]),
    customGrants: z.array(z.enum(validPermissionKeys)).max(12).optional(),
    customRevokes: z.array(z.enum(validPermissionKeys)).max(12).optional(),
    notes: z.string().trim().max(400).optional(),
  });

  adminRouter.get('/roles', ...elevated, (req: AdminAuthRequest, res) => {
    const actorEmail = (req.authUser?.email || '').trim().toLowerCase();
    const actorResolved = resolveOperatorRoleAndPermissions(actorEmail);
    const operators = listOperatorRoles();
    const superAdminCount = operators.filter((o) => o.role === 'super_admin').length;
    const customOverridesCount = operators.filter(
      (o) => o.customGrants.length > 0 || o.customRevokes.length > 0
    ).length;

    const separationOfDutiesHealthy = superAdminCount <= 3;
    const separationOfDutiesNote =
      superAdminCount <= 1
        ? 'Single root owner active. Delegate least-privilege roles (Ops, Compliance, Support, Auditor) when adding team members.'
        : superAdminCount <= 3
        ? `Balanced authority: ${superAdminCount} Super Admins with ${operators.length - superAdminCount} delegated role(s).`
        : `High privilege concentration: ${superAdminCount} Super Admins detected. Consider downgrading non-owner operators to Ops Admin or Compliance Officer.`;

    const roleDistribution = ADMIN_ROLE_DEFINITIONS.map((def) => ({
      role: def.id,
      label: def.label,
      count: operators.filter((o) => o.role === def.id).length,
    }));

    const payload: AdminRolesPayload = {
      actorEmail,
      actorRole: actorResolved.role,
      actorPermissions: actorResolved.permissions,
      primaryOwnerEmail: getPrimaryOwnerEmail() || actorEmail,
      roleDefinitions: ADMIN_ROLE_DEFINITIONS,
      permissionCatalog: ADMIN_PERMISSION_CATALOG,
      operators,
      powerSummary: {
        totalOperators: operators.length,
        superAdminCount,
        delegatedOperatorsCount: Math.max(0, operators.length - superAdminCount),
        customOverridesCount,
        separationOfDutiesHealthy,
        separationOfDutiesNote,
        roleDistribution,
      },
      generatedAt: new Date().toISOString(),
    };

    return res.status(200).json(payload);
  });

  adminRouter.post(
    '/roles/assign',
    ...elevated,
    requirePermission('roles.assign'),
    (req: AdminAuthRequest, res) => {
      const parsed = roleAssignSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({
          error: parsed.error.issues[0]?.message || 'Invalid role assignment payload.',
        });
      }

      const actorEmail = (req.authUser?.email || '').trim().toLowerCase();
      const actorResolved = resolveOperatorRoleAndPermissions(actorEmail);
      const targetEmail = parsed.data.email.trim().toLowerCase();
      const targetRoleDef = getRoleDefinition(parsed.data.role);

      // Guard: non-Super Admins cannot escalate anyone (including themselves) above their own rank
      if (targetRoleDef.tierRank > actorResolved.tierRank) {
        return res.status(403).json({
          error: `Privilege escalation blocked. Your role (${actorResolved.roleLabel}) cannot assign ${targetRoleDef.label}.`,
        });
      }
      if (targetEmail === actorEmail && parsed.data.role !== actorResolved.role) {
        return res.status(400).json({
          error: 'To prevent accidental console lockout, you cannot change your own role directly.',
        });
      }

      const result = upsertOperatorRole({
        email: targetEmail,
        role: parsed.data.role,
        customGrants: parsed.data.customGrants,
        customRevokes: parsed.data.customRevokes,
        notes: parsed.data.notes,
        actorEmail,
      });

      if (result.ok === false) {
        return res.status(400).json({ error: result.error });
      }

      appendAdminAuditLog({
        actorEmail,
        action: 'rbac.role_assigned',
        category: 'roles',
        targetType: 'operator',
        targetId: targetEmail,
        summary: `Assigned role "${targetRoleDef.label}" (${result.assignment.effectivePermissions.length} permissions) to ${targetEmail}.`,
        metadata: {
          role: parsed.data.role,
          customGrants: parsed.data.customGrants || [],
          customRevokes: parsed.data.customRevokes || [],
        },
        ipSummary: getClientIpSummary(req),
      });

      return res.status(200).json({ ok: true, assignment: result.assignment });
    }
  );

  adminRouter.delete(
    '/roles/:email',
    ...elevated,
    requirePermission('roles.assign'),
    (req: AdminAuthRequest, res) => {
      const targetEmail = decodeURIComponent(String(req.params.email || '')).trim().toLowerCase();
      const actorEmail = (req.authUser?.email || '').trim().toLowerCase();

      if (!targetEmail || !targetEmail.includes('@')) {
        return res.status(400).json({ error: 'Valid operator email required.' });
      }
      if (targetEmail === actorEmail) {
        return res.status(400).json({
          error: 'You cannot revoke your own active administrator access.',
        });
      }

      const revoked = revokeAdminEmail(targetEmail);
      if (!revoked.ok) {
        return res.status(400).json({ error: revoked.error || 'Failed to revoke operator role.' });
      }

      appendAdminAuditLog({
        actorEmail,
        action: 'rbac.role_revoked',
        category: 'roles',
        targetType: 'operator',
        targetId: targetEmail,
        summary: `Revoked admin operator access and role assignment for ${targetEmail}.`,
        ipSummary: getClientIpSummary(req),
      });

      return res.status(200).json({ ok: true });
    }
  );

  // ============================================================================
  // 13. Legal & Compliance Protocols (GDPR, CCPA/CPRA, DPDP, DSAR & Retention)
  // ============================================================================

  const retentionPolicyPatchSchema = z.object({
    auditLogRetentionDays: z.number().int().min(30).max(2555).optional(),
    visitorTelemetryRetentionDays: z.number().int().min(1).max(365).optional(),
    feedbackScreenshotRetentionDays: z.number().int().min(7).max(730).optional(),
    trashedDocumentRetentionDays: z.number().int().min(7).max(365).optional(),
    anonymizeVisitorIps: z.boolean().optional(),
    requireReconsentOnPolicyBump: z.boolean().optional(),
    dpoContactEmail: z.string().trim().email().max(160).optional(),
    legalEntityName: z.string().trim().min(2).max(120).optional(),
  });

  const legalDocBumpSchema = z.object({
    version: z.string().trim().min(1).max(24).optional(),
    summary: z.string().trim().max(400).optional(),
    mandatoryConsent: z.boolean().optional(),
  });

  const dsarCreateSchema = z.object({
    subjectEmail: z.string().trim().email().max(160),
    requestType: z.enum(['access_export', 'erasure', 'rectification', 'restriction']),
    jurisdiction: z.enum(['GDPR', 'CCPA/CPRA', 'DPDP India', 'General']),
    notes: z.string().trim().max(600).optional(),
  });

  const dsarPatchSchema = z.object({
    status: z.enum(['pending', 'in_review', 'fulfilled', 'rejected']).optional(),
    notes: z.string().trim().max(600).optional(),
    assignedTo: z.string().trim().email().max(160).optional(),
  });

  adminRouter.get('/compliance', ...elevated, async (req: AdminAuthRequest, res) => {
    try {
      const state = loadAdminState();
      const actorResolved = resolveOperatorRoleAndPermissions(req.authUser?.email);
      const controls = buildComplianceChecks(state);

      // Probe live Supabase legal_consent_logs table when configured
      let consentLogs: LegalConsentRecord[] = [];
      let consentSourceMode: 'supabase_live' | 'local_registry' = 'local_registry';
      const sb = getSupabaseServerClient(req.authToken);
      if (sb && hasSupabaseServiceRole()) {
        try {
          const { data: rows, error } = await sb
            .from('legal_consent_logs')
            .select('id, user_id, email, document_type, policy_version, accepted_at, ip_address')
            .order('accepted_at', { ascending: false })
            .limit(80);

          if (!error && Array.isArray(rows)) {
            consentSourceMode = 'supabase_live';
            consentLogs = rows.map((r: any, idx: number) => ({
              id: String(r.id || `consent_${idx}`),
              userId: String(r.user_id || 'unknown'),
              email: String(r.email || 'unknown'),
              documentSlug: String(r.document_type || 'privacy-policy'),
              documentVersion: String(r.policy_version || '1.0.0'),
              acceptedAt: String(r.accepted_at || new Date().toISOString()),
              source: 'supabase_live',
              ipSummary: r.ip_address ? maskIpForPrivacy(String(r.ip_address)) : undefined,
            }));
          }
        } catch {
          // Table may not have records yet; keep local registry fallback
        }
      }

      const nowMs = Date.now();
      const dsarSummary = {
        total: state.dsarRequests.length,
        pending: state.dsarRequests.filter((r) => r.status === 'pending').length,
        inReview: state.dsarRequests.filter((r) => r.status === 'in_review').length,
        fulfilled: state.dsarRequests.filter((r) => r.status === 'fulfilled').length,
        overdue: state.dsarRequests.filter(
          (r) =>
            (r.status === 'pending' || r.status === 'in_review') &&
            Date.parse(r.dueAt) < nowMs
        ).length,
      };

      const payload: AdminCompliancePayload = {
        retentionPolicy: state.retentionPolicy,
        legalDocuments: state.legalDocuments,
        dsarRequests: state.dsarRequests,
        dsarSummary,
        consentLogs,
        consentSourceMode,
        controls,
        controlsSummary: {
          passed: controls.filter((c) => c.status === 'pass').length,
          warn: controls.filter((c) => c.status === 'warn').length,
          total: controls.length,
        },
        canManageCompliance: actorResolved.permissions.includes('compliance.manage'),
        generatedAt: new Date().toISOString(),
      };

      return res.status(200).json(payload);
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to load legal compliance dashboard.' });
    }
  });

  adminRouter.patch(
    '/compliance/retention',
    ...elevated,
    requirePermission('compliance.manage'),
    (req: AdminAuthRequest, res) => {
      const parsed = retentionPolicyPatchSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({
          error: parsed.error.issues[0]?.message || 'Invalid data retention policy settings.',
        });
      }
      const actorEmail = req.authUser!.email!;
      const updated = updateRetentionPolicy(parsed.data, actorEmail);
      appendAdminAuditLog({
        actorEmail,
        action: 'compliance.retention_updated',
        category: 'compliance',
        targetType: 'retention_policy',
        targetId: 'global',
        summary: `Updated data retention & privacy policy (IP anonymization: ${updated.anonymizeVisitorIps ? 'ON' : 'OFF'}, Audit TTL: ${updated.auditLogRetentionDays}d).`,
        metadata: parsed.data as Record<string, unknown>,
        ipSummary: getClientIpSummary(req),
      });
      return res.status(200).json({ ok: true, retentionPolicy: updated });
    }
  );

  adminRouter.post(
    '/compliance/legal-docs/:id/bump',
    ...elevated,
    requirePermission('compliance.manage'),
    (req: AdminAuthRequest, res) => {
      const docId = String(req.params.id || '').trim();
      const parsed = legalDocBumpSchema.safeParse(req.body || {});
      if (!parsed.success) {
        return res.status(400).json({ error: 'Invalid legal document update payload.' });
      }
      const actorEmail = req.authUser!.email!;
      const updated = bumpLegalDocumentVersion(docId, parsed.data, actorEmail);
      if (!updated) {
        return res.status(404).json({ error: 'Legal document not found.' });
      }
      appendAdminAuditLog({
        actorEmail,
        action: 'compliance.legal_doc_published',
        category: 'compliance',
        targetType: 'legal_document',
        targetId: updated.slug,
        summary: `Published ${updated.title} revision v${updated.version}.`,
        metadata: { version: updated.version, mandatoryConsent: updated.mandatoryConsent },
        ipSummary: getClientIpSummary(req),
      });
      return res.status(200).json({ ok: true, document: updated });
    }
  );

  adminRouter.post(
    '/compliance/dsar',
    ...elevated,
    requirePermission('compliance.manage'),
    async (req: AdminAuthRequest, res) => {
      const parsed = dsarCreateSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({
          error: parsed.error.issues[0]?.message || 'Valid subject email and DSAR request type required.',
        });
      }
      const actorEmail = req.authUser!.email!;
      const sb = getSupabaseServerClient(req.authToken);
      let matchedUserId: string | null = null;
      try {
        const aggregated = await aggregateLiveUsers({
          sb,
          hasServiceRole: hasSupabaseServiceRole(),
          isAdminAccount,
          currentAdmin: req.authUser,
        });
        const found = aggregated.users.find(
          (u) => u.email.toLowerCase() === parsed.data.subjectEmail.toLowerCase()
        );
        matchedUserId = found?.id || null;
      } catch {
        // Optional user lookup
      }

      const created = createDsarRequest({
        subjectEmail: parsed.data.subjectEmail,
        subjectUserId: matchedUserId,
        requestType: parsed.data.requestType,
        jurisdiction: parsed.data.jurisdiction,
        notes: parsed.data.notes,
        actorEmail,
      });

      appendAdminAuditLog({
        actorEmail,
        action: 'compliance.dsar_created',
        category: 'compliance',
        targetType: 'dsar_request',
        targetId: created.id,
        summary: `Logged ${created.jurisdiction} ${created.requestType} DSAR ticket for ${created.subjectEmail} (30-day statutory SLA).`,
        ipSummary: getClientIpSummary(req),
      });

      return res.status(201).json({ ok: true, request: created });
    }
  );

  adminRouter.patch(
    '/compliance/dsar/:id',
    ...elevated,
    requirePermission('compliance.manage'),
    (req: AdminAuthRequest, res) => {
      const id = String(req.params.id || '').trim();
      const parsed = dsarPatchSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: 'Invalid DSAR update payload.' });
      }
      const actorEmail = req.authUser!.email!;
      const updated = updateDsarRequest(id, parsed.data, actorEmail);
      if (!updated) {
        return res.status(404).json({ error: 'DSAR ticket not found.' });
      }
      appendAdminAuditLog({
        actorEmail,
        action: 'compliance.dsar_updated',
        category: 'compliance',
        targetType: 'dsar_request',
        targetId: updated.id,
        summary: `Updated DSAR ${updated.id} (${updated.subjectEmail}) to status "${updated.status}".`,
        ipSummary: getClientIpSummary(req),
      });
      return res.status(200).json({ ok: true, request: updated });
    }
  );

  adminRouter.get(
    '/compliance/dsar/:id/export',
    ...elevated,
    requirePermission('audit.export'),
    async (req: AdminAuthRequest, res) => {
      try {
        const id = String(req.params.id || '').trim();
        const state = loadAdminState();
        const ticket = state.dsarRequests.find((r) => r.id === id);
        if (!ticket) {
          return res.status(404).json({ error: 'DSAR ticket not found.' });
        }

        const sb = getSupabaseServerClient(req.authToken);
        const aggregated = await aggregateLiveUsers({
          sb,
          hasServiceRole: hasSupabaseServiceRole(),
          isAdminAccount,
          currentAdmin: req.authUser,
        });
        const matchedUser = aggregated.users.find(
          (u) =>
            u.email.toLowerCase() === ticket.subjectEmail.toLowerCase() ||
            (ticket.subjectUserId && u.id === ticket.subjectUserId)
        );

        const userFeedback = loadFeedbackReports()
          .filter(
            (r) =>
              (r.reporterEmail || '').toLowerCase() === ticket.subjectEmail.toLowerCase() ||
              (matchedUser && r.reporterUserId === matchedUser.id)
          )
          .map((r) => ({
            id: r.id,
            createdAt: r.createdAt,
            category: r.category,
            title: r.title,
            status: r.status,
          }));

        const exportBundle = {
          exportStandard: 'GDPR Art. 15 / Art. 20 Portable Data Package',
          exportedAt: new Date().toISOString(),
          exportedBy: req.authUser!.email!,
          dsarTicket: ticket,
          accountSummary: matchedUser
            ? {
                id: matchedUser.id,
                email: matchedUser.email,
                fullName: matchedUser.fullName,
                planTier: matchedUser.planTier,
                status: matchedUser.status,
                createdAt: matchedUser.createdAt,
                lastSignInAt: matchedUser.lastSignInAt,
                workspaceCount: matchedUser.workspaceCount,
                documentCount: matchedUser.documentCount,
                storageBytes: matchedUser.storageBytes,
              }
            : null,
          submittedFeedbackReports: userFeedback,
          retentionPolicySnapshot: {
            auditLogRetentionDays: state.retentionPolicy.auditLogRetentionDays,
            visitorTelemetryRetentionDays: state.retentionPolicy.visitorTelemetryRetentionDays,
            anonymizeVisitorIps: state.retentionPolicy.anonymizeVisitorIps,
            dpoContactEmail: state.retentionPolicy.dpoContactEmail,
          },
          publishedLegalDocuments: state.legalDocuments.map((d) => ({
            slug: d.slug,
            title: d.title,
            version: d.version,
            effectiveAt: d.effectiveAt,
          })),
        };

        appendAdminAuditLog({
          actorEmail: req.authUser!.email!,
          action: 'compliance.dsar_exported',
          category: 'compliance',
          targetType: 'dsar_request',
          targetId: ticket.id,
          summary: `Exported portable data package for ${ticket.subjectEmail} (DSAR ${ticket.id}).`,
          ipSummary: getClientIpSummary(req),
        });

        return res.status(200).json(exportBundle);
      } catch (err: any) {
        return res.status(500).json({ error: err?.message || 'Failed to export DSAR data package.' });
      }
    }
  );

  adminRouter.get(
    '/compliance/dossier',
    ...elevated,
    requirePermission('audit.export'),
    (req: AdminAuthRequest, res) => {
      const state = loadAdminState();
      const operators = listOperatorRoles();
      const controls = buildComplianceChecks(state);
      const dossier = {
        platform: 'JottingLabs',
        generatedAt: new Date().toISOString(),
        generatedBy: req.authUser!.email!,
        frameworks: state.retentionPolicy.activeFrameworks,
        controls,
        retentionPolicy: state.retentionPolicy,
        legalDocuments: state.legalDocuments,
        rbacGovernance: {
          primaryOwnerEmail: getPrimaryOwnerEmail(),
          totalOperators: operators.length,
          operators: operators.map((o) => ({
            email: o.email,
            role: o.role,
            effectivePermissionsCount: o.effectivePermissions.length,
            assignedBy: o.assignedBy,
            updatedAt: o.updatedAt,
          })),
        },
        dsarSummary: {
          total: state.dsarRequests.length,
          pending: state.dsarRequests.filter((r) => r.status === 'pending').length,
          fulfilled: state.dsarRequests.filter((r) => r.status === 'fulfilled').length,
        },
        recentAuditTrailSample: state.auditLogs.slice(0, 50),
      };

      appendAdminAuditLog({
        actorEmail: req.authUser!.email!,
        action: 'compliance.dossier_exported',
        category: 'compliance',
        targetType: 'compliance_dossier',
        targetId: 'global',
        summary: 'Exported full Legal & Governance Compliance Dossier (JSON).',
        ipSummary: getClientIpSummary(req),
      });

      return res.status(200).json(dossier);
    }
  );

  app.use('/api/admin', adminRouter);
}
