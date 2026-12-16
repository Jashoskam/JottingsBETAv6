import { getSupabaseAccessToken } from './supabase';
import type { ContentBlock, JotDocument, Workspace } from '../types';
import { isMarkdownJottingDoc } from '../utils/wikilinkParser';

export interface UserProfileRecord {
  userId?: string;
  handle: string;
  displayName: string;
  headline: string;
  bio: string;
  avatarUrl: string;
  accentColor: string;
  website: string;
  location: string;
  planTier: 'free' | 'pro' | 'team' | 'developer';
  isPro: boolean;
  createdAt: string;
  updatedAt: string;
}

export type LiveWorkspaceContextMode = 'context' | 'all' | 'custom';

export interface LiveWorkspaceSummary {
  slug: string;
  workspaceId: string;
  ownerHandle: string;
  ownerDisplayName: string;
  ownerAvatarUrl: string;
  ownerAccentColor: string;
  title: string;
  description: string;
  themeAccent: string;
  contextMode?: LiveWorkspaceContextMode;
  contextDocIds?: string[];
  selectedDocIds?: string[];
  docCount: number;
  docTitles: string[];
  views: number;
  publishedAt: string;
  updatedAt: string;
}

export interface LiveJottingSummary {
  slug: string;
  docId: string;
  workspaceId: string;
  workspaceName: string;
  ownerHandle: string;
  ownerDisplayName: string;
  ownerAvatarUrl: string;
  ownerAccentColor: string;
  title: string;
  summary: string;
  tags: string[];
  blockCount: number;
  views: number;
  publishedAt: string;
  updatedAt: string;
}

export interface LiveBlockSnapshot {
  id: string;
  type: string;
  content: string;
  level?: number;
  headingLevel?: 1 | 2 | 3;
  language?: string;
  calloutType?: string;
  title?: string;
  checked?: boolean;
  todoChecked?: boolean;
  color?: string;
  backgroundColor?: string;
  fontSize?: string;
  fontFamily?: string;
  craftStyle?: any;
  styleMetadata?: any;
  isCollapsed?: boolean;
  imageUrl?: string;
  imageCaption?: string;
  caption?: string;
  imageWrap?: 'none' | 'left' | 'right' | 'center';
  imageWidth?: number;
  sourceUrl?: string;
  sourceTitle?: string;
  quoteAuthor?: string;
  quoteStyle?: 'bordered' | 'card' | 'editorial';
  executionResult?: any;
  output?: string;
  bannerTitle?: string;
  useCustomSummary?: boolean;
  customSummary?: string;
  bannerBorderStyle?: 'solid' | 'dashed' | 'dotted' | 'double' | 'none';
  bannerBorderColor?: string;
  bannerBorderWidth?: string;
  bannerBgOverlay?: string;
  bannerTextColor?: string;
  bannerBadgeText?: string;
  bannerHeight?: 'compact' | 'standard' | 'tall';
  bannerRadius?: 'none' | 'lg' | 'xl' | '2xl' | '3xl' | 'full';
  capsuleName?: string;
  capsuleUrl?: string;
  capsulePlatform?: string;
  capsuleNotes?: string;
  capsuleProgress?: number;
  capsuleProgressLabel?: string;
  capsuleButtonText?: string;
  capsuleShowProgress?: boolean;
  blockWidthPx?: number;
  blockLeftMarginPx?: number;
  blockRightMarginPx?: number;
  blockHeightPx?: number;
  lockAspectRatio?: boolean;
  aspectRatio?: number;
  layoutRowId?: string;
  tableData?: any;
  mindmapData?: any;
  fileName?: string;
  diagramCode?: string;
  diagramType?: 'mermaid' | 'freehand';
  freehandData?: string;
  circuitData?: any;
  cadModelData?: any;
  equationLatex?: string;
  equationSolution?: string;
  equationSteps?: any[];
  questionItems?: any[];
  interactiveTitle?: string;
  interactiveHtml?: string;
  interactiveCss?: string;
  interactiveJs?: string;
  interactiveMode?: 'code' | 'preview';
  audioData?: any;
  pdfAnnotationData?: any;
  spacedRepetitionData?: any;
  crossRefBlockId?: string;
  crossRefLabel?: string;
  items?: any[];
}

