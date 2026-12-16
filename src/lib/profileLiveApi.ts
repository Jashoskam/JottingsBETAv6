import { getSupabaseAccessToken } from './supabase';
import type { JotDocument, Workspace } from '../types';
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
  language?: string;
  calloutType?: string;
  title?: string;
  checked?: boolean;
  imageUrl?: string;
  imageCaption?: string;
  tableData?: any;
  mindmapData?: any;
  diagramCode?: string;
  equationSteps?: any[];
  items?: any[];
}

export interface LiveDocumentSnapshot {
  id: string;
  title: string;
  tags: string[];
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
  summary: string;
  tags: string[];
  blocks: LiveBlockSnapshot[];
  views: number;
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
  return activeDocs.filter(
    (d) => (d.workspaceId || params.fallbackWorkspaceId) === params.workspaceId
  );
}

export async function publishWorkspaceLiveApi(params: {
  workspace: Workspace;
  documents: JotDocument[];
  description?: string;
  requestedSlug?: string;
  themeAccent?: string;
  contextMode?: LiveWorkspaceContextMode;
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
        selectedDocIds: Array.isArray(params.selectedDocIds) ? params.selectedDocIds : undefined,
        documents: activeDocs.map((d) => ({
          id: d.id,
          title: d.title,
          tags: d.tags || [],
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
        summary: params.summary,
        tags: params.doc.tags || [],
        requestedSlug: params.requestedSlug,
        blocks: params.doc.blocks || [],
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
