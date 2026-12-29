import type { CmsEntryStatus, PlanTier } from '../types';

export type AdminModuleId =
  | 'overview'
  | 'users'
  | 'feedback'
  | 'analytics'
  | 'roles'
  | 'compliance'
  | 'controls'
  | 'governance'
  | 'audit'
  | 'routing';

export type EgressCategory =
  | 'documents'
  | 'authProfile'
  | 'canvasApi'
  | 'codeRunner'
  | 'ai'
  | 'cmsAssets'
  | 'other';

export interface PlatformFeatureFlags {
  codeRunner: boolean;
  aiAssistant: boolean;
  canvasEmbeds: boolean;
  newSignups: boolean;
  publicSharing: boolean;
}

export interface MaintenanceModeConfig {
  enabled: boolean;
  message: string;
  scheduledWindow: string;
  allowAdmins: boolean;
}

export type BroadcastSeverity = 'info' | 'warning' | 'incident';

export interface BroadcastBannerConfig {
  enabled: boolean;
  severity: BroadcastSeverity;
  message: string;
  ctaLabel: string;
  ctaUrl: string;
}

export interface AdminRoutingConfig {
  productionRootDomain: string;
  enforceSubdomainRedirect: boolean;
}

export interface PlatformRuntimePublicConfig {
  featureFlags: PlatformFeatureFlags;
  maintenanceMode: MaintenanceModeConfig;
  broadcastBanner: BroadcastBannerConfig;
  routingConfig: AdminRoutingConfig;
  hostInfo: {
    detectedHost: string;
    isAdminSubdomain: boolean;
    isCustomDomain: boolean;
    suggestedAdminUrl: string;
    suggestedAppUrl: string;
  };
  updatedAt: string;
}

export interface AdminUserOverride {
  userId: string;
  planTierOverride?: PlanTier | null;
  storageQuotaMb?: number | null;
  apiDailyLimit?: number | null;
  suspended?: boolean;
  suspendedReason?: string;
  suspendedAt?: string | null;
  adminNotes?: string;
  sessionRevokedAfter?: string | null;
  updatedAt: string;
  updatedBy: string;
}

export type AuditLogCategory =
  | 'auth'
  | 'users'
  | 'roles'
  | 'compliance'
  | 'controls'
  | 'governance'
  | 'routing'
  | 'security'
  | 'feedback';

export interface AdminAuditLogEntry {
  id: string;
  timestamp: string;
  actorEmail: string;
  action: string;
  category: AuditLogCategory;
  targetType: string;
  targetId: string;
  summary: string;
  metadata?: Record<string, unknown>;
  ipSummary?: string;
}

export interface DailyEgressBucket {
  date: string; // YYYY-MM-DD
  totalBytes: number;
  requests: number;
  categories: Record<EgressCategory, number>;
  activeUserIds: string[];
}

export type AdminRoleId =
  | 'super_admin'
  | 'ops_admin'
  | 'compliance_officer'
  | 'support_moderator'
  | 'security_auditor';

export type AdminPermissionKey =
  | 'overview.view'
  | 'users.manage'
  | 'roles.assign'
  | 'flags.manage'
  | 'governance.manage'
  | 'compliance.manage'
  | 'audit.export'
  | 'feedback.triage'
  | 'routing.manage';

export interface AdminBootstrapResponse {
  authenticated: boolean;
  email: string | null;
  userId: string | null;
  isAllowlistedAdmin: boolean;
  operatorRole?: AdminRoleId;
  operatorRoleLabel?: string;
  operatorPermissions?: AdminPermissionKey[];
  pinStatus: 'env_configured' | 'claimed' | 'unclaimed';
  pinElevated: boolean;
  elevationExpiresAt: string | null;
  hostContext: {
    detectedHost: string;
    isAdminSubdomain: boolean;
    isCustomDomain: boolean;
    productionRootDomain: string;
    enforceSubdomainRedirect: boolean;
  };
  supabaseAdminConnected: boolean;
}

export type OnboardingExperienceStatus = 'not_started' | 'in_progress' | 'completed' | 'skipped';

export interface UserOnboardingRecord {
  userId: string;
  email?: string;
  status: OnboardingExperienceStatus;
  stepReached: number;
  totalSteps: number;
  startedAt: string;
  completedAt: string | null;
  updatedAt: string;
}

