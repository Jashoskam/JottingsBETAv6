import fs from 'fs';
import path from 'path';

export interface UserProfileRecord {
  userId: string;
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

export interface PublicUserProfileRecord {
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
  tableData?: unknown;
  mindmapData?: unknown;
  diagramCode?: string;
  equationSteps?: unknown;
  items?: unknown;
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

export type LiveWorkspaceContextMode = 'context' | 'all' | 'custom';

export interface LiveWorkspaceRecord {
  slug: string;
  workspaceId: string;
  ownerId: string;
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
}

export interface LiveJottingRecord {
  slug: string;
  docId: string;
  workspaceId: string;
  workspaceName: string;
  ownerId: string;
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
}

interface LiveProfilesPersistedState {
  profiles: Record<string, UserProfileRecord>; // keyed by userId
  liveWorkspaces: Record<string, LiveWorkspaceRecord>; // keyed by slug
  liveJottings: Record<string, LiveJottingRecord>; // keyed by slug
  updatedAt: string;
}

const STORE_DIR = path.join(process.cwd(), '.jottinglabs-profiles');
const STORE_FILE = path.join(STORE_DIR, 'store.json');

const RESERVED_HANDLES = new Set([
  'admin',
  'administrator',
  'api',
  'app',
  'auth',
  'billing',
  'docs',
  'explore',
  'help',
  'home',
  'jotting',
  'jottings',
  'jottinglabs',
  'live',
  'login',
  'logout',
  'me',
  'pricing',
  'pro',
  'profile',
  'profiles',
  'public',
  'root',
  'settings',
  'share',
  'signin',
  'signup',
  'support',
  'system',
  'team',
  'unison',
  'workspace',
  'workspaces',
]);

const VALID_ACCENT_COLORS = new Set([
  'indigo',
  'sky',
  'emerald',
  'violet',
  'amber',
  'rose',
  'slate',
]);

let cachedState: LiveProfilesPersistedState | null = null;

function getDefaultState(): LiveProfilesPersistedState {
  return {
    profiles: {},
    liveWorkspaces: {},
    liveJottings: {},
    updatedAt: new Date().toISOString(),
  };
}

function loadState(): LiveProfilesPersistedState {
  if (cachedState) return cachedState;
  try {
    if (fs.existsSync(STORE_FILE)) {
      const raw = fs.readFileSync(STORE_FILE, 'utf8');
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        cachedState = {
          profiles: parsed.profiles && typeof parsed.profiles === 'object' ? parsed.profiles : {},
          liveWorkspaces:
            parsed.liveWorkspaces && typeof parsed.liveWorkspaces === 'object'
              ? parsed.liveWorkspaces
              : {},
          liveJottings:
            parsed.liveJottings && typeof parsed.liveJottings === 'object'
              ? parsed.liveJottings
              : {},
          updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : new Date().toISOString(),
        };
        return cachedState;
      }
    }
  } catch (err) {
    console.warn('[LiveProfilesStore] Could not read persisted store, starting fresh:', err);
  }
  cachedState = getDefaultState();
  return cachedState;
}

function persistState(state: LiveProfilesPersistedState): void {
  state.updatedAt = new Date().toISOString();
  cachedState = state;
  try {
    if (!fs.existsSync(STORE_DIR)) {
      fs.mkdirSync(STORE_DIR, { recursive: true });
    }
    const tmpFile = `${STORE_FILE}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify(state, null, 2), 'utf8');
    fs.renameSync(tmpFile, STORE_FILE);
  } catch (err) {
    console.error('[LiveProfilesStore] Failed to persist store:', err);
  }
}

export function sanitizeHandleCandidate(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/^@+/, '')
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^[-_]+|[-_]+$/g, '')
    .slice(0, 30);
}

export function isValidHandleFormat(handle: string): boolean {
  return /^[a-z0-9][a-z0-9_-]{2,29}$/.test(handle) && !RESERVED_HANDLES.has(handle);
}

export function sanitizeSlugCandidate(raw: string, fallbackPrefix = 'live'): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  if (cleaned.length >= 2) return cleaned;
  return `${fallbackPrefix}-${Math.random().toString(36).slice(2, 8)}`;
}

export function sanitizeSafeHttpUrl(raw?: string | null): string {
  if (!raw || typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return '';
    }
    return parsed.toString().slice(0, 1024);
  } catch {
    return '';
  }
}

function sanitizeAccentColor(raw?: string | null): string {
  if (raw && VALID_ACCENT_COLORS.has(raw.trim().toLowerCase())) {
    return raw.trim().toLowerCase();
  }
  return 'indigo';
}

function findUserIdByHandle(state: LiveProfilesPersistedState, handle: string): string | null {
  const target = handle.toLowerCase();
  for (const [uid, prof] of Object.entries(state.profiles)) {
    if (prof.handle.toLowerCase() === target) return uid;
  }
  return null;
}

function generateUniqueHandle(
  state: LiveProfilesPersistedState,
  seedName?: string,
  seedEmail?: string,
  excludeUserId?: string
): string {
  const emailPrefix = seedEmail ? seedEmail.split('@')[0] : '';
  const baseCandidate =
    sanitizeHandleCandidate(seedName || '') ||
    sanitizeHandleCandidate(emailPrefix) ||
    'writer';

  const normalizedBase =
    baseCandidate.length >= 3 && !RESERVED_HANDLES.has(baseCandidate)
      ? baseCandidate.slice(0, 24)
      : `user-${baseCandidate || 'member'}`.slice(0, 24);

  const existingOwner = findUserIdByHandle(state, normalizedBase);
  if ((!existingOwner || existingOwner === excludeUserId) && isValidHandleFormat(normalizedBase)) {
    return normalizedBase;
  }

  for (let i = 1; i <= 999; i++) {
    const candidate = `${normalizedBase.slice(0, 24)}-${i}`;
    const owner = findUserIdByHandle(state, candidate);
    if ((!owner || owner === excludeUserId) && isValidHandleFormat(candidate)) {
      return candidate;
    }
  }
  return `member-${Math.random().toString(36).slice(2, 8)}`;
}

export function toPublicProfile(profile: UserProfileRecord): PublicUserProfileRecord {
  return {
    handle: profile.handle,
    displayName: profile.displayName,
    headline: profile.headline,
    bio: profile.bio,
    avatarUrl: profile.avatarUrl,
    accentColor: profile.accentColor,
    website: profile.website,
    location: profile.location,
    planTier: profile.planTier,
    isPro: profile.isPro,
    createdAt: profile.createdAt,
    updatedAt: profile.updatedAt,
  };
}

export function getOrCreateUserProfile(params: {
  userId: string;
  email?: string;
  displayName?: string;
  avatarUrl?: string;
  planTier: 'free' | 'pro' | 'team' | 'developer';
  isPro: boolean;
}): UserProfileRecord {
  const state = loadState();
  const existing = state.profiles[params.userId];
  const now = new Date().toISOString();

  if (existing) {
    let changed = false;
    if (existing.planTier !== params.planTier || existing.isPro !== params.isPro) {
      existing.planTier = params.planTier;
      existing.isPro = params.isPro;
      existing.updatedAt = now;
      changed = true;
    }
    if (!existing.avatarUrl && params.avatarUrl) {
      const safeUrl = sanitizeSafeHttpUrl(params.avatarUrl);
      if (safeUrl) {
        existing.avatarUrl = safeUrl;
        existing.updatedAt = now;
        changed = true;
      }
    }
    if (changed) {
      persistState(state);
    }
    return existing;
  }

  const fallbackName =
    (params.displayName || '').trim().slice(0, 80) ||
    (params.email ? params.email.split('@')[0] : '') ||
    'Jotting Member';

  const handle = generateUniqueHandle(state, fallbackName, params.email, params.userId);
  const created: UserProfileRecord = {
    userId: params.userId,
    handle,
    displayName: fallbackName,
    headline: params.isPro ? 'Pro Workspace Publisher' : 'JottingLabs Member',
    bio: '',
    avatarUrl: sanitizeSafeHttpUrl(params.avatarUrl),
    accentColor: 'indigo',
    website: '',
    location: '',
    planTier: params.planTier,
    isPro: params.isPro,
    createdAt: now,
    updatedAt: now,
  };
  state.profiles[params.userId] = created;
  persistState(state);
  return created;
}

export function updateUserProfile(
  userId: string,
  updates: {
    handle?: string;
    displayName?: string;
    headline?: string;
    bio?: string;
    avatarUrl?: string;
    accentColor?: string;
    website?: string;
    location?: string;
  },
  entitlement: {
    email?: string;
    planTier: 'free' | 'pro' | 'team' | 'developer';
    isPro: boolean;
  }
): { profile?: UserProfileRecord; error?: string; status?: number } {
  const state = loadState();
  const current = getOrCreateUserProfile({
    userId,
    email: entitlement.email,
    planTier: entitlement.planTier,
    isPro: entitlement.isPro,
  });

  const nextProfile: UserProfileRecord = {
    ...current,
    planTier: entitlement.planTier,
    isPro: entitlement.isPro,
  };

  if (typeof updates.handle === 'string') {
    const cleaned = sanitizeHandleCandidate(updates.handle);
    if (!isValidHandleFormat(cleaned)) {
      return {
        error:
          'Handle must be 3-30 lowercase letters, numbers, hyphens, or underscores, and cannot use a reserved name.',
        status: 400,
      };
    }
    const existingOwner = findUserIdByHandle(state, cleaned);
    if (existingOwner && existingOwner !== userId) {
      return {
        error: `@${cleaned} is already taken. Try a different handle.`,
        status: 409,
      };
    }
    nextProfile.handle = cleaned;
  }

  if (typeof updates.displayName === 'string') {
    const trimmed = updates.displayName.trim().slice(0, 80);
    if (!trimmed) {
      return { error: 'Display name cannot be empty.', status: 400 };
    }
    nextProfile.displayName = trimmed;
  }

  if (typeof updates.headline === 'string') {
    nextProfile.headline = updates.headline.trim().slice(0, 120);
  }

  if (typeof updates.bio === 'string') {
    nextProfile.bio = updates.bio.trim().slice(0, 500);
  }

  if (typeof updates.location === 'string') {
    nextProfile.location = updates.location.trim().slice(0, 80);
  }

  if (typeof updates.avatarUrl === 'string') {
    const trimmed = updates.avatarUrl.trim();
    if (!trimmed) {
      nextProfile.avatarUrl = '';
    } else {
      const safe = sanitizeSafeHttpUrl(trimmed);
      if (!safe) {
        return { error: 'Avatar URL must start with http:// or https://.', status: 400 };
      }
      nextProfile.avatarUrl = safe;
    }
  }

  if (typeof updates.website === 'string') {
    const trimmed = updates.website.trim();
    if (!trimmed) {
      nextProfile.website = '';
    } else {
      const safe = sanitizeSafeHttpUrl(trimmed);
      if (!safe) {
        return { error: 'Website URL must start with http:// or https://.', status: 400 };
      }
      nextProfile.website = safe;
    }
  }

  if (typeof updates.accentColor === 'string') {
    nextProfile.accentColor = sanitizeAccentColor(updates.accentColor);
  }

  nextProfile.updatedAt = new Date().toISOString();
  state.profiles[userId] = nextProfile;

  // Propagate owner handle/name/avatar updates to their live posts
  for (const ws of Object.values(state.liveWorkspaces)) {
    if (ws.ownerId === userId) {
      ws.ownerHandle = nextProfile.handle;
      ws.ownerDisplayName = nextProfile.displayName;
      ws.ownerAvatarUrl = nextProfile.avatarUrl;
      ws.ownerAccentColor = nextProfile.accentColor;
    }
  }
  for (const jot of Object.values(state.liveJottings)) {
    if (jot.ownerId === userId) {
      jot.ownerHandle = nextProfile.handle;
      jot.ownerDisplayName = nextProfile.displayName;
      jot.ownerAvatarUrl = nextProfile.avatarUrl;
      jot.ownerAccentColor = nextProfile.accentColor;
    }
  }

  persistState(state);
  return { profile: nextProfile };
}

export function checkHandleAvailability(handle: string, excludeUserId?: string): {
  normalized: string;
  valid: boolean;
  available: boolean;
  reason?: string;
} {
  const normalized = sanitizeHandleCandidate(handle);
  if (!isValidHandleFormat(normalized)) {
    return {
      normalized,
      valid: false,
      available: false,
      reason: RESERVED_HANDLES.has(normalized)
        ? 'This handle is reserved.'
        : 'Use 3-30 lowercase letters, numbers, hyphens, or underscores.',
    };
  }
  const state = loadState();
  const owner = findUserIdByHandle(state, normalized);
  if (owner && owner !== excludeUserId) {
    return {
      normalized,
      valid: true,
      available: false,
      reason: 'Already claimed by another user.',
    };
  }
  return { normalized, valid: true, available: true };
}

function sanitizeBlocksForLive(rawBlocks: unknown): LiveBlockSnapshot[] {
  if (!Array.isArray(rawBlocks)) return [];
  const safeBlocks: LiveBlockSnapshot[] = [];
  for (const item of rawBlocks.slice(0, 300)) {
    if (!item || typeof item !== 'object') continue;
    const b = item as Record<string, any>;
    const type = typeof b.type === 'string' ? b.type.slice(0, 40) : 'paragraph';
    const content = typeof b.content === 'string' ? b.content.slice(0, 40000) : '';
    const block: LiveBlockSnapshot = {
      id: typeof b.id === 'string' ? b.id.slice(0, 80) : `blk-${safeBlocks.length}`,
      type,
      content,
    };
    const rawLevel = typeof b.level === 'number' ? b.level : b.headingLevel;
    if (typeof rawLevel === 'number' && rawLevel >= 1 && rawLevel <= 6) block.level = rawLevel;
    if (typeof b.language === 'string') block.language = b.language.slice(0, 32);
    if (typeof b.calloutType === 'string') block.calloutType = b.calloutType.slice(0, 32);
    if (typeof b.title === 'string') block.title = b.title.slice(0, 200);
    if (typeof b.checked === 'boolean') block.checked = b.checked;
    if (typeof b.imageUrl === 'string') {
      const safeImg = sanitizeSafeHttpUrl(b.imageUrl);
      if (safeImg) block.imageUrl = safeImg;
    }
    const rawCaption = typeof b.imageCaption === 'string' ? b.imageCaption : b.caption;
    if (typeof rawCaption === 'string') block.imageCaption = rawCaption.slice(0, 300);
    if (b.tableData && typeof b.tableData === 'object') block.tableData = b.tableData;
    if (b.mindmapData && typeof b.mindmapData === 'object') block.mindmapData = b.mindmapData;
    if (typeof b.diagramCode === 'string') block.diagramCode = b.diagramCode.slice(0, 20000);
    if (Array.isArray(b.equationSteps)) block.equationSteps = b.equationSteps.slice(0, 50);
    if (Array.isArray(b.items)) block.items = b.items.slice(0, 100);
    safeBlocks.push(block);
  }
  return safeBlocks;
}

function sanitizeDocumentsForLive(rawDocs: unknown): LiveDocumentSnapshot[] {
  if (!Array.isArray(rawDocs)) return [];
  const safeDocs: LiveDocumentSnapshot[] = [];
  for (const item of rawDocs.slice(0, 80)) {
    if (!item || typeof item !== 'object') continue;
    const d = item as Record<string, any>;
    if (d.isDeleted) continue;
    const id = typeof d.id === 'string' ? d.id.slice(0, 120) : `doc-${safeDocs.length}`;
    const title = (typeof d.title === 'string' ? d.title.trim() : 'Untitled Jotting').slice(0, 180) || 'Untitled Jotting';
    const tags = Array.isArray(d.tags)
      ? d.tags
          .filter((t: unknown): t is string => typeof t === 'string')
          .map((t) => t.trim().slice(0, 40))
          .filter(Boolean)
          .slice(0, 16)
      : [];
    const folderPath = typeof d.folderPath === 'string' ? d.folderPath.trim().slice(0, 160) : undefined;
    safeDocs.push({
      id,
      title,
      tags,
      folderPath,
      updatedAt: typeof d.updatedAt === 'string' ? d.updatedAt : new Date().toISOString(),
      createdAt: typeof d.createdAt === 'string' ? d.createdAt : new Date().toISOString(),
      blocks: sanitizeBlocksForLive(d.blocks),
    });
  }
  return safeDocs;
}

export function publishLiveWorkspace(params: {
  owner: UserProfileRecord;
  workspaceId: string;
  title: string;
  description?: string;
  requestedSlug?: string;
  themeAccent?: string;
  contextMode?: LiveWorkspaceContextMode;
  selectedDocIds?: unknown;
  documents: unknown;
}): { liveWorkspace?: LiveWorkspaceRecord; error?: string; status?: number } {
  const state = loadState();
  const cleanWorkspaceId = params.workspaceId.trim().slice(0, 120);
  if (!cleanWorkspaceId) {
    return { error: 'Workspace ID is required.', status: 400 };
  }

  const cleanTitle = (params.title || 'Live Workspace').trim().slice(0, 120);
  const cleanDescription = (params.description || '').trim().slice(0, 400);
  const contextMode: LiveWorkspaceContextMode =
    params.contextMode === 'context' || params.contextMode === 'custom' || params.contextMode === 'all'
      ? params.contextMode
      : 'all';
  const selectedDocIds = Array.isArray(params.selectedDocIds)
    ? Array.from(
        new Set(
          params.selectedDocIds
            .filter((id): id is string => typeof id === 'string')
            .map((id) => id.trim().slice(0, 120))
            .filter(Boolean)
        )
      ).slice(0, 80)
    : undefined;
  const safeDocs = sanitizeDocumentsForLive(params.documents);
  const now = new Date().toISOString();

  // Check if this user already published this workspace
  let existingEntry: LiveWorkspaceRecord | null = null;
  for (const ws of Object.values(state.liveWorkspaces)) {
    if (ws.ownerId === params.owner.userId && ws.workspaceId === cleanWorkspaceId) {
      existingEntry = ws;
      break;
    }
  }

  let slug = existingEntry?.slug || '';
  if (params.requestedSlug && params.requestedSlug.trim()) {
    const candidate = sanitizeSlugCandidate(params.requestedSlug, 'workspace');
    const colliding = state.liveWorkspaces[candidate];
    if (colliding && !(colliding.ownerId === params.owner.userId && colliding.workspaceId === cleanWorkspaceId)) {
      return { error: `The live URL slug "${candidate}" is already in use.`, status: 409 };
    }
    if (existingEntry && existingEntry.slug !== candidate) {
      delete state.liveWorkspaces[existingEntry.slug];
    }
    slug = candidate;
  } else if (!slug) {
    const base = sanitizeSlugCandidate(`${params.owner.handle}-${cleanTitle}`, 'workspace');
    slug = base;
    let suffix = 1;
    while (state.liveWorkspaces[slug]) {
      slug = `${base.slice(0, 56)}-${suffix++}`;
    }
  }

  const record: LiveWorkspaceRecord = {
    slug,
    workspaceId: cleanWorkspaceId,
    ownerId: params.owner.userId,
    ownerHandle: params.owner.handle,
    ownerDisplayName: params.owner.displayName,
    ownerAvatarUrl: params.owner.avatarUrl,
    ownerAccentColor: params.owner.accentColor,
    title: cleanTitle,
    description: cleanDescription,
    themeAccent: sanitizeAccentColor(params.themeAccent || params.owner.accentColor),
    contextMode,
    selectedDocIds,
    documents: safeDocs,
    docCount: safeDocs.length,
    views: existingEntry?.views ?? 0,
    publishedAt: existingEntry?.publishedAt ?? now,
    updatedAt: now,
  };

  state.liveWorkspaces[slug] = record;
  persistState(state);
  return { liveWorkspace: record };
}

export function unpublishLiveWorkspace(ownerId: string, workspaceIdOrSlug: string): boolean {
  const state = loadState();
  let removed = false;
  for (const [slug, ws] of Object.entries(state.liveWorkspaces)) {
    if (
      ws.ownerId === ownerId &&
      (ws.workspaceId === workspaceIdOrSlug || ws.slug === workspaceIdOrSlug)
    ) {
      delete state.liveWorkspaces[slug];
      removed = true;
    }
  }
  if (removed) persistState(state);
  return removed;
}

export function publishLiveJotting(params: {
  owner: UserProfileRecord;
  docId: string;
  workspaceId?: string;
  workspaceName?: string;
  title: string;
  summary?: string;
  tags?: unknown;
  requestedSlug?: string;
  blocks: unknown;
}): { liveJotting?: LiveJottingRecord; error?: string; status?: number } {
  const state = loadState();
  const cleanDocId = params.docId.trim().slice(0, 120);
  if (!cleanDocId) {
    return { error: 'Document ID is required.', status: 400 };
  }

  const cleanTitle = (params.title || 'Untitled Jotting').trim().slice(0, 180);
  const safeBlocks = sanitizeBlocksForLive(params.blocks);
  const autoSummary =
    (params.summary || '').trim().slice(0, 280) ||
    safeBlocks
      .find((b) => b.type === 'paragraph' && b.content.trim().length > 0)
      ?.content.replace(/[#*_`[\]]+/g, '')
      .trim()
      .slice(0, 180) ||
    '';

