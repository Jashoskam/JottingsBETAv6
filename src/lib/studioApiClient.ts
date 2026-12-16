import { ensureSupabaseInitialized, supabase } from './supabase';
import type {
  AgentRunRecord,
  AgentStreamEvent,
  BrandComplianceReport,
  BrandKitConfig,
  BridgeInstalledApp,
  CollaborationComment,
  McpServerConfig,
  MemoryRecord,
  PermissionAuditEntry,
  StudioProject,
  ToolDescriptor,
  UniversalProviderKind,
  UniversalProviderStatus,
  WorkflowTemplate,
} from '../types/studio';
import type { AppAdapterCatalogEntry } from '../server/appAdapters';

async function buildStudioAuthHeaders(): Promise<Record<string, string>> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  try {
    await ensureSupabaseInitialized();
    const { data } = await supabase.auth.getSession();
    if (data?.session?.access_token) {
      headers.Authorization = `Bearer ${data.session.access_token}`;
    }
  } catch {
    // No fallback header allowed
  }
  return headers;
}

async function studioFetch<T>(
  url: string,
  options: { method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'; body?: unknown } = {}
): Promise<T> {
  const headers = await buildStudioAuthHeaders();
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(url, {
    method: options.method || 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    credentials: 'same-origin',
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(json?.error || `Request failed (${res.status})`);
  }
  return json as T;
}

export const studioApi = {
  // Projects
  listProjects: () => studioFetch<{ projects: StudioProject[] }>('/api/studio/projects'),
  getProject: (id: string) => studioFetch<{ project: StudioProject }>(`/api/studio/projects/${encodeURIComponent(id)}`),
  createProject: (payload: Partial<StudioProject>) =>
    studioFetch<{ project: StudioProject }>('/api/studio/projects', { method: 'POST', body: payload }),
  updateProject: (id: string, patch: Partial<StudioProject>) =>
    studioFetch<{ project: StudioProject }>(`/api/studio/projects/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: patch,
    }),
  deleteProject: (id: string) =>
    studioFetch<{ ok: boolean }>(`/api/studio/projects/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  restoreArtifactVersion: (projectId: string, artifactId: string, version: number) =>
    studioFetch<{ project: StudioProject }>(
      `/api/studio/projects/${encodeURIComponent(projectId)}/artifacts/${encodeURIComponent(artifactId)}/restore`,
      { method: 'POST', body: { version } }
    ),
  shareProject: (id: string, role: 'editor' | 'viewer') =>
    studioFetch<{ shareSlug: string; shareRole: string; project: StudioProject }>(
      `/api/studio/projects/${encodeURIComponent(id)}/share`,
      { method: 'POST', body: { role } }
    ),
  getSharedProject: (slug: string) =>
    studioFetch<{ project: StudioProject }>(`/api/studio/shared/${encodeURIComponent(slug)}`),

  // Comments
  listComments: (projectId: string) =>
    studioFetch<{ comments: CollaborationComment[] }>(`/api/studio/projects/${encodeURIComponent(projectId)}/comments`),
  addComment: (
    projectId: string,
    payload: { nodeId?: string; videoTimestampSec?: number; body: string; authorName?: string; approvalState?: CollaborationComment['approvalState'] }
  ) =>
    studioFetch<{ comment: CollaborationComment }>(`/api/studio/projects/${encodeURIComponent(projectId)}/comments`, {
      method: 'POST',
      body: payload,
    }),
  updateComment: (commentId: string, patch: { resolved?: boolean; approvalState?: CollaborationComment['approvalState']; replyBody?: string }) =>
    studioFetch<{ comment: CollaborationComment }>(`/api/studio/comments/${encodeURIComponent(commentId)}`, {
      method: 'PATCH',
      body: patch,
    }),

  // Brand Kits
  listBrandKits: () => studioFetch<{ brandKits: BrandKitConfig[] }>('/api/studio/brand-kits'),
  saveBrandKit: (kit: Partial<BrandKitConfig>) =>
    studioFetch<{ brandKit: BrandKitConfig }>(
      kit.id ? `/api/studio/brand-kits/${encodeURIComponent(kit.id)}` : '/api/studio/brand-kits',
      { method: kit.id ? 'PUT' : 'POST', body: kit }
    ),
  validateBrandKit: (id: string, projectId: string, overriddenRuleIds: string[] = []) =>
    studioFetch<{ report: BrandComplianceReport }>(`/api/studio/brand-kits/${encodeURIComponent(id)}/validate`, {
      method: 'POST',
      body: { projectId, overriddenRuleIds },
    }),

  // Memories
  listMemories: (projectId?: string) =>
    studioFetch<{ memories: MemoryRecord[] }>(
      projectId ? `/api/studio/memories?projectId=${encodeURIComponent(projectId)}` : '/api/studio/memories'
    ),
  saveMemory: (mem: Partial<MemoryRecord>) =>
    studioFetch<{ memory: MemoryRecord }>(
      mem.id ? `/api/studio/memories/${encodeURIComponent(mem.id)}` : '/api/studio/memories',
      { method: mem.id ? 'PATCH' : 'POST', body: mem }
    ),
  deleteMemory: (id: string) =>
    studioFetch<{ ok: boolean }>(`/api/studio/memories/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  // Workflows
  listWorkflows: () => studioFetch<{ workflows: WorkflowTemplate[] }>('/api/studio/workflows'),
  saveWorkflow: (wf: Partial<WorkflowTemplate>) =>
    studioFetch<{ workflow: WorkflowTemplate }>(
      wf.id ? `/api/studio/workflows/${encodeURIComponent(wf.id)}` : '/api/studio/workflows',
      { method: wf.id ? 'PUT' : 'POST', body: wf }
    ),
  deleteWorkflow: (id: string) =>
    studioFetch<{ ok: boolean }>(`/api/studio/workflows/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  runWorkflow: (
    workflowId: string,
    payload: {
      projectId: string;
      inputs: Record<string, unknown>;
      providerId: UniversalProviderKind;
      model?: string;
      selectedNodeIds?: string[];
      annotationsContext?: string;
      bridgeUrl?: string;
      bridgeToken?: string;
      apiKey?: string;
      baseUrl?: string;
    }
  ) =>
    studioFetch<{ run: AgentRunRecord }>(`/api/studio/workflows/${encodeURIComponent(workflowId)}/run`, {
      method: 'POST',
      body: payload,
    }),

  // Providers, Tools, MCP, Adapters
  discoverProviders: (ctx?: {
    bridgeConnected?: boolean;
    bridgeApps?: string[];
    ollamaBaseUrl?: string;
    localOpenAiBaseUrl?: string;
    hasOpenAiKey?: boolean;
    hasAnthropicKey?: boolean;
  }) => studioFetch<{ providers: UniversalProviderStatus[] }>('/api/studio/providers', { method: 'POST', body: ctx || {} }),
  listTools: (ctx?: { bridgeConnected?: boolean; bridgeApps?: string[] }) =>
    studioFetch<{ tools: ToolDescriptor[] }>('/api/studio/tools', { method: 'POST', body: ctx || {} }),
  listAuditLogs: () => studioFetch<{ logs: PermissionAuditEntry[] }>('/api/studio/audit-logs'),
  listMcpServers: () => studioFetch<{ servers: McpServerConfig[] }>('/api/studio/mcp-servers'),
  registerMcpServer: (payload: {
    name: string;
    transport: 'http' | 'stdio';
    endpointOrCommand: string;
    args?: string[];
    bridgeUrl?: string;
    bridgeToken?: string;
  }) => studioFetch<{ server: McpServerConfig }>('/api/studio/mcp-servers', { method: 'POST', body: payload }),
  deleteMcpServer: (id: string) =>
    studioFetch<{ ok: boolean }>(`/api/studio/mcp-servers/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  listAdapters: (bridgeApps?: BridgeInstalledApp[]) =>
    studioFetch<{ adapters: Array<AppAdapterCatalogEntry & { installed: boolean; running: boolean; integrationStatus: string; executablePath?: string; version?: string }> }>(
      '/api/studio/adapters',
      { method: 'POST', body: { bridgeApps: bridgeApps || [] } }
    ),
  syncFileWithApp: (payload: {
    projectId: string;
    nodeId: string;
    targetApp?: string;
    action?: 'connect' | 'sync' | 'execute' | 'push';
    content?: string;
    title?: string;
    bridgeConnected?: boolean;
    node?: Record<string, unknown>;
  }) =>
    studioFetch<{
      ok: boolean;
      projectId: string;
      updatedNodes: import('../types/studio').StudioCanvasNode[];
      connection: import('../types/studio').LiveAppConnectionState;
      executionOutput?: string;
    }>('/api/studio/apps/sync-file', { method: 'POST', body: payload }),
  syncAllProjectFiles: (payload: { projectId: string; bridgeConnected?: boolean }) =>
    studioFetch<{
      ok: boolean;
      projectId: string;
      syncedCount: number;
      updatedNodes: import('../types/studio').StudioCanvasNode[];
    }>('/api/studio/apps/sync-all', { method: 'POST', body: payload }),

  // Generative Media
  estimateMediaCost: (payload: { kind: 'image' | 'audio' | 'video'; aspectRatio?: string; elevenlabsApiKey?: string }) =>
    studioFetch<{
      estimate: {
        kind: string;
        provider: string;
        model: string;
        requiresPaidCredits: boolean;
        estimatedCreditsLabel: string;
        estimatedCostUsd: string;
        available: boolean;
        unavailableReason?: string;
      };
    }>('/api/studio/media/estimate', { method: 'POST', body: payload }),
  generateMedia: (payload: {
    kind: 'image' | 'audio';
    prompt: string;
    aspectRatio?: string;
    confirmedCost: boolean;
    projectId: string;
    elevenlabsApiKey?: string;
  }) => studioFetch<{ ok: boolean; artifact: any; node: any }>('/api/studio/media/generate', { method: 'POST', body: payload }),

  // Agent DAG Runs & SSE
  listRuns: (projectId?: string) =>
    studioFetch<{ runs: AgentRunRecord[] }>(
      projectId ? `/api/agent/runs?projectId=${encodeURIComponent(projectId)}` : '/api/agent/runs'
    ),
  startRun: (payload: {
    projectId: string;
    objective: string;
    providerId: UniversalProviderKind;
    model?: string;
    nodes?: any[];
    selectedNodeIds?: string[];
    annotationsContext?: string;
    connectedApps?: string[];
    bridgeUrl?: string;
    bridgeToken?: string;
    apiKey?: string;
    baseUrl?: string;
  }) => studioFetch<{ run: AgentRunRecord }>('/api/agent/runs', { method: 'POST', body: payload }),
  controlRun: (runId: string, action: 'pause' | 'resume' | 'cancel') =>
    studioFetch<{ run: AgentRunRecord }>(`/api/agent/runs/${encodeURIComponent(runId)}/control`, {
      method: 'POST',
      body: { action },
    }),
  approveTask: (runId: string, taskId: string, approved: boolean) =>
    studioFetch<{ run: AgentRunRecord }>(`/api/agent/runs/${encodeURIComponent(runId)}/approve`, {
      method: 'POST',
      body: { taskId, approved },
    }),
  subscribeRunEvents: (runId: string, onEvent: (ev: AgentStreamEvent) => void): (() => void) => {
    const controller = new AbortController();
    void (async () => {
      try {
        const headers = await buildStudioAuthHeaders();
        headers.Accept = 'text/event-stream';
        const res = await fetch(`/api/agent/runs/${encodeURIComponent(runId)}/events`, {
          method: 'GET',
          headers,
          credentials: 'same-origin',
          signal: controller.signal,
        });
        if (!res.ok || !res.body) return;
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        while (!controller.signal.aborted) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const frames = buffer.split('\n\n');
          buffer = frames.pop() || '';
          for (const frame of frames) {
            const line = frame
              .split('\n')
              .find((l) => l.startsWith('data:'));
            if (!line) continue;
            const rawJson = line.slice(5).trim();
            if (!rawJson) continue;
            try {
              const parsed = JSON.parse(rawJson) as AgentStreamEvent;
              onEvent(parsed);
              if (
                parsed.type === 'run:completed' ||
                parsed.type === 'run:failed' ||
                parsed.type === 'run:cancelled'
              ) {
                controller.abort();
                return;
              }
            } catch {}
          }
        }
      } catch {}
    })();
    return () => controller.abort();
  },

  downloadBridgeBundle: async (): Promise<void> => {
    const headers = await buildStudioAuthHeaders();
    const res = await fetch('/api/studio/bridge/bundle', {
      method: 'GET',
      headers,
      credentials: 'same-origin',
    });
    if (!res.ok) {
      const json = await res.json().catch(() => ({}));
      throw new Error(json?.error || `Failed to download bridge bundle (${res.status})`);
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'jottinglabs-bridge-setup.sh';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  },

  streamDirectChat: async (
    payload: {
      providerId: UniversalProviderKind;
      model?: string;
      messages: Array<{ role: 'user' | 'assistant' | 'system'; text: string }>;
      systemInstruction?: string;
      baseUrl?: string;
      apiKey?: string;
      bridgeUrl?: string;
      bridgeToken?: string;
      attachments?: Array<{ mimeType: string; base64Data: string; name: string }>;
    },
    callbacks: {
      signal?: AbortSignal;
      onDelta: (delta: string) => void;
      onDone: (final: { text: string; model: string; usageLimitHit?: boolean }) => void;
      onError: (errMsg: string) => void;
    }
  ) => {
    const headers = await buildStudioAuthHeaders();
    headers['Content-Type'] = 'application/json';
    const res = await fetch('/api/studio/providers/chat', {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
      signal: callbacks.signal,
    });
    if (!res.ok || !res.body) {
      const errJson = await res.json().catch(() => ({}));
      callbacks.onError(errJson?.error || `Chat failed (${res.status})`);
      return;
    }
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buf = '';
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += decoder.decode(value, { stream: true });
      const blocks = buf.split('\n\n');
      buf = blocks.pop() || '';
      for (const blk of blocks) {
        const lines = blk.split('\n');
        const evt = lines.find((l) => l.startsWith('event:'))?.slice(6).trim() || 'message';
        const dataStr = lines.find((l) => l.startsWith('data:'))?.slice(5).trim() || '{}';
        try {
          const data = JSON.parse(dataStr);
          if (evt === 'delta' && data.delta) callbacks.onDelta(String(data.delta));
          else if (evt === 'done') callbacks.onDone(data);
          else if (evt === 'error') callbacks.onError(String(data.error || 'Provider stream error'));
        } catch {}
      }
    }
  },

  streamEnsembleHarness: async (
    payload: {
      mode: 'parallel' | 'handoff';
      objective: string;
      projectId?: string;
      systemInstruction?: string;
      claude: { providerId: 'claude-code' | 'anthropic-api' | 'gemini'; model?: string; apiKey?: string; baseUrl?: string };
      chatgpt: { providerId: 'chatgpt-codex' | 'openai-api' | 'gemini'; model?: string; apiKey?: string; baseUrl?: string };
      bridgeUrl?: string;
      bridgeToken?: string;
      stageToCanvas?: boolean;
    },
    callbacks: {
      signal?: AbortSignal;
      onMemberStart?: (data: { slot: 'claude' | 'chatgpt'; providerId: string; model: string }) => void;
      onMemberDelta?: (data: { slot: 'claude' | 'chatgpt'; delta: string }) => void;
      onMemberDone?: (data: { slot: 'claude' | 'chatgpt'; providerId: string; model: string; text: string }) => void;
      onMemberError?: (data: { slot: 'claude' | 'chatgpt'; providerId: string; error: string }) => void;
      onHandoffStage?: (data: { from: 'claude'; to: 'chatgpt'; summary: string }) => void;
      onArtifactCreated?: (data: { artifact: any; node: any }) => void;
      onDone?: (data: any) => void;
      onError?: (errMsg: string) => void;
    }
  ) => {
    const headers = await buildStudioAuthHeaders();
    headers['Content-Type'] = 'application/json';
    const res = await fetch('/api/studio/harness/ensemble', {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
      signal: callbacks.signal,
    });
    if (!res.ok || !res.body) {
      const errJson = await res.json().catch(() => ({}));
      callbacks.onError?.(errJson?.error || `Ensemble harness failed (${res.status})`);
      return;
    }
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buf = '';
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += decoder.decode(value, { stream: true });
      const blocks = buf.split('\n\n');
      buf = blocks.pop() || '';
      for (const blk of blocks) {
        const lines = blk.split('\n');
        const evt = lines.find((l) => l.startsWith('event:'))?.slice(6).trim() || 'message';
        const dataStr = lines.find((l) => l.startsWith('data:'))?.slice(5).trim() || '{}';
        try {
          const data = JSON.parse(dataStr);
          if (evt === 'member_start') callbacks.onMemberStart?.(data);
          else if (evt === 'member_delta') callbacks.onMemberDelta?.(data);
          else if (evt === 'member_done') callbacks.onMemberDone?.(data);
          else if (evt === 'member_error') callbacks.onMemberError?.(data);
          else if (evt === 'handoff_stage') callbacks.onHandoffStage?.(data);
          else if (evt === 'artifact_created') callbacks.onArtifactCreated?.(data);
          else if (evt === 'done') callbacks.onDone?.(data);
          else if (evt === 'error') callbacks.onError?.(String(data.error || 'Harness stream error'));
        } catch {}
      }
    }
  },

  stageHarnessNodeViaMcp: (payload: {
    projectId: string;
    title: string;
    content: string;
    sourceApplication?: string;
    kind?: 'document' | 'note' | 'code';
  }) =>
    studioFetch<{ jsonrpc: string; id: number; result?: { isError?: boolean; content: Array<{ type: string; text: string }> } }>(
      '/api/studio/mcp',
      {
        method: 'POST',
        body: {
          jsonrpc: '2.0',
          id: Date.now(),
          method: 'tools/call',
          params: {
            name: 'jottinglabs_upsert_canvas_node',
            arguments: {
              projectId: payload.projectId,
              title: payload.title,
              kind: payload.kind || 'document',
              content: payload.content,
              sourceApplication: payload.sourceApplication || 'Claude + ChatGPT Harness',
            },
          },
        },
      }
    ),
};
