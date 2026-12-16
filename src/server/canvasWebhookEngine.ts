import crypto from 'crypto';
import dns from 'dns/promises';
import net from 'net';
import type {
  CanvasWebhookDeliveryLogItem,
  CanvasWebhookEventType,
} from '../utils/canvasApiConfig';

export interface StoredCanvasWebhook {
  id: string;
  ownerId: string;
  name: string;
  url: string;
  events: CanvasWebhookEventType[];
  documentIdFilter?: string | null;
  secret: string;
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

export interface StoredWebhookDelivery extends CanvasWebhookDeliveryLogItem {
  ownerId: string;
}

export interface WebhookDestinationCheckResult {
  valid: boolean;
  normalizedUrl?: string;
  resolvedIps?: string[];
  reason?: string;
}

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'ip6-localhost',
  'ip6-loopback',
  'metadata.google.internal',
  'metadata',
]);

const BLOCKED_HOSTNAME_SUFFIXES = [
  '.localhost',
  '.local',
  '.internal',
  '.localdomain',
  '.home.arpa',
];

function ipv4ToInt(ip: string): number | null {
  const parts = ip.split('.');
  if (parts.length !== 4) return null;
  let num = 0;
  for (const p of parts) {
    if (!/^\d{1,3}$/.test(p)) return null;
    const oct = Number(p);
    if (oct < 0 || oct > 255) return null;
    num = (num << 8) + oct;
  }
  return num >>> 0;
}

function inIpv4Cidr(ipInt: number, baseIp: string, prefixLen: number): boolean {
  const baseInt = ipv4ToInt(baseIp);
  if (baseInt === null) return false;
  const mask = prefixLen === 0 ? 0 : (~0 << (32 - prefixLen)) >>> 0;
  return (ipInt & mask) === (baseInt & mask);
}

/**
 * Returns true if an IPv4 or IPv6 address belongs to loopback, RFC1918 private,
 * link-local / cloud metadata (169.254.0.0/16), CGNAT, multicast, or reserved ranges.
 */
export function isBlockedIpAddress(rawIp: string): boolean {
  const ip = (rawIp || '').trim().toLowerCase();
  if (!ip) return true;

  // Handle IPv4-mapped IPv6 addresses (e.g., ::ffff:127.0.0.1 or ::ffff:7f00:1)
  if (ip.startsWith('::ffff:')) {
    const mapped = ip.slice(7);
    if (net.isIPv4(mapped)) {
      return isBlockedIpAddress(mapped);
    }
    const hexParts = mapped.split(':');
    if (hexParts.length === 2) {
      const hi = parseInt(hexParts[0], 16);
      const lo = parseInt(hexParts[1], 16);
      if (!Number.isNaN(hi) && !Number.isNaN(lo)) {
        const reconstructed = `${(hi >> 8) & 255}.${hi & 255}.${(lo >> 8) & 255}.${lo & 255}`;
        return isBlockedIpAddress(reconstructed);
      }
    }
    return true;
  }

  if (net.isIPv4(ip)) {
    const ipInt = ipv4ToInt(ip);
    if (ipInt === null) return true;
    return (
      inIpv4Cidr(ipInt, '0.0.0.0', 8) ||
      inIpv4Cidr(ipInt, '10.0.0.0', 8) ||
      inIpv4Cidr(ipInt, '100.64.0.0', 10) ||
      inIpv4Cidr(ipInt, '127.0.0.0', 8) ||
      inIpv4Cidr(ipInt, '169.254.0.0', 16) ||
      inIpv4Cidr(ipInt, '172.16.0.0', 12) ||
      inIpv4Cidr(ipInt, '192.0.0.0', 24) ||
      inIpv4Cidr(ipInt, '192.0.2.0', 24) ||
      inIpv4Cidr(ipInt, '192.168.0.0', 16) ||
      inIpv4Cidr(ipInt, '198.18.0.0', 15) ||
      inIpv4Cidr(ipInt, '198.51.100.0', 24) ||
      inIpv4Cidr(ipInt, '203.0.113.0', 24) ||
      inIpv4Cidr(ipInt, '224.0.0.0', 4) ||
      inIpv4Cidr(ipInt, '240.0.0.0', 4)
    );
  }

  if (net.isIPv6(ip)) {
    const normalized = ip.replace(/^\[|\]$/g, '');
    if (normalized === '::' || normalized === '::1') return true;
    const firstHextet = normalized.split(':')[0] || '';
    if (
      firstHextet.startsWith('fc') ||
      firstHextet.startsWith('fd') ||
      firstHextet.startsWith('fe8') ||
      firstHextet.startsWith('fe9') ||
      firstHextet.startsWith('fea') ||
      firstHextet.startsWith('feb') ||
      firstHextet.startsWith('ff')
    ) {
      return true;
    }
    return false;
  }

  return true;
}

/**
 * Validates a webhook destination URL both syntactically (HTTPS only, no embedded credentials,
 * no internal hostnames) and via live DNS resolution to block internal/private/metadata IPs.
 */