export interface AdminUserRecord {
  id: string;
  email: string;
  fullName: string;
  avatarUrl?: string | null;
  planTier: PlanTier;
  basePlanTier: PlanTier;
  isAdmin: boolean;
  isPrimaryOwner?: boolean;
  status: 'active' | 'suspended';
  suspendedReason?: string;
  emailConfirmedAt: string | null;
  emailVerified: boolean;
  authProviders: string[];
  createdAt: string | null;
  lastSignInAt: string | null;
  lastSeenAt: string | null;
  workspaceCount: number;
  documentCount: number;
  storageBytes: number;
  storageQuotaBytes: number;
  customStorageQuotaMb: number | null;
  apiDailyLimit: number | null;
  apiKeyCount: number;
  egressBytes30d: number;
  requests30d: number;
  adminNotes: string;
  onboardingStatus: OnboardingExperienceStatus;
  onboardingStepReached: number;
  onboardingTotalSteps: number;
  onboardingCompletedAt: string | null;
  onboardingUpdatedAt: string | null;
}

export interface AdminUserInspectionPayload {
  user: AdminUserRecord;
  workspaces: Array<{
    id: string;
    name: string;
    description?: string;
    documentCount: number;
    createdAt?: string | null;
  }>;
  documents: Array<{
    id: string;
    title: string;
    workspaceId?: string | null;
    blockCount: number;
    sizeBytes: number;
    updatedAt?: string | null;
    isTrashed?: boolean;
  }>;
  canvasApiKeys: Array<{
    id: string;
    name: string;
    maskedKey: string;
    tier: PlanTier;
    status: 'active' | 'revoked';
    requestCount: number;
    customDailyLimit?: number | null;
    createdAt: string;
    lastUsedAt?: string | null;
  }>;
  recentAuditLogs: AdminAuditLogEntry[];
  sourceMode: 'supabase_live' | 'hybrid_fallback';
}

export interface ActivityHeatmapPayload {
  days: string[]; // ['Sun', 'Mon', ..., 'Sat']
  matrix: number[][]; // 7 x 24
  maxCell: number;
  totalEvents: number;
  peakDayLabel: string;
  peakHourLabel: string;
}

export interface CalendarHeatmapCell {
  date: string;
  label: string;
  requests: number;
  egressBytes: number;
  activeUsers: number;
  level: 0 | 1 | 2 | 3 | 4;
}

export interface AdminOverviewPayload {
  launch?: Record<string, number>;
  kpis: {
    totalUsers: number;
    activeUsers24h: number;
    activeUsers7d: number;
    activeUsers30d: number;
    suspendedUsers: number;
    paidOrElevatedUsers: number;
    totalWorkspaces: number;
    totalDocuments: number;
    totalStorageBytes: number;
    supabaseDbLimitBytes: number;
    egressBytes30d: number;
    supabaseEgressLimitBytes: number;
    totalRequests30d: number;
    activeCanvasKeys: number;
    publishedCmsEntries: number;
    openFeedbackCount?: number;
    liveVisitorsCount?: number;
  };
  dailySeries: Array<{
    date: string;
    label: string;
    activeUsers: number;
    requests: number;
    egressMb: number;
    egressBytes: number;
  }>;
  activityHeatmap?: ActivityHeatmapPayload;
  calendarHeatmap?: CalendarHeatmapCell[];
  planDistribution?: Array<{
    tier: PlanTier;
    label: string;
    count: number;
    storageBytes: number;
  }>;
  subsystemRadar?: Array<{
    subsystem: string;
    category: EgressCategory;
    sharePct: number;
    bytes: number;
  }>;
  governanceSummary?: {
    totalOperators: number;
    superAdminCount: number;
    pendingDsarCount: number;
    compliancePassedCount: number;
    complianceTotalCount: number;
    ipAnonymizationEnabled: boolean;
  };
  runtime: {
    maintenanceEnabled: boolean;
    bannerEnabled: boolean;
    disabledFlagsCount: number;
    uptimeSec: number;
    rssMb: number;
    heapUsedMb: number;
    supabaseAdminConnected: boolean;
    aiConfigured: boolean;
    emailConfigured: boolean;
    environment: string;
  };
  recentAuditLogs: AdminAuditLogEntry[];
  generatedAt: string;
}

