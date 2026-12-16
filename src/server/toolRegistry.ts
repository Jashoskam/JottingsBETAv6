import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import net from 'node:net';
import dns from 'node:dns/promises';
import { execFile } from 'node:child_process';
import { GoogleGenAI } from '@google/genai';
import type {
  BrandKitConfig,
  McpServerConfig,
  PermissionAuditEntry,
  PermissionCapability,
  RiskClassification,
  StudioArtifact,
  StudioCanvasNode,
  ToolDescriptor,
} from '../types/studio';
import { validateProjectAgainstBrandKit } from '../lib/agent/brandValidator';
import { runUniversalCompletion, type UnifiedCompletionRequest } from './providerLayer';

const AGENT_STORE_DIR = path.join(process.cwd(), '.jottinglabs-agent');
const MCP_CONFIG_FILE = path.join(AGENT_STORE_DIR, 'mcp-servers.json');
const AUDIT_LOG_FILE = path.join(AGENT_STORE_DIR, 'audit.jsonl');

function ensureAgentStoreDir() {
  fs.mkdirSync(AGENT_STORE_DIR, { recursive: true });
}

export function appendToolAuditLog(entry: Omit<PermissionAuditEntry, 'id' | 'timestamp'>): PermissionAuditEntry {
  ensureAgentStoreDir();
  const full: PermissionAuditEntry = {
    id: `audit-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
    timestamp: new Date().toISOString(),
    ...entry,
  };
  try {
    fs.appendFileSync(AUDIT_LOG_FILE, JSON.stringify(full) + '\n', 'utf8');
  } catch {
    // non-fatal disk log error
  }
  return full;
}

export function readRecentToolAuditLogs(limit = 100): PermissionAuditEntry[] {
  try {
    if (!fs.existsSync(AUDIT_LOG_FILE)) return [];
    const lines = fs
      .readFileSync(AUDIT_LOG_FILE, 'utf8')
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    return lines
      .slice(-Math.max(1, Math.min(500, limit)))
      .reverse()
      .map((l) => JSON.parse(l) as PermissionAuditEntry);
  } catch {
    return [];
  }
}

export function wrapUntrustedToolOutput(toolId: string, raw: unknown): string {
  const serialized = typeof raw === 'string' ? raw : JSON.stringify(raw, null, 2);
  // Neutralize prompt-injection control sequences inside external/untrusted outputs
  const sanitized = serialized
    .replace(/<\/untrusted_tool_output>/gi, '&lt;/untrusted_tool_output&gt;')
    .replace(/\b(ignore previous instructions|system prompt:|developer instruction:)/gi, '[filtered-directive]');
  return `<untrusted_tool_output tool="${toolId}" trust="external_data_only">\n${sanitized.slice(0, 12000)}\n</untrusted_tool_output>`;
}

// ============================================================================
// Registered MCP Servers
// ============================================================================

let mcpServersCache: McpServerConfig[] | null = null;

export function loadMcpServers(): McpServerConfig[] {
  if (mcpServersCache) return mcpServersCache;
  ensureAgentStoreDir();
  try {
    if (fs.existsSync(MCP_CONFIG_FILE)) {
      const raw = JSON.parse(fs.readFileSync(MCP_CONFIG_FILE, 'utf8'));
      if (Array.isArray(raw)) {
        mcpServersCache = raw;
        return mcpServersCache;
      }
    }
  } catch {}
  mcpServersCache = [];
  return mcpServersCache;
}

function saveMcpServers(list: McpServerConfig[]): void {
  ensureAgentStoreDir();
  mcpServersCache = list;
  fs.writeFileSync(MCP_CONFIG_FILE, JSON.stringify(list, null, 2), 'utf8');
}

function isBlockedPrivateIp(ip: string): boolean {
  const clean = ip.split('%')[0].toLowerCase();
  if (clean === '::1' || clean === '::') return true;
  if (net.isIPv4(clean)) {
    const [a, b] = clean.split('.').map(Number);
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a >= 224) return true;
  }
  return false;
}

async function validateSafeMcpHttpEndpoint(rawUrl: string): Promise<string> {
  const parsed = new URL(rawUrl);
  if (parsed.protocol !== 'https:') {
    throw new Error('Remote MCP HTTP servers must use HTTPS.');
  }
  const host = parsed.hostname.toLowerCase();
  if (host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) {
    throw new Error('Use Local Bridge stdio transport for local MCP processes.');
  }
  if (net.isIP(host)) {
    if (isBlockedPrivateIp(host)) throw new Error('Private IP blocked for MCP endpoint.');
  } else {
    const addrs = await dns.lookup(host, { all: true });
    for (const a of addrs) {
      if (isBlockedPrivateIp(a.address)) throw new Error('Private DNS target blocked for MCP endpoint.');
    }
  }
  return parsed.toString();
}

const mcpDiscoveredToolsMap = new Map<string, ToolDescriptor[]>();

export async function registerAndDiscoverMcpServer(input: {
  name: string;
  transport: 'http' | 'stdio';
  endpointOrCommand: string;
  args?: string[];
  bridgeUrl?: string;
  bridgeToken?: string;
}): Promise<McpServerConfig> {
  const servers = loadMcpServers();
  const id = `mcp-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
  const server: McpServerConfig = {
    id,
    name: input.name.trim().slice(0, 80),
    transport: input.transport,
    endpointOrCommand: input.endpointOrCommand.trim(),
    args: Array.isArray(input.args) ? input.args.slice(0, 20) : [],
    status: 'disconnected',
    discoveredTools: [],
    lastCheckedAt: new Date().toISOString(),
  };

  if (server.transport === 'http') {
    try {
      const safeUrl = await validateSafeMcpHttpEndpoint(server.endpointOrCommand);
      const rpcRes = await fetch(safeUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} }),
        signal: AbortSignal.timeout(8000),
      });
      if (!rpcRes.ok) {
        server.status = 'error';
        server.error = `HTTP ${rpcRes.status} from MCP server`;
      } else {
        const json: any = await rpcRes.json().catch(() => ({}));
        const toolsList = Array.isArray(json?.result?.tools) ? json.result.tools : [];
        const descriptors: ToolDescriptor[] = toolsList.map((t: any) => ({
          id: `mcp.${server.id}.${String(t.name || 'tool')}`,
          name: String(t.name || 'MCP Tool'),
          description: String(t.description || `Tool provided by MCP server ${server.name}`),
          category: 'mcp',
          inputSchema: (t.inputSchema && typeof t.inputSchema === 'object' ? t.inputSchema : { type: 'object' }),
          outputSchema: { type: 'object' },
          requiredPermissions: ['network', 'execute'],
          supportedOS: ['web', 'darwin', 'win32', 'linux'],
          appDependencies: [server.name],
          timeoutMs: 30000,
          riskLevel: 'moderate',
          availability: 'available',
          source: 'mcp',
          mcpServerId: server.id,
        }));
        mcpDiscoveredToolsMap.set(server.id, descriptors);
        server.discoveredTools = descriptors.map((d) => d.id);
        server.status = 'connected';
      }
    } catch (err: any) {
      server.status = 'error';
      server.error = err?.message || 'Failed to connect to MCP HTTP endpoint.';
    }
  } else {
    // stdio MCP servers run safely through the authenticated Local Bridge
    if (!input.bridgeUrl || !input.bridgeToken) {
      server.status = 'bridge_required';
      server.error = 'Local stdio MCP servers require an active paired JottingLabs Local Bridge.';
    } else {
      try {
        const res = await callLocalBridge(input.bridgeUrl, input.bridgeToken, '/bridge/mcp/discover', {
          command: server.endpointOrCommand,
          args: server.args || [],
        });
        const list = Array.isArray(res?.tools) ? res.tools : [];
        const descriptors: ToolDescriptor[] = list.map((t: any) => ({
          id: `mcp.${server.id}.${String(t.name || 'tool')}`,
          name: String(t.name || 'MCP Tool'),
          description: String(t.description || `Local MCP tool from ${server.name}`),
          category: 'mcp',
          inputSchema: (t.inputSchema && typeof t.inputSchema === 'object' ? t.inputSchema : { type: 'object' }),
          outputSchema: { type: 'object' },
          requiredPermissions: ['execute'],
          supportedOS: ['darwin', 'win32', 'linux'],
          appDependencies: [server.name],
          timeoutMs: 45000,
          riskLevel: 'privileged',
          availability: 'available',
          source: 'mcp',
          mcpServerId: server.id,
        }));
        mcpDiscoveredToolsMap.set(server.id, descriptors);
        server.discoveredTools = descriptors.map((d) => d.id);
        server.status = 'connected';
      } catch (err: any) {
        server.status = 'error';
        server.error = err?.message || 'Failed to query stdio MCP server via Local Bridge.';
      }
    }
  }

  saveMcpServers([...servers, server]);
  return server;
}

