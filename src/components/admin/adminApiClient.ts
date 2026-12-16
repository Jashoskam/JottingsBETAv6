import { ensureSupabaseInitialized, supabase } from '../../lib/supabase';
import type {
  AdminAuditLogEntry,
  AdminBootstrapResponse,
  AdminCompliancePayload,
  AdminEgressAnalyticsPayload,
  AdminFeedbackPayload,
  AdminGovernancePayload,
  AdminLaunchReadinessPayload,
  AdminOverviewPayload,
  AdminPermissionKey,
  AdminRoleId,
  AdminRolesPayload,
  AdminRoutingConfig,
  AdminRoutingDetailsPayload,
  AdminUserInspectionPayload,
  AdminUserRecord,
  BroadcastBannerConfig,
  DataRetentionPolicy,
  DsarRequestRecord,
  DsarRequestType,
  DsarStatus,
  FeedbackStatus,
  LegalProtocolDocument,
  MaintenanceModeConfig,
  OperatorRoleAssignment,
  PlatformFeatureFlags,
  PlatformRuntimePublicConfig,
  UserFeedbackReport,
} from '../../types/admin';
import type { CmsEntryStatus, PlanTier } from '../../types';

export class AdminApiError extends Error {
  status: number;
  code?: string;
  constructor(message: string, status: number, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export async function getActiveSupabaseToken(): Promise<string | null> {
  try {
    await ensureSupabaseInitialized();
    const sb = supabase;
    if (!sb) return null;
    const { data } = await sb.auth.getSession();
    return data?.session?.access_token || null;
  } catch {
    return null;
  }
}

async function adminFetch<T>(
  path: string,
  options: {
    method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
    body?: unknown;
    elevationToken?: string | null;
  } = {}
): Promise<T> {
  const token = await getActiveSupabaseToken();
  const headers: Record<string, string> = {
    Accept: 'application/json',
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  if (options.elevationToken) {
    headers['X-Admin-Elevation'] = options.elevationToken;
  }
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  const resp = await fetch(path, {
    method: options.method || 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    credentials: 'same-origin',
  });

  const payload = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    throw new AdminApiError(
      payload?.error || `Request failed (${resp.status})`,
      resp.status,
      payload?.code
    );
  }
  return payload as T;
}

export async function fetchPlatformRuntimeConfig(): Promise<PlatformRuntimePublicConfig | null> {
  try {
    const resp = await fetch('/api/platform/runtime', {
      method: 'GET',
      headers: { Accept: 'application/json' },
      cache: 'no-store',
    });
    if (!resp.ok) return null;
    return (await resp.json()) as PlatformRuntimePublicConfig;
  } catch {
    return null;
  }
}

export const adminApi = {
  bootstrap(elevationToken?: string | null) {
    return adminFetch<AdminBootstrapResponse>('/api/admin/bootstrap', { elevationToken });
  },
  claimPin(pin: string) {
    return adminFetch<{ elevationToken: string; expiresAt: string; pinStatus: string }>(
      '/api/admin/pin/claim',
      { method: 'POST', body: { pin } }
    );
  },
  verifyPin(pin: string) {
    return adminFetch<{ elevationToken: string; expiresAt: string; pinStatus: string }>(
      '/api/admin/pin/verify',
      { method: 'POST', body: { pin } }
    );
  },
  lockPin(elevationToken: string | null) {
    return adminFetch<{ locked: boolean }>('/api/admin/pin/lock', {
      method: 'POST',
      elevationToken,
    });
  },
  getOverview(elevationToken: string) {
    return adminFetch<AdminOverviewPayload>('/api/admin/overview', { elevationToken });
  },
  getUsers(
    elevationToken: string,
    params: { q?: string; plan?: string; status?: string } = {}
  ) {
    const qs = new URLSearchParams();
    if (params.q) qs.set('q', params.q);
    if (params.plan && params.plan !== 'all') qs.set('plan', params.plan);
    if (params.status && params.status !== 'all') qs.set('status', params.status);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return adminFetch<{ users: AdminUserRecord[]; totalCount: number; sourceMode: string }>(
      `/api/admin/users${suffix}`,
      { elevationToken }
    );
  },
  inspectUser(elevationToken: string, userId: string) {
    return adminFetch<AdminUserInspectionPayload>(
      `/api/admin/users/${encodeURIComponent(userId)}/inspect`,
      { elevationToken }
    );
  },
  updateUserControls(
    elevationToken: string,
    userId: string,
    body: {
      planTierOverride?: PlanTier | null;
      storageQuotaMb?: number | null;
      apiDailyLimit?: number | null;
      suspended?: boolean;
      suspendedReason?: string;
      adminNotes?: string;
    }
  ) {
    return adminFetch<{ ok: boolean }>(
      `/api/admin/users/${encodeURIComponent(userId)}/controls`,
      { method: 'PATCH', body, elevationToken }
    );
  },
  revokeUserSessions(elevationToken: string, userId: string) {
    return adminFetch<{ ok: boolean; revokedAt: string; supabaseRevoked: boolean }>(
      `/api/admin/users/${encodeURIComponent(userId)}/revoke-sessions`,
      { method: 'POST', elevationToken }
    );
  },
  verifyUserEmail(elevationToken: string, userId: string) {
    return adminFetch<{ ok: boolean; email: string; emailConfirmedAt: string }>(
      `/api/admin/users/${encodeURIComponent(userId)}/verify-email`,
      { method: 'POST', elevationToken }
    );
  },
  updateUserCredentials(
    elevationToken: string,
    userId: string,
    body: {
      newEmail?: string;
      markEmailVerified?: boolean;
      newPassword?: string;
    }
  ) {
    return adminFetch<{
      ok: boolean;
      email: string;
      emailConfirmedAt: string | null;
      passwordChanged: boolean;
      refreshedElevationToken: string | null;
      refreshedElevationExpiresAt: string | null;
    }>(`/api/admin/users/${encodeURIComponent(userId)}/credentials`, {
      method: 'PATCH',
      body,
      elevationToken,
    });
  },
  setUserAdminRole(elevationToken: string, userId: string, email: string, grantAdmin: boolean) {
    return adminFetch<{ ok: boolean; isAdmin: boolean }>(
      `/api/admin/users/${encodeURIComponent(userId)}/admin-role`,
      { method: 'POST', body: { email, grantAdmin }, elevationToken }
    );
  },
  getEgressAnalytics(elevationToken: string, days: 7 | 14 | 30 = 14) {
    return adminFetch<AdminEgressAnalyticsPayload>(`/api/admin/analytics/egress?days=${days}`, {
      elevationToken,
    });
  },
  getControls(elevationToken: string) {
    return adminFetch<{
      featureFlags: PlatformFeatureFlags;
      maintenanceMode: MaintenanceModeConfig;
      broadcastBanner: BroadcastBannerConfig;
      updatedAt: string;
    }>('/api/admin/controls', { elevationToken });
  },
  updateControls(
    elevationToken: string,
    body: {
      featureFlags?: Partial<PlatformFeatureFlags>;
      maintenanceMode?: Partial<MaintenanceModeConfig>;
      broadcastBanner?: Partial<BroadcastBannerConfig>;
    }
  ) {
    return adminFetch<{
      featureFlags: PlatformFeatureFlags;
      maintenanceMode: MaintenanceModeConfig;
      broadcastBanner: BroadcastBannerConfig;
      updatedAt: string;
    }>('/api/admin/controls', { method: 'PATCH', body, elevationToken });
  },
  getGovernance(elevationToken: string) {
    return adminFetch<AdminGovernancePayload>('/api/admin/governance', { elevationToken });
  },
  revokeCanvasKey(elevationToken: string, keyId: string) {
    return adminFetch<{ ok: boolean }>(
      `/api/admin/governance/canvas-keys/${encodeURIComponent(keyId)}/revoke`,
      { method: 'POST', elevationToken }
    );
  },
  updateCanvasKeyLimit(elevationToken: string, keyId: string, customDailyLimit: number | null) {
    return adminFetch<{ ok: boolean }>(
      `/api/admin/governance/canvas-keys/${encodeURIComponent(keyId)}/limit`,
      { method: 'PATCH', body: { customDailyLimit }, elevationToken }
    );
  },
  updateCmsEntryStatus(elevationToken: string, entryId: string, status: CmsEntryStatus) {
    return adminFetch<{ ok: boolean }>(
      `/api/admin/governance/cms-entries/${encodeURIComponent(entryId)}/status`,
      { method: 'PATCH', body: { status }, elevationToken }
    );
  },
  revokeCmsKey(elevationToken: string, keyId: string) {
    return adminFetch<{ ok: boolean }>(
      `/api/admin/governance/cms-keys/${encodeURIComponent(keyId)}/revoke`,
      { method: 'POST', elevationToken }
    );
  },
  getAuditLogs(
    elevationToken: string,
    params: { q?: string; category?: string; limit?: number } = {}
  ) {
    const qs = new URLSearchParams();
    if (params.q) qs.set('q', params.q);
    if (params.category && params.category !== 'all') qs.set('category', params.category);
    if (params.limit) qs.set('limit', String(params.limit));
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return adminFetch<{ logs: AdminAuditLogEntry[]; totalCount: number }>(
      `/api/admin/audit-logs${suffix}`,
      { elevationToken }
    );
  },
  getRouting(elevationToken: string) {
    return adminFetch<AdminRoutingDetailsPayload>('/api/admin/routing', { elevationToken });
  },
  updateRouting(elevationToken: string, body: Partial<AdminRoutingConfig>) {
    return adminFetch<{ ok: boolean; routingConfig: AdminRoutingConfig }>('/api/admin/routing', {
      method: 'PATCH',
      body,
      elevationToken,
    });
  },
  verifyDns(elevationToken: string, domain?: string) {
    return adminFetch<{
      checkedHost: string;
      resolved: boolean;
      cnameRecords: string[];
      aRecords: string[];
      message: string;
    }>('/api/admin/routing/verify-dns', {
      method: 'POST',
      body: domain ? { domain } : {},
      elevationToken,
    });
  },
  getLaunchReadiness(elevationToken: string) {
    return adminFetch<AdminLaunchReadinessPayload>('/api/admin/launch-readiness', {
      elevationToken,
    });
  },
  getFeedback(elevationToken: string) {
    return adminFetch<AdminFeedbackPayload>('/api/admin/feedback', {
      elevationToken,
    });
  },
  updateFeedback(
    elevationToken: string,
    id: string,
    body: { status?: FeedbackStatus; adminNotes?: string }
  ) {
    return adminFetch<{ ok: boolean; report: UserFeedbackReport }>(
      `/api/admin/feedback/${encodeURIComponent(id)}`,
      { method: 'PATCH', body, elevationToken }
    );
  },
  deleteFeedback(elevationToken: string, id: string) {
    return adminFetch<{ ok: boolean }>(`/api/admin/feedback/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      elevationToken,
    });
  },
  // Power Distribution & RBAC
  getRoles(elevationToken: string) {
    return adminFetch<AdminRolesPayload>('/api/admin/roles', { elevationToken });
  },
  assignOperatorRole(
    elevationToken: string,
    body: {
      email: string;
      role: AdminRoleId;
      customGrants?: AdminPermissionKey[];
      customRevokes?: AdminPermissionKey[];
      notes?: string;
    }
  ) {
    return adminFetch<{ ok: boolean; assignment: OperatorRoleAssignment }>(
      '/api/admin/roles/assign',
      { method: 'POST', body, elevationToken }
    );
  },
  revokeOperatorRole(elevationToken: string, email: string) {
    return adminFetch<{ ok: boolean }>(
      `/api/admin/roles/${encodeURIComponent(email)}`,
      { method: 'DELETE', elevationToken }
    );
  },
  // Legal & Compliance Protocols
  getCompliance(elevationToken: string) {
    return adminFetch<AdminCompliancePayload>('/api/admin/compliance', { elevationToken });
  },
  updateRetentionPolicy(
    elevationToken: string,
    body: Partial<
      Pick<
        DataRetentionPolicy,
        | 'auditLogRetentionDays'
        | 'visitorTelemetryRetentionDays'
        | 'feedbackScreenshotRetentionDays'
        | 'trashedDocumentRetentionDays'
        | 'anonymizeVisitorIps'
        | 'requireReconsentOnPolicyBump'
        | 'dpoContactEmail'
        | 'legalEntityName'
      >
    >
  ) {
    return adminFetch<{ ok: boolean; retentionPolicy: DataRetentionPolicy }>(
      '/api/admin/compliance/retention',
      { method: 'PATCH', body, elevationToken }
    );
  },
  bumpLegalDocVersion(
    elevationToken: string,
    docId: string,
    body: { version?: string; summary?: string; mandatoryConsent?: boolean }
  ) {
    return adminFetch<{ ok: boolean; document: LegalProtocolDocument }>(
      `/api/admin/compliance/legal-docs/${encodeURIComponent(docId)}/bump`,
      { method: 'POST', body, elevationToken }
    );
  },
  createDsarRequest(
    elevationToken: string,
    body: {
      subjectEmail: string;
      requestType: DsarRequestType;
      jurisdiction: 'GDPR' | 'CCPA/CPRA' | 'DPDP India' | 'General';
      notes?: string;
    }
  ) {
    return adminFetch<{ ok: boolean; request: DsarRequestRecord }>(
      '/api/admin/compliance/dsar',
      { method: 'POST', body, elevationToken }
    );
  },
  updateDsarRequest(
    elevationToken: string,
    id: string,
    body: { status?: DsarStatus; notes?: string; assignedTo?: string }
  ) {
    return adminFetch<{ ok: boolean; request: DsarRequestRecord }>(
      `/api/admin/compliance/dsar/${encodeURIComponent(id)}`,
      { method: 'PATCH', body, elevationToken }
    );
  },
  exportDsarData(elevationToken: string, id: string) {
    return adminFetch<Record<string, unknown>>(
      `/api/admin/compliance/dsar/${encodeURIComponent(id)}/export`,
      { elevationToken }
    );
  },
  getComplianceDossier(elevationToken: string) {
    return adminFetch<Record<string, unknown>>('/api/admin/compliance/dossier', {
      elevationToken,
    });
  },
};
