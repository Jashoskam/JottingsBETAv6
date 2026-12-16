// ============================================================================
// JottingLabs Universal Agentic Creative Workspace — Canonical Domain Types
// ============================================================================

export type StudioWorkspaceScope = 'private' | 'shared';

export type AgentTaskStatus =
  | 'pending'
  | 'planning'
  | 'waiting_approval'
  | 'running'
  | 'paused'
  | 'completed'
  | 'failed'
  | 'cancelled';

export type PermissionCapability =
  | 'read'
  | 'write'
  | 'execute'
  | 'network'
  | 'app_control';

export type RiskClassification = 'safe' | 'moderate' | 'privileged' | 'destructive';

export type ToolAvailabilityStatus =
  | 'available'
  | 'bridge_required'
  | 'plugin_required'
  | 'auth_required'
  | 'unavailable';

export interface ToolDescriptor {
  id: string;
  name: string;
  description: string;
  category: 'workspace' | 'bridge' | 'mcp' | 'creative_app' | 'media' | 'computer_use';
  inputSchema: Record<string, unknown>;
  outputSchema: Record<string, unknown>;
  requiredPermissions: PermissionCapability[];
  supportedOS: Array<'darwin' | 'win32' | 'linux' | 'web'>;
  appDependencies: string[];
  timeoutMs: number;
  riskLevel: RiskClassification;
  availability: ToolAvailabilityStatus;
  unavailableReason?: string;
  source: 'native' | 'mcp' | 'bridge' | 'adapter';
  mcpServerId?: string;
}

export interface McpServerConfig {
  id: string;
  name: string;
  transport: 'http' | 'stdio';
  endpointOrCommand: string;
  args?: string[];
  status: 'connected' | 'disconnected' | 'error' | 'bridge_required';
  discoveredTools: string[];
  lastCheckedAt?: string;
  error?: string;
}

export type CanvasNodeKind =
  | 'frame'
  | 'image'
  | 'svg'
  | 'video'
  | 'audio'
  | 'document'
  | 'code'
  | 'html'
  | 'model3d'
  | 'native_app'
  | 'slides'
  | 'sheet'
  | 'artboard'
  | 'note'
  | 'portal'
  | 'custom_tool'
  | 'generative_ui';

export interface VisualAnnotation {
  id: string;
  nodeId: string;
  kind: 'freehand' | 'arrow' | 'highlight' | 'box' | 'text' | 'region';
  color: string;
  // Normalized 0..1 coordinates relative to target asset/node bounds
  x: number;
  y: number;
  width?: number;
  height?: number;
  x2?: number;
  y2?: number;
  points?: Array<{ x: number; y: number }>;
  label?: string;
  videoTimestampSec?: number;
  frameIndex?: number;
  createdAt: string;
  createdBy?: string;
}

export interface AnnotationContextPayload {
  annotationId: string;
  nodeId: string;
  artifactId?: string;
  kind: VisualAnnotation['kind'];
  normalizedBounds: { x: number; y: number; width: number; height: number };
  videoTimestampSec?: number;
  frameIndex?: number;
  instruction?: string;
  cropDataUrl?: string;
}

export type ArtifactKind =
  | 'image'
  | 'svg'
  | 'video'
  | 'audio'
  | 'document'
  | 'code'
  | 'html'
  | 'model3d'
  | 'native_blend'
  | 'native_psd'
  | 'native_ai'
  | 'native_fig'
  | 'native_aep'
  | 'native_prproj'
  | 'native_drp'
  | 'workflow'
  | 'reference';

export interface ArtifactVersion {
  version: number;
  createdAt: string;
  createdBy: string;
  summary: string;
  content?: string;
  url?: string;
  localPath?: string;
  byteSize?: number;
}

export interface StudioArtifact {
  id: string;
  projectId: string;
  title: string;
  kind: ArtifactKind;
  sourceApplication: string;
  generationTaskId?: string;
  fileLocation?: string;
  url?: string;
  mimeType: string;
  version: number;
  parentArtifactId?: string;
  dependencyIds?: string[];
  editableNativeFormat: boolean;
  previewUrl?: string;
  content?: string;
  metadata?: Record<string, unknown>;
  versions: ArtifactVersion[];
  createdAt: string;
  updatedAt: string;
}

export interface LiveAppConnectionState {
  appId: string;
  appName: string;
  transport: 'websocket' | 'local_bridge' | 'mcp' | 'sandbox';
  status: 'connected' | 'synced' | 'bridge_ready' | 'error';
  channel: string;
  lastSyncedAt: string;
  lastSummary?: string;
  lastOutput?: string;
  revision?: number;
  pluginPayload?: Record<string, unknown>;
}

