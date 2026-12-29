import { fetchPinnedPublicUrl, parsePublicUrl, selectProviderKey } from './publicHttp';
import { GoogleGenAI } from '@google/genai';
import { execFile, spawn } from 'node:child_process';
import type {
  UniversalProviderKind,
  UniversalProviderStatus,
} from '../types/studio';

export interface UnifiedChatTurn {
  role: 'user' | 'assistant' | 'system';
  text: string;
}

export interface UnifiedMultimodalAttachment {
  mimeType: string;
  base64Data: string;
  name: string;
}

export interface UnifiedCompletionRequest {
  providerId: UniversalProviderKind;
  model?: string;
  systemInstruction?: string;
  messages: UnifiedChatTurn[];
  attachments?: UnifiedMultimodalAttachment[];
  jsonSchema?: Record<string, unknown>;
  baseUrl?: string;
  apiKey?: string;
  bridgeUrl?: string;
  bridgeToken?: string;
  signal?: AbortSignal;
  onDelta?: (textDelta: string) => void;
}

export interface UnifiedCompletionResponse {
  providerId: UniversalProviderKind;
  model: string;
  text: string;
  usageLimitHit?: boolean;
}

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

async function checkBinaryExists(cmd: string): Promise<boolean> {
  return new Promise((resolve) => {
    const checker = process.platform === 'win32' ? 'where' : 'which';
    execFile(checker, [cmd], { timeout: 1500 }, (err, stdout) => {
      resolve(!err && Boolean(stdout && stdout.trim().length > 0));
    });
  });
}

async function checkLoopbackHttp(url: string, timeoutMs = 1400): Promise<{ ok: boolean; models: string[] }> {
  try {
    const res = await fetch(url, { method: 'GET', redirect: 'error', signal: AbortSignal.timeout(timeoutMs) });
    if (!res.ok) return { ok: false, models: [] };
    const json: any = await res.json().catch(() => ({}));
    const models: string[] = [];
    if (Array.isArray(json?.models)) {
      for (const m of json.models) {
        const id = typeof m === 'string' ? m : m?.name || m?.id;
        if (id) models.push(String(id));
      }
    } else if (Array.isArray(json?.data)) {
      for (const m of json.data) {
        if (m?.id) models.push(String(m.id));
      }
    }
    return { ok: true, models };
  } catch {
    return { ok: false, models: [] };
  }
}