export interface LiveDocumentSnapshot {
  id: string;
  title: string;
  author?: string;
  type?: string;
  tags: string[];
  properties?: any[];
  notepads?: any[];
  pageLayout?: any;
  folderPath?: string;
  updatedAt: string;
  createdAt: string;
  blocks: LiveBlockSnapshot[];
}

export interface LiveWorkspaceFull {
  slug: string;
  workspaceId: string;
  ownerHandle: string;
  ownerDisplayName: string;
  ownerAvatarUrl: string;
  ownerAccentColor: string;
  title: string;
  description: string;
  themeAccent: string;
  contextMode?: LiveWorkspaceContextMode;
  contextDocIds?: string[];
  selectedDocIds?: string[];
  documents: LiveDocumentSnapshot[];
  docCount: number;
  views: number;
  publishedAt: string;
  updatedAt: string;
  ownerProfile?: UserProfileRecord;
}

export interface LiveJottingFull {
  slug: string;
  docId: string;
  workspaceId: string;
  workspaceName: string;
  ownerHandle: string;
  ownerDisplayName: string;
  ownerAvatarUrl: string;
  ownerAccentColor: string;
  title: string;
  author?: string;
  type?: string;
  summary: string;
  tags: string[];
  properties?: any[];
  notepads?: any[];
  pageLayout?: any;
  blocks: LiveBlockSnapshot[];
  views: number;
  createdAt?: string;
  publishedAt: string;
  updatedAt: string;
  ownerProfile?: UserProfileRecord;
}

export interface MyProfileBundle {
  profile: UserProfileRecord;
  liveWorkspaces: LiveWorkspaceSummary[];
  liveJottings: LiveJottingSummary[];
}

export interface PublicProfileBundle {
  profile: UserProfileRecord;
  liveWorkspaces: LiveWorkspaceSummary[];
  liveJottings: LiveJottingSummary[];
}

export interface LiveFeedBundle {
  liveWorkspaces: LiveWorkspaceSummary[];
  liveJottings: LiveJottingSummary[];
  profiles: UserProfileRecord[];
}

const PENDING_PROFILE_SETUP_KEY = 'jottinglabs_pending_profile_setup_v1';

export function savePendingProfileSetup(data: { displayName?: string; handle?: string }) {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(PENDING_PROFILE_SETUP_KEY, JSON.stringify(data));
    }
  } catch {
    // ignore storage quota errors
  }
}

export function consumePendingProfileSetup(): { displayName?: string; handle?: string } | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const raw = window.localStorage.getItem(PENDING_PROFILE_SETUP_KEY);
    if (!raw) return null;
    window.localStorage.removeItem(PENDING_PROFILE_SETUP_KEY);
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

export function buildPublicProfileUrl(handle: string): string {
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  return `${origin}/?profile=${encodeURIComponent(handle)}`;
}

export function buildLiveWorkspaceUrl(slug: string): string {
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  return `${origin}/?live-workspace=${encodeURIComponent(slug)}`;
}

export function buildLiveJottingUrl(slug: string): string {
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  return `${origin}/?live-jotting=${encodeURIComponent(slug)}`;
}

