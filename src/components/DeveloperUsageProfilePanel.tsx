import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertCircle,
  Check,
  Code2,
  Copy,
  ExternalLink,
  KeyRound,
  Layers,
  Pause,
  Play,
  Plus,
  Radio,
  RefreshCw,
  RotateCw,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
  Webhook,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import { PlanTier } from '../types';
import { getSupabaseAuthHeaders } from '../lib/supabase';
import {
  CANVAS_WEBHOOK_EVENT_CATALOG,
  CANVAS_WIDGET_CATALOG,
  CanvasApiScope,
  CanvasWebhookDeliveryLogItem,
  CanvasWebhookEventType,
  CanvasWebhookSummary,
  CanvasWidgetType,
  isValidWebhookUrlFormat,
} from '../utils/canvasApiConfig';
import { setKnownHasActiveCanvasWebhooks } from '../utils/canvasWebhookClient';
import type { ApiDocsSectionId } from './ApiDocumentationModal';

interface DeveloperUsageProfilePanelProps {
  userPlan: PlanTier;
  onOpenPlanModal: () => void;
  onOpenApiDocs?: (section?: ApiDocsSectionId) => void;
  onShowToast: (msg: string) => void;
}

interface DeveloperCanvasKeyItem {
  id: string;
  name: string;
  keyPrefix: string;
  maskedKey: string;
  tier: PlanTier;
  scopes: CanvasApiScope[];
  allowedOrigins: string[];
  status: 'active' | 'revoked';
  requestCount: number;
  createdAt: string;
  lastUsedAt?: string | null;
}

interface DeveloperUsagePayload {
  planTier: PlanTier;
  quota: {
    planTier: PlanTier;
    label: string;
    dailyCallsLimit: number;
    monthlyCallsLimit: number;
    maxActiveKeys: number;
    maxConcurrentEmbeds: number;
    requestsPerMinute: number;
    allowedWidgets: CanvasWidgetType[];
  };
  totals: {
    callsToday: number;
    callsThisMonth: number;
    allTimeCalls: number;
    activeKeys: number;
    revokedKeys: number;
    activeSessions: number;
    dailyUsagePct: number;
    monthlyUsagePct: number;
  };
  dailySeries: Array<{
    date: string;
    label: string;
    calls: number;
    sessions: number;
  }>;
  widgetBreakdown: Array<{
    widget: CanvasWidgetType;
    name: string;
    calls: number;
    allowedInPlan: boolean;
  }>;
  recentEvents: Array<{
    id: string;
    timestamp: string;
    endpoint: string;
    widget: CanvasWidgetType;
    status: number;
    latencyMs: number;
    keyMasked: string;
    origin?: string;
  }>;
  keys: DeveloperCanvasKeyItem[];
}

const ALL_SCOPES: Array<{ id: CanvasApiScope; label: string }> = [
  { id: 'canvas:embed', label: 'canvas:embed' },
  { id: 'widgets:render', label: 'widgets:render' },
  { id: 'canvas:read', label: 'canvas:read' },
  { id: 'canvas:write', label: 'canvas:write' },
];

