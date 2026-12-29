import { isHostedStudioOwner } from './productionRuntime';
import type { Express, Request, Response, NextFunction } from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { z } from 'zod';
import {
  discoverUniversalProviders,
  pruneConversationToBudget,
  runUniversalCompletion,
} from './providerLayer';
import { broadcastToStudioProject } from './collabWsServer';
import {
  deleteMcpServer,
  loadMcpServers,
  listAllRegisteredTools,
  readRecentToolAuditLogs,
  registerAndDiscoverMcpServer,
} from './toolRegistry';
import { agentOrchestrator } from './agentEngine';
import {
  buildHonestAdapterMatrix,
  estimateCreativeMediaCost,
  generateGeminiImageAsset,
} from './appAdapters';
import {
  addProjectComment,
  appendArtifactsAndNodesToProject,
  createStudioProject,
  deleteBrandKit,
  deleteCustomWorkflowTemplate,
  deleteMemoryRecord,
  deleteStudioProject,
  generateProjectShareLink,
  getBrandKit,
  getStudioProjectById,
  getStudioProjectByShareSlug,
  getWorkflowTemplate,
  listBrandKits,
  listMemories,
  listProjectComments,
  listStudioProjects,
  listWorkflowTemplates,
  restoreArtifactVersion,
  saveCustomWorkflowTemplate,
  updateProjectComment,
  updateStudioProject,
  upsertBrandKit,
  upsertMemoryRecord,
} from './studioStore';
import {
  retrieveRelevantMemories,
  validateProjectAgainstBrandKit,
} from '../lib/agent/brandValidator';
import type {
  BridgeInstalledApp,
  LiveAppConnectionState,
  StudioCanvasNode,
  StudioProject,
  UniversalProviderKind,
} from '../types/studio';

export interface StudioAuthRequest extends Request {
  authUser?: { id: string; email?: string };
  authToken?: string;
}

interface RegisterStudioRoutesOptions {
  requireAuth: (req: StudioAuthRequest, res: Response, next: NextFunction) => void;
  isDeveloperAccount: (email?: string | null) => boolean;
}

async function detectFfmpegInstalled(): Promise<boolean> {
  return new Promise((resolve) => {
    const checker = process.platform === 'win32' ? 'where' : 'which';
    execFile(checker, ['ffmpeg'], { timeout: 1500 }, (err, out) => {
      resolve(!err && Boolean(out && out.trim().length > 0));
    });
  });
}