async function getAuthHeaders(): Promise<Record<string, string>> {
  const token = await getSupabaseAccessToken();
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

export async function fetchMyProfileBundle(): Promise<MyProfileBundle | null> {
  try {
    const headers = await getAuthHeaders();
    if (!headers.Authorization) return null;
    const resp = await fetch('/api/profiles/me', { headers });
    if (!resp.ok) return null;
    return await resp.json();
  } catch {
    return null;
  }
}

export async function updateMyProfile(updates: {
  handle?: string;
  displayName?: string;
  headline?: string;
  bio?: string;
  avatarUrl?: string;
  accentColor?: string;
  website?: string;
  location?: string;
}): Promise<{ profile?: UserProfileRecord; error?: string }> {
  try {
    const headers = await getAuthHeaders();
    const resp = await fetch('/api/profiles/me', {
      method: 'PUT',
      headers,
      body: JSON.stringify(updates),
    });
    const data = await resp.json();
    if (!resp.ok) {
      return { error: data?.error || 'Unable to update profile.' };
    }
    return { profile: data.profile };
  } catch (err: any) {
    return { error: err?.message || 'Network error while updating profile.' };
  }
}

export async function checkHandleAvailableApi(handle: string): Promise<{
  normalized: string;
  valid: boolean;
  available: boolean;
  reason?: string;
}> {
  try {
    const headers = await getAuthHeaders();
    const resp = await fetch(`/api/profiles/check-handle?handle=${encodeURIComponent(handle)}`, {
      headers,
    });
    if (!resp.ok) {
      return { normalized: handle, valid: false, available: false, reason: 'Unable to check handle.' };
    }
    return await resp.json();
  } catch {
    return { normalized: handle, valid: false, available: false, reason: 'Network error.' };
  }
}

export function orderDocsByWorkspaceContext<T extends { id: string }>(
  docs: T[],
  workspaceContextDocIds?: string[]
): T[] {
  if (!workspaceContextDocIds || workspaceContextDocIds.length === 0) {
    return [...docs];
  }
  const byId = new Map<string, T>();
  for (const d of docs) {
    byId.set(d.id, d);
  }
  const placed = new Set<string>();
  const ordered: T[] = [];
  for (const id of workspaceContextDocIds) {
    if (placed.has(id)) continue;
    const match = byId.get(id);
    if (match) {
      placed.add(id);
      ordered.push(match);
    }
  }
  for (const d of docs) {
    if (!placed.has(d.id)) {
      placed.add(d.id);
      ordered.push(d);
    }
  }
  return ordered;
}

export function resolveLiveWorkspaceDocuments(params: {
  workspaceId: string;
  fallbackWorkspaceId?: string;
  allDocuments: JotDocument[];
  contextMode: LiveWorkspaceContextMode;
  workspaceContextDocIds?: string[];
  selectedDocIds?: string[];
}): JotDocument[] {
  const activeDocs = (params.allDocuments || []).filter((d) => !d.isDeleted);
  if (params.contextMode === 'context') {
    const docById = new Map<string, JotDocument>();
    for (const d of activeDocs) {
      if (isMarkdownJottingDoc(d)) {
        docById.set(d.id, d);
      }
    }
    const seen = new Set<string>();
    const ordered: JotDocument[] = [];
    for (const id of params.workspaceContextDocIds || []) {
      if (seen.has(id)) continue;
      const match = docById.get(id);
      if (match) {
        seen.add(id);
        ordered.push(match);
      }
    }
    return ordered;
  }
  if (params.contextMode === 'custom') {
    const docById = new Map<string, JotDocument>();
    for (const d of activeDocs) {
      docById.set(d.id, d);
    }
    const seen = new Set<string>();
    const ordered: JotDocument[] = [];
    for (const id of params.selectedDocIds || []) {
      if (seen.has(id)) continue;
      const match = docById.get(id);
      if (match) {
        seen.add(id);
        ordered.push(match);
      }
    }
    return ordered;
  }
  const wsDocs = activeDocs.filter(
    (d) => (d.workspaceId || params.fallbackWorkspaceId) === params.workspaceId
  );
  return orderDocsByWorkspaceContext(wsDocs, params.workspaceContextDocIds);
}

function liveBlockToContentBlock(b: LiveBlockSnapshot): ContentBlock {
  const rawHeading = b.headingLevel ?? b.level;
  const headingLevel: 1 | 2 | 3 | undefined =
    rawHeading === 1 || rawHeading === 2 || rawHeading === 3 ? rawHeading : undefined;
  return {
    ...(b as any),
    id: b.id,
    type: b.type as any,
    content: b.content || '',
    ...(headingLevel ? { headingLevel } : {}),
    ...(b.caption !== undefined || b.imageCaption !== undefined
      ? { caption: b.caption ?? b.imageCaption }
      : {}),
  };
}

export function liveDocumentSnapshotToJotDocument(
  snap: LiveDocumentSnapshot,
  fallbackAuthor: string,
  extra?: {
    workspaceId?: string;
    shareSlug?: string;
    treeShareSlug?: string;
    treeRootDocId?: string;
    shareScope?: 'file' | 'tree';
  }
): JotDocument {
  return {
    id: snap.id,
    title: snap.title || 'Untitled Jotting',
    author: snap.author || fallbackAuthor || 'Author',
    type: snap.type || 'markdown',
    createdAt: snap.createdAt || snap.updatedAt || new Date().toISOString(),
    updatedAt: snap.updatedAt || new Date().toISOString(),
    tags: Array.isArray(snap.tags) ? snap.tags : [],
    properties: Array.isArray(snap.properties) ? snap.properties : undefined,
    notepads: Array.isArray(snap.notepads) ? snap.notepads : undefined,
    pageLayout: snap.pageLayout || undefined,
    blocks: Array.isArray(snap.blocks) ? snap.blocks.map(liveBlockToContentBlock) : [],
    workspaceId: extra?.workspaceId,
    isPublic: true,
    shareSlug: extra?.shareSlug || snap.id,
    shareScope: extra?.shareScope || 'file',
    ...(extra?.treeShareSlug ? { treeShareSlug: extra.treeShareSlug } : {}),
    ...(extra?.treeRootDocId ? { treeRootDocId: extra.treeRootDocId } : {}),
  };
}

export function liveJottingToSharedViewerResult(liveJot: LiveJottingFull): {
  document: JotDocument;
  graphDocuments: JotDocument[];
} {
  const doc = liveDocumentSnapshotToJotDocument(
    {
      id: liveJot.docId || liveJot.slug,
      title: liveJot.title,
      author: liveJot.author || liveJot.ownerDisplayName,
      type: liveJot.type || 'markdown',
      tags: liveJot.tags || [],
      properties: liveJot.properties,
      notepads: liveJot.notepads,
      pageLayout: liveJot.pageLayout,
      createdAt: liveJot.createdAt || liveJot.publishedAt || liveJot.updatedAt,
      updatedAt: liveJot.updatedAt,
      blocks: liveJot.blocks || [],
    },
    liveJot.ownerDisplayName,
    {
      workspaceId: liveJot.workspaceId,
      shareSlug: liveJot.slug,
      shareScope: 'file',
    }
  );
  return {
    document: doc,
    graphDocuments: [doc],
  };
}

export function liveWorkspaceToSharedViewerResult(
  liveWs: LiveWorkspaceFull,
  noteId?: string
): {
  document: JotDocument | null;
  graphDocuments: JotDocument[];
} {
  const orderedSnapshots =
    liveWs.contextMode === 'custom'
      ? liveWs.documents || []
      : orderDocsByWorkspaceContext(liveWs.documents || [], liveWs.contextDocIds);

  const rootDocId = orderedSnapshots[0]?.id;
  const mappedDocs = orderedSnapshots.map((snap) =>
    liveDocumentSnapshotToJotDocument(snap, liveWs.ownerDisplayName, {
      workspaceId: liveWs.workspaceId,
      shareSlug: snap.id,
      treeShareSlug: liveWs.slug,
      treeRootDocId: rootDocId,
      shareScope: 'tree',
    })
  );

  if (mappedDocs.length === 0) {
    return { document: null, graphDocuments: [] };
  }

  const selectedDoc =
    (noteId ? mappedDocs.find((d) => d.id === noteId) : undefined) || mappedDocs[0];

  return {
    document: selectedDoc,
    graphDocuments: mappedDocs,
  };
}

export async function publishWorkspaceLiveApi(params: {
  workspace: Workspace;
  documents: JotDocument[];
  description?: string;
  requestedSlug?: string;
  themeAccent?: string;
  contextMode?: LiveWorkspaceContextMode;
  contextDocIds?: string[];
  selectedDocIds?: string[];
}): Promise<{ liveWorkspace?: LiveWorkspaceFull; error?: string; code?: string }> {
  try {
    const headers = await getAuthHeaders();
    const activeDocs = params.documents.filter((d) => !d.isDeleted);
    const resp = await fetch('/api/live/publish-workspace', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        workspaceId: params.workspace.id,
        title: params.workspace.name,
        description: params.description ?? params.workspace.description ?? '',
        requestedSlug: params.requestedSlug,
        themeAccent: params.themeAccent,
        contextMode: params.contextMode || 'all',
        contextDocIds: Array.isArray(params.contextDocIds) ? params.contextDocIds : undefined,
        selectedDocIds: Array.isArray(params.selectedDocIds) ? params.selectedDocIds : undefined,
        documents: activeDocs.map((d) => ({
          id: d.id,
          title: d.title,
          author: d.author,
          type: d.type,
          tags: d.tags || [],
          properties: d.properties || [],
          notepads: d.notepads || [],
          pageLayout: d.pageLayout,
          folderPath: (d as any).folderPath || '',
          updatedAt: d.updatedAt,
          createdAt: d.createdAt,
          blocks: (d.blocks || []).map((b: any) => ({
            ...b,
            level: b.level ?? b.headingLevel,
            imageCaption: b.imageCaption ?? b.caption,
          })),
        })),
      }),
    });
    const data = await resp.json();
    if (!resp.ok) {
      return { error: data?.error || 'Could not publish workspace.', code: data?.code };
    }
    return { liveWorkspace: data.liveWorkspace };
  } catch (err: any) {
    return { error: err?.message || 'Network error while publishing workspace.' };
  }
}