export interface StudioCanvasNode {
  id: string;
  projectId: string;
  kind: CanvasNodeKind;
  title: string;
  x: number;
  y: number;
  width: number;
  height: number;
  zIndex: number;
  parentFrameId?: string | null;
  groupId?: string | null;
  locked?: boolean;
  accent?: string;
  artifactId?: string;
  sourceApplication?: string;
  mimeType?: string;
  mediaUrl?: string;
  thumbnailUrl?: string;
  localFilePath?: string;
  editableNative?: boolean;
  content?: string;
  language?: string;
  annotations?: VisualAnnotation[];
  liveAppConnection?: LiveAppConnectionState;
  // Legacy / structured studio payloads preserved
  slides?: Array<{
    id: string;
    eyebrow: string;
    headline: string;
    bullets: string[];
    theme: 'obsidian' | 'ivory' | 'cobalt' | 'emerald' | 'amber';
  }>;
  activeSlideIndex?: number;
  sheetData?: string[][];
  artboard?: {
    eyebrow: string;
    headline: string;
    subcopy: string;
    cta: string;
    gradient: string;
    aspect: '16:9' | '1:1' | '4:5';
  };
  noteText?: string;
  portalUrl?: string;
  portalAppName?: string;
  customToolId?: string;
  customHtml?: string;
  generativeUiSpec?: GenerativeUiBlockSpec;
  metadata?: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

export interface StudioWireEdge {
  id: string;
  fromNodeId: string;
  toNodeId: string;
  label?: string;
}

export interface StudioProject {
  id: string;
  title: string;
  description?: string;
  scope: StudioWorkspaceScope;
  workspaceName: string;
  thumbnailUrl?: string;
  updatedAt: string;
  createdAt: string;
  nodes: StudioCanvasNode[];
  edges: StudioWireEdge[];
  artifacts: StudioArtifact[];
  brandKitId?: string | null;
  connectedApps: string[];
  shareRole?: 'owner' | 'editor' | 'viewer';
  shareSlug?: string;
}

// ============================================================================
// Agent Orchestration DAG Types
// ============================================================================

export interface RetryPolicy {
  maxRetries: number;
  backoffMs: number;
}

export interface AgentTaskNode {
  id: string;
  runId: string;
  projectId: string;
  title: string;
  actionSummary: string;
  toolId: string;
  dependencies: string[];
  requiredCapabilities: PermissionCapability[];
  inputs: Record<string, unknown>;
  outputs?: Record<string, unknown>;
  status: AgentTaskStatus;
  riskLevel: RiskClassification;
  requiresApproval: boolean;
  approved?: boolean;
  approvalReason?: string;
  estimatedCostLabel?: string;
  retryPolicy: RetryPolicy;
  attempts: number;
  timeoutMs: number;
  error?: string;
  createdAt: string;
  startedAt?: string;
  completedAt?: string;
}

export interface AgentRunRecord {
  id: string;
  projectId: string;
  userId: string;
  objective: string;
  providerId: string;
  model: string;
  status: AgentTaskStatus;
  tasks: AgentTaskNode[];
  summary?: string;
  appBadges: string[];
  durationMs?: number;
  createdAt: string;
  updatedAt: string;
  completedAt?: string;
  error?: string;
}

export type AgentStreamEvent =
  | { type: 'run:created' | 'run:updated' | 'run:completed' | 'run:failed' | 'run:cancelled' | 'run:paused'; run: AgentRunRecord }
  | { type: 'task:updated'; runId: string; task: AgentTaskNode }
  | { type: 'approval:required'; runId: string; task: AgentTaskNode }
  | { type: 'assistant:delta'; runId: string; delta: string }
  | { type: 'artifact:created'; runId: string; artifact: StudioArtifact };

// ============================================================================
// Universal AI Provider Types
// ============================================================================

export type UniversalProviderKind =
  | 'gemini'
  | 'chatgpt-codex'
  | 'claude-code'
  | 'ollama'
  | 'local-openai'
  | 'openai-api'
  | 'anthropic-api';

export interface ProviderCapabilities {
  streaming: boolean;
  structuredOutputs: boolean;
  toolCalling: boolean;
  multimodalInput: boolean;
  continuation: boolean;
  cancellation: boolean;
  modelSelection: boolean;
  usageLimitDetection: boolean;
  subscriptionBacked: boolean;
}

export interface UniversalProviderStatus {
  id: UniversalProviderKind;
  name: string;
  authMode: 'server-env' | 'local-cli-subscription' | 'local-loopback' | 'user-api-key';
  available: boolean;
  statusReason: string;
  fallbackSuggestion?: string;
  models: string[];
  defaultModel: string;
  capabilities: ProviderCapabilities;
}

// ============================================================================
// Brand Kit & Persistent Memory Types
// ============================================================================

export interface BrandKitConfig {
  id: string;
  name: string;
  tagline?: string;
  logos: Array<{ id: string; name: string; url: string; minWidthPx?: number; clearSpaceRatio?: number }>;
  palette: Array<{ name: string; hex: string; role: 'primary' | 'secondary' | 'accent' | 'neutral'; forbidden?: boolean }>;
  typography: {
    displayFont: string;
    bodyFont: string;
    monoFont?: string;
    minBodySizePx: number;
    forbiddenFonts?: string[];
  };
  photographyGuidelines: string;
  toneOfVoice: string;
  layoutRules: string[];
  restrictedElements: string[];
  namingConventionRegex?: string;
  requiredDimensions?: Array<{ label: string; width: number; height: number }>;
  updatedAt: string;
}

export interface BrandViolation {
  id: string;
  rule: string;
  severity: 'error' | 'warning';
  deterministic: boolean;
  targetNodeId?: string;
  message: string;
  proposedCorrection: string;
  overridden?: boolean;
}

export interface BrandComplianceReport {
  brandKitId: string;
  brandKitName: string;
  checkedAt: string;
  passed: boolean;
  score: number;
  violations: BrandViolation[];
}

export type MemoryScope = 'session' | 'project' | 'user' | 'brand';

export interface MemoryRecord {
  id: string;
  scope: MemoryScope;
  projectId?: string;
  brandKitId?: string;
  key: string;
  value: string;
  source: string;
  confidence: number;
  enabled: boolean;
  createdAt: string;
  updatedAt: string;
}

// ============================================================================
// Workflow Templates, Generative UI, Bridge & App Adapters
// ============================================================================

export interface WorkflowStepTemplate {
  id: string;
  title: string;
  toolId: string;
  appId?: string;
  dependsOn: string[];
  description: string;
  requiresApproval?: boolean;
}

export interface WorkflowTemplate {
  id: string;
  name: string;
  category: string;
  description: string;
  inputs: Array<{ key: string; label: string; type: 'text' | 'select' | 'color' | 'file'; defaultValue?: string; options?: string[] }>;
  requiredTools: string[];
  outputDefinitions: string[];
  steps: WorkflowStepTemplate[];
  isBuiltin: boolean;
  updatedAt: string;
}

export type GenerativeUiKind =
  | 'form'
  | 'table'
  | 'chart'
  | 'slider'
  | 'palette'
  | 'comparison'
  | 'file_card'
  | 'timeline'
  | 'media_preview'
  | 'viewer_3d'
  | 'approval'
  | 'workflow_diagram';

export interface GenerativeUiBlockSpec {
  id: string;
  kind: GenerativeUiKind;
  title: string;
  subtitle?: string;
  payload: Record<string, unknown>;
}

export interface BridgeInstalledApp {
  id: string;
  name: string;
  installed: boolean;
  running?: boolean;
  executablePath?: string;
  version?: string;
  integrationStatus: ToolAvailabilityStatus;
  supportedOperations: string[];
  unsupportedOperations: string[];
  notes?: string;
}

export interface BridgeStatusReport {
  installed: boolean;
  running: boolean;
  paired: boolean;
  authorized: boolean;
  bridgeUrl: string;
  os: string;
  hostname?: string;
  version?: string;
  permissions: Record<PermissionCapability, boolean>;
  apps: BridgeInstalledApp[];
  lastCheckedAt: string;
  error?: string;
}

export interface CollaborationComment {
  id: string;
  projectId: string;
  nodeId?: string;
  videoTimestampSec?: number;
  authorName: string;
  authorEmail: string;
  authorColor: string;
  body: string;
  resolved: boolean;
  approvalState?: 'pending' | 'approved' | 'changes_requested';
  replies: Array<{
    id: string;
    authorName: string;
    body: string;
    createdAt: string;
  }>;
  createdAt: string;
}

export interface PermissionAuditEntry {
  id: string;
  timestamp: string;
  actor: string;
  toolId: string;
  capability: PermissionCapability;
  riskLevel: RiskClassification;
  decision: 'allowed' | 'approved_by_user' | 'denied_by_user' | 'blocked_policy';
  target?: string;
  summary: string;
}
