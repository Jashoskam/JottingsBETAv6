import { stateDirectory } from './stateDirectory';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  BrandKitConfig,
  CollaborationComment,
  MemoryRecord,
  StudioArtifact,
  StudioCanvasNode,
  StudioProject,
  WorkflowTemplate,
} from '../types/studio';
import { BUILTIN_WORKFLOW_TEMPLATES } from '../lib/agent/workflowTemplates';
import {
  createSeedBlueprintSvgUrl,
  createShowcaseBoardPreset,
} from '../lib/studioShowcaseData';

const STORE_DIR = stateDirectory('.jottinglabs-agent');
const STORE_FILE = path.join(STORE_DIR, 'studio-store.json');

interface StudioPersistedStore {
  projects: StudioProject[];
  brandKits: BrandKitConfig[];
  memories: MemoryRecord[];
  customWorkflows: WorkflowTemplate[];
  comments: CollaborationComment[];
}

function nowIso(): string {
  return new Date().toISOString();
}

function createDefaultStoreData(): StudioPersistedStore {
  const t = nowIso();
  const brandKitId = 'bk-northlight-studio';
  const starterProjectId = 'proj-launch-film';

  const brandKit: BrandKitConfig = {
    id: brandKitId,
    name: 'Northlight Studio',
    tagline: 'Precision architectural motion & minimal industrial systems',
    logos: [
      {
        id: 'logo-nl-1',
        name: 'Northlight Emblem',
        url: createSeedBlueprintSvgUrl('NORTHLIGHT', '#141715', '#F7F7F5', 'Primary Wordmark'),
        minWidthPx: 120,
        clearSpaceRatio: 0.25,
      },
    ],
    palette: [
      { name: 'Carbon Ink', hex: '#141715', role: 'primary' },
      { name: 'Warm Alabaster', hex: '#F6F6F4', role: 'neutral' },
      { name: 'Studio Moss', hex: '#2E6F4E', role: 'accent' },
      { name: 'Slate Mist', hex: '#6B726E', role: 'secondary' },
      { name: 'Neon Magenta (Disallowed)', hex: '#FF00FF', role: 'accent', forbidden: true },
    ],
    typography: {
      displayFont: 'Plus Jakarta Sans',
      bodyFont: 'DM Sans',
      monoFont: 'JetBrains Mono',
      minBodySizePx: 12,
      forbiddenFonts: ['Comic Sans MS', 'Papyrus'],
    },
    photographyGuidelines: 'Natural directional studio rim lighting, clean matte surfaces, restrained contrast.',
    toneOfVoice: 'Direct, architectural, understated, free of hype.',
    layoutRules: [
      'Maintain 24px minimum outer grid margin on artboards',
      'Prefer hairline 1px borders and clean typographic hierarchy',
    ],
    restrictedElements: ['neon glow', 'clipart', 'heavy drop shadow'],
    namingConventionRegex: '^[A-Za-z0-9\\s\\-_().]+$',
    requiredDimensions: [{ label: '16:9 Master Frame', width: 1920, height: 1080 }],
    updatedAt: t,
  };

  const showcase = createShowcaseBoardPreset(starterProjectId, t);

  const projects: StudioProject[] = [
    {
      id: starterProjectId,
      title: 'Launch film · Monolith 01',
      description:
        'Multi-surface spatial canvas connecting architectural brief, SVG vector marks, interactive 3D rigs, shader scripts, and deliverable tracking.',
      scope: 'private',
      workspaceName: 'Northlight Studio',
      updatedAt: t,
      createdAt: t,
      nodes: showcase.nodes,
      edges: showcase.edges,
      artifacts: showcase.artifacts,
      brandKitId,
      connectedApps: ['blender', 'figma', 'illustrator', 'photoshop', 'after-effects', 'premiere-pro'],
      shareRole: 'owner',
    },
  ];

  const memories: MemoryRecord[] = [
    {
      id: 'mem-brand-1',
      scope: 'brand',
      brandKitId,
      key: 'Primary Aesthetic Direction',
      value: 'Restrained Swiss/architectural typography, 1px hairline dividers, Carbon Ink (#141715) and Studio Moss (#2E6F4E). Never use neon gradients.',
      source: 'Brand Kit Seed',
      confidence: 0.96,
      enabled: true,
      createdAt: t,
      updatedAt: t,
    },
    {
      id: 'mem-user-1',
      scope: 'user',
      key: '3D Export Preference',
      value: 'Always export both editable .blend source and web-previewable .glb alongside PNG clay renders.',
      source: 'User Preference',
      confidence: 0.92,
      enabled: true,
      createdAt: t,
      updatedAt: t,
    },
  ];

  return {
    projects,
    brandKits: [brandKit],
    memories,
    customWorkflows: [],
    comments: [],
  };
}

