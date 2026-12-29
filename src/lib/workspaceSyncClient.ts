import { ensureSupabaseInitialized, supabase } from './supabase';
import type { Flashcard, JotDocument, Workspace } from '../types';

export interface WorkspaceHarnessTokenSummary {
  id: string;
  ownerId: string;
  label: string;
  clientType: 'claude-code' | 'chatgpt-extension' | 'universal';
  prefix: string;
  scopes: ('sync:read' | 'sync:write')[];
  createdAt: string;
  lastUsedAt: string | null;
}

export interface WorkspaceSyncActivityItem {
  id: string;
  timestamp: string;
  actor: string;
  client: string;
  summary: string;
  revision: number;
  docId?: string;
  docTitle?: string;
}

export interface WorkspaceSyncStatusResponse {
  ownerId: string;
  revision: number;
  updatedAt: string;
  activeDocumentId?: string;
  workspaceCount: number;
  documentCount: number;
  connectedPeers: Array<{ id: string; clientName: string; clientType: string }>;
  recentActivity: WorkspaceSyncActivityItem[];
}

export async function buildWorkspaceSyncAuthHeaders(): Promise<{
  headers: Record<string, string>;
  hasAuth: boolean;
}> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  try {
    await ensureSupabaseInitialized();
    const { data } = await supabase.auth.getSession();
    if (data?.session?.access_token) {
      headers.Authorization = `Bearer ${data.session.access_token}`;
      return { headers, hasAuth: true };
    }
  } catch {
    // Authentication required
  }

  return { headers, hasAuth: false };
}