export async function unpublishWorkspaceLiveApi(workspaceIdOrSlug: string): Promise<boolean> {
  try {
    const headers = await getAuthHeaders();
    const resp = await fetch(`/api/live/publish-workspace/${encodeURIComponent(workspaceIdOrSlug)}`, {
      method: 'DELETE',
      headers,
    });
    return resp.ok;
  } catch {
    return false;
  }
}

export async function publishJottingLiveApi(params: {
  doc: JotDocument;
  workspaceName?: string;
  summary?: string;
  requestedSlug?: string;
}): Promise<{ liveJotting?: LiveJottingFull; error?: string; code?: string }> {
  try {
    const headers = await getAuthHeaders();
    const resp = await fetch('/api/live/publish-jotting', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        docId: params.doc.id,
        workspaceId: params.doc.workspaceId || '',
        workspaceName: params.workspaceName || 'My Workspace',
        title: params.doc.title,
        author: params.doc.author,
        type: params.doc.type,
        summary: params.summary,
        tags: params.doc.tags || [],
        properties: params.doc.properties || [],
        notepads: params.doc.notepads || [],
        pageLayout: params.doc.pageLayout,
        createdAt: params.doc.createdAt,
        updatedAt: params.doc.updatedAt,
        requestedSlug: params.requestedSlug,
        blocks: (params.doc.blocks || []).map((b: any) => ({
          ...b,
          level: b.level ?? b.headingLevel,
          imageCaption: b.imageCaption ?? b.caption,
        })),
      }),
    });
    const data = await resp.json();
    if (!resp.ok) {
      return { error: data?.error || 'Could not publish jotting.', code: data?.code };
    }
    return { liveJotting: data.liveJotting };
  } catch (err: any) {
    return { error: err?.message || 'Network error while publishing jotting.' };
  }
}