export function deleteMcpServer(serverId: string): boolean {
  const servers = loadMcpServers();
  const next = servers.filter((s) => s.id !== serverId);
  if (next.length === servers.length) return false;
  mcpDiscoveredToolsMap.delete(serverId);
  saveMcpServers(next);
  return true;
}

// ============================================================================
// Bridge Helper (Loopback-Constrained)
// ============================================================================

export function assertSafeLoopbackBridgeUrl(rawUrl: string): string {
  const parsed = new URL(rawUrl.trim());
  const host = parsed.hostname.toLowerCase();
  if ((parsed.protocol !== 'http:' && parsed.protocol !== 'https:') || (host !== '127.0.0.1' && host !== 'localhost')) {
    throw new Error('Local Bridge URL must target 127.0.0.1 or localhost.');
  }
  return parsed.toString().replace(/\/+$/, '');
}

export async function callLocalBridge(
  bridgeUrl: string,
  bridgeToken: string,
  routePath: string,
  body?: Record<string, unknown>,
  timeoutMs = 30000
): Promise<any> {
  const base = assertSafeLoopbackBridgeUrl(bridgeUrl);
  const res = await fetch(`${base}${routePath}`, {
    method: body ? 'POST' : 'GET',
    headers: {
      'Content-Type': 'application/json',
      'X-JottingLabs-Bridge-Token': bridgeToken,
      Authorization: `Bearer ${bridgeToken}`,
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const json: any = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(json?.error || `Local Bridge returned HTTP ${res.status}`);
  }
  return json;
}

// ============================================================================
// Core Tool Catalog + Dynamic Discovery
// ============================================================================

export function listAllRegisteredTools(options?: {
  bridgeConnected?: boolean;
  bridgeApps?: string[];
  hasGeminiKey?: boolean;
  hasFfmpeg?: boolean;
}): ToolDescriptor[] {
  const bridgeReady = Boolean(options?.bridgeConnected);
  const installedSet = new Set((options?.bridgeApps || []).map((s) => s.toLowerCase()));
  const hasGemini = options?.hasGeminiKey ?? Boolean((process.env.GEMINI_API_KEY || '').trim());

  const builtinTools: ToolDescriptor[] = [
    {
      id: 'workspace.inspect_project',
      name: 'Inspect Project & Selection Context',
      description: 'Reads selected canvas objects, annotations, artifacts, brand kit rules, and relevant memories.',
      category: 'workspace',
      inputSchema: { type: 'object', properties: { includeMemories: { type: 'boolean' } } },
      outputSchema: { type: 'object' },
      requiredPermissions: ['read'],
      supportedOS: ['web', 'darwin', 'win32', 'linux'],
      appDependencies: [],
      timeoutMs: 8000,
      riskLevel: 'safe',
      availability: 'available',
      source: 'native',
    },
    {
      id: 'workspace.create_artifact',
      name: 'Generate & Stage Editable Canvas Artifact',
      description: 'Generates editable code, SVG, HTML prototype, document, slide deck, or structured specification directly onto the project board.',
      category: 'workspace',
      inputSchema: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          artifactKind: { type: 'string' },
          prompt: { type: 'string' },
        },
        required: ['title', 'prompt'],
      },
      outputSchema: { type: 'object' },
      requiredPermissions: ['write'],
      supportedOS: ['web', 'darwin', 'win32', 'linux'],
      appDependencies: [],
      timeoutMs: 60000,
      riskLevel: 'safe',
      availability: 'available',
      source: 'native',
    },
    {
      id: 'workspace.validate_brand',
      name: 'Validate Brand Compliance',
      description: 'Runs deterministic color, typography, naming, dimension, and restricted element validation against the active Brand Kit.',
      category: 'workspace',
      inputSchema: { type: 'object', properties: {} },
      outputSchema: { type: 'object' },
      requiredPermissions: ['read'],
      supportedOS: ['web', 'darwin', 'win32', 'linux'],
      appDependencies: [],
      timeoutMs: 8000,
      riskLevel: 'safe',
      availability: 'available',
      source: 'native',
    },
    {
      id: 'media.generate_image',
      name: 'Generate Studio Image (Gemini Image)',
      description: 'Creates high-resolution raster visual assets via @google/genai gemini-3.1-flash-lite-image with explicit cost/credit check.',
      category: 'media',
      inputSchema: {
        type: 'object',
        properties: {
          prompt: { type: 'string' },
          aspectRatio: { type: 'string' },
        },
        required: ['prompt'],
      },
      outputSchema: { type: 'object' },
      requiredPermissions: ['network', 'write'],
      supportedOS: ['web', 'darwin', 'win32', 'linux'],
      appDependencies: [],
      timeoutMs: 90000,
      riskLevel: 'moderate',
      availability: hasGemini ? 'available' : 'auth_required',
      unavailableReason: hasGemini ? undefined : 'Server GEMINI_API_KEY required for image generation.',
      source: 'native',
    },
    {
      id: 'media.ffmpeg_process',
      name: 'Process Audio/Video Media (FFmpeg)',
      description: 'Inspects duration/streams or extracts preview frames and clips using local FFmpeg.',
      category: 'media',
      inputSchema: { type: 'object', properties: { action: { type: 'string' }, inputPath: { type: 'string' } } },
      outputSchema: { type: 'object' },
      requiredPermissions: ['execute', 'read', 'write'],
      supportedOS: ['darwin', 'win32', 'linux'],
      appDependencies: ['ffmpeg'],
      timeoutMs: 60000,
      riskLevel: 'moderate',
      availability: options?.hasFfmpeg === false ? 'unavailable' : 'available',
      unavailableReason: options?.hasFfmpeg === false ? 'FFmpeg binary not detected on host PATH.' : undefined,
      source: 'native',
    },
    {
      id: 'bridge.discover_apps',
      name: 'Discover Desktop Applications',
      description: 'Queries the paired Local Bridge for installed creative applications and running processes.',
      category: 'bridge',
      inputSchema: { type: 'object', properties: {} },
      outputSchema: { type: 'object' },
      requiredPermissions: ['read', 'app_control'],
      supportedOS: ['darwin', 'win32', 'linux'],
      appDependencies: ['JottingLabs Local Bridge'],
      timeoutMs: 12000,
      riskLevel: 'safe',
      availability: bridgeReady ? 'available' : 'bridge_required',
      unavailableReason: bridgeReady ? undefined : 'Pair and authorize JottingLabs Local Bridge.',
      source: 'bridge',
    },
    {
      id: 'bridge.blender_run',
      name: 'Execute Blender Scene & Render',
      description: 'Runs Blender Python automation via Local Bridge to create meshes/materials/lighting, save .blend, export .glb, and render PNG preview.',
      category: 'creative_app',
      inputSchema: {
        type: 'object',
        properties: {
          sceneName: { type: 'string' },
          pythonScript: { type: 'string' },
          renderPreview: { type: 'boolean' },
          exportGlb: { type: 'boolean' },
        },
        required: ['sceneName'],
      },
      outputSchema: { type: 'object' },
      requiredPermissions: ['execute', 'write', 'app_control'],
      supportedOS: ['darwin', 'win32', 'linux'],
      appDependencies: ['blender'],
      timeoutMs: 120000,
      riskLevel: 'privileged',
      availability: !bridgeReady
        ? 'bridge_required'
        : installedSet.has('blender')
        ? 'available'
        : 'unavailable',
      unavailableReason: !bridgeReady
        ? 'Local Bridge must be paired to run Blender.'
        : !installedSet.has('blender')
        ? 'Blender is not installed on the connected desktop.'
        : undefined,
      source: 'adapter',
    },
    {
      id: 'bridge.open_native_file',
      name: 'Open File in Native Application',
      description: 'Opens a project artifact (.blend, .psd, .ai, .fig, etc.) in its associated desktop application.',
      category: 'bridge',
      inputSchema: { type: 'object', properties: { filePath: { type: 'string' } }, required: ['filePath'] },
      outputSchema: { type: 'object' },
      requiredPermissions: ['app_control', 'read'],
      supportedOS: ['darwin', 'win32', 'linux'],
      appDependencies: ['JottingLabs Local Bridge'],
      timeoutMs: 10000,
      riskLevel: 'privileged',
      availability: bridgeReady ? 'available' : 'bridge_required',
      unavailableReason: bridgeReady ? undefined : 'Local Bridge required to launch desktop files.',
      source: 'bridge',
    },
    {
      id: 'bridge.computer_use',
      name: 'Desktop Accessibility & Screen Inspection',
      description: 'Inspects active application windows, accessibility tree, and executes user-confirmed UI clicks/keystrokes as fallback.',
      category: 'computer_use',
      inputSchema: {
        type: 'object',
        properties: {
          action: { type: 'string', enum: ['inspect_windows', 'capture_window', 'click', 'type_text', 'shortcut'] },
          appName: { type: 'string' },
          x: { type: 'number' },
          y: { type: 'number' },
          text: { type: 'string' },
        },
        required: ['action'],
      },
      outputSchema: { type: 'object' },
      requiredPermissions: ['app_control', 'read'],
      supportedOS: ['darwin', 'win32', 'linux'],
      appDependencies: ['JottingLabs Local Bridge'],
      timeoutMs: 25000,
      riskLevel: 'privileged',
      availability: bridgeReady ? 'available' : 'bridge_required',
      unavailableReason: bridgeReady ? undefined : 'Requires paired Local Bridge with OS Screen/Accessibility authorization.',
      source: 'bridge',
    },
  ];

  const mcpTools: ToolDescriptor[] = [];
  for (const list of mcpDiscoveredToolsMap.values()) {
    mcpTools.push(...list);
  }

  return [...builtinTools, ...mcpTools];
}