export async function discoverUniversalProviders(options?: {
  bridgeConnected?: boolean;
  bridgeApps?: string[];
  ollamaBaseUrl?: string;
  localOpenAiBaseUrl?: string;
  hasOpenAiKey?: boolean;
  hasAnthropicKey?: boolean;
}): Promise<UniversalProviderStatus[]> {
  const hasGemini = Boolean((process.env.GEMINI_API_KEY || '').trim());
  const ollamaUrl = process.env.NODE_ENV === 'production' ? '' : assertLoopbackUrl(options?.ollamaBaseUrl || 'http://127.0.0.1:11434');
  const localOpenAiUrl = process.env.NODE_ENV === 'production' ? '' : assertLoopbackUrl(options?.localOpenAiBaseUrl || 'http://127.0.0.1:1234/v1');

  const hosted = process.env.NODE_ENV === 'production';
  const [ollamaCheck, localServerCheck, hasCodexCli, hasClaudeCli] = hosted
    ? [{ ok: false, models: [] as string[] }, { ok: false, models: [] as string[] }, false, false] as const
    : await Promise.all([
    checkLoopbackHttp(`${ollamaUrl}/api/tags`),
    checkLoopbackHttp(`${localOpenAiUrl}/models`),
    checkBinaryExists('codex'),
    checkBinaryExists('claude'),
  ]);

  const bridgeHasCodex = options?.bridgeApps?.includes('codex-cli');
  const bridgeHasClaude = options?.bridgeApps?.includes('claude-code');
  const codexAvailable = hasCodexCli || Boolean(options?.bridgeConnected && bridgeHasCodex);
  const claudeAvailable = hasClaudeCli || Boolean(options?.bridgeConnected && bridgeHasClaude);

  return [
    {
      id: 'gemini',
      name: 'Gemini (Workspace Server)',
      authMode: 'server-env',
      available: hasGemini,
      statusReason: hasGemini
        ? 'Server-side Gemini Interactions API is configured and ready.'
        : 'GEMINI_API_KEY is not configured in server environment.',
      fallbackSuggestion: hasGemini ? undefined : 'Connect local Ollama or enter a user OpenAI/Anthropic API key.',
      models: ['gemini-4-hydrogen', 'gemini-4-neon', 'gemini-4-carbon'],
      defaultModel: 'gemini-4-hydrogen',
      capabilities: {
        streaming: true,
        structuredOutputs: true,
        toolCalling: true,
        multimodalInput: true,
        continuation: true,
        cancellation: true,
        modelSelection: true,
        usageLimitDetection: true,
        subscriptionBacked: false,
      },
    },
    {
      id: 'ollama',
      name: 'Ollama (Local Models)',
      authMode: 'local-loopback',
      available: ollamaCheck.ok,
      statusReason: ollamaCheck.ok
        ? `Connected to Ollama (${ollamaCheck.models.length} model(s) discovered).`
        : 'Local Ollama daemon not reachable on loopback (127.0.0.1:11434).',
      fallbackSuggestion: 'Start Ollama (`ollama serve`) or connect via JottingLabs Local Bridge.',
      models: ollamaCheck.models.length > 0 ? ollamaCheck.models : ['llama3.2', 'qwen2.5-coder:7b'],
      defaultModel: ollamaCheck.models[0] || 'llama3.2',
      capabilities: {
        streaming: true,
        structuredOutputs: true,
        toolCalling: true,
        multimodalInput: true,
        continuation: true,
        cancellation: true,
        modelSelection: true,
        usageLimitDetection: false,
        subscriptionBacked: false,
      },
    },
    {
      id: 'local-openai',
      name: 'MLX / llama.cpp / LM Studio',
      authMode: 'local-loopback',
      available: localServerCheck.ok,
      statusReason: localServerCheck.ok
        ? `Connected to local OpenAI-compatible runtime (${localServerCheck.models.length} model(s)).`
        : 'No local MLX/llama.cpp/LM Studio server detected on 127.0.0.1:1234.',
      fallbackSuggestion: 'Start LM Studio, llama-server, or mlx_lm.server on localhost.',
      models: localServerCheck.models.length > 0 ? localServerCheck.models : ['local-model'],
      defaultModel: localServerCheck.models[0] || 'local-model',
      capabilities: {
        streaming: true,
        structuredOutputs: true,
        toolCalling: true,
        multimodalInput: true,
        continuation: true,
        cancellation: true,
        modelSelection: true,
        usageLimitDetection: false,
        subscriptionBacked: false,
      },
    },
    {
      id: 'chatgpt-codex',
      name: 'ChatGPT via Official Codex CLI',
      authMode: 'local-cli-subscription',
      available: codexAvailable,
      statusReason: codexAvailable
        ? 'Official OpenAI Codex CLI detected (uses your authenticated Codex subscription session).'
        : 'Codex CLI is not installed on this runtime. Browser-only cloud tabs cannot reuse ChatGPT web cookies.',
      fallbackSuggestion: 'Install `@openai/codex` and pair JottingLabs Local Bridge, or connect an official OpenAI API key.',
      models: ['codex-default', 'gpt-5-codex'],
      defaultModel: 'codex-default',
      capabilities: {
        streaming: true,
        structuredOutputs: true,
        toolCalling: true,
        multimodalInput: true,
        continuation: true,
        cancellation: true,
        modelSelection: true,
        usageLimitDetection: true,
        subscriptionBacked: true,
      },
    },
    {
      id: 'claude-code',
      name: 'Claude via Official Claude Code CLI',
      authMode: 'local-cli-subscription',
      available: claudeAvailable,
      statusReason: claudeAvailable
        ? 'Official Claude Code CLI detected (uses your authenticated Claude subscription session).'
        : 'Claude Code CLI (`claude`) is not installed on this runtime. Browser tabs cannot access claude.ai web sessions.',
      fallbackSuggestion: 'Install Claude Code CLI locally with JottingLabs Local Bridge, or connect an official Anthropic API key.',
      models: ['claude-sonnet', 'claude-opus'],
      defaultModel: 'claude-sonnet',
      capabilities: {
        streaming: true,
        structuredOutputs: true,
        toolCalling: true,
        multimodalInput: true,
        continuation: true,
        cancellation: true,
        modelSelection: true,
        usageLimitDetection: true,
        subscriptionBacked: true,
      },
    },
    {
      id: 'openai-api',
      name: 'OpenAI Official API (ChatGPT)',
      authMode: 'user-api-key',
      available: Boolean((process.env.OPENAI_API_KEY || '').trim() || options?.hasOpenAiKey),
      statusReason: (process.env.OPENAI_API_KEY || '').trim()
        ? 'Server OPENAI_API_KEY configured, or supply user key per request.'
        : options?.hasOpenAiKey
        ? 'Connected via your session OpenAI API key.'
        : 'Supply your own OpenAI API key in Accounts / Provider Settings to use ChatGPT API.',
      models: ['gpt-4o', 'gpt-4o-mini', 'o3-mini'],
      defaultModel: 'gpt-4o-mini',
      capabilities: {
        streaming: true,
        structuredOutputs: true,
        toolCalling: true,
        multimodalInput: true,
        continuation: true,
        cancellation: true,
        modelSelection: true,
        usageLimitDetection: true,
        subscriptionBacked: false,
      },
    },
    {
      id: 'anthropic-api',
      name: 'Anthropic Official API (Claude)',
      authMode: 'user-api-key',
      available: Boolean((process.env.ANTHROPIC_API_KEY || '').trim() || options?.hasAnthropicKey),
      statusReason: (process.env.ANTHROPIC_API_KEY || '').trim()
        ? 'Server ANTHROPIC_API_KEY configured, or supply user key per request.'
        : options?.hasAnthropicKey
        ? 'Connected via your session Anthropic API key.'
        : 'Supply your own Anthropic API key in Accounts / Provider Settings to use Claude API.',
      models: ['claude-3-7-sonnet-latest', 'claude-3-5-haiku-latest'],
      defaultModel: 'claude-3-7-sonnet-latest',
      capabilities: {
        streaming: true,
        structuredOutputs: true,
        toolCalling: true,
        multimodalInput: true,
        continuation: true,
        cancellation: true,
        modelSelection: true,
        usageLimitDetection: true,
        subscriptionBacked: false,
      },
    },
  ];
}

