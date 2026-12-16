import type { ContentBlock } from '../types';
import type { CanvasWidgetType } from '../utils/canvasApiConfig';

export const JOTTING_BRIDGE_CHANNEL = 'jottinglabs:canvas-bridge:v1';

export interface CanvasDocumentPayload {
  id?: string;
  title: string;
  blocks: Partial<ContentBlock>[];
  updatedAt?: string;
}

export interface CreateCanvasClientOptions {
  baseUrl: string;
  apiKey: string;
}

export interface CreateEmbedSessionInput {
  widget?: CanvasWidgetType;
  allowedOrigin: string;
  documentId?: string;
  title?: string;
  blocks?: Partial<ContentBlock>[];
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
  onSelectionChange?: (selection: { blockId: string | null; text: string }) => void;
  onResize?: (heightPx: number) => void;
  onError?: (err: { code: string; message: string }) => void;
}

export interface MountedCanvasController {
  iframe: HTMLIFrameElement;
  getDocument: () => Promise<CanvasDocumentPayload>;
  setDocument: (doc: CanvasDocumentPayload) => Promise<void>;
  insertBlock: (block: Partial<ContentBlock>) => Promise<void>;
  toggleToolbox: (visible: boolean) => Promise<void>;
  setTheme: (theme: 'dark' | 'light') => Promise<void>;
  destroy: () => void;
}

function stripTrailingSlash(url: string): string {
  return url.replace(/\/+$/, '');
}

/**
 * Server/App REST client for minting short-lived Embed Session Tokens
 * and managing structured JottingLabs Canvas documents over HTTPS.
 */
export function createCanvasClient(options: CreateCanvasClientOptions) {
  const apiBase = stripTrailingSlash(options.baseUrl);
  const authHeaders = () => ({
    Authorization: `Bearer ${options.apiKey}`,
    'Content-Type': 'application/json',
    Accept: 'application/json',
  });

  async function request<T>(path: string, init?: RequestInit): Promise<T> {
    const res = await fetch(`${apiBase}${path}`, {
      ...init,
      headers: {
        ...authHeaders(),
        ...(init?.headers || {}),
      },
    });
    const payload = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(payload?.error || `JottingLabs Canvas API error (${res.status})`);
    }
    return payload as T;
  }

  return {
    widgets: {
      list: () => request<{ data: unknown[] }>('/api/v1/canvas/widgets', { method: 'GET' }),
    },
    sessions: {
      create: (input: CreateEmbedSessionInput) =>
        request<{ data: EmbedSessionResponse }>('/api/v1/canvas/sessions', {
          method: 'POST',
          body: JSON.stringify(input),
        }),
    },
    documents: {
      list: () => request<{ data: CanvasDocumentPayload[] }>('/api/v1/canvas/documents', { method: 'GET' }),
      get: (docId: string) =>
        request<{ data: CanvasDocumentPayload }>(
          `/api/v1/canvas/documents/${encodeURIComponent(docId)}`,
          { method: 'GET' }
        ),
      create: (doc: CanvasDocumentPayload) =>
        request<{ data: CanvasDocumentPayload }>('/api/v1/canvas/documents', {
          method: 'POST',
          body: JSON.stringify(doc),
        }),
      update: (docId: string, doc: CanvasDocumentPayload) =>
        request<{ data: CanvasDocumentPayload }>(
          `/api/v1/canvas/documents/${encodeURIComponent(docId)}`,
          {
            method: 'PUT',
            body: JSON.stringify(doc),
          }
        ),
    },
  };
}

/**
 * Mounts an origin-verified JottingLabs Document Canvas, Floating Toolbox, or Widget iframe
 * into `container` and returns a typed bidirectional postMessage controller.
 */