export interface AdminEgressAnalyticsPayload {
  days: number;
  cycleSummary: {
    usedEgressBytes: number;
    freeTierEgressLimitBytes: number;
    egressPctUsed: number;
    usedDbStorageBytes: number;
    freeTierDbLimitBytes: number;
    dbPctUsed: number;
    totalRequests: number;
    avgDailyEgressBytes: number;
    projected30dEgressBytes: number;
  };
  dailyBreakdown: Array<{
    date: string;
    label: string;
    totalBytes: number;
    totalMb: number;
    requests: number;
    activeUsers: number;
    documentsMb: number;
    authProfileMb: number;
    canvasApiMb: number;
    codeRunnerMb: number;
    aiMb: number;
    cmsAssetsMb: number;
    otherMb: number;
  }>;
  categoryTotals: Array<{
    category: EgressCategory;
    label: string;
    bytes: number;
    sharePct: number;
  }>;
  topConsumers: Array<{
    userId: string;
    email: string;
    planTier: PlanTier;
    egressBytes: number;
    storageBytes: number;
    requests: number;
    lastSeenAt: string | null;
  }>;
}

export interface AdminGovernancePayload {
  canvas: {
    totalKeys: number;
    activeKeys: number;
    totalRequests: number;
    activeSessions: number;
    keys: Array<{
      id: string;
      ownerId: string;
      ownerEmail: string;
      name: string;
      maskedKey: string;
      tier: PlanTier;
      scopes: string[];
      allowedOrigins: string[];
      status: 'active' | 'revoked';
      requestCount: number;
      dailyCallsToday: number;
      effectiveDailyLimit: number;
      customDailyLimit: number | null;
      createdAt: string;
      lastUsedAt: string | null;
    }>;
  };
  cms: {
    totalEntries: number;
    publishedEntries: number;
    draftEntries: number;
    archivedEntries: number;
    activeApiKeys: number;
    entries: Array<{
      id: string;
      title: string;
      slug: string;
      collection: string;
      status: CmsEntryStatus;
      authorName: string;
      updatedAt: string;
      publishedAt?: string | null;
    }>;
    apiKeys: Array<{
      id: string;
      name: string;
      maskedKey: string;
      scopes: string[];
      isActive: boolean;
      requestCount: number;
      createdAt: string;
      lastUsedAt?: string | null;
    }>;
  };
}

export interface AdminRoutingDetailsPayload {
  detectedHost: string;
  detectedProtocol: string;
  isAdminSubdomain: boolean;
  isCustomDomain: boolean;
  isPreviewHost: boolean;
  productionRootDomain: string;
  enforceSubdomainRedirect: boolean;
  targetAdminDomain: string;
  targetAppDomain: string;
  dnsRecords: Array<{
    type: 'CNAME' | 'TXT';
    host: string;
    value: string;
    purpose: string;
  }>;
  supabaseRedirectUrls: string[];
  corsAllowlistSuggestion: string;
}

export type LaunchCheckStatus = 'pass' | 'warn' | 'fail';

export interface AdminLaunchReadinessCheck {
  id: string;
  label: string;
  envKey?: string;
  required: boolean;
  status: LaunchCheckStatus;
  detail: string;
  remediation?: string;
}

export interface AdminLaunchReadinessTableCheck {
  table: string;
  required: boolean;
  exists: boolean;
  rowCount: number | null;
  detail: string;
}

export interface AdminLaunchReadinessPayload {
  overallStatus: 'ready' | 'action_required' | 'blocked';
  readyCount: number;
  warnCount: number;
  failCount: number;
  totalChecks: number;
  checks: AdminLaunchReadinessCheck[];
  tables: AdminLaunchReadinessTableCheck[];
  envTemplate: string;
  checkedAt: string;
}

export type FeedbackCategory = 'bug' | 'ui' | 'performance' | 'feature' | 'other';
export type FeedbackSeverity = 'low' | 'medium' | 'high' | 'critical';
export type FeedbackStatus = 'open' | 'in_progress' | 'resolved' | 'dismissed';

export interface UserFeedbackReport {
  id: string;
  createdAt: string;
  updatedAt: string;
  status: FeedbackStatus;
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
  adminNotes: string;
  resolvedAt: string | null;
  resolvedBy: string | null;
}

export interface LiveTrafficVisitor {
  key: string;
  ipSummary: string;
  country: string | null;
  userId: string | null;
  userEmail: string | null;
  lastPath: string;
  lastMethod: string;
  lastStatusCode: number;
  userAgentShort: string;
  requests: number;
  bytes: number;
  firstSeenAt: string;
  lastSeenAt: string;
}

export interface AdminFeedbackPayload {
  reports: UserFeedbackReport[];
  summary: {
    total: number;
    open: number;
    inProgress: number;
    resolved: number;
    dismissed: number;
  };
  liveVisitors: LiveTrafficVisitor[];
  trafficSummary: {
    uniqueIpsTracked: number;
    activeLast15m: number;
    authenticatedVisitors: number;
    totalObservedRequests: number;
  };
  generatedAt: string;
}