// ============================================================================
// Tool Execution Dispatcher
// ============================================================================

export interface ToolExecutionContext {
  userEmail: string;
  projectId: string;
  providerId: UnifiedCompletionRequest['providerId'];
  model?: string;
  nodes: StudioCanvasNode[];
  artifacts: StudioArtifact[];
  selectedNodeIds: string[];
  brandKit?: BrandKitConfig | null;
  memoriesSummary: string;
  annotationsContext: string;
  bridgeUrl?: string;
  bridgeToken?: string;
  apiKey?: string;
  baseUrl?: string;
  signal?: AbortSignal;
}

export interface ToolExecutionOutcome {
  ok: boolean;
  output: Record<string, unknown>;
  createdArtifacts?: StudioArtifact[];
  createdNodes?: StudioCanvasNode[];
  error?: string;
}

export async function executeRegisteredTool(
  toolId: string,
  inputs: Record<string, unknown>,
  ctx: ToolExecutionContext
): Promise<ToolExecutionOutcome> {
  const actor = ctx.userEmail || 'anonymous';

  if (toolId === 'workspace.inspect_project') {
    const selectedNodes = ctx.nodes.filter((n) => ctx.selectedNodeIds.includes(n.id));
    appendToolAuditLog({
      actor,
      toolId,
      capability: 'read',
      riskLevel: 'safe',
      decision: 'allowed',
      target: ctx.projectId,
      summary: `Inspected ${ctx.nodes.length} board items (${selectedNodes.length} selected) and ${ctx.artifacts.length} artifacts.`,
    });
    return {
      ok: true,
      output: {
        totalNodes: ctx.nodes.length,
        selectedCount: selectedNodes.length,
        selectedTitles: selectedNodes.map((n) => `${n.title} (${n.kind})`),
        artifactCount: ctx.artifacts.length,
        brandKitName: ctx.brandKit?.name || null,
        memoriesSummary: ctx.memoriesSummary,
        annotationsContext: ctx.annotationsContext,
      },
    };
  }

  if (toolId === 'workspace.validate_brand') {
    if (!ctx.brandKit) {
      return {
        ok: true,
        output: {
          skipped: true,
          message: 'No Brand Kit attached to this project. Upload or select a Brand Kit to enforce deterministic compliance checks.',
        },
      };
    }
    const report = validateProjectAgainstBrandKit(ctx.brandKit, ctx.nodes, ctx.artifacts);
    appendToolAuditLog({
      actor,
      toolId,
      capability: 'read',
      riskLevel: 'safe',
      decision: 'allowed',
      target: ctx.brandKit.id,
      summary: `Brand validation score ${report.score}/100 (${report.violations.length} finding(s)).`,
    });
    return {
      ok: true,
      output: {
        brandKitName: report.brandKitName,
        passed: report.passed,
        score: report.score,
        violationCount: report.violations.length,
        violations: report.violations,
      },
    };
  }

  if (toolId === 'workspace.create_artifact') {
    const title = String(inputs.title || 'Generated Studio Artifact').slice(0, 140);
    const kind = String(inputs.artifactKind || 'document');
    const prompt = String(inputs.prompt || `Create ${title} for project ${ctx.projectId}`);
    const now = new Date().toISOString();

    const formatHint =
      kind === 'svg'
        ? 'Output ONLY clean, valid <svg viewBox="0 0 640 400" xmlns="http://www.w3.org/2000/svg">...</svg> vector markup (no markdown fences).'
        : kind === 'html'
        ? 'Output ONLY self-contained HTML + CSS prototype markup (no script tags, no markdown fences).'
        : kind === 'code'
        ? 'Output ONLY clean, well-typed TypeScript/Python source code.'
        : 'Output clean, well-structured Markdown content.';

    const completion = await runUniversalCompletion({
      providerId: ctx.providerId,
      model: ctx.model,
      systemInstruction: `You are JottingLabs Artifact Synthesizer. ${formatHint}\n${ctx.memoriesSummary ? `Relevant project/brand memory:\n${ctx.memoriesSummary}` : ''}`,
      messages: [
        {
          role: 'user',
          text: `${prompt}\n${ctx.annotationsContext ? `\nVisual Annotations Context:\n${ctx.annotationsContext}` : ''}`,
        },
      ],
      bridgeUrl: ctx.bridgeUrl,
      bridgeToken: ctx.bridgeToken,
      apiKey: ctx.apiKey,
      baseUrl: ctx.baseUrl,
      signal: ctx.signal,
    });

    const cleanedContent = completion.text
      .replace(/^```[a-zA-Z]*\n?/i, '')
      .replace(/\n?```$/i, '')
      .trim();

    const artifactId = `art-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
    const resolvedArtifactKind: StudioArtifact['kind'] =
      kind === 'svg'
        ? 'svg'
        : kind === 'html'
        ? 'html'
        : kind === 'code'
        ? 'code'
        : 'document';

    const artifact: StudioArtifact = {
      id: artifactId,
      projectId: ctx.projectId,
      title,
      kind: resolvedArtifactKind,
      sourceApplication: `JottingLabs Agent (${completion.model})`,
      mimeType:
        resolvedArtifactKind === 'svg'
          ? 'image/svg+xml'
          : resolvedArtifactKind === 'html'
          ? 'text/html'
          : resolvedArtifactKind === 'code'
          ? 'text/typescript'
          : 'text/markdown',
      version: 1,
      editableNativeFormat: true,
      content: cleanedContent,
      versions: [
        {
          version: 1,
          createdAt: now,
          createdBy: actor,
          summary: `Initial generation by ${completion.model}`,
          content: cleanedContent,
          byteSize: Buffer.byteLength(cleanedContent, 'utf8'),
        },
      ],
      createdAt: now,
      updatedAt: now,
    };

    const nodeKind: StudioCanvasNode['kind'] =
      resolvedArtifactKind === 'svg'
        ? 'svg'
        : resolvedArtifactKind === 'html'
        ? 'html'
        : resolvedArtifactKind === 'code'
        ? 'code'
        : 'document';

    const colOffset = (ctx.nodes.length % 3) * 380;
    const rowOffset = Math.floor(ctx.nodes.length / 3) * 320;
    const node: StudioCanvasNode = {
      id: `node-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
      projectId: ctx.projectId,
      kind: nodeKind,
      title,
      x: 120 + colOffset,
      y: 120 + rowOffset,
      width: 360,
      height: 280,
      zIndex: ctx.nodes.length + 10,
      artifactId,
      sourceApplication: artifact.sourceApplication,
      mimeType: artifact.mimeType,
      editableNative: true,
      content: cleanedContent,
      createdAt: now,
      updatedAt: now,
    };

    appendToolAuditLog({
      actor,
      toolId,
      capability: 'write',
      riskLevel: 'safe',
      decision: 'allowed',
      target: artifactId,
      summary: `Created ${resolvedArtifactKind} artifact "${title}" (${cleanedContent.length} chars).`,
    });

    return {
      ok: true,
      output: {
        artifactId,
        nodeId: node.id,
        title,
        kind: resolvedArtifactKind,
        byteLength: Buffer.byteLength(cleanedContent, 'utf8'),
      },
      createdArtifacts: [artifact],
      createdNodes: [node],
    };
  }

  if (toolId === 'media.generate_image') {
    const apiKey = (process.env.GEMINI_API_KEY || '').trim();
    if (!apiKey) {
      return {
        ok: false,
        output: {},
        error: 'GEMINI_API_KEY is not configured on the server; cannot generate raster image.',
      };
    }
    const prompt = String(inputs.prompt || '').trim();
    const aspectRatio = String(inputs.aspectRatio || '16:9');
    if (!prompt) {
      return { ok: false, output: {}, error: 'Image prompt is required.' };
    }

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });

    const interaction: any = await ai.interactions.create({
      model: 'gemini-3.1-flash-lite-image',
      input: prompt,
      response_format: {
        type: 'image',
        aspect_ratio: aspectRatio as any,
      },
      store: false,
    });

    const img = interaction?.output_image;
    if (!img?.data) {
      return {
        ok: false,
        output: {},
        error: 'Image model returned no image bytes.',
      };
    }

    const mimeType = img.mime_type || 'image/png';
    const dataUrl = `data:${mimeType};base64,${img.data}`;
    const now = new Date().toISOString();
    const artifactId = `art-img-${Date.now()}`;
    const title = String(inputs.title || prompt.slice(0, 48) || 'Generated Visual');

    const artifact: StudioArtifact = {
      id: artifactId,
      projectId: ctx.projectId,
      title,
      kind: 'image',
      sourceApplication: 'Gemini Image (gemini-3.1-flash-lite-image)',
      mimeType,
      version: 1,
      editableNativeFormat: false,
      url: dataUrl,
      previewUrl: dataUrl,
      versions: [
        {
          version: 1,
          createdAt: now,
          createdBy: actor,
          summary: `Generated image (${aspectRatio})`,
          url: dataUrl,
        },
      ],
      createdAt: now,
      updatedAt: now,
    };

    const node: StudioCanvasNode = {
      id: `node-img-${Date.now()}`,
      projectId: ctx.projectId,
      kind: 'image',
      title,
      x: 160 + (ctx.nodes.length % 3) * 380,
      y: 140 + Math.floor(ctx.nodes.length / 3) * 300,
      width: 360,
      height: 240,
      zIndex: ctx.nodes.length + 12,
      artifactId,
      sourceApplication: artifact.sourceApplication,
      mimeType,
      mediaUrl: dataUrl,
      thumbnailUrl: dataUrl,
      createdAt: now,
      updatedAt: now,
    };

    appendToolAuditLog({
      actor,
      toolId,
      capability: 'network',
      riskLevel: 'moderate',
      decision: 'approved_by_user',
      target: artifactId,
      summary: `Generated image "${title}" via Gemini Image.`,
    });

    return {
      ok: true,
      output: { artifactId, nodeId: node.id, mimeType, aspectRatio },
      createdArtifacts: [artifact],
      createdNodes: [node],
    };
  }

  if (toolId === 'media.ffmpeg_process') {
    const versionOut = await new Promise<string>((resolve, reject) => {
      execFile('ffmpeg', ['-version'], { timeout: 3000 }, (err, stdout) => {
        if (err) reject(err);
        else resolve(String(stdout || '').split('\n')[0] || 'ffmpeg');
      });
    }).catch(() => null);

    if (versionOut) {
      appendToolAuditLog({
        actor,
        toolId,
        capability: 'execute',
        riskLevel: 'moderate',
        decision: 'allowed',
        target: ctx.projectId,
        summary: `Verified local FFmpeg binary (${versionOut}).`,
      });
      return {
        ok: true,
        output: { ffmpegVersion: versionOut, status: 'ready', executionMode: 'native_ffmpeg' },
      };
    }

    // Plug-and-play browser fallback: synthesize an editable EDL & cutdown spec onto the canvas
    const now = new Date().toISOString();
    const aspect = String(inputs.aspect || inputs.targetAspect || '16:9 + 9:16');
    const workflowLabel = String(inputs.workflowName || 'Video Edit & Cutdown');
    const completion = await runUniversalCompletion({
      providerId: ctx.providerId,
      model: ctx.model,
      systemInstruction:
        'You are a Senior Video Editor creating an actionable EDL / timeline cutdown specification in clean Markdown with timecodes, aspect-ratio crop rules, and FFmpeg/Premiere commands.',
      messages: [
        {
          role: 'user',
          text: `Create a structured video cutdown & timeline EDL spec for "${workflowLabel}" targeting aspect ratio "${aspect}".\nAnnotations context: ${ctx.annotationsContext || 'none'}\nMemories: ${ctx.memoriesSummary || 'none'}`,
        },
      ],
      apiKey: ctx.apiKey,
      baseUrl: ctx.baseUrl,
      signal: ctx.signal,
    });

    const edlContent = `> **Browser Timeline Spec Mode** — Local \`ffmpeg\` binary was not detected on this host. Connect Local Bridge or install FFmpeg to transcode MP4 files automatically.\n\n${completion.text.trim()}`;
    const artId = `art-edl-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
    const artifact: StudioArtifact = {
      id: artId,
      projectId: ctx.projectId,
      title: `Cutdown EDL Spec (${aspect}).md`,
      kind: 'document',
      sourceApplication: 'JottingLabs Timeline Spec (FFmpeg Fallback)',
      mimeType: 'text/markdown',
      version: 1,
      editableNativeFormat: true,
      content: edlContent,
      versions: [
        {
          version: 1,
          createdAt: now,
          createdBy: actor,
          summary: 'Generated browser-ready timeline EDL & cutdown spec',
          content: edlContent,
        },
      ],
      createdAt: now,
      updatedAt: now,
    };
    const node: StudioCanvasNode = {
      id: `node-edl-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      projectId: ctx.projectId,
      kind: 'document',
      title: artifact.title,
      x: 150 + (ctx.nodes.length % 3) * 380,
      y: 160 + Math.floor(ctx.nodes.length / 3) * 300,
      width: 380,
      height: 280,
      zIndex: ctx.nodes.length + 12,
      artifactId: artId,
      sourceApplication: artifact.sourceApplication,
      mimeType: 'text/markdown',
      editableNative: true,
      content: edlContent,
      createdAt: now,
      updatedAt: now,
    };

    appendToolAuditLog({
      actor,
      toolId,
      capability: 'write',
      riskLevel: 'safe',
      decision: 'allowed',
      target: artId,
      summary: `FFmpeg absent; created browser-editable EDL & cutdown spec "${artifact.title}".`,
    });

    return {
      ok: true,
      output: {
        executionMode: 'browser_edl_spec_fallback',
        note: 'Local FFmpeg not installed; generated editable EDL & FFmpeg command spec on canvas.',
        artifactId: artId,
        nodeId: node.id,
      },
      createdArtifacts: [artifact],
      createdNodes: [node],
    };
  }

  // Bridge tools
  if (toolId.startsWith('bridge.')) {
    if (!ctx.bridgeUrl || !ctx.bridgeToken) {
      // Plug-and-play browser 3D fallback for bridge.blender_run: build interactive Three.js scene spec + Blender bpy script
      if (toolId === 'bridge.blender_run') {
        const subject = String(inputs.subject || inputs.sceneName || inputs.prompt || 'Studio 3D Concept');
        const safeName = subject.replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 42) || 'Studio_Scene';
        const now = new Date().toISOString();

        let baseColor = '#2E6F4E';
        const primarySwatch = ctx.brandKit?.palette?.find((p) => !p.forbidden && p.role === 'accent')
          || ctx.brandKit?.palette?.find((p) => !p.forbidden);
        if (primarySwatch?.hex) baseColor = primarySwatch.hex;

        const sceneSpec = {
          sceneName: safeName,
          subject,
          previewNote: 'Browser Three.js interactive proxy. Pair Local Bridge + Blender for native .blend & .glb export.',
          camera: { lensMm: 50, location: [3.2, 2.3, 3.8] },
          lighting: 'studio_three_point_rim',
          materials: [{ name: `${safeName}_Primary`, baseColor, metallic: 0.72, roughness: 0.28 }],
          outputs: ['.blend', '.glb', '.png'],
        };
        const specStr = JSON.stringify(sceneSpec, null, 2);

        const bpyCompletion = await runUniversalCompletion({
          providerId: ctx.providerId,
          model: ctx.model,
          systemInstruction:
            'Output ONLY clean, ready-to-run Blender 3.6+ Python (`import bpy`) script that constructs the requested 3D product/scene, sets PBR materials, studio lighting, and exports .blend + .glb.',
          messages: [
            {
              role: 'user',
              text: `Generate a clean Blender Python script for "${subject}". Primary brand hex color: ${baseColor}.`,
            },
          ],
          apiKey: ctx.apiKey,
          baseUrl: ctx.baseUrl,
          signal: ctx.signal,
        }).catch(() => ({
          text: `import bpy\n\nbpy.ops.wm.read_factory_settings(use_empty=True)\nbpy.ops.mesh.primitive_torus_add(location=(0, 0, 1.0))\n# ${subject}\n`,
          model: 'fallback-bpy',
        }));

        const cleanedPy = bpyCompletion.text
          .replace(/^```[a-zA-Z]*\n?/i, '')
          .replace(/\n?```$/i, '')
          .trim();

        const modelArtId = `art-3dspec-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
        const pyArtId = `art-bpy-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;

        const modelArtifact: StudioArtifact = {
          id: modelArtId,
          projectId: ctx.projectId,
          title: `${safeName} (Interactive 3D Preview)`,
          kind: 'model3d',
          sourceApplication: 'JottingLabs 3D Preview (Pair Bridge for Blender)',
          mimeType: 'application/json',
          version: 1,
          editableNativeFormat: true,
          content: specStr,
          versions: [
            {
              version: 1,
              createdAt: now,
              createdBy: actor,
              summary: 'Generated interactive browser 3D scene spec',
              content: specStr,
            },
          ],
          createdAt: now,
          updatedAt: now,
        };

        const pyArtifact: StudioArtifact = {
          id: pyArtId,
          projectId: ctx.projectId,
          title: `${safeName}_blender.py`,
          kind: 'code',
          sourceApplication: 'Blender Python Script',
          mimeType: 'text/x-python',
          version: 1,
          editableNativeFormat: true,
          content: cleanedPy,
          versions: [
            {
              version: 1,
              createdAt: now,
              createdBy: actor,
              summary: 'Generated Blender bpy automation script',
              content: cleanedPy,
            },
          ],
          createdAt: now,
          updatedAt: now,
        };

        const modelNode: StudioCanvasNode = {
          id: `node-3d-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
          projectId: ctx.projectId,
          kind: 'model3d',
          title: modelArtifact.title,
          x: 160 + (ctx.nodes.length % 3) * 400,
          y: 140 + Math.floor(ctx.nodes.length / 3) * 320,
          width: 380,
          height: 300,
          zIndex: ctx.nodes.length + 14,
          artifactId: modelArtId,
          sourceApplication: modelArtifact.sourceApplication,
          mimeType: 'application/json',
          content: specStr,
          editableNative: true,
          createdAt: now,
          updatedAt: now,
        };

        const pyNode: StudioCanvasNode = {
          id: `node-py-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
          projectId: ctx.projectId,
          kind: 'code',
          title: pyArtifact.title,
          x: 560 + (ctx.nodes.length % 2) * 380,
          y: 140 + Math.floor(ctx.nodes.length / 3) * 320,
          width: 360,
          height: 280,
          zIndex: ctx.nodes.length + 15,
          artifactId: pyArtId,
          sourceApplication: 'Blender',
          mimeType: 'text/x-python',
          content: cleanedPy,
          language: 'python',
          editableNative: true,
          createdAt: now,
          updatedAt: now,
        };

        appendToolAuditLog({
          actor,
          toolId,
          capability: 'write',
          riskLevel: 'safe',
          decision: 'allowed',
          target: modelArtId,
          summary: `Local Bridge offline; generated interactive 3D spec & Blender bpy script for "${subject}".`,
        });

        return {
          ok: true,
          output: {
            executionMode: 'browser_3d_spec_fallback',
            note: 'Local Bridge not paired; staged interactive WebGL 3D spec and ready-to-run Blender bpy script on canvas.',
            artifactIds: [modelArtId, pyArtId],
            nodeIds: [modelNode.id, pyNode.id],
          },
          createdArtifacts: [modelArtifact, pyArtifact],
          createdNodes: [modelNode, pyNode],
        };
      }

      return {
        ok: false,
        output: {},
        error: `Tool "${toolId}" requires a paired JottingLabs Local Bridge connection.`,
      };
    }

    if (toolId === 'bridge.discover_apps') {
      const data = await callLocalBridge(ctx.bridgeUrl, ctx.bridgeToken, '/bridge/apps');
      appendToolAuditLog({
        actor,
        toolId,
        capability: 'app_control',
        riskLevel: 'safe',
        decision: 'allowed',
        summary: `Discovered ${Array.isArray(data?.apps) ? data.apps.length : 0} desktop app statuses via Local Bridge.`,
      });
      return { ok: true, output: data };
    }

    if (toolId === 'bridge.blender_run') {
      const data = await callLocalBridge(
        ctx.bridgeUrl,
        ctx.bridgeToken,
        '/bridge/adapters/blender/run',
        {
          sceneName: String(inputs.sceneName || 'jottinglabs_scene'),
          prompt: String(inputs.prompt || ''),
          pythonScript: typeof inputs.pythonScript === 'string' ? inputs.pythonScript : undefined,
          renderPreview: inputs.renderPreview !== false,
          exportGlb: inputs.exportGlb !== false,
        },
        120000
      );

      const now = new Date().toISOString();
      const createdArtifacts: StudioArtifact[] = [];
      const createdNodes: StudioCanvasNode[] = [];

      if (data?.blendFilePath) {
        const blendArtId = `art-blend-${Date.now()}`;
        createdArtifacts.push({
          id: blendArtId,
          projectId: ctx.projectId,
          title: `${String(inputs.sceneName || 'Scene')}.blend`,
          kind: 'native_blend',
          sourceApplication: 'Blender',
          fileLocation: String(data.blendFilePath),
          mimeType: 'application/x-blender',
          version: 1,
          editableNativeFormat: true,
          versions: [
            {
              version: 1,
              createdAt: now,
              createdBy: actor,
              summary: 'Generated native Blender scene (.blend)',
              localPath: String(data.blendFilePath),
            },
          ],
          createdAt: now,
          updatedAt: now,
        });
      }

      if (data?.renderPreviewDataUrl) {
        const imgArtId = `art-blend-render-${Date.now()}`;
        createdArtifacts.push({
          id: imgArtId,
          projectId: ctx.projectId,
          title: `${String(inputs.sceneName || 'Scene')} Render`,
          kind: 'image',
          sourceApplication: 'Blender',
          fileLocation: data.renderFilePath ? String(data.renderFilePath) : undefined,
          url: String(data.renderPreviewDataUrl),
          previewUrl: String(data.renderPreviewDataUrl),
          mimeType: 'image/png',
          version: 1,
          editableNativeFormat: false,
          versions: [
            {
              version: 1,
              createdAt: now,
              createdBy: actor,
              summary: 'Blender render preview',
              url: String(data.renderPreviewDataUrl),
              localPath: data.renderFilePath ? String(data.renderFilePath) : undefined,
            },
          ],
          createdAt: now,
          updatedAt: now,
        });
        createdNodes.push({
          id: `node-blend-render-${Date.now()}`,
          projectId: ctx.projectId,
          kind: 'image',
          title: `${String(inputs.sceneName || 'Scene')} Render`,
          x: 140 + (ctx.nodes.length % 3) * 380,
          y: 140,
          width: 360,
          height: 240,
          zIndex: ctx.nodes.length + 14,
          artifactId: imgArtId,
          sourceApplication: 'Blender',
          mimeType: 'image/png',
          mediaUrl: String(data.renderPreviewDataUrl),
          thumbnailUrl: String(data.renderPreviewDataUrl),
          localFilePath: data.blendFilePath ? String(data.blendFilePath) : undefined,
          editableNative: true,
          createdAt: now,
          updatedAt: now,
        });
      }

      if (data?.glbDataUrl) {
        const glbArtId = `art-glb-${Date.now()}`;
        createdArtifacts.push({
          id: glbArtId,
          projectId: ctx.projectId,
          title: `${String(inputs.sceneName || 'Scene')}.glb`,
          kind: 'model3d',
          sourceApplication: 'Blender',
          fileLocation: data.glbFilePath ? String(data.glbFilePath) : undefined,
          url: String(data.glbDataUrl),
          mimeType: 'model/gltf-binary',
          version: 1,
          editableNativeFormat: true,
          versions: [
            {
              version: 1,
              createdAt: now,
              createdBy: actor,
              summary: 'Exported GLB mesh from Blender',
              url: String(data.glbDataUrl),
              localPath: data.glbFilePath ? String(data.glbFilePath) : undefined,
            },
          ],
          createdAt: now,
          updatedAt: now,
        });
        createdNodes.push({
          id: `node-glb-${Date.now()}`,
          projectId: ctx.projectId,
          kind: 'model3d',
          title: `${String(inputs.sceneName || 'Scene')} (3D GLB)`,
          x: 520 + (ctx.nodes.length % 2) * 380,
          y: 140,
          width: 380,
          height: 300,
          zIndex: ctx.nodes.length + 15,
          artifactId: glbArtId,
          sourceApplication: 'Blender',
          mimeType: 'model/gltf-binary',
          mediaUrl: String(data.glbDataUrl),
          localFilePath: data.blendFilePath ? String(data.blendFilePath) : undefined,
          editableNative: true,
          createdAt: now,
          updatedAt: now,
        });
      }

      appendToolAuditLog({
        actor,
        toolId,
        capability: 'app_control',
        riskLevel: 'privileged',
        decision: 'approved_by_user',
        target: String(data?.blendFilePath || inputs.sceneName),
        summary: `Executed Blender scene "${String(inputs.sceneName || 'Scene')}".`,
      });

      return {
        ok: true,
        output: data,
        createdArtifacts,
        createdNodes,
      };
    }

    if (toolId === 'bridge.open_native_file') {
      const data = await callLocalBridge(ctx.bridgeUrl, ctx.bridgeToken, '/bridge/open-file', {
        filePath: String(inputs.filePath || ''),
      });
      appendToolAuditLog({
        actor,
        toolId,
        capability: 'app_control',
        riskLevel: 'privileged',
        decision: 'approved_by_user',
        target: String(inputs.filePath || ''),
        summary: `Opened native file in associated desktop app.`,
      });
      return { ok: true, output: data };
    }

    if (toolId === 'bridge.computer_use') {
      const data = await callLocalBridge(ctx.bridgeUrl, ctx.bridgeToken, '/bridge/computer-use', inputs);
      appendToolAuditLog({
        actor,
        toolId,
        capability: 'app_control',
        riskLevel: 'privileged',
        decision: 'approved_by_user',
        target: String(inputs.appName || inputs.action),
        summary: `Computer-use action "${String(inputs.action)}" executed via Local Bridge.`,
      });
      return { ok: true, output: data };
    }
  }

  // MCP Tool execution
  if (toolId.startsWith('mcp.')) {
    const [, serverId, ...nameParts] = toolId.split('.');
    const toolName = nameParts.join('.');
    const server = loadMcpServers().find((s) => s.id === serverId);
    if (!server) {
      return { ok: false, output: {}, error: `MCP server "${serverId}" is no longer registered.` };
    }
    if (server.transport === 'http') {
      const safeUrl = await validateSafeMcpHttpEndpoint(server.endpointOrCommand);
      const rpcRes = await fetch(safeUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: Date.now(),
          method: 'tools/call',
          params: { name: toolName, arguments: inputs },
        }),
        signal: AbortSignal.timeout(30000),
      });
      const json: any = await rpcRes.json().catch(() => ({}));
      if (!rpcRes.ok || json?.error) {
        return {
          ok: false,
          output: {},
          error: json?.error?.message || `MCP call failed (HTTP ${rpcRes.status})`,
        };
      }
      return {
        ok: true,
        output: { wrappedOutput: wrapUntrustedToolOutput(toolId, json?.result ?? json) },
      };
    } else if (ctx.bridgeUrl && ctx.bridgeToken) {
      const data = await callLocalBridge(ctx.bridgeUrl, ctx.bridgeToken, '/bridge/mcp/call', {
        command: server.endpointOrCommand,
        args: server.args || [],
        toolName,
        arguments: inputs,
      });
      return {
        ok: true,
        output: { wrappedOutput: wrapUntrustedToolOutput(toolId, data) },
      };
    }
    return {
      ok: false,
      output: {},
      error: 'Local Bridge must be connected to run stdio MCP tools.',
    };
  }

  return {
    ok: false,
    output: {},
    error: `Unknown or unimplemented tool: ${toolId}`,
  };
}