let cachedStore: StudioPersistedStore | null = null;

function loadStore(): StudioPersistedStore {
  if (cachedStore) return cachedStore;
  try {
    fs.mkdirSync(STORE_DIR, { recursive: true, mode: 0o700 });
    if (fs.existsSync(STORE_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(STORE_FILE, 'utf8'));
      if (parsed && Array.isArray(parsed.projects)) {
        const projects: StudioProject[] = parsed.projects.map((p: StudioProject) => {
          if (
            p.id === 'proj-launch-film' &&
            (p.nodes.length === 0 || (p.title === 'Launch film' && p.nodes.some((n) => n.id === 'frame-today')))
          ) {
            const t = nowIso();
            const showcase = createShowcaseBoardPreset(p.id, t);
            return {
              ...p,
              title: 'Launch film · Monolith 01',
              nodes: showcase.nodes,
              edges: showcase.edges,
              artifacts: showcase.artifacts,
              updatedAt: t,
            };
          }
          return p;
        });
        cachedStore = {
          projects,
          brandKits: Array.isArray(parsed.brandKits) ? parsed.brandKits : [],
          memories: Array.isArray(parsed.memories) ? parsed.memories : [],
          customWorkflows: Array.isArray(parsed.customWorkflows) ? parsed.customWorkflows : [],
          comments: Array.isArray(parsed.comments) ? parsed.comments : [],
        };
        return cachedStore;
      }
    }
  } catch {
    // Re-seed if corrupted
  }
  cachedStore = createDefaultStoreData();
  saveStore(cachedStore);
  return cachedStore;
}

function saveStore(store: StudioPersistedStore): void {
  cachedStore = store;
  try {
    fs.mkdirSync(STORE_DIR, { recursive: true, mode: 0o700 });
    const temp = STORE_FILE + '.tmp';
    fs.writeFileSync(temp, JSON.stringify(store, null, 2), { encoding: 'utf8', mode: 0o600 });
    fs.renameSync(temp, STORE_FILE);
  } catch {
    // ignore disk errors
  }
}

// ============================================================================
// Projects & Artifacts CRUD
// ============================================================================

