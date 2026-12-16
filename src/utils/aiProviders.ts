import { getSupabaseAuthHeaders } from '../lib/supabase';

export type AiProviderKind =
  | 'gemini-builtin'
  | 'ollama'
  | 'local-openai'
  | 'openai-compatible'
  | 'anthropic'
  | 'custom-webhook';

export type AiAuthType =
  | 'api-key'
  | 'oauth2-client-credentials'
  | 'custom-header'
  | 'none';

export interface LocalOllamaModelInfo {
  name: string;
  size?: number;
  parameterSize?: string;
  quantization?: string;
  family?: string;
  running?: boolean;
}

export interface AiProviderConfig {
  id: string;
  name: string;
  kind: AiProviderKind;
  baseUrl: string;
  model: string;
  authType?: AiAuthType;
  apiKey?: string;
  authHeaderName?: string;
  clientId?: string;
  clientSecret?: string;
  tokenUrl?: string;
  oauthScope?: string;
  organizationId?: string;
  apiVersion?: string;
  customHeadersJson?: string;
  customPromptField?: string;
  customResponsePath?: string;
  useServerProxy?: boolean;
  isBuiltIn?: boolean;
}

export interface ProviderMessageInput {
  role: 'user' | 'model';
  text: string;
}

export interface ProviderAttachmentInput {
  mimeType: string;
  data: string;
  name: string;
}

export interface ProviderStreamCallbacks {
  onChunk: (chunkText: string) => void;
  onSources?: (sources: Array<{ title: string; uri: string }>) => void;
}

// No dummy built-in chatbot — users connect their own on-device Ollama models or custom API.
export const BUILTIN_PROVIDERS: AiProviderConfig[] = [];

export const PROVIDER_TEMPLATES: Array<{
  kind: AiProviderKind;
  label: string;
  description: string;
  defaultName: string;
  defaultBaseUrl: string;
  defaultModel: string;
  useServerProxy: boolean;
}> = [
  {
    kind: 'ollama',
    label: 'Ollama (Local)',
    description: 'Run Llama 3, Qwen, Mistral, or DeepSeek locally via Ollama',
    defaultName: 'Ollama Local',
    defaultBaseUrl: 'http://localhost:11434',
    defaultModel: 'llama3.2',
    useServerProxy: false,
  },
  {
    kind: 'local-openai',
    label: 'LM Studio / Local Server',
    description: 'LM Studio, llama.cpp, vLLM, or Jan on localhost',
    defaultName: 'LM Studio Local',
    defaultBaseUrl: 'http://localhost:1234/v1',
    defaultModel: 'local-model',
    useServerProxy: false,
  },
  {
    kind: 'openai-compatible',
    label: 'OpenAI / OpenRouter / Groq API',
    description: 'Any remote OpenAI-compatible /v1/chat/completions endpoint',
    defaultName: 'Custom OpenAI API',
    defaultBaseUrl: 'https://api.openai.com/v1',
    defaultModel: 'gpt-4o-mini',
    useServerProxy: true,
  },
  {
    kind: 'anthropic',
    label: 'Anthropic Claude API',
    description: 'Direct Anthropic /v1/messages integration with user key',
    defaultName: 'Anthropic Claude',
    defaultBaseUrl: 'https://api.anthropic.com/v1',
    defaultModel: 'claude-3-7-sonnet-latest',
    useServerProxy: true,
  },
  {
    kind: 'custom-webhook',
    label: 'Custom Chatbot / Webhook API',
    description: 'Any custom HTTP/HTTPS chatbot REST API or self-hosted bot',
    defaultName: 'Custom Chatbot API',
    defaultBaseUrl: 'https://api.example.com/chat',
    defaultModel: 'default',
    useServerProxy: true,
  },
];

export function getProvidersStorageKey(userId?: string): string {
  return `jottinglabs_ai_providers_v1_${userId || 'default'}`;
}

export function getActiveProviderStorageKey(userId?: string): string {
  return `jottinglabs_active_provider_v1_${userId || 'default'}`;
}

export function loadSavedProviders(userId?: string): AiProviderConfig[] {
  try {
    const raw = window.localStorage?.getItem(getProvidersStorageKey(userId));
    const custom: AiProviderConfig[] = raw ? JSON.parse(raw) : [];
    const safeCustom = Array.isArray(custom)
      ? custom.filter((p) => p && p.id && !p.isBuiltIn && p.kind !== 'gemini-builtin')
      : [];
    return [...BUILTIN_PROVIDERS, ...safeCustom];
  } catch {
    return [...BUILTIN_PROVIDERS];
  }
}

