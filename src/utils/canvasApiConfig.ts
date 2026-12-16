import type { ContentBlock, PlanTier } from '../types';

export type CanvasWidgetType =
  | 'canvas'
  | 'latex'
  | 'code'
  | 'table'
  | 'callout'
  | 'diagram'
  | 'mindmap';

export type CanvasApiScope =
  | 'canvas:embed'
  | 'canvas:read'
  | 'canvas:write'
  | 'widgets:render';

export interface CanvasPlanQuotaSpec {
  plan: PlanTier;
  label: string;
  eligible: boolean;
  monthlyRequests: number;
  monthlyEmbedSessions: number;
  rateLimitPerMinute: number;
  maxActiveKeys: number;
  summary: string;
}

export const CANVAS_PLAN_QUOTAS: Record<PlanTier, CanvasPlanQuotaSpec> = {
  free: {
    plan: 'free',
    label: 'Free',
    eligible: false,
    monthlyRequests: 0,
    monthlyEmbedSessions: 0,
    rateLimitPerMinute: 0,
    maxActiveKeys: 0,
    summary: 'Upgrade to Pro, Team, or Developer to provision Canvas API keys and embed sessions.',
  },
  pro: {
    plan: 'pro',
    label: 'Pro',
    eligible: true,
    monthlyRequests: 25_000,
    monthlyEmbedSessions: 500,
    rateLimitPerMinute: 60,
    maxActiveKeys: 3,
    summary: 'For solo builders & indie SaaS embedding the document canvas and math/code widgets.',
  },
  team: {
    plan: 'team',
    label: 'Team',
    eligible: true,
    monthlyRequests: 150_000,
    monthlyEmbedSessions: 3_000,
    rateLimitPerMinute: 180,
    maxActiveKeys: 10,
    summary: 'For product teams & EdTech platforms running multi-user embedded workspaces.',
  },
  developer: {
    plan: 'developer',
    label: 'Developer',
    eligible: true,
    monthlyRequests: 1_000_000,
    monthlyEmbedSessions: 25_000,
    rateLimitPerMinute: 600,
    maxActiveKeys: 25,
    summary: 'High-throughput enterprise & developer tier with full widget suite and priority limits.',
  },
};

export const VALID_CANVAS_WIDGETS: readonly CanvasWidgetType[] = [
  'canvas',
  'latex',
  'code',
  'table',
  'callout',
  'diagram',
  'mindmap',
] as const;

export const VALID_CANVAS_SCOPES: readonly CanvasApiScope[] = [
  'canvas:embed',
  'canvas:read',
  'canvas:write',
  'widgets:render',
] as const;

export interface CanvasWidgetCatalogItem {
  id: CanvasWidgetType;
  name: string;
  category: 'Core Editor' | 'Math & Science' | 'Engineering' | 'Visual Thinking';
  summary: string;
  embedPath: string;
  supportsToolbox: boolean;
  defaultHeightPx: number;
  requiredScope: CanvasApiScope;
  events: string[];
  methods: string[];
  sampleBlocks: Partial<ContentBlock>[];
}