export function listStudioProjects(): StudioProject[] {
  return [...loadStore().projects].sort(
    (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
  );
}

export function getStudioProjectById(projectId: string): StudioProject | null {
  return loadStore().projects.find((p) => p.id === projectId) || null;
}

export function getStudioProjectByShareSlug(slug: string): StudioProject | null {
  const proj = loadStore().projects.find((p) => p.shareSlug === slug);
  if (!proj) return null;
  // Exclude private local filesystem paths from shared readouts
  return {
    ...proj,
    nodes: proj.nodes.map((n) => ({ ...n, localFilePath: undefined })),
    artifacts: proj.artifacts.map((a) => ({
      ...a,
      fileLocation: undefined,
      versions: a.versions.map((v) => ({ ...v, localPath: undefined })),
    })),
  };
}

export function createStudioProject(input: Partial<StudioProject>): StudioProject {
  const store = loadStore();
  const t = nowIso();
  const project: StudioProject = {
    id: input.id || `proj-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
    title: String(input.title || 'Untitled Project').trim() || 'Untitled Project',
    description: input.description || '',
    scope: input.scope === 'shared' ? 'shared' : 'private',
    workspaceName: input.workspaceName || 'JottingLabs Studio',
    thumbnailUrl: input.thumbnailUrl,
    updatedAt: t,
    createdAt: t,
    nodes: Array.isArray(input.nodes) ? input.nodes : [],
    edges: Array.isArray(input.edges) ? input.edges : [],
    artifacts: Array.isArray(input.artifacts) ? input.artifacts : [],
    brandKitId: input.brandKitId ?? (store.brandKits[0]?.id || null),
    connectedApps: Array.isArray(input.connectedApps) ? input.connectedApps : [],
    shareRole: 'owner',
  };
  store.projects.unshift(project);
  saveStore(store);
  return project;
}

export function updateStudioProject(projectId: string, patch: Partial<StudioProject>): StudioProject | null {
  const store = loadStore();
  const idx = store.projects.findIndex((p) => p.id === projectId);
  if (idx === -1) return null;
  const existing = store.projects[idx];
  const updated: StudioProject = {
    ...existing,
    ...patch,
    id: existing.id,
    createdAt: existing.createdAt,
    updatedAt: nowIso(),
  };
  store.projects[idx] = updated;
  saveStore(store);
  return updated;
}

export function deleteStudioProject(projectId: string): boolean {
  const store = loadStore();
  const prevLen = store.projects.length;
  store.projects = store.projects.filter((p) => p.id !== projectId);
  if (store.projects.length === prevLen) return false;
  saveStore(store);
  return true;
}

export function appendArtifactsAndNodesToProject(
  projectId: string,
  artifacts: StudioArtifact[],
  nodes: StudioCanvasNode[],
  actor = 'Agent'
): StudioProject | null {
  const store = loadStore();
  const idx = store.projects.findIndex((p) => p.id === projectId);
  if (idx === -1) return null;
  const proj = store.projects[idx];

  const nextArtifacts = [...proj.artifacts];
  for (const art of artifacts) {
    const existingIdx = nextArtifacts.findIndex((a) => a.id === art.id || (a.title === art.title && a.kind === art.kind));
    if (existingIdx >= 0) {
      const prev = nextArtifacts[existingIdx];
      const nextVer = prev.version + 1;
      nextArtifacts[existingIdx] = {
        ...prev,
        ...art,
        id: prev.id,
        version: nextVer,
        updatedAt: nowIso(),
        versions: [
          ...prev.versions,
          {
            version: nextVer,
            createdAt: nowIso(),
            createdBy: actor,
            summary: `Updated artifact v${nextVer}`,
            content: art.content,
            url: art.url,
            localPath: art.fileLocation,
          },
        ],
      };
    } else {
      nextArtifacts.push(art);
    }
  }

  const nextNodes = [...proj.nodes];
  for (const node of nodes) {
    const existingNodeIdx = nextNodes.findIndex((n) => n.id === node.id);
    if (existingNodeIdx >= 0) {
      nextNodes[existingNodeIdx] = { ...nextNodes[existingNodeIdx], ...node, updatedAt: nowIso() };
    } else {
      nextNodes.push(node);
    }
  }

  const updated: StudioProject = {
    ...proj,
    artifacts: nextArtifacts,
    nodes: nextNodes,
    updatedAt: nowIso(),
  };
  store.projects[idx] = updated;
  saveStore(store);
  return updated;
}

export function restoreArtifactVersion(projectId: string, artifactId: string, targetVersion: number, actor: string): StudioProject | null {
  const store = loadStore();
  const pIdx = store.projects.findIndex((p) => p.id === projectId);
  if (pIdx === -1) return null;
  const proj = store.projects[pIdx];
  const aIdx = proj.artifacts.findIndex((a) => a.id === artifactId);
  if (aIdx === -1) return null;
  const art = proj.artifacts[aIdx];
  const ver = art.versions.find((v) => v.version === targetVersion);
  if (!ver) return null;

  const t = nowIso();
  const nextVerNum = art.version + 1;
  const restored: StudioArtifact = {
    ...art,
    content: ver.content ?? art.content,
    url: ver.url ?? art.url,
    previewUrl: ver.url ?? art.previewUrl,
    fileLocation: ver.localPath ?? art.fileLocation,
    version: nextVerNum,
    updatedAt: t,
    versions: [
      ...art.versions,
      {
        version: nextVerNum,
        createdAt: t,
        createdBy: actor,
        summary: `Restored from v${targetVersion}`,
        content: ver.content,
        url: ver.url,
        localPath: ver.localPath,
      },
    ],
  };

  proj.artifacts[aIdx] = restored;
  // Sync matching canvas node if present
  proj.nodes = proj.nodes.map((n) =>
    n.artifactId === artifactId
      ? {
          ...n,
          content: restored.content ?? n.content,
          mediaUrl: restored.url ?? n.mediaUrl,
          thumbnailUrl: restored.previewUrl ?? n.thumbnailUrl,
          updatedAt: t,
        }
      : n
  );
  proj.updatedAt = t;
  saveStore(store);
  return proj;
}

export function generateProjectShareLink(projectId: string, role: 'editor' | 'viewer'): StudioProject | null {
  const store = loadStore();
  const pIdx = store.projects.findIndex((p) => p.id === projectId);
  if (pIdx === -1) return null;
  const proj = store.projects[pIdx];
  const slug = proj.shareSlug || `jl-${crypto.randomBytes(5).toString('hex')}`;
  proj.shareSlug = slug;
  proj.shareRole = role;
  proj.scope = 'shared';
  proj.updatedAt = nowIso();
  saveStore(store);
  return proj;
}

// ============================================================================
// Brand Kits CRUD
// ============================================================================

export function listBrandKits(): BrandKitConfig[] {
  return loadStore().brandKits;
}

export function getBrandKit(id: string): BrandKitConfig | null {
  return loadStore().brandKits.find((b) => b.id === id) || null;
}

export function upsertBrandKit(input: Partial<BrandKitConfig>): BrandKitConfig {
  const store = loadStore();
  const t = nowIso();
  const id = input.id || `bk-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
  const idx = store.brandKits.findIndex((b) => b.id === id);
  const next: BrandKitConfig = {
    id,
    name: String(input.name || 'Untitled Brand Kit'),
    tagline: input.tagline || '',
    logos: Array.isArray(input.logos) ? input.logos : [],
    palette: Array.isArray(input.palette) ? input.palette : [],
    typography: input.typography || {
      displayFont: 'Plus Jakarta Sans',
      bodyFont: 'DM Sans',
      minBodySizePx: 12,
    },
    photographyGuidelines: input.photographyGuidelines || '',
    toneOfVoice: input.toneOfVoice || '',
    layoutRules: Array.isArray(input.layoutRules) ? input.layoutRules : [],
    restrictedElements: Array.isArray(input.restrictedElements) ? input.restrictedElements : [],
    namingConventionRegex: input.namingConventionRegex,
    requiredDimensions: input.requiredDimensions,
    updatedAt: t,
  };
  if (idx >= 0) store.brandKits[idx] = next;
  else store.brandKits.push(next);
  saveStore(store);
  return next;
}

export function deleteBrandKit(id: string): boolean {
  const store = loadStore();
  const prev = store.brandKits.length;
  store.brandKits = store.brandKits.filter((b) => b.id !== id);
  if (store.brandKits.length === prev) return false;
  saveStore(store);
  return true;
}

// ============================================================================
// Memories CRUD
// ============================================================================

export function listMemories(filter?: { projectId?: string; scope?: string }): MemoryRecord[] {
  let list = loadStore().memories;
  if (filter?.scope) {
    list = list.filter((m) => m.scope === filter.scope);
  }
  if (filter?.projectId) {
    list = list.filter((m) => !m.projectId || m.projectId === filter.projectId);
  }
  return [...list].sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
}

export function upsertMemoryRecord(input: Partial<MemoryRecord>): MemoryRecord {
  const store = loadStore();
  const t = nowIso();
  const id = input.id || `mem-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
  const idx = store.memories.findIndex((m) => m.id === id);
  const existing = idx >= 0 ? store.memories[idx] : null;
  const rec: MemoryRecord = {
    id,
    scope: input.scope || existing?.scope || 'project',
    projectId: input.projectId ?? existing?.projectId,
    brandKitId: input.brandKitId ?? existing?.brandKitId,
    key: String(input.key || existing?.key || 'Memory Note'),
    value: String(input.value ?? existing?.value ?? ''),
    source: String(input.source || existing?.source || 'Manual Entry'),
    confidence: typeof input.confidence === 'number' ? input.confidence : existing?.confidence ?? 0.9,
    enabled: typeof input.enabled === 'boolean' ? input.enabled : existing?.enabled ?? true,
    createdAt: existing?.createdAt || t,
    updatedAt: t,
  };
  if (idx >= 0) store.memories[idx] = rec;
  else store.memories.unshift(rec);
  saveStore(store);
  return rec;
}

export function deleteMemoryRecord(id: string): boolean {
  const store = loadStore();
  const prev = store.memories.length;
  store.memories = store.memories.filter((m) => m.id !== id);
  if (store.memories.length === prev) return false;
  saveStore(store);
  return true;
}

// ============================================================================
// Workflows CRUD (Built-in 16 + User Custom Workflows)
// ============================================================================

export function listWorkflowTemplates(): WorkflowTemplate[] {
  return [...BUILTIN_WORKFLOW_TEMPLATES, ...loadStore().customWorkflows];
}

export function getWorkflowTemplate(id: string): WorkflowTemplate | null {
  return listWorkflowTemplates().find((w) => w.id === id) || null;
}

export function saveCustomWorkflowTemplate(input: Partial<WorkflowTemplate>): WorkflowTemplate {
  const store = loadStore();
  const t = nowIso();
  const id = input.id && !BUILTIN_WORKFLOW_TEMPLATES.some((b) => b.id === input.id)
    ? input.id
    : `wf-custom-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
  const wf: WorkflowTemplate = {
    id,
    name: String(input.name || 'Custom Workflow'),
    category: String(input.category || 'Custom'),
    description: String(input.description || ''),
    inputs: Array.isArray(input.inputs) ? input.inputs : [],
    requiredTools: Array.isArray(input.requiredTools) ? input.requiredTools : [],
    outputDefinitions: Array.isArray(input.outputDefinitions) ? input.outputDefinitions : [],
    steps: Array.isArray(input.steps) ? input.steps : [],
    isBuiltin: false,
    updatedAt: t,
  };
  const idx = store.customWorkflows.findIndex((w) => w.id === id);
  if (idx >= 0) store.customWorkflows[idx] = wf;
  else store.customWorkflows.unshift(wf);
  saveStore(store);
  return wf;
}

export function deleteCustomWorkflowTemplate(id: string): boolean {
  const store = loadStore();
  const prev = store.customWorkflows.length;
  store.customWorkflows = store.customWorkflows.filter((w) => w.id !== id);
  if (store.customWorkflows.length === prev) return false;
  saveStore(store);
  return true;
}

// ============================================================================
// Collaboration Comments & Approvals
// ============================================================================

export function listProjectComments(projectId: string): CollaborationComment[] {
  return loadStore().comments.filter((c) => c.projectId === projectId);
}

export function addProjectComment(input: Omit<CollaborationComment, 'id' | 'createdAt' | 'replies' | 'resolved'>): CollaborationComment {
  const store = loadStore();
  const comment: CollaborationComment = {
    ...input,
    id: `cmt-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
    resolved: false,
    replies: [],
    createdAt: nowIso(),
  };
  store.comments.push(comment);
  saveStore(store);
  return comment;
}

export function updateProjectComment(
  commentId: string,
  patch: { resolved?: boolean; approvalState?: CollaborationComment['approvalState']; reply?: { authorName: string; body: string } }
): CollaborationComment | null {
  const store = loadStore();
  const c = store.comments.find((item) => item.id === commentId);
  if (!c) return null;
  if (typeof patch.resolved === 'boolean') c.resolved = patch.resolved;
  if (patch.approvalState) c.approvalState = patch.approvalState;
  if (patch.reply) {
    c.replies.push({
      id: `rep-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      authorName: patch.reply.authorName,
      body: patch.reply.body,
      createdAt: nowIso(),
    });
  }
  saveStore(store);
  return c;
}
