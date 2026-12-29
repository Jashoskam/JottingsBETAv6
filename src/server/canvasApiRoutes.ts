import { stateDirectory } from './stateDirectory';
import express, { Express, Request, Response, NextFunction } from 'express';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { distributedRateLimit } from "./distributedRateLimit";
import type { SupabaseClient } from '@supabase/supabase-js';
import type { ContentBlock, PlanTier } from '../types';
import {
  CANVAS_PLAN_QUOTAS,
  CANVAS_WEBHOOK_EVENT_CATALOG,
  CANVAS_WIDGET_CATALOG,
  CanvasApiKeySummary,
  CanvasApiScope,
  CanvasUsageLogItem,
  CanvasWebhookDeliveryLogItem,
  CanvasWebhookEventType,
  CanvasWebhookSummary,
  CanvasWidgetType,
  DeveloperUsageProfile,
  getQuotaSpecForPlan,
  isPlanEligibleForCanvasApi,
  isValidOriginEntry,
  normalizeOrigin,
  VALID_CANVAS_SCOPES,
  VALID_CANVAS_WEBHOOK_EVENTS,
  VALID_CANVAS_WIDGETS,
} from '../utils/canvasApiConfig';
import {
  deliverWebhookPayload,
  generateWebhookSecret,
  maskWebhookSecret,
  publishWebhookDeliveryEvent,
  StoredCanvasWebhook,
  StoredWebhookDelivery,
  subscribeWebhookDeliveryStream,
  validateWebhookDestinationUrl,
  WebhookEventEnvelope,
} from './canvasWebhookEngine';

export interface CanvasAuthRequest extends Request {
  authUser?: { id: string; email?: string };
  authToken?: string;
}

interface StoredCanvasApiKey extends CanvasApiKeySummary {
  ownerId: string;
  keyHash: string;
  customDailyLimit?: number | null;
}

interface StoredEmbedSession {
  sessionId: string;
  ownerId: string;
  apiKeyId: string;
  widget: CanvasWidgetType;
  documentId?: string;
  allowedOrigin: string;
  toolboxEnabled: boolean;
  readOnly: boolean;
  theme: 'dark' | 'light';
  initialTitle?: string;
  initialBlocks?: Partial<ContentBlock>[];
  createdAt: string;
  expiresAt: string;
}

interface StoredCanvasDoc {
  id: string;
  ownerId: string;
  title: string;
  blocks: Partial<ContentBlock>[];
  createdAt: string;
  updatedAt: string;
}

interface CanvasPersistedStore {
  apiKeys: StoredCanvasApiKey[];
  sessions: StoredEmbedSession[];
  documents: StoredCanvasDoc[];
  usageLogs: Array<CanvasUsageLogItem & { ownerId: string; isSessionCreate?: boolean }>;
  webhooks: StoredCanvasWebhook[];
  webhookDeliveries: StoredWebhookDelivery[];
}

interface RegisterCanvasApiOptions {
  requireAuth: (req: CanvasAuthRequest, res: Response, next: NextFunction) => void;
  isDeveloperAccount: (email?: string | null) => boolean;
  getSupabaseServerClient: (userJwt?: string) => SupabaseClient | null;
  hasCloudStorage?: (userId: string) => Promise<boolean>;
}

const STORE_DIR = stateDirectory('.jottinglabs-canvas-api');
const STORE_FILE = path.join(STORE_DIR, 'store.json');

// Ephemeral fallback secret if CANVAS_EMBED_SECRET env var is not provided (never hardcoded)
const EMBED_SIGNING_SECRET =
  (process.env.CANVAS_EMBED_SECRET || '').trim() || crypto.randomBytes(32).toString('hex');

function getProGrantedEmails(): Set<string> {
  return new Set(
    (process.env.PRO_GRANTED_EMAILS || '')
      .split(',')
      .map((e) => e.trim().toLowerCase())
      .filter((e) => e.includes('@'))
  );
}

let memoryStore: CanvasPersistedStore | null = null;

function hashSecret(raw: string): string {
  return crypto.createHash('sha256').update(raw).digest('hex');
}

function loadStore(): CanvasPersistedStore {
  if (memoryStore) return memoryStore;
  try {
    if (fs.existsSync(STORE_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(STORE_FILE, 'utf8'));
      memoryStore = {
        apiKeys: Array.isArray(parsed?.apiKeys) ? parsed.apiKeys : [],
        sessions: Array.isArray(parsed?.sessions) ? parsed.sessions : [],
        documents: Array.isArray(parsed?.documents) ? parsed.documents : [],
        usageLogs: Array.isArray(parsed?.usageLogs) ? parsed.usageLogs : [],
        webhooks: Array.isArray(parsed?.webhooks) ? parsed.webhooks : [],
        webhookDeliveries: Array.isArray(parsed?.webhookDeliveries) ? parsed.webhookDeliveries : [],
      };
      return memoryStore;
    }
  } catch (err) {
    console.warn('[CanvasAPI] Local store load notice:', err);
  }
  memoryStore = {
    apiKeys: [],
    sessions: [],
    documents: [],
    usageLogs: [],
    webhooks: [],
    webhookDeliveries: [],
  };
  return memoryStore;
}

function saveStore(store: CanvasPersistedStore): void {
  memoryStore = store;
  try {
    if (!fs.existsSync(STORE_DIR)) {
      fs.mkdirSync(STORE_DIR, { recursive: true, mode: 0o700 });
    }
    // Prune expired sessions and cap rolling logs at 2,500 entries / 500 webhook deliveries
    const nowMs = Date.now();
    const pruned: CanvasPersistedStore = {
      ...store,
      sessions: store.sessions.filter((s) => Date.parse(s.expiresAt) > nowMs - 60_000).slice(-500),
      usageLogs: store.usageLogs.slice(-2500),
      webhooks: Array.isArray(store.webhooks) ? store.webhooks : [],
      webhookDeliveries: Array.isArray(store.webhookDeliveries)
        ? store.webhookDeliveries.slice(-500)
        : [],
    };
    memoryStore = pruned;
    const tmpFile = `${STORE_FILE}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify(pruned, null, 2), { encoding: 'utf8', mode: 0o600 });
    fs.renameSync(tmpFile, STORE_FILE);
  } catch (err) {
    console.warn('[CanvasAPI] Local store save notice:', err);
  }
}

function sanitizeWebhookSummary(w: StoredCanvasWebhook): CanvasWebhookSummary {
  const { ownerId: _o, secret: _s, ...summary } = w;
  return summary;
}

function getMaxWebhooksForPlan(planTier: PlanTier): number {
  if (planTier === 'developer') return 30;
  if (planTier === 'team') return 15;
  if (planTier === 'pro') return 5;
  return 0;
}

function recordWebhookDeliveryOutcome(
  store: CanvasPersistedStore,
  webhookId: string,
  delivery: StoredWebhookDelivery
): void {
  const target = store.webhooks.find((w) => w.id === webhookId);
  if (target) {
    target.lastDeliveredAt = delivery.timestamp;
    target.lastStatus = delivery.status;
    target.lastError = delivery.ok ? null : delivery.error || `HTTP ${delivery.status}`;
    target.deliveryCount = (target.deliveryCount || 0) + 1;
    if (delivery.ok) {
      target.consecutiveFailures = 0;
    } else {
      target.failureCount = (target.failureCount || 0) + 1;
      target.consecutiveFailures = (target.consecutiveFailures || 0) + 1;
      // Circuit breaker: auto-pause endpoints after 10 consecutive delivery failures
      if (target.consecutiveFailures >= 10) {
        target.isActive = false;
        target.lastError = `${target.lastError} (Auto-paused after 10 consecutive failures)`;
      }
    }
    target.updatedAt = new Date().toISOString();
  }
  store.webhookDeliveries.push(delivery);
  saveStore(store);

  const { ownerId: _owner, ...publicDelivery } = delivery;
  publishWebhookDeliveryEvent(delivery.ownerId, publicDelivery);
}

/**
 * Fans out a real-time signed webhook event to all active matching subscriptions for `ownerId`.
 * Runs asynchronously so Canvas API mutations never block on external receiver latency.
 */
function dispatchOwnerWebhooksAsync(
  ownerId: string,
  event: CanvasWebhookEventType,
  data: WebhookEventEnvelope['data']
): number {
  const store = loadStore();
  const matching = store.webhooks.filter((w) => {
    if (w.ownerId !== ownerId || !w.isActive) return false;
    if (!w.events.includes(event)) return false;
    if (w.documentIdFilter && data.documentId && w.documentIdFilter !== data.documentId) {
      return false;
    }
    return true;
  });

  if (matching.length === 0) return 0;

  for (const webhookSnapshot of matching) {
    const clonedHook: StoredCanvasWebhook = { ...webhookSnapshot };
    void (async () => {
      let result = await deliverWebhookPayload({
        webhook: clonedHook,
        event,
        data,
        attempt: 1,
      });
      // One automatic retry on transient 5xx or network timeout
      if (!result.ok && (result.status === 0 || result.status >= 500)) {
        await new Promise((r) => setTimeout(r, 750));
        result = await deliverWebhookPayload({
          webhook: clonedHook,
          event,
          data,
          attempt: 2,
        });
      }
      const latestStore = loadStore();
      recordWebhookDeliveryOutcome(latestStore, clonedHook.id, result);
    })();
  }

  return matching.length;
}

function resolveSafeOriginBase(req: Request): string {
  const configured = (process.env.APP_URL || '').trim();
  if (configured) {
    try {
      const parsed = new URL(configured);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        return parsed.origin;
      }
    } catch {
      // fall through to validated request host
    }
  }
  const rawProto = String(req.headers['x-forwarded-proto'] || req.protocol || 'https')
    .split(',')[0]
    .trim()
    .toLowerCase();
  const safeProto = rawProto === 'http' || rawProto === 'https' ? rawProto : 'https';
  const rawHost = String(req.headers['x-forwarded-host'] || req.headers.host || 'localhost:3000')
    .split(',')[0]
    .trim();
  const safeHost = /^[a-zA-Z0-9.-]+(?::\d{1,5})?$/.test(rawHost) ? rawHost : 'localhost:3000';
  return `${safeProto}://${safeHost}`;
}

function signEmbedSessionToken(payload: {
  sid: string;
  uid: string;
  wid: CanvasWidgetType;
  org: string;
  exp: number;
}): string {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', EMBED_SIGNING_SECRET)
    .update(encoded)
    .digest('base64url');
  return `jle_${encoded}.${sig}`;
}

function verifyEmbedSessionToken(
  token: string
): { sid: string; uid: string; wid: CanvasWidgetType; org: string; exp: number } | null {
  if (!token || typeof token !== 'string' || !token.startsWith('jle_')) return null;
  const body = token.slice(4);
  const dotIdx = body.lastIndexOf('.');
  if (dotIdx <= 0) return null;
  const encoded = body.slice(0, dotIdx);
  const providedSig = body.slice(dotIdx + 1);
  const expectedSig = crypto
    .createHmac('sha256', EMBED_SIGNING_SECRET)
    .update(encoded)
    .digest('base64url');

  const a = Buffer.from(providedSig, 'utf8');
  const b = Buffer.from(expectedSig, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
    if (!parsed?.sid || !parsed?.uid || !parsed?.exp) return null;
    if (Date.now() > Number(parsed.exp)) return null;
    return parsed;
  } catch {
    return null;
  }
}

function getBillingPeriodBounds(): { startIso: string; endIso: string; startMs: number } {
  const now = new Date();
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1, 0, 0, 0));
  const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 0, 23, 59, 59));
  return {
    startIso: start.toISOString(),
    endIso: end.toISOString(),
    startMs: start.getTime(),
  };
}

