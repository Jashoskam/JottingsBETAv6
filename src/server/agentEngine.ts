import {inputsForStep} from './artifactFlow';
import { validatePlan } from '../lib/agent/validatePlan';
import { stateDirectory } from './stateDirectory';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import type {
  AgentRunRecord,
  AgentStreamEvent,
  AgentTaskNode,
  BrandKitConfig,
  StudioArtifact,
  StudioCanvasNode,
  UniversalProviderKind,
} from '../types/studio';
import { runUniversalCompletion } from './providerLayer';
import { executeRegisteredTool, listAllRegisteredTools, wrapUntrustedToolOutput } from './toolRegistry';

const AGENT_STORE_DIR = stateDirectory('.jottinglabs-agent');
const RUNS_FILE = path.join(AGENT_STORE_DIR, 'runs.json');

interface RuntimeRunControls {
  abortController: AbortController;
  paused: boolean;
  pauseResolvers: Array<() => void>;
  approvalResolvers: Map<string, (approved: boolean) => void>;
}

class AgentOrchestrator extends EventEmitter {
  private runs = new Map<string, AgentRunRecord>();
  private controls = new Map<string, RuntimeRunControls>();
  private loaded = false;

  private ensureLoaded() {
    if (this.loaded) return;
    this.loaded = true;
    try {
      fs.mkdirSync(AGENT_STORE_DIR, { recursive: true, mode: 0o700 });
      if (fs.existsSync(RUNS_FILE)) {
        const parsed = JSON.parse(fs.readFileSync(RUNS_FILE, 'utf8'));
        if (Array.isArray(parsed)) {
          for (const r of parsed as AgentRunRecord[]) {
            if (!r?.id) continue;
            // Recover interrupted runs cleanly across server restarts
            if (r.status === 'running' || r.status === 'planning') {
              r.status = 'paused';
              r.tasks = r.tasks.map((t) =>
                t.status === 'running' ? { ...t, status: 'pending' } : t
              );
            }
            this.runs.set(r.id, r);
          }
        }
      }
    } catch {
      // ignore corrupt state
    }
  }

  private persist() {
    try {
      fs.mkdirSync(AGENT_STORE_DIR, { recursive: true, mode: 0o700 });
      const list = Array.from(this.runs.values()).slice(-60);
      const temp = RUNS_FILE + '.tmp';
      fs.writeFileSync(temp, JSON.stringify(list, null, 2), { encoding: 'utf8', mode: 0o600 });
      fs.renameSync(temp, RUNS_FILE);
    } catch {
      // ignore disk write issue
    }
  }

  private emitEvent(runId: string, ev: AgentStreamEvent) {
    this.emit(`run:${runId}`, ev);
    this.persist();
  }

  listRuns(projectId?: string): AgentRunRecord[] {
    this.ensureLoaded();
    const all = Array.from(this.runs.values());
    return (projectId ? all.filter((r) => r.projectId === projectId) : all).sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  }

  getRun(runId: string): AgentRunRecord | null {
    this.ensureLoaded();
    return this.runs.get(runId) || null;
  }

  subscribe(runId: string, listener: (ev: AgentStreamEvent) => void): () => void {
    const channel = `run:${runId}`;
    this.on(channel, listener);
    return () => this.off(channel, listener);
  }

  controlRun(runId: string, action: 'pause' | 'resume' | 'cancel'): AgentRunRecord | null {
    this.ensureLoaded();
    const run = this.runs.get(runId);
    if (!run) return null;
    const ctrl = this.controls.get(runId);

    if (action === 'pause' && run.status === 'running') {
      run.status = 'paused';
      run.updatedAt = new Date().toISOString();
      if (ctrl) ctrl.paused = true;
      this.emitEvent(runId, { type: 'run:paused', run });
    } else if (action === 'resume' && run.status === 'paused') {
      run.status = 'running';
      run.updatedAt = new Date().toISOString();
      if (ctrl) {
        ctrl.paused = false;
        const waiters = ctrl.pauseResolvers.splice(0, ctrl.pauseResolvers.length);
        waiters.forEach((fn) => fn());
      }
      this.emitEvent(runId, { type: 'run:updated', run });
    } else if (action === 'cancel') {
      run.status = 'cancelled';
      run.updatedAt = new Date().toISOString();
      run.completedAt = run.updatedAt;
      run.tasks = run.tasks.map((t) =>
        t.status === 'pending' || t.status === 'running' || t.status === 'waiting_approval' || t.status === 'paused'
          ? { ...t, status: 'cancelled', completedAt: run.updatedAt }
          : t
      );
      if (ctrl) {
        ctrl.abortController.abort();
        ctrl.paused = false;
        ctrl.pauseResolvers.splice(0).forEach((fn) => fn());
        ctrl.approvalResolvers.forEach((resolveFn) => resolveFn(false));
        ctrl.approvalResolvers.clear();
      }
      this.emitEvent(runId, { type: 'run:cancelled', run });
    }
    return run;
  }