  const safeTags = Array.isArray(params.tags)
    ? params.tags
        .filter((t: unknown): t is string => typeof t === 'string')
        .map((t) => t.trim().slice(0, 40))
        .filter(Boolean)
        .slice(0, 16)
    : [];

  const now = new Date().toISOString();

  let existingEntry: LiveJottingRecord | null = null;
  for (const jot of Object.values(state.liveJottings)) {
    if (jot.ownerId === params.owner.userId && jot.docId === cleanDocId) {
      existingEntry = jot;
      break;
    }
  }

  let slug = existingEntry?.slug || '';
  if (params.requestedSlug && params.requestedSlug.trim()) {
    const candidate = sanitizeSlugCandidate(params.requestedSlug, 'jotting');
    const colliding = state.liveJottings[candidate];
    if (colliding && !(colliding.ownerId === params.owner.userId && colliding.docId === cleanDocId)) {
      return { error: `The live jotting slug "${candidate}" is already in use.`, status: 409 };
    }
    if (existingEntry && existingEntry.slug !== candidate) {
      delete state.liveJottings[existingEntry.slug];
    }
    slug = candidate;
  } else if (!slug) {
    const base = sanitizeSlugCandidate(`${params.owner.handle}-${cleanTitle}`, 'jotting');
    slug = base;
    let suffix = 1;
    while (state.liveJottings[slug]) {
      slug = `${base.slice(0, 56)}-${suffix++}`;
    }
  }