function countMonthlyUsage(
  store: CanvasPersistedStore,
  ownerId: string,
  periodStartMs: number
): { requests: number; sessions: number } {
  let requests = 0;
  let sessions = 0;
  for (const log of store.usageLogs) {
    if (log.ownerId !== ownerId) continue;
    const ts = Date.parse(log.timestamp);
    if (!Number.isNaN(ts) && ts >= periodStartMs) {
      requests += 1;
      if (log.isSessionCreate) sessions += 1;
    }
  }
  return { requests, sessions };
}

function sanitizeKeySummary(k: StoredCanvasApiKey): CanvasApiKeySummary {
  const { ownerId: _o, keyHash: _h, ...summary } = k;
  return summary;
}

function sanitizeIncomingBlocks(blocks: unknown): Partial<ContentBlock>[] {
  if (!Array.isArray(blocks)) return [];
  return blocks.slice(0, 150).map((raw, idx) => {
    const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
    const content = typeof obj.content === 'string' ? obj.content.slice(0, 20_000) : '';
    const block: Partial<ContentBlock> = {
      id: typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim().slice(0, 64) : `blk_${idx + 1}`,
      type: (typeof obj.type === 'string' ? obj.type : 'paragraph') as ContentBlock['type'],
      content,
    };
    if (typeof obj.language === 'string') {
      block.language = obj.language.slice(0, 32) as ContentBlock['language'];
    }
    if (typeof obj.calloutType === 'string') {
      block.calloutType = obj.calloutType as ContentBlock['calloutType'];
    }
    if (obj.tableData && typeof obj.tableData === 'object') {
      const td = obj.tableData as Record<string, unknown>;
      const headers = Array.isArray(td.headers)
        ? td.headers.slice(0, 20).map((h) => String(h ?? '').slice(0, 200))
        : [];
      const rows = Array.isArray(td.rows)
        ? td.rows.slice(0, 100).map((r) =>
            Array.isArray(r) ? r.slice(0, 20).map((c) => String(c ?? '').slice(0, 500)) : []
          )
        : [];
      block.tableData = { headers, rows };
    }
    return block;
  });
}

async function resolveUserPlanTier(
  req: CanvasAuthRequest,
  options: RegisterCanvasApiOptions
): Promise<PlanTier> {
  const email = (req.authUser?.email || '').trim().toLowerCase();
  if (options.isDeveloperAccount(email)) return 'developer';
  if (email && getProGrantedEmails().has(email)) return 'pro';

  const supa = options.getSupabaseServerClient(req.authToken);
  if (supa && req.authUser?.id) {
    try {
      const { data: profile } = await supa
        .from('profiles')
        .select('plan_tier')
        .eq('id', req.authUser.id)
        .maybeSingle();
      const rawPlan = String(profile?.plan_tier || '').toLowerCase();
      if (rawPlan === 'developer' || rawPlan === 'team' || rawPlan === 'pro' || rawPlan === 'free') {
        return rawPlan as PlanTier;
      }
    } catch {}
  }

  return 'free';
}

