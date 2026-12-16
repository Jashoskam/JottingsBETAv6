import type { CanvasWebhookEventType } from './canvasApiConfig';

interface PendingWebhookEvent {
  event: CanvasWebhookEventType;
  documentId: string;
  title?: string;
  blockCount?: number;
}

const pendingTimers = new Map<string, ReturnType<typeof setTimeout>>();
const pendingPayloads = new Map<string, PendingWebhookEvent>();

// Avoid unnecessary background requests if the user currently has zero active webhooks.
// Updated whenever the user visits Settings -> Canvas API or creates/toggles a webhook.
let knownHasActiveWebhooks: boolean | null = null;
let lastProbeTs = 0;
const PROBE_COOLDOWN_MS = 60_000;

export function setKnownHasActiveCanvasWebhooks(hasActive: boolean): void {
  knownHasActiveWebhooks = hasActive;
  lastProbeTs = Date.now();
}

export function resetCanvasWebhookClientState(): void {
  knownHasActiveWebhooks = null;
  lastProbeTs = 0;
  pendingTimers.forEach((timer) => clearTimeout(timer));
  pendingTimers.clear();
  pendingPayloads.clear();
}

/**
 * Debounced, fire-and-forget real-time webhook dispatcher called when the signed-in user
 * creates, updates, or deletes a document in the active workspace canvas.
 */
export function notifyCanvasDocumentWebhookEvent(
  payload: PendingWebhookEvent,
  getAuthHeaders: () => Promise<Record<string, string>>,
  debounceMs = 1500
): void {
  if (typeof window === 'undefined' || !payload.documentId) return;

  // Skip if we recently confirmed the user has zero active webhooks
  if (knownHasActiveWebhooks === false && Date.now() - lastProbeTs < PROBE_COOLDOWN_MS) {
    return;
  }

  const key = `${payload.documentId}:${payload.event}`;
  pendingPayloads.set(key, payload);

  const existing = pendingTimers.get(key);
  if (existing) {
    clearTimeout(existing);
  }

  const delay = payload.event === 'document.deleted' ? 150 : debounceMs;
  const timer = setTimeout(async () => {
    pendingTimers.delete(key);
    const latest = pendingPayloads.get(key);
    pendingPayloads.delete(key);
    if (!latest) return;

    try {
      const headers = await getAuthHeaders();
      if (!headers.Authorization) return;

      const resp = await fetch('/api/developer/webhooks/dispatch', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...headers,
        },
        body: JSON.stringify({
          event: latest.event,
          documentId: latest.documentId,
          title: latest.title,
          blockCount: latest.blockCount,
        }),
      });

      if (resp.ok) {
        const json = await resp.json().catch(() => null);
        const dispatched = Number(json?.data?.dispatched ?? 0);
        if (dispatched > 0) {
          setKnownHasActiveCanvasWebhooks(true);
        } else if (knownHasActiveWebhooks === null) {
          setKnownHasActiveCanvasWebhooks(false);
        }
      }
    } catch {
      // Never block or surface errors during background webhook notifications
    }
  }, delay);

  pendingTimers.set(key, timer);
}