export function mountJottingCanvas(
  container: HTMLElement,
  options: MountJottingCanvasOptions
): MountedCanvasController {
  const hostOrigin = new URL(options.baseUrl).origin;
  const widget: CanvasWidgetType = options.widget || 'canvas';
  const params = new URLSearchParams();
  params.set('embed', widget === 'canvas' ? 'canvas' : 'widget');
  if (widget !== 'canvas') params.set('widget', widget);
  if (options.sessionToken) params.set('token', options.sessionToken);
  if (options.sandbox) params.set('sandbox', '1');
  if (options.toolbox !== undefined) params.set('toolbox', options.toolbox ? '1' : '0');
  if (options.readOnly) params.set('readOnly', '1');
  if (options.theme) params.set('theme', options.theme);
  if (typeof window !== 'undefined' && window.location?.origin) {
    params.set('parentOrigin', window.location.origin);
  }

  const iframe = document.createElement('iframe');
  iframe.src = `${stripTrailingSlash(options.baseUrl)}/?${params.toString()}`;
  iframe.title = `JottingLabs Embedded ${widget}`;
  iframe.style.width = '100%';
  iframe.style.height =
    typeof options.height === 'number' ? `${options.height}px` : options.height || '520px';
  iframe.style.border = '0';
  iframe.style.borderRadius = '12px';
  iframe.style.backgroundColor = options.theme === 'light' ? '#ffffff' : '#0A0B0F';
  iframe.setAttribute('allow', 'clipboard-read; clipboard-write');

  container.innerHTML = '';
  container.appendChild(iframe);

  let reqSeq = 0;
  let isReady = false;
  const queuedCalls: Array<() => void> = [];
  const pendingRpc = new Map<
    string,
    { resolve: (val: any) => void; reject: (err: Error) => void; timer: number }
  >();

  const postToIframe = (message: Record<string, unknown>) => {
    const win = iframe.contentWindow;
    if (!win) return;
    win.postMessage({ channel: JOTTING_BRIDGE_CHANNEL, ...message }, hostOrigin);
  };

  const callRpc = <T,>(method: string, payload?: unknown): Promise<T> => {
    return new Promise<T>((resolve, reject) => {
      const dispatch = () => {
        const requestId = `rpc_${++reqSeq}_${Date.now()}`;
        const timer = window.setTimeout(() => {
          pendingRpc.delete(requestId);
          reject(new Error(`JottingLabs SDK RPC timeout for "${method}"`));
        }, 8000);
        pendingRpc.set(requestId, { resolve, reject, timer });
        postToIframe({ kind: 'rpc_request', requestId, method, payload });
      };

      if (!isReady) {
        queuedCalls.push(dispatch);
      } else {
        dispatch();
      }
    });
  };

  const handleMessage = (event: MessageEvent) => {
    if (event.origin !== hostOrigin) return;
    if (event.source !== iframe.contentWindow) return;
    const data = event.data;
    if (!data || data.channel !== JOTTING_BRIDGE_CHANNEL) return;

    if (data.kind === 'rpc_response' && typeof data.requestId === 'string') {
      const pending = pendingRpc.get(data.requestId);
      if (!pending) return;
      window.clearTimeout(pending.timer);
      pendingRpc.delete(data.requestId);
      if (data.error) {
        pending.reject(new Error(String(data.error)));
      } else {
        pending.resolve(data.result);
      }
      return;
    }

    if (data.kind === 'event') {
      switch (data.event) {
        case 'ready': {
          isReady = true;
          if (options.initialDocument) {
            void callRpc('setDocument', options.initialDocument).catch(() => {});
          }
          while (queuedCalls.length > 0) {
            const fn = queuedCalls.shift();
            fn?.();
          }
          options.onReady?.(data.payload);
          break;
        }
        case 'change':
          options.onChange?.(data.payload);
          break;
        case 'save':
          options.onSave?.(data.payload);
          break;
        case 'selectionChange':
          options.onSelectionChange?.(data.payload);
          break;
        case 'resize':
          if (typeof data.payload?.heightPx === 'number') {
            options.onResize?.(data.payload.heightPx);
          }
          break;
        case 'error':
          options.onError?.(data.payload);
          break;
        default:
          break;
      }
    }
  };

  window.addEventListener('message', handleMessage);

  return {
    iframe,
    getDocument: () => callRpc<CanvasDocumentPayload>('getDocument'),
    setDocument: (doc) => callRpc<void>('setDocument', doc),
    insertBlock: (block) => callRpc<void>('insertBlock', block),
    toggleToolbox: (visible) => callRpc<void>('toggleToolbox', { visible }),
    setTheme: (theme) => callRpc<void>('setTheme', { theme }),
    destroy: () => {
      window.removeEventListener('message', handleMessage);
      for (const [, pending] of pendingRpc) {
        window.clearTimeout(pending.timer);
        pending.reject(new Error('Canvas controller destroyed'));
      }
      pendingRpc.clear();
      if (iframe.parentNode === container) {
        container.removeChild(iframe);
      }
    },
  };
}