export function saveCustomProviders(providers: AiProviderConfig[], userId?: string): void {
  try {
    const customOnly = providers.filter((p) => !p.isBuiltIn && p.kind !== 'gemini-builtin');
    window.localStorage?.setItem(getProvidersStorageKey(userId), JSON.stringify(customOnly));
  } catch {
    // ignore quota issues
  }
}

export function isLoopbackUrl(urlStr: string): boolean {
  try {
    const parsed = new URL(urlStr.trim());
    const h = parsed.hostname.toLowerCase();
    return h === 'localhost' || h === '127.0.0.1' || h === '::1' || h === '[::1]';
  } catch {
    return false;
  }
}

function parseCustomHeaders(jsonText?: string): Record<string, string> {
  if (!jsonText || !jsonText.trim()) return {};
  try {
    const parsed = JSON.parse(jsonText);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      const out: Record<string, string> = {};
      for (const [k, v] of Object.entries(parsed)) {
        if (k && v !== undefined && v !== null) out[String(k)] = String(v);
      }
      return out;
    }
  } catch {
    // ignore malformed header json
  }
  return {};
}

function getByDotPath(obj: any, dotPath?: string): string | null {
  if (!obj || typeof obj !== 'object' || !dotPath) return null;
  const parts = dotPath.split('.').map((s) => s.trim()).filter(Boolean);
  let cur: any = obj;
  for (const part of parts) {
    if (cur == null) return null;
    const arrayMatch = part.match(/^(.+)\[(\d+)\]$/);
    if (arrayMatch) {
      cur = cur[arrayMatch[1]]?.[Number(arrayMatch[2])];
    } else {
      cur = cur[part];
    }
  }
  return typeof cur === 'string' ? cur : cur != null ? JSON.stringify(cur) : null;
}

function extractCustomWebhookText(rawBody: string, customPath?: string): string {
  try {
    const json = JSON.parse(rawBody);
    if (customPath) {
      const byPath = getByDotPath(json, customPath);
      if (byPath) return byPath;
    }
    const candidates = [
      json?.reply,
      json?.response,
      json?.text,
      json?.answer,
      json?.output,
      json?.result,
      json?.message?.content,
      json?.message,
      json?.choices?.[0]?.message?.content,
      json?.choices?.[0]?.text,
      json?.content?.[0]?.text,
      json?.candidates?.[0]?.content?.parts?.[0]?.text,
      json?.data?.reply,
      json?.data?.text,
    ];
    for (const c of candidates) {
      if (typeof c === 'string' && c.trim().length > 0) return c;
    }
    return JSON.stringify(json, null, 2);
  } catch {
    return rawBody;
  }
}

function buildDirectClientHeaders(
  provider: AiProviderConfig,
  customHeaders: Record<string, string>
): Record<string, string> {
  const headers: Record<string, string> = { ...customHeaders };
  const authType = provider.authType || 'api-key';

  if (provider.organizationId?.trim()) {
    headers['OpenAI-Organization'] = provider.organizationId.trim();
  }
  if (provider.apiVersion?.trim()) {
    if (provider.kind === 'anthropic') {
      headers['anthropic-version'] = provider.apiVersion.trim();
    } else {
      headers['X-API-Version'] = provider.apiVersion.trim();
    }
  } else if (provider.kind === 'anthropic' && !headers['anthropic-version']) {
    headers['anthropic-version'] = '2023-06-01';
  }

  if (authType === 'none') return headers;

  const secret = provider.apiKey?.trim();
  if (!secret) return headers;

  if (authType === 'custom-header') {
    const headerName = provider.authHeaderName?.trim() || 'X-API-Key';
    headers[headerName] = secret;
  } else if (provider.kind === 'anthropic') {
    headers['x-api-key'] = secret;
  } else if (!headers['Authorization'] && !headers['authorization']) {
    headers['Authorization'] = `Bearer ${secret}`;
  }
  return headers;
}