export async function validateWebhookDestinationUrl(
  rawUrl: string,
  options: { skipDnsLookup?: boolean } = {}
): Promise<WebhookDestinationCheckResult> {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed || trimmed.length > 2048) {
    return { valid: false, reason: 'Provide a valid HTTPS webhook endpoint URL.' };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, reason: 'Webhook URL is not a valid URL.' };
  }

  if (parsed.protocol !== 'https:') {
    return { valid: false, reason: 'Webhook endpoints must use HTTPS (https://).' };
  }

  if (parsed.username || parsed.password) {
    return { valid: false, reason: 'Webhook URLs must not contain embedded username or password credentials.' };
  }

  const hostname = parsed.hostname.toLowerCase().replace(/\.$/, '');
  if (!hostname) {
    return { valid: false, reason: 'Webhook URL must include a valid public hostname.' };
  }

  if (
    BLOCKED_HOSTNAMES.has(hostname) ||
    BLOCKED_HOSTNAME_SUFFIXES.some((suffix) => hostname.endsWith(suffix))
  ) {
    return { valid: false, reason: 'Webhook endpoints cannot target localhost or internal hostnames.' };
  }

  const unbracketedHost = hostname.replace(/^\[|\]$/g, '');
  if (net.isIP(unbracketedHost)) {
    if (isBlockedIpAddress(unbracketedHost)) {
      return { valid: false, reason: 'Webhook endpoints cannot target private, loopback, or link-local IP addresses.' };
    }
    return { valid: true, normalizedUrl: parsed.toString(), resolvedIps: [unbracketedHost] };
  }

  if (!hostname.includes('.')) {
    return { valid: false, reason: 'Webhook hostname must be a fully qualified public domain.' };
  }

  if (options.skipDnsLookup) {
    return { valid: true, normalizedUrl: parsed.toString(), resolvedIps: [] };
  }

  try {
    const records = await Promise.race([
      dns.lookup(hostname, { all: true }),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('DNS lookup timed out')), 3500)
      ),
    ]);

    if (!Array.isArray(records) || records.length === 0) {
      return { valid: false, reason: `Could not resolve hostname "${hostname}".` };
    }

    const ips = records.map((r) => r.address);
    for (const ip of ips) {
      if (isBlockedIpAddress(ip)) {
        return {
          valid: false,
          reason: `Webhook hostname "${hostname}" resolved to a restricted internal IP address.`,
        };
      }
    }

    return { valid: true, normalizedUrl: parsed.toString(), resolvedIps: ips };
  } catch (err: any) {
    return {
      valid: false,
      reason: `DNS verification failed for "${hostname}": ${err?.message || 'unresolved host'}.`,
    };
  }
}

export function generateWebhookSecret(): string {
  return `whsec_${crypto.randomBytes(24).toString('base64url')}`;
}

export function maskWebhookSecret(secret: string): string {
  if (!secret || secret.length < 14) return 'whsec_••••••••';
  return `${secret.slice(0, 10)}••••${secret.slice(-4)}`;
}

export function signWebhookPayload(
  rawBody: string,
  secret: string,
  timestampSec: number = Math.floor(Date.now() / 1000)
): { timestamp: number; signature: string; header: string } {
  const signedPayload = `${timestampSec}.${rawBody}`;
  const signature = crypto
    .createHmac('sha256', secret)
    .update(signedPayload, 'utf8')
    .digest('hex');
  return {
    timestamp: timestampSec,
    signature,
    header: `t=${timestampSec},v1=${signature}`,
  };
}