  resolveApproval(runId: string, taskId: string, approved: boolean): AgentRunRecord | null {
    this.ensureLoaded();
    const run = this.runs.get(runId);
    if (!run) return null;
    const ctrl = this.controls.get(runId);
    const task = run.tasks.find((t) => t.id === taskId);
    if (!task || task.status !== 'waiting_approval' || !ctrl?.approvalResolvers.has(taskId)) return run;
    task.approved = approved;
    if (!approved) {
      task.status = 'cancelled';
      task.error = 'Action denied by user confirmation gate.';
      task.completedAt = new Date().toISOString();
    } else {
      task.status = 'running';
    }
    const resolver = ctrl?.approvalResolvers.get(taskId);
    if (resolver) {
      ctrl?.approvalResolvers.delete(taskId);
      resolver(approved);
    }
    this.emitEvent(runId, { type: 'task:updated', runId, task });
    return run;
  }

  async startRun(params: {
    userId: string;
    userEmail: string;
    projectId: string;
    objective: string;
    providerId: UniversalProviderKind;
    model?: string;
    nodes: StudioCanvasNode[];
    artifacts: StudioArtifact[];
    selectedNodeIds: string[];
    brandKit?: BrandKitConfig | null;
    memoriesSummary: string;
    annotationsContext: string;
    connectedApps: string[];
    bridgeUrl?: string;
    bridgeToken?: string;
    apiKey?: string;
    baseUrl?: string;
    skipSummaryAi?: boolean;
    workflowStepsOverride?: Array<{
      id: string;
      title: string;
      toolId: string;
      dependsOn: string[];
      description: string;
      requiresApproval?: boolean;
      inputs?: Record<string, unknown>;
    }>;
  }): Promise<AgentRunRecord> {
    this.ensureLoaded();
    const now = new Date().toISOString();
    const runId = `run-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;

    const run: AgentRunRecord = {
      id: runId,
      projectId: params.projectId,
      userId: params.userId,
      objective: params.objective,
      providerId: params.providerId,
      model: params.model || 'default',
      status: 'planning',
      tasks: [],
      appBadges: params.connectedApps,
      createdAt: now,
      updatedAt: now,
    };

    const ctrl: RuntimeRunControls = {
      abortController: new AbortController(),
      paused: false,
      pauseResolvers: [],
      approvalResolvers: new Map(),
    };

    this.runs.set(runId, run);
    this.controls.set(runId, ctrl);
    this.emitEvent(runId, { type: 'run:created', run });

    // Execute planning + DAG execution asynchronously while streaming events
    // Give callers a chance to subscribe even if validation fails synchronously.
    setImmediate(() => {
      if (!ctrl.abortController.signal.aborted) void this.executeLifecycle(run, ctrl, params);
      else this.controls.delete(run.id);
    });
    return run;
  }

  private async waitIfPaused(run: AgentRunRecord, ctrl: RuntimeRunControls): Promise<boolean> {
    while (ctrl.paused && !ctrl.abortController.signal.aborted) {
      await new Promise<void>((resolve) => {
        ctrl.pauseResolvers.push(resolve);
      });
    }
    return !ctrl.abortController.signal.aborted && run.status !== 'cancelled';
  }

  private async executeLifecycle(
    run: AgentRunRecord,
    ctrl: RuntimeRunControls,
    params: Parameters<AgentOrchestrator['startRun']>[0]
  ) {
    const startedMs = Date.now();
    try {
      const bridgeReady = Boolean(params.bridgeUrl && params.bridgeToken);
      const availableTools = listAllRegisteredTools({
        bridgeConnected: bridgeReady,
        bridgeApps: params.connectedApps,
      });

      let plannedTasks: AgentTaskNode[] = [];

      if (params.workflowStepsOverride && params.workflowStepsOverride.length > 0) {
        const idMap = new Map<string, string>();
        for (const step of params.workflowStepsOverride) {
          idMap.set(step.id, `${run.id}-${step.id}`);
        }
        plannedTasks = params.workflowStepsOverride.map((step) => {
          const toolMeta = availableTools.find((t) => t.id === step.toolId);
          const requiresApproval =
            (Boolean(step.requiresApproval) ||
              toolMeta?.riskLevel === 'privileged' ||
              toolMeta?.riskLevel === 'destructive' ||
              step.toolId === 'media.generate_image');
          return {
            id: idMap.get(step.id)!,
            runId: run.id,
            projectId: params.projectId,
            title: step.title,
            actionSummary: step.description,
            toolId: step.toolId,
            dependencies: step.dependsOn.map((d) => idMap.get(d) ?? ''),
            requiredCapabilities: toolMeta?.requiredPermissions || ['read'],
            inputs: step.inputs || { prompt: `${params.objective} — ${step.title}` },
            status: 'pending',
            riskLevel: toolMeta?.riskLevel || 'safe',
            requiresApproval,
            estimatedCostLabel: step.toolId === 'media.generate_image' ? '1 Gemini Image call (paid tier API key)' : undefined,
            retryPolicy: { maxRetries: 1, backoffMs: 900 },
            attempts: 0,
            timeoutMs: toolMeta?.timeoutMs || 60000,
            createdAt: new Date().toISOString(),
          };
        });
      } else {
        plannedTasks = await this.planTasksForObjective(run, ctrl, params, availableTools);
      }

      if (ctrl.abortController.signal.aborted || run.status === 'cancelled') return;

      run.tasks = plannedTasks;
      const toolIds = new Set(availableTools.map(tool => tool.id));
      try {
        validatePlan(plannedTasks, toolIds);
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Invalid workflow';
        const unknown = new Set(plannedTasks.filter(t => !toolIds.has(t.toolId)).map(t => t.id));
        for (const task of plannedTasks) {
          task.status = 'failed';
          task.error = task.dependencies.some(id => unknown.has(id))
            ? 'Blocked by an invalid upstream dependency.' : message;
          task.completedAt = new Date().toISOString();
        }
        throw error;
      }
      run.status = 'running';
      run.updatedAt = new Date().toISOString();
      this.emitEvent(run.id, { type: 'run:updated', run });

      // Mutable working copies as artifacts/nodes accumulate across dependent steps
      const workingNodes = [...params.nodes];
      const workingArtifacts = [...params.artifacts];
      const stepOutputs = new Map<string,StudioArtifact[]>();

      // Dependency-aware parallel DAG loop
      while (true) {
        if (!(await this.waitIfPaused(run, ctrl))) break;

        const completedIds = new Set(run.tasks.filter((t) => t.status === 'completed').map((t) => t.id));
        const failedOrCancelledIds = new Set(
          run.tasks.filter((t) => t.status === 'failed' || t.status === 'cancelled').map((t) => t.id)
        );

        // Cascade dependency failure honestly — never execute downstream dependents of failed tasks
        let cascaded = false;
        for (const t of run.tasks) {
          if (t.status === 'pending' && t.dependencies.some((dep) => failedOrCancelledIds.has(dep))) {
            t.status = 'failed';
            t.error = 'Blocked because an upstream dependency task did not succeed.';
            t.completedAt = new Date().toISOString();
            this.emitEvent(run.id, { type: 'task:updated', runId: run.id, task: t });
            cascaded = true;
          }
        }
        if (cascaded) continue;

        const readyTasks = run.tasks.filter(
          (t) =>
            t.status === 'pending' &&
            t.dependencies.every((dep) => completedIds.has(dep))
        );

        if (readyTasks.length === 0) {
          break;
        }

        await Promise.all(
          readyTasks.map((task) =>
            this.executeSingleTask(task, run, ctrl, params, workingNodes, workingArtifacts, stepOutputs)
          )
        );
      }

      if (ctrl.abortController.signal.aborted || (run.status as string) === 'cancelled') return;

      const anyFailed = run.tasks.some((t) => t.status === 'failed');
      const anyCancelled = run.tasks.some((t) => t.status === 'cancelled');

      if (anyFailed) {
        run.status = 'failed';
        run.error = run.tasks.find((t) => t.status === 'failed')?.error || 'One or more workflow tasks failed.';
      } else if (anyCancelled) {
        run.status = 'cancelled';
      } else {
        run.status = 'completed';
      }

      run.durationMs = Date.now() - startedMs;
      run.completedAt = new Date().toISOString();
      run.updatedAt = run.completedAt;

      // Produce concise conversational summary using the active AI provider (or deterministic fallback if skipped)
      if (params.skipSummaryAi || anyCancelled || anyFailed) {
        const okCount = run.tasks.filter((t) => t.status === 'completed').length;
        run.summary = anyCancelled && !anyFailed
          ? `Cancelled after ${okCount} of ${run.tasks.length} steps.`
          : anyFailed
          ? `Stopped with errors (${okCount}/${run.tasks.length} steps completed): ${run.error}`
          : `Completed ${okCount} step(s) for "${params.objective}".`;
        this.emitEvent(run.id, { type: 'assistant:delta', runId: run.id, delta: run.summary });
      } else {
        try {
          const taskSummaries = run.tasks
            .map((t) => `- ${t.title} [${t.status}]: ${t.error ? t.error : wrapUntrustedToolOutput(t.toolId, t.outputs || {})}`)
            .join('\n');

          const summaryResp = await runUniversalCompletion({
            providerId: params.providerId,
            model: params.model,
            systemInstruction:
              'Summarize the completed JottingLabs workspace run concisely in 2-4 plain sentences based ONLY on actual observed task results. Never claim an unexecuted or failed step succeeded.',
            messages: [
              {
                role: 'user',
                text: `Objective: ${params.objective}\n\nObserved Task Outcomes:\n${taskSummaries}`,
              },
            ],
            bridgeUrl: params.bridgeUrl,
            bridgeToken: params.bridgeToken,
            apiKey: params.apiKey,
            baseUrl: params.baseUrl,
            signal: ctrl.abortController.signal,
            onDelta: (delta) => {
              this.emitEvent(run.id, { type: 'assistant:delta', runId: run.id, delta });
            },
          });
          run.summary = summaryResp.text.trim();
        } catch {
          const okCount = run.tasks.filter((t) => t.status === 'completed').length;
          run.summary = anyFailed
            ? `Stopped with errors (${okCount}/${run.tasks.length} steps completed): ${run.error}`
            : `Completed ${okCount} step(s) for "${params.objective}".`;
          this.emitEvent(run.id, { type: 'assistant:delta', runId: run.id, delta: run.summary });
        }
      }

      this.emitEvent(run.id, {
        type: run.status === 'failed' ? 'run:failed' : run.status === 'cancelled' ? 'run:cancelled' : 'run:completed',
        run,
      });
    } catch (err: any) {
      run.status = ctrl.abortController.signal.aborted ? 'cancelled' : 'failed';
      run.error = err?.message || 'Agent orchestration failed.';
      run.durationMs = Date.now() - startedMs;
      run.completedAt = new Date().toISOString();
      run.updatedAt = run.completedAt;
      this.emitEvent(run.id, {
        type: run.status === 'cancelled' ? 'run:cancelled' : 'run:failed',
        run,
      });
    } finally {
      this.controls.delete(run.id);
    }
  }

  private async executeSingleTask(
    task: AgentTaskNode,
    run: AgentRunRecord,
    ctrl: RuntimeRunControls,
    params: Parameters<AgentOrchestrator['startRun']>[0],
    workingNodes: StudioCanvasNode[],
    workingArtifacts: StudioArtifact[],
    stepOutputs: Map<string,StudioArtifact[]>
  ) {
    if (ctrl.abortController.signal.aborted) return;

    // Confirmation gate for privileged/paid/destructive operations
    if (task.requiresApproval && task.approved !== true) {
      task.status = 'waiting_approval';
      task.approvalReason =
        task.estimatedCostLabel ||
        `Tool "${task.toolId}" requires ${task.requiredCapabilities.join(', ')} authorization (${task.riskLevel} risk).`;
      this.emitEvent(run.id, { type: 'task:updated', runId: run.id, task });
      this.emitEvent(run.id, { type: 'approval:required', runId: run.id, task });

      const approved = await new Promise<boolean>((resolve) => {
        ctrl.approvalResolvers.set(task.id, resolve);
      });
      if (!approved || ctrl.abortController.signal.aborted) {
        return;
      }
    }

    task.status = 'running';
    task.startedAt = new Date().toISOString();
    this.emitEvent(run.id, { type: 'task:updated', runId: run.id, task });

    // Retrying a write or a paid generation may duplicate its effects.
    const maxAttempts = task.requiredCapabilities.every(cap => cap === 'read')
      ? Math.min(3, Math.max(1, (task.retryPolicy?.maxRetries ?? 1) + 1)) : 1;
    let lastError = 'Unknown tool failure';

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      if (ctrl.abortController.signal.aborted) {
        task.status = 'cancelled';
        task.completedAt = new Date().toISOString();
        this.emitEvent(run.id, { type: 'task:updated', runId: run.id, task });
        return;
      }
      task.attempts = attempt;

      try {
        const attemptSignal = AbortSignal.any([
          ctrl.abortController.signal, AbortSignal.timeout(task.timeoutMs),
        ]);
        const timeoutPromise = new Promise<never>((_, reject) => {
          attemptSignal.addEventListener('abort', () => reject(attemptSignal.reason), { once: true });
        });

        const parents = inputsForStep(task.dependencies, stepOutputs, params.projectId);
        const outcome = await Promise.race([
          executeRegisteredTool(task.toolId, task.inputs, {
            userEmail: params.userEmail,
            projectId: params.projectId,
            providerId: params.providerId,
            model: params.model,
            nodes: workingNodes,
            artifacts: workingArtifacts,
            parents,
            selectedNodeIds: params.selectedNodeIds,
            brandKit: params.brandKit,
            memoriesSummary: params.memoriesSummary,
            annotationsContext: params.annotationsContext,
            bridgeUrl: params.bridgeUrl,
            bridgeToken: params.bridgeToken,
            apiKey: params.apiKey,
            baseUrl: params.baseUrl,
            signal: attemptSignal,
          }),
          timeoutPromise,
        ]);

        if (outcome.ok) {
          attemptSignal.throwIfAborted();
          const files = outcome.createdArtifacts || [];
          const ids = new Set(workingArtifacts.map(a => a.id));
          for (const file of files) {
            if (!file.id || ids.has(file.id) || file.projectId !== params.projectId) {
              throw Error('Tool returned a duplicate or invalid project artifact.');
            }
            ids.add(file.id);
            file.generationTaskId = task.id;
            file.dependencyIds = [...new Set([...(file.dependencyIds || []), ...parents.map(a => a.id)])];
          }
          if (task.toolId === 'workspace.create_artifact') stepOutputs.set(task.id, files);
          task.outputs = outcome.output;
          task.status = 'completed';
          task.error = undefined;
          task.completedAt = new Date().toISOString();

          if (outcome.createdArtifacts) {
            for (const art of outcome.createdArtifacts) {
              workingArtifacts.push(art);
              this.emitEvent(run.id, { type: 'artifact:created', runId: run.id, artifact: art });
            }
          }
          if (outcome.createdNodes) {
            for (const node of outcome.createdNodes) {
              workingNodes.push(node);
            }
            task.outputs = { ...task.outputs, createdNodes: outcome.createdNodes };
          }

          this.emitEvent(run.id, { type: 'task:updated', runId: run.id, task });
          return;
        }

        lastError = outcome.error || 'Tool returned unsuccessful outcome';
      } catch (err: any) {
        lastError = err?.message || String(err);
      }

      if (attempt < maxAttempts && !ctrl.abortController.signal.aborted) {
        await new Promise((r) => setTimeout(r, (task.retryPolicy?.backoffMs || 800) * attempt));
      }
    }

    if (ctrl.abortController.signal.aborted) return;
    task.status = 'failed';
    task.error = lastError;
    task.completedAt = new Date().toISOString();
    this.emitEvent(run.id, { type: 'task:updated', runId: run.id, task });
  }

  private async planTasksForObjective(
    run: AgentRunRecord,
    ctrl: RuntimeRunControls,
    params: Parameters<AgentOrchestrator['startRun']>[0],
    availableTools: ReturnType<typeof listAllRegisteredTools>
  ): Promise<AgentTaskNode[]> {
    const objLower = params.objective.toLowerCase();
    const wantsBlender = /\b(blender|\.blend|\.glb|3d\s+(model|scene|render|lamp|bike|product))\b/i.test(objLower);
    const wantsImage = /\b(image|photo|illustration|poster|key visual|render shot|generate.*picture)\b/i.test(objLower) && !wantsBlender;
    const wantsSvgOrHtmlOrDoc = /\b(svg|logo|icon|html|prototype|website|doc|brief|spec|script|code|pattern)\b/i.test(objLower);

    // Try structured planning via active AI provider first
    try {
      const toolBrief = availableTools
        .map((t) => `- ${t.id} (${t.availability}): ${t.description}`)
        .join('\n');

      const planResp = await runUniversalCompletion({
        providerId: params.providerId,
        model: params.model,
        systemInstruction: `You are JottingLabs Execution Planner. Plan a minimal, truthful dependency-aware DAG of 1-4 tasks using ONLY the listed tool IDs. Never invent fake tools.
Available tools:\n${toolBrief}`,
        messages: [
          {
            role: 'user',
            text: `Objective: ${params.objective}\nSelected Canvas Items: ${params.selectedNodeIds.length}\nBrand Kit Attached: ${params.brandKit ? params.brandKit.name : 'None'}`,
          },
        ],
        jsonSchema: {
          type: 'object',
          properties: {
            tasks: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  key: { type: 'string' },
                  title: { type: 'string' },
                  toolId: { type: 'string' },
                  dependsOnKeys: { type: 'array', items: { type: 'string' } },
                  actionSummary: { type: 'string' },
                  artifactTitle: { type: 'string' },
                  artifactKind: { type: 'string' },
                  prompt: { type: 'string' },
                },
                required: ['key', 'title', 'toolId', 'dependsOnKeys', 'actionSummary'],
              },
            },
          },
          required: ['tasks'],
        },
        bridgeUrl: params.bridgeUrl,
        bridgeToken: params.bridgeToken,
        apiKey: params.apiKey,
        baseUrl: params.baseUrl,
        signal: ctrl.abortController.signal,
      });

      const parsed = JSON.parse(planResp.text.trim());
      if (Array.isArray(parsed?.tasks) && parsed.tasks.length > 0) {
        const keyToId = new Map<string, string>();
        for (const item of parsed.tasks.slice(0, 6)) {
          keyToId.set(String(item.key), `${run.id}-${String(item.key)}`);
        }
        return parsed.tasks.slice(0, 6).map((item: any) => {
          const toolId = String(item.toolId || '');
          const toolMeta = availableTools.find((t) => t.id === toolId);
          const requiresApproval =
            toolMeta?.riskLevel === 'privileged' ||
            toolMeta?.riskLevel === 'destructive' ||
            toolId === 'media.generate_image';
          return {
            id: keyToId.get(String(item.key))!,
            runId: run.id,
            projectId: params.projectId,
            title: String(item.title || toolId).slice(0, 120),
            actionSummary: String(item.actionSummary || item.title || '').slice(0, 240),
            toolId,
            dependencies: Array.isArray(item.dependsOnKeys)
              ? item.dependsOnKeys.map((k: string) => keyToId.get(String(k)) ?? '')
              : [],
            requiredCapabilities: toolMeta?.requiredPermissions || ['read'],
            inputs: {
              title: item.artifactTitle || item.title,
              artifactKind: item.artifactKind || (wantsSvgOrHtmlOrDoc ? 'svg' : 'document'),
              prompt: item.prompt || params.objective,
              sceneName: item.artifactTitle || 'jottinglabs_scene',
            },
            status: 'pending',
            riskLevel: toolMeta?.riskLevel || 'safe',
            requiresApproval,
            estimatedCostLabel:
              toolId === 'media.generate_image' ? '1 Gemini Image call (paid tier API key)' : undefined,
            retryPolicy: { maxRetries: 1, backoffMs: 900 },
            attempts: 0,
            timeoutMs: toolMeta?.timeoutMs || 60000,
            createdAt: new Date().toISOString(),
          };
        });
      }
    } catch {
      // Deterministic capability-matched fallback plan if provider doesn't support JSON schema or fails planning
    }

    const inspectId = `${run.id}-inspect`;
    const tasks: AgentTaskNode[] = [
      {
        id: inspectId,
        runId: run.id,
        projectId: params.projectId,
        title: 'Inspect Project Context & Selection',
        actionSummary: 'Read selected canvas objects, annotations, memories, and active Brand Kit.',
        toolId: 'workspace.inspect_project',
        dependencies: [],
        requiredCapabilities: ['read'],
        inputs: { includeMemories: true },
        status: 'pending',
        riskLevel: 'safe',
        requiresApproval: false,
        retryPolicy: { maxRetries: 0, backoffMs: 500 },
        attempts: 0,
        timeoutMs: 8000,
        createdAt: new Date().toISOString(),
      },
    ];

    if (wantsBlender) {
      tasks.push({
        id: `${run.id}-blender`,
        runId: run.id,
        projectId: params.projectId,
        title: 'Build Blender Scene & Render Preview',
        actionSummary: 'Execute Blender Python script via Local Bridge and export .blend + .glb + PNG.',
        toolId: 'bridge.blender_run',
        dependencies: [inspectId],
        requiredCapabilities: ['execute', 'write', 'app_control'],
        inputs: { sceneName: 'studio_scene', prompt: params.objective, renderPreview: true, exportGlb: true },
        status: 'pending',
        riskLevel: 'privileged',
        requiresApproval: true,
        retryPolicy: { maxRetries: 1, backoffMs: 1000 },
        attempts: 0,
        timeoutMs: 120000,
        createdAt: new Date().toISOString(),
      });
    } else if (wantsImage) {
      tasks.push({
        id: `${run.id}-image`,
        runId: run.id,
        projectId: params.projectId,
        title: 'Generate Visual Asset',
        actionSummary: 'Generate raster studio visual with explicit user cost confirmation.',
        toolId: 'media.generate_image',
        dependencies: [inspectId],
        requiredCapabilities: ['network', 'write'],
        inputs: { prompt: params.objective, aspectRatio: '16:9' },
        status: 'pending',
        riskLevel: 'moderate',
        requiresApproval: true,
        estimatedCostLabel: '1 Gemini Image call (paid tier API key)',
        retryPolicy: { maxRetries: 1, backoffMs: 1000 },
        attempts: 0,
        timeoutMs: 90000,
        createdAt: new Date().toISOString(),
      });
    } else {
      tasks.push({
        id: `${run.id}-create`,
        runId: run.id,
        projectId: params.projectId,
        title: 'Synthesize Workspace Deliverable',
        actionSummary: 'Create editable artifact directly on the project board.',
        toolId: 'workspace.create_artifact',
        dependencies: [inspectId],
        requiredCapabilities: ['write'],
        inputs: {
          title: params.objective.slice(0, 64),
          artifactKind: /\b(svg|logo|pattern)\b/i.test(objLower)
            ? 'svg'
            : /\b(html|website|prototype)\b/i.test(objLower)
            ? 'html'
            : /\b(code|typescript|python|script)\b/i.test(objLower)
            ? 'code'
            : 'document',
          prompt: params.objective,
        },
        status: 'pending',
        riskLevel: 'safe',
        requiresApproval: false,
        retryPolicy: { maxRetries: 1, backoffMs: 800 },
        attempts: 0,
        timeoutMs: 60000,
        createdAt: new Date().toISOString(),
      });
    }

    if (params.brandKit) {
      tasks.push({
        id: `${run.id}-brand`,
        runId: run.id,
        projectId: params.projectId,
        title: 'Validate Brand Compliance',
        actionSummary: `Audit outputs against "${params.brandKit.name}" rules.`,
        toolId: 'workspace.validate_brand',
        dependencies: [tasks[tasks.length - 1].id],
        requiredCapabilities: ['read'],
        inputs: {},
        status: 'pending',
        riskLevel: 'safe',
        requiresApproval: false,
        retryPolicy: { maxRetries: 0, backoffMs: 500 },
        attempts: 0,
        timeoutMs: 8000,
        createdAt: new Date().toISOString(),
      });
    }

    return tasks;
  }
}

export const agentOrchestrator = new AgentOrchestrator();