function buildProxyAuthPayload(provider: AiProviderConfig) {
  const authType = provider.authType || 'api-key';
  return {
    authType,
    apiKey: authType === 'api-key' || authType === 'custom-header' ? provider.apiKey?.trim() || undefined : undefined,
    authHeaderName: authType === 'custom-header' ? provider.authHeaderName?.trim() || 'X-API-Key' : undefined,
    clientId: authType === 'oauth2-client-credentials' ? provider.clientId?.trim() || undefined : undefined,
    clientSecret: authType === 'oauth2-client-credentials' ? provider.clientSecret?.trim() || undefined : undefined,
    tokenUrl: authType === 'oauth2-client-credentials' ? provider.tokenUrl?.trim() || undefined : undefined,
    oauthScope: authType === 'oauth2-client-credentials' ? provider.oauthScope?.trim() || undefined : undefined,
    organizationId: provider.organizationId?.trim() || undefined,
    apiVersion: provider.apiVersion?.trim() || undefined,
  };
}

export async function autoDetectLocalOllamaModels(overrideBaseUrl?: string): Promise<{
  ok: boolean;
  baseUrl: string;
  models: LocalOllamaModelInfo[];
  source: 'browser-local' | 'server-local' | 'none';
  message: string;
}> {
  const candidates = overrideBaseUrl?.trim()
    ? [overrideBaseUrl.trim().replace(/\/+$/, '')]
    : ['http://127.0.0.1:11434', 'http://localhost:11434'];

  // 1. Probe directly from the user's browser first (reaches the user's own local GPU even on hosted deployments)
  for (const base of candidates) {
    try {
      const controller = new AbortController();
      const timer = window.setTimeout(() => controller.abort(), 2200);
      const res = await fetch(`${base}/api/tags`, { method: 'GET', signal: controller.signal });
      window.clearTimeout(timer);
      if (!res.ok) continue;
      const json = await res.json().catch(() => ({}));

      const runningSet = new Set<string>();
      try {
        const psController = new AbortController();
        const psTimer = window.setTimeout(() => psController.abort(), 1400);
        const psRes = await fetch(`${base}/api/ps`, { method: 'GET', signal: psController.signal });
        window.clearTimeout(psTimer);
        if (psRes.ok) {
          const psJson = await psRes.json().catch(() => ({}));
          if (Array.isArray(psJson?.models)) {
            for (const m of psJson.models) {
              if (m?.name) runningSet.add(String(m.name));
              if (m?.model) runningSet.add(String(m.model));
            }
          }
        }
      } catch {
        // /api/ps is optional
      }

      const models: LocalOllamaModelInfo[] = Array.isArray(json?.models)
        ? json.models
            .map((m: any) => {
              const name = String(m?.name || m?.model || '').trim();
              if (!name) return null;
              return {
                name,
                size: typeof m?.size === 'number' ? m.size : undefined,
                parameterSize: m?.details?.parameter_size ? String(m.details.parameter_size) : undefined,
                quantization: m?.details?.quantization_level ? String(m.details.quantization_level) : undefined,
                family: m?.details?.family ? String(m.details.family) : undefined,
                running: runningSet.has(name),
              } as LocalOllamaModelInfo;
            })
            .filter(Boolean)
        : [];

      return {
        ok: true,
        baseUrl: base,
        models,
        source: 'browser-local',
        message:
          models.length > 0
            ? `Auto-detected ${models.length} local Ollama model${models.length === 1 ? '' : 's'} — no endpoint setup needed.`
            : 'Local Ollama is running, but no models are installed yet. Pull one with "ollama pull llama3.2".',
      };
    } catch {
      // try next candidate
    }
  }

  // 2. Fallback to backend local Ollama auto-detector (for local server hosts or CLI detection)
  try {
    const authHeaders = await getSupabaseAuthHeaders();
    const qs = overrideBaseUrl?.trim() ? `?baseUrl=${encodeURIComponent(overrideBaseUrl.trim())}` : '';
    const res = await fetch(`/api/ai/ollama/local-models${qs}`, {
      method: 'GET',
      headers: { ...authHeaders },
    });
    if (res.ok) {
      const data = await res.json().catch(() => ({}));
      if (data?.ok) {
        const models: LocalOllamaModelInfo[] = Array.isArray(data?.models) ? data.models : [];
        return {
          ok: true,
          baseUrl: data.baseUrl || 'http://localhost:11434',
          models,
          source: 'server-local',
          message:
            models.length > 0
              ? `Auto-detected ${models.length} installed Ollama model${models.length === 1 ? '' : 's'}.`
              : 'Ollama detected, no models pulled yet.',
        };
      }
    }
  } catch {
    // ignore backend fallback error
  }

  return {
    ok: false,
    baseUrl: overrideBaseUrl?.trim() || 'http://localhost:11434',
    models: [],
    source: 'none',
    message:
      'Local Ollama was not detected automatically. Make sure Ollama is running locally (if using a remote browser origin, launch with OLLAMA_ORIGINS="*" ollama serve).',
  };
}