async function syncFetch<T>(
  url: string,
  options: { method?: 'GET' | 'POST' | 'DELETE'; body?: unknown } = {}
): Promise<T> {
  const { headers } = await buildWorkspaceSyncAuthHeaders();
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(url, {
    method: options.method || 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    credentials: 'same-origin',
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(json?.error || `workspace.sync request failed (${res.status})`);
  }
  return json as T;
}

export const workspaceSyncApi = {
  mintWsTicket: () =>
    syncFetch<{ ticket: string; ownerId: string; expiresAt: string }>(
      '/api/workspace/sync/ws-ticket',
      { method: 'POST', body: {} }
    ),
  getStatus: () => syncFetch<WorkspaceSyncStatusResponse>('/api/workspace/sync/status'),
  listTokens: () => syncFetch<{ tokens: WorkspaceHarnessTokenSummary[] }>('/api/workspace/sync/tokens'),
  createToken: (input: {
    label: string;
    clientType: 'claude-code' | 'chatgpt-extension' | 'universal';
    scopes?: ('sync:read' | 'sync:write')[];
  }) =>
    syncFetch<{ token: string; summary: WorkspaceHarnessTokenSummary }>(
      '/api/workspace/sync/tokens',
      { method: 'POST', body: input }
    ),
  revokeToken: (id: string) =>
    syncFetch<{ ok: boolean }>(`/api/workspace/sync/tokens/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),
  pushSnapshot: (payload: {
    workspaces: Workspace[];
    documents: JotDocument[];
    flashcards?: Flashcard[];
    activeDocumentId?: string;
    opId?: string;
    actor?: string;
  }) =>
    syncFetch<{ ok: boolean; revision: number; updatedAt: string; documentCount: number }>(
      '/api/workspace/sync/push',
      { method: 'POST', body: payload }
    ),
};

export interface WorkspaceSyncSocketHandle {
  pushSnapshot: (payload: {
    workspaces: Workspace[];
    documents: JotDocument[];
    activeDocumentId?: string;
    opId?: string;
  }) => boolean;
  requestSync: (force?: boolean) => void;
  close: () => void;
}

export function createWorkspaceSyncSocket(callbacks: {
  onStatusChange?: (status: 'connecting' | 'connected' | 'disconnected', revision?: number) => void;
  onRemoteDocUpsert?: (payload: {
    document: JotDocument;
    workspaces: Workspace[];
    activeDocumentId?: string;
    actor: string;
    client: string;
    message?: string;
    revision: number;
  }) => void;
  onRemoteSnapshot?: (payload: {
    workspaces: Workspace[];
    documents: JotDocument[];
    activeDocumentId?: string;
    actor?: string;
    client?: string;
    revision: number;
  }) => void;
}): WorkspaceSyncSocketHandle {
  let ws: WebSocket | null = null;
  let closed = false;
  let retryDelay = 1200;
  let retryTimer: ReturnType<typeof setTimeout> | null = null;
  let pingTimer: ReturnType<typeof setInterval> | null = null;
  let lastRevision = 0;

  const cleanupTimers = () => {
    if (retryTimer) {
      clearTimeout(retryTimer);
      retryTimer = null;
    }
    if (pingTimer) {
      clearInterval(pingTimer);
      pingTimer = null;
    }
  };

  const connect = async () => {
    if (closed || typeof window === 'undefined') return;
    callbacks.onStatusChange?.('connecting', lastRevision || undefined);

    try {
      const auth = await buildWorkspaceSyncAuthHeaders();
      if (!auth.hasAuth || closed) {
        callbacks.onStatusChange?.('disconnected');
        return;
      }

      const params = new URLSearchParams({
        clientName: 'JottingLabs Browser Editor',
        clientType: 'browser',
      });

      try {
        const ticketRes = await workspaceSyncApi.mintWsTicket();
        if (ticketRes?.ticket) {
          params.set('ticket', ticketRes.ticket);
        } else {
          callbacks.onStatusChange?.('disconnected');
          return;
        }
      } catch {
        callbacks.onStatusChange?.('disconnected');
        return;
      }

      if (closed) return;
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const hosted = window.location.protocol === 'jottings:' ? await window.jottingDesktop?.getHostedApiOrigin?.() : null;
      if (window.location.protocol === 'jottings:' && !hosted) { callbacks.onStatusChange?.('disconnected'); return; }
      if (closed) return;
      const wsOrigin = hosted ? hosted.replace(/^https:/, 'wss:') : `${proto}//${window.location.host}`;
      const socket = new WebSocket(`${wsOrigin}/ws/workspace-sync?${params.toString()}`);
      ws = socket;

      socket.onopen = () => {
        retryDelay = 1200;
        pingTimer = setInterval(() => {
          if (socket.readyState === WebSocket.OPEN) {
            socket.send(JSON.stringify({ type: 'ping' }));
          }
        }, 25_000);
      };

      socket.onmessage = (event) => {
        try {
          const msg = JSON.parse(String(event.data || '{}'));
          if (typeof msg.revision === 'number') {
            lastRevision = Math.max(lastRevision, msg.revision);
          }
          if (msg.type === 'welcome') {
            callbacks.onStatusChange?.('connected', msg.revision);
            if (lastRevision > 0) {
              socket.send(JSON.stringify({ type: 'sync:request', lastRevision }));
            }
          } else if (msg.type === 'workspace:doc-upsert' && msg.document) {
            callbacks.onRemoteDocUpsert?.({
              document: msg.document as JotDocument,
              workspaces: Array.isArray(msg.workspaces) ? (msg.workspaces as Workspace[]) : [],
              activeDocumentId: typeof msg.activeDocumentId === 'string' ? msg.activeDocumentId : undefined,
              actor: String(msg.actor || 'AI Harness Agent'),
              client: String(msg.client || 'external'),
              message: typeof msg.message === 'string' ? msg.message : undefined,
              revision: Number(msg.revision || lastRevision),
            });
          } else if (
            (msg.type === 'workspace:snapshot' || msg.type === 'workspace:state') &&
            Array.isArray(msg.documents)
          ) {
            callbacks.onRemoteSnapshot?.({
              workspaces: Array.isArray(msg.workspaces) ? (msg.workspaces as Workspace[]) : [],
              documents: msg.documents as JotDocument[],
              activeDocumentId: typeof msg.activeDocumentId === 'string' ? msg.activeDocumentId : undefined,
              actor: typeof msg.actor === 'string' ? msg.actor : undefined,
              client: typeof msg.client === 'string' ? msg.client : undefined,
              revision: Number(msg.revision || lastRevision),
            });
          }
        } catch {
          // ignore malformed frames
        }
      };

      socket.onclose = () => {
        cleanupTimers();
        if (ws === socket) ws = null;
        callbacks.onStatusChange?.('disconnected', lastRevision || undefined);
        if (!closed) {
          retryTimer = setTimeout(() => {
            retryDelay = Math.min(15_000, Math.round(retryDelay * 1.6));
            void connect();
          }, retryDelay);
        }
      };

      socket.onerror = () => {
        socket.close();
      };
    } catch {
      callbacks.onStatusChange?.('disconnected');
      if (!closed) {
        retryTimer = setTimeout(() => {
          retryDelay = Math.min(15_000, Math.round(retryDelay * 1.6));
          void connect();
        }, retryDelay);
      }
    }
  };

  void connect();

  return {
    pushSnapshot: (payload) => {
      if (!ws || ws.readyState !== WebSocket.OPEN) return false;
      ws.send(
        JSON.stringify({
          type: 'workspace:push',
          ...payload,
        })
      );
      return true;
    },
    requestSync: (force = false) => {
      if (!ws || ws.readyState !== WebSocket.OPEN) return;
      ws.send(JSON.stringify({ type: 'sync:request', lastRevision, force }));
    },
    close: () => {
      closed = true;
      cleanupTimers();
      if (ws) {
        ws.close();
        ws = null;
      }
    },
  };
}