export const CANVAS_WIDGET_CATALOG: CanvasWidgetCatalogItem[] = [
  {
    id: 'canvas',
    name: 'Document Canvas & Floating Toolbox',
    category: 'Core Editor',
    summary:
      'Complete rich block editor with slash commands, inline formatting, headings, LaTeX, code, tables, and the floating formatting toolbox.',
    embedPath: '/?embed=canvas',
    supportsToolbox: true,
    defaultHeightPx: 540,
    requiredScope: 'canvas:embed',
    events: ['ready', 'change', 'save', 'selectionChange', 'resize'],
    methods: ['getDocument', 'setDocument', 'insertBlock', 'toggleToolbox', 'setTheme'],
    sampleBlocks: [
      {
        id: 'b-h1',
        type: 'heading',
        headingLevel: 1,
        content: 'Embedded System Specification',
      },
      {
        id: 'b-p1',
        type: 'paragraph',
        content:
          'This live document canvas runs inside your application with bidirectional postMessage state sync and the full floating formatting toolbox.',
      },
      {
        id: 'b-eq1',
        type: 'latex',
        content: 'H(s) = \\frac{\\omega_n^2}{s^2 + 2\\zeta\\omega_n s + \\omega_n^2}',
      },
    ],
  },
  {
    id: 'latex',
    name: 'LaTeX Math & Equation Editor',
    category: 'Math & Science',
    summary:
      'Live KaTeX math renderer paired with an interactive symbol composer, quick-insert templates, and raw LaTeX export.',
    embedPath: '/?embed=widget&widget=latex',
    supportsToolbox: true,
    defaultHeightPx: 340,
    requiredScope: 'widgets:render',
    events: ['ready', 'change', 'save'],
    methods: ['getDocument', 'setDocument', 'setTheme'],
    sampleBlocks: [
      {
        id: 'b-latex',
        type: 'latex',
        content: '\\nabla \\times \\mathbf{E} = -\\frac{\\partial \\mathbf{B}}{\\partial t}, \\quad \\int_{-\\infty}^{\\infty} e^{-x^2}\\,dx = \\sqrt{\\pi}',
      },
    ],
  },
  {
    id: 'code',
    name: 'Interactive Code Block Widget',
    category: 'Engineering',
    summary:
      'Syntax-aware technical code editor supporting JavaScript, Python, C/C++, Rust, and Go with one-click copy and live code sync.',
    embedPath: '/?embed=widget&widget=code',
    supportsToolbox: false,
    defaultHeightPx: 360,
    requiredScope: 'widgets:render',
    events: ['ready', 'change', 'save'],
    methods: ['getDocument', 'setDocument', 'setTheme'],
    sampleBlocks: [
      {
        id: 'b-code',
        type: 'code',
        language: 'javascript',
        content: `export function movingAverage(samples, windowSize = 3) {\n  return samples.map((_, idx) => {\n    const slice = samples.slice(Math.max(0, idx - windowSize + 1), idx + 1);\n    return Number((slice.reduce((a, b) => a + b, 0) / slice.length).toFixed(3));\n  });\n}`,
      },
    ],
  },
  {
    id: 'table',
    name: 'Structured Data Table Widget',
    category: 'Engineering',
    summary:
      'Editable tabular grid with dynamic row/column controls, inline cell editing, and clean JSON/CSV export.',
    embedPath: '/?embed=widget&widget=table',
    supportsToolbox: false,
    defaultHeightPx: 340,
    requiredScope: 'widgets:render',
    events: ['ready', 'change', 'save'],
    methods: ['getDocument', 'setDocument', 'setTheme'],
    sampleBlocks: [
      {
        id: 'b-table',
        type: 'table',
        content: 'Benchmark Matrix',
        tableData: {
          headers: ['Service', 'Latency (p95)', 'Throughput', 'Status'],
          rows: [
            ['Canvas Embed API', '18 ms', '1,420 req/s', 'Nominal'],
            ['LaTeX Renderer', '4 ms', '4,800 ops/s', 'Nominal'],
            ['Delta Sync Engine', '24 ms', '980 req/s', 'Nominal'],
          ],
        },
      },
    ],
  },
  {
    id: 'callout',
    name: 'Editorial Callout & Alert Widget',
    category: 'Core Editor',
    summary:
      'Structured callout block supporting Info, Warning, Tip, and Technical Note variants for docs and learning portals.',
    embedPath: '/?embed=widget&widget=callout',
    supportsToolbox: false,
    defaultHeightPx: 220,
    requiredScope: 'widgets:render',
    events: ['ready', 'change', 'save'],
    methods: ['getDocument', 'setDocument', 'setTheme'],
    sampleBlocks: [
      {
        id: 'b-callout',
        type: 'callout',
        calloutType: 'info',
        content:
          'Embed sessions use short-lived signed tokens minted on your server so permanent API keys never touch the browser.',
      },
    ],
  },
  {
    id: 'diagram',
    name: 'Mermaid Architecture Diagram Widget',
    category: 'Visual Thinking',
    summary:
      'Live Mermaid flowchart, sequence, and state-machine editor with instant SVG preview and source editing.',
    embedPath: '/?embed=widget&widget=diagram',
    supportsToolbox: false,
    defaultHeightPx: 400,
    requiredScope: 'widgets:render',
    events: ['ready', 'change', 'save'],
    methods: ['getDocument', 'setDocument', 'setTheme'],
    sampleBlocks: [
      {
        id: 'b-diagram',
        type: 'diagram',
        content:
          'flowchart LR\n  HostApp[Host App Backend] -->|POST /canvas/sessions| Gateway[JottingLabs API]\n  Gateway -->|Signed Token| SDK[Canvas iframe SDK]\n  SDK <-->|postMessage RPC| Canvas[Document Canvas & Widgets]',
      },
    ],
  },
  {
    id: 'mindmap',
    name: 'Interactive Mindmap Widget',
    category: 'Visual Thinking',
    summary:
      'Branching hierarchical concept map rendered from structured markdown headings with live node updates.',
    embedPath: '/?embed=widget&widget=mindmap',
    supportsToolbox: false,
    defaultHeightPx: 420,
    requiredScope: 'widgets:render',
    events: ['ready', 'change', 'save'],
    methods: ['getDocument', 'setDocument', 'setTheme'],
    sampleBlocks: [
      {
        id: 'b-mindmap',
        type: 'paragraph',
        content:
          '# JottingLabs Platform\n## Document Canvas\n### Floating Toolbox\n### Slash Commands\n## Embeddable Widgets\n### LaTeX Equations\n### Code & Tables\n### Mermaid & Mindmaps\n## Developer Controls\n### Scoped API Keys\n### Usage Profile Quotas',
      },
    ],
  },
];