export async function warmupLocalOllamaModel(
  model: string,
  baseUrl?: string
): Promise<{ ok: boolean; baseUrl: string; message: string }> {
  const targetBase = (baseUrl || 'http://localhost:11434').trim().replace(/\/+$/, '');
  const trimmedModel = model.trim();
  if (!trimmedModel) {
    return { ok: false, baseUrl: targetBase, message: 'Select an Ollama model first.' };
  }

  // Try direct browser warmup first
  try {
    const res = await fetch(`${targetBase}/api/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: trimmedModel,
        prompt: '',
        keep_alive: '10m',
        stream: false,
      }),
    });
    if (res.ok) {
      return {
        ok: true,
        baseUrl: targetBase,
        message: `Fired up "${trimmedModel}" locally in Ollama and ready for chat.`,
      };
    }
  } catch {
    // fallback to server warmup if running on same host
  }

  try {
    const authHeaders = await getSupabaseAuthHeaders();
    const res = await fetch('/api/ai/ollama/warmup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders },
      body: JSON.stringify({ model: trimmedModel, baseUrl: targetBase }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data?.ok) {
      return {
        ok: true,
        baseUrl: data.baseUrl || targetBase,
        message: `Fired up "${trimmedModel}" locally in Ollama and ready for chat.`,
      };
    }
    return {
      ok: false,
      baseUrl: targetBase,
      message: data?.error || `Could not warm up "${trimmedModel}" on local Ollama.`,
    };
  } catch (err: any) {
    return {
      ok: false,
      baseUrl: targetBase,
      message: err?.message || `Could not reach local Ollama to fire up "${trimmedModel}".`,
    };
  }
}

export async function testAndDiscoverProviderModels(
  provider: AiProviderConfig
): Promise<{ ok: boolean; models: string[]; message: string }> {
  if (provider.kind === 'gemini-builtin') {
    return {
      ok: true,
      models: ['gemini-4-hydrogen'],
      message: 'Connected to JottingLabs built-in Gemini 4 service.',
    };
  }

  const rawBase = provider.baseUrl.trim() || (provider.kind === 'ollama' ? 'http://localhost:11434' : '');
  const baseClean = rawBase.replace(/\/+$/, '');
  if (!baseClean) {
    return { ok: false, models: [], message: 'Endpoint URL is required.' };
  }

  const isLocal = isLoopbackUrl(baseClean);
  const customHeaders = parseCustomHeaders(provider.customHeadersJson);
  const authType = provider.authType || 'api-key';

  // For local Ollama, run zero-config auto-detection automatically
  if (provider.kind === 'ollama' && isLocal) {
    const detected = await autoDetectLocalOllamaModels(baseClean);
    return {
      ok: detected.ok,
      models: detected.models.map((m) => m.name),
      message: detected.message,
    };
  }

  // OAuth 2.0 Client Credentials always routes via server proxy so client secret exchange works cleanly
  const forceProxy = authType === 'oauth2-client-credentials';

  // Use browser direct fetch for localhost (LM Studio) or if proxy disabled (unless OAuth2)
  if (!forceProxy && (isLocal || !provider.useServerProxy)) {
    if (provider.kind === 'custom-webhook') {
      return {
        ok: true,
        models: [provider.model || 'default'],
        message: 'Custom webhook ready. Send a chat message to test end-to-end.',
      };
    }

    const tagsUrl =
      provider.kind === 'ollama' ? `${baseClean}/api/tags` : `${baseClean}/models`;
    const headers = buildDirectClientHeaders(provider, customHeaders);

    try {
      const res = await fetch(tagsUrl, { method: 'GET', headers });
      if (!res.ok) {
        const err = await res.text().catch(() => '');
        return {
          ok: false,
          models: [],
          message: `HTTP ${res.status} from ${tagsUrl}${err ? `: ${err.slice(0, 140)}` : ''}`,
        };
      }
      const json = await res.json().catch(() => ({}));
      let models: string[] = [];
      if (Array.isArray(json?.models)) {
        models = json.models.map((m: any) => String(m?.name || m?.id || m)).filter(Boolean);
      } else if (Array.isArray(json?.data)) {
        models = json.data.map((m: any) => String(m?.id || m?.name || '')).filter(Boolean);
      }
      return {
        ok: true,
        models,
        message:
          models.length > 0
            ? `Connected. Found ${models.length} model${models.length === 1 ? '' : 's'}.`
            : 'Endpoint reachable, no models listed.',
      };
    } catch (err: any) {
      const corsTip = ' Check that the local server is running and CORS is allowed.';
      return {
        ok: false,
        models: [],
        message: `${err?.message || 'Connection failed.'}${isLocal ? corsTip : ''}`,
      };
    }
  }

  // Remote HTTPS endpoint -> use authenticated SSRF-protected server proxy
  if (provider.kind === 'custom-webhook') {
    return {
      ok: true,
      models: [provider.model || 'default'],
      message: 'Remote webhook configured via server proxy.',
    };
  }

  const authHeaders = await getSupabaseAuthHeaders();
  const res = await fetch('/api/ai/external-models', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeaders },
    body: JSON.stringify({
      baseUrl: baseClean,
      providerKind: provider.kind === 'local-openai' ? 'openai-compatible' : provider.kind,
      customHeaders,
      ...buildProxyAuthPayload(provider),
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    return { ok: false, models: [], message: data?.error || `HTTP ${res.status}` };
  }
  const models = Array.isArray(data?.models) ? data.models : [];
  return {
    ok: true,
    models,
    message:
      models.length > 0
        ? `Verified. Discovered ${models.length} remote model${models.length === 1 ? '' : 's'}.`
        : 'Remote API reachable.',
  };
}

export async function sendProviderChatRequest(params: {
  provider: AiProviderConfig;
  prompt: string;
  context: string;
  history: ProviderMessageInput[];
  attachments?: ProviderAttachmentInput[];
  useWebSearch?: boolean;
  deepThinking?: boolean;
  systemInstruction: string;
  signal?: AbortSignal;
  callbacks: ProviderStreamCallbacks;
}): Promise<{ fullText: string; modelUsed: string; sources: Array<{ title: string; uri: string }> }> {
  const {
    provider,
    prompt,
    context,
    history,
    attachments = [],
    useWebSearch = false,
    deepThinking = false,
    systemInstruction,
    signal,
    callbacks,
  } = params;

  // 1. BUILT-IN GEMINI 4
  if (provider.kind === 'gemini-builtin') {
    const authHeaders = await getSupabaseAuthHeaders();
    const res = await fetch('/api/ai/chat/stream', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders },
      signal,
      body: JSON.stringify({
        prompt,
        context,
        history,
        attachments,
        useWebSearch,
        deepThinking,
        systemInstruction,
      }),
    });

    if (!res.ok) {
      const errJson = await res.json().catch(() => ({}));
      throw new Error(errJson?.error || `Gemini returned HTTP ${res.status}`);
    }
    if (!res.body) throw new Error('Empty stream returned from Gemini.');

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let sseBuffer = '';
    let fullText = '';
    let modelUsed = provider.model || 'gemini-4-hydrogen';
    let sources: Array<{ title: string; uri: string }> = [];

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      sseBuffer += decoder.decode(value, { stream: true });
      const events = sseBuffer.split('\n\n');
      sseBuffer = events.pop() || '';
      for (const evt of events) {
        const dataLine = evt.split('\n').find((l) => l.startsWith('data:'));
        if (!dataLine) continue;
        const jsonStr = dataLine.slice(5).trim();
        if (!jsonStr) continue;
        try {
          const parsed = JSON.parse(jsonStr);
          if (parsed.type === 'chunk' && typeof parsed.text === 'string') {
            fullText += parsed.text;
            callbacks.onChunk(fullText);
          } else if (parsed.type === 'done') {
            if (parsed.model) modelUsed = parsed.model;
            if (Array.isArray(parsed.sources)) {
              sources = parsed.sources;
              callbacks.onSources?.(sources);
            }
          } else if (parsed.type === 'error') {
            throw new Error(parsed.error || 'Gemini streaming failed.');
          }
        } catch (err: any) {
          if (err?.message && !err.message.includes('JSON')) throw err;
        }
      }
    }
    return { fullText, modelUsed, sources };
  }

  // Shared context-merged system instruction for all external/local models
  const mergedSystem = [systemInstruction, context ? `\n\n${context}` : ''].filter(Boolean).join('');
  const rawBase = provider.baseUrl.trim() || (provider.kind === 'ollama' ? 'http://localhost:11434' : '');
  const baseClean = rawBase.replace(/\/+$/, '');
  const isLocal = isLoopbackUrl(baseClean);
  const customHeaders = parseCustomHeaders(provider.customHeadersJson);
  const authType = provider.authType || 'api-key';
  const useProxy = authType === 'oauth2-client-credentials' || (!isLocal && provider.useServerProxy !== false);
  const proxyAuthPayload = buildProxyAuthPayload(provider);
  const directHeaders = buildDirectClientHeaders(provider, customHeaders);

  // 2. OLLAMA (/api/chat NDJSON stream)
  if (provider.kind === 'ollama') {
    const targetUrl = `${baseClean}/api/chat`;
    const messagesPayload = [
      { role: 'system', content: mergedSystem },
      ...history.map((h) => ({
        role: h.role === 'model' ? 'assistant' : 'user',
        content: h.text,
      })),
      {
        role: 'user',
        content: prompt,
        ...(attachments.some((a) => a.mimeType.startsWith('image/'))
          ? {
              images: attachments
                .filter((a) => a.mimeType.startsWith('image/'))
                .map((a) => a.data),
            }
          : {}),
      },
    ];
    const bodyObj = {
      model: provider.model || 'llama3.2',
      messages: messagesPayload,
      stream: true,
    };

    const res = useProxy
      ? await fetch('/api/ai/external-chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...(await getSupabaseAuthHeaders()) },
          signal,
          body: JSON.stringify({
            targetUrl,
            providerKind: 'ollama',
            customHeaders,
            ...proxyAuthPayload,
            payload: bodyObj,
            stream: true,
          }),
        })
      : await fetch(targetUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...directHeaders },
          signal,
          body: JSON.stringify(bodyObj),
        });

    if (!res.ok) {
      const errTxt = await res.text().catch(() => '');
      throw new Error(`Ollama error (HTTP ${res.status}): ${errTxt.slice(0, 260)}`);
    }
    if (!res.body) throw new Error('Ollama returned an empty response stream.');

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let fullText = '';

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        try {
          const parsed = JSON.parse(trimmed);
          const token = parsed?.message?.content || parsed?.response || '';
          if (token) {
            fullText += token;
            callbacks.onChunk(fullText);
          }
          if (parsed?.error) throw new Error(parsed.error);
        } catch (err: any) {
          if (err?.message && !err.message.includes('JSON')) throw err;
        }
      }
    }
    return { fullText, modelUsed: provider.model || 'ollama', sources: [] };
  }

  // 3. ANTHROPIC MESSAGES API
  if (provider.kind === 'anthropic') {
    const targetUrl = `${baseClean}/messages`;
    const bodyObj = {
      model: provider.model || 'claude-3-7-sonnet-latest',
      max_tokens: 4096,
      system: mergedSystem,
      stream: true,
      messages: [
        ...history.map((h) => ({
          role: h.role === 'model' ? 'assistant' : 'user',
          content: h.text,
        })),
        { role: 'user', content: prompt },
      ],
    };

    const res = useProxy
      ? await fetch('/api/ai/external-chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...(await getSupabaseAuthHeaders()) },
          signal,
          body: JSON.stringify({
            targetUrl,
            providerKind: 'anthropic',
            customHeaders,
            ...proxyAuthPayload,
            payload: bodyObj,
            stream: true,
          }),
        })
      : await fetch(targetUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...directHeaders,
          },
          signal,
          body: JSON.stringify(bodyObj),
        });

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err?.error?.message || err?.error || `Anthropic HTTP ${res.status}`);
    }
    if (!res.body) throw new Error('Empty stream from Anthropic.');

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let sseBuffer = '';
    let fullText = '';

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      sseBuffer += decoder.decode(value, { stream: true });
      const blocks = sseBuffer.split('\n\n');
      sseBuffer = blocks.pop() || '';
      for (const block of blocks) {
        const dataLine = block.split('\n').find((l) => l.startsWith('data:'));
        if (!dataLine) continue;
        const jsonStr = dataLine.slice(5).trim();
        if (!jsonStr) continue;
        try {
          const parsed = JSON.parse(jsonStr);
          if (parsed.type === 'content_block_delta' && typeof parsed?.delta?.text === 'string') {
            fullText += parsed.delta.text;
            callbacks.onChunk(fullText);
          } else if (parsed.type === 'error') {
            throw new Error(parsed?.error?.message || 'Anthropic stream failed.');
          }
        } catch (err: any) {
          if (err?.message && !err.message.includes('JSON')) throw err;
        }
      }
    }
    return { fullText, modelUsed: provider.model, sources: [] };
  }

  // 4. OPENAI-COMPATIBLE (Local LM Studio / OpenAI / OpenRouter / Groq / DeepSeek)
  if (provider.kind === 'openai-compatible' || provider.kind === 'local-openai') {
    const targetUrl = baseClean.endsWith('/chat/completions')
      ? baseClean
      : `${baseClean}/chat/completions`;
    const userContent =
      attachments.some((a) => a.mimeType.startsWith('image/'))
        ? [
            { type: 'text', text: prompt },
            ...attachments
              .filter((a) => a.mimeType.startsWith('image/'))
              .map((a) => ({
                type: 'image_url',
                image_url: { url: `data:${a.mimeType};base64,${a.data}` },
              })),
          ]
        : prompt;

    const bodyObj = {
      model: provider.model || 'gpt-4o-mini',
      stream: true,
      messages: [
        { role: 'system', content: mergedSystem },
        ...history.map((h) => ({
          role: h.role === 'model' ? 'assistant' : 'user',
          content: h.text,
        })),
        { role: 'user', content: userContent },
      ],
    };

    const res = useProxy
      ? await fetch('/api/ai/external-chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...(await getSupabaseAuthHeaders()) },
          signal,
          body: JSON.stringify({
            targetUrl,
            providerKind: 'openai-compatible',
            customHeaders,
            ...proxyAuthPayload,
            payload: bodyObj,
            stream: true,
          }),
        })
      : await fetch(targetUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...directHeaders,
          },
          signal,
          body: JSON.stringify(bodyObj),
        });

    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(errData?.error?.message || errData?.error || `API HTTP ${res.status}`);
    }

    const ct = res.headers.get('content-type') || '';
    if (!ct.includes('text/event-stream') || !res.body) {
      const json = await res.json();
      const text = json?.choices?.[0]?.message?.content || '';
      callbacks.onChunk(text);
      return { fullText: text, modelUsed: provider.model, sources: [] };
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let sseBuffer = '';
    let fullText = '';

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      sseBuffer += decoder.decode(value, { stream: true });
      const events = sseBuffer.split('\n');
      sseBuffer = events.pop() || '';
      for (const line of events) {
        const trimmed = line.trim();
        if (!trimmed.startsWith('data:')) continue;
        const payloadStr = trimmed.slice(5).trim();
        if (!payloadStr || payloadStr === '[DONE]') continue;
        try {
          const parsed = JSON.parse(payloadStr);
          const delta = parsed?.choices?.[0]?.delta?.content;
          if (typeof delta === 'string') {
            fullText += delta;
            callbacks.onChunk(fullText);
          }
        } catch {
          // ignore partial json line
        }
      }
    }
    return { fullText, modelUsed: provider.model, sources: [] };
  }

  // 5. CUSTOM CHATBOT / WEBHOOK API
  const promptField = provider.customPromptField?.trim() || 'prompt';
  const payloadObj: Record<string, any> = {
    [promptField]: prompt,
    message: prompt,
    model: provider.model || 'default',
    systemInstruction: mergedSystem,
    workspaceContext: context,
    history: history.map((h) => ({
      role: h.role === 'model' ? 'assistant' : 'user',
      content: h.text,
    })),
  };

  const res = useProxy
    ? await fetch('/api/ai/external-chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(await getSupabaseAuthHeaders()) },
        signal,
        body: JSON.stringify({
          targetUrl: baseClean,
          providerKind: 'custom-webhook',
          customHeaders,
          ...proxyAuthPayload,
          payload: payloadObj,
          stream: false,
        }),
      })
    : await fetch(baseClean, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...directHeaders,
        },
        signal,
        body: JSON.stringify(payloadObj),
      });

  const rawText = await res.text();
  if (!res.ok) {
    throw new Error(`Custom API HTTP ${res.status}: ${rawText.slice(0, 260)}`);
  }

  const extracted = extractCustomWebhookText(rawText, provider.customResponsePath);
  callbacks.onChunk(extracted);
  return { fullText: extracted, modelUsed: provider.name, sources: [] };
}