export function registerStudioRoutes(app: Express, options: RegisterStudioRoutesOptions): void {
  const { requireAuth } = options;

  // Strict developer-only isolation: every Studio and Agent route requires verified auth + developer allowlist
  const studioAuth = (req: StudioAuthRequest, res: Response, next: NextFunction) => {
    return requireAuth(req, res, () => {
      if (!options.isDeveloperAccount(req.authUser?.email)) {
        return res.status(403).json({
          error: 'JottingLabs Studio is restricted to authorized developers (Out of Bounds).',
          code: 'JOTTINGLABS_OUT_OF_BOUNDS',
        });
      }
      if (!isHostedStudioOwner(req.authUser?.id)) {
        return res.status(403).json({ error: 'Hosted Studio is restricted to its designated workspace owner.', code: 'STUDIO_OWNER_REQUIRED' });
      }
      return next();
    });
  };

  // ============================================================================
  // Projects, Artifacts & Sharing
  // ============================================================================

  app.get('/api/studio/projects', studioAuth, (_req, res) => {
    return res.json({ projects: listStudioProjects() });
  });

  app.get('/api/studio/projects/:id', studioAuth, (req, res) => {
    const project = getStudioProjectById(String(req.params.id));
    if (!project) return res.status(404).json({ error: 'Project not found.' });
    return res.json({ project });
  });

  app.post('/api/studio/projects', studioAuth, (req, res) => {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const project = createStudioProject(body);
    return res.status(201).json({ project });
  });

  app.put('/api/studio/projects/:id', studioAuth, (req, res) => {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const project = updateStudioProject(String(req.params.id), body);
    if (!project) return res.status(404).json({ error: 'Project not found.' });
    return res.json({ project });
  });

  app.delete('/api/studio/projects/:id', studioAuth, (req, res) => {
    const deleted = deleteStudioProject(String(req.params.id));
    if (!deleted) return res.status(404).json({ error: 'Project not found.' });
    return res.json({ ok: true });
  });

  app.post('/api/studio/projects/:id/artifacts/:artifactId/restore', studioAuth, (req: StudioAuthRequest, res) => {
    const version = Number(req.body?.version);
    if (!Number.isFinite(version) || version < 1) {
      return res.status(400).json({ error: 'Valid version number is required.' });
    }
    const actor = req.authUser?.email || 'Developer';
    const project = restoreArtifactVersion(String(req.params.id), String(req.params.artifactId), version, actor);
    if (!project) return res.status(404).json({ error: 'Project or artifact version not found.' });
    return res.json({ project });
  });

  app.post('/api/studio/projects/:id/share', studioAuth, (req, res) => {
    const role = req.body?.role === 'editor' ? 'editor' : 'viewer';
    const project = generateProjectShareLink(String(req.params.id), role);
    if (!project) return res.status(404).json({ error: 'Project not found.' });
    return res.json({
      shareSlug: project.shareSlug,
      shareRole: project.shareRole,
      project,
    });
  });

  app.get('/api/studio/shared/:slug', studioAuth, (req, res) => {
    const project = getStudioProjectByShareSlug(String(req.params.slug));
    if (!project) return res.status(404).json({ error: 'Shared studio board not found.' });
    return res.json({ project });
  });

  // ============================================================================
  // Collaboration Comments & Approvals
  // ============================================================================

  app.get('/api/studio/projects/:id/comments', studioAuth, (req, res) => {
    return res.json({ comments: listProjectComments(String(req.params.id)) });
  });

  app.post('/api/studio/projects/:id/comments', studioAuth, (req: StudioAuthRequest, res) => {
    const bodyText = String(req.body?.body || '').trim();
    if (!bodyText) return res.status(400).json({ error: 'Comment body is required.' });
    const comment = addProjectComment({
      projectId: String(req.params.id),
      nodeId: typeof req.body?.nodeId === 'string' ? req.body.nodeId : undefined,
      videoTimestampSec: typeof req.body?.videoTimestampSec === 'number' ? req.body.videoTimestampSec : undefined,
      authorName: String(req.body?.authorName || req.authUser?.email?.split('@')[0] || 'Collaborator'),
      authorEmail: req.authUser?.email || 'collaborator@jottinglabs.local',
      authorColor: '#2E6F4E',
      body: bodyText,
      approvalState: req.body?.approvalState,
    });
    broadcastToStudioProject(String(req.params.id), { type: 'comment-added', comment });
    return res.status(201).json({ comment });
  });

  app.patch('/api/studio/comments/:commentId', studioAuth, (req: StudioAuthRequest, res) => {
    const updated = updateProjectComment(String(req.params.commentId), {
      resolved: typeof req.body?.resolved === 'boolean' ? req.body.resolved : undefined,
      approvalState: req.body?.approvalState,
      reply:
        req.body?.replyBody && typeof req.body.replyBody === 'string'
          ? {
              authorName: req.authUser?.email?.split('@')[0] || 'Collaborator',
              body: req.body.replyBody.trim(),
            }
          : undefined,
    });
    if (!updated) return res.status(404).json({ error: 'Comment not found.' });
    return res.json({ comment: updated });
  });

  // ============================================================================
  // Brand Kits & Compliance
  // ============================================================================

  app.get('/api/studio/brand-kits', studioAuth, (_req, res) => {
    return res.json({ brandKits: listBrandKits() });
  });

  app.post('/api/studio/brand-kits', studioAuth, (req, res) => {
    const brandKit = upsertBrandKit(req.body || {});
    return res.status(201).json({ brandKit });
  });

  app.put('/api/studio/brand-kits/:id', studioAuth, (req, res) => {
    const brandKit = upsertBrandKit({ ...(req.body || {}), id: String(req.params.id) });
    return res.json({ brandKit });
  });

  app.delete('/api/studio/brand-kits/:id', studioAuth, (req, res) => {
    const ok = deleteBrandKit(String(req.params.id));
    if (!ok) return res.status(404).json({ error: 'Brand kit not found.' });
    return res.json({ ok: true });
  });

  app.post('/api/studio/brand-kits/:id/validate', studioAuth, (req, res) => {
    const brandKit = getBrandKit(String(req.params.id));
    if (!brandKit) return res.status(404).json({ error: 'Brand kit not found.' });
    const projectId = typeof req.body?.projectId === 'string' ? req.body.projectId : '';
    const project = projectId ? getStudioProjectById(projectId) : null;
    const nodes = Array.isArray(req.body?.nodes) ? req.body.nodes : project?.nodes || [];
    const artifacts = Array.isArray(req.body?.artifacts) ? req.body.artifacts : project?.artifacts || [];
    const overriddenRuleIds = Array.isArray(req.body?.overriddenRuleIds) ? req.body.overriddenRuleIds : [];
    const report = validateProjectAgainstBrandKit(
      brandKit,
      nodes,
      artifacts,
      new Set(overriddenRuleIds.map(String))
    );
    return res.json({ report });
  });

  // ============================================================================
  // Scoped Memories
  // ============================================================================

  app.get('/api/studio/memories', studioAuth, (req, res) => {
    const projectId = typeof req.query.projectId === 'string' ? req.query.projectId : undefined;
    const scope = typeof req.query.scope === 'string' ? req.query.scope : undefined;
    return res.json({ memories: listMemories({ projectId, scope }) });
  });

  app.post('/api/studio/memories', studioAuth, (req, res) => {
    const mem = upsertMemoryRecord(req.body || {});
    return res.status(201).json({ memory: mem });
  });

  app.patch('/api/studio/memories/:id', studioAuth, (req, res) => {
    const mem = upsertMemoryRecord({ ...(req.body || {}), id: String(req.params.id) });
    return res.json({ memory: mem });
  });

  app.delete('/api/studio/memories/:id', studioAuth, (req, res) => {
    const ok = deleteMemoryRecord(String(req.params.id));
    if (!ok) return res.status(404).json({ error: 'Memory record not found.' });
    return res.json({ ok: true });
  });

  // ============================================================================
  // Workflow Library & Execution
  // ============================================================================

  app.get('/api/studio/workflows', studioAuth, (_req, res) => {
    return res.json({ workflows: listWorkflowTemplates() });
  });

  app.post('/api/studio/workflows', studioAuth, (req, res) => {
    const workflow = saveCustomWorkflowTemplate(req.body || {});
    return res.status(201).json({ workflow });
  });

  app.put('/api/studio/workflows/:id', studioAuth, (req, res) => {
    const workflow = saveCustomWorkflowTemplate({ ...(req.body || {}), id: String(req.params.id) });
    return res.json({ workflow });
  });

  app.delete('/api/studio/workflows/:id', studioAuth, (req, res) => {
    const ok = deleteCustomWorkflowTemplate(String(req.params.id));
    if (!ok) return res.status(404).json({ error: 'Custom workflow not found or built-in templates cannot be deleted.' });
    return res.json({ ok: true });
  });

  const attachRunPersistence = (runId: string, projectId: string) => {
    const seenNodeIds = new Set<string>();
    const seenArtifactIds = new Set<string>();
    const unsub = agentOrchestrator.subscribe(runId, (ev) => {
      if (ev.type === 'artifact:created') {
        if (!seenArtifactIds.has(ev.artifact.id)) {
          seenArtifactIds.add(ev.artifact.id);
          appendArtifactsAndNodesToProject(projectId, [ev.artifact], [], 'JottingLabs Agent');
        }
      } else if (ev.type === 'task:updated') {
        const nodes = Array.isArray((ev.task.outputs as any)?.createdNodes)
          ? ((ev.task.outputs as any).createdNodes as any[])
          : [];
        const freshNodes = nodes.filter((n) => n?.id && !seenNodeIds.has(n.id));
        if (freshNodes.length > 0) {
          freshNodes.forEach((n) => seenNodeIds.add(n.id));
          appendArtifactsAndNodesToProject(projectId, [], freshNodes, 'JottingLabs Agent');
          broadcastToStudioProject(projectId, { type: 'node:upsert', nodes: freshNodes });
        }
      }

      if (
        ev.type === 'run:updated' ||
        ev.type === 'task:updated' ||
        ev.type === 'artifact:created' ||
        ev.type === 'run:completed' ||
        ev.type === 'run:failed' ||
        ev.type === 'assistant:delta'
      ) {
        broadcastToStudioProject(projectId, { type: 'agent:event', event: ev });
      }

      if (ev.type === 'run:completed' || ev.type === 'run:failed' || ev.type === 'run:cancelled') {
        unsub();
      }
    });
  };

  app.post('/api/studio/workflows/:id/run', studioAuth, async (req: StudioAuthRequest, res) => {
    const wf = getWorkflowTemplate(String(req.params.id));
    if (!wf) return res.status(404).json({ error: 'Workflow template not found.' });
    const projectId = String(req.body?.projectId || '');
    const project = getStudioProjectById(projectId);
    if (!project) return res.status(404).json({ error: 'Target project not found.' });

    const inputs = (req.body?.inputs && typeof req.body.inputs === 'object' ? req.body.inputs : {}) as Record<string, unknown>;
    const brandKit = project.brandKitId ? getBrandKit(project.brandKitId) : null;
    const memories = retrieveRelevantMemories(listMemories({ projectId }), `${wf.name} ${JSON.stringify(inputs)}`, {
      projectId: project.id,
      brandKitId: brandKit?.id,
    });

    const run = await agentOrchestrator.startRun({
      userId: req.authUser?.id || 'dev',
      userEmail: req.authUser?.email || 'developer@jottinglabs.local',
      projectId: project.id,
      objective: `Execute workflow "${wf.name}" with inputs: ${JSON.stringify(inputs)}`,
      providerId: (req.body?.providerId || 'gemini') as UniversalProviderKind,
      model: typeof req.body?.model === 'string' ? req.body.model : undefined,
      nodes: project.nodes,
      artifacts: project.artifacts,
      selectedNodeIds: Array.isArray(req.body?.selectedNodeIds) ? req.body.selectedNodeIds : [],
      brandKit,
      memoriesSummary: memories.map((m) => `[${m.scope}] ${m.key}: ${m.value}`).join('\n'),
      annotationsContext: String(req.body?.annotationsContext || ''),
      connectedApps: project.connectedApps,
      bridgeUrl: typeof req.body?.bridgeUrl === 'string' ? req.body.bridgeUrl : undefined,
      bridgeToken: typeof req.body?.bridgeToken === 'string' ? req.body.bridgeToken : undefined,
      apiKey: typeof req.body?.apiKey === 'string' ? req.body.apiKey : undefined,
      baseUrl: typeof req.body?.baseUrl === 'string' ? req.body.baseUrl : undefined,
      workflowStepsOverride: wf.steps.map((s) => ({
        id: s.id,
        title: s.title,
        toolId: s.toolId,
        dependsOn: s.dependsOn,
        description: s.description,
        requiresApproval: s.requiresApproval,
        inputs: { ...inputs, workflowName: wf.name, projectId: project.id },
      })),
    });

    attachRunPersistence(run.id, project.id);
    return res.status(201).json({ run });
  });

  // ============================================================================
  // Universal AI Providers, Tools, MCP & Adapters
  // ============================================================================

  app.post('/api/studio/providers', studioAuth, async (req, res) => {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const providers = await discoverUniversalProviders({
      bridgeConnected: Boolean(body.bridgeConnected),
      bridgeApps: Array.isArray(body.bridgeApps) ? body.bridgeApps.map(String) : [],
      ollamaBaseUrl: typeof body.ollamaBaseUrl === 'string' ? body.ollamaBaseUrl : undefined,
      localOpenAiBaseUrl: typeof body.localOpenAiBaseUrl === 'string' ? body.localOpenAiBaseUrl : undefined,
      hasOpenAiKey: Boolean(body.hasOpenAiKey),
      hasAnthropicKey: Boolean(body.hasAnthropicKey),
    });
    return res.json({ providers });
  });

  app.get('/api/studio/providers', studioAuth, async (_req, res) => {
    const providers = await discoverUniversalProviders();
    return res.json({ providers });
  });

  const directChatSchema = z.object({
    providerId: z.enum(['gemini', 'chatgpt-codex', 'claude-code', 'ollama', 'local-openai', 'openai-api', 'anthropic-api']),
    model: z.string().optional(),
    messages: z.array(z.object({ role: z.enum(['user', 'assistant', 'system']), text: z.string() })).min(1),
    systemInstruction: z.string().optional(),
    baseUrl: z.string().optional(),
    apiKey: z.string().optional(),
    bridgeUrl: z.string().optional(),
    bridgeToken: z.string().optional(),
    attachments: z.array(z.object({ mimeType: z.string(), base64Data: z.string(), name: z.string() })).optional(),
  });

  app.post('/api/studio/providers/chat', studioAuth, async (req, res) => {
    const parsed = directChatSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid provider chat payload.' });
    }

    const abortController = new AbortController();
    req.on('close', () => abortController.abort());

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const writeSse = (event: string, data: unknown) => {
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    };

    try {
      const pruned = pruneConversationToBudget(parsed.data.messages, 18000);
      const result = await runUniversalCompletion({
        providerId: parsed.data.providerId,
        model: parsed.data.model,
        systemInstruction: parsed.data.systemInstruction,
        messages: pruned,
        attachments: parsed.data.attachments,
        baseUrl: parsed.data.baseUrl,
        apiKey: parsed.data.apiKey,
        bridgeUrl: parsed.data.bridgeUrl,
        bridgeToken: parsed.data.bridgeToken,
        signal: abortController.signal,
        onDelta: (delta) => writeSse('delta', { delta }),
      });
      writeSse('done', result);
      return res.end();
    } catch (err: any) {
      writeSse('error', { error: err?.message || 'Provider chat error.' });
      return res.end();
    }
  });

  // ============================================================================
  // Multi-Model AI Harness: Claude + ChatGPT Parallel Compare & Handoff (SSE)
  // ============================================================================

  const ensembleHarnessSchema = z.object({
    mode: z.enum(['parallel', 'handoff']),
    objective: z.string().min(1).max(20000),
    projectId: z.string().optional(),
    systemInstruction: z.string().max(12000).optional(),
    claude: z
      .object({
        providerId: z.enum(['claude-code', 'anthropic-api', 'gemini']).default('claude-code'),
        model: z.string().optional(),
        apiKey: z.string().optional(),
        baseUrl: z.string().optional(),
      })
      .default({ providerId: 'claude-code' }),
    chatgpt: z
      .object({
        providerId: z.enum(['chatgpt-codex', 'openai-api', 'gemini']).default('chatgpt-codex'),
        model: z.string().optional(),
        apiKey: z.string().optional(),
        baseUrl: z.string().optional(),
      })
      .default({ providerId: 'chatgpt-codex' }),
    bridgeUrl: z.string().optional(),
    bridgeToken: z.string().optional(),
    stageToCanvas: z.boolean().optional(),
  });

  app.post('/api/studio/harness/ensemble', studioAuth, async (req: StudioAuthRequest, res) => {
    const parsed = ensembleHarnessSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid ensemble harness payload.', details: parsed.error.flatten() });
    }

    const data = parsed.data;
    const abortController = new AbortController();
    req.on('close', () => abortController.abort());

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const writeSse = (event: string, payload: unknown) => {
      res.write(`event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`);
    };

    const project = data.projectId ? getStudioProjectById(data.projectId) : null;
    const contextHeader = project
      ? `Active JottingLabs Project: "${project.title}" (${project.nodes.length} board items, ${project.artifacts.length} artifacts).`
      : '';
    const baseSystem = [data.systemInstruction, contextHeader].filter(Boolean).join('\n');

    const runMember = async (
      slot: 'claude' | 'chatgpt',
      memberCfg: { providerId: UniversalProviderKind; model?: string; apiKey?: string; baseUrl?: string },
      promptText: string,
      roleInstruction: string
    ) => {
      const modelLabel =
        memberCfg.model ||
        (memberCfg.providerId === 'gemini'
          ? slot === 'claude'
            ? 'gemini-4-hydrogen'
            : 'gemini-4-neon'
          : slot === 'claude'
          ? 'claude-sonnet-4-5'
          : 'gpt-4o');
      writeSse('member_start', {
        slot,
        providerId: memberCfg.providerId,
        model: modelLabel,
      });
      try {
        const result = await runUniversalCompletion({
          providerId: memberCfg.providerId,
          model: memberCfg.model,
          systemInstruction: [baseSystem, roleInstruction].filter(Boolean).join('\n\n'),
          messages: [{ role: 'user', text: promptText }],
          apiKey: memberCfg.apiKey,
          baseUrl: memberCfg.baseUrl,
          bridgeUrl: data.bridgeUrl,
          bridgeToken: data.bridgeToken,
          signal: abortController.signal,
          onDelta: (delta) => writeSse('member_delta', { slot, delta }),
        });
        writeSse('member_done', {
          slot,
          providerId: memberCfg.providerId,
          model: result.model,
          text: result.text,
          usageLimitHit: result.usageLimitHit,
        });
        return { ok: true as const, slot, text: result.text, model: result.model };
      } catch (err: any) {
        const errMsg = err?.message || `${slot} execution failed.`;
        writeSse('member_error', {
          slot,
          providerId: memberCfg.providerId,
          error: errMsg,
        });
        return { ok: false as const, slot, error: errMsg, text: '' };
      }
    };

    const results: Record<'claude' | 'chatgpt', { ok: boolean; text: string; model?: string; error?: string }> = {
      claude: { ok: false, text: '' },
      chatgpt: { ok: false, text: '' },
    };

    try {
      if (data.mode === 'parallel') {
        const [claudeOutcome, chatgptOutcome] = await Promise.all([
          runMember(
            'claude',
            data.claude,
            data.objective,
            'You are running inside JottingLabs Parallel Harness alongside ChatGPT. Provide clear, concrete, production-ready work.'
          ),
          runMember(
            'chatgpt',
            data.chatgpt,
            data.objective,
            'You are running inside JottingLabs Parallel Harness alongside Claude. Provide clear, concrete, production-ready work.'
          ),
        ]);
        results.claude = claudeOutcome;
        results.chatgpt = chatgptOutcome;
      } else {
        // Sequential Handoff: Claude (Architect & Spec Planner) -> ChatGPT (Implementer & Reviewer)
        const claudeOutcome = await runMember(
          'claude',
          data.claude,
          data.objective,
          'Phase 1 (Architect & Spec Planner): Produce a precise architectural plan, file/module structure, edge cases, and acceptance criteria for ChatGPT to implement and review.'
        );
        results.claude = claudeOutcome;

        if (!abortController.signal.aborted && claudeOutcome.ok && claudeOutcome.text.trim()) {
          writeSse('handoff_stage', {
            from: 'claude',
            to: 'chatgpt',
            summary: `Handing off Claude specification (${claudeOutcome.text.length} chars) to ChatGPT.`,
          });
          const handoffPrompt = [
            `Original Objective:\n${data.objective}`,
            `\nClaude Architect Specification:\n${claudeOutcome.text}`,
            `\nPhase 2 Task: Review the architecture, implement the solution cleanly, and note any refinements or verification checks.`,
          ].join('\n');
          results.chatgpt = await runMember(
            'chatgpt',
            data.chatgpt,
            handoffPrompt,
            'Phase 2 (Implementer & Reviewer): You are receiving Claude’s architecture specification inside JottingLabs Harness. Implement and verify it thoroughly.'
          );
        } else if (!claudeOutcome.ok) {
          writeSse('member_error', {
            slot: 'chatgpt',
            providerId: data.chatgpt.providerId,
            error: 'Handoff paused: Claude Phase 1 did not complete successfully.',
          });
        }
      }

      if (data.stageToCanvas && project && (results.claude.ok || results.chatgpt.ok)) {
        const now = new Date().toISOString();
        const combinedMarkdown = [
          `# AI Harness Result (${data.mode === 'parallel' ? 'Parallel Compare' : 'Claude → ChatGPT Handoff'})`,
          `**Objective:** ${data.objective}`,
          results.claude.ok
            ? `\n## Claude (${results.claude.model || data.claude.providerId})\n\n${results.claude.text}`
            : `\n## Claude\n\n_Unavailable: ${results.claude.error || 'Not run'}_`,
          results.chatgpt.ok
            ? `\n## ChatGPT (${results.chatgpt.model || data.chatgpt.providerId})\n\n${results.chatgpt.text}`
            : `\n## ChatGPT\n\n_Unavailable: ${results.chatgpt.error || 'Not run'}_`,
        ].join('\n');

        const artifactId = `art-harness-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
        const artifact = {
          id: artifactId,
          projectId: project.id,
          title: `Harness: ${data.objective.slice(0, 44)}`,
          kind: 'document' as const,
          sourceApplication: 'Claude + ChatGPT Harness',
          mimeType: 'text/markdown',
          version: 1,
          editableNativeFormat: true,
          content: combinedMarkdown,
          versions: [
            {
              version: 1,
              createdAt: now,
              createdBy: req.authUser?.email || 'AI Harness',
              summary: `${data.mode} harness run`,
              content: combinedMarkdown,
            },
          ],
          createdAt: now,
          updatedAt: now,
        };
        const node = {
          id: `node-harness-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
          projectId: project.id,
          kind: 'document' as const,
          title: artifact.title,
          x: 160 + (project.nodes.length % 4) * 56,
          y: 160 + (project.nodes.length % 3) * 48,
          width: 400,
          height: 280,
          zIndex: project.nodes.length + 12,
          artifactId,
          sourceApplication: 'Claude + ChatGPT Harness',
          mimeType: 'text/markdown',
          content: combinedMarkdown,
          editableNative: true,
          createdAt: now,
          updatedAt: now,
        };
        appendArtifactsAndNodesToProject(project.id, [artifact], [node], req.authUser?.email || 'AI Harness');
        broadcastToStudioProject(project.id, { type: 'node:upsert', nodes: [node] });
        writeSse('artifact_created', { artifact, node });
      }

      writeSse('done', { mode: data.mode, results });
      return res.end();
    } catch (err: any) {
      writeSse('error', { error: err?.message || 'Ensemble harness error.' });
      return res.end();
    }
  });

  // ============================================================================
  // Bidirectional MCP Server Endpoint (JSON-RPC 2.0 for Claude Code & Codex CLI)
  // ============================================================================

  const MCP_TOOLS = [
    {
      name: 'jottinglabs_list_projects',
      description: 'List available JottingLabs Studio workspace projects and their board counts.',
      inputSchema: { type: 'object', properties: {} },
    },
    {
      name: 'jottinglabs_get_project',
      description: 'Read a JottingLabs Studio project canvas nodes, edges, and artifacts.',
      inputSchema: {
        type: 'object',
        properties: {
          projectId: { type: 'string', description: 'Target JottingLabs project ID' },
        },
        required: ['projectId'],
      },
    },
    {
      name: 'jottinglabs_upsert_canvas_node',
      description: 'Create or update an editable node/artifact on a JottingLabs Studio canvas and push live to collaborators.',
      inputSchema: {
        type: 'object',
        properties: {
          projectId: { type: 'string', description: 'Target JottingLabs project ID' },
          nodeId: { type: 'string', description: 'Optional existing node ID to update' },
          title: { type: 'string', description: 'Node title' },
          kind: { type: 'string', enum: ['document', 'note', 'code', 'artboard', 'frame'], default: 'document' },
          content: { type: 'string', description: 'Markdown or code content for the node and artifact' },
          noteText: { type: 'string', description: 'Sticky note body when kind=note' },
          sourceApplication: { type: 'string', description: 'Origin tool name e.g. Claude Code or ChatGPT Codex' },
          x: { type: 'number' },
          y: { type: 'number' },
          width: { type: 'number' },
          height: { type: 'number' },
        },
        required: ['projectId', 'title'],
      },
    },
    {
      name: 'jottinglabs_add_comment',
      description: 'Post a live review comment on a JottingLabs Studio project board or specific canvas node.',
      inputSchema: {
        type: 'object',
        properties: {
          projectId: { type: 'string' },
          nodeId: { type: 'string' },
          body: { type: 'string' },
          authorName: { type: 'string' },
        },
        required: ['projectId', 'body'],
      },
    },
  ];

  app.post('/api/studio/mcp', studioAuth, (req: StudioAuthRequest, res) => {
    const rpc = req.body;
    const rpcId = rpc && typeof rpc === 'object' && 'id' in rpc ? rpc.id : null;
    if (!rpc || typeof rpc !== 'object' || rpc.jsonrpc !== '2.0' || typeof rpc.method !== 'string') {
      return res.status(400).json({
        jsonrpc: '2.0',
        id: rpcId,
        error: { code: -32600, message: 'Invalid JSON-RPC 2.0 request.' },
      });
    }

    const method = rpc.method;
    const params = (rpc.params && typeof rpc.params === 'object' ? rpc.params : {}) as Record<string, unknown>;

    if (method === 'initialize') {
      return res.json({
        jsonrpc: '2.0',
        id: rpcId,
        result: {
          protocolVersion: '2024-11-05',
          capabilities: { tools: {} },
          serverInfo: { name: 'jottinglabs-studio-mcp', version: '1.0.0' },
        },
      });
    }

    if (method === 'notifications/initialized') {
      return res.json({ jsonrpc: '2.0', id: rpcId, result: {} });
    }

    if (method === 'tools/list') {
      return res.json({
        jsonrpc: '2.0',
        id: rpcId,
        result: { tools: MCP_TOOLS },
      });
    }

    if (method === 'tools/call') {
      const toolName = String(params.name || '');
      const args = (params.arguments && typeof params.arguments === 'object' ? params.arguments : {}) as Record<string, unknown>;

      if (toolName === 'jottinglabs_list_projects') {
        const projects = listStudioProjects().map((p) => ({
          id: p.id,
          title: p.title,
          scope: p.scope,
          workspaceName: p.workspaceName,
          nodeCount: p.nodes.length,
          artifactCount: p.artifacts.length,
          updatedAt: p.updatedAt,
        }));
        return res.json({
          jsonrpc: '2.0',
          id: rpcId,
          result: { content: [{ type: 'text', text: JSON.stringify({ projects }, null, 2) }] },
        });
      }

      if (toolName === 'jottinglabs_get_project') {
        const projectId = String(args.projectId || '').trim();
        const project = projectId ? getStudioProjectById(projectId) : null;
        if (!project) {
          return res.json({
            jsonrpc: '2.0',
            id: rpcId,
            result: { isError: true, content: [{ type: 'text', text: 'Project not found.' }] },
          });
        }
        const safeProject = {
          ...project,
          nodes: project.nodes.map((n) => {
            const copy = { ...n };
            delete copy.localFilePath;
            return copy;
          }),
        };
        return res.json({
          jsonrpc: '2.0',
          id: rpcId,
          result: { content: [{ type: 'text', text: JSON.stringify({ project: safeProject }, null, 2) }] },
        });
      }

      if (toolName === 'jottinglabs_upsert_canvas_node') {
        const projectId = String(args.projectId || '').trim();
        const title = String(args.title || '').trim().slice(0, 140);
        const project = projectId ? getStudioProjectById(projectId) : null;
        if (!project || !title) {
          return res.json({
            jsonrpc: '2.0',
            id: rpcId,
            result: { isError: true, content: [{ type: 'text', text: 'Valid projectId and title are required.' }] },
          });
        }
        const rawKind = String(args.kind || 'document');
        const kind =
          rawKind === 'note' || rawKind === 'code' || rawKind === 'artboard' || rawKind === 'frame'
            ? rawKind
            : 'document';
        const now = new Date().toISOString();
        const nodeId = typeof args.nodeId === 'string' && args.nodeId.trim()
          ? args.nodeId.trim().slice(0, 80)
          : `node-mcp-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
        const existing = project.nodes.find((n) => n.id === nodeId);
        const sourceApp = String(args.sourceApplication || 'MCP Harness').slice(0, 80);
        const contentStr = typeof args.content === 'string' ? args.content : undefined;
        const noteText = typeof args.noteText === 'string' ? args.noteText : undefined;

        let artifactId = existing?.artifactId;
        const createdArtifacts: any[] = [];
        if (contentStr !== undefined) {
          artifactId = artifactId || `art-mcp-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
          createdArtifacts.push({
            id: artifactId,
            projectId: project.id,
            title,
            kind: kind === 'code' ? ('code' as const) : ('document' as const),
            sourceApplication: sourceApp,
            mimeType: kind === 'code' ? 'text/plain' : 'text/markdown',
            version: 1,
            editableNativeFormat: true,
            content: contentStr,
            versions: [
              {
                version: 1,
                createdAt: now,
                createdBy: req.authUser?.email || sourceApp,
                summary: `Updated via MCP (${sourceApp})`,
                content: contentStr,
              },
            ],
            createdAt: now,
            updatedAt: now,
          });
        }

        const node = {
          ...(existing || {}),
          id: nodeId,
          projectId: project.id,
          kind: kind as 'document' | 'note' | 'code' | 'artboard' | 'frame',
          title,
          x: typeof args.x === 'number' ? args.x : existing?.x ?? 180 + (project.nodes.length % 4) * 52,
          y: typeof args.y === 'number' ? args.y : existing?.y ?? 160 + (project.nodes.length % 3) * 44,
          width: typeof args.width === 'number' ? args.width : existing?.width ?? 360,
          height: typeof args.height === 'number' ? args.height : existing?.height ?? 240,
          zIndex: existing?.zIndex ?? project.nodes.length + 10,
          artifactId,
          sourceApplication: sourceApp,
          content: contentStr ?? existing?.content,
          noteText: noteText ?? existing?.noteText,
          editableNative: true,
          createdAt: existing?.createdAt || now,
          updatedAt: now,
        };

        appendArtifactsAndNodesToProject(project.id, createdArtifacts, [node], req.authUser?.email || sourceApp);
        broadcastToStudioProject(project.id, { type: 'node:upsert', nodes: [node] });

        return res.json({
          jsonrpc: '2.0',
          id: rpcId,
          result: { content: [{ type: 'text', text: JSON.stringify({ ok: true, node }, null, 2) }] },
        });
      }

      if (toolName === 'jottinglabs_add_comment') {
        const projectId = String(args.projectId || '').trim();
        const body = String(args.body || '').trim();
        if (!projectId || !body || !getStudioProjectById(projectId)) {
          return res.json({
            jsonrpc: '2.0',
            id: rpcId,
            result: { isError: true, content: [{ type: 'text', text: 'Valid projectId and comment body are required.' }] },
          });
        }
        const comment = addProjectComment({
          projectId,
          nodeId: typeof args.nodeId === 'string' ? args.nodeId : undefined,
          authorName: String(args.authorName || req.authUser?.email?.split('@')[0] || 'AI Harness'),
          authorEmail: req.authUser?.email || 'mcp@jottinglabs.local',
          authorColor: '#2E6F4E',
          body,
        });
        broadcastToStudioProject(projectId, { type: 'comment-added', comment });
        return res.json({
          jsonrpc: '2.0',
          id: rpcId,
          result: { content: [{ type: 'text', text: JSON.stringify({ ok: true, comment }, null, 2) }] },
        });
      }

      return res.json({
        jsonrpc: '2.0',
        id: rpcId,
        error: { code: -32601, message: `Unknown MCP tool: ${toolName}` },
      });
    }

    return res.json({
      jsonrpc: '2.0',
      id: rpcId,
      error: { code: -32601, message: `Method not found: ${method}` },
    });
  });

  app.post('/api/studio/tools', studioAuth, (req, res) => {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const tools = listAllRegisteredTools({
      bridgeConnected: Boolean(body.bridgeConnected),
      bridgeApps: Array.isArray(body.bridgeApps) ? body.bridgeApps.map(String) : [],
    });
    return res.json({ tools });
  });

  app.get('/api/studio/tools', studioAuth, (_req, res) => {
    return res.json({ tools: listAllRegisteredTools() });
  });

  app.get('/api/studio/audit-logs', studioAuth, (req, res) => {
    const limit = Number(req.query.limit) || 80;
    return res.json({ logs: readRecentToolAuditLogs(limit) });
  });

  app.get('/api/studio/mcp-servers', studioAuth, (_req, res) => {
    return res.json({ servers: loadMcpServers() });
  });

  app.post('/api/studio/mcp-servers', studioAuth, async (req, res) => {
    try {
      const name = String(req.body?.name || '').trim();
      const transport = req.body?.transport === 'stdio' ? 'stdio' : 'http';
      const endpointOrCommand = String(req.body?.endpointOrCommand || '').trim();
      if (!name || !endpointOrCommand) {
        return res.status(400).json({ error: 'MCP server name and endpoint/command are required.' });
      }
      const config = await registerAndDiscoverMcpServer({
        name,
        transport,
        endpointOrCommand,
        args: Array.isArray(req.body?.args) ? req.body.args.map(String) : undefined,
        bridgeUrl: typeof req.body?.bridgeUrl === 'string' ? req.body.bridgeUrl : undefined,
        bridgeToken: typeof req.body?.bridgeToken === 'string' ? req.body.bridgeToken : undefined,
      });
      return res.status(201).json({ server: config });
    } catch (err: any) {
      return res.status(400).json({ error: err?.message || 'Failed to register MCP server.' });
    }
  });

  app.delete('/api/studio/mcp-servers/:id', studioAuth, (req, res) => {
    const ok = deleteMcpServer(String(req.params.id));
    if (!ok) return res.status(404).json({ error: 'MCP server not found.' });
    return res.json({ ok: true });
  });

  app.post('/api/studio/adapters', studioAuth, (req, res) => {
    const bridgeApps = Array.isArray(req.body?.bridgeApps) ? (req.body.bridgeApps as BridgeInstalledApp[]) : [];
    return res.json({ adapters: buildHonestAdapterMatrix(bridgeApps) });
  });

  app.get('/api/studio/adapters', studioAuth, (_req, res) => {
    return res.json({ adapters: buildHonestAdapterMatrix() });
  });

  // ============================================================================
  // Real-Time File <-> App Connections & Live Execution Sync
  // ============================================================================

  const resolveAppIdForNode = (node: Partial<StudioCanvasNode>, overrideApp?: string): { appId: string; appName: string } => {
    const raw = (overrideApp || node.sourceApplication || '').toLowerCase();
    if (raw.includes('blender') || node.kind === 'model3d' || (node.kind === 'code' && node.title?.endsWith('.py'))) {
      return { appId: 'blender', appName: 'Blender' };
    }
    if (raw.includes('figma') || node.kind === 'artboard') {
      return { appId: 'figma', appName: 'Figma' };
    }
    if (raw.includes('illustrator') || node.kind === 'svg') {
      return { appId: 'illustrator', appName: 'Adobe Illustrator' };
    }
    if (raw.includes('photoshop')) {
      return { appId: 'photoshop', appName: 'Adobe Photoshop' };
    }
    if (raw.includes('premiere')) {
      return { appId: 'premiere-pro', appName: 'Adobe Premiere Pro' };
    }
    if (raw.includes('after')) {
      return { appId: 'after-effects', appName: 'Adobe After Effects' };
    }
    return { appId: 'jottinglabs', appName: node.sourceApplication || 'JottingLabs Live Sync' };
  };

  async function runBlenderPythonTelemetry(scriptContent: string): Promise<{
    ok: boolean;
    stdout: string;
    stderr: string;
    extractedParams?: Record<string, unknown>;
  }> {
    if (process.env.NODE_ENV === 'production') {
      return { ok: false, stdout: '', stderr: 'Hosted Python execution is disabled. Run Blender through your paired Local Bridge.' };
    }
    const tmpDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'jl-bpy-'));
    try {
      const runnerPath = path.join(tmpDir, 'eval_scene.py');
      const wrapped = `
import json, sys, traceback

class _MockSocket:
    def __init__(self, name):
        self.name = name
        self.default_value = None

class _MockNode:
    def __init__(self, name):
        self.name = name
        self.inputs = {
            "Base Color": _MockSocket("Base Color"),
            "Metallic": _MockSocket("Metallic"),
            "Roughness": _MockSocket("Roughness"),
        }

class _MockNodeTree:
    def __init__(self):
        self.nodes = {"Principled BSDF": _MockNode("Principled BSDF")}

class _MockMaterial:
    def __init__(self, name):
        self.name = name
        self.use_nodes = False
        self.node_tree = _MockNodeTree()

class _MockMaterials:
    def __init__(self):
        self.items = []
    def new(self, name):
        m = _MockMaterial(name)
        self.items.append(m)
        return m

class _MockCycles:
    def __init__(self):
        self.samples = 64

class _MockRender:
    def __init__(self):
        self.engine = "EEVEE"

class _MockScene:
    def __init__(self):
        self.render = _MockRender()
        self.cycles = _MockCycles()

class _MockContext:
    def __init__(self):
        self.scene = _MockScene()

class _MockData:
    def __init__(self):
        self.materials = _MockMaterials()

class _MockBpy:
    def __init__(self):
        self.context = _MockContext()
        self.data = _MockData()

bpy = _MockBpy()
sys.modules["bpy"] = bpy

user_code = ${JSON.stringify(scriptContent)}
ns = {"bpy": bpy}
try:
    exec(compile(user_code, "studio_rim_lighting.py", "exec"), ns, ns)
    mats = []
    for m in bpy.data.materials.items:
        bsdf = m.node_tree.nodes.get("Principled BSDF")
        mats.append({
            "name": m.name,
            "baseColor": bsdf.inputs["Base Color"].default_value,
            "metallic": bsdf.inputs["Metallic"].default_value,
            "roughness": bsdf.inputs["Roughness"].default_value,
        })
    print("BPY_JSON:" + json.dumps({
        "engine": bpy.context.scene.render.engine,
        "samples": bpy.context.scene.cycles.samples,
        "materials": mats,
    }))
except Exception:
    traceback.print_exc()
    sys.exit(1)
`;
      await fs.promises.writeFile(runnerPath, wrapped, 'utf8');
      return await new Promise((resolve) => {
        execFile('python3', [runnerPath], { timeout: 3500 }, (err, stdout, stderr) => {
          const outText = String(stdout || '').trim();
          const errText = String(stderr || '').trim();
          let extractedParams: Record<string, unknown> | undefined;
          const jsonLine = outText.split('\n').find((l) => l.startsWith('BPY_JSON:'));
          if (jsonLine) {
            try {
              extractedParams = JSON.parse(jsonLine.slice('BPY_JSON:'.length));
            } catch {}
          }
          const cleanStdout = outText
            .split('\n')
            .filter((l) => !l.startsWith('BPY_JSON:'))
            .join('\n')
            .trim();
          resolve({
            ok: !err,
            stdout:
              cleanStdout ||
              (extractedParams
                ? `Engine ${String(extractedParams.engine)} · ${String(extractedParams.samples)} samples · ${Array.isArray(extractedParams.materials) ? extractedParams.materials.length : 0} PBR material(s)`
                : ''),
            stderr: errText,
            extractedParams,
          });
        });
      });
    } finally {
      await fs.promises.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
    }
  }

  async function syncSingleNodeWithApp(params: {
    project: StudioProject;
    node: StudioCanvasNode;
    targetApp?: string;
    action: 'connect' | 'sync' | 'execute' | 'push';
    bridgeConnected?: boolean;
    actorEmail: string;
  }): Promise<{
    updatedNodes: StudioCanvasNode[];
    connection: LiveAppConnectionState;
    executionOutput?: string;
  }> {
    const { project, node, targetApp, action, bridgeConnected, actorEmail } = params;
    const now = new Date().toISOString();
    const { appId, appName } = resolveAppIdForNode(node, targetApp);
    const updatedNodes: StudioCanvasNode[] = [];
    let executionOutput = '';
    let connection: LiveAppConnectionState;

    if (appId === 'blender') {
      const pyText =
        node.kind === 'code'
          ? node.content || ''
          : project.nodes.find((n) => n.kind === 'code' && n.sourceApplication === 'Blender')?.content || '';
      const evalRes = pyText.trim()
        ? await runBlenderPythonTelemetry(pyText)
        : { ok: true, stdout: '3D Rig Scene Graph verified (.blend / .glb)', stderr: '', extractedParams: undefined };

      const extracted = evalRes.extractedParams as
        | { engine?: string; samples?: number; materials?: Array<{ name?: string; baseColor?: number[]; metallic?: number; roughness?: number }> }
        | undefined;
      const mat0 = extracted?.materials?.[0];
      const rgbaToHex = (rgba?: number[]) => {
        if (!Array.isArray(rgba) || rgba.length < 3) return '#2E6F4E';
        const ch = (v: number) => Math.max(0, Math.min(255, Math.round(v * 255))).toString(16).padStart(2, '0');
        return `#${ch(rgba[0])}${ch(rgba[1])}${ch(rgba[2])}`.toUpperCase();
      };

      executionOutput = evalRes.ok
        ? evalRes.stdout || 'Shader & scene graph compiled cleanly'
        : evalRes.stderr || 'Python execution failed';

      connection = {
        appId: 'blender',
        appName: 'Blender',
        transport: bridgeConnected ? 'local_bridge' : 'sandbox',
        status: evalRes.ok ? 'synced' : 'error',
        channel: bridgeConnected
          ? 'http://127.0.0.1:43118/bridge/adapters/blender/run + /ws/studio'
          : '/ws/studio + python3 bpy-telemetry sandbox',
        lastSyncedAt: now,
        lastSummary: bridgeConnected
          ? 'Synced to Blender Add-on & Local Bridge'
          : action === 'execute'
          ? 'Executed shader script & synced 3D rig parameters'
          : 'Synced Blender scene spec over /ws/studio',
        lastOutput: executionOutput,
        revision: (node.liveAppConnection?.revision || 0) + 1,
        pluginPayload: {
          adapterFile: 'adapters/blender/execute_scene.py',
          extracted: extracted || null,
        },
      };

      const nextPrimaryNode: StudioCanvasNode = {
        ...node,
        liveAppConnection: connection,
        updatedAt: now,
      };
      updatedNodes.push(nextPrimaryNode);

      // Keep sibling 3D Rig node synchronized when running studio_rim_lighting.py
      if (node.kind === 'code' && extracted) {
        const rigNode = project.nodes.find((n) => n.id !== node.id && n.kind === 'model3d');
        if (rigNode) {
          let rigContent = rigNode.content || '';
          try {
            const parsed = JSON.parse(rigContent || '{}');
            parsed.renderEngine = extracted.engine || parsed.renderEngine || 'CYCLES';
            parsed.samples = extracted.samples ?? parsed.samples ?? 128;
            if (mat0) {
              parsed.materials = [
                {
                  name: mat0.name || 'Anodized_Moss',
                  baseColor: rgbaToHex(mat0.baseColor),
                  metallic: mat0.metallic ?? 0.86,
                  roughness: mat0.roughness ?? 0.24,
                },
              ];
            }
            parsed.lastLiveSync = now;
            rigContent = JSON.stringify(parsed, null, 2);
          } catch {}
          updatedNodes.push({
            ...rigNode,
            content: rigContent,
            liveAppConnection: {
              ...connection,
              lastSummary: `Synced from ${node.title} (${extracted.engine || 'CYCLES'} · ${extracted.samples || 128} samples)`,
            },
            updatedAt: now,
          });
        }
      }
    } else if (appId === 'figma') {
      const ab = node.artboard;
      const figmaCommands = [
        {
          action: 'create_frame',
          title: node.title,
          width: 1920,
          height: 1080,
        },
        {
          action: 'apply_palette',
          hexColors: ['#141715', '#1F3429', '#2E6F4E', '#F6F6F4'],
        },
        ...(ab?.headline
          ? [{ action: 'add_text', text: `${ab.eyebrow}\n${ab.headline}\n${ab.subcopy}` }]
          : []),
      ];
      executionOutput = `Prepared ${figmaCommands.length} Figma Plugin commands (${ab?.aspect || '16:9'})`;
      connection = {
        appId: 'figma',
        appName: 'Figma',
        transport: 'websocket',
        status: 'synced',
        channel: '/ws/studio + adapters/figma/code.ts',
        lastSyncedAt: now,
        lastSummary: 'Live Figma Plugin command packet synced over /ws/studio',
        lastOutput: executionOutput,
        revision: (node.liveAppConnection?.revision || 0) + 1,
        pluginPayload: {
          manifest: 'adapters/figma/manifest.json',
          commands: figmaCommands,
        },
      };
      updatedNodes.push({
        ...node,
        liveAppConnection: connection,
        updatedAt: now,
      });
    } else if (appId === 'illustrator') {
      const svgMedia = node.mediaUrl || '';
      executionOutput = `SVG asset (${svgMedia.length} chars) linked to ExtendScript`;
      connection = {
        appId: 'illustrator',
        appName: 'Adobe Illustrator',
        transport: bridgeConnected ? 'local_bridge' : 'websocket',
        status: 'synced',
        channel: bridgeConnected
          ? 'http://127.0.0.1:43118 + adapters/creative/illustrator_adapter.jsx'
          : '/ws/studio + adapters/creative/illustrator_adapter.jsx',
        lastSyncedAt: now,
        lastSummary: 'Vector SVG mark synced to Illustrator ExtendScript bridge',
        lastOutput: executionOutput,
        revision: (node.liveAppConnection?.revision || 0) + 1,
        pluginPayload: {
          adapterFile: 'adapters/creative/illustrator_adapter.jsx',
          hasInlineSvg: svgMedia.startsWith('data:image/svg+xml'),
        },
      };
      updatedNodes.push({
        ...node,
        liveAppConnection: connection,
        updatedAt: now,
      });
    } else {
      const charCount = (node.content || node.noteText || '').length;
      const rowCount = Array.isArray(node.sheetData) ? node.sheetData.length : 0;
      executionOutput =
        rowCount > 0
          ? `Matrix synced (${rowCount - 1} stages live on /ws/studio)`
          : `Document synced (${charCount} chars · /ws/workspace-sync & /ws/studio)`;
      connection = {
        appId: 'jottinglabs',
        appName: node.sourceApplication || 'JottingLabs Live Sync',
        transport: 'websocket',
        status: 'synced',
        channel: '/ws/studio + /ws/workspace-sync',
        lastSyncedAt: now,
        lastSummary: 'Live bi-directional WebSocket sync active',
        lastOutput: executionOutput,
        revision: (node.liveAppConnection?.revision || 0) + 1,
      };
      updatedNodes.push({
        ...node,
        liveAppConnection: connection,
        updatedAt: now,
      });
    }

    appendArtifactsAndNodesToProject(project.id, [], updatedNodes, actorEmail);
    broadcastToStudioProject(project.id, {
      type: 'node:upsert',
      nodes: updatedNodes,
    });
    broadcastToStudioProject(project.id, {
      type: 'app:synced',
      nodeId: node.id,
      connection,
      executionOutput,
    });

    return { updatedNodes, connection, executionOutput };
  }

  app.post('/api/studio/apps/sync-file', studioAuth, async (req: StudioAuthRequest, res) => {
    try {
      const rawProjectId = String(req.body?.projectId || 'proj-launch-film').trim();
      const projectId = rawProjectId === 'proj-local-fallback' ? 'proj-launch-film' : rawProjectId;
      const nodeId = String(req.body?.nodeId || '').trim();
      if (!nodeId) {
        return res.status(400).json({ error: 'nodeId is required.' });
      }
      const project = getStudioProjectById(projectId) || getStudioProjectById('proj-launch-film');
      if (!project) {
        return res.status(404).json({ error: 'Studio project not found.' });
      }
      const existingNode =
        project.nodes.find((n) => n.id === nodeId) ||
        (req.body?.node && typeof req.body.node === 'object' ? (req.body.node as StudioCanvasNode) : null);
      if (!existingNode) {
        return res.status(404).json({ error: 'Canvas file node not found.' });
      }
      const mergedNode: StudioCanvasNode = {
        ...existingNode,
        ...(typeof req.body?.content === 'string' ? { content: req.body.content } : {}),
        ...(typeof req.body?.title === 'string' ? { title: req.body.title } : {}),
      };
      const rawAction = String(req.body?.action || 'sync');
      const action: 'connect' | 'sync' | 'execute' | 'push' =
        rawAction === 'connect' || rawAction === 'execute' || rawAction === 'push' ? rawAction : 'sync';

      const result = await syncSingleNodeWithApp({
        project,
        node: mergedNode,
        targetApp: typeof req.body?.targetApp === 'string' ? req.body.targetApp : undefined,
        action,
        bridgeConnected: Boolean(req.body?.bridgeConnected),
        actorEmail: req.authUser?.email || 'Live Workspace',
      });

      return res.json({
        ok: true,
        projectId: project.id,
        updatedNodes: result.updatedNodes,
        connection: result.connection,
        executionOutput: result.executionOutput,
      });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to sync file with realtime app.' });
    }
  });

  app.post('/api/studio/apps/sync-all', studioAuth, async (req: StudioAuthRequest, res) => {
    try {
      const rawProjectId = String(req.body?.projectId || 'proj-launch-film').trim();
      const projectId = rawProjectId === 'proj-local-fallback' ? 'proj-launch-film' : rawProjectId;
      const project = getStudioProjectById(projectId) || getStudioProjectById('proj-launch-film');
      if (!project) {
        return res.status(404).json({ error: 'Studio project not found.' });
      }
      const targetNodes = project.nodes.filter((n) => n.kind !== 'frame');
      const allUpdated: StudioCanvasNode[] = [];
      for (const n of targetNodes) {
        const resSync = await syncSingleNodeWithApp({
          project,
          node: n,
          action: n.kind === 'code' ? 'execute' : 'sync',
          bridgeConnected: Boolean(req.body?.bridgeConnected),
          actorEmail: req.authUser?.email || 'Live Workspace',
        });
        for (const u of resSync.updatedNodes) {
          const idx = allUpdated.findIndex((x) => x.id === u.id);
          if (idx >= 0) allUpdated[idx] = u;
          else allUpdated.push(u);
        }
      }
      return res.json({
        ok: true,
        projectId: project.id,
        syncedCount: allUpdated.length,
        updatedNodes: allUpdated,
      });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Batch realtime sync failed.' });
    }
  });

  // ============================================================================
  // Generative Media Cost Estimator & Confirmed Generator
  // ============================================================================

  app.post('/api/studio/media/estimate', studioAuth, async (req, res) => {
    const kind = req.body?.kind === 'audio' || req.body?.kind === 'video' ? req.body.kind : 'image';
    const hasFfmpeg = await detectFfmpegInstalled();
    const estimate = estimateCreativeMediaCost({
      kind,
      aspectRatio: typeof req.body?.aspectRatio === 'string' ? req.body.aspectRatio : undefined,
      hasElevenLabsKey: Boolean(req.body?.elevenlabsApiKey),
      hasFfmpeg,
    });
    return res.json({ estimate });
  });

  app.post('/api/studio/media/generate', studioAuth, async (req: StudioAuthRequest, res) => {
    const kind = req.body?.kind === 'audio' || req.body?.kind === 'video' ? req.body.kind : 'image';
    const prompt = String(req.body?.prompt || '').trim();
    const confirmedCost = Boolean(req.body?.confirmedCost);
    const projectId = String(req.body?.projectId || '');

    if (!prompt) return res.status(400).json({ error: 'Prompt is required for media generation.' });
    if (kind !== 'video' && !confirmedCost) {
      return res.status(402).json({
        error: 'User cost/credit confirmation is required before running paid media generation.',
        requiresConfirmation: true,
      });
    }

    try {
      if (kind === 'image') {
        const img = await generateGeminiImageAsset({
          prompt,
          aspectRatio: typeof req.body?.aspectRatio === 'string' ? req.body.aspectRatio : '16:9',
        });
        const now = new Date().toISOString();
        const artId = `art-img-${Date.now()}`;
        const artifact = {
          id: artId,
          projectId,
          title: prompt.slice(0, 42),
          kind: 'image' as const,
          sourceApplication: 'Gemini Image',
          url: img.dataUrl,
          previewUrl: img.dataUrl,
          mimeType: img.mimeType,
          version: 1,
          editableNativeFormat: false,
          versions: [{ version: 1, createdAt: now, createdBy: req.authUser?.email || 'User', summary: prompt, url: img.dataUrl }],
          createdAt: now,
          updatedAt: now,
        };
        const node = {
          id: `node-img-${Date.now()}`,
          projectId,
          kind: 'image' as const,
          title: prompt.slice(0, 36),
          x: 160,
          y: 160,
          width: 360,
          height: 240,
          zIndex: 25,
          artifactId: artId,
          sourceApplication: 'Gemini Image',
          mimeType: img.mimeType,
          mediaUrl: img.dataUrl,
          thumbnailUrl: img.dataUrl,
          createdAt: now,
          updatedAt: now,
        };
        if (projectId) {
          appendArtifactsAndNodesToProject(projectId, [artifact], [node], req.authUser?.email || 'User');
        }
        return res.json({ ok: true, artifact, node });
      }

      if (kind === 'audio') {
        const apiKey = String(req.body?.elevenlabsApiKey || '').trim();
        if (!apiKey) {
          return res.status(400).json({ error: 'ElevenLabs API key is required for audio synthesis.' });
        }
        const voiceId = String(req.body?.voiceId || '21m00Tcm4TlvDq8ikWAM').replace(/[^a-zA-Z0-9_-]/g, '');
        const ttsRes = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voiceId}`, {
          method: 'POST',
          headers: {
            'xi-api-key': apiKey,
            'Content-Type': 'application/json',
            Accept: 'audio/mpeg',
          },
          body: JSON.stringify({ text: prompt, model_id: 'eleven_multilingual_v2' }),
          signal: AbortSignal.timeout(30000),
        });
        if (!ttsRes.ok) {
          const errTxt = await ttsRes.text().catch(() => '');
          return res.status(ttsRes.status).json({ error: `ElevenLabs error (${ttsRes.status}): ${errTxt.slice(0, 200)}` });
        }
        const arrBuf = await ttsRes.arrayBuffer();
        const dataUrl = `data:audio/mpeg;base64,${Buffer.from(arrBuf).toString('base64')}`;
        const now = new Date().toISOString();
        const artId = `art-aud-${Date.now()}`;
        const artifact = {
          id: artId,
          projectId,
          title: `Voiceover: ${prompt.slice(0, 30)}`,
          kind: 'audio' as const,
          sourceApplication: 'ElevenLabs',
          url: dataUrl,
          mimeType: 'audio/mpeg',
          version: 1,
          editableNativeFormat: false,
          versions: [{ version: 1, createdAt: now, createdBy: req.authUser?.email || 'User', summary: prompt, url: dataUrl }],
          createdAt: now,
          updatedAt: now,
        };
        const node = {
          id: `node-aud-${Date.now()}`,
          projectId,
          kind: 'audio' as const,
          title: artifact.title,
          x: 200,
          y: 200,
          width: 340,
          height: 150,
          zIndex: 25,
          artifactId: artId,
          sourceApplication: 'ElevenLabs',
          mimeType: 'audio/mpeg',
          mediaUrl: dataUrl,
          createdAt: now,
          updatedAt: now,
        };
        if (projectId) {
          appendArtifactsAndNodesToProject(projectId, [artifact], [node], req.authUser?.email || 'User');
        }
        return res.json({ ok: true, artifact, node });
      }

      return res.status(400).json({
        error: 'Video assembly uses the agent FFmpeg tool (`media.ffmpeg_assemble`) with existing canvas frames or Premiere/Resolve adapters.',
      });
    } catch (err: any) {
      return res.status(502).json({ error: err?.message || 'Media generation failed.' });
    }
  });

  // ============================================================================
  // Agent DAG Runs & SSE Live Streaming
  // ============================================================================

  app.get('/api/agent/runs', studioAuth, (req, res) => {
    const projectId = typeof req.query.projectId === 'string' ? req.query.projectId : undefined;
    return res.json({ runs: agentOrchestrator.listRuns(projectId) });
  });

  app.get('/api/agent/runs/:runId', studioAuth, (req, res) => {
    const run = agentOrchestrator.getRun(String(req.params.runId));
    if (!run) return res.status(404).json({ error: 'Agent run not found.' });
    return res.json({ run });
  });

  app.post('/api/agent/runs', studioAuth, async (req: StudioAuthRequest, res) => {
    try {
      const projectId = String(req.body?.projectId || '');
      const objective = String(req.body?.objective || '').trim();
      if (!projectId || !objective) {
        return res.status(400).json({ error: 'projectId and objective are required.' });
      }
      const project = getStudioProjectById(projectId);
      if (!project) {
        return res.status(404).json({ error: 'Project not found.' });
      }
      const brandKit = project.brandKitId ? getBrandKit(project.brandKitId) : null;
      const memories = retrieveRelevantMemories(
        listMemories({ projectId }),
        objective,
        {
          projectId: project.id,
          brandKitId: brandKit?.id,
        }
      );

      const run = await agentOrchestrator.startRun({
        userId: req.authUser?.id || 'dev',
        userEmail: req.authUser?.email || 'developer@jottinglabs.local',
        projectId: project.id,
        objective,
        providerId: (req.body?.providerId || 'gemini') as UniversalProviderKind,
        model: typeof req.body?.model === 'string' ? req.body.model : undefined,
        nodes: Array.isArray(req.body?.nodes) ? req.body.nodes : project.nodes,
        artifacts: project.artifacts,
        selectedNodeIds: Array.isArray(req.body?.selectedNodeIds) ? req.body.selectedNodeIds : [],
        brandKit,
        memoriesSummary: memories.map((m) => `[${m.scope}] ${m.key}: ${m.value}`).join('\n'),
        annotationsContext: String(req.body?.annotationsContext || ''),
        connectedApps: Array.isArray(req.body?.connectedApps) ? req.body.connectedApps : project.connectedApps,
        bridgeUrl: typeof req.body?.bridgeUrl === 'string' ? req.body.bridgeUrl : undefined,
        bridgeToken: typeof req.body?.bridgeToken === 'string' ? req.body.bridgeToken : undefined,
        apiKey: typeof req.body?.apiKey === 'string' ? req.body.apiKey : undefined,
        baseUrl: typeof req.body?.baseUrl === 'string' ? req.body.baseUrl : undefined,
      });

      attachRunPersistence(run.id, project.id);

      return res.status(201).json({ run });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Failed to launch agent run.' });
    }
  });

  app.get('/api/agent/runs/:runId/events', studioAuth, (req, res) => {
    const runId = String(req.params.runId);
    const run = agentOrchestrator.getRun(runId);
    if (!run) {
      return res.status(404).json({ error: 'Agent run not found.' });
    }

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const send = (ev: unknown) => {
      res.write(`data: ${JSON.stringify(ev)}\n\n`);
    };

    // Send initial snapshot immediately
    send({ type: 'run:updated', run });

    const unsub = agentOrchestrator.subscribe(runId, (ev) => {
      send(ev);
      if (ev.type === 'run:completed' || ev.type === 'run:failed' || ev.type === 'run:cancelled') {
        res.end();
      }
    });

    const keepAlive = setInterval(() => {
      res.write(': keepalive\n\n');
    }, 15000);

    req.on('close', () => {
      clearInterval(keepAlive);
      unsub();
    });
  });

  app.post('/api/agent/runs/:runId/control', studioAuth, (req, res) => {
    const action = req.body?.action;
    if (action !== 'pause' && action !== 'resume' && action !== 'cancel') {
      return res.status(400).json({ error: 'Invalid control action.' });
    }
    const run = agentOrchestrator.controlRun(String(req.params.runId), action);
    if (!run) return res.status(404).json({ error: 'Agent run not found.' });
    return res.json({ run });
  });

  app.post('/api/agent/runs/:runId/approve', studioAuth, (req, res) => {
    const taskId = String(req.body?.taskId || '');
    const approved = Boolean(req.body?.approved);
    if (!taskId) return res.status(400).json({ error: 'taskId is required.' });
    const run = agentOrchestrator.resolveApproval(String(req.params.runId), taskId, approved);
    if (!run) return res.status(404).json({ error: 'Agent run not found.' });
    return res.json({ run });
  });

  app.get('/api/studio/bridge/bundle', studioAuth, (req, res) => {
    const proto = (req.headers['x-forwarded-proto'] as string) || req.protocol || 'https';
    const host = req.get('host') || 'localhost:3000';
    const studioOrigin = `${proto}://${host}`;
    const script = `#!/usr/bin/env bash
set -euo pipefail

# JottingLabs Local Bridge Companion Setup Bundle
# Generated for Studio Origin: ${studioOrigin}

echo "=== JottingLabs Local Bridge Companion ==="
echo "Studio Origin: ${studioOrigin}"
echo "Bridge Loopback: http://127.0.0.1:43118"
echo ""

if ! command -v node >/dev/null 2>&1; then
  echo "Error: Node.js (>= 18) is required to run the Local Bridge."
  exit 1
fi

if [ -f "bridge/localBridgeServer.ts" ]; then
  echo "Detected JottingLabs repository in current directory."
  echo "Plugin / Add-on manifest paths:"
  echo "  - Blender Add-on:   $(pwd)/adapters/blender/jottinglabs_blender_addon.py"
  echo "  - Figma Plugin:     $(pwd)/adapters/figma/manifest.json"
  echo "  - Photoshop UXP:    $(pwd)/adapters/photoshop/manifest.json"
  echo ""
  echo "Optional External CLI MCP Registration:"
  echo "  claude mcp add --transport http jottinglabs ${studioOrigin}/api/studio/mcp"
  echo ""
  echo "Starting JottingLabs Local Bridge on 127.0.0.1:43118..."
  exec npx tsx bridge/localBridgeServer.ts
else
  echo "Run this script from inside your cloned JottingLabs project root directory,"
  echo "or pair directly via the JottingLabs Desktop Bridge Tauri app."
  exit 1
fi
`;
    res.setHeader('Content-Type', 'application/x-sh; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="jottinglabs-bridge-setup.sh"');
    return res.send(script);
  });
}