export interface CanvasApiKeySummary {
  id: string;
  name: string;
  maskedKey: string;
  keyPrefix: string;
  lastFour: string;
  scopes: CanvasApiScope[];
  allowedOrigins: string[];
  allowedWidgets: CanvasWidgetType[];
  planTier: PlanTier;
  isActive: boolean;
  createdAt: string;
  lastUsedAt?: string | null;
  revokedAt?: string | null;
  requestCount: number;
  sessionCount: number;
}

export interface CanvasUsageLogItem {
  id: string;
  timestamp: string;
  method: string;
  path: string;
  widget: CanvasWidgetType | 'system';
  status: number;
  latencyMs: number;
  keyPrefix: string;
  origin?: string;
}

export interface DeveloperUsageProfile {
  userId: string;
  email?: string;
  planTier: PlanTier;
  eligible: boolean;
  periodStart: string;
  periodEnd: string;
  quotas: CanvasPlanQuotaSpec;
  usage: {
    requestsThisMonth: number;
    embedSessionsThisMonth: number;
    activeKeysCount: number;
    documentsCount: number;
  };
  byWidget: Record<CanvasWidgetType, number>;
  dailySeries: Array<{
    date: string;
    label: string;
    requests: number;
    sessions: number;
  }>;
  keys: CanvasApiKeySummary[];
  recentLogs: CanvasUsageLogItem[];
}

export function getQuotaSpecForPlan(planTier?: PlanTier | null): CanvasPlanQuotaSpec {
  if (planTier && planTier in CANVAS_PLAN_QUOTAS) {
    return CANVAS_PLAN_QUOTAS[planTier];
  }
  return CANVAS_PLAN_QUOTAS.free;
}

export function isPlanEligibleForCanvasApi(planTier?: PlanTier | null): boolean {
  return getQuotaSpecForPlan(planTier).eligible;
}

export function isValidOriginEntry(origin: string): boolean {
  const trimmed = origin.trim();
  if (!trimmed) return false;
  if (trimmed.includes('*')) return false; // Never allow wildcard origins for Canvas API keys
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function normalizeOrigin(origin?: string | null): string {
  if (!origin) return '';
  try {
    const parsed = new URL(origin.trim());
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
    return parsed.origin.toLowerCase();
  } catch {
    return '';
  }
}

export type CanvasWebhookEventType =
  | 'document.created'
  | 'document.updated'
  | 'document.deleted'
  | 'session.created';

export const VALID_CANVAS_WEBHOOK_EVENTS: readonly CanvasWebhookEventType[] = [
  'document.created',
  'document.updated',
  'document.deleted',
  'session.created',
] as const;

export const CANVAS_WEBHOOK_EVENT_CATALOG: Array<{
  id: CanvasWebhookEventType;
  label: string;
  description: string;
}> = [
  {
    id: 'document.updated',
    label: 'Document Updated',
    description: 'Fires in real time whenever a document title or block content is saved or updated via the Canvas or REST API.',
  },
  {
    id: 'document.created',
    label: 'Document Created',
    description: 'Fires when a new Canvas document or workspace note is created.',
  },
  {
    id: 'document.deleted',
    label: 'Document Deleted',
    description: 'Fires when a Canvas document or note is deleted.',
  },
  {
    id: 'session.created',
    label: 'Embed Session Minted',
    description: 'Fires whenever a signed embed session token is issued for an external host.',
  },
];

export interface CanvasWebhookSummary {
  id: string;
  name: string;
  url: string;
  events: CanvasWebhookEventType[];
  documentIdFilter?: string | null;
  secretPreview: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  lastDeliveredAt: string | null;
  lastStatus: number | null;
  lastError: string | null;
  deliveryCount: number;
  failureCount: number;
  consecutiveFailures: number;
}

export interface CanvasWebhookDeliveryLogItem {
  id: string;
  webhookId: string;
  webhookName: string;
  url: string;
  event: CanvasWebhookEventType | 'webhook.test';
  documentId?: string;
  status: number;
  ok: boolean;
  latencyMs: number;
  attempt: number;
  error?: string;
  timestamp: string;
}

export function isValidWebhookUrlFormat(rawUrl: string): boolean {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed || trimmed.length > 2048) return false;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return false;
    if (parsed.username || parsed.password) return false;
    const host = parsed.hostname.toLowerCase();
    if (
      !host ||
      host === 'localhost' ||
      host.endsWith('.local') ||
      host.endsWith('.localhost') ||
      host.endsWith('.internal') ||
      /^127\./.test(host) ||
      /^10\./.test(host) ||
      /^192\.168\./.test(host) ||
      /^169\.254\./.test(host) ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host) ||
      host === '::1' ||
      host === '[::1]'
    ) {
      return false;
    }
    return host.includes('.');
  } catch {
    return false;
  }
}