  const record: LiveJottingRecord = {
    slug,
    docId: cleanDocId,
    workspaceId: (params.workspaceId || '').trim().slice(0, 120),
    workspaceName: (params.workspaceName || 'My Workspace').trim().slice(0, 120),
    ownerId: params.owner.userId,
    ownerHandle: params.owner.handle,
    ownerDisplayName: params.owner.displayName,
    ownerAvatarUrl: params.owner.avatarUrl,
    ownerAccentColor: params.owner.accentColor,
    title: cleanTitle,
    summary: autoSummary,
    tags: safeTags,
    blocks: safeBlocks,
    views: existingEntry?.views ?? 0,
    publishedAt: existingEntry?.publishedAt ?? now,
    updatedAt: now,
  };

  state.liveJottings[slug] = record;
  persistState(state);
  return { liveJotting: record };
}

export function unpublishLiveJotting(ownerId: string, docIdOrSlug: string): boolean {
  const state = loadState();
  let removed = false;
  for (const [slug, jot] of Object.entries(state.liveJottings)) {
    if (
      jot.ownerId === ownerId &&
      (jot.docId === docIdOrSlug || jot.slug === docIdOrSlug)
    ) {
      delete state.liveJottings[slug];
      removed = true;
    }
  }
  if (removed) persistState(state);
  return removed;
}

