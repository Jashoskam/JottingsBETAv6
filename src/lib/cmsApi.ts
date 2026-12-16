import { getSupabaseAuthHeaders } from './supabase';
import type {
  CmsApiKey,
  CmsApiScope,
  CmsCollection,
  CmsEntry,
  CmsEntryStatus,
  CmsOverviewResponse,
  ContentBlock,
} from '../types';

async function cmsFetch<T>(url: string, init: RequestInit = {}): Promise<T> {
  const authHeaders = await getSupabaseAuthHeaders();
  const res = await fetch(url, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...authHeaders,
      ...(init.headers || {}),
    },
  });
  const text = await res.text();
  let data: any = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { error: text };
  }
  if (!res.ok) {
    throw new Error(data?.error || `CMS API request failed (${res.status})`);
  }
  return data as T;
}

export async function fetchCmsOverview(): Promise<CmsOverviewResponse> {
  return cmsFetch<CmsOverviewResponse>('/api/cms/overview', { method: 'GET' });
}

export interface PublishCmsEntryInput {
  documentId: string;
  workspaceId?: string;
  title: string;
  subtitle?: string;
  slug?: string;
  excerpt?: string;
  collection: CmsCollection;
  status: CmsEntryStatus;
  featured?: boolean;
  coverImage?: string;
  authorName?: string;
  authorRole?: string;
  tags?: string[];
  seoTitle?: string;
  seoDescription?: string;
  canonicalUrl?: string;
  blocks: ContentBlock[];
  sourceUpdatedAt?: string;
}

export async function publishCmsEntry(payload: PublishCmsEntryInput): Promise<CmsEntry> {
  const res = await cmsFetch<{ entry: CmsEntry }>('/api/cms/entries/publish', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return res.entry;
}

export async function updateCmsEntry(
  id: string,
  patch: Partial<PublishCmsEntryInput>
): Promise<CmsEntry> {
  const res = await cmsFetch<{ entry: CmsEntry }>(`/api/cms/entries/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });
  return res.entry;
}

export async function deleteCmsEntry(id: string): Promise<void> {
  await cmsFetch<{ deleted: boolean }>(`/api/cms/entries/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

export async function createCmsApiKey(input: {
  name: string;
  scopes: CmsApiScope[];
  allowedOrigins?: string[];
}): Promise<{ apiKey: CmsApiKey; secretKey: string }> {
  return cmsFetch<{ apiKey: CmsApiKey; secretKey: string }>('/api/cms/keys', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function revokeCmsApiKey(id: string): Promise<CmsApiKey> {
  const res = await cmsFetch<{ apiKey: CmsApiKey }>(`/api/cms/keys/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
  return res.apiKey;
}