export function verifyWebhookSignature(
  rawBody: string,
  signatureHeader: string,
  secret: string,
  toleranceSeconds = 300,
  nowSeconds: number = Math.floor(Date.now() / 1000)
): boolean {
  if (!signatureHeader || !secret) return false;
  const parts = Object.fromEntries(
    signatureHeader
      .split(',')
      .map((pair) => pair.trim().split('='))
      .filter((kv): kv is [string, string] => kv.length === 2)
  );
  const ts = Number(parts.t);
  const providedSig = parts.v1;
  if (!Number.isFinite(ts) || !providedSig) return false;
  if (Math.abs(nowSeconds - ts) > toleranceSeconds) return false;

  const expected = signWebhookPayload(rawBody, secret, ts).signature;
  const a = Buffer.from(providedSig, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export interface WebhookEventEnvelope {
  id: string;
  event: CanvasWebhookEventType | 'webhook.test';
  createdAt: string;
  apiVersion: '1.0.0';
  data: {
    documentId?: string;
    title?: string;
    blockCount?: number;
    updatedAt?: string;
    source?: 'canvas_api' | 'workspace_canvas' | 'embed_session' | 'manual_test';
    widget?: string;
    sessionId?: string;
    summary?: string;
  };
}

/**
 * Delivers a signed real-time JSON webhook event to a verified external HTTPS endpoint.
 * Re-validates DNS on every delivery, blocks redirects, enforces strict timeout, and caps response reads.
 */
export async function deliverWebhookPayload(params: {
  webhook: StoredCanvasWebhook;
  event: CanvasWebhookEventType | 'webhook.test';
  data: WebhookEventEnvelope['data'];
  attempt?: number;
  timeoutMs?: number;
}): Promise<StoredWebhookDelivery> {
  const { webhook, event, data, attempt = 1, timeoutMs = 6000 } = params;
  const deliveryId = `whd_${crypto.randomBytes(8).toString('hex')}`;
  const timestampIso = new Date().toISOString();
  const startMs = Date.now();

  const envelope: WebhookEventEnvelope = {
    id: deliveryId,
    event,
    createdAt: timestampIso,
    apiVersion: '1.0.0',
    data,
  };
  const rawBody = JSON.stringify(envelope);

  // Re-verify URL and live DNS right before connecting to prevent DNS rebinding
  const urlCheck = await validateWebhookDestinationUrl(webhook.url);
  if (!urlCheck.valid || !urlCheck.normalizedUrl) {
    return {
      id: deliveryId,
      ownerId: webhook.ownerId,
      webhookId: webhook.id,
      webhookName: webhook.name,
      url: webhook.url,
      event,
      documentId: data.documentId,
      status: 0,
      ok: false,
      latencyMs: Math.max(1, Date.now() - startMs),
      attempt,
      error: urlCheck.reason || 'Destination blocked by security policy.',
      timestamp: timestampIso,
    };
  }

  const sig = signWebhookPayload(rawBody, webhook.secret);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const resp = await fetch(urlCheck.normalizedUrl, {
      method: 'POST',
      redirect: 'manual',
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'User-Agent': 'JottingLabs-Canvas-Webhooks/1.0',
        'X-JottingLabs-Event': event,
        'X-JottingLabs-Delivery-Id': deliveryId,
        'X-JottingLabs-Timestamp': String(sig.timestamp),
        'X-JottingLabs-Signature': sig.header,
      },
      body: rawBody,
    });

    const latencyMs = Math.max(1, Date.now() - startMs);
    if (resp.status >= 300 && resp.status < 400) {
      return {
        id: deliveryId,
        ownerId: webhook.ownerId,
        webhookId: webhook.id,
        webhookName: webhook.name,
        url: webhook.url,
        event,
        documentId: data.documentId,
        status: resp.status,
        ok: false,
        latencyMs,
        attempt,
        error: `Endpoint responded with HTTP ${resp.status} redirect (redirects are disabled for webhook security).`,
        timestamp: timestampIso,
      };
    }

    let responsePreview = '';
    try {
      const text = await resp.text();
      responsePreview = text.slice(0, 240).trim();
    } catch {
      // Ignore unreadable body
    }

    const ok = resp.status >= 200 && resp.status < 300;
    return {
      id: deliveryId,
      ownerId: webhook.ownerId,
      webhookId: webhook.id,
      webhookName: webhook.name,
      url: webhook.url,
      event,
      documentId: data.documentId,
      status: resp.status,
      ok,
      latencyMs,
      attempt,
      error: ok ? undefined : responsePreview || `HTTP ${resp.status}`,
      timestamp: timestampIso,
    };
  } catch (err: any) {
    const latencyMs = Math.max(1, Date.now() - startMs);
    const isAbort = err?.name === 'AbortError';
    return {
      id: deliveryId,
      ownerId: webhook.ownerId,
      webhookId: webhook.id,
      webhookName: webhook.name,
      url: webhook.url,
      event,
      documentId: data.documentId,
      status: 0,
      ok: false,
      latencyMs,
      attempt,
      error: isAbort
        ? `Webhook endpoint timed out after ${timeoutMs}ms.`
        : err?.cause?.message || err?.message || 'Network delivery error',
      timestamp: timestampIso,
    };
  } finally {
    clearTimeout(timer);
  }
}

// ============================================================================
// In-Memory Real-Time Delivery Stream Bus (per owner, bounded subscribers)
// ============================================================================

type DeliveryListener = (delivery: CanvasWebhookDeliveryLogItem) => void;
const deliveryListenersByOwner = new Map<string, Set<DeliveryListener>>();
const MAX_LISTENERS_PER_OWNER = 8;

export function subscribeWebhookDeliveryStream(
  ownerId: string,
  listener: DeliveryListener
): () => void {
  let set = deliveryListenersByOwner.get(ownerId);
  if (!set) {
    set = new Set();
    deliveryListenersByOwner.set(ownerId, set);
  }
  if (set.size >= MAX_LISTENERS_PER_OWNER) {
    const oldest = set.values().next().value;
    if (oldest) set.delete(oldest);
  }
  set.add(listener);
  return () => {
    const current = deliveryListenersByOwner.get(ownerId);
    if (!current) return;
    current.delete(listener);
    if (current.size === 0) {
      deliveryListenersByOwner.delete(ownerId);
    }
  };
}

export function publishWebhookDeliveryEvent(
  ownerId: string,
  delivery: CanvasWebhookDeliveryLogItem
): void {
  const listeners = deliveryListenersByOwner.get(ownerId);
  if (!listeners || listeners.size === 0) return;
  for (const listener of listeners) {
    try {
      listener(delivery);
    } catch {
      // Ignore individual subscriber errors
    }
  }
}