export function getOwnerLivePosts(ownerId: string): {
  liveWorkspaces: Array<Omit<LiveWorkspaceRecord, 'ownerId' | 'documents'> & { docTitles: string[] }>;
  liveJottings: Array<Omit<LiveJottingRecord, 'ownerId' | 'blocks'> & { blockCount: number }>;
} {
  const state = loadState();
  const liveWorkspaces = Object.values(state.liveWorkspaces)
    .filter((ws) => ws.ownerId === ownerId)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .map(({ ownerId: _o, documents, ...rest }) => ({
      ...rest,
      docTitles: documents.slice(0, 5).map((d) => d.title),
    }));

  const liveJottings = Object.values(state.liveJottings)
    .filter((j) => j.ownerId === ownerId)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .map(({ ownerId: _o, blocks, ...rest }) => ({
      ...rest,
      blockCount: blocks.length,
    }));

  return { liveWorkspaces, liveJottings };
}

export function getPublicProfileByHandle(handle: string): {
  profile: PublicUserProfileRecord;
  liveWorkspaces: Array<Omit<LiveWorkspaceRecord, 'ownerId' | 'documents'> & { docTitles: string[] }>;
  liveJottings: Array<Omit<LiveJottingRecord, 'ownerId' | 'blocks'> & { blockCount: number }>;
} | null {
  const state = loadState();
  const normalized = sanitizeHandleCandidate(handle);
  const ownerId = findUserIdByHandle(state, normalized);
  if (!ownerId) return null;
  const profile = state.profiles[ownerId];
  if (!profile) return null;

  const { liveWorkspaces, liveJottings } = getOwnerLivePosts(ownerId);
  return {
    profile: toPublicProfile(profile),
    liveWorkspaces,
    liveJottings,
  };
}