// ============================================================================
// Power Distribution & Role-Based Access Control (RBAC)
// ============================================================================

export interface AdminPermissionDefinition {
  key: AdminPermissionKey;
  label: string;
  domain: 'Observe' | 'Control' | 'Govern';
  riskLevel: 'low' | 'medium' | 'high';
  description: string;
}

export interface AdminRoleDefinition {
  id: AdminRoleId;
  label: string;
  tierRank: number; // Higher = more privileged (5 = super_admin, 1 = security_auditor)
  summary: string;
  defaultPermissions: AdminPermissionKey[];
  canAssignRoles: boolean;
  immutableForOwner?: boolean;
}

export interface OperatorRoleAssignment {
  email: string;
  role: AdminRoleId;
  customGrants: AdminPermissionKey[];
  customRevokes: AdminPermissionKey[];
  notes: string;
  assignedBy: string;
  assignedAt: string;
  updatedAt: string;
  isPrimaryOwner: boolean;
  effectivePermissions: AdminPermissionKey[];
}

export interface AdminRolesPayload {
  actorEmail: string;
  actorRole: AdminRoleId;
  actorPermissions: AdminPermissionKey[];
  primaryOwnerEmail: string;
  roleDefinitions: AdminRoleDefinition[];
  permissionCatalog: AdminPermissionDefinition[];
  operators: OperatorRoleAssignment[];
  powerSummary: {
    totalOperators: number;
    superAdminCount: number;
    delegatedOperatorsCount: number;
    customOverridesCount: number;
    separationOfDutiesHealthy: boolean;
    separationOfDutiesNote: string;
    roleDistribution: Array<{ role: AdminRoleId; label: string; count: number }>;
  };
  generatedAt: string;
}

// ============================================================================
// Legal & Data-Protection Compliance Protocols (GDPR, CCPA/CPRA, DPDP, SOC 2)
// ============================================================================

export type DsarRequestType = 'access_export' | 'erasure' | 'rectification' | 'restriction';
export type DsarStatus = 'pending' | 'in_review' | 'fulfilled' | 'rejected';

export interface DsarRequestRecord {
  id: string;
  subjectEmail: string;
  subjectUserId: string | null;
  requestType: DsarRequestType;
  jurisdiction: 'GDPR' | 'CCPA/CPRA' | 'DPDP India' | 'General';
  status: DsarStatus;
  createdAt: string;
  updatedAt: string;
  dueAt: string; // Statutory 30-day deadline
  requestedBy: string;
  assignedTo: string;
  notes: string;
  fulfilledAt: string | null;
  fulfilledBy: string | null;
}

export interface DataRetentionPolicy {
  auditLogRetentionDays: number;
  visitorTelemetryRetentionDays: number;
  feedbackScreenshotRetentionDays: number;
  trashedDocumentRetentionDays: number;
  anonymizeVisitorIps: boolean;
  requireReconsentOnPolicyBump: boolean;
  dpoContactEmail: string;
  legalEntityName: string;
  activeFrameworks: string[];
  updatedAt: string;
  updatedBy: string;
}

export interface LegalProtocolDocument {
  id: string;
  slug: string;
  title: string;
  version: string;
  effectiveAt: string;
  mandatoryConsent: boolean;
  frameworks: string[];
  summary: string;
  updatedBy: string;
}

export interface LegalConsentRecord {
  id: string;
  userId: string;
  email: string;
  documentSlug: string;
  documentVersion: string;
  acceptedAt: string;
  source: 'supabase_live' | 'recorded';
  ipSummary?: string;
}

export interface ComplianceControlCheck {
  id: string;
  framework: string;
  articleRef: string;
  title: string;
  status: 'pass' | 'warn';
  detail: string;
}

export interface AdminCompliancePayload {
  retentionPolicy: DataRetentionPolicy;
  legalDocuments: LegalProtocolDocument[];
  dsarRequests: DsarRequestRecord[];
  dsarSummary: {
    total: number;
    pending: number;
    inReview: number;
    fulfilled: number;
    overdue: number;
  };
  consentLogs: LegalConsentRecord[];
  consentSourceMode: 'supabase_live' | 'local_registry';
  controls: ComplianceControlCheck[];
  controlsSummary: {
    passed: number;
    warn: number;
    total: number;
  };
  canManageCompliance: boolean;
  generatedAt: string;
}