// Keep context bounded to ~18,000 chars across turns
export function pruneConversationToBudget(
  messages: UnifiedChatTurn[],
  maxTotalChars = 18000
): UnifiedChatTurn[] {
  const result: UnifiedChatTurn[] = [];
  let used = 0;
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    const len = m.text.length;
    if (used + len > maxTotalChars && result.length > 0) break;
    result.unshift(m);
    used += len;
  }
  return result;
}

async function assertSafeRemoteProviderUrl(rawUrl: string): Promise<string> {
  const url = parsePublicUrl(rawUrl);
  if (url.search) throw new Error('Provider base URL must not contain query parameters.');
  return url.toString();
}

function assertLoopbackUrl(rawUrl: string): string {
  const parsed = new URL(rawUrl);
  const host = parsed.hostname.toLowerCase();
  if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password || parsed.search || parsed.hash || (host !== '127.0.0.1' && host !== 'localhost')) {
    throw new Error('Local provider must bind to localhost or 127.0.0.1.');
  }
  return parsed.toString().replace(/\/+$/, '');
}

export async function runUniversalCompletion(
  req: UnifiedCompletionRequest
): Promise<UnifiedCompletionResponse> {
  if (process.env.NODE_ENV === 'production' && ['ollama', 'local-openai', 'chatgpt-codex', 'claude-code'].includes(req.providerId)) {
    throw new Error('Local providers must run on the user’s device; the hosted server does not execute local CLIs or call loopback services.');
  }
  const pruned = pruneConversationToBudget(req.messages);

  // 1. Google Gemini via modern @google/genai Interactions API
  if (req.providerId === 'gemini') {
    const ai = getGeminiClient();
    if (!ai) {
      throw new Error('GEMINI_API_KEY is not configured on the server.');
    }
    const model = req.model || 'gemini-4-hydrogen';

    // Build interaction input (string or typed content blocks for multimodal / history)
    const lastUser = pruned[pruned.length - 1];
    const priorHistoryText =
      pruned.length > 1
        ? pruned
            .slice(0, -1)
            .map((m) => `${m.role === 'user' ? 'User' : 'Assistant'}: ${m.text}`)
            .join('\n\n') + '\n\n'
        : '';

    const combinedText = `${priorHistoryText}${lastUser?.text || ''}`.trim();
    const inputPayload: any =
      req.attachments && req.attachments.length > 0
        ? [
            ...req.attachments.map((att) => ({
              type: att.mimeType.startsWith('image/') ? 'image' : 'document',
              mime_type: att.mimeType,
              data: att.base64Data.includes(',') ? att.base64Data.split(',')[1] : att.base64Data,
            })),
            { type: 'text', text: combinedText },
          ]
        : combinedText;

    const createParams: Record<string, unknown> = {
      model,
      input: inputPayload,
      store: false,
      ...(req.systemInstruction ? { system_instruction: req.systemInstruction } : {}),
      ...(req.jsonSchema
        ? {
            response_format: {
              type: 'text',
              mime_type: 'application/json',
              schema: req.jsonSchema,
            },
          }
        : {}),
    };

    try {
      if (req.onDelta && !req.jsonSchema) {
        const stream: any = await ai.interactions.create({
          ...(createParams as any),
          stream: true,
        });
        let fullText = '';
        for await (const event of stream) {
          if (req.signal?.aborted) {
            throw new Error('Generation cancelled by user.');
          }
          if (
            event?.event_type === 'step.delta' &&
            event?.delta?.type === 'text' &&
            typeof event?.delta?.text === 'string'
          ) {
            fullText += event.delta.text;
            req.onDelta(event.delta.text);
          }
        }
        return { providerId: 'gemini', model, text: fullText };
      }

      const interaction: any = await ai.interactions.create(createParams as any);
      const text = (interaction?.output_text || '').trim();
      if (req.onDelta && text) req.onDelta(text);
      return { providerId: 'gemini', model, text };
    } catch (err: any) {
      const msg = err?.message || String(err);
      const is429 = /429|RESOURCE_EXHAUSTED|quota|rate limit/i.test(msg);
      const wrapped: any = new Error(
        is429
          ? 'Gemini rate/quota limit reached (429). Retry shortly or switch to a local Ollama/subscription CLI provider.'
          : `Gemini provider error: ${msg}`
      );
      wrapped.usageLimitHit = is429;
      throw wrapped;
    }
  }

  // 2. Local Ollama (loopback HTTP)
  if (req.providerId === 'ollama') {
    const base = assertLoopbackUrl(req.baseUrl || 'http://127.0.0.1:11434');
    const model = req.model || 'llama3.2';
    const messagesPayload: any[] = [];
    if (req.systemInstruction) {
      messagesPayload.push({ role: 'system', content: req.systemInstruction });
    }
    for (let i = 0; i < pruned.length; i++) {
      const turn = pruned[i];
      const msgObj: any = { role: turn.role, content: turn.text };
      if (i === pruned.length - 1 && turn.role === 'user' && req.attachments?.length) {
        const images = req.attachments
          .filter((a) => a.mimeType.startsWith('image/'))
          .map((a) => (a.base64Data.includes(',') ? a.base64Data.split(',')[1] : a.base64Data));
        if (images.length > 0) msgObj.images = images;
      }
      messagesPayload.push(msgObj);
    }

    const res = await fetch(`${base}/api/chat`, {
      redirect: 'error',
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model,
        messages: messagesPayload,
        stream: Boolean(req.onDelta && !req.jsonSchema),
        ...(req.jsonSchema ? { format: req.jsonSchema } : {}),
      }),
      signal: req.signal,
    });
    if (!res.ok) {
      throw new Error(`Ollama returned HTTP ${res.status}: ${(await res.text()).slice(0, 240)}`);
    }

    if (req.onDelta && !req.jsonSchema && res.body) {
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = '';
      let full = '';
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        const lines = buf.split('\n');
        buf = lines.pop() || '';
        for (const line of lines) {
          if (!line.trim()) continue;
          try {
            const parsed = JSON.parse(line);
            const delta = parsed?.message?.content;
            if (typeof delta === 'string' && delta.length > 0) {
              full += delta;
              req.onDelta(delta);
            }
          } catch {}
        }
      }
      return { providerId: 'ollama', model, text: full };
    }

    const data: any = await res.json();
    const text = String(data?.message?.content || '');
    if (req.onDelta && text) req.onDelta(text);
    return { providerId: 'ollama', model, text };
  }

  // 3. Official Subscription-Backed CLI Providers (Codex / Claude Code)
  if (req.providerId === 'chatgpt-codex' || req.providerId === 'claude-code') {
    const cliName = req.providerId === 'chatgpt-codex' ? 'codex' : 'claude';
    const promptText = [
      req.systemInstruction ? `System Instructions:\n${req.systemInstruction}\n` : '',
      ...pruned.map((m) => `${m.role.toUpperCase()}: ${m.text}`),
    ]
      .filter(Boolean)
      .join('\n\n');
    const resolvedModel = req.model || (cliName === 'codex' ? 'codex-default' : 'claude-sonnet');

    // Route through paired JottingLabs Local Bridge if available (allows cloud tabs to drive user's local subscription CLI)
    if (req.bridgeUrl && req.bridgeToken) {
      const bridgeBase = assertLoopbackUrl(req.bridgeUrl);
      const bridgeRes = await fetch(`${bridgeBase}/bridge/harness/run`, {
        redirect: 'error',
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${req.bridgeToken}`,
        },
        body: JSON.stringify({
          providerId: req.providerId,
          prompt: promptText,
          model: resolvedModel,
        }),
        signal: req.signal,
      });

      if (!bridgeRes.ok || !bridgeRes.body) {
        const errJson: any = await bridgeRes.json().catch(() => ({}));
        throw new Error(errJson?.error || `Local Bridge ${cliName} harness returned HTTP ${bridgeRes.status}`);
      }

      const reader = bridgeRes.body.getReader();
      const dec = new TextDecoder();
      let buf = '';
      let acc = '';
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        const blocks = buf.split('\n\n');
        buf = blocks.pop() || '';
        for (const blk of blocks) {
          const lines = blk.split('\n');
          const evt = lines.find((l) => l.startsWith('event:'))?.slice(6).trim() || 'message';
          const dataStr = lines.find((l) => l.startsWith('data:'))?.slice(5).trim() || '{}';
          try {
            const parsed = JSON.parse(dataStr);
            if (evt === 'delta' && typeof parsed.delta === 'string') {
              acc += parsed.delta;
              req.onDelta?.(parsed.delta);
            } else if (evt === 'error') {
              throw new Error(String(parsed.error || `${cliName} CLI error`));
            } else if (evt === 'done' && typeof parsed.text === 'string') {
              acc = parsed.text || acc;
            }
          } catch (innerErr: any) {
            if (innerErr?.message && evt === 'error') throw innerErr;
          }
        }
      }
      return { providerId: req.providerId, model: resolvedModel, text: acc.trim() };
    }

    const exists = await checkBinaryExists(cliName);
    if (!exists) {
      throw new Error(
        `${cliName} CLI is not installed on this host. Pair JottingLabs Local Bridge on your machine with ${cliName} signed in, or select Gemini / Ollama / OpenAI / Anthropic API.`
      );
    }

    const safeModel = req.model && /^[a-zA-Z0-9._:-]{1,64}$/.test(req.model) ? req.model : '';
    const isAlias =
      !safeModel ||
      safeModel === 'default' ||
      safeModel === 'codex-default' ||
      safeModel === 'claude-sonnet' ||
      safeModel === 'claude-opus';

    const args =
      cliName === 'claude'
        ? ['-p', promptText, '--output-format', 'text', ...(!isAlias ? ['--model', safeModel] : [])]
        : ['exec', ...(!isAlias ? ['--model', safeModel] : []), promptText];

    const out = await new Promise<string>((resolve, reject) => {
      const child = spawn(cliName, args, { shell: false, stdio: ['ignore', 'pipe', 'pipe'] });
      let stdoutAcc = '';
      let stderrAcc = '';
      const timer = setTimeout(() => {
        child.kill('SIGTERM');
        reject(new Error(`${cliName} CLI timed out after 120s.`));
      }, 120000);

      if (req.signal) {
        req.signal.addEventListener(
          'abort',
          () => {
            clearTimeout(timer);
            child.kill('SIGTERM');
            reject(new Error(`${cliName} CLI cancelled.`));
          },
          { once: true }
        );
      }

      child.stdout?.on('data', (chunk: Buffer) => {
        const piece = chunk.toString('utf8');
        if (piece) {
          stdoutAcc += piece;
          req.onDelta?.(piece);
        }
      });
      child.stderr?.on('data', (chunk: Buffer) => {
        stderrAcc += chunk.toString('utf8');
      });
      child.on('error', (err) => {
        clearTimeout(timer);
        reject(new Error(`${cliName} CLI error: ${err.message}`));
      });
      child.on('close', (code) => {
        clearTimeout(timer);
        if (code !== 0) {
          reject(new Error(`${cliName} CLI failed (${code}): ${(stderrAcc || stdoutAcc).trim().slice(0, 300)}`));
        } else {
          resolve(stdoutAcc.trim());
        }
      });
    });

    return {
      providerId: req.providerId,
      model: resolvedModel,
      text: out,
    };
  }

  // 4. OpenAI-Compatible (Local LM Studio/llama.cpp OR Official HTTPS OpenAI API)
  if (req.providerId === 'local-openai' || req.providerId === 'openai-api') {
    const base =
      req.providerId === 'local-openai'
        ? assertLoopbackUrl(req.baseUrl || 'http://127.0.0.1:1234/v1')
        : (await assertSafeRemoteProviderUrl(req.baseUrl || 'https://api.openai.com/v1')).replace(/\/+$/, '');
    const key = req.providerId === 'local-openai' ? (req.apiKey || '').trim() : selectProviderKey(base, 'https://api.openai.com', req.apiKey, process.env.OPENAI_API_KEY);
    if (req.providerId === 'openai-api' && !key) {
      throw new Error('OpenAI API key is required for direct OpenAI API requests.');
    }
    const model = req.model || (req.providerId === 'local-openai' ? 'local-model' : 'gpt-4o-mini');
    const fetchProvider = req.providerId === 'local-openai' ? fetch : fetchPinnedPublicUrl;
    const res = await fetchProvider(`${base}/chat/completions`, {
      redirect: 'error',
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(key ? { Authorization: `Bearer ${key}` } : {}),
      },
      body: JSON.stringify({
        model,
        messages: [
          ...(req.systemInstruction ? [{ role: 'system', content: req.systemInstruction }] : []),
          ...pruned.map((m) => ({ role: m.role, content: m.text })),
        ],
        stream: Boolean(req.onDelta),
      }),
      signal: req.signal,
    });
    if (res.status === 429) {
      await res.body?.cancel().catch(() => {});
      const e: any = new Error('Provider rate/usage limit reached (HTTP 429).');
      e.usageLimitHit = true;
      throw e;
    }
    if (!res.ok) {
      await res.body?.cancel().catch(() => {});
      throw new Error(`Provider returned HTTP ${res.status}.`);
    }
    if (req.onDelta && res.body) {
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = '';
      let full = '';
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        for (const line of buf.split('\n')) {
          const trimmed = line.trim();
          if (!trimmed.startsWith('data:') || trimmed === 'data: [DONE]') continue;
          try {
            const parsed = JSON.parse(trimmed.slice(5).trim());
            const delta = parsed?.choices?.[0]?.delta?.content;
            if (typeof delta === 'string') {
              full += delta;
              req.onDelta(delta);
            }
          } catch {}
        }
        const lastNl = buf.lastIndexOf('\n');
        buf = lastNl >= 0 ? buf.slice(lastNl + 1) : '';
      }
      return { providerId: req.providerId, model, text: full };
    }
    const json: any = await res.json();
    const text = String(json?.choices?.[0]?.message?.content || '');
    if (req.onDelta && text) req.onDelta(text);
    return { providerId: req.providerId, model, text };
  }

  // 5. Official Anthropic API (with real SSE streaming)
  const anthropicUrl = (await assertSafeRemoteProviderUrl(req.baseUrl || 'https://api.anthropic.com/v1')).replace(/\/+$/, '');
  const anthropicKey = selectProviderKey(anthropicUrl, 'https://api.anthropic.com', req.apiKey, process.env.ANTHROPIC_API_KEY);
  if (!anthropicKey) {
    throw new Error('Anthropic API key is required for direct Anthropic API requests.');
  }
  const anthropicModel = req.model || 'claude-3-7-sonnet-latest';
  const wantStream = Boolean(req.onDelta && !req.jsonSchema);
  const antRes = await fetchPinnedPublicUrl(`${anthropicUrl}/messages`, {
    redirect: 'error',
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': anthropicKey,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model: anthropicModel,
      max_tokens: 4096,
      stream: wantStream,
      ...(req.systemInstruction ? { system: req.systemInstruction } : {}),
      messages: pruned
        .filter((m) => m.role !== 'system')
        .map((m) => ({ role: m.role, content: m.text })),
    }),
    signal: req.signal,
  });
  if (antRes.status === 429) {
    await antRes.body?.cancel().catch(() => {});
    const e: any = new Error('Anthropic usage/rate limit reached (HTTP 429).');
    e.usageLimitHit = true;
    throw e;
  }
  if (!antRes.ok) {
    await antRes.body?.cancel().catch(() => {});
    throw new Error(`Anthropic returned HTTP ${antRes.status}.`);
  }
  if (wantStream && antRes.body) {
    const reader = antRes.body.getReader();
    const dec = new TextDecoder();
    let buf = '';
    let full = '';
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      const lines = buf.split('\n');
      buf = lines.pop() || '';
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed.startsWith('data:')) continue;
        const jsonStr = trimmed.slice(5).trim();
        if (!jsonStr || jsonStr === '[DONE]') continue;
        try {
          const ev = JSON.parse(jsonStr);
          if (ev?.type === 'content_block_delta' && ev?.delta?.type === 'text_delta' && typeof ev.delta.text === 'string') {
            full += ev.delta.text;
            req.onDelta?.(ev.delta.text);
          }
        } catch {}
      }
    }
    return { providerId: 'anthropic-api', model: anthropicModel, text: full };
  }
  const antJson: any = await antRes.json();
  const antText = Array.isArray(antJson?.content)
    ? antJson.content.map((c: any) => (c?.type === 'text' ? c.text : '')).join('')
    : '';
  if (req.onDelta && antText) req.onDelta(antText);
  return { providerId: 'anthropic-api', model: anthropicModel, text: antText };
}