export function getLiveWorkspaceBySlug(
  slug: string,
  incrementViews = true
): (Omit<LiveWorkspaceRecord, 'ownerId'> & { ownerProfile?: PublicUserProfileRecord }) | null {
  const state = loadState();
  const clean = sanitizeSlugCandidate(slug, 'workspace');
  const ws = state.liveWorkspaces[clean] || state.liveWorkspaces[slug.trim().toLowerCase()];
  if (!ws) return null;
  if (incrementViews) {
    ws.views = (ws.views || 0) + 1;
    persistState(state);
  }
  const ownerProf = state.profiles[ws.ownerId];
  const { ownerId: _o, ...safeWs } = ws;
  return {
    ...safeWs,
    ownerProfile: ownerProf ? toPublicProfile(ownerProf) : undefined,
  };
}

export function getLiveJottingBySlug(
  slug: string,
  incrementViews = true
): (Omit<LiveJottingRecord, 'ownerId'> & { ownerProfile?: PublicUserProfileRecord }) | null {
  const state = loadState();
  const clean = sanitizeSlugCandidate(slug, 'jotting');
  const jot = state.liveJottings[clean] || state.liveJottings[slug.trim().toLowerCase()];
  if (!jot) return null;
  if (incrementViews) {
    jot.views = (jot.views || 0) + 1;
    persistState(state);
  }
  const ownerProf = state.profiles[jot.ownerId];
  const { ownerId: _o, ...safeJot } = jot;
  return {
    ...safeJot,
    ownerProfile: ownerProf ? toPublicProfile(ownerProf) : undefined,
  };
}

export function getPublicLiveFeed(): {
  liveWorkspaces: Array<Omit<LiveWorkspaceRecord, 'ownerId' | 'documents'> & { docTitles: string[] }>;
  liveJottings: Array<Omit<LiveJottingRecord, 'ownerId' | 'blocks'> & { blockCount: number }>;
  profiles: PublicUserProfileRecord[];
} {
  const state = loadState();
  const liveWorkspaces = Object.values(state.liveWorkspaces)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .slice(0, 40)
    .map(({ ownerId: _o, documents, ...rest }) => ({
      ...rest,
      docTitles: documents.slice(0, 5).map((d) => d.title),
    }));

  const liveJottings = Object.values(state.liveJottings)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .slice(0, 40)
    .map(({ ownerId: _o, blocks, ...rest }) => ({
      ...rest,
      blockCount: blocks.length,
    }));

  const profiles = Object.values(state.profiles)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .slice(0, 30)
    .map(toPublicProfile);

  return { liveWorkspaces, liveJottings, profiles };
}