export async function unpublishJottingLiveApi(docIdOrSlug: string): Promise<boolean> {
  try {
    const headers = await getAuthHeaders();
    const resp = await fetch(`/api/live/publish-jotting/${encodeURIComponent(docIdOrSlug)}`, {
      method: 'DELETE',
      headers,
    });
    return resp.ok;
  } catch {
    return false;
  }
}

export async function fetchPublicProfileApi(handle: string): Promise<PublicProfileBundle | null> {
  try {
    const resp = await fetch(`/api/profiles/public/${encodeURIComponent(handle)}`);
    if (!resp.ok) return null;
    return await resp.json();
  } catch {
    return null;
  }
}

export async function fetchLiveWorkspaceApi(
  slug: string,
  silentRefresh = false
): Promise<LiveWorkspaceFull | null> {
  try {
    const suffix = silentRefresh ? '?silent=1' : '';
    const resp = await fetch(`/api/live/workspace/${encodeURIComponent(slug)}${suffix}`);
    if (!resp.ok) return null;
    const data = await resp.json();
    return data.liveWorkspace || null;
  } catch {
    return null;
  }
}

export async function fetchLiveJottingApi(
  slug: string,
  silentRefresh = false
): Promise<LiveJottingFull | null> {
  try {
    const suffix = silentRefresh ? '?silent=1' : '';
    const resp = await fetch(`/api/live/jotting/${encodeURIComponent(slug)}${suffix}`);
    if (!resp.ok) return null;
    const data = await resp.json();
    return data.liveJotting || null;
  } catch {
    return null;
  }
}

export async function fetchPublicLiveFeedApi(): Promise<LiveFeedBundle> {
  try {
    const resp = await fetch('/api/live/feed');
    if (!resp.ok) return { liveWorkspaces: [], liveJottings: [], profiles: [] };
    return await resp.json();
  } catch {
    return { liveWorkspaces: [], liveJottings: [], profiles: [] };
  }
}