export const DeveloperUsageProfilePanel: React.FC<DeveloperUsageProfilePanelProps> = ({
  userPlan,
  onOpenPlanModal,
  onOpenApiDocs,
  onShowToast,
}) => {
  const [usage, setUsage] = useState<DeveloperUsagePayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Key minting form state
  const [newKeyName, setNewKeyName] = useState('');
  const [newKeyOrigins, setNewKeyOrigins] = useState('');
  const [selectedScopes, setSelectedScopes] = useState<CanvasApiScope[]>([
    'canvas:embed',
    'widgets:render',
    'canvas:read',
    'canvas:write',
  ]);
  const [creatingKey, setCreatingKey] = useState(false);
  const [newlyMintedKey, setNewlyMintedKey] = useState<{
    rawKey: string;
    name: string;
    maskedKey: string;
  } | null>(null);
  const [revokingKeyId, setRevokingKeyId] = useState<string | null>(null);
  const [testingKeyId, setTestingKeyId] = useState<string | null>(null);
  const [mintedSessionPreview, setMintedSessionPreview] = useState<{
    sessionToken: string;
    embedUrl: string;
    expiresAt: string;
    widget: CanvasWidgetType;
  } | null>(null);

  // Real-time Webhook Subscriptions state
  const [webhooks, setWebhooks] = useState<CanvasWebhookSummary[]>([]);
  const [webhookDeliveries, setWebhookDeliveries] = useState<CanvasWebhookDeliveryLogItem[]>([]);
  const [webhooksLoading, setWebhooksLoading] = useState(false);
  const [webhooksEligible, setWebhooksEligible] = useState(true);
  const [maxWebhooks, setMaxWebhooks] = useState(5);
  const [webhookErrorMsg, setWebhookErrorMsg] = useState<string | null>(null);
  const [webhookStreamConnected, setWebhookStreamConnected] = useState(false);
  const [newWebhookName, setNewWebhookName] = useState('');
  const [newWebhookUrl, setNewWebhookUrl] = useState('');
  const [newWebhookDocFilter, setNewWebhookDocFilter] = useState('');
  const [newWebhookEvents, setNewWebhookEvents] = useState<CanvasWebhookEventType[]>([
    'document.updated',
    'document.created',
  ]);
  const [creatingWebhook, setCreatingWebhook] = useState(false);
  const [revealedWebhookSecret, setRevealedWebhookSecret] = useState<{
    name: string;
    secret: string;
    url: string;
  } | null>(null);
  const [showVerifySnippet, setShowVerifySnippet] = useState(false);
  const [busyWebhookAction, setBusyWebhookAction] = useState<string | null>(null);
  const streamAbortRef = useRef<AbortController | null>(null);

  const origin =
    typeof window !== 'undefined' ? window.location.origin : 'https://your-jottinglabs-app.app';

  const copyText = (id: string, value: string) => {
    try {
      navigator.clipboard?.writeText(value);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
      onShowToast('Copied to clipboard');
    } catch {
      // Clipboard blocked
    }
  };

  const fetchDeveloperUsage = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const headers = await getSupabaseAuthHeaders();
      const resp = await fetch('/api/developer/canvas-usage', { headers });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        throw new Error(data?.error || 'Could not load Canvas API usage profile.');
      }
      setUsage(data as DeveloperUsagePayload);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to load developer usage profile.');
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchDeveloperWebhooks = useCallback(async () => {
    setWebhooksLoading(true);
    setWebhookErrorMsg(null);
    try {
      const headers = await getSupabaseAuthHeaders();
      if (!headers.Authorization) {
        setWebhooksLoading(false);
        return;
      }
      const resp = await fetch('/api/developer/webhooks', { headers });
      const json = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        throw new Error(json?.error || 'Could not load webhook subscriptions.');
      }
      const payload = json?.data || {};
      const list = Array.isArray(payload.webhooks) ? (payload.webhooks as CanvasWebhookSummary[]) : [];
      setWebhooks(list);
      setWebhookDeliveries(
        Array.isArray(payload.recentDeliveries)
          ? (payload.recentDeliveries as CanvasWebhookDeliveryLogItem[])
          : []
      );
      setWebhooksEligible(Boolean(payload.eligible ?? true));
      setMaxWebhooks(Number(payload.maxWebhooks ?? 0));
      setKnownHasActiveCanvasWebhooks(list.some((w) => w.isActive));
    } catch (err: any) {
      setWebhookErrorMsg(err?.message || 'Failed to load webhook subscriptions.');
    } finally {
      setWebhooksLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchDeveloperUsage();
    fetchDeveloperWebhooks();
  }, [fetchDeveloperUsage, fetchDeveloperWebhooks, userPlan]);

  // Authenticated SSE live delivery stream (uses fetch reader so Authorization header is sent cleanly)
  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    streamAbortRef.current = controller;

    (async () => {
      try {
        const headers = await getSupabaseAuthHeaders();
        if (!headers.Authorization || !active) return;

        const resp = await fetch('/api/developer/webhooks/stream', {
          headers: {
            Accept: 'text/event-stream',
            ...headers,
          },
          signal: controller.signal,
        });

        if (!resp.ok || !resp.body || !active) return;
        setWebhookStreamConnected(true);

        const reader = resp.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';

        while (active) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const frames = buffer.split('\n\n');
          buffer = frames.pop() || '';

          for (const frame of frames) {
            const lines = frame.split('\n');
            let eventName = 'message';
            const dataLines: string[] = [];
            for (const line of lines) {
              if (line.startsWith('event:')) {
                eventName = line.slice(6).trim();
              } else if (line.startsWith('data:')) {
                dataLines.push(line.slice(5).trim());
              }
            }
            if (eventName === 'delivery' && dataLines.length > 0) {
              try {
                const parsed = JSON.parse(dataLines.join('\n')) as CanvasWebhookDeliveryLogItem;
                setWebhookDeliveries((prev) => {
                  const deduped = prev.filter((item) => item.id !== parsed.id);
                  return [parsed, ...deduped].slice(0, 40);
                });
                // Keep per-webhook counters & status in sync
                setWebhooks((prev) =>
                  prev.map((w) =>
                    w.id === parsed.webhookId
                      ? {
                          ...w,
                          lastDeliveredAt: parsed.timestamp,
                          lastStatus: parsed.status,
                          lastError: parsed.ok ? null : parsed.error || `HTTP ${parsed.status}`,
                          deliveryCount: parsed.ok ? w.deliveryCount + 1 : w.deliveryCount,
                          failureCount: parsed.ok ? w.failureCount : w.failureCount + 1,
                        }
                      : w
                  )
                );
              } catch {
                // Ignore malformed SSE frame
              }
            }
          }
        }
      } catch {
        // Expected on unmount abort or network disconnect
      } finally {
        if (active) {
          setWebhookStreamConnected(false);
        }
      }
    })();

    return () => {
      active = false;
      controller.abort();
      streamAbortRef.current = null;
    };
  }, [userPlan]);

  const toggleScope = (scope: CanvasApiScope) => {
    setSelectedScopes((prev) =>
      prev.includes(scope)
        ? prev.length > 1
          ? prev.filter((s) => s !== scope)
          : prev
        : [...prev, scope]
    );
  };

  const handleMintKey = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = newKeyName.trim();
    if (!trimmedName) return;

    setCreatingKey(true);
    setErrorMsg(null);
    try {
      const headers = await getSupabaseAuthHeaders();
      const allowedOrigins = newKeyOrigins
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);

      const resp = await fetch('/api/developer/canvas-keys', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...headers,
        },
        body: JSON.stringify({
          name: trimmedName,
          scopes: selectedScopes,
          allowedOrigins,
        }),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        throw new Error(data?.error || 'Failed to create Canvas API key.');
      }

      setNewlyMintedKey({
        rawKey: data.rawKey,
        name: data.key?.name || trimmedName,
        maskedKey: data.key?.maskedKey || 'jlc_live_***',
      });
      setNewKeyName('');
      setNewKeyOrigins('');
      onShowToast(`Created Canvas API key "${trimmedName}"`);
      await fetchDeveloperUsage();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not create Canvas API key.');
    } finally {
      setCreatingKey(false);
    }
  };

  const handleRevokeKey = async (keyId: string, name: string) => {
    setRevokingKeyId(keyId);
    setErrorMsg(null);
    try {
      const headers = await getSupabaseAuthHeaders();
      const resp = await fetch(`/api/developer/canvas-keys/${encodeURIComponent(keyId)}`, {
        method: 'DELETE',
        headers,
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        throw new Error(data?.error || 'Could not revoke API key.');
      }
      onShowToast(`Revoked key "${name}"`);
      await fetchDeveloperUsage();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to revoke key.');
    } finally {
      setRevokingKeyId(null);
    }
  };

  const handleQuickMintTestSession = async (rawKey: string, widget: CanvasWidgetType = 'canvas') => {
    setTestingKeyId(rawKey);
    setErrorMsg(null);
    try {
      const resp = await fetch('/api/v1/canvas/sessions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${rawKey}`,
        },
        body: JSON.stringify({
          widget,
          allowedOrigin: origin,
          theme: 'dark',
          toolbox: true,
        }),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        throw new Error(data?.error || 'Failed to mint test embed session.');
      }
      setMintedSessionPreview({
        sessionToken: data.sessionToken,
        embedUrl: data.embedUrl,
        expiresAt: data.expiresAt,
        widget,
      });
      onShowToast('Minted live embed session token');
      await fetchDeveloperUsage();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not mint test session.');
    } finally {
      setTestingKeyId(null);
    }
  };

  const toggleWebhookEvent = (ev: CanvasWebhookEventType) => {
    setNewWebhookEvents((prev) =>
      prev.includes(ev)
        ? prev.length > 1
          ? prev.filter((item) => item !== ev)
          : prev
        : [...prev, ev]
    );
  };

  const handleCreateWebhook = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = newWebhookName.trim();
    const trimmedUrl = newWebhookUrl.trim();
    if (!trimmedName || !trimmedUrl) return;
    if (!isValidWebhookUrlFormat(trimmedUrl)) {
      setWebhookErrorMsg('Webhook URL must use HTTPS (e.g., https://api.yourapp.com/webhooks/jottinglabs).');
      return;
    }

    setCreatingWebhook(true);
    setWebhookErrorMsg(null);
    try {
      const headers = await getSupabaseAuthHeaders();
      const resp = await fetch('/api/developer/webhooks', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...headers,
        },
        body: JSON.stringify({
          name: trimmedName,
          url: trimmedUrl,
          events: newWebhookEvents,
          documentIdFilter: newWebhookDocFilter.trim() || null,
        }),
      });
      const json = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        throw new Error(json?.error || 'Could not create webhook subscription.');
      }
      const created = json?.data?.webhook as CanvasWebhookSummary | undefined;
      const secret = String(json?.data?.signingSecret || '');
      if (secret) {
        setRevealedWebhookSecret({
          name: created?.name || trimmedName,
          secret,
          url: created?.url || trimmedUrl,
        });
      }
      setNewWebhookName('');
      setNewWebhookUrl('');
      setNewWebhookDocFilter('');
      setKnownHasActiveCanvasWebhooks(true);
      onShowToast(`Subscribed "${trimmedName}" to live document events`);
      await fetchDeveloperWebhooks();
    } catch (err: any) {
      setWebhookErrorMsg(err?.message || 'Failed to create webhook subscription.');
    } finally {
      setCreatingWebhook(false);
    }
  };

  const handleToggleWebhookActive = async (hook: CanvasWebhookSummary) => {
    setBusyWebhookAction(`toggle:${hook.id}`);
    setWebhookErrorMsg(null);
    try {
      const headers = await getSupabaseAuthHeaders();
      const resp = await fetch(`/api/developer/webhooks/${encodeURIComponent(hook.id)}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          ...headers,
        },
        body: JSON.stringify({ isActive: !hook.isActive }),
      });
      const json = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        throw new Error(json?.error || 'Could not update webhook status.');
      }
      onShowToast(hook.isActive ? `Paused "${hook.name}"` : `Resumed "${hook.name}"`);
      await fetchDeveloperWebhooks();
    } catch (err: any) {
      setWebhookErrorMsg(err?.message || 'Failed to update webhook.');
    } finally {
      setBusyWebhookAction(null);
    }
  };

  const handleSendWebhookTest = async (hook: CanvasWebhookSummary) => {
    setBusyWebhookAction(`test:${hook.id}`);
    setWebhookErrorMsg(null);
    try {
      const headers = await getSupabaseAuthHeaders();
      const resp = await fetch(`/api/developer/webhooks/${encodeURIComponent(hook.id)}/test`, {
        method: 'POST',
        headers,
      });
      const json = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        throw new Error(json?.error || 'Failed to dispatch test ping.');
      }
      const delivery = json?.data as CanvasWebhookDeliveryLogItem | undefined;
      if (delivery?.ok) {
        onShowToast(`Test ping delivered (HTTP ${delivery.status}, ${delivery.latencyMs}ms)`);
      } else {
        onShowToast(
          `Test ping failed: ${delivery?.error || `HTTP ${delivery?.status || 'network error'}`}`
        );
      }
      await fetchDeveloperWebhooks();
    } catch (err: any) {
      setWebhookErrorMsg(err?.message || 'Could not send test webhook ping.');
    } finally {
      setBusyWebhookAction(null);
    }
  };

  const handleRotateWebhookSecret = async (hook: CanvasWebhookSummary) => {
    setBusyWebhookAction(`rotate:${hook.id}`);
    setWebhookErrorMsg(null);
    try {
      const headers = await getSupabaseAuthHeaders();
      const resp = await fetch(
        `/api/developer/webhooks/${encodeURIComponent(hook.id)}/rotate-secret`,
        {
          method: 'POST',
          headers,
        }
      );
      const json = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        throw new Error(json?.error || 'Could not rotate signing secret.');
      }
      if (json?.data?.signingSecret) {
        setRevealedWebhookSecret({
          name: hook.name,
          secret: String(json.data.signingSecret),
          url: hook.url,
        });
      }
      onShowToast(`Rotated signing secret for "${hook.name}"`);
      await fetchDeveloperWebhooks();
    } catch (err: any) {
      setWebhookErrorMsg(err?.message || 'Failed to rotate secret.');
    } finally {
      setBusyWebhookAction(null);
    }
  };

  const handleDeleteWebhook = async (hook: CanvasWebhookSummary) => {
    setBusyWebhookAction(`delete:${hook.id}`);
    setWebhookErrorMsg(null);
    try {
      const headers = await getSupabaseAuthHeaders();
      const resp = await fetch(`/api/developer/webhooks/${encodeURIComponent(hook.id)}`, {
        method: 'DELETE',
        headers,
      });
      const json = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        throw new Error(json?.error || 'Could not delete webhook subscription.');
      }
      onShowToast(`Deleted webhook "${hook.name}"`);
      await fetchDeveloperWebhooks();
    } catch (err: any) {
      setWebhookErrorMsg(err?.message || 'Failed to delete webhook.');
    } finally {
      setBusyWebhookAction(null);
    }
  };

  const webhookVerifySnippet = useMemo(
    () => `import crypto from 'crypto';

// Verify X-JottingLabs-Signature on your Express / Node webhook route
export function verifyJottingWebhook(rawBody, signatureHeader, signingSecret) {
  const parts = Object.fromEntries(signatureHeader.split(',').map((p) => p.split('=')));
  const expected = crypto
    .createHmac('sha256', signingSecret)
    .update(\`\${parts.t}.\${rawBody}\`, 'utf8')
    .digest('hex');
  return crypto.timingSafeEqual(Buffer.from(expected, 'hex'), Buffer.from(parts.v1 || '', 'hex'));
}`,
    []
  );

  const quickInstallSnippet = useMemo(
    () => `import { mountJottingCanvas } from '${origin}/sdk/jottinglabs-canvas.js';

// 1. On your server, exchange your jlc_live_ key for a 30-min sessionToken:
//    POST ${origin}/api/v1/canvas/sessions  (Authorization: Bearer jlc_live_...)
// 2. Mount the embedded canvas or widget inside your app:
const canvas = mountJottingCanvas(document.getElementById('canvas-host'), {
  baseUrl: '${origin}',
  sessionToken: '<session_token_from_your_backend>',
  widget: 'canvas', // 'canvas' | 'latex' | 'code' | 'table' | 'callout' | 'diagram' | 'mindmap'
  toolbox: true,
  theme: 'dark',
  onChange: (doc) => console.log('Live blocks:', doc.blocks.length),
  onSave: (doc) => fetch('/api/save-note', { method: 'POST', body: JSON.stringify(doc) }),
});`,
    [origin]
  );

  const planLabel = usage?.quota.label || `${userPlan.toUpperCase()} Plan`;

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold tracking-tight text-white">
            Canvas &amp; Widgets API
          </h2>
          <p className="text-xs text-neutral-500 mt-1">
            Mint <code className="font-mono text-neutral-300">jlc_live_</code> keys, monitor daily call quotas, and embed JottingLabs widgets in external apps.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {onOpenApiDocs && (
            <>
              <button
                type="button"
                onClick={() => onOpenApiDocs('canvas-sandbox')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white hover:bg-neutral-200 text-neutral-950 text-xs font-medium cursor-pointer transition-colors whitespace-nowrap"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Live Sandbox</span>
              </button>
              <button
                type="button"
                onClick={() => onOpenApiDocs('canvas-gallery')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/[0.09] hover:bg-white/[0.05] text-xs font-medium text-neutral-200 cursor-pointer transition-colors whitespace-nowrap"
              >
                <Code2 className="w-3.5 h-3.5 text-neutral-400" />
                <span>API Docs</span>
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => {
              fetchDeveloperUsage();
              fetchDeveloperWebhooks();
            }}
            disabled={loading || webhooksLoading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/[0.09] hover:bg-white/[0.05] text-xs font-medium text-neutral-300 cursor-pointer disabled:opacity-50 whitespace-nowrap"
            title="Refresh Canvas API metrics and webhooks"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading || webhooksLoading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="rounded-lg border border-rose-500/25 bg-rose-950/20 px-3.5 py-2.5 flex items-start gap-2.5 text-xs text-rose-200">
          <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Flat Metric Strip (Zero Nested Cards) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-6 py-5 border-t border-b border-white/[0.06]">
        <div className="space-y-1">
          <div className="text-[11px] text-neutral-500">Calls Today</div>
          <div className="text-xl font-semibold font-mono tabular-nums text-white">
            {usage ? usage.totals.callsToday.toLocaleString() : '—'}
          </div>
          <div className="text-[11px] font-mono tabular-nums text-neutral-500">
            {usage
              ? `${usage.totals.dailyUsagePct}% of ${usage.quota.dailyCallsLimit.toLocaleString()}/day`
              : 'Loading...'}
          </div>
          <div className="h-1 rounded-full bg-white/[0.06] overflow-hidden mt-2">
            <div
              className="h-full bg-white/80 rounded-full transition-all"
              style={{ width: `${Math.min(100, usage?.totals.dailyUsagePct ?? 0)}%` }}
            />
          </div>
        </div>

        <div className="space-y-1">
          <div className="text-[11px] text-neutral-500">30-Day Calls</div>
          <div className="text-xl font-semibold font-mono tabular-nums text-white">
            {usage ? usage.totals.callsThisMonth.toLocaleString() : '—'}
          </div>
          <div className="text-[11px] font-mono tabular-nums text-neutral-500">
            {usage
              ? `${usage.totals.monthlyUsagePct}% of ${usage.quota.monthlyCallsLimit.toLocaleString()}/mo`
              : 'Loading...'}
          </div>
          <div className="h-1 rounded-full bg-white/[0.06] overflow-hidden mt-2">
            <div
              className="h-full bg-neutral-400 rounded-full transition-all"
              style={{ width: `${Math.min(100, usage?.totals.monthlyUsagePct ?? 0)}%` }}
            />
          </div>
        </div>

        <div className="space-y-1">
          <div className="text-[11px] text-neutral-500">Active API Keys</div>
          <div className="text-xl font-semibold font-mono tabular-nums text-white">
            {usage ? usage.totals.activeKeys : '—'}
            <span className="text-xs text-neutral-500 font-normal">
              {' '}
              / {usage?.quota.maxActiveKeys ?? '—'}
            </span>
          </div>
          <div className="text-[11px] text-neutral-500 font-mono tabular-nums">
            {usage ? `${usage.totals.activeSessions} live embed sessions` : 'Checking...'}
          </div>
        </div>

        <div className="space-y-1">
          <div className="text-[11px] text-neutral-500">Rate Limit &amp; Plan</div>
          <div className="text-xl font-semibold font-mono tabular-nums text-white">
            {usage ? `${usage.quota.requestsPerMinute}` : '—'}
            <span className="text-xs text-neutral-500 font-normal"> req/min</span>
          </div>
          <div className="flex items-center justify-between gap-2 text-[11px]">
            <span className="text-neutral-500 truncate">{planLabel}</span>
            {userPlan === 'free' && (
              <button
                type="button"
                onClick={onOpenPlanModal}
                className="text-neutral-200 hover:text-white underline underline-offset-2 cursor-pointer shrink-0"
              >
                Upgrade
              </button>
            )}
          </div>
        </div>
      </div>

      {/* 14-Day Activity Chart & Widget Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 pb-8 border-b border-white/[0.06]">
        <div className="lg:col-span-7 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-medium text-neutral-100">14-Day API Traffic</h3>
              <p className="text-[11px] text-neutral-500 mt-0.5">
                Live requests across your minted keys
              </p>
            </div>
            <span className="text-[11px] font-mono tabular-nums text-neutral-500">
              {usage ? `${usage.totals.allTimeCalls.toLocaleString()} all-time` : ''}
            </span>
          </div>

          <div className="h-48 w-full pt-1">
            {usage && usage.dailySeries.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={usage.dailySeries}
                  margin={{ top: 8, right: 8, left: -20, bottom: 0 }}
                >
                  <CartesianGrid
                    strokeDasharray="2 4"
                    stroke="rgba(255,255,255,0.06)"
                    vertical={false}
                  />
                  <XAxis
                    dataKey="label"
                    stroke="#737373"
                    fontSize={10}
                    tickLine={false}
                    axisLine={false}
                  />
                  <YAxis
                    stroke="#737373"
                    fontSize={10}
                    allowDecimals={false}
                    tickLine={false}
                    axisLine={false}
                  />
                  <Tooltip
                    cursor={{ fill: 'rgba(255,255,255,0.03)' }}
                    contentStyle={{
                      backgroundColor: '#0a0b0f',
                      borderColor: 'rgba(255,255,255,0.1)',
                      borderRadius: '8px',
                      fontSize: '12px',
                      color: '#f5f5f5',
                    }}
                  />
                  <Bar
                    dataKey="calls"
                    name="API Calls"
                    fill="#e5e5e5"
                    radius={[4, 4, 0, 0]}
                    maxBarSize={24}
                  />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex items-center justify-center text-xs text-neutral-500">
                {loading ? 'Loading telemetry...' : 'No API calls recorded yet.'}
              </div>
            )}
          </div>
        </div>

        <div className="lg:col-span-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-medium text-neutral-100">Widget Entitlements</h3>
              <p className="text-[11px] text-neutral-500 mt-0.5">
                {usage?.quota.allowedWidgets.length ?? 0} of {CANVAS_WIDGET_CATALOG.length} unlocked
              </p>
            </div>
            <Layers className="w-3.5 h-3.5 text-neutral-500" />
          </div>

          <div className="divide-y divide-white/[0.05] text-xs">
            {(
              usage?.widgetBreakdown ||
              CANVAS_WIDGET_CATALOG.map((w) => ({
                widget: w.id,
                name: w.name,
                calls: 0,
                allowedInPlan: true,
              }))
            ).map((item) => (
              <div
                key={item.widget}
                className="flex items-center justify-between gap-2 py-2"
              >
                <div className="min-w-0 flex items-center gap-2">
                  <span
                    className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                      item.allowedInPlan ? 'bg-emerald-400' : 'bg-neutral-700'
                    }`}
                  />
                  <span className="truncate text-neutral-200">{item.name}</span>
                  <code className="text-[10px] font-mono text-neutral-500 hidden sm:inline">
                    {item.widget}
                  </code>
                </div>
                <div className="flex items-center gap-2.5 shrink-0 font-mono text-[11px] tabular-nums">
                  <span className="text-neutral-300">{item.calls}</span>
                  {!item.allowedInPlan && (
                    <span className="text-[10px] text-amber-400/90">Pro+</span>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* API Keys Management */}
      <section className="space-y-5 pb-8 border-b border-white/[0.06]">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-medium text-neutral-100 flex items-center gap-2">
              <KeyRound className="w-3.5 h-3.5 text-neutral-400" />
              <span>API Keys</span>
            </h3>
            <p className="text-xs text-neutral-500 mt-0.5">
              Keys are stored as SHA-256 hashes on the server. Exchange keys server-side for short-lived embed tokens.
            </p>
          </div>
          <span className="text-[11px] font-mono text-neutral-500">Prefix: jlc_live_</span>
        </div>

        {/* One-time reveal banner */}
        {newlyMintedKey && (
          <div className="rounded-xl border border-emerald-500/25 bg-emerald-950/15 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-medium text-emerald-200">
                Save your secret key for &ldquo;{newlyMintedKey.name}&rdquo; — shown once
              </div>
              <button
                type="button"
                onClick={() => setNewlyMintedKey(null)}
                className="text-[11px] text-neutral-400 hover:text-white cursor-pointer"
              >
                Dismiss
              </button>
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
              <code className="flex-1 px-3 py-2 rounded-lg bg-[#06070a] border border-white/[0.08] font-mono text-xs text-emerald-200 break-all">
                {newlyMintedKey.rawKey}
              </code>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => copyText('new-key', newlyMintedKey.rawKey)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white hover:bg-neutral-200 text-neutral-950 text-xs font-medium cursor-pointer whitespace-nowrap"
                >
                  {copiedId === 'new-key' ? (
                    <Check className="w-3.5 h-3.5" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>{copiedId === 'new-key' ? 'Copied' : 'Copy key'}</span>
                </button>
                <button
                  type="button"
                  disabled={testingKeyId === newlyMintedKey.rawKey}
                  onClick={() => handleQuickMintTestSession(newlyMintedKey.rawKey, 'canvas')}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-white/[0.1] hover:bg-white/[0.05] text-neutral-200 text-xs font-medium cursor-pointer disabled:opacity-50 whitespace-nowrap"
                >
                  <span>
                    {testingKeyId === newlyMintedKey.rawKey
                      ? 'Minting...'
                      : 'Test embed session'}
                  </span>
                </button>
              </div>
            </div>

            {mintedSessionPreview && (
              <div className="pt-3 border-t border-white/[0.06] space-y-2 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-neutral-300 font-medium">
                    Live embed session minted (expires{' '}
                    {new Date(mintedSessionPreview.expiresAt).toLocaleTimeString()})
                  </span>
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() =>
                        copyText('session-token', mintedSessionPreview.sessionToken)
                      }
                      className="text-neutral-300 hover:text-white cursor-pointer"
                    >
                      {copiedId === 'session-token' ? 'Copied token' : 'Copy token'}
                    </button>
                    <a
                      href={mintedSessionPreview.embedUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-white hover:underline"
                    >
                      <span>Open live embed</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                </div>
                <code className="block px-3 py-1.5 rounded-lg bg-[#06070a] border border-white/[0.07] font-mono text-[11px] text-neutral-300 truncate">
                  {mintedSessionPreview.embedUrl}
                </code>
              </div>
            )}
          </div>
        )}

        {/* Create Key Form */}
        <form onSubmit={handleMintKey} className="space-y-3.5 max-w-3xl">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-medium text-neutral-400 mb-1.5">
                Key label
              </label>
              <input
                type="text"
                value={newKeyName}
                onChange={(e) => setNewKeyName(e.target.value)}
                placeholder="e.g., Production LMS Embed"
                required
                maxLength={80}
                className="w-full px-3 py-2 rounded-lg bg-[#06070a] border border-white/[0.09] text-xs text-white placeholder-neutral-600 focus:outline-none focus:border-white/30"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-neutral-400 mb-1.5">
                Allowed origins (optional, comma-separated)
              </label>
              <input
                type="text"
                value={newKeyOrigins}
                onChange={(e) => setNewKeyOrigins(e.target.value)}
                placeholder="https://app.yourcompany.com"
                className="w-full px-3 py-2 rounded-lg bg-[#06070a] border border-white/[0.09] text-xs font-mono text-white placeholder-neutral-600 focus:outline-none focus:border-white/30"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex flex-wrap items-center gap-1.5">
              {ALL_SCOPES.map((s) => {
                const active = selectedScopes.includes(s.id);
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => toggleScope(s.id)}
                    className={`px-2.5 py-1 rounded-md border text-[11px] font-mono transition-colors cursor-pointer ${
                      active
                        ? 'border-white/25 bg-white/[0.08] text-white'
                        : 'border-white/[0.07] text-neutral-500 hover:text-neutral-300'
                    }`}
                  >
                    {s.label}
                  </button>
                );
              })}
            </div>

            <button
              type="submit"
              disabled={creatingKey || !newKeyName.trim()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white hover:bg-neutral-200 text-neutral-950 font-medium text-xs cursor-pointer disabled:opacity-50 whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{creatingKey ? 'Minting...' : 'Create API Key'}</span>
            </button>
          </div>
        </form>

        {/* Key List */}
        {!usage || usage.keys.length === 0 ? (
          <div className="py-6 text-xs text-neutral-500 border-t border-white/[0.06]">
            No Canvas API keys yet. Create your first key above to start embedding widgets.
          </div>
        ) : (
          <div className="overflow-x-auto border-t border-white/[0.06]">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-white/[0.06] text-neutral-500">
                <tr>
                  <th className="py-2.5 pr-4 font-medium">Name</th>
                  <th className="py-2.5 pr-4 font-medium">Masked Key</th>
                  <th className="py-2.5 pr-4 font-medium">Status</th>
                  <th className="py-2.5 pr-4 font-medium text-right">Requests</th>
                  <th className="py-2.5 pr-4 font-medium">Last Used</th>
                  <th className="py-2.5 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05]">
                {usage.keys.map((k) => (
                  <tr key={k.id} className="text-neutral-300">
                    <td className="py-3 pr-4">
                      <div className="font-medium text-neutral-100">{k.name}</div>
                      <div className="text-[10px] font-mono text-neutral-500 mt-0.5">
                        {k.scopes.join(' · ')}
                      </div>
                    </td>
                    <td className="py-3 pr-4 font-mono text-neutral-200 whitespace-nowrap">
                      {k.maskedKey}
                    </td>
                    <td className="py-3 pr-4 whitespace-nowrap">
                      <span
                        className={`text-[11px] font-medium ${
                          k.status === 'active' ? 'text-emerald-400' : 'text-neutral-500'
                        }`}
                      >
                        {k.status === 'active' ? 'Active' : 'Revoked'}
                      </span>
                    </td>
                    <td className="py-3 pr-4 font-mono tabular-nums text-right text-neutral-200">
                      {k.requestCount.toLocaleString()}
                    </td>
                    <td className="py-3 pr-4 text-neutral-500 whitespace-nowrap">
                      {k.lastUsedAt ? new Date(k.lastUsedAt).toLocaleString() : 'Never'}
                    </td>
                    <td className="py-3 text-right whitespace-nowrap">
                      {k.status === 'active' ? (
                        <button
                          type="button"
                          disabled={revokingKeyId === k.id}
                          onClick={() => handleRevokeKey(k.id, k.name)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-white/[0.08] hover:border-rose-500/35 hover:text-rose-300 text-neutral-400 text-[11px] font-medium cursor-pointer disabled:opacity-50 transition-colors"
                        >
                          <Trash2 className="w-3 h-3" />
                          <span>{revokingKeyId === k.id ? 'Revoking...' : 'Revoke'}</span>
                        </button>
                      ) : (
                        <span className="text-[11px] text-neutral-600">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Real-Time Webhook Subscriptions */}
      <section className="space-y-5 pb-8 border-b border-white/[0.06]">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-medium text-neutral-100 flex items-center gap-2">
              <Webhook className="w-3.5 h-3.5 text-neutral-400" />
              <span>Real-Time Webhook Subscriptions</span>
            </h3>
            <p className="text-xs text-neutral-500 mt-0.5">
              Push signed <code className="font-mono text-neutral-300">HMAC-SHA256</code> JSON events to external apps whenever documents are created, updated, or deleted.
            </p>
          </div>
          <div className="flex items-center gap-3 text-[11px] font-mono text-neutral-500 shrink-0">
            <span className="inline-flex items-center gap-1.5">
              <Radio
                className={`w-3 h-3 ${
                  webhookStreamConnected ? 'text-emerald-400 animate-pulse' : 'text-neutral-600'
                }`}
              />
              <span className={webhookStreamConnected ? 'text-emerald-400' : 'text-neutral-500'}>
                {webhookStreamConnected ? 'Live stream' : 'Stream idle'}
              </span>
            </span>
            <span className="tabular-nums">
              {webhooks.length} / {maxWebhooks} endpoints
            </span>
          </div>
        </div>

        {webhookErrorMsg && (
          <div className="rounded-lg border border-rose-500/25 bg-rose-950/20 px-3.5 py-2.5 flex items-start gap-2.5 text-xs text-rose-200">
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
            <span>{webhookErrorMsg}</span>
          </div>
        )}

        {/* One-time Signing Secret Reveal Banner */}
        {revealedWebhookSecret && (
          <div className="rounded-xl border border-emerald-500/25 bg-emerald-950/15 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-medium text-emerald-200">
                Webhook signing secret for &ldquo;{revealedWebhookSecret.name}&rdquo; — shown once
              </div>
              <button
                type="button"
                onClick={() => setRevealedWebhookSecret(null)}
                className="text-[11px] text-neutral-400 hover:text-white cursor-pointer"
              >
                Dismiss
              </button>
            </div>
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
              <code className="flex-1 px-3 py-2 rounded-lg bg-[#06070a] border border-white/[0.08] font-mono text-xs text-emerald-200 break-all">
                {revealedWebhookSecret.secret}
              </code>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => copyText('wh-secret', revealedWebhookSecret.secret)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white hover:bg-neutral-200 text-neutral-950 text-xs font-medium cursor-pointer whitespace-nowrap"
                >
                  {copiedId === 'wh-secret' ? (
                    <Check className="w-3.5 h-3.5" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>{copiedId === 'wh-secret' ? 'Copied' : 'Copy secret'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowVerifySnippet((v) => !v)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-white/[0.1] hover:bg-white/[0.05] text-neutral-200 text-xs font-medium cursor-pointer whitespace-nowrap"
                >
                  <Code2 className="w-3.5 h-3.5" />
                  <span>{showVerifySnippet ? 'Hide verification' : 'Verify code'}</span>
                </button>
              </div>
            </div>
            {showVerifySnippet && (
              <div className="space-y-1.5 pt-2 border-t border-white/[0.06]">
                <div className="flex items-center justify-between text-[11px] text-neutral-400">
                  <span>Verify header: X-JottingLabs-Signature (t=&lt;unix&gt;,v1=&lt;hmac_hex&gt;)</span>
                  <button
                    type="button"
                    onClick={() => copyText('wh-verify', webhookVerifySnippet)}
                    className="text-neutral-300 hover:text-white cursor-pointer"
                  >
                    {copiedId === 'wh-verify' ? 'Copied' : 'Copy snippet'}
                  </button>
                </div>
                <pre className="p-3 rounded-lg bg-[#06070a] border border-white/[0.07] font-mono text-[11px] text-neutral-300 overflow-x-auto leading-relaxed">
                  {webhookVerifySnippet}
                </pre>
              </div>
            )}
          </div>
        )}

        {/* Plan Gating Notice or Create Subscription Form */}
        {!webhooksEligible ? (
          <div className="rounded-xl border border-white/[0.08] bg-[#06070a] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="text-xs text-neutral-400">
              Real-time Canvas webhook subscriptions require a <span className="text-neutral-200 font-medium">Pro</span>,{' '}
              <span className="text-neutral-200 font-medium">Team</span>, or{' '}
              <span className="text-neutral-200 font-medium">Developer</span> plan.
            </div>
            <button
              type="button"
              onClick={onOpenPlanModal}
              className="px-3.5 py-1.5 rounded-lg bg-white hover:bg-neutral-200 text-neutral-950 text-xs font-medium cursor-pointer whitespace-nowrap self-start sm:self-auto"
            >
              Upgrade Plan
            </button>
          </div>
        ) : (
          <form onSubmit={handleCreateWebhook} className="space-y-3.5 max-w-4xl">
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
              <div className="sm:col-span-4">
                <label className="block text-[11px] font-medium text-neutral-400 mb-1.5">
                  Subscription name
                </label>
                <input
                  type="text"
                  value={newWebhookName}
                  onChange={(e) => setNewWebhookName(e.target.value)}
                  placeholder="e.g., Docs Sync Worker"
                  required
                  maxLength={80}
                  className="w-full px-3 py-2 rounded-lg bg-[#06070a] border border-white/[0.09] text-xs text-white placeholder-neutral-600 focus:outline-none focus:border-white/30"
                />
              </div>
              <div className="sm:col-span-5">
                <label className="block text-[11px] font-medium text-neutral-400 mb-1.5">
                  HTTPS endpoint URL
                </label>
                <input
                  type="url"
                  value={newWebhookUrl}
                  onChange={(e) => setNewWebhookUrl(e.target.value)}
                  placeholder="https://api.yourapp.com/webhooks/jottinglabs"
                  required
                  className="w-full px-3 py-2 rounded-lg bg-[#06070a] border border-white/[0.09] text-xs font-mono text-white placeholder-neutral-600 focus:outline-none focus:border-white/30"
                />
              </div>
              <div className="sm:col-span-3">
                <label className="block text-[11px] font-medium text-neutral-400 mb-1.5">
                  Document ID filter (optional)
                </label>
                <input
                  type="text"
                  value={newWebhookDocFilter}
                  onChange={(e) => setNewWebhookDocFilter(e.target.value)}
                  placeholder="All documents"
                  maxLength={80}
                  className="w-full px-3 py-2 rounded-lg bg-[#06070a] border border-white/[0.09] text-xs font-mono text-white placeholder-neutral-600 focus:outline-none focus:border-white/30"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="flex flex-wrap items-center gap-1.5">
                {CANVAS_WEBHOOK_EVENT_CATALOG.map((ev) => {
                  const active = newWebhookEvents.includes(ev.id);
                  return (
                    <button
                      key={ev.id}
                      type="button"
                      onClick={() => toggleWebhookEvent(ev.id)}
                      title={ev.description}
                      className={`px-2.5 py-1 rounded-md border text-[11px] font-mono transition-colors cursor-pointer ${
                        active
                          ? 'border-white/25 bg-white/[0.08] text-white'
                          : 'border-white/[0.07] text-neutral-500 hover:text-neutral-300'
                      }`}
                    >
                      {ev.id}
                    </button>
                  );
                })}
              </div>

              <button
                type="submit"
                disabled={creatingWebhook || !newWebhookName.trim() || !newWebhookUrl.trim()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white hover:bg-neutral-200 text-neutral-950 font-medium text-xs cursor-pointer disabled:opacity-50 whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{creatingWebhook ? 'Validating...' : 'Add Webhook'}</span>
              </button>
            </div>
          </form>
        )}

        {/* Active Subscriptions Table */}
        {webhooks.length === 0 ? (
          <div className="py-5 text-xs text-neutral-500 border-t border-white/[0.06]">
            {webhooksLoading
              ? 'Loading webhook subscriptions...'
              : 'No webhook endpoints configured yet. Add an HTTPS endpoint above to receive real-time document update payloads.'}
          </div>
        ) : (
          <div className="divide-y divide-white/[0.06] border-t border-b border-white/[0.06]">
            {webhooks.map((hook) => {
              const isTesting = busyWebhookAction === `test:${hook.id}`;
              const isToggling = busyWebhookAction === `toggle:${hook.id}`;
              const isRotating = busyWebhookAction === `rotate:${hook.id}`;
              const isDeleting = busyWebhookAction === `delete:${hook.id}`;
              return (
                <div
                  key={hook.id}
                  className="py-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3 text-xs"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                          hook.isActive ? 'bg-emerald-400' : 'bg-amber-400'
                        }`}
                      />
                      <span className="font-medium text-neutral-100">{hook.name}</span>
                      <span className="text-[10px] font-mono text-neutral-500">
                        {hook.secretPreview}
                      </span>
                      {hook.documentIdFilter && (
                        <span className="text-[10px] font-mono text-neutral-400 px-1.5 py-0.5 rounded bg-white/[0.04] border border-white/[0.06]">
                          doc: {hook.documentIdFilter}
                        </span>
                      )}
                      {!hook.isActive && (
                        <span className="text-[10px] text-amber-400 font-medium">
                          {hook.consecutiveFailures >= 10 ? 'Auto-paused (failures)' : 'Paused'}
                        </span>
                      )}
                    </div>
                    <div className="font-mono text-[11px] text-neutral-400 truncate">
                      {hook.url}
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-[10px] font-mono text-neutral-500">
                      <span>{hook.events.join(' · ')}</span>
                      <span>·</span>
                      <span className="tabular-nums text-neutral-400">
                        {hook.deliveryCount} delivered / {hook.failureCount} failed
                      </span>
                      {hook.lastStatus !== null && (
                        <>
                          <span>·</span>
                          <span
                            className={
                              hook.lastStatus >= 200 && hook.lastStatus < 300
                                ? 'text-emerald-400'
                                : 'text-rose-400'
                            }
                          >
                            Last HTTP {hook.lastStatus}
                          </span>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={isTesting}
                      onClick={() => handleSendWebhookTest(hook)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-white/[0.08] hover:bg-white/[0.05] text-neutral-300 text-[11px] font-medium cursor-pointer disabled:opacity-50"
                      title="Send a signed test payload now"
                    >
                      <Send className="w-3 h-3" />
                      <span>{isTesting ? 'Sending...' : 'Test'}</span>
                    </button>
                    <button
                      type="button"
                      disabled={isToggling}
                      onClick={() => handleToggleWebhookActive(hook)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-white/[0.08] hover:bg-white/[0.05] text-neutral-300 text-[11px] font-medium cursor-pointer disabled:opacity-50"
                    >
                      {hook.isActive ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                      <span>{hook.isActive ? 'Pause' : 'Resume'}</span>
                    </button>
                    <button
                      type="button"
                      disabled={isRotating}
                      onClick={() => handleRotateWebhookSecret(hook)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-white/[0.08] hover:bg-white/[0.05] text-neutral-300 text-[11px] font-medium cursor-pointer disabled:opacity-50"
                      title="Rotate HMAC signing secret"
                    >
                      <RotateCw className={`w-3 h-3 ${isRotating ? 'animate-spin' : ''}`} />
                      <span>Rotate</span>
                    </button>
                    <button
                      type="button"
                      disabled={isDeleting}
                      onClick={() => handleDeleteWebhook(hook)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-white/[0.08] hover:border-rose-500/35 hover:text-rose-300 text-neutral-400 text-[11px] font-medium cursor-pointer disabled:opacity-50 transition-colors"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>Delete</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Live Webhook Delivery Log */}
        {webhookDeliveries.length > 0 && (
          <div className="space-y-2 pt-1">
            <div className="flex items-center justify-between text-[11px] text-neutral-500">
              <span className="font-medium text-neutral-300">Recent Webhook Deliveries</span>
              <span className="font-mono">Signed with X-JottingLabs-Signature</span>
            </div>
            <div className="divide-y divide-white/[0.05] border-t border-b border-white/[0.06] font-mono text-[11px]">
              {webhookDeliveries.slice(0, 10).map((del) => (
                <div
                  key={del.id}
                  className="py-2 flex flex-wrap items-center justify-between gap-2"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className={`font-semibold tabular-nums ${
                        del.ok ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {del.status > 0 ? del.status : 'ERR'}
                    </span>
                    <span className="text-neutral-200">{del.event}</span>
                    <span className="text-neutral-500 truncate max-w-[220px]">{del.url}</span>
                    {del.documentId && (
                      <span className="text-neutral-500 hidden sm:inline">({del.documentId})</span>
                    )}
                    {!del.ok && del.error && (
                      <span className="text-rose-300/90 truncate max-w-[200px]">{del.error}</span>
                    )}
                  </div>
                  <div className="flex items-center gap-3 text-neutral-500 tabular-nums shrink-0">
                    <span>{del.latencyMs}ms</span>
                    <span>{new Date(del.timestamp).toLocaleTimeString()}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Quickstart Embed Snippet */}
      <section className="space-y-3 pb-8 border-b border-white/[0.06]">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-medium text-neutral-100">Quickstart Embed Snippet</h3>
            <p className="text-xs text-neutral-500 mt-0.5">
              Zero-dependency ESM bundle served directly from your instance.
            </p>
          </div>
          <button
            type="button"
            onClick={() => copyText('quick-sdk', quickInstallSnippet)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/[0.09] hover:bg-white/[0.05] text-xs font-medium text-neutral-200 cursor-pointer whitespace-nowrap"
          >
            {copiedId === 'quick-sdk' ? (
              <Check className="w-3.5 h-3.5 text-emerald-400" />
            ) : (
              <Copy className="w-3.5 h-3.5 text-neutral-400" />
            )}
            <span>{copiedId === 'quick-sdk' ? 'Copied' : 'Copy snippet'}</span>
          </button>
        </div>
        <pre className="p-4 rounded-xl bg-[#06070a] border border-white/[0.07] font-mono text-[11px] text-neutral-300 overflow-x-auto leading-relaxed">
          {quickInstallSnippet}
        </pre>
      </section>

      {/* Recent API Requests */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-medium text-neutral-100 flex items-center gap-2">
            <Activity className="w-3.5 h-3.5 text-neutral-400" />
            <span>Recent API Requests</span>
          </h3>
          <span className="text-[11px] text-neutral-500 flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-neutral-500" />
            <span>HMAC-signed tokens · Origin-checked</span>
          </span>
        </div>

        {!usage || usage.recentEvents.length === 0 ? (
          <p className="text-xs text-neutral-500 py-2">
            No API events yet. Mint a key or launch the Live Sandbox to generate telemetry.
          </p>
        ) : (
          <div className="divide-y divide-white/[0.05] border-t border-b border-white/[0.06] font-mono text-[11px]">
            {usage.recentEvents.slice(0, 12).map((ev) => (
              <div
                key={ev.id}
                className="py-2.5 flex flex-wrap items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    className={`font-semibold ${
                      ev.status >= 200 && ev.status < 300
                        ? 'text-emerald-400'
                        : 'text-rose-400'
                    }`}
                  >
                    {ev.status}
                  </span>
                  <span className="text-neutral-200 truncate">{ev.endpoint}</span>
                  <span className="text-neutral-500">{ev.widget}</span>
                </div>
                <div className="flex items-center gap-3 text-neutral-500 tabular-nums shrink-0">
                  <span>{ev.keyMasked}</span>
                  <span>{ev.latencyMs}ms</span>
                  <span>{new Date(ev.timestamp).toLocaleTimeString()}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