function buildHostedSdkScript(originBase: string): string {
  const safeOriginComment = originBase.replace(/\*\//g, '');
  const safeOriginLiteral = JSON.stringify(originBase);
  return `/*!
 * JottingLabs Canvas & Widget SDK v1.0.0
 * Origin-verified iframe embed controller + REST API client
 * Docs: ${safeOriginComment}
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.JottingLabsCanvas = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  var CHANNEL = 'jottinglabs:canvas-bridge:v1';

  function stripSlash(url) {
    return String(url || '').replace(/\\/+$/, '');
  }

  function createCanvasClient(options) {
    if (!options || !options.baseUrl || !options.apiKey) {
      throw new Error('createCanvasClient requires { baseUrl, apiKey }');
    }
    var base = stripSlash(options.baseUrl);
    function req(path, init) {
      var headers = Object.assign(
        {
          Authorization: 'Bearer ' + options.apiKey,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        (init && init.headers) || {}
      );
      return fetch(base + path, Object.assign({}, init, { headers: headers })).then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (body) {
          if (!r.ok) throw new Error((body && body.error) || 'Canvas API error (' + r.status + ')');
          return body;
        });
      });
    }
    return {
      widgets: {
        list: function () { return req('/api/v1/canvas/widgets', { method: 'GET' }); },
      },
      sessions: {
        create: function (input) {
          return req('/api/v1/canvas/sessions', { method: 'POST', body: JSON.stringify(input) });
        },
      },
      documents: {
        list: function () { return req('/api/v1/canvas/documents', { method: 'GET' }); },
        get: function (id) { return req('/api/v1/canvas/documents/' + encodeURIComponent(id), { method: 'GET' }); },
        create: function (doc) { return req('/api/v1/canvas/documents', { method: 'POST', body: JSON.stringify(doc) }); },
        update: function (id, doc) {
          return req('/api/v1/canvas/documents/' + encodeURIComponent(id), { method: 'PUT', body: JSON.stringify(doc) });
        },
        remove: function (id) {
          return req('/api/v1/canvas/documents/' + encodeURIComponent(id), { method: 'DELETE' });
        },
      },
      webhooks: {
        list: function () { return req('/api/v1/canvas/webhooks', { method: 'GET' }); },
        create: function (input) {
          return req('/api/v1/canvas/webhooks', { method: 'POST', body: JSON.stringify(input) });
        },
        remove: function (id) {
          return req('/api/v1/canvas/webhooks/' + encodeURIComponent(id), { method: 'DELETE' });
        },
      },
    };
  }

  function mountJottingCanvas(container, options) {
    if (!container || !(container instanceof HTMLElement)) {
      throw new Error('mountJottingCanvas requires a valid DOM HTMLElement container');
    }
    var opts = options || {};
    var baseUrl = stripSlash(opts.baseUrl || ${safeOriginLiteral});
    var hostOrigin = new URL(baseUrl).origin;
    var widget = opts.widget || 'canvas';
    var params = new URLSearchParams();
    params.set('embed', widget === 'canvas' ? 'canvas' : 'widget');
    if (widget !== 'canvas') params.set('widget', widget);
    if (opts.sessionToken) params.set('token', opts.sessionToken);
    if (opts.sandbox) params.set('sandbox', '1');
    if (opts.toolbox !== undefined) params.set('toolbox', opts.toolbox ? '1' : '0');
    if (opts.readOnly) params.set('readOnly', '1');
    if (opts.theme) params.set('theme', opts.theme);
    params.set('parentOrigin', window.location.origin);

    var iframe = document.createElement('iframe');
    iframe.src = baseUrl + '/?' + params.toString();
    iframe.title = 'JottingLabs Embedded ' + widget;
    iframe.style.width = '100%';
    iframe.style.height = typeof opts.height === 'number' ? opts.height + 'px' : (opts.height || '520px');
    iframe.style.border = '0';
    iframe.style.borderRadius = '12px';
    iframe.style.backgroundColor = opts.theme === 'light' ? '#ffffff' : '#0A0B0F';
    iframe.setAttribute('allow', 'clipboard-read; clipboard-write');

    container.innerHTML = '';
    container.appendChild(iframe);

    var seq = 0;
    var ready = false;
    var queue = [];
    var pending = {};

    function send(msg) {
      if (iframe.contentWindow) {
        iframe.contentWindow.postMessage(Object.assign({ channel: CHANNEL }, msg), hostOrigin);
      }
    }

    function callRpc(method, payload) {
      return new Promise(function (resolve, reject) {
        function dispatch() {
          var id = 'rpc_' + (++seq) + '_' + Date.now();
          var timer = window.setTimeout(function () {
            delete pending[id];
            reject(new Error('JottingLabs SDK timeout: ' + method));
          }, 8000);
          pending[id] = { resolve: resolve, reject: reject, timer: timer };
          send({ kind: 'rpc_request', requestId: id, method: method, payload: payload });
        }
        if (!ready) queue.push(dispatch);
        else dispatch();
      });
    }

    function onMessage(ev) {
      if (ev.origin !== hostOrigin || ev.source !== iframe.contentWindow) return;
      var data = ev.data;
      if (!data || data.channel !== CHANNEL) return;
      if (data.kind === 'rpc_response' && pending[data.requestId]) {
        var entry = pending[data.requestId];
        window.clearTimeout(entry.timer);
        delete pending[data.requestId];
        if (data.error) entry.reject(new Error(String(data.error)));
        else entry.resolve(data.result);
        return;
      }
      if (data.kind === 'event') {
        if (data.event === 'ready') {
          ready = true;
          if (opts.initialDocument) callRpc('setDocument', opts.initialDocument).catch(function () {});
          while (queue.length) queue.shift()();
          if (opts.onReady) opts.onReady(data.payload);
        } else if (data.event === 'change' && opts.onChange) opts.onChange(data.payload);
        else if (data.event === 'save' && opts.onSave) opts.onSave(data.payload);
        else if (data.event === 'selectionChange' && opts.onSelectionChange) opts.onSelectionChange(data.payload);
        else if (data.event === 'resize' && opts.onResize && data.payload) opts.onResize(data.payload.heightPx);
        else if (data.event === 'error' && opts.onError) opts.onError(data.payload);
      }
    }

    window.addEventListener('message', onMessage);

    return {
      iframe: iframe,
      getDocument: function () { return callRpc('getDocument'); },
      setDocument: function (doc) { return callRpc('setDocument', doc); },
      insertBlock: function (block) { return callRpc('insertBlock', block); },
      toggleToolbox: function (visible) { return callRpc('toggleToolbox', { visible: Boolean(visible) }); },
      setTheme: function (theme) { return callRpc('setTheme', { theme: theme }); },
      destroy: function () {
        window.removeEventListener('message', onMessage);
        Object.keys(pending).forEach(function (id) {
          window.clearTimeout(pending[id].timer);
          pending[id].reject(new Error('Controller destroyed'));
          delete pending[id];
        });
        if (iframe.parentNode === container) container.removeChild(iframe);
      },
    };
  }

  return {
    CHANNEL: CHANNEL,
    createCanvasClient: createCanvasClient,
    mountJottingCanvas: mountJottingCanvas,
  };
});
`;
}

function buildHostedSdkTypes(): string {
  return `export type CanvasWidgetType =
  | 'canvas'
  | 'latex'
  | 'code'
  | 'table'
  | 'callout'
  | 'diagram'
  | 'mindmap';

export interface CanvasBlock {
  id?: string;
  type: string;
  content?: string;
  language?: string;
  calloutType?: 'info' | 'warning' | 'tip' | 'error';
  tableData?: { headers: string[]; rows: string[][] };
}

export interface CanvasDocumentPayload {
  id?: string;
  title: string;
  blocks: CanvasBlock[];
  updatedAt?: string;
}

export interface CreateEmbedSessionInput {
  widget?: CanvasWidgetType;
  allowedOrigin: string;
  documentId?: string;
  title?: string;
  blocks?: CanvasBlock[];
  toolboxEnabled?: boolean;
  readOnly?: boolean;
  theme?: 'dark' | 'light';
  ttlSeconds?: number;
}

export interface EmbedSessionResponse {
  sessionId: string;
  sessionToken: string;
  embedUrl: string;
  widget: CanvasWidgetType;
  allowedOrigin: string;
  expiresAt: string;
}

export interface MountJottingCanvasOptions {
  baseUrl: string;
  sessionToken?: string;
  sandbox?: boolean;
  widget?: CanvasWidgetType;
  toolbox?: boolean;
  readOnly?: boolean;
  theme?: 'dark' | 'light';
  height?: number | string;
  initialDocument?: CanvasDocumentPayload;
  onReady?: (meta: { widget: CanvasWidgetType; version: string }) => void;
  onChange?: (doc: CanvasDocumentPayload) => void;
  onSave?: (doc: CanvasDocumentPayload) => void;
  onSelectionChange?: (sel: { blockId: string | null; text: string }) => void;
  onResize?: (heightPx: number) => void;
  onError?: (err: { code: string; message: string }) => void;
}

export interface MountedCanvasController {
  iframe: HTMLIFrameElement;
  getDocument: () => Promise<CanvasDocumentPayload>;
  setDocument: (doc: CanvasDocumentPayload) => Promise<void>;
  insertBlock: (block: CanvasBlock) => Promise<void>;
  toggleToolbox: (visible: boolean) => Promise<void>;
  setTheme: (theme: 'dark' | 'light') => Promise<void>;
  destroy: () => void;
}

export declare function createCanvasClient(options: { baseUrl: string; apiKey: string }): {
  widgets: { list: () => Promise<{ data: unknown[] }> };
  sessions: { create: (input: CreateEmbedSessionInput) => Promise<{ data: EmbedSessionResponse }> };
  documents: {
    list: () => Promise<{ data: CanvasDocumentPayload[] }>;
    get: (docId: string) => Promise<{ data: CanvasDocumentPayload }>;
    create: (doc: CanvasDocumentPayload) => Promise<{ data: CanvasDocumentPayload }>;
    update: (docId: string, doc: CanvasDocumentPayload) => Promise<{ data: CanvasDocumentPayload }>;
    remove: (docId: string) => Promise<{ data: { id: string; deleted: boolean } }>;
  };
  webhooks: {
    list: () => Promise<{ data: unknown[] }>;
    create: (input: { name: string; url: string; events: string[]; documentIdFilter?: string }) => Promise<{ data: unknown }>;
    remove: (webhookId: string) => Promise<{ data: { id: string; deleted: boolean } }>;
  };
};

export declare function mountJottingCanvas(
  container: HTMLElement,
  options: MountJottingCanvasOptions
): MountedCanvasController;
`;
}

export function registerCanvasApiRoutes(app: Express, options: RegisterCanvasApiOptions): void {
  const { requireAuth } = options;

  const canvasApiLimiter = distributedRateLimit("canvasApiRoutes:canvasApiLimiter", {
    windowMs: 60 * 1000,
    max: 180,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Canvas API rate limit exceeded. Please retry after a minute.' },
  });

  // Hosted zero-dependency Browser/UMD SDK + TypeScript definitions
  app.get('/sdk/jottinglabs-canvas.js', (req: Request, res: Response) => {
    const originBase = resolveSafeOriginBase(req);
    res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.send(buildHostedSdkScript(originBase));
  });

  app.get('/sdk/jottinglabs-canvas.d.ts', (_req: Request, res: Response) => {
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.send(buildHostedSdkTypes());
  });

  // Public Canvas & Widget Catalog
  app.get('/api/v1/canvas/widgets', (_req: Request, res: Response) => {
    res.json({
      data: CANVAS_WIDGET_CATALOG,
      quotas: CANVAS_PLAN_QUOTAS,
      meta: {
        apiVersion: '1.0.0',
        bridgeChannel: 'jottinglabs:canvas-bridge:v1',
        sdkUrl: '/sdk/jottinglabs-canvas.js',
        typesUrl: '/sdk/jottinglabs-canvas.d.ts',
      },
    });
  });

  // Public OpenAPI 3.1 Spec for Canvas & Widget API
  app.get('/api/v1/canvas/openapi.json', (req: Request, res: Response) => {
    const originBase = resolveSafeOriginBase(req);
    res.json({
      openapi: '3.1.0',
      info: {
        title: 'JottingLabs Embeddable Canvas & Widgets API',
        version: '1.0.0',
        description:
          'Embed JottingLabs Document Canvas, Floating Formatting Toolbox, LaTeX Equation Editor, Code Runner, Tables, Callouts, Mermaid Diagrams, and Mindmaps into external applications.',
      },
      servers: [{ url: originBase }],
      components: {
        securitySchemes: {
          BearerApiKey: {
            type: 'http',
            scheme: 'bearer',
            bearerFormat: 'jl_canvas_...',
          },
        },
      },
      paths: {
        '/api/v1/canvas/widgets': {
          get: { summary: 'List all embeddable canvas & widget specifications and tier quotas' },
        },
        '/api/v1/canvas/sessions': {
          post: {
            summary: 'Mint a short-lived origin-bound embed session token for iframe mounting',
            security: [{ BearerApiKey: [] }],
          },
        },
        '/api/v1/canvas/sessions/verify': {
          post: { summary: 'Verify an embed session token and hydrate initial canvas blocks' },
        },
        '/api/v1/canvas/documents': {
          get: { summary: 'List canvas documents owned by the API key account', security: [{ BearerApiKey: [] }] },
          post: { summary: 'Create a structured canvas document for embedding', security: [{ BearerApiKey: [] }] },
        },
        '/api/v1/canvas/documents/{docId}': {
          get: { summary: 'Fetch a single canvas document by ID', security: [{ BearerApiKey: [] }] },
          put: { summary: 'Update a canvas document title and structured ContentBlock[] (emits document.updated webhooks)', security: [{ BearerApiKey: [] }] },
          delete: { summary: 'Delete a canvas document (emits document.deleted webhooks)', security: [{ BearerApiKey: [] }] },
        },
        '/api/v1/canvas/webhooks': {
          get: { summary: 'List real-time webhook subscriptions for this API key account', security: [{ BearerApiKey: [] }] },
          post: { summary: 'Subscribe an external HTTPS endpoint to real-time document & session events', security: [{ BearerApiKey: [] }] },
        },
        '/api/v1/canvas/webhooks/{webhookId}': {
          delete: { summary: 'Delete a webhook subscription by ID', security: [{ BearerApiKey: [] }] },
        },
        '/api/developer/usage': {
          get: { summary: 'Fetch the signed-in user Developer Usage Profile, quotas, keys, and logs' },
        },
        '/api/developer/keys': {
          post: { summary: 'Provision a new scoped Canvas API key (Pro, Team & Developer plans)' },
        },
        '/api/developer/webhooks': {
          get: { summary: 'List real-time webhook subscriptions and recent delivery logs' },
          post: { summary: 'Create a signed HTTPS webhook subscription for document updates' },
        },
      },
    });
  });

  // Helper: authenticate external Canvas API requests with Bearer `jl_canvas_...` key + origin + quota guard
  async function authenticateCanvasApiKey(
    req: Request,
    res: Response,
    requiredScope: CanvasApiScope,
    widget: CanvasWidgetType | 'system' = 'system',
    isSessionCreate = false
  ): Promise<StoredCanvasApiKey | null> {
    const startMs = Date.now();
    const authHeader = String(req.headers.authorization || '');
    const rawKey = authHeader.startsWith('Bearer ')
      ? authHeader.slice(7).trim()
      : String(req.headers['x-api-key'] || '').trim();

    if (!rawKey || (!rawKey.startsWith('jl_canvas_') && !rawKey.startsWith('jlc_live_'))) {
      res.status(401).json({ error: 'Missing or invalid Canvas API key. Pass Authorization: Bearer jl_canvas_...' });
      return null;
    }

    let store = loadStore();
    const keyHash = hashSecret(rawKey);
    let matched = store.apiKeys.find((k) => k.keyHash === keyHash && k.isActive && !k.revokedAt);
    if (!matched) {
      res.status(401).json({ error: 'Canvas API key is invalid or has been revoked.' });
      return null;
    }

    try {
      if (options.hasCloudStorage ? !(await options.hasCloudStorage(matched.ownerId)) : process.env.NODE_ENV === 'production') {
        res.status(403).json({ error: 'Cloud plan required.' }); return null;
      }
    } catch { res.status(503).json({ error: 'Entitlement unavailable.' }); return null; }
    // The entitlement lookup yields to other requests. Reload file-backed state
    // before updating usage so a concurrent revocation or write is not lost.
    store = loadStore();
    matched = store.apiKeys.find(k => k.keyHash === keyHash && k.isActive && !k.revokedAt);
    if (!matched) { res.status(401).json({ error: 'Canvas key revoked.' }); return null; }
    const quota = getQuotaSpecForPlan(matched.planTier);
    if (!quota.eligible) {
      res.status(403).json({ error: 'Canvas API requires a Pro, Team, or Developer plan.' });
      return null;
    }

    if (!matched.scopes.includes(requiredScope)) {
      res.status(403).json({ error: `API key lacks required scope "${requiredScope}".` });
      return null;
    }

    // Origin check for browser-originated requests
    const reqOrigin = normalizeOrigin(String(req.headers.origin || ''));
    if (reqOrigin && matched.allowedOrigins.length > 0) {
      const allowed = matched.allowedOrigins.map((o) => normalizeOrigin(o));
      if (!allowed.includes(reqOrigin)) {
        res.status(403).json({ error: `Origin "${reqOrigin}" is not in this API key's allowedOrigins list.` });
        return null;
      }
      res.setHeader('Access-Control-Allow-Origin', reqOrigin);
      res.setHeader('Vary', 'Origin');
    }

    const period = getBillingPeriodBounds();
    const monthly = countMonthlyUsage(store, matched.ownerId, period.startMs);
    if (monthly.requests >= quota.monthlyRequests) {
      res.status(429).json({
        error: `Monthly Canvas API request quota exceeded (${quota.monthlyRequests.toLocaleString()} requests/month on ${quota.label}).`,
      });
      return null;
    }
    if (isSessionCreate && monthly.sessions >= quota.monthlyEmbedSessions) {
      res.status(429).json({
        error: `Monthly embed session quota exceeded (${quota.monthlyEmbedSessions.toLocaleString()} sessions/month on ${quota.label}).`,
      });
      return null;
    }

    if (typeof matched.customDailyLimit === 'number' && matched.customDailyLimit > 0) {
      const todayIsoPrefix = new Date().toISOString().slice(0, 10);
      const todayKeyCalls = store.usageLogs.filter(
        (l) => l.keyPrefix === matched.keyPrefix && l.timestamp.startsWith(todayIsoPrefix)
      ).length;
      if (todayKeyCalls >= matched.customDailyLimit) {
        res.status(429).json({
          error: `Daily Canvas API limit exceeded for this key (${matched.customDailyLimit.toLocaleString()} requests/day).`,
        });
        return null;
      }
    }

    matched.requestCount = (matched.requestCount || 0) + 1;
    if (isSessionCreate) {
      matched.sessionCount = (matched.sessionCount || 0) + 1;
    }
    matched.lastUsedAt = new Date().toISOString();

    store.usageLogs.push({
      id: `log_${crypto.randomBytes(6).toString('hex')}`,
      ownerId: matched.ownerId,
      timestamp: new Date().toISOString(),
      method: req.method,
      path: req.path,
      widget,
      status: 200,
      latencyMs: Math.max(1, Date.now() - startMs),
      keyPrefix: matched.keyPrefix,
      origin: reqOrigin || undefined,
      isSessionCreate,
    });
    saveStore(store);
    return matched;
  }

  // CORS preflight for /api/v1/canvas/*
  app.options('/api/v1/canvas/*splat', (req: Request, res: Response) => {
    const reqOrigin = normalizeOrigin(String(req.headers.origin || ''));
    if (reqOrigin) {
      res.setHeader('Access-Control-Allow-Origin', reqOrigin);
      res.setHeader('Vary', 'Origin');
    }
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type, X-API-Key');
    res.status(204).end();
  });

  // Mint short-lived signed Embed Session Token
  app.post('/api/v1/canvas/sessions', canvasApiLimiter, async (req: Request, res: Response) => {
    const body = req.body || {};
    const widget: CanvasWidgetType = VALID_CANVAS_WIDGETS.includes(body.widget)
      ? body.widget
      : 'canvas';
    const requiredScope: CanvasApiScope = widget === 'canvas' ? 'canvas:embed' : 'widgets:render';
    const apiKey = await authenticateCanvasApiKey(req, res, requiredScope, widget, true);
    if (!apiKey) return;

    if (apiKey.allowedWidgets.length > 0 && !apiKey.allowedWidgets.includes(widget)) {
      res.status(403).json({ error: `Widget "${widget}" is not enabled on this API key.` });
      return;
    }

    const allowedOrigin = normalizeOrigin(body.allowedOrigin);
    if (!allowedOrigin) {
      res.status(400).json({ error: 'Valid HTTPS/HTTP "allowedOrigin" is required (e.g., https://yourapp.com).' });
      return;
    }
    if (apiKey.allowedOrigins.length > 0) {
      const keyOrigins = apiKey.allowedOrigins.map((o) => normalizeOrigin(o));
      if (!keyOrigins.includes(allowedOrigin)) {
        res.status(403).json({ error: `Requested allowedOrigin "${allowedOrigin}" is not permitted by this API key.` });
        return;
      }
    }

    const ttlSeconds = Math.min(3600, Math.max(60, Number(body.ttlSeconds) || 1800));
    const expiresAtMs = Date.now() + ttlSeconds * 1000;
    const sessionId = `ses_${crypto.randomBytes(8).toString('hex')}`;
    const sessionToken = signEmbedSessionToken({
      sid: sessionId,
      uid: apiKey.ownerId,
      wid: widget,
      org: allowedOrigin,
      exp: expiresAtMs,
    });

    const store = loadStore();
    const storedSession: StoredEmbedSession = {
      sessionId,
      ownerId: apiKey.ownerId,
      apiKeyId: apiKey.id,
      widget,
      documentId: typeof body.documentId === 'string' ? body.documentId.trim().slice(0, 64) : undefined,
      allowedOrigin,
      toolboxEnabled: body.toolboxEnabled !== false,
      readOnly: Boolean(body.readOnly),
      theme: body.theme === 'light' ? 'light' : 'dark',
      initialTitle: typeof body.title === 'string' ? body.title.slice(0, 200) : undefined,
      initialBlocks: Array.isArray(body.blocks) ? sanitizeIncomingBlocks(body.blocks) : undefined,
      createdAt: new Date().toISOString(),
      expiresAt: new Date(expiresAtMs).toISOString(),
    };
    store.sessions.push(storedSession);
    saveStore(store);

    const originBase = resolveSafeOriginBase(req);
    const embedParams = new URLSearchParams({
      embed: widget === 'canvas' ? 'canvas' : 'widget',
      token: sessionToken,
      toolbox: storedSession.toolboxEnabled ? '1' : '0',
      theme: storedSession.theme,
    });
    if (widget !== 'canvas') embedParams.set('widget', widget);
    if (storedSession.readOnly) embedParams.set('readOnly', '1');

    const embedUrl = `${originBase}/?${embedParams.toString()}`;
    dispatchOwnerWebhooksAsync(apiKey.ownerId, 'session.created', {
      sessionId,
      widget,
      documentId: storedSession.documentId,
      updatedAt: storedSession.createdAt,
      source: 'canvas_api',
    });

    res.status(201).json({
      sessionId,
      sessionToken,
      embedUrl,
      expiresAt: storedSession.expiresAt,
      data: {
        sessionId,
        sessionToken,
        embedUrl,
        widget,
        allowedOrigin,
        toolboxEnabled: storedSession.toolboxEnabled,
        readOnly: storedSession.readOnly,
        theme: storedSession.theme,
        expiresAt: storedSession.expiresAt,
      },
    });
  });

  // Verify Embed Session Token inside iframe host
  app.post('/api/v1/canvas/sessions/verify', canvasApiLimiter, async (req: Request, res: Response) => {
    const token = String(req.body?.token || '').trim();
    const verified = verifyEmbedSessionToken(token);
    if (!verified) {
      res.status(401).json({ error: 'Embed session token is invalid or expired.' });
      return;
    }

    try {
      if (options.hasCloudStorage ? !(await options.hasCloudStorage(verified.uid)) : process.env.NODE_ENV === 'production') return res.status(403).json({ error: 'Cloud plan required.' });
    } catch { return res.status(503).json({ error: 'Entitlement unavailable.' }); }
    const store = loadStore();
    const session = store.sessions.find((s) => s.sessionId === verified.sid && s.ownerId === verified.uid);
    if (!session) {
      res.status(404).json({ error: 'Embed session no longer exists.' });
      return;
    }

    const linkedDoc = session.documentId
      ? store.documents.find((d) => d.id === session.documentId && d.ownerId === session.ownerId)
      : undefined;

    res.json({
      data: {
        sessionId: session.sessionId,
        widget: session.widget,
        allowedOrigin: session.allowedOrigin,
        toolboxEnabled: session.toolboxEnabled,
        readOnly: session.readOnly,
        theme: session.theme,
        expiresAt: session.expiresAt,
        document: linkedDoc
          ? { id: linkedDoc.id, title: linkedDoc.title, blocks: linkedDoc.blocks, updatedAt: linkedDoc.updatedAt }
          : session.initialBlocks
          ? {
              id: session.documentId || session.sessionId,
              title: session.initialTitle || 'Embedded Canvas Document',
              blocks: session.initialBlocks,
              updatedAt: session.createdAt,
            }
          : null,
      },
    });
  });

  // Canvas Document REST CRUD
  app.get('/api/v1/canvas/documents', canvasApiLimiter, async (req: Request, res: Response) => {
    const apiKey = await authenticateCanvasApiKey(req, res, 'canvas:read', 'canvas');
    if (!apiKey) return;
    const store = loadStore();
    const docs = store.documents
      .filter((d) => d.ownerId === apiKey.ownerId)
      .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
    res.json({ data: docs.map(({ ownerId: _o, ...rest }) => rest) });
  });

  app.post('/api/v1/canvas/documents', canvasApiLimiter, async (req: Request, res: Response) => {
    const apiKey = await authenticateCanvasApiKey(req, res, 'canvas:write', 'canvas');
    if (!apiKey) return;
    const title = String(req.body?.title || 'Untitled Canvas Document').trim().slice(0, 200);
    const blocks = sanitizeIncomingBlocks(req.body?.blocks);
    const now = new Date().toISOString();
    const doc: StoredCanvasDoc = {
      id: `cdoc_${crypto.randomBytes(6).toString('hex')}`,
      ownerId: apiKey.ownerId,
      title,
      blocks,
      createdAt: now,
      updatedAt: now,
    };
    const store = loadStore();
    store.documents.push(doc);
    saveStore(store);
    dispatchOwnerWebhooksAsync(apiKey.ownerId, 'document.created', {
      documentId: doc.id,
      title: doc.title,
      blockCount: doc.blocks.length,
      updatedAt: doc.updatedAt,
      source: 'canvas_api',
    });
    const { ownerId: _o, ...safeDoc } = doc;
    res.status(201).json({ data: safeDoc });
  });

  app.get('/api/v1/canvas/documents/:docId', canvasApiLimiter, async (req: Request, res: Response) => {
    const apiKey = await authenticateCanvasApiKey(req, res, 'canvas:read', 'canvas');
    if (!apiKey) return;
    const store = loadStore();
    const doc = store.documents.find((d) => d.id === req.params.docId && d.ownerId === apiKey.ownerId);
    if (!doc) {
      res.status(404).json({ error: 'Canvas document not found.' });
      return;
    }
    const { ownerId: _o, ...safeDoc } = doc;
    res.json({ data: safeDoc });
  });

  app.put('/api/v1/canvas/documents/:docId', canvasApiLimiter, async (req: Request, res: Response) => {
    const apiKey = await authenticateCanvasApiKey(req, res, 'canvas:write', 'canvas');
    if (!apiKey) return;
    const store = loadStore();
    const idx = store.documents.findIndex((d) => d.id === req.params.docId && d.ownerId === apiKey.ownerId);
    if (idx < 0) {
      res.status(404).json({ error: 'Canvas document not found.' });
      return;
    }
    const updated: StoredCanvasDoc = {
      ...store.documents[idx],
      title:
        typeof req.body?.title === 'string' && req.body.title.trim()
          ? req.body.title.trim().slice(0, 200)
          : store.documents[idx].title,
      blocks: Array.isArray(req.body?.blocks)
        ? sanitizeIncomingBlocks(req.body.blocks)
        : store.documents[idx].blocks,
      updatedAt: new Date().toISOString(),
    };
    store.documents[idx] = updated;
    saveStore(store);
    dispatchOwnerWebhooksAsync(apiKey.ownerId, 'document.updated', {
      documentId: updated.id,
      title: updated.title,
      blockCount: updated.blocks.length,
      updatedAt: updated.updatedAt,
      source: 'canvas_api',
    });
    const { ownerId: _o, ...safeDoc } = updated;
    res.json({ data: safeDoc });
  });

  app.delete('/api/v1/canvas/documents/:docId', canvasApiLimiter, async (req: Request, res: Response) => {
    const apiKey = await authenticateCanvasApiKey(req, res, 'canvas:write', 'canvas');
    if (!apiKey) return;
    const store = loadStore();
    const idx = store.documents.findIndex((d) => d.id === req.params.docId && d.ownerId === apiKey.ownerId);
    if (idx < 0) {
      res.status(404).json({ error: 'Canvas document not found.' });
      return;
    }
    const [removed] = store.documents.splice(idx, 1);
    saveStore(store);
    dispatchOwnerWebhooksAsync(apiKey.ownerId, 'document.deleted', {
      documentId: removed.id,
      title: removed.title,
      blockCount: removed.blocks.length,
      updatedAt: new Date().toISOString(),
      source: 'canvas_api',
    });
    res.json({ data: { id: removed.id, deleted: true } });
  });

  // External Canvas API v1 Real-Time Webhook Subscriptions
  app.get('/api/v1/canvas/webhooks', canvasApiLimiter, async (req: Request, res: Response) => {
    const apiKey = await authenticateCanvasApiKey(req, res, 'canvas:read', 'system');
    if (!apiKey) return;
    const store = loadStore();
    const hooks = store.webhooks
      .filter((w) => w.ownerId === apiKey.ownerId)
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
      .map(sanitizeWebhookSummary);
    res.json({ data: hooks });
  });

  app.post('/api/v1/canvas/webhooks', canvasApiLimiter, async (req: Request, res: Response) => {
    const apiKey = await authenticateCanvasApiKey(req, res, 'canvas:write', 'system');
    if (!apiKey) return;
    const store = loadStore();
    const maxHooks = getMaxWebhooksForPlan(apiKey.planTier);
    const existingCount = store.webhooks.filter((w) => w.ownerId === apiKey.ownerId).length;
    if (existingCount >= maxHooks) {
      res.status(403).json({
        error: `Webhook subscription limit reached (${maxHooks} endpoints on ${apiKey.planTier}).`,
      });
      return;
    }

    const name = String(req.body?.name || '').trim().slice(0, 80);
    if (!name) {
      res.status(400).json({ error: 'Provide a descriptive webhook name.' });
      return;
    }

    const urlCheck = await validateWebhookDestinationUrl(String(req.body?.url || ''));
    if (!urlCheck.valid || !urlCheck.normalizedUrl) {
      res.status(400).json({ error: urlCheck.reason || 'Invalid webhook URL.' });
      return;
    }

    const rawEvents = Array.isArray(req.body?.events) ? req.body.events : ['document.updated'];
    const events = rawEvents.filter((e: unknown): e is CanvasWebhookEventType =>
      VALID_CANVAS_WEBHOOK_EVENTS.includes(e as CanvasWebhookEventType)
    );
    if (events.length === 0) {
      res.status(400).json({ error: 'Select at least one valid webhook event type.' });
      return;
    }

    const documentIdFilter =
      typeof req.body?.documentIdFilter === 'string' && req.body.documentIdFilter.trim()
        ? req.body.documentIdFilter.trim().slice(0, 80)
        : null;

    const secret = generateWebhookSecret();
    const now = new Date().toISOString();
    const record: StoredCanvasWebhook = {
      id: `whk_${crypto.randomBytes(6).toString('hex')}`,
      ownerId: apiKey.ownerId,
      name,
      url: urlCheck.normalizedUrl,
      events,
      documentIdFilter,
      secret,
      secretPreview: maskWebhookSecret(secret),
      isActive: true,
      createdAt: now,
      updatedAt: now,
      lastDeliveredAt: null,
      lastStatus: null,
      lastError: null,
      deliveryCount: 0,
      failureCount: 0,
      consecutiveFailures: 0,
    };

    store.webhooks.push(record);
    saveStore(store);

    res.status(201).json({
      data: {
        webhook: sanitizeWebhookSummary(record),
        signingSecret: secret,
      },
    });
  });

  app.delete('/api/v1/canvas/webhooks/:webhookId', canvasApiLimiter, async (req: Request, res: Response) => {
    const apiKey = await authenticateCanvasApiKey(req, res, 'canvas:write', 'system');
    if (!apiKey) return;
    const store = loadStore();
    const idx = store.webhooks.findIndex(
      (w) => w.id === req.params.webhookId && w.ownerId === apiKey.ownerId
    );
    if (idx < 0) {
      res.status(404).json({ error: 'Webhook subscription not found.' });
      return;
    }
    const [removed] = store.webhooks.splice(idx, 1);
    saveStore(store);
    res.json({ data: { id: removed.id, deleted: true } });
  });

  // =========================================================================
  // AUTHENTICATED USER DEVELOPER USAGE PROFILE & KEY MANAGEMENT (/api/developer/*)
  // =========================================================================

  app.get('/api/developer/usage', requireAuth, async (req: CanvasAuthRequest, res: Response) => {
    const uid = req.authUser?.id;
    if (!uid) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }

    const planTier = await resolveUserPlanTier(req, options);
    const quotas = getQuotaSpecForPlan(planTier);
    const store = loadStore();
    const period = getBillingPeriodBounds();
    const monthly = countMonthlyUsage(store, uid, period.startMs);

    const userKeys = store.apiKeys
      .filter((k) => k.ownerId === uid)
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
    const activeKeysCount = userKeys.filter((k) => k.isActive && !k.revokedAt).length;
    const userLogs = store.usageLogs.filter((l) => l.ownerId === uid);
    const documentsCount = store.documents.filter((d) => d.ownerId === uid).length;

    const byWidget: Record<CanvasWidgetType, number> = {
      canvas: 0,
      latex: 0,
      code: 0,
      table: 0,
      callout: 0,
      diagram: 0,
      mindmap: 0,
    };

    for (const log of userLogs) {
      if (Date.parse(log.timestamp) >= period.startMs && log.widget !== 'system' && log.widget in byWidget) {
        byWidget[log.widget] += 1;
      }
    }

    // Build 14-day daily chart series
    const dailyMap = new Map<string, { requests: number; sessions: number }>();
    const today = new Date();
    const dailySeries: DeveloperUsageProfile['dailySeries'] = [];
    for (let i = 13; i >= 0; i--) {
      const d = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() - i));
      const isoDay = d.toISOString().slice(0, 10);
      dailyMap.set(isoDay, { requests: 0, sessions: 0 });
      dailySeries.push({
        date: isoDay,
        label: d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }),
        requests: 0,
        sessions: 0,
      });
    }
    for (const log of userLogs) {
      const isoDay = log.timestamp.slice(0, 10);
      const bucket = dailyMap.get(isoDay);
      if (bucket) {
        bucket.requests += 1;
        if (log.isSessionCreate) bucket.sessions += 1;
      }
    }
    dailySeries.forEach((entry) => {
      const bucket = dailyMap.get(entry.date);
      if (bucket) {
        entry.requests = bucket.requests;
        entry.sessions = bucket.sessions;
      }
    });

    const profile: DeveloperUsageProfile = {
      userId: uid,
      email: req.authUser?.email,
      planTier,
      eligible: quotas.eligible,
      periodStart: period.startIso,
      periodEnd: period.endIso,
      quotas,
      usage: {
        requestsThisMonth: monthly.requests,
        embedSessionsThisMonth: monthly.sessions,
        activeKeysCount,
        documentsCount,
      },
      byWidget,
      dailySeries,
      keys: userKeys.map(sanitizeKeySummary),
      recentLogs: userLogs
        .slice(-30)
        .reverse()
        .map(({ ownerId: _o, isSessionCreate: _s, ...item }) => item),
    };

    res.json({ data: profile });
  });

  app.post('/api/developer/keys', requireAuth, async (req: CanvasAuthRequest, res: Response) => {
    const uid = req.authUser?.id;
    if (!uid) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }

    const planTier = await resolveUserPlanTier(req, options);
    const quotas = getQuotaSpecForPlan(planTier);
    if (!isPlanEligibleForCanvasApi(planTier)) {
      res.status(403).json({
        error: 'Canvas API key creation is available on Pro, Team, and Developer plans.',
      });
      return;
    }

    const store = loadStore();
    const activeCount = store.apiKeys.filter((k) => k.ownerId === uid && k.isActive && !k.revokedAt).length;
    if (activeCount >= quotas.maxActiveKeys) {
      res.status(403).json({
        error: `Active key limit reached (${quotas.maxActiveKeys} keys on ${quotas.label}). Revoke an old key first.`,
      });
      return;
    }

    const name = String(req.body?.name || '').trim().slice(0, 80);
    if (!name) {
      res.status(400).json({ error: 'Provide a descriptive key name (e.g., Production LMS Embed).' });
      return;
    }

    const rawScopes = Array.isArray(req.body?.scopes) ? req.body.scopes : ['canvas:embed', 'widgets:render', 'canvas:read'];
    const scopes = rawScopes.filter((s: unknown): s is CanvasApiScope =>
      VALID_CANVAS_SCOPES.includes(s as CanvasApiScope)
    );
    if (scopes.length === 0) {
      res.status(400).json({ error: 'Select at least one valid Canvas API scope.' });
      return;
    }

    const rawOrigins = Array.isArray(req.body?.allowedOrigins) ? req.body.allowedOrigins : [];
    const allowedOrigins: string[] = [];
    for (const o of rawOrigins) {
      const str = String(o || '').trim();
      if (!str) continue;
      if (!isValidOriginEntry(str)) {
        res.status(400).json({
          error: `Invalid origin "${str}". Use full https:// or http:// origins without wildcards.`,
        });
        return;
      }
      allowedOrigins.push(normalizeOrigin(str));
    }

    const rawWidgets = Array.isArray(req.body?.allowedWidgets) ? req.body.allowedWidgets : [...VALID_CANVAS_WIDGETS];
    const allowedWidgets = rawWidgets.filter((w: unknown): w is CanvasWidgetType =>
      VALID_CANVAS_WIDGETS.includes(w as CanvasWidgetType)
    );

    const secretBytes = crypto.randomBytes(24).toString('base64url');
    const rawKey = `jl_canvas_${secretBytes}`;
    const keyPrefix = rawKey.slice(0, 16);
    const lastFour = rawKey.slice(-4);

    const record: StoredCanvasApiKey = {
      id: `ckey_${crypto.randomBytes(6).toString('hex')}`,
      ownerId: uid,
      name,
      maskedKey: `${keyPrefix}••••${lastFour}`,
      keyPrefix,
      lastFour,
      keyHash: hashSecret(rawKey),
      scopes,
      allowedOrigins,
      allowedWidgets: allowedWidgets.length > 0 ? allowedWidgets : [...VALID_CANVAS_WIDGETS],
      planTier,
      isActive: true,
      createdAt: new Date().toISOString(),
      lastUsedAt: null,
      revokedAt: null,
      requestCount: 0,
      sessionCount: 0,
    };

    store.apiKeys.push(record);
    saveStore(store);

    res.status(201).json({
      data: {
        key: sanitizeKeySummary(record),
        secretKey: rawKey,
      },
    });
  });

  app.delete('/api/developer/keys/:keyId', requireAuth, (req: CanvasAuthRequest, res: Response) => {
    const uid = req.authUser?.id;
    if (!uid) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const store = loadStore();
    const target = store.apiKeys.find((k) => k.id === req.params.keyId && k.ownerId === uid);
    if (!target) {
      res.status(404).json({ error: 'API key not found.' });
      return;
    }
    target.isActive = false;
    target.revokedAt = new Date().toISOString();
    saveStore(store);
    res.json({ data: sanitizeKeySummary(target) });
  });

  // Live sandbox session test from User Usage Profile (records a real test request & mints a real token)
  app.post('/api/developer/sandbox-session', requireAuth, async (req: CanvasAuthRequest, res: Response) => {
    const uid = req.authUser?.id;
    if (!uid) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const planTier = await resolveUserPlanTier(req, options);
    const quotas = getQuotaSpecForPlan(planTier);
    if (!quotas.eligible) {
      res.status(403).json({ error: 'Upgrade to Pro, Team, or Developer to mint signed sandbox sessions.' });
      return;
    }

    const widget: CanvasWidgetType = VALID_CANVAS_WIDGETS.includes(req.body?.widget)
      ? req.body.widget
      : 'canvas';
    const selfOrigin = resolveSafeOriginBase(req);
    const allowedOrigin = normalizeOrigin(req.body?.allowedOrigin) || normalizeOrigin(selfOrigin);
    const expiresAtMs = Date.now() + 15 * 60 * 1000;
    const sessionId = `ses_sbx_${crypto.randomBytes(6).toString('hex')}`;
    const sessionToken = signEmbedSessionToken({
      sid: sessionId,
      uid,
      wid: widget,
      org: allowedOrigin,
      exp: expiresAtMs,
    });

    const catalogItem = CANVAS_WIDGET_CATALOG.find((c) => c.id === widget);
    const store = loadStore();
    store.sessions.push({
      sessionId,
      ownerId: uid,
      apiKeyId: 'sandbox_console',
      widget,
      allowedOrigin,
      toolboxEnabled: req.body?.toolboxEnabled !== false,
      readOnly: Boolean(req.body?.readOnly),
      theme: req.body?.theme === 'light' ? 'light' : 'dark',
      initialTitle: catalogItem?.name || 'Sandbox Canvas',
      initialBlocks: catalogItem?.sampleBlocks || [],
      createdAt: new Date().toISOString(),
      expiresAt: new Date(expiresAtMs).toISOString(),
    });
    store.usageLogs.push({
      id: `log_${crypto.randomBytes(6).toString('hex')}`,
      ownerId: uid,
      timestamp: new Date().toISOString(),
      method: 'POST',
      path: '/api/v1/canvas/sessions',
      widget,
      status: 201,
      latencyMs: 6,
      keyPrefix: 'sandbox',
      origin: allowedOrigin,
      isSessionCreate: true,
    });
    saveStore(store);

    res.status(201).json({
      data: {
        sessionId,
        sessionToken,
        widget,
        allowedOrigin,
        expiresAt: new Date(expiresAtMs).toISOString(),
      },
    });
  });

  // =========================================================================
  // COMPATIBILITY ROUTES FOR SETTINGS → CANVAS API & USAGE PANEL
  // =========================================================================

  app.get('/api/developer/canvas-usage', requireAuth, async (req: CanvasAuthRequest, res: Response) => {
    const uid = req.authUser?.id;
    if (!uid) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }

    const planTier = await resolveUserPlanTier(req, options);
    const quotas = getQuotaSpecForPlan(planTier);
    const store = loadStore();
    const period = getBillingPeriodBounds();
    const todayIsoPrefix = new Date().toISOString().slice(0, 10);
    const nowMs = Date.now();

    const userKeys = store.apiKeys
      .filter((k) => k.ownerId === uid)
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
    const activeKeys = userKeys.filter((k) => k.isActive && !k.revokedAt).length;
    const revokedKeys = userKeys.length - activeKeys;
    const activeSessions = store.sessions.filter(
      (s) => s.ownerId === uid && Date.parse(s.expiresAt) > nowMs
    ).length;

    const userLogs = store.usageLogs.filter((l) => l.ownerId === uid);
    const monthly = countMonthlyUsage(store, uid, period.startMs);
    const callsToday = userLogs.filter((l) => l.timestamp.startsWith(todayIsoPrefix)).length;
    const dailyCallsLimit = Math.max(100, Math.round(quotas.monthlyRequests / 30));
    const monthlyCallsLimit = Math.max(1, quotas.monthlyRequests);

    const dailyMap = new Map<string, { calls: number; sessions: number }>();
    const today = new Date();
    const dailySeries: Array<{ date: string; label: string; calls: number; sessions: number }> = [];
    for (let i = 13; i >= 0; i--) {
      const d = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() - i));
      const isoDay = d.toISOString().slice(0, 10);
      dailyMap.set(isoDay, { calls: 0, sessions: 0 });
      dailySeries.push({
        date: isoDay,
        label: d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }),
        calls: 0,
        sessions: 0,
      });
    }
    for (const log of userLogs) {
      const bucket = dailyMap.get(log.timestamp.slice(0, 10));
      if (bucket) {
        bucket.calls += 1;
        if (log.isSessionCreate) bucket.sessions += 1;
      }
    }
    dailySeries.forEach((entry) => {
      const bucket = dailyMap.get(entry.date);
      if (bucket) {
        entry.calls = bucket.calls;
        entry.sessions = bucket.sessions;
      }
    });

    const allowedWidgets = quotas.eligible ? [...VALID_CANVAS_WIDGETS] : (['canvas'] as CanvasWidgetType[]);
    const widgetBreakdown = CANVAS_WIDGET_CATALOG.map((w) => ({
      widget: w.id,
      name: w.name,
      calls: userLogs.filter((l) => l.widget === w.id && Date.parse(l.timestamp) >= period.startMs).length,
      allowedInPlan: allowedWidgets.includes(w.id),
    }));

    res.json({
      planTier,
      quota: {
        planTier,
        label: `${quotas.label} Plan`,
        dailyCallsLimit,
        monthlyCallsLimit: quotas.monthlyRequests,
        maxActiveKeys: quotas.maxActiveKeys,
        maxConcurrentEmbeds: quotas.monthlyEmbedSessions,
        requestsPerMinute: quotas.rateLimitPerMinute,
        allowedWidgets,
      },
      totals: {
        callsToday,
        callsThisMonth: monthly.requests,
        allTimeCalls: userLogs.length,
        activeKeys,
        revokedKeys,
        activeSessions,
        dailyUsagePct: Math.min(100, Math.round((callsToday / dailyCallsLimit) * 100)),
        monthlyUsagePct: quotas.monthlyRequests > 0
          ? Math.min(100, Math.round((monthly.requests / monthlyCallsLimit) * 100))
          : 0,
      },
      dailySeries,
      widgetBreakdown,
      recentEvents: userLogs
        .slice(-25)
        .reverse()
        .map((l) => ({
          id: l.id,
          timestamp: l.timestamp,
          endpoint: `${l.method} ${l.path}`,
          widget: (l.widget === 'system' ? 'canvas' : l.widget) as CanvasWidgetType,
          status: l.status,
          latencyMs: l.latencyMs,
          keyMasked: `${l.keyPrefix}••••`,
          origin: l.origin,
        })),
      keys: userKeys.map((k) => ({
        id: k.id,
        name: k.name,
        keyPrefix: k.keyPrefix,
        maskedKey: k.maskedKey,
        tier: k.planTier,
        scopes: k.scopes,
        allowedOrigins: k.allowedOrigins,
        status: (k.isActive && !k.revokedAt ? 'active' : 'revoked') as 'active' | 'revoked',
        requestCount: k.requestCount || 0,
        createdAt: k.createdAt,
        lastUsedAt: k.lastUsedAt || null,
      })),
    });
  });

  app.post('/api/developer/canvas-keys', requireAuth, async (req: CanvasAuthRequest, res: Response) => {
    const uid = req.authUser?.id;
    if (!uid) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }

    const planTier = await resolveUserPlanTier(req, options);
    const quotas = getQuotaSpecForPlan(planTier);
    if (!isPlanEligibleForCanvasApi(planTier)) {
      res.status(403).json({
        error: 'Canvas API key creation is available on Pro, Team, and Developer plans.',
      });
      return;
    }

    const store = loadStore();
    const activeCount = store.apiKeys.filter((k) => k.ownerId === uid && k.isActive && !k.revokedAt).length;
    if (activeCount >= quotas.maxActiveKeys) {
      res.status(403).json({
        error: `Active key limit reached (${quotas.maxActiveKeys} keys on ${quotas.label}). Revoke an old key first.`,
      });
      return;
    }

    const name = String(req.body?.name || '').trim().slice(0, 80);
    if (!name) {
      res.status(400).json({ error: 'Provide a descriptive key name (e.g., Production LMS Embed).' });
      return;
    }

    const rawScopes = Array.isArray(req.body?.scopes)
      ? req.body.scopes
      : ['canvas:embed', 'widgets:render', 'canvas:read'];
    const scopes = rawScopes.filter((s: unknown): s is CanvasApiScope =>
      VALID_CANVAS_SCOPES.includes(s as CanvasApiScope)
    );
    if (scopes.length === 0) {
      res.status(400).json({ error: 'Select at least one valid Canvas API scope.' });
      return;
    }

    const rawOrigins = Array.isArray(req.body?.allowedOrigins) ? req.body.allowedOrigins : [];
    const allowedOrigins: string[] = [];
    for (const o of rawOrigins) {
      const str = String(o || '').trim();
      if (!str) continue;
      if (!isValidOriginEntry(str)) {
        res.status(400).json({
          error: `Invalid origin "${str}". Use full https:// or http:// origins without wildcards.`,
        });
        return;
      }
      allowedOrigins.push(normalizeOrigin(str));
    }

    const secretBytes = crypto.randomBytes(24).toString('base64url');
    const rawKey = `jlc_live_${secretBytes}`;
    const keyPrefix = rawKey.slice(0, 15);
    const lastFour = rawKey.slice(-4);

    const record: StoredCanvasApiKey = {
      id: `ckey_${crypto.randomBytes(6).toString('hex')}`,
      ownerId: uid,
      name,
      maskedKey: `${keyPrefix}••••${lastFour}`,
      keyPrefix,
      lastFour,
      keyHash: hashSecret(rawKey),
      scopes,
      allowedOrigins,
      allowedWidgets: [...VALID_CANVAS_WIDGETS],
      planTier,
      isActive: true,
      createdAt: new Date().toISOString(),
      lastUsedAt: null,
      revokedAt: null,
      requestCount: 0,
      sessionCount: 0,
    };

    store.apiKeys.push(record);
    saveStore(store);

    res.status(201).json({
      rawKey,
      key: sanitizeKeySummary(record),
      data: {
        key: sanitizeKeySummary(record),
        secretKey: rawKey,
      },
    });
  });

  app.delete('/api/developer/canvas-keys/:keyId', requireAuth, (req: CanvasAuthRequest, res: Response) => {
    const uid = req.authUser?.id;
    if (!uid) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const store = loadStore();
    const target = store.apiKeys.find((k) => k.id === req.params.keyId && k.ownerId === uid);
    if (!target) {
      res.status(404).json({ error: 'API key not found.' });
      return;
    }
    target.isActive = false;
    target.revokedAt = new Date().toISOString();
    saveStore(store);
    res.json({ data: sanitizeKeySummary(target) });
  });

  // =========================================================================
  // REAL-TIME WEBHOOK SUBSCRIPTIONS & DELIVERY TELEMETRY (/api/developer/webhooks*)
  // =========================================================================

  const webhookActionLimiter = distributedRateLimit("canvasApiRoutes:webhookActionLimiter", {
    windowMs: 60 * 1000,
    max: 60,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Webhook rate limit exceeded. Please retry in a minute.' },
  });

  app.get('/api/developer/webhooks', requireAuth, async (req: CanvasAuthRequest, res: Response) => {
    const uid = req.authUser?.id;
    if (!uid) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const planTier = await resolveUserPlanTier(req, options);
    const eligible = isPlanEligibleForCanvasApi(planTier);
    const maxWebhooks = getMaxWebhooksForPlan(planTier);
    const store = loadStore();

    const webhooks = store.webhooks
      .filter((w) => w.ownerId === uid)
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
      .map(sanitizeWebhookSummary);

    const recentDeliveries: CanvasWebhookDeliveryLogItem[] = store.webhookDeliveries
      .filter((d) => d.ownerId === uid)
      .slice(-40)
      .reverse()
      .map(({ ownerId: _o, ...item }) => item);

    res.json({
      data: {
        eligible,
        planTier,
        maxWebhooks,
        eventCatalog: CANVAS_WEBHOOK_EVENT_CATALOG,
        webhooks,
        recentDeliveries,
      },
    });
  });

  app.post('/api/developer/webhooks', webhookActionLimiter, requireAuth, async (req: CanvasAuthRequest, res: Response) => {
    const uid = req.authUser?.id;
    if (!uid) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }

    const planTier = await resolveUserPlanTier(req, options);
    const maxWebhooks = getMaxWebhooksForPlan(planTier);
    if (!isPlanEligibleForCanvasApi(planTier) || maxWebhooks <= 0) {
      res.status(403).json({
        error: 'Real-time Canvas webhooks are available on Pro, Team, and Developer plans.',
      });
      return;
    }

    const store = loadStore();
    const existingCount = store.webhooks.filter((w) => w.ownerId === uid).length;
    if (existingCount >= maxWebhooks) {
      res.status(403).json({
        error: `Webhook subscription limit reached (${maxWebhooks} endpoints on ${planTier}). Remove an unused webhook first.`,
      });
      return;
    }

    const name = String(req.body?.name || '').trim().slice(0, 80);
    if (!name) {
      res.status(400).json({ error: 'Provide a descriptive webhook label (e.g., Production Sync Listener).' });
      return;
    }

    const urlCheck = await validateWebhookDestinationUrl(String(req.body?.url || ''));
    if (!urlCheck.valid || !urlCheck.normalizedUrl) {
      res.status(400).json({ error: urlCheck.reason || 'Invalid webhook endpoint URL.' });
      return;
    }

    const rawEvents = Array.isArray(req.body?.events) ? req.body.events : ['document.updated'];
    const events = rawEvents.filter((e: unknown): e is CanvasWebhookEventType =>
      VALID_CANVAS_WEBHOOK_EVENTS.includes(e as CanvasWebhookEventType)
    );
    if (events.length === 0) {
      res.status(400).json({ error: 'Select at least one document or session event to subscribe to.' });
      return;
    }

    const documentIdFilter =
      typeof req.body?.documentIdFilter === 'string' && req.body.documentIdFilter.trim()
        ? req.body.documentIdFilter.trim().slice(0, 80)
        : null;

    const secret = generateWebhookSecret();
    const now = new Date().toISOString();
    const record: StoredCanvasWebhook = {
      id: `whk_${crypto.randomBytes(6).toString('hex')}`,
      ownerId: uid,
      name,
      url: urlCheck.normalizedUrl,
      events,
      documentIdFilter,
      secret,
      secretPreview: maskWebhookSecret(secret),
      isActive: true,
      createdAt: now,
      updatedAt: now,
      lastDeliveredAt: null,
      lastStatus: null,
      lastError: null,
      deliveryCount: 0,
      failureCount: 0,
      consecutiveFailures: 0,
    };

    store.webhooks.push(record);
    saveStore(store);

    res.status(201).json({
      data: {
        webhook: sanitizeWebhookSummary(record),
        signingSecret: secret,
      },
    });
  });

  app.patch('/api/developer/webhooks/:webhookId', webhookActionLimiter, requireAuth, async (req: CanvasAuthRequest, res: Response) => {
    const uid = req.authUser?.id;
    if (!uid) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const store = loadStore();
    const target = store.webhooks.find((w) => w.id === req.params.webhookId && w.ownerId === uid);
    if (!target) {
      res.status(404).json({ error: 'Webhook subscription not found.' });
      return;
    }

    if (typeof req.body?.name === 'string' && req.body.name.trim()) {
      target.name = req.body.name.trim().slice(0, 80);
    }

    if (typeof req.body?.url === 'string' && req.body.url.trim() && req.body.url.trim() !== target.url) {
      const urlCheck = await validateWebhookDestinationUrl(req.body.url);
      if (!urlCheck.valid || !urlCheck.normalizedUrl) {
        res.status(400).json({ error: urlCheck.reason || 'Invalid webhook endpoint URL.' });
        return;
      }
      target.url = urlCheck.normalizedUrl;
    }

    if (Array.isArray(req.body?.events)) {
      const nextEvents = req.body.events.filter((e: unknown): e is CanvasWebhookEventType =>
        VALID_CANVAS_WEBHOOK_EVENTS.includes(e as CanvasWebhookEventType)
      );
      if (nextEvents.length === 0) {
        res.status(400).json({ error: 'Select at least one valid webhook event.' });
        return;
      }
      target.events = nextEvents;
    }

    if (req.body?.documentIdFilter !== undefined) {
      target.documentIdFilter =
        typeof req.body.documentIdFilter === 'string' && req.body.documentIdFilter.trim()
          ? req.body.documentIdFilter.trim().slice(0, 80)
          : null;
    }

    if (typeof req.body?.isActive === 'boolean') {
      target.isActive = req.body.isActive;
      if (req.body.isActive) {
        target.consecutiveFailures = 0;
      }
    }

    target.updatedAt = new Date().toISOString();
    saveStore(store);
    res.json({ data: sanitizeWebhookSummary(target) });
  });

  app.post('/api/developer/webhooks/:webhookId/rotate-secret', webhookActionLimiter, requireAuth, (req: CanvasAuthRequest, res: Response) => {
    const uid = req.authUser?.id;
    if (!uid) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const store = loadStore();
    const target = store.webhooks.find((w) => w.id === req.params.webhookId && w.ownerId === uid);
    if (!target) {
      res.status(404).json({ error: 'Webhook subscription not found.' });
      return;
    }
    const newSecret = generateWebhookSecret();
    target.secret = newSecret;
    target.secretPreview = maskWebhookSecret(newSecret);
    target.updatedAt = new Date().toISOString();
    saveStore(store);

    res.json({
      data: {
        webhook: sanitizeWebhookSummary(target),
        signingSecret: newSecret,
      },
    });
  });

  app.post('/api/developer/webhooks/:webhookId/test', webhookActionLimiter, requireAuth, async (req: CanvasAuthRequest, res: Response) => {
    const uid = req.authUser?.id;
    if (!uid) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const store = loadStore();
    const target = store.webhooks.find((w) => w.id === req.params.webhookId && w.ownerId === uid);
    if (!target) {
      res.status(404).json({ error: 'Webhook subscription not found.' });
      return;
    }

    const delivery = await deliverWebhookPayload({
      webhook: { ...target },
      event: 'webhook.test',
      data: {
        documentId: target.documentIdFilter || 'doc_test_sample',
        title: 'JottingLabs Webhook Verification Ping',
        blockCount: 3,
        updatedAt: new Date().toISOString(),
        source: 'manual_test',
        summary: 'Real-time signed test payload dispatched from Canvas API configuration.',
      },
      attempt: 1,
      timeoutMs: 6000,
    });

    const latestStore = loadStore();
    recordWebhookDeliveryOutcome(latestStore, target.id, delivery);
    const { ownerId: _o, ...publicDelivery } = delivery;
    res.json({ data: publicDelivery });
  });

  app.delete('/api/developer/webhooks/:webhookId', webhookActionLimiter, requireAuth, (req: CanvasAuthRequest, res: Response) => {
    const uid = req.authUser?.id;
    if (!uid) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const store = loadStore();
    const idx = store.webhooks.findIndex((w) => w.id === req.params.webhookId && w.ownerId === uid);
    if (idx < 0) {
      res.status(404).json({ error: 'Webhook subscription not found.' });
      return;
    }
    const [removed] = store.webhooks.splice(idx, 1);
    saveStore(store);
    res.json({ data: { id: removed.id, deleted: true } });
  });

  // Real-time event emitter invoked when the signed-in user saves/updates a document in the active canvas
  app.post('/api/developer/webhooks/dispatch', webhookActionLimiter, requireAuth, (req: CanvasAuthRequest, res: Response) => {
    const uid = req.authUser?.id;
    if (!uid) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const rawEvent = String(req.body?.event || 'document.updated') as CanvasWebhookEventType;
    if (!VALID_CANVAS_WEBHOOK_EVENTS.includes(rawEvent)) {
      res.status(400).json({ error: 'Unsupported webhook event type.' });
      return;
    }
    const documentId =
      typeof req.body?.documentId === 'string' ? req.body.documentId.trim().slice(0, 80) : undefined;
    const title =
      typeof req.body?.title === 'string' ? req.body.title.trim().slice(0, 200) : undefined;
    const blockCount =
      typeof req.body?.blockCount === 'number' && Number.isFinite(req.body.blockCount)
        ? Math.max(0, Math.min(5000, Math.floor(req.body.blockCount)))
        : undefined;

    const dispatched = dispatchOwnerWebhooksAsync(uid, rawEvent, {
      documentId,
      title,
      blockCount,
      updatedAt: new Date().toISOString(),
      source: 'workspace_canvas',
    });

    res.status(202).json({ data: { dispatched, event: rawEvent } });
  });

  // Real-time Server-Sent Events stream for live webhook delivery monitoring in Canvas API settings
  app.get('/api/developer/webhooks/stream', requireAuth, (req: CanvasAuthRequest, res: Response) => {
    const uid = req.authUser?.id;
    if (!uid) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const writeEvent = (eventName: string, payload: unknown) => {
      if (!res.writableEnded) {
        res.write(`event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`);
      }
    };

    writeEvent('connected', { ok: true, timestamp: new Date().toISOString() });

    const unsubscribe = subscribeWebhookDeliveryStream(uid, (delivery) => {
      writeEvent('delivery', delivery);
    });

    const heartbeat = setInterval(() => {
      if (!res.writableEnded) {
        res.write(': heartbeat\n\n');
      }
    }, 25_000);

    req.on('close', () => {
      clearInterval(heartbeat);
      unsubscribe();
    });
  });
}

// ============================================================================
// Admin Operations Console Governance Hooks
// ============================================================================

export function getCanvasAdminSnapshot() {
  const store = loadStore();
  const todayIsoPrefix = new Date().toISOString().slice(0, 10);
  const nowMs = Date.now();
  const activeSessions = store.sessions.filter((s) => Date.parse(s.expiresAt) > nowMs).length;

  const keys = store.apiKeys.map((k) => {
    const quota = getQuotaSpecForPlan(k.planTier);
    const defaultDaily = Math.max(100, Math.round(quota.monthlyRequests / 30));
    const dailyCallsToday = store.usageLogs.filter(
      (l) => l.keyPrefix === k.keyPrefix && l.timestamp.startsWith(todayIsoPrefix)
    ).length;
    return {
      id: k.id,
      ownerId: k.ownerId,
      name: k.name,
      maskedKey: `${k.keyPrefix}••••${k.lastFour}`,
      tier: k.planTier,
      scopes: k.scopes,
      allowedOrigins: k.allowedOrigins,
      status: (k.isActive && !k.revokedAt ? 'active' : 'revoked') as 'active' | 'revoked',
      requestCount: k.requestCount || 0,
      dailyCallsToday,
      effectiveDailyLimit:
        typeof k.customDailyLimit === 'number' && k.customDailyLimit > 0
          ? k.customDailyLimit
          : defaultDaily,
      customDailyLimit: typeof k.customDailyLimit === 'number' ? k.customDailyLimit : null,
      createdAt: k.createdAt,
      lastUsedAt: k.lastUsedAt || null,
    };
  });

  return {
    totalKeys: keys.length,
    activeKeys: keys.filter((k) => k.status === 'active').length,
    totalRequests: keys.reduce((acc, k) => acc + k.requestCount, 0),
    activeSessions,
    keys,
  };
}

export function adminRevokeCanvasKey(keyId: string): { ok: boolean; name?: string; ownerId?: string } {
  const store = loadStore();
  const target = store.apiKeys.find((k) => k.id === keyId);
  if (!target) return { ok: false };
  target.isActive = false;
  target.revokedAt = new Date().toISOString();
  saveStore(store);
  return { ok: true, name: target.name, ownerId: target.ownerId };
}

export function adminUpdateCanvasKeyRateLimit(
  keyId: string,
  customDailyLimit: number | null
): { ok: boolean; name?: string } {
  const store = loadStore();
  const target = store.apiKeys.find((k) => k.id === keyId);
  if (!target) return { ok: false };
  target.customDailyLimit =
    customDailyLimit && Number.isFinite(customDailyLimit) && customDailyLimit > 0
      ? Math.round(customDailyLimit)
      : null;
  saveStore(store);
  return { ok: true, name: target.name };
}

