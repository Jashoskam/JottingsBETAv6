import { acknowledgeDraftCloudRevision, discardLocalDraft } from '../utils/dataIntegrity';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import {
  JotDocument,
  Workspace,
  UnisonUser,
  NoteComment,
  Attachment,
  QuickLink,
  Flashcard,
  PlanTier,
} from '../types';
import {
  getDocsFromLocalStorage,
  saveDocsToLocalStorage,
  getWorkspacesFromLocalStorage,
  saveWorkspacesToLocalStorage,
  getVersionsFromLocalStorage,
  saveVersionsToLocalStorage,
  getMindmapsFromLocalStorage,
  saveMindmapsToLocalStorage,
  getCommentsFromLocalStorage,
  saveCommentsToLocalStorage,
  getOfflineQueue,
  setOfflineQueue,
  enqueueOfflineAction,
  OfflineAction,
  isOnline,
  isValidOfflineAction,
  getOfflineActionDomainAndKey,
  getActiveVaultCacheOwner,
  setActiveVaultCacheOwner,
  clearUserVaultLocalStorage,
} from '../utils/offlineStorage';
import {
  isMarkdownJottingDoc,
  buildJottingsBacklinkGraph,
} from '../utils/wikilinkParser';
import {
  getDocLocalRevision,
  getDocSyncedRevision,
  getPendingDirtyDocIds,
  markDocRevisionSyncedToCloud,
  resolveSafeNonRegressiveDocumentMerge,
  saveTempDocDraft,
  SYSTEM_CONTENT_HASH_PROP,
  SYSTEM_LOCAL_REV_PROP,
  computeDocContentHash,
  validateAndSanitizeDocument,
} from '../utils/dataIntegrity';
import {
  capInlineVersionHistory,
  computeDeltaCursorWithSkew,
  computeNextSyncCursor,
  readSyncCursor,
  sanitizeAttachmentsForCloudState,
  writeSyncCursor,
} from '../utils/supabaseEgressGuard';

import {
  isPlaceholderSupabaseKey,
  normalizeSupabaseValue,
  validateSupabaseUrl,
} from '../utils/supabaseConfigValidation';
import {
  notifyCanvasDocumentWebhookEvent,
  resetCanvasWebhookClientState,
} from '../utils/canvasWebhookClient';

const metaEnv = (typeof import.meta !== 'undefined' && (import.meta as any).env) || {};
const procEnv = (typeof process !== 'undefined' && process.env) || {};

export const LOCAL_ACCOUNTS_KEY = 'unison_registered_accounts';
export const CURRENT_USER_KEY = 'current_unison_user';
export const SUPABASE_URL_KEY = 'supabase_url';
export const SUPABASE_ANON_KEY_KEY = 'supabase_anon_key';
export const DEFAULT_SYNC_USER_ID = 'default-workspace-user';

export function getSupabaseConfig(): { url: string; key: string; invalidUrlReason?: string } {
  const rawEnvUrl =
    metaEnv.VITE_SUPABASE_URL ||
    metaEnv.NEXT_PUBLIC_SUPABASE_URL ||
    procEnv.VITE_SUPABASE_URL ||
    procEnv.NEXT_PUBLIC_SUPABASE_URL ||
    '';
  const rawEnvKey =
    metaEnv.VITE_SUPABASE_PUBLISHABLE_KEY ||
    metaEnv.VITE_SUPABASE_ANON_KEY ||
    metaEnv.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    procEnv.VITE_SUPABASE_PUBLISHABLE_KEY ||
    procEnv.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    '';

  let rawUrl = rawEnvUrl;
  let rawKey = rawEnvKey;
  let usedLocalStorageUrl = false;

  if (typeof window !== 'undefined' && window.localStorage) {
    if (!rawUrl) {
      const storedUrl = window.localStorage.getItem(SUPABASE_URL_KEY) || '';
      if (storedUrl) {
        rawUrl = storedUrl;
        usedLocalStorageUrl = true;
      }
    }
    if (!rawKey) {
      rawKey = window.localStorage.getItem(SUPABASE_ANON_KEY_KEY) || '';
    }
  }

  const urlCheck = validateSupabaseUrl(rawUrl);
  if (usedLocalStorageUrl && urlCheck.wasProvided && !urlCheck.valid) {
    try {
      window.localStorage.removeItem(SUPABASE_URL_KEY);
    } catch {}
  }

  const cleanedKey = isPlaceholderSupabaseKey(rawKey) ? '' : normalizeSupabaseValue(rawKey);

  return {
    url: urlCheck.valid ? urlCheck.normalizedUrl : '',
    key: cleanedKey,
    invalidUrlReason: !urlCheck.valid && urlCheck.wasProvided ? urlCheck.reason : undefined,
  };
}

export function getGoogleOAuthDiagnosticUrls(): {
  supabaseCallbackUrl: string | null;
  supabaseProjectRef: string | null;
  supabaseUrlConfigLink: string | null;
  appCallbackUrl: string;
  wildcardRedirectUrl: string;
  appOrigin: string;
} {
  const { url } = getSupabaseConfig();
  const cleanSupabaseUrl = url.replace(/\/+$/, '');
  const appOrigin = typeof window !== 'undefined' ? window.location.origin : '';
  let supabaseProjectRef: string | null = null;
  try {
    if (cleanSupabaseUrl) {
      const parsed = new URL(cleanSupabaseUrl);
      const match = parsed.hostname.match(/^([a-z0-9-]+)\.supabase\.co$/i);
      if (match) {
        supabaseProjectRef = match[1];
      }
    }
  } catch {
    // ignore invalid URL
  }

  let wildcardRedirectUrl = appOrigin ? `${appOrigin}/**` : 'https://*.run.app/**';
  try {
    if (appOrigin) {
      const originHost = new URL(appOrigin).hostname;
      if (originHost.endsWith('.run.app')) {
        wildcardRedirectUrl = 'https://*.run.app/**';
      }
    }
  } catch {
    // ignore
  }

  return {
    supabaseCallbackUrl: cleanSupabaseUrl ? `${cleanSupabaseUrl}/auth/v1/callback` : null,
    supabaseProjectRef,
    supabaseUrlConfigLink: supabaseProjectRef
      ? `https://supabase.com/dashboard/project/${supabaseProjectRef}/auth/url-configuration`
      : 'https://supabase.com/dashboard',
    appCallbackUrl: appOrigin ? `${appOrigin}/auth/callback` : '/auth/callback',
    wildcardRedirectUrl,
    appOrigin,
  };
}

export const CLIENT_INSTANCE_ID = `tab_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;

const recentLocalDocWrites = new Map<string, number>();

export function markLocalDocWrite(docId: string) {
  if (docId) recentLocalDocWrites.set(docId, Date.now());
}

export function isRecentLocalDocWrite(docId: string, updatedBy?: string | null, windowMs = 4000): boolean {
  if (updatedBy && updatedBy === CLIENT_INSTANCE_ID) return true;
  const ts = recentLocalDocWrites.get(docId);
  if (!ts) return false;
  return Date.now() - ts < windowMs;
}

function isMissingColumnError(error: any): boolean {
  if (!error) return false;
  const msg = String(error.message || '');
  return (
    error.code === 'PGRST204' ||
    error.code === '42703' ||
    msg.includes('column')
  );
}

const missingTablesNotified = new Set<string>();
const missingCloudTables = new Set<string>();
const knownMissingColumnsByTable = new Map<string, Set<string>>();


export const CLOUD_SYNC_ISSUE_EVENT = 'jottings:cloud-sync-issue';

export interface CloudSyncIssue {
  documentId?: string;
  ownerId?: string;
  kind: 'invalid_config' | 'auth_required' | 'permission_denied' | 'missing_table' | 'network' | 'conflict' | 'unknown';
  table?: string;
  code?: string;
  message: string;
  timestamp: string;
}

let lastCloudSyncIssue: CloudSyncIssue | null = null;
let activeSessionRefreshPromise: Promise<boolean> | null = null;

function setLastCloudSyncIssue(issue: CloudSyncIssue | null) {
  lastCloudSyncIssue = issue;
  if (typeof window !== 'undefined') {
    try {
      window.dispatchEvent(new CustomEvent(CLOUD_SYNC_ISSUE_EVENT, { detail: issue }));
    } catch {}
  }
}

export function getLastCloudSyncIssue(): CloudSyncIssue | null {
  return lastCloudSyncIssue;
}

export function getSupabaseConfigIssue(): CloudSyncIssue | null {
  return lastCloudSyncIssue?.kind === 'invalid_config' ? lastCloudSyncIssue : null;
}

function recordInvalidSupabaseConfig(reason?: string) {
  const detail =
    reason || 'Supabase URL must be a valid HTTP or HTTPS URL (for example, https://your-ref.supabase.co).';
  setLastCloudSyncIssue({
    kind: 'invalid_config',
    message: `Cloud sync paused (offline mode): ${detail}`,
    timestamp: new Date().toISOString(),
  });
}

export function clearLastCloudSyncIssue(): void {
  if (lastCloudSyncIssue !== null) {
    setLastCloudSyncIssue(null);
  }
}

export function isCloudTableMissing(tableName: string): boolean {
  return missingCloudTables.has(tableName);
}

export function getMissingCloudTables(): string[] {
  return Array.from(missingCloudTables);
}

export function resetCloudSchemaCaches(): void {
  missingCloudTables.clear();
  knownMissingColumnsByTable.clear();
  clearLastCloudSyncIssue();
}

function isMissingTableError(error: any, tableName?: string): boolean {
  if (!error) return false;
  const msg = String(error.message || '');
  const isMissing =
    error.code === 'PGRST205' ||
    error.code === '42P01' ||
    msg.includes('Could not find the table') ||
    (msg.includes('relation') && msg.includes('does not exist'));
  if (isMissing && tableName) {
    missingCloudTables.add(tableName);
    if (!missingTablesNotified.has(tableName)) {
      missingTablesNotified.add(tableName);
      console.warn(
        `Supabase table "${tableName}" not yet migrated. Run supabase_schema.sql in Supabase SQL Editor to enable cloud persistence for ${tableName}.`
      );
    }
  }
  return isMissing;
}

function isAuthOrRlsError(error: any): boolean {
  if (!error) return false;
  const code = String(error.code || '');
  const status = Number(error.status || error.statusCode || 0);
  const msg = String(error.message || '').toLowerCase();
  return (
    status === 401 ||
    status === 403 ||
    code === '42501' ||
    code === 'PGRST301' ||
    code === 'PGRST302' ||
    msg.includes('row-level security') ||
    msg.includes('jwt expired') ||
    msg.includes('invalid jwt') ||
    msg.includes('not authenticated') ||
    msg.includes('permission denied')
  );
}

async function tryRefreshSessionOnce(): Promise<boolean> {
  if (activeSessionRefreshPromise) return activeSessionRefreshPromise;
  activeSessionRefreshPromise = (async () => {
    try {
      const { data: sessData } = await supabase.auth.getSession();
      if (!sessData?.session) return false;
      const refreshFn = (supabase.auth as any)?.refreshSession;
      if (typeof refreshFn !== 'function') return Boolean(sessData.session.access_token);
      const { data, error } = await refreshFn.call(supabase.auth);
      return Boolean(!error && data?.session?.access_token);
    } catch {
      return false;
    }
  })().finally(() => {
    activeSessionRefreshPromise = null;
  });
  return activeSessionRefreshPromise;
}

async function recordSupabaseWriteError(table: string, error: any): Promise<void> {
  if (!error) return;
  if (isMissingTableError(error, table)) {
    return;
  }
  const rawMsg = String(error.message || 'Cloud sync error');
  if (isAuthOrRlsError(error)) {
    let hasSession = false;
    try {
      const { data } = await supabase.auth.getSession();
      hasSession = Boolean(data?.session?.access_token);
    } catch {}
    setLastCloudSyncIssue({
      kind: hasSession ? 'permission_denied' : 'auth_required',
      table,
      code: error.code ? String(error.code) : undefined,
      message: hasSession
        ? `Cloud permission denied while saving ${table} (${rawMsg}).`
        : 'Supabase session expired — sign in again to resume cloud save.',
      timestamp: new Date().toISOString(),
    });
    return;
  }
  const lower = rawMsg.toLowerCase();
  const isNet = lower.includes('failed to fetch') || lower.includes('network') || lower.includes('timeout');
  setLastCloudSyncIssue({
    kind: isNet ? 'network' : 'unknown',
    table,
    code: error.code ? String(error.code) : undefined,
    message: isNet
      ? 'Network error reaching Supabase cloud.'
      : `Cloud save failed on ${table}: ${rawMsg}`,
    timestamp: new Date().toISOString(),
  });
}

function stripKnownMissingColumns(table: string, rows: Record<string, any>[]): Record<string, any>[] {
  const known = knownMissingColumnsByTable.get(table);
  if (!known || known.size === 0) {
    return rows.map((r) => ({ ...r }));
  }
  return rows.map((r) => {
    const next = { ...r };
    known.forEach((col) => {
      delete next[col];
    });
    return next;
  });
}

async function upsertTableWithSchemaFallback(
  table: string,
  rows: Record<string, any>[],
  onConflict: string = 'id'
): Promise<{ error: any | null; missingTable?: boolean }> {
  if (rows.length === 0) return { error: null };
  if (missingCloudTables.has(table)) {
    return {
      error: {
        code: 'PGRST205',
        message: `Could not find the table 'public.${table}' in the schema cache`,
      },
      missingTable: true,
    };
  }

  let workingRows = stripKnownMissingColumns(table, rows);
  let refreshedAuth = false;

  for (let attempt = 0; attempt < 12; attempt++) {
    const { error } = await supabase.from(table).upsert(workingRows, { onConflict });
    if (!error) {
      if (lastCloudSyncIssue?.table === table || lastCloudSyncIssue?.kind === 'auth_required') {
        clearLastCloudSyncIssue();
      }
      return { error: null };
    }

    if (isMissingTableError(error, table)) {
      return { error, missingTable: true };
    }

    if (isMissingColumnError(error)) {
      const missingCol = extractMissingColumnName(error);
      if (missingCol) {
        let tableCols = knownMissingColumnsByTable.get(table);
        if (!tableCols) {
          tableCols = new Set<string>();
          knownMissingColumnsByTable.set(table, tableCols);
        }
        if (!tableCols.has(missingCol)) {
          tableCols.add(missingCol);
          workingRows = workingRows.map((r) => {
            const next = { ...r };
            delete next[missingCol];
            return next;
          });
          continue;
        }
      }
      await recordSupabaseWriteError(table, error);
      return { error };
    }

    if (isAuthOrRlsError(error) && !refreshedAuth) {
      refreshedAuth = true;
      const refreshed = await tryRefreshSessionOnce();
      if (refreshed) {
        continue;
      }
    }

    await recordSupabaseWriteError(table, error);
    return { error };
  }

  const finalAttempt = await supabase.from(table).upsert(workingRows, { onConflict });
  if (!finalAttempt.error) {
    clearLastCloudSyncIssue();
    return { error: null };
  }
  await recordSupabaseWriteError(table, finalAttempt.error);
  return { error: finalAttempt.error, missingTable: isMissingTableError(finalAttempt.error, table) };
}

const initialConfig = getSupabaseConfig();
export let isSupabaseConfigured = Boolean(initialConfig.url && initialConfig.key);
if (initialConfig.invalidUrlReason) {
  recordInvalidSupabaseConfig(initialConfig.invalidUrlReason);
}

function createSafeUnconfiguredClient(): SupabaseClient {
  const errResult = {
    data: null,
    error: {
      message:
        'Supabase is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY in your environment.',
    },
  };
  const noopQuery: any = new Proxy(
    () => Promise.resolve({ data: [], error: errResult.error }),
    {
      get(_t, prop) {
        if (prop === 'then') {
          return (resolve: any) => resolve({ data: [], error: errResult.error });
        }
        if (prop === 'single' || prop === 'maybeSingle') {
          return () => Promise.resolve(errResult);
        }
        return () => noopQuery;
      },
      apply() {
        return noopQuery;
      },
    }
  );
  return {
    auth: {
      getSession: async () => ({ data: { session: null }, error: null }),
      getUser: async () => ({ data: { user: null }, error: null }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
      signInWithPassword: async () => errResult,
      signUp: async () => errResult,
      signInWithOAuth: async () => errResult,
      signOut: async () => ({ error: null }),
      resetPasswordForEmail: async () => errResult,
      resend: async () => errResult,
      updateUser: async () => errResult,
    },
    from: () => noopQuery,
    storage: {
      from: () => ({
        upload: async () => errResult,
        getPublicUrl: () => ({ data: { publicUrl: '' } }),
        createSignedUrl: async () => ({ data: { signedUrl: '' }, error: errResult.error }),
        remove: async () => errResult,
      }),
    },
    channel: () => ({
      on: function () { return this; },
      subscribe: () => ({ unsubscribe: () => {} }),
      send: async () => 'ok',
      track: async () => 'ok',
      untrack: async () => 'ok',
      presenceState: () => ({}),
    }),
  } as unknown as SupabaseClient;
}

function buildSupabaseClient(url: string, key: string): SupabaseClient {
  const urlCheck = validateSupabaseUrl(url);
  const cleanedKey = isPlaceholderSupabaseKey(key) ? '' : normalizeSupabaseValue(key);
  if (!urlCheck.valid || !cleanedKey) {
    if (urlCheck.wasProvided && !urlCheck.valid) {
      recordInvalidSupabaseConfig(urlCheck.reason);
    }
    isSupabaseConfigured = false;
    return createSafeUnconfiguredClient();
  }
  try {
    return createClient(urlCheck.normalizedUrl, cleanedKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        flowType: 'pkce',
      },
      realtime: {
        params: {
          eventsPerSecond: 10,
        },
      },
    });
  } catch (err: any) {
    recordInvalidSupabaseConfig(err?.message || 'Failed to initialize Supabase client.');
    isSupabaseConfigured = false;
    return createSafeUnconfiguredClient();
  }
}

export let supabase: SupabaseClient = isSupabaseConfigured
  ? buildSupabaseClient(initialConfig.url, initialConfig.key)
  : createSafeUnconfiguredClient();

export function setSupabaseConfig(url: string, key: string) {
  const urlCheck = validateSupabaseUrl(url);
  const cleanUrl = urlCheck.valid ? urlCheck.normalizedUrl : '';
  const cleanKey = isPlaceholderSupabaseKey(key) ? '' : normalizeSupabaseValue(key);

  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      if (cleanUrl) {
        window.localStorage.setItem(SUPABASE_URL_KEY, cleanUrl);
      } else {
        window.localStorage.removeItem(SUPABASE_URL_KEY);
      }
      if (cleanKey) {
        window.localStorage.setItem(SUPABASE_ANON_KEY_KEY, cleanKey);
      } else {
        window.localStorage.removeItem(SUPABASE_ANON_KEY_KEY);
      }
    } catch {}
  }

  isSupabaseConfigured = Boolean(cleanUrl && cleanKey);
  if (isSupabaseConfigured) {
    supabase = buildSupabaseClient(cleanUrl, cleanKey);
    if (isSupabaseConfigured && lastCloudSyncIssue?.kind === 'invalid_config') {
      clearLastCloudSyncIssue();
    }
  } else {
    supabase = createSafeUnconfiguredClient();
    if (urlCheck.wasProvided && !urlCheck.valid) {
      recordInvalidSupabaseConfig(urlCheck.reason);
    }
  }
  return supabase;
}

let supabaseInitPromise: Promise<boolean> | null = null;

export async function ensureSupabaseInitialized(forceRefresh = false): Promise<boolean> {
  if (!forceRefresh && isSupabaseConfigured) {
    return true;
  }
  if (!forceRefresh && supabaseInitPromise) {
    return supabaseInitPromise;
  }
  supabaseInitPromise = (async () => {
    try {
      const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const timer = controller ? setTimeout(() => controller.abort(), 4500) : null;
      const resp = await fetch('/api/supabase-config', {
        signal: controller?.signal,
      }).finally(() => {
        if (timer) clearTimeout(timer);
      });
      if (resp.ok) {
        const cfg = await resp.json();
        const urlCheck = validateSupabaseUrl(cfg?.url);
        const keyValid = !isPlaceholderSupabaseKey(cfg?.publishableKey);
        if (urlCheck.valid && keyValid) {
          const current = getSupabaseConfig();
          const cleanKey = normalizeSupabaseValue(cfg.publishableKey);
          if (current.url !== urlCheck.normalizedUrl || current.key !== cleanKey || !isSupabaseConfigured) {
            setSupabaseConfig(urlCheck.normalizedUrl, cleanKey);
          }
          return isSupabaseConfigured;
        }
        if (typeof cfg?.configIssue === 'string' && cfg.configIssue.trim()) {
          recordInvalidSupabaseConfig(cfg.configIssue.trim());
        } else if (urlCheck.wasProvided && !urlCheck.valid) {
          recordInvalidSupabaseConfig(urlCheck.reason);
        }
      }
    } catch {
      // Ignore network hiccups cleanly
    }
    return isSupabaseConfigured;
  })();
  const ok = await supabaseInitPromise;
  if (!ok) supabaseInitPromise = null;
  return ok;
}

export interface RegisteredAccount {
  id: string;
  email: string;
  name: string;
  unisonId: string;
  createdAt: string;
}

export async function getSupabaseAccessToken(): Promise<string | null> {
  try {
    const { data: { session } } = await supabase.auth.getSession();
    return session?.access_token || null;
  } catch {
    return null;
  }
}

export async function getSupabaseAuthHeaders(): Promise<Record<string, string>> {
  const token = await getSupabaseAccessToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

export function getRegisteredAccounts(): RegisteredAccount[] {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const data = window.localStorage.getItem(LOCAL_ACCOUNTS_KEY);
      if (data) return JSON.parse(data);
    }
  } catch (e) {}
  return [];
}

export function saveRegisteredAccount(acc: RegisteredAccount) {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const existing = getRegisteredAccounts();
      const idx = existing.findIndex((a) => a.email.toLowerCase() === acc.email.toLowerCase());
      if (idx >= 0) {
        existing[idx] = { ...existing[idx], ...acc };
      } else {
        existing.push(acc);
      }
      window.localStorage.setItem(LOCAL_ACCOUNTS_KEY, JSON.stringify(existing));
    }
  } catch (e) {}
}

export function getCurrentStoredUser(): UnisonUser | null {
  if (typeof window === 'undefined' || !window.localStorage) return null;
  try {
    const raw = window.localStorage.getItem(CURRENT_USER_KEY);
    if (raw) return JSON.parse(raw) as UnisonUser;
  } catch (e) {}
  return null;
}

/**
 * Resolves the active Supabase sync user ID from the authenticated user or stored session.
 */
export function resolveSyncUserId(explicitUserId?: string): string {
  const clean = (explicitUserId || '').trim();
  if (clean && clean !== 'guest' && clean !== 'anonymous') {
    return clean;
  }
  const stored = getCurrentStoredUser();
  if (stored?.id && stored.id !== 'guest' && stored.id !== 'anonymous') {
    return stored.id;
  }
  return DEFAULT_SYNC_USER_ID;
}

export function isUuid(value?: string | null): boolean {
  if (!value) return false;
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(value).trim());
}

export function isAuthenticatedSyncUser(syncUserId?: string | null): boolean {
  const clean = (syncUserId || '').trim();
  return Boolean(
    clean &&
      clean !== DEFAULT_SYNC_USER_ID &&
      clean !== 'guest' &&
      clean !== 'anonymous'
  );
}

// Never infer storage entitlement from a local plan flag or mere sign-in.
export function canUseCloudStorage(userId?: string | null): boolean {
  return Boolean(userId && serverAuthCapabilities.authenticated &&
    serverAuthCapabilities.userId === userId &&
    serverAuthCapabilities.cloudPlan !== 'free');
}

export async function ensureDefaultSyncUserProfile(user?: UnisonUser | null): Promise<string> {
  const syncUserId = resolveSyncUserId(user?.id);
  if (user?.id && canUseCloudStorage(user.id)) {
    syncUnisonUser(user).catch(() => {});
  }
  return syncUserId;
}

// Production Supabase Email & Password Sign In
export async function signInWithEmail(email: string, password: string) {
  await ensureSupabaseInitialized();
  const cleanEmail = email.trim().toLowerCase();
  if (!cleanEmail || !cleanEmail.includes('@')) {
    throw new Error('Please enter a valid email address.');
  }
  if (!password) {
    throw new Error('Please enter your password.');
  }

  const { data, error } = await supabase.auth.signInWithPassword({
    email: cleanEmail,
    password,
  });

  if (error) {
    if (error.message?.toLowerCase().includes('email not confirmed')) {
      throw new Error('Please confirm your email address via the link we sent to your inbox before signing in.');
    }
    throw new Error(error.message || 'Invalid email or password.');
  }

  if (!data?.user || !data?.session) {
    throw new Error('Unable to establish authenticated session. Please try again.');
  }

  const savedUnisonId =
    (typeof window !== 'undefined' && window.localStorage?.getItem('unison_id')) ||
    `USN-${Math.abs((parseInt(data.user.id.slice(0, 5), 16) % 900000) + 100000)}`;

  const userMeta = data.user.user_metadata || {};
  const userObj: UnisonUser = {
    id: data.user.id,
    email: data.user.email,
    name: userMeta.full_name || data.user.email?.split('@')[0],
    unisonId: savedUnisonId,
    avatarUrl: userMeta.avatar_url || userMeta.picture || undefined,
    ssoSessionStatus: 'active',
  };

  if (typeof window !== 'undefined' && window.localStorage) {
    window.localStorage.setItem(CURRENT_USER_KEY, JSON.stringify(userObj));
    window.localStorage.setItem('unison_id', savedUnisonId);
  }
  const metaAcceptedAt =
    userMeta.terms_accepted_at ||
    userMeta.legal_accepted_at ||
    (userMeta.legal_accepted_version === LEGAL_DOC_VERSION ? new Date().toISOString() : null);
  if (metaAcceptedAt) {
    saveUserLegalCache(data.user.id, {
      version: String(userMeta.legal_accepted_version || LEGAL_DOC_VERSION),
      termsAcceptedAt: String(metaAcceptedAt),
      privacyAcceptedAt: String(userMeta.privacy_accepted_at || metaAcceptedAt),
      marketingConsent: Boolean(userMeta.marketing_consent),
    });
  }
  await syncUnisonUser(userObj);
  return { user: userObj, session: data.session };
}

// Production Supabase Email & Password Sign Up
export async function signUpWithEmail(email: string, password: string, fullName?: string) {
  await ensureSupabaseInitialized();
  const cleanEmail = email.trim().toLowerCase();
  if (!cleanEmail || !cleanEmail.includes('@')) {
    throw new Error('Please enter a valid email address.');
  }
  if (!password || password.length < 6) {
    throw new Error('Password must be at least 6 characters long.');
  }

  const cleanUnisonId = `USN-${Math.floor(100000 + Math.random() * 900000)}`;
  const displayName = fullName?.trim() || cleanEmail.split('@')[0];
  const emailRedirectTo = typeof window !== 'undefined' ? window.location.href : undefined;

  const { data, error } = await supabase.auth.signUp({
    email: cleanEmail,
    password,
    options: {
      emailRedirectTo,
      data: { full_name: displayName, unison_id: cleanUnisonId },
    },
  });

  if (error) {
    throw new Error(error.message || 'Unable to create account.');
  }

  if (!data?.user) {
    throw new Error('Account creation did not return a valid user.');
  }

  // If email confirmation is enabled in Supabase, session will be null until confirmed
  if (!data.session) {
    return {
      user: null as UnisonUser | null,
      session: null,
      requiresEmailConfirmation: true,
      email: cleanEmail,
      isSupabase: true,
    };
  }

  const userObj: UnisonUser = {
    id: data.user.id,
    email: cleanEmail,
    name: displayName,
    unisonId: cleanUnisonId,
    avatarUrl: data.user.user_metadata?.avatar_url || data.user.user_metadata?.picture || undefined,
    ssoSessionStatus: 'active',
  };

  if (typeof window !== 'undefined' && window.localStorage) {
    window.localStorage.setItem(CURRENT_USER_KEY, JSON.stringify(userObj));
    window.localStorage.setItem('unison_id', cleanUnisonId);
  }
  await syncUnisonUser(userObj);

  return {
    user: userObj,
    session: data.session,
    requiresEmailConfirmation: false,
    email: cleanEmail,
    isSupabase: true,
  };
}

export async function sendPasswordResetEmail(email: string): Promise<void> {
  await ensureSupabaseInitialized();
  const cleanEmail = email.trim().toLowerCase();
  if (!cleanEmail || !cleanEmail.includes('@')) {
    throw new Error('Enter your account email address first.');
  }
  const redirectTo = typeof window !== 'undefined' ? window.location.origin + window.location.pathname : undefined;
  const { error } = await supabase.auth.resetPasswordForEmail(cleanEmail, { redirectTo });
  if (error) throw new Error(error.message || 'Failed to send password reset email.');
}

export async function resendConfirmationEmail(email: string): Promise<void> {
  await ensureSupabaseInitialized();
  const cleanEmail = email.trim().toLowerCase();
  if (!cleanEmail || !cleanEmail.includes('@')) {
    throw new Error('Enter your email address first.');
  }
  const { error } = await supabase.auth.resend({
    type: 'signup',
    email: cleanEmail,
    options: {
      emailRedirectTo: typeof window !== 'undefined' ? window.location.href : undefined,
    },
  });
  if (error) throw new Error(error.message || 'Failed to resend confirmation email.');
}

const OAUTH_RESULT_STORAGE_KEY = 'jottinglabs_supabase_oauth_result';
const OAUTH_POPUP_PENDING_KEY = 'jottinglabs_oauth_popup_pending';
const OAUTH_BROADCAST_CHANNEL = 'jottinglabs_supabase_oauth';

interface OAuthBridgePayload {
  type?: string;
  code?: string | null;
  access_token?: string | null;
  refresh_token?: string | null;
  error?: string | null;
  error_description?: string | null;
  ts?: number;
}

function buildUnisonUserFromSupabaseUser(u: any): UnisonUser {
  const savedUnisonId =
    u.user_metadata?.unison_id ||
    (typeof window !== 'undefined' && window.localStorage
      ? window.localStorage.getItem('unison_id')
      : null) ||
    `UNISON-${u.id.slice(0, 6).toUpperCase()}`;
  return {
    id: u.id,
    email: u.email || '',
    name: u.user_metadata?.full_name || u.user_metadata?.name || u.email?.split('@')[0] || 'User',
    unisonId: savedUnisonId,
    avatarUrl: u.user_metadata?.avatar_url || u.user_metadata?.picture || undefined,
  };
}

export interface GoogleSignInOptions {
  onPopupOpened?: (info: { redirectTo: string; closePopup: () => void }) => void;
}

export async function completeGoogleOAuthFromPastedUrl(rawInput: string): Promise<UnisonUser> {
  const trimmed = String(rawInput || '').trim();
  if (!trimmed) {
    throw new Error('Paste the full callback URL from the popup address bar (e.g. http://localhost:3000/?code=...).');
  }

  const ready = await ensureSupabaseInitialized();
  if (!ready || !isSupabaseConfigured) {
    throw new Error('Supabase is not configured. Please verify VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY.');
  }

  let code: string | null = null;
  let accessToken: string | null = null;
  let refreshToken: string | null = null;
  let oauthError: string | null = null;
  let oauthErrorDescription: string | null = null;

  const extractFromParams = (sp: URLSearchParams, hp: URLSearchParams) => {
    code = sp.get('code') || hp.get('code') || null;
    accessToken = hp.get('access_token') || sp.get('access_token') || null;
    refreshToken = hp.get('refresh_token') || sp.get('refresh_token') || null;
    oauthError = sp.get('error') || hp.get('error') || null;
    oauthErrorDescription = sp.get('error_description') || hp.get('error_description') || null;
  };

  if (/^https?:\/\//i.test(trimmed)) {
    let parsed: URL;
    try {
      parsed = new URL(trimmed);
    } catch {
      throw new Error('That does not look like a valid URL. Copy the entire address bar from the Google sign-in popup.');
    }
    const sp = parsed.searchParams;
    const hp = new URLSearchParams((parsed.hash || '').replace(/^#/, ''));
    extractFromParams(sp, hp);
  } else if (trimmed.includes('code=') || trimmed.includes('access_token=') || trimmed.includes('error=')) {
    const queryPart = trimmed.includes('?') ? trimmed.split('?')[1].split('#')[0] : trimmed.replace(/^[?#]/, '').split('#')[0];
    const hashPart = trimmed.includes('#') ? trimmed.split('#')[1] : '';
    extractFromParams(new URLSearchParams(queryPart), new URLSearchParams(hashPart));
  } else if (/^[a-zA-Z0-9._-]{16,128}$/.test(trimmed)) {
    // Allow pasting just the raw authorization code directly
    code = trimmed;
  } else {
    throw new Error('Could not find an authorization code in the pasted text. Copy the full URL from the popup address bar.');
  }

  if (oauthError) {
    throw new Error(oauthErrorDescription || oauthError);
  }

  try {
    window.localStorage.removeItem(OAUTH_POPUP_PENDING_KEY);
    window.localStorage.removeItem(OAUTH_RESULT_STORAGE_KEY);
  } catch {}

  if (code) {
    const { data: exchanged, error: exchangeErr } = await supabase.auth.exchangeCodeForSession(code);
    if (exchanged?.session?.user) {
      const u = buildUnisonUserFromSupabaseUser(exchanged.session.user);
      await syncUnisonUser(u).catch(() => {});
      return u;
    }
    if (exchangeErr) {
      const { data: fallbackSess } = await supabase.auth.getSession();
      if (fallbackSess?.session?.user) {
        const u = buildUnisonUserFromSupabaseUser(fallbackSess.session.user);
        await syncUnisonUser(u).catch(() => {});
        return u;
      }
      throw new Error(
        exchangeErr.message ||
          'Could not exchange that authorization code. Click "Continue with Google" again and paste the fresh URL.'
      );
    }
  } else if (accessToken && refreshToken) {
    const { data: sessionData, error: sessionErr } = await supabase.auth.setSession({
      access_token: accessToken,
      refresh_token: refreshToken,
    });
    if (sessionErr) {
      throw new Error(sessionErr.message || 'Failed to activate Google sign-in session.');
    }
    if (sessionData?.session?.user) {
      const u = buildUnisonUserFromSupabaseUser(sessionData.session.user);
      await syncUnisonUser(u).catch(() => {});
      return u;
    }
  }

  throw new Error(
    'No authorization code or session token was found in that URL. Make sure you copied the complete URL after choosing your Google account.'
  );
}

export async function signInWithGoogleSupabase(options?: GoogleSignInOptions): Promise<UnisonUser | null> {
  if (typeof window === 'undefined') {
    throw new Error('Google sign-in is only available in the browser.');
  }

  // Open popup synchronously during click gesture so browser popup blockers allow it
  const width = 520;
  const height = 660;
  const left = Math.max(0, Math.round(window.screenX + (window.outerWidth - width) / 2));
  const top = Math.max(0, Math.round(window.screenY + (window.outerHeight - height) / 2));
  const inIframe = (() => {
    try {
      return window.self !== window.top;
    } catch {
      return true;
    }
  })();

  let popup: Window | null = null;
  try {
    popup = window.open(
      'about:blank',
      'jottinglabs_google_oauth',
      `width=${width},height=${height},left=${left},top=${top},menubar=no,toolbar=no,location=yes,status=no,resizable=yes,scrollbars=yes`
    );
    if (popup && !popup.closed) {
      try {
        popup.document.write(`<!doctype html><html><head><title>Connecting to Google…</title></head><body style="margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#030816;color:#e2e8f0;font-family:system-ui,sans-serif;"><div style="text-align:center;padding:24px;"><p style="font-size:15px;font-weight:600;margin:0 0 6px;">Connecting to Google…</p><p style="font-size:12px;color:#94a3b8;margin:0;">Preparing secure Supabase authentication</p></div></body></html>`);
        popup.document.close();
      } catch {
        // Ignore cross-window document access errors
      }
    }
  } catch {
    popup = null;
  }

  const ready = await ensureSupabaseInitialized();
  if (!ready || !isSupabaseConfigured) {
    try {
      popup?.close();
    } catch {}
    throw new Error('Supabase is not configured. Please verify VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY.');
  }

  try {
    window.localStorage.removeItem(OAUTH_RESULT_STORAGE_KEY);
    window.localStorage.setItem(OAUTH_POPUP_PENDING_KEY, String(Date.now()));
  } catch {}

  // Normalized callback path (no trailing slash) so it matches standard Supabase Redirect URL allowlists
  if (window.location.protocol === 'jottings:') {
    popup?.close();
    throw new Error('Google sign-in is not configured for packaged desktop. Use email authentication.');
  }
  const redirectTo = `${window.location.origin}/auth/callback`;
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo,
      skipBrowserRedirect: true,
      queryParams: {
        access_type: 'offline',
        prompt: 'select_account',
      },
    },
  });

  if (error || !data?.url) {
    try {
      window.localStorage.removeItem(OAUTH_POPUP_PENDING_KEY);
      popup?.close();
    } catch {}
    throw new Error(error?.message || 'Could not initiate Google sign-in with Supabase.');
  }

  // If popup was blocked by browser:
  if (!popup || popup.closed) {
    try {
      window.localStorage.removeItem(OAUTH_POPUP_PENDING_KEY);
    } catch {}
    if (!inIframe) {
      window.location.assign(data.url);
      return null;
    }
    throw new Error(
      'Your browser blocked the Google Sign-In popup. Please allow popups for this site and click "Continue with Google" again.'
    );
  }

  // Navigate popup directly to Supabase -> Google OAuth authorize URL
  const startTs = Date.now();
  popup.location.href = data.url;
  try {
    popup.focus();
  } catch {}

  try {
    options?.onPopupOpened?.({
      redirectTo,
      closePopup: () => {
        try {
          if (popup && !popup.closed) popup.close();
        } catch {}
      },
    });
  } catch {}

  // Wait for callback payload via postMessage, BroadcastChannel, localStorage, or same-origin popup inspection
  const payload = await new Promise<OAuthBridgePayload | null>((resolve) => {
    let settled = false;
    let bc: BroadcastChannel | null = null;
    let closedAt: number | null = null;

    const cleanup = () => {
      window.removeEventListener('message', onMessage);
      window.removeEventListener('storage', onStorage);
      if (bc) {
        try {
          bc.close();
        } catch {}
        bc = null;
      }
      window.clearInterval(pollTimer);
      window.clearTimeout(timeoutTimer);
    };

    const finish = (res: OAuthBridgePayload | null) => {
      if (settled) return;
      settled = true;
      cleanup();
      try {
        window.localStorage.removeItem(OAUTH_RESULT_STORAGE_KEY);
      } catch {}
      resolve(res);
    };

    const handlePayload = (raw: any) => {
      if (!raw || raw.type !== 'JOTTINGLABS_SUPABASE_OAUTH_CALLBACK') return;
      if (raw.ts && raw.ts < startTs - 5000) return;
      finish(raw as OAuthBridgePayload);
    };

    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) {
        return;
      }
      handlePayload(event.data);
    };

    const onStorage = (event: StorageEvent) => {
      if (event.key !== OAUTH_RESULT_STORAGE_KEY || !event.newValue) return;
      try {
        handlePayload(JSON.parse(event.newValue));
      } catch {}
    };

    window.addEventListener('message', onMessage);
    window.addEventListener('storage', onStorage);

    try {
      if (typeof BroadcastChannel !== 'undefined') {
        bc = new BroadcastChannel(OAUTH_BROADCAST_CHANNEL);
        bc.onmessage = (ev) => handlePayload(ev.data);
      }
    } catch {}

    const pollTimer = window.setInterval(() => {
      try {
        const stored = window.localStorage.getItem(OAUTH_RESULT_STORAGE_KEY);
        if (stored) {
          const parsed = JSON.parse(stored);
          if (parsed && (!parsed.ts || parsed.ts >= startTs - 5000)) {
            handlePayload(parsed);
            return;
          }
        }
      } catch {}

      // Also catch the case where Supabase redirected the popup to our same-origin root "/" instead of "/auth/callback"
      if (popup && !popup.closed) {
        try {
          if (popup.location && popup.location.origin === window.location.origin) {
            const pSearch = new URLSearchParams(popup.location.search || '');
            const pHash = new URLSearchParams((popup.location.hash || '').replace(/^#/, ''));
            const pCode = pSearch.get('code') || pHash.get('code');
            const pAccess = pHash.get('access_token');
            const pRefresh = pHash.get('refresh_token');
            const pErr = pSearch.get('error') || pHash.get('error');
            const pErrDesc = pSearch.get('error_description') || pHash.get('error_description');
            if (pCode || (pAccess && pRefresh) || pErr) {
              handlePayload({
                type: 'JOTTINGLABS_SUPABASE_OAUTH_CALLBACK',
                code: pCode,
                access_token: pAccess,
                refresh_token: pRefresh,
                error: pErr,
                error_description: pErrDesc,
                ts: Date.now(),
              });
              return;
            }
          }
        } catch {
          // Cross-origin while popup is on google.com, supabase.co, or localhost error page — expected
        }
      }

      if (popup && popup.closed) {
        if (closedAt === null) {
          closedAt = Date.now();
        } else if (Date.now() - closedAt > 1200) {
          finish(null);
        }
      }
    }, 300);

    // 3-minute safety timeout
    const timeoutTimer = window.setTimeout(() => {
      finish(null);
    }, 180_000);
  });

  try {
    window.localStorage.removeItem(OAUTH_POPUP_PENDING_KEY);
    if (popup && !popup.closed) popup.close();
  } catch {}

  if (!payload) {
    // Check if session was established via the manual callback paste helper or root popup redirect
    const { data: existing } = await supabase.auth.getSession();
    if (existing?.session?.user) {
      const u = buildUnisonUserFromSupabaseUser(existing.session.user);
      await syncUnisonUser(u).catch(() => {});
      return u;
    }
    const elapsedMs = Date.now() - startTs;
    // If the popup was open long enough for the user to select an account (> 2.5s), surface actionable localhost redirect diagnostics
    if (elapsedMs > 2500) {
      const diag = getGoogleOAuthDiagnosticUrls();
      throw new Error(
        `Google Sign-In popup closed without returning to this app. If you saw "localhost refused to connect (ERR_CONNECTION_REFUSED)", Supabase fell back to its default Site URL (http://localhost:3000) because "${diag.wildcardRedirectUrl}" is not allowlisted in Supabase → Authentication → URL Configuration → Redirect URLs.`
      );
    }
    return null;
  }

  if (payload.error) {
    const desc = payload.error_description || payload.error;
    if (desc.toLowerCase().includes('redirect') || desc.toLowerCase().includes('url')) {
      const diag = getGoogleOAuthDiagnosticUrls();
      const googleUriHint = diag.supabaseCallbackUrl
        ? ` Add "${diag.supabaseCallbackUrl}" to Google Cloud Console → Authorized redirect URIs and "${diag.wildcardRedirectUrl}" to Supabase → Authentication → URL Configuration → Redirect URLs.`
        : ` Add your Supabase "/auth/v1/callback" URI to Google Cloud Console → Authorized redirect URIs and "${diag.wildcardRedirectUrl}" to Supabase → Authentication → URL Configuration → Redirect URLs.`;
      throw new Error(`Google Sign-In redirect_uri_mismatch (${desc}).${googleUriHint}`);
    }
    throw new Error(desc);
  }

  if (payload.code) {
    const { data: exchanged, error: exchangeErr } = await supabase.auth.exchangeCodeForSession(payload.code);
    if (exchanged?.session?.user) {
      const u = buildUnisonUserFromSupabaseUser(exchanged.session.user);
      await syncUnisonUser(u).catch(() => {});
      return u;
    }
    if (exchangeErr) {
      const { data: fallbackSess } = await supabase.auth.getSession();
      if (fallbackSess?.session?.user) {
        const u = buildUnisonUserFromSupabaseUser(fallbackSess.session.user);
        await syncUnisonUser(u).catch(() => {});
        return u;
      }
      throw new Error(exchangeErr.message || 'Failed to complete Google sign-in session exchange.');
    }
  } else if (payload.access_token && payload.refresh_token) {
    const { data: sessionData, error: sessionErr } = await supabase.auth.setSession({
      access_token: payload.access_token,
      refresh_token: payload.refresh_token,
    });
    if (sessionErr) {
      throw new Error(sessionErr.message || 'Failed to activate Google sign-in session.');
    }
    if (sessionData?.session?.user) {
      const u = buildUnisonUserFromSupabaseUser(sessionData.session.user);
      await syncUnisonUser(u).catch(() => {});
      return u;
    }
  }

  const { data: finalSession } = await supabase.auth.getSession();
  if (finalSession?.session?.user) {
    const u = buildUnisonUserFromSupabaseUser(finalSession.session.user);
    await syncUnisonUser(u).catch(() => {});
    return u;
  }

  throw new Error(
    `Google Sign-In returned without a session. Make sure "${redirectTo}" is added to your Supabase Redirect URLs.`
  );
}

// Sign Out
export async function signOut() {
  await clearUserVaultLocalStorage();
  try {
    await supabase.auth.signOut();
  } catch (err) {
    console.warn('Supabase sign out notice:', err);
  }
  resetCanvasWebhookClientState();
  clearServerAuthCapabilities();
}

// Unison Ecosystem Profile Synchronization (Supabase + Local Cache)
export async function syncUnisonUser(user: {
  id: string;
  email?: string;
  name?: string;
  unisonId: string;
  avatarUrl?: string;
}): Promise<boolean> {
  if (!canUseCloudStorage(user?.id)) return false;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(`unison_user_${user.id}`, JSON.stringify(user));
    }
    const payload: Record<string, any> = {
      id: user.id,
      email: user.email || null,
      name: user.name || null,
      unison_id: user.unisonId,
      avatar_url: user.avatarUrl || null,
      updated_at: new Date().toISOString(),
    };
    if (isUuid(user.id)) {
      payload.auth_user_id = user.id;
    }
    let { error } = await supabase.from('unison_users').upsert(payload, { onConflict: 'id' });
    if (error && isMissingColumnError(error)) {
      const { auth_user_id: _omit, ...corePayload } = payload;
      const retry = await supabase.from('unison_users').upsert(corePayload, { onConflict: 'id' });
      error = retry.error;
    }
    if (error) {
      console.warn('Supabase unison_users sync notice:', error.message);
      return false;
    }
    return true;
  } catch (err) {
    return false;
  }
}

export async function fetchUnisonUser(userId: string): Promise<any | null> {
  if (!canUseCloudStorage(userId)) {
    try { return JSON.parse(window.localStorage.getItem(`unison_user_${userId}`) || "null"); } catch { return null; }
  }
  try {
    const { data, error } = await supabase
      .from('unison_users')
      .select('*')
      .eq('id', userId)
      .maybeSingle();
    if (!error && data) {
      return {
        id: data.id,
        email: data.email,
        name: data.name,
        unisonId: data.unison_id,
        avatarUrl: data.avatar_url,
      };
    }
  } catch (err) {}

  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const local = window.localStorage.getItem(`unison_user_${userId}`);
      if (local) return JSON.parse(local);
    }
  } catch (err) {}
  return null;
}

export interface DocumentVersion {
  id: string;
  jotting_id: string;
  user_id: string;
  title: string;
  blocks: any[];
  version_name: string;
  created_at: string;
  updated_by?: string;
}

export const SHARE_LINK_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days (1 week)

const TRASH_PROP_AT = '__unison_trashed_at__';
const TRASH_PROP_WS = '__unison_trashed_ws__';
const SHARE_SCOPE_PROP = '__unison_share_scope__';
const SHARE_EXPIRES_PROP = '__unison_share_expires_at__';
const FILE_SHARE_EXPIRES_PROP = '__unison_file_share_expires_at__';
const TREE_SHARE_SLUG_PROP = '__unison_tree_share_slug__';
const TREE_SHARE_EXPIRES_PROP = '__unison_tree_share_expires_at__';
const TREE_ROOT_DOC_PROP = '__unison_tree_root_doc_id__';
const TREE_CONTEXT_ORDER_PROP = '__unison_tree_context_order__';

const SYSTEM_PROP_KEYS = new Set([
  TRASH_PROP_AT,
  TRASH_PROP_WS,
  SHARE_SCOPE_PROP,
  SHARE_EXPIRES_PROP,
  FILE_SHARE_EXPIRES_PROP,
  TREE_SHARE_SLUG_PROP,
  TREE_SHARE_EXPIRES_PROP,
  TREE_ROOT_DOC_PROP,
  TREE_CONTEXT_ORDER_PROP,
  SYSTEM_LOCAL_REV_PROP,
  SYSTEM_CONTENT_HASH_PROP,
]);

export function mapRowToJotDocument(row: any): JotDocument {
  const rawProps = Array.isArray(row.properties) ? row.properties : [];
  const trashedAtProp = rawProps.find((p: any) => p?.key === TRASH_PROP_AT);
  const trashedWsProp = rawProps.find((p: any) => p?.key === TRASH_PROP_WS);
  const shareScopeProp = rawProps.find((p: any) => p?.key === SHARE_SCOPE_PROP);
  const shareExpiresProp = rawProps.find((p: any) => p?.key === SHARE_EXPIRES_PROP);
  const fileShareExpiresProp = rawProps.find((p: any) => p?.key === FILE_SHARE_EXPIRES_PROP);
  const treeShareSlugProp = rawProps.find((p: any) => p?.key === TREE_SHARE_SLUG_PROP);
  const treeShareExpiresProp = rawProps.find((p: any) => p?.key === TREE_SHARE_EXPIRES_PROP);
  const treeRootDocProp = rawProps.find((p: any) => p?.key === TREE_ROOT_DOC_PROP);
  const treeContextOrderProp = rawProps.find((p: any) => p?.key === TREE_CONTEXT_ORDER_PROP);
  const cleanedProps = rawProps.filter((p: any) => !SYSTEM_PROP_KEYS.has(p?.key));

  const isDeleted =
    Boolean(row.is_deleted) ||
    Boolean(row.deleted_at) ||
    Boolean(trashedAtProp?.value);
  const deletedAt =
    row.deleted_at ||
    (trashedAtProp?.value ? String(trashedAtProp.value) : undefined);
  const deletedFromWorkspaceId =
    row.deleted_from_workspace_id ||
    (trashedWsProp?.value ? String(trashedWsProp.value) : undefined);

  const resolvedShareScope: 'file' | 'tree' | undefined =
    row.share_scope === 'file' || row.share_scope === 'tree'
      ? row.share_scope
      : shareScopeProp?.value === 'file' || shareScopeProp?.value === 'tree'
      ? shareScopeProp.value
      : undefined;

  const resolvedShareExpiresAt =
    row.share_expires_at ||
    (shareExpiresProp?.value ? String(shareExpiresProp.value) : undefined);
  const resolvedFileShareExpiresAt =
    row.file_share_expires_at ||
    (fileShareExpiresProp?.value ? String(fileShareExpiresProp.value) : undefined);
  const resolvedTreeShareSlug =
    row.tree_share_slug ||
    (treeShareSlugProp?.value ? String(treeShareSlugProp.value) : undefined);
  const resolvedTreeShareExpiresAt =
    row.tree_share_expires_at ||
    (treeShareExpiresProp?.value ? String(treeShareExpiresProp.value) : undefined);
  const resolvedTreeRootDocId =
    row.tree_root_doc_id ||
    (treeRootDocProp?.value ? String(treeRootDocProp.value) : undefined);
  const rawOrderVal =
    typeof row.tree_context_order === 'number'
      ? row.tree_context_order
      : treeContextOrderProp?.value !== undefined
      ? Number(treeContextOrderProp.value)
      : NaN;
  const resolvedTreeContextOrder =
    Number.isFinite(rawOrderVal) && rawOrderVal >= 0 ? rawOrderVal : undefined;

  return {
    id: row.id,
    title: row.title || 'Untitled Jotting',
    author: row.author || 'User',
    createdAt: row.created_at || new Date().toISOString(),
    updatedAt: row.updated_at || new Date().toISOString(),
    tags: Array.isArray(row.tags) ? row.tags : ['Jotting'],
    properties: cleanedProps.length > 0 || Array.isArray(row.properties) ? cleanedProps : undefined,
    blocks: Array.isArray(row.blocks) ? row.blocks : [],
    workspaceId: row.workspace_id || undefined,
    versionHistory: Array.isArray(row.version_history) ? row.version_history : undefined,
    type: row.doc_type || undefined,
    notepads: Array.isArray(row.notepads) ? row.notepads : undefined,
    isPublic: typeof row.is_public === 'boolean' ? row.is_public : undefined,
    shareSlug: row.share_slug || undefined,
    shareScope: resolvedShareScope,
    ...(resolvedShareExpiresAt ? { shareExpiresAt: resolvedShareExpiresAt } : {}),
    ...(resolvedFileShareExpiresAt ? { fileShareExpiresAt: resolvedFileShareExpiresAt } : {}),
    ...(resolvedTreeShareSlug ? { treeShareSlug: resolvedTreeShareSlug } : {}),
    ...(resolvedTreeShareExpiresAt ? { treeShareExpiresAt: resolvedTreeShareExpiresAt } : {}),
    ...(resolvedTreeRootDocId ? { treeRootDocId: resolvedTreeRootDocId } : {}),
    ...(resolvedTreeContextOrder !== undefined ? { treeContextOrder: resolvedTreeContextOrder } : {}),
    updatedBy: row.updated_by || undefined,
    revision: typeof row.revision === 'number' ? row.revision : Number(row.revision) || 1,
    ...(isDeleted ? { isDeleted: true } : {}),
    ...(deletedAt ? { deletedAt } : {}),
    ...(deletedFromWorkspaceId ? { deletedFromWorkspaceId } : {}),
  };
}

export function mapRowToWorkspace(row: any): Workspace {
  return {
    id: row.id,
    name: row.name || 'My Workspace',
    description: row.description || '',
    icon: row.icon || undefined,
    color: row.color || undefined,
    documentIds: Array.isArray(row.document_ids) ? row.document_ids : [],
    course: row.course && Object.keys(row.course).length > 0 ? row.course : undefined,
    chatMessages: Array.isArray(row.chat_messages) ? row.chat_messages : undefined,
    notepads: Array.isArray(row.notepads) ? row.notepads : undefined,
    createdAt: row.created_at || new Date().toISOString(),
    updatedAt: row.updated_at || new Date().toISOString(),
  };
}

function buildJottingPayloads(userId: string, doc: JotDocument) {
  const nowIso = doc.updatedAt || new Date().toISOString();
  const baseProps = (doc.properties || []).filter((p: any) => !SYSTEM_PROP_KEYS.has(p?.key));
  const localRev = getDocLocalRevision(doc.id);
  const contentHash = computeDocContentHash(doc);
  const systemShareProps = [
    ...(localRev > 0
      ? [{ id: '__sys_local_rev__', key: SYSTEM_LOCAL_REV_PROP, type: 'number' as const, value: localRev }]
      : []),
    { id: '__sys_content_hash__', key: SYSTEM_CONTENT_HASH_PROP, type: 'text' as const, value: contentHash },
    ...(doc.shareScope === 'file' || doc.shareScope === 'tree'
      ? [{ id: '__sys_share_scope__', key: SHARE_SCOPE_PROP, type: 'text' as const, value: doc.shareScope }]
      : []),
    ...(doc.shareExpiresAt
      ? [{ id: '__sys_share_expires__', key: SHARE_EXPIRES_PROP, type: 'text' as const, value: doc.shareExpiresAt }]
      : []),
    ...(doc.fileShareExpiresAt
      ? [{ id: '__sys_file_share_expires__', key: FILE_SHARE_EXPIRES_PROP, type: 'text' as const, value: doc.fileShareExpiresAt }]
      : []),
    ...(doc.treeShareSlug
      ? [{ id: '__sys_tree_share_slug__', key: TREE_SHARE_SLUG_PROP, type: 'text' as const, value: doc.treeShareSlug }]
      : []),
    ...(doc.treeShareExpiresAt
      ? [{ id: '__sys_tree_share_expires__', key: TREE_SHARE_EXPIRES_PROP, type: 'text' as const, value: doc.treeShareExpiresAt }]
      : []),
    ...(doc.treeRootDocId
      ? [{ id: '__sys_tree_root_doc__', key: TREE_ROOT_DOC_PROP, type: 'text' as const, value: doc.treeRootDocId }]
      : []),
    ...(typeof doc.treeContextOrder === 'number' && Number.isFinite(doc.treeContextOrder)
      ? [{ id: '__sys_tree_context_order__', key: TREE_CONTEXT_ORDER_PROP, type: 'number' as const, value: doc.treeContextOrder }]
      : []),
  ];
  const serializedProps = [
    ...baseProps,
    ...systemShareProps,
    ...(doc.isDeleted
      ? [
          {
            id: '__sys_trash_at__',
            key: TRASH_PROP_AT,
            type: 'text' as const,
            value: doc.deletedAt || nowIso,
          },
          ...(doc.deletedFromWorkspaceId
            ? [
                {
                  id: '__sys_trash_ws__',
                  key: TRASH_PROP_WS,
                  type: 'text' as const,
                  value: doc.deletedFromWorkspaceId,
                },
              ]
            : []),
        ]
      : []),
  ];

  const fullPayload: Record<string, any> = {
    id: doc.id,
    user_id: userId,
    ...(isUuid(userId) ? { auth_user_id: userId } : {}),
    workspace_id: doc.workspaceId || null,
    title: doc.title || 'Untitled Jotting',
    author: doc.author || 'User',
    tags: doc.tags || ['Jotting'],
    properties: serializedProps,
    blocks: doc.blocks || [],
    notepads: doc.notepads || [],
    version_history: capInlineVersionHistory(doc.versionHistory),
    doc_type: doc.type || null,
    is_public: Boolean(doc.isPublic),
    share_slug: doc.shareSlug || null,
    is_deleted: Boolean(doc.isDeleted),
    deleted_at: doc.isDeleted ? (doc.deletedAt || nowIso) : null,
    deleted_from_workspace_id: doc.isDeleted ? (doc.deletedFromWorkspaceId || doc.workspaceId || null) : null,
    updated_by: CLIENT_INSTANCE_ID,
    revision: Math.max(1, Number(doc.revision ?? 1)),
    created_at: doc.createdAt || nowIso,
    updated_at: nowIso,
  };
  const corePayload: Record<string, any> = {
    id: doc.id,
    user_id: userId,
    workspace_id: doc.workspaceId || null,
    title: doc.title || 'Untitled Jotting',
    author: doc.author || 'User',
    tags: doc.tags || ['Jotting'],
    properties: serializedProps,
    blocks: doc.blocks || [],
    version_history: capInlineVersionHistory(doc.versionHistory),
    doc_type: doc.type || null,
    is_public: Boolean(doc.isPublic),
    share_slug: doc.shareSlug || null,
    is_deleted: Boolean(doc.isDeleted),
    deleted_at: doc.isDeleted ? (doc.deletedAt || nowIso) : null,
    created_at: doc.createdAt || nowIso,
    updated_at: nowIso,
  };
  return { fullPayload, corePayload };
}

function extractMissingColumnName(error: any): string | null {
  if (!error) return null;
  const msg = String(error.message || error.details || '');
  // PostgREST PGRST204: "Could not find the '<col>' column of '<table>' in the schema cache"
  const pgrstMatch = msg.match(/Could not find the ['"]([^'"]+)['"] column/i);
  if (pgrstMatch?.[1]) return pgrstMatch[1];
  // Postgres 42703: column "<col>" of relation "..." does not exist OR column <table>.<col> does not exist
  const pgMatch = msg.match(/column\s+(?:[a-zA-Z0-9_]+\.)?['"]?([a-zA-Z0-9_]+)['"]?\s+(?:of relation\s+['"]?[a-zA-Z0-9_]+['"]?\s+)?does not exist/i);
  if (pgMatch?.[1]) return pgMatch[1];
  return null;
}

// Keyset pagination prevents the PostgREST row limit from silently truncating a vault.
async function fetchAllOwnedRows(table: string, userId: string, delta?: string | null): Promise<{data: any[]; error: any}> {
  const rows: any[] = [];
  let after: string | undefined;
  for (;;) {
    let query = supabase.from(table).select('*').eq('user_id', userId);
    if (delta) query = query.gt('updated_at', delta);
    if (after) query = query.gt('id', after);
    const { data, error } = await query.order('id', { ascending: true }).limit(250);
    if (error) return { data: [], error };
    if (!data?.length) return { data: rows, error: null };
    rows.push(...data);
    const next = String(data[data.length - 1].id);
    if (next === after || rows.length > 100_000) return { data: [], error: new Error('Cloud pagination limit reached') };
    after = next;
  }
}

// Supabase + Local Persistence Helpers for Notebooks & Jottings
export async function fetchUserNotebooks(userId: string): Promise<JotDocument[]> {
  const syncUserId = resolveSyncUserId(userId);
  const localOwned = getActiveVaultCacheOwner() === syncUserId;
  const localDocs = localOwned ? getDocsFromLocalStorage() : [];

  if (!canUseCloudStorage(syncUserId)) {
    return localDocs;
  }

  try {
    const { data, error } = await fetchAllOwnedRows('jottings', syncUserId);

    if (error) {
      console.warn('Supabase jottings fetch notice (using local cache):', error.message);
      return localDocs;
    }

    const remoteDocs = (data || []).map(mapRowToJotDocument);
    if (remoteDocs.length === 0) {
      return localDocs;
    }

    // Merge remote docs with any newer unsynced local docs
    const mergedMap = new Map<string, JotDocument>();
    for (const rDoc of remoteDocs) {
      mergedMap.set(rDoc.id, rDoc);
    }
    for (const lDoc of localDocs) {
      const existing = mergedMap.get(lDoc.id);
      if (!existing) {
        mergedMap.set(lDoc.id, lDoc);
      } else {
        const localTime = new Date(lDoc.updatedAt || 0).getTime();
        const remoteTime = new Date(existing.updatedAt || 0).getTime();
        const preferred = localTime > remoteTime ? lDoc : existing;
        const secondary = localTime > remoteTime ? existing : lDoc;
        mergedMap.set(lDoc.id, {
          ...preferred,
          isPublic: preferred.isPublic ?? secondary.isPublic,
          shareSlug: preferred.shareSlug || secondary.shareSlug,
          shareScope: preferred.shareScope || secondary.shareScope,
          shareExpiresAt: preferred.shareExpiresAt || secondary.shareExpiresAt,
          fileShareExpiresAt: preferred.fileShareExpiresAt || secondary.fileShareExpiresAt,
          treeShareSlug: preferred.treeShareSlug || secondary.treeShareSlug,
          treeShareExpiresAt: preferred.treeShareExpiresAt || secondary.treeShareExpiresAt,
          treeRootDocId: preferred.treeRootDocId || secondary.treeRootDocId,
        });
      }
    }

    const merged = Array.from(mergedMap.values());
    saveDocsToLocalStorage(merged);
    return merged;
  } catch (err) {
    console.warn('Error fetching Supabase jottings (using local cache):', err);
    return localDocs;
  }
}

/**
 * Bidirectional non-destructive reconciliation: fetches remote jottings,
 * enforces mandatory validation & anti-data-loss checks, and pushes any
 * unconfirmed/newer local edits to Supabase without ever dropping user input.
 */
export async function reconcileNotebooksWithSupabase(
  userId: string,
  localCandidates: JotDocument[],
  options?: { dirtyDocIds?: Set<string>; forceFullSync?: boolean }
): Promise<{ docs: JotDocument[]; confirmedSyncedIds: Set<string>; remoteFetchOk: boolean }> {
  const syncUserId = resolveSyncUserId(userId);
  const confirmedSyncedIds = new Set<string>();
  const sanitizedLocals = (localCandidates || [])
    .map((d) => validateAndSanitizeDocument(d).value)
    .filter((d): d is JotDocument => Boolean(d));

  if (!canUseCloudStorage(syncUserId)) {
    return { docs: sanitizedLocals, confirmedSyncedIds, remoteFetchOk: false };
  }

  const persistentDirtyIds = getPendingDirtyDocIds(syncUserId);
  const mergedDirtyIds = new Set<string>([
    ...persistentDirtyIds,
    ...(options?.dirtyDocIds ? Array.from(options.dirtyDocIds) : []),
  ]);

  const savedCursor = !options?.forceFullSync ? readSyncCursor(syncUserId, 'jottings') : null;
  const deltaCursor = sanitizedLocals.length > 0 ? computeDeltaCursorWithSkew(savedCursor) : null;
  const isDeltaSync = Boolean(deltaCursor);

  try {
    const { data, error } = await fetchAllOwnedRows('jottings', syncUserId, deltaCursor);

    if (error) {
      console.warn('Supabase jottings reconcile notice:', error.message);
      return { docs: sanitizedLocals, confirmedSyncedIds, remoteFetchOk: false };
    }

    const remoteDocs = (data || [])
      .map(mapRowToJotDocument)
      .map((d) => validateAndSanitizeDocument(d).value)
      .filter((d): d is JotDocument => Boolean(d));

    const remoteById = new Map<string, JotDocument>();
    for (const rDoc of remoteDocs) {
      remoteById.set(rDoc.id, rDoc);
    }

    const mergedMap = new Map<string, JotDocument>();
    const toPush: JotDocument[] = [];

    for (const rDoc of remoteDocs) {
      mergedMap.set(rDoc.id, rDoc);
      confirmedSyncedIds.add(rDoc.id);
    }

    for (const lDoc of sanitizedLocals) {
      const rDoc = remoteById.get(lDoc.id);
      const isLocallyDirty =
        mergedDirtyIds.has(lDoc.id) || getDocLocalRevision(lDoc.id) > getDocSyncedRevision(lDoc.id);

      if (!rDoc) {
        mergedMap.set(lDoc.id, lDoc);
        if (isDeltaSync) {
          // During incremental delta sync, unchanged docs aren't returned by server—only push if locally dirty
          if (isLocallyDirty) {
            toPush.push(lDoc);
          } else {
            confirmedSyncedIds.add(lDoc.id);
          }
        } else {
          toPush.push(lDoc);
        }
      } else {
        const mergeOutcome = resolveSafeNonRegressiveDocumentMerge(lDoc, rDoc, {
          isLocalDirty: isLocallyDirty,
        });
        mergedMap.set(lDoc.id, mergeOutcome.winner);
        if (mergeOutcome.preferLocal) {
          // Do not claim synced until Supabase actually confirms the push below
          confirmedSyncedIds.delete(lDoc.id);
          toPush.push(mergeOutcome.winner);
        }
      }
    }

    const merged = Array.from(mergedMap.values());
    if (merged.length > 0 && (remoteDocs.length > 0 || !isDeltaSync)) {
      saveDocsToLocalStorage(merged);
    }

    if (toPush.length > 0) {
      const pushedIds = await saveUserNotebooksBatch(syncUserId, toPush);
      pushedIds.forEach((id) => confirmedSyncedIds.add(id));
    }

    const nextCursor = computeNextSyncCursor([
      ...remoteDocs.map((d) => d.updatedAt),
      savedCursor,
    ]);
    if (remoteDocs.length || savedCursor) writeSyncCursor(syncUserId, 'jottings', nextCursor);

    return { docs: merged.map(d => { const revision = confirmedDocumentRevisions.get(d); return revision === undefined ? d : { ...d, revision }; }), confirmedSyncedIds, remoteFetchOk: true };
  } catch (err) {
    console.warn('Error reconciling jottings with Supabase:', err);
    return { docs: sanitizedLocals, confirmedSyncedIds, remoteFetchOk: false };
  }
}

export async function saveUserNotebook(
  userId: string,
  doc: JotDocument,
  options?: { skipLocalWrite?: boolean }
): Promise<boolean> {
  const validated = validateAndSanitizeDocument(doc);
  if (!validated.valid || !validated.value) return false;
  const cleanDoc = validated.value;
  const syncUserId = resolveSyncUserId(userId);
  if (getActiveVaultCacheOwner() !== syncUserId) return false;
  const expectedRev = getDocLocalRevision(cleanDoc.id);

  // 1. Always write through to temporary memory journal first so no keystroke is ever stranded
  if (!options?.skipLocalWrite) {
    saveTempDocDraft(cleanDoc, syncUserId, expectedRev > 0 ? expectedRev : undefined);
    try {
      const existing = getDocsFromLocalStorage();
      const idx = existing.findIndex((d) => d.id === cleanDoc.id);
      if (idx >= 0) {
        existing[idx] = { ...existing[idx], ...cleanDoc };
      } else {
        existing.unshift(cleanDoc);
      }
      saveDocsToLocalStorage(existing);
    } catch (err) {
      console.warn('Failed to save local jotting cache:', err);
    }
  }

  if (!canUseCloudStorage(syncUserId)) {
    return false;
  }

  return (await saveUserNotebooksBatch(syncUserId, [cleanDoc])).includes(cleanDoc.id);
}

// Acknowledgements are propagated to live React state. No last-write-wins fallback.
export const CLOUD_DOCUMENT_REVISION_EVENT = 'jottings:cloud-document-revision';
const writeQueues = new Map<string, Promise<string[]>>();
const confirmedDocumentRevisions = new WeakMap<JotDocument, number>();
export async function saveUserNotebooksBatch(userId: string, docs: JotDocument[]): Promise<string[]> {
  const syncUserId = resolveSyncUserId(userId);
  if (!canUseCloudStorage(syncUserId)) return [];
  const validDocs = [...new Map((docs || []).map(d => validateAndSanitizeDocument(d).value)
    .filter((d): d is JotDocument => Boolean(d)).map(d => [d.id, d])).values()];
  const snapshots = validDocs.map(doc => ({ doc, localRev: getDocLocalRevision(doc.id) }));
  const previous = writeQueues.get(syncUserId) ?? Promise.resolve([]);
  const work = previous.catch(() => []).then(async () => {
    if (!canUseCloudStorage(syncUserId) || getActiveVaultCacheOwner() !== syncUserId) return [];
    const succeeded: string[] = [];
    for (let offset = 0; offset < snapshots.length; offset += 20) {
      if (getActiveVaultCacheOwner() !== syncUserId || !canUseCloudStorage(syncUserId)) break;
      const chunk = snapshots.slice(offset, offset + 20);
      const items = chunk.map(({doc}) => {
        markLocalDocWrite(doc.id);
        return { row: buildJottingPayloads(syncUserId, doc).fullPayload, expected_revision: doc.revision ?? 0 };
      });
      try {
        const { data, error } = await supabase.rpc('upsert_jottings_cas_batch', { p_items: items });
        if (error || !Array.isArray(data)) {
          setLastCloudSyncIssue({ kind: 'unknown', table: 'jottings', message: 'Cloud write unavailable. Local changes retained; check the latest database migration.', timestamp: new Date().toISOString() });
          continue;
        }
        for (const {doc, localRev} of chunk) {
          const result = data.find((row: any) => row.id === doc.id);
          if (result?.status !== 'ok' || !Number.isSafeInteger(Number(result.revision))) {
            setLastCloudSyncIssue({ documentId: doc.id, ownerId: syncUserId, kind: result?.status === 'conflict' ? 'conflict' : 'unknown', table: 'jottings', message: 'Cloud edit conflict or rejected write. Your local version has been retained.', timestamp: new Date().toISOString() });
            continue;
          }
          if (getActiveVaultCacheOwner() !== syncUserId) break;
          const revision = Number(result.revision);
          if (localRev > 0) markDocRevisionSyncedToCloud(doc.id, localRev);
          acknowledgeDraftCloudRevision(syncUserId, doc.id, doc.revision ?? 0, revision);
          succeeded.push(doc.id);
          const original = docs.find(d => d.id === doc.id);
          if (original) confirmedDocumentRevisions.set(original, revision);
          if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(CLOUD_DOCUMENT_REVISION_EVENT, { detail: { ownerUid: syncUserId, id: doc.id, baseRevision: doc.revision ?? 0, revision } }));
          notifyCanvasDocumentWebhookEvent({ event: 'document.updated', documentId: doc.id, title: doc.title, blockCount: doc.blocks.length }, getSupabaseAuthHeaders);
        }
      } catch {
        setLastCloudSyncIssue({ kind: 'network', table: 'jottings', message: 'Cloud write failed. Local changes retained.', timestamp: new Date().toISOString() });
      }
    }
    if (succeeded.length === snapshots.length) clearLastCloudSyncIssue();
    return succeeded;
  });
  writeQueues.set(syncUserId, work);
  try { return await work; } finally {
    if (writeQueues.get(syncUserId) === work) writeQueues.delete(syncUserId);
  }
}

export async function deleteUserNotebook(userId: string, docId: string, expectedRevision?: number): Promise<boolean> {
  const syncUserId = resolveSyncUserId(userId);
  if (getActiveVaultCacheOwner() !== syncUserId) return false;
  const existing = getDocsFromLocalStorage();
  const doc = existing.find(d => d.id === docId);
  const revision = expectedRevision ?? doc?.revision ?? 0;
  if (canUseCloudStorage(syncUserId)) {
    try {
      const { data, error } = await supabase.rpc('delete_jotting_cas', { p_id: docId, p_expected_revision: revision });
      if (error || data !== true || getActiveVaultCacheOwner() !== syncUserId) {
        setLastCloudSyncIssue({ kind: 'conflict', table: 'jottings', message: 'Permanent deletion was not confirmed. The local note is retained.', timestamp: new Date().toISOString() });
        return false;
      }
      notifyCanvasDocumentWebhookEvent({ event: 'document.deleted', documentId: docId }, getSupabaseAuthHeaders);
    } catch { return false; }
  }
  try {
    await discardLocalDraft(syncUserId, docId);
    saveDocsToLocalStorage(getDocsFromLocalStorage().filter(d => d.id !== docId));
    saveVersionsToLocalStorage(getVersionsFromLocalStorage().filter(v => v.jotting_id !== docId));
    saveMindmapsToLocalStorage(getMindmapsFromLocalStorage().filter(m => m.notebookId !== docId));
    return true;
  } catch { return false; }
}

// Document Versions Helpers (Supabase + Local Cache)
export async function fetchDocumentVersions(
  jottingId: string,
  userId?: string
): Promise<DocumentVersion[]> {
  const syncUserId = resolveSyncUserId(userId);
  const localAll = getVersionsFromLocalStorage();
  const localFiltered = localAll.filter((v) => v.jotting_id === jottingId);

  if (!canUseCloudStorage(syncUserId)) return localFiltered;
  try {
    const { data, error } = await supabase
      .from('document_versions')
      .select('*')
      .eq('jotting_id', jottingId)
      .eq('user_id', syncUserId)
      .order('created_at', { ascending: false });

    if (!error && Array.isArray(data)) {
      const remoteVersions = data as DocumentVersion[];
      const remoteIds = new Set(remoteVersions.map((v) => v.id));
      const localOnly = localFiltered.filter((lv) => lv?.id && !remoteIds.has(lv.id));

      if (localOnly.length > 0) {
        const rows = localOnly.map((lv) => ({
          id: lv.id,
          jotting_id: lv.jotting_id,
          user_id: syncUserId,
          title: lv.title || 'Untitled Jotting',
          blocks: lv.blocks || [],
          version_name: lv.version_name || 'Snapshot',
          created_at: lv.created_at || new Date().toISOString(),
        }));
        supabase.from('document_versions').upsert(rows, { onConflict: 'id' }).then(() => {}, () => {});
      }

      const merged = [...remoteVersions, ...localOnly].sort(
        (a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime()
      );
      const otherLocal = localAll.filter((v) => v.jotting_id !== jottingId);
      saveVersionsToLocalStorage([...merged, ...otherLocal]);
      return merged;
    }
  } catch (err) {
    console.warn('Supabase document_versions fetch notice:', err);
  }

  return localFiltered;
}

export async function saveDocumentVersion(
  jottingId: string,
  title: string,
  blocks: any[],
  versionName?: string,
  userId?: string,
  customId?: string
): Promise<DocumentVersion | null> {
  const syncUserId = resolveSyncUserId(userId);
  const versionId = customId || `ver-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
  const newVersion: DocumentVersion = {
    id: versionId,
    jotting_id: jottingId,
    user_id: syncUserId,
    title,
    blocks,
    version_name:
      versionName ||
      `Snapshot ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`,
    created_at: new Date().toISOString(),
    updated_by: CLIENT_INSTANCE_ID,
  };

  try {
    const versions = getVersionsFromLocalStorage();
    const filtered = versions.filter((v) => v.id !== versionId);
    filtered.unshift(newVersion);
    saveVersionsToLocalStorage(filtered);
  } catch (err) {}

  if (!canUseCloudStorage(syncUserId)) return newVersion;
  try {
    const { error } = await upsertTableWithSchemaFallback('document_versions', [newVersion], 'id');
    if (error) {
      console.warn('Supabase document_versions upsert notice:', error.message);
    }
  } catch (err) {}

  return newVersion;
}

export async function deleteDocumentVersion(
  versionId: string,
  userId?: string
): Promise<boolean> {
  const syncUserId = resolveSyncUserId(userId);
  try {
    const versions = getVersionsFromLocalStorage();
    saveVersionsToLocalStorage(versions.filter((v) => v.id !== versionId));
  } catch (err) {}

  if (!canUseCloudStorage(syncUserId)) return true;
  try {
    await supabase
      .from('document_versions')
      .delete()
      .eq('id', versionId)
      .eq('user_id', syncUserId);
  } catch (err) {}
  return true;
}

export function subscribeToDocumentVersionsChanges(
  userId: string,
  onRemoteChange: (payload: any) => void
) {
  const syncUserId = resolveSyncUserId(userId);
  if (!canUseCloudStorage(syncUserId)) return { unsubscribe: () => {} };
  try {
    return supabase
      .channel(`document-versions-${syncUserId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'document_versions',
          filter: `user_id=eq.${syncUserId}`,
        },
        onRemoteChange
      )
      .subscribe();
  } catch {
    return { unsubscribe: () => {} };
  }
}

// Supabase Realtime Channel for Jottings
export function subscribeToNotebooksChanges(
  userId: string,
  onRemoteChange: (payload: any) => void
) {
  const syncUserId = resolveSyncUserId(userId);
  if (!canUseCloudStorage(syncUserId)) return { unsubscribe: () => {} };
  try {
    const channel = supabase
      .channel(`jottings-${syncUserId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'jottings',
          filter: `user_id=eq.${syncUserId}`,
        },
        onRemoteChange
      )
      .subscribe();
    return channel;
  } catch (err) {
    console.warn('Supabase jottings realtime notice:', err);
    return { unsubscribe: () => {} };
  }
}

export interface SavedMindmapRecord {
  id: string;
  notebookId: string;
  userId: string;
  fileName: string;
  tree: any;
  layoutMode?: string;
  mapDensity?: string;
  mapStyle?: string;
  updatedAt: string;
}

export async function saveMindmapToNotebook(
  userId?: string,
  notebookId: string = 'default-notebook',
  mindmapId: string = 'main-mindmap',
  fileName: string = 'My First NEW Mind Map',
  tree: any = {},
  options?: { layoutMode?: string; mapDensity?: string; mapStyle?: string }
): Promise<boolean> {
  const syncUserId = resolveSyncUserId(userId);
  const nowIso = new Date().toISOString();
  const record: SavedMindmapRecord = {
    id: mindmapId,
    notebookId,
    userId: syncUserId,
    fileName,
    tree,
    layoutMode: options?.layoutMode || 'mindmap',
    mapDensity: options?.mapDensity || 'comfortable',
    mapStyle: options?.mapStyle || 'bubbles',
    updatedAt: nowIso,
  };

  try {
    const mindmaps = getMindmapsFromLocalStorage();
    const idx = mindmaps.findIndex((m) => m.id === mindmapId);
    if (idx >= 0) {
      mindmaps[idx] = record;
    } else {
      mindmaps.push(record);
    }
    saveMindmapsToLocalStorage(mindmaps);

    const docs = getDocsFromLocalStorage();
    const docIdx = docs.findIndex((d) => d.id === notebookId);
    if (docIdx >= 0) {
      const blocks = docs[docIdx].blocks || [];
      const mindmapBlockIndex = blocks.findIndex((b: any) => b.type === 'mindmap');
      const updatedBlock: any = {
        type: 'mindmap',
        mindmapData: tree,
        fileName,
        layoutMode: options?.layoutMode,
        mapDensity: options?.mapDensity,
        mapStyle: options?.mapStyle,
      };

      if (mindmapBlockIndex >= 0) {
        blocks[mindmapBlockIndex] = { ...blocks[mindmapBlockIndex], ...updatedBlock };
      } else {
        blocks.push({ id: `block-${Date.now()}`, ...updatedBlock });
      }

      docs[docIdx] = { ...docs[docIdx], blocks, updatedAt: nowIso };
      saveDocsToLocalStorage(docs);
    }
  } catch (err) {
    console.warn('Error saving local mindmap:', err);
  }

  if (!canUseCloudStorage(syncUserId)) return true;
  try {
    const fullRow = {
      id: mindmapId,
      notebook_id: notebookId,
      user_id: syncUserId,
      file_name: fileName,
      tree,
      layout_mode: options?.layoutMode || 'mindmap',
      map_density: options?.mapDensity || 'comfortable',
      map_style: options?.mapStyle || 'bubbles',
      updated_by: CLIENT_INSTANCE_ID,
      updated_at: nowIso,
    };
    const { error } = await upsertTableWithSchemaFallback('mindmaps', [fullRow], 'id');
    if (error) {
      console.warn('Supabase mindmap upsert notice:', error.message);
      return false;
    }
    return true;
  } catch (err) {
    return false;
  }
}

export async function fetchNotebookMindmaps(
  notebookId: string,
  userId?: string
): Promise<SavedMindmapRecord[]> {
  const syncUserId = resolveSyncUserId(userId);
  const localList = getMindmapsFromLocalStorage().filter((m) => m.notebookId === notebookId);

  if (!canUseCloudStorage(syncUserId)) return localList;
  try {
    const { data, error } = await supabase
      .from('mindmaps')
      .select('*')
      .eq('notebook_id', notebookId)
      .eq('user_id', syncUserId);
    if (!error && Array.isArray(data)) {
      const remoteList: SavedMindmapRecord[] = data.map((r: any) => ({
        id: r.id,
        notebookId: r.notebook_id,
        userId: r.user_id,
        fileName: r.file_name,
        tree: r.tree,
        layoutMode: r.layout_mode,
        mapDensity: r.map_density,
        mapStyle: r.map_style,
        updatedAt: r.updated_at,
      }));
      const mergedMap = new Map<string, SavedMindmapRecord>();
      remoteList.forEach((rm) => mergedMap.set(rm.id, rm));
      for (const lm of localList) {
        const existing = mergedMap.get(lm.id);
        if (!existing || new Date(lm.updatedAt || 0).getTime() > new Date(existing.updatedAt || 0).getTime()) {
          mergedMap.set(lm.id, lm);
          saveMindmapToNotebook(syncUserId, lm.notebookId, lm.id, lm.fileName, lm.tree, {
            layoutMode: lm.layoutMode,
            mapDensity: lm.mapDensity,
            mapStyle: lm.mapStyle,
          }).catch(() => {});
        }
      }
      return Array.from(mergedMap.values());
    }
  } catch (err) {}

  return localList;
}

export function subscribeToMindmapsChanges(
  userId: string,
  onRemoteChange: (payload: any) => void
) {
  const syncUserId = resolveSyncUserId(userId);
  if (!canUseCloudStorage(syncUserId)) return { unsubscribe: () => {} };
  try {
    return supabase
      .channel(`mindmaps-${syncUserId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'mindmaps',
          filter: `user_id=eq.${syncUserId}`,
        },
        onRemoteChange
      )
      .subscribe();
  } catch {
    return { unsubscribe: () => {} };
  }
}

function buildWorkspacePayloads(userId: string, workspace: Workspace) {
  const nowIso = workspace.updatedAt || new Date().toISOString();
  const fullWsPayload: Record<string, any> = {
    id: workspace.id,
    user_id: userId,
    ...(isUuid(userId) ? { auth_user_id: userId } : {}),
    name: workspace.name,
    description: workspace.description || '',
    icon: workspace.icon || null,
    color: workspace.color || null,
    document_ids: workspace.documentIds || [],
    course: workspace.course || null,
    chat_messages: workspace.chatMessages || [],
    notepads: workspace.notepads || [],
    updated_by: CLIENT_INSTANCE_ID,
    created_at: workspace.createdAt || nowIso,
    updated_at: nowIso,
  };
  const coreWsPayload = {
    id: workspace.id,
    user_id: userId,
    name: workspace.name,
    description: workspace.description || '',
    icon: workspace.icon || null,
    color: workspace.color || null,
    document_ids: workspace.documentIds || [],
    course: workspace.course || null,
    chat_messages: workspace.chatMessages || [],
    created_at: workspace.createdAt || nowIso,
    updated_at: nowIso,
  };
  return { fullWsPayload, coreWsPayload };
}

// Workspaces Persistence Helpers (Supabase + Local Cache)
export async function fetchUserWorkspaces(userId: string): Promise<Workspace[]> {
  const syncUserId = resolveSyncUserId(userId);
  const localOwned = getActiveVaultCacheOwner() === syncUserId;
  const localWs = localOwned ? getWorkspacesFromLocalStorage() : [];

  if (!canUseCloudStorage(syncUserId)) {
    return localWs;
  }

  try {
    const { data, error } = await supabase
      .from('workspaces')
      .select('*')
      .eq('user_id', syncUserId)
      .order('updated_at', { ascending: false });

    if (error) {
      console.warn('Supabase workspaces fetch notice (using local cache):', error.message);
      return localWs;
    }

    const remoteWs = (data || []).map(mapRowToWorkspace);
    if (remoteWs.length === 0) return localWs;

    const mergedMap = new Map<string, Workspace>();
    for (const rw of remoteWs) {
      mergedMap.set(rw.id, rw);
    }
    for (const lw of localWs) {
      const existing = mergedMap.get(lw.id);
      if (!existing) {
        mergedMap.set(lw.id, lw);
      } else {
        const localTime = new Date(lw.updatedAt || 0).getTime();
        const remoteTime = new Date(existing.updatedAt || 0).getTime();
        const preferred = localTime > remoteTime ? lw : existing;
        const secondary = localTime > remoteTime ? existing : lw;
        mergedMap.set(lw.id, {
          ...preferred,
          documentIds: Array.from(new Set([...(preferred.documentIds || []), ...(secondary.documentIds || [])])),
        });
      }
    }

    const merged = Array.from(mergedMap.values());
    saveWorkspacesToLocalStorage(merged);
    return merged;
  } catch (err) {
    console.warn('Error fetching Supabase workspaces:', err);
    return localWs;
  }
}

export async function reconcileWorkspacesWithSupabase(
  userId: string,
  localCandidates: Workspace[],
  options?: { forceFullSync?: boolean }
): Promise<{ workspaces: Workspace[]; confirmedSyncedIds: Set<string>; remoteFetchOk: boolean }> {
  const syncUserId = resolveSyncUserId(userId);
  const confirmedSyncedIds = new Set<string>();
  if (!canUseCloudStorage(syncUserId)) {
    return { workspaces: localCandidates, confirmedSyncedIds, remoteFetchOk: false };
  }

  const savedCursor = !options?.forceFullSync ? readSyncCursor(syncUserId, 'workspaces') : null;
  const deltaCursor = localCandidates.length > 0 ? computeDeltaCursorWithSkew(savedCursor) : null;
  const isDeltaSync = Boolean(deltaCursor);
  const cursorMs = savedCursor ? Date.parse(savedCursor) : 0;

  try {
    const { data, error } = await fetchAllOwnedRows('workspaces', syncUserId, deltaCursor);

    if (error) {
      console.warn('Supabase workspaces reconcile notice:', error.message);
      return { workspaces: localCandidates, confirmedSyncedIds, remoteFetchOk: false };
    }

    const remoteWs = (data || []).map(mapRowToWorkspace);
    const remoteById = new Map<string, Workspace>();
    for (const rw of remoteWs) {
      remoteById.set(rw.id, rw);
      confirmedSyncedIds.add(rw.id);
    }

    const mergedMap = new Map<string, Workspace>(remoteById);
    const toPush: Workspace[] = [];

    for (const lw of localCandidates) {
      if (!lw || !lw.id) continue;
      const rw = remoteById.get(lw.id);
      if (!rw) {
        mergedMap.set(lw.id, lw);
        if (isDeltaSync) {
          const localTime = Date.parse(lw.updatedAt || '') || 0;
          if (localTime > cursorMs + 250) {
            toPush.push(lw);
          } else {
            confirmedSyncedIds.add(lw.id);
          }
        } else {
          toPush.push(lw);
        }
      } else {
        const localTime = new Date(lw.updatedAt || 0).getTime();
        const remoteTime = new Date(rw.updatedAt || 0).getTime();
        const localWins = localTime > remoteTime + 250;
        const preferred = localWins ? lw : rw;
        const secondary = localWins ? rw : lw;
        const combinedDocs = Array.from(
          new Set([...(preferred.documentIds || []), ...(secondary.documentIds || [])])
        );
        const docsExpanded = combinedDocs.length > (rw.documentIds || []).length;
        const combined: Workspace = {
          ...preferred,
          documentIds: combinedDocs,
          course: preferred.course || secondary.course,
          chatMessages:
            (preferred.chatMessages?.length || 0) >= (secondary.chatMessages?.length || 0)
              ? preferred.chatMessages
              : secondary.chatMessages,
        };
        mergedMap.set(lw.id, combined);
        if (localWins || docsExpanded) {
          toPush.push(combined);
        }
      }
    }

    const merged = Array.from(mergedMap.values());
    if (merged.length > 0 && (remoteWs.length > 0 || !isDeltaSync)) {
      saveWorkspacesToLocalStorage(merged);
    }

    if (toPush.length > 0) {
      const pushedIds = await saveUserWorkspacesBatch(syncUserId, toPush);
      pushedIds.forEach((id) => confirmedSyncedIds.add(id));
    }

    const nextCursor = computeNextSyncCursor([
      ...remoteWs.map((w) => w.updatedAt),
      savedCursor,
    ]);
    if (remoteWs.length || savedCursor) writeSyncCursor(syncUserId, 'workspaces', nextCursor);

    return { workspaces: merged, confirmedSyncedIds, remoteFetchOk: true };
  } catch (err) {
    console.warn('Error reconciling workspaces with Supabase:', err);
    return { workspaces: localCandidates, confirmedSyncedIds, remoteFetchOk: false };
  }
}

export async function saveUserWorkspace(
  userId: string,
  workspace: Workspace,
  options?: { skipLocalWrite?: boolean }
): Promise<boolean> {
  if (!workspace || !workspace.id) return false;
  const syncUserId = resolveSyncUserId(userId);
  const nowIso = workspace.updatedAt || new Date().toISOString();

  if (!options?.skipLocalWrite) {
    try {
      const workspaces = getWorkspacesFromLocalStorage();
      const idx = workspaces.findIndex((w) => w.id === workspace.id);
      if (idx >= 0) {
        workspaces[idx] = { ...workspaces[idx], ...workspace, updatedAt: nowIso };
      } else {
        workspaces.unshift({ ...workspace, updatedAt: nowIso });
      }
      saveWorkspacesToLocalStorage(workspaces);
    } catch (err) {
      console.warn('Failed to save local workspace:', err);
    }
  }

  if (!canUseCloudStorage(syncUserId)) return false;

  try {
    const { fullWsPayload, coreWsPayload } = buildWorkspacePayloads(syncUserId, workspace);
    let { error } = await upsertTableWithSchemaFallback('workspaces', [fullWsPayload], 'id');
    if (error && isMissingColumnError(error)) {
      const retry = await upsertTableWithSchemaFallback('workspaces', [coreWsPayload], 'id');
      error = retry.error;
    }

    if (error) {
      console.warn('Supabase workspace upsert notice:', error.message);
      return false;
    }
    return true;
  } catch (err) {
    console.warn('Failed to sync workspace to Supabase:', err);
    return false;
  }
}

export async function saveUserWorkspacesBatch(userId: string, workspaces: Workspace[]): Promise<string[]> {
  const valid = workspaces.filter((w) => w && w.id);
  if (valid.length === 0) return [];
  const syncUserId = resolveSyncUserId(userId);
  if (!canUseCloudStorage(syncUserId)) return [];
  const payloads = valid.map((w) => buildWorkspacePayloads(syncUserId, w));

  try {
    let { error } = await upsertTableWithSchemaFallback(
      'workspaces',
      payloads.map((p) => p.fullWsPayload),
      'id'
    );
    if (error && isMissingColumnError(error)) {
      const retry = await upsertTableWithSchemaFallback(
        'workspaces',
        payloads.map((p) => p.coreWsPayload),
        'id'
      );
      error = retry.error;
    }
    if (!error) return valid.map((w) => w.id);
  } catch {}

  const succeeded: string[] = [];
  for (const w of valid) {
    const ok = await saveUserWorkspace(syncUserId, w, { skipLocalWrite: true });
    if (ok) succeeded.push(w.id);
  }
  return succeeded;
}

export async function deleteUserWorkspace(userId: string, workspaceId: string): Promise<boolean> {
  const syncUserId = resolveSyncUserId(userId);
  try {
    const workspaces = getWorkspacesFromLocalStorage();
    saveWorkspacesToLocalStorage(workspaces.filter((w) => w.id !== workspaceId));
  } catch (err) {}

  if (!canUseCloudStorage(syncUserId)) return false;

  try {
    const { error } = await supabase
      .from('workspaces')
      .delete()
      .eq('id', workspaceId)
      .eq('user_id', syncUserId);
    if (error) {
      console.warn('Supabase workspace delete notice:', error.message);
      return false;
    }
    return true;
  } catch (err) {
    return false;
  }
}

export function subscribeToWorkspacesChanges(
  userId: string,
  onRemoteChange: (payload: any) => void
) {
  const syncUserId = resolveSyncUserId(userId);
  if (!canUseCloudStorage(syncUserId)) return { unsubscribe: () => {} };
  try {
    const channel = supabase
      .channel(`workspaces-${syncUserId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'workspaces',
          filter: `user_id=eq.${syncUserId}`,
        },
        onRemoteChange
      )
      .subscribe();
    return channel;
  } catch (err) {
    console.warn('Supabase workspaces realtime notice:', err);
    return { unsubscribe: () => {} };
  }
}

// ============================================================================
// Persistent Workspace & Uploaded Files (Supabase `workspace_files` + Storage)
// ============================================================================
export interface WorkspaceFileRecord {
  id: string;
  userId: string;
  workspaceId?: string;
  parentId: string | null;
  name: string;
  nodeType: 'file' | 'folder';
  mimeType?: string;
  language?: string;
  content?: string;
  storagePath?: string;
  publicUrl?: string;
  sizeBytes?: number;
  sizeLabel?: string;
  isExpanded?: boolean;
  isStarred?: boolean;
  isJottingFile?: boolean;
  updatedBy?: string;
  createdAt?: string;
  updatedAt?: string;
}

export function mapRowToWorkspaceFile(row: any): WorkspaceFileRecord {
  return {
    id: row.id,
    userId: row.user_id,
    workspaceId: row.workspace_id || undefined,
    parentId: row.parent_id ?? null,
    name: row.name || 'Untitled',
    nodeType: row.node_type === 'folder' ? 'folder' : 'file',
    mimeType: row.mime_type || undefined,
    language: row.language || undefined,
    content: typeof row.content === 'string' ? row.content : undefined,
    storagePath: row.storage_path || undefined,
    publicUrl: row.public_url || undefined,
    sizeBytes: typeof row.size_bytes === 'number' ? row.size_bytes : undefined,
    sizeLabel: row.size_label || undefined,
    isExpanded: typeof row.is_expanded === 'boolean' ? row.is_expanded : true,
    isStarred: Boolean(row.is_starred),
    isJottingFile: Boolean(row.is_jotting_file),
    updatedBy: row.updated_by || undefined,
    createdAt: row.created_at || undefined,
    updatedAt: row.updated_at || undefined,
  };
}

export async function fetchWorkspaceFiles(
  userId: string,
  options?: { sinceIso?: string | null }
): Promise<WorkspaceFileRecord[]> {
  const syncUserId = resolveSyncUserId(userId);
  if (!canUseCloudStorage(syncUserId)) return [];
  try {
    let query = supabase
      .from('workspace_files')
      .select('*')
      .eq('user_id', syncUserId);

    const deltaCursor = options?.sinceIso ? computeDeltaCursorWithSkew(options.sinceIso) : null;
    if (deltaCursor) {
      query = query.gt('updated_at', deltaCursor);
    }

    const { data, error } = await query.order('updated_at', { ascending: false });

    if (error) {
      console.warn('Supabase workspace_files fetch notice:', error.message);
      return [];
    }
    const mapped = (data || []).map(mapRowToWorkspaceFile);
    const nextCursor = computeNextSyncCursor([
      ...mapped.map((f) => f.updatedAt),
      options?.sinceIso,
    ]);
    writeSyncCursor(syncUserId, 'workspace_files', nextCursor);
    return mapped;
  } catch (err) {
    console.warn('Error fetching workspace_files:', err);
    return [];
  }
}

export async function saveWorkspaceFile(
  userId: string,
  file: Omit<WorkspaceFileRecord, 'userId'>
): Promise<boolean> {
  if (!file.id) return false;
  const syncUserId = resolveSyncUserId(userId);
  if (!canUseCloudStorage(syncUserId)) return false;
  try {
    const nowIso = new Date().toISOString();
    const fullRow: Record<string, any> = {
      id: file.id,
      user_id: syncUserId,
      ...(isUuid(syncUserId) ? { auth_user_id: syncUserId } : {}),
      workspace_id: file.workspaceId || null,
      parent_id: file.parentId ?? null,
      name: file.name,
      node_type: file.nodeType || 'file',
      mime_type: file.mimeType || null,
      language: file.language || null,
      content: file.content ?? null,
      storage_path: file.storagePath || null,
      public_url: file.publicUrl || null,
      size_bytes: file.sizeBytes ?? 0,
      size_label: file.sizeLabel || null,
      is_expanded: file.isExpanded ?? true,
      is_starred: Boolean(file.isStarred),
      is_jotting_file: Boolean(file.isJottingFile),
      updated_by: CLIENT_INSTANCE_ID,
      created_at: file.createdAt || nowIso,
      updated_at: nowIso,
    };
    const { error } = await upsertTableWithSchemaFallback('workspace_files', [fullRow], 'id');
    if (error) {
      console.warn('Supabase workspace_files upsert notice:', error.message);
      return false;
    }
    return true;
  } catch (err) {
    console.warn('Failed to save workspace file to Supabase:', err);
    return false;
  }
}

export async function saveWorkspaceFilesBatch(
  userId: string,
  files: Array<Omit<WorkspaceFileRecord, 'userId'>>
): Promise<boolean> {
  if (files.length === 0) return true;
  const syncUserId = resolveSyncUserId(userId);
  if (!canUseCloudStorage(syncUserId)) return false;
  try {
    const nowIso = new Date().toISOString();
    const rows = files.map((file) => ({
      id: file.id,
      user_id: syncUserId,
      ...(isUuid(syncUserId) ? { auth_user_id: syncUserId } : {}),
      workspace_id: file.workspaceId || null,
      parent_id: file.parentId ?? null,
      name: file.name,
      node_type: file.nodeType || 'file',
      mime_type: file.mimeType || null,
      language: file.language || null,
      content: file.content ?? null,
      storage_path: file.storagePath || null,
      public_url: file.publicUrl || null,
      size_bytes: file.sizeBytes ?? 0,
      size_label: file.sizeLabel || null,
      is_expanded: file.isExpanded ?? true,
      is_starred: Boolean(file.isStarred),
      is_jotting_file: Boolean(file.isJottingFile),
      updated_by: CLIENT_INSTANCE_ID,
      created_at: file.createdAt || nowIso,
      updated_at: nowIso,
    }));

    const { error } = await upsertTableWithSchemaFallback('workspace_files', rows, 'id');
    if (error) {
      console.warn('Supabase workspace_files batch upsert notice:', error.message);
      return false;
    }
    return true;
  } catch (err) {
    return false;
  }
}

export async function deleteWorkspaceFile(
  userId: string,
  fileId: string,
  storagePath?: string
): Promise<boolean> {
  if (!fileId) return false;
  const syncUserId = resolveSyncUserId(userId);
  if (!canUseCloudStorage(syncUserId)) return false;
  try {
    if (storagePath) {
      if (!storagePath.startsWith(syncUserId + '/')) return false;
      const removed = await supabase.storage.from('jotting-files').remove([storagePath]);
      if (removed.error) return false;
      signedStorageUrlCache.delete(syncUserId + ':' + storagePath);
    }
    const { error } = await supabase
      .from('workspace_files')
      .delete()
      .eq('id', fileId)
      .eq('user_id', syncUserId);
    if (error) {
      console.warn('Supabase workspace_files delete notice:', error.message);
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

// Cache signed Storage URLs in memory so repeated previews reuse the same URL & browser cache
const signedStorageUrlCache = new Map<string, { url: string; expiresAtMs: number }>();

export async function getSignedWorkspaceFileUrl(
  storagePath?: string | null,
  expiresInSeconds = 3600
): Promise<string | null> {
  if (!storagePath || !isSupabaseConfigured || !canUseCloudStorage(resolveSyncUserId())) return null;
  const cacheKey = resolveSyncUserId() + ":" + storagePath;
  expiresInSeconds = Math.max(60, Math.min(3600, Math.floor(expiresInSeconds) || 3600));
  const cached = signedStorageUrlCache.get(cacheKey);
  if (cached && cached.expiresAtMs > Date.now() + 60_000) {
    return cached.url;
  }
  try {
    const { data, error } = await supabase.storage
      .from('jotting-files')
      .createSignedUrl(storagePath, expiresInSeconds);
    if (!error && data?.signedUrl) {
      signedStorageUrlCache.set(cacheKey, {
        url: data.signedUrl,
        expiresAtMs: Date.now() + Math.max(0, expiresInSeconds - 30) * 1000,
      });
      if (signedStorageUrlCache.size > 500) signedStorageUrlCache.delete(signedStorageUrlCache.keys().next().value!);
      return data.signedUrl;
    }
  } catch {}
  return null;
}

export async function uploadFileToSupabaseStorage(
  userId: string,
  file: File,
  workspaceId?: string,
  parentId?: string | null,
  recordId?: string,
  textContent?: string
): Promise<{ publicUrl?: string; storagePath?: string; recordId: string; synced: boolean }> {
  const syncUserId = resolveSyncUserId(userId);
  const finalId = recordId || `file-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  if (!canUseCloudStorage(syncUserId) || getActiveVaultCacheOwner() !== syncUserId) {
    return { recordId: finalId, synced: false };
  }
  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
  const storagePath = `${syncUserId}/${workspaceId || 'default'}/${generateSecureId('upload')}-${safeName}`;
  let signedUrl: string | undefined;
  let uploadedPath: string | undefined;

  try {
    const { error: uploadError } = await supabase.storage
      .from('jotting-files')
      .upload(storagePath, file, {
        cacheControl: '31536000',
        upsert: false,
        contentType: file.type || 'application/octet-stream',
      });

    if (!uploadError) {
      uploadedPath = storagePath;
      const signed = await getSignedWorkspaceFileUrl(storagePath, 3600);
      if (signed) {
        signedUrl = signed;
      }
    } else {
      console.warn('Supabase Storage upload notice (saving metadata record):', uploadError.message);
    }
  } catch (err) {
    console.warn('Supabase Storage upload skipped:', err);
  }

  if (!uploadedPath && textContent === undefined) return { recordId: finalId, synced: false };
  if (getActiveVaultCacheOwner() !== syncUserId) return { recordId: finalId, synced: false };
  const sizeLabel = `${Math.max(0.1, file.size / 1024).toFixed(1)} KB`;
  const saved = await saveWorkspaceFile(syncUserId, {
    id: finalId,
    workspaceId,
    parentId: parentId ?? null,
    name: file.name,
    nodeType: 'file',
    mimeType: file.type || 'application/octet-stream',
    content: textContent ?? (uploadedPath ? `[Private Vault File: ${file.name}]` : undefined),
    storagePath: uploadedPath,
    // A signed URL is temporary access, not durable metadata.
    publicUrl: undefined,
    sizeBytes: file.size,
    sizeLabel,
    isExpanded: true,
  });

  if (!saved && uploadedPath) {
    try { await supabase.storage.from('jotting-files').remove([uploadedPath]); } catch {}
    signedStorageUrlCache.delete(syncUserId + ":" + uploadedPath);
    return { recordId: finalId, synced: false };
  }
  return { publicUrl: signedUrl, storagePath: uploadedPath, recordId: finalId, synced: saved };
}

export function subscribeToWorkspaceFilesChanges(
  userId: string,
  onRemoteChange: (payload: any) => void
) {
  const syncUserId = resolveSyncUserId(userId);
  if (!canUseCloudStorage(syncUserId)) return { unsubscribe: () => {} };
  try {
    return supabase
      .channel(`workspace-files-db-${syncUserId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'workspace_files',
          filter: `user_id=eq.${syncUserId}`,
        },
        onRemoteChange
      )
      .subscribe();
  } catch (err) {
    console.warn('Supabase workspace_files realtime notice:', err);
    return { unsubscribe: () => {} };
  }
}

// ============================================================================
// Document Review Comments (`document_comments` + Realtime + Local Cache)
// ============================================================================
export function mapRowToNoteComment(row: any): NoteComment {
  return {
    id: row.id,
    content: row.content || '',
    createdAt: row.created_at || new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    tag: row.tag || 'Review',
    author: row.author || 'Reviewer',
    avatarColor: row.avatar_color || '#6366f1',
    blockId: row.block_id || undefined,
    selectedText: row.selected_text || undefined,
    docId: row.doc_id || undefined,
    isResolved: Boolean(row.is_resolved),
    replies: Array.isArray(row.replies) ? row.replies : [],
  };
}

export async function fetchUserComments(userId?: string): Promise<NoteComment[]> {
  const syncUserId = resolveSyncUserId(userId);
  const localOwned = getActiveVaultCacheOwner() === syncUserId;
  const localComments = localOwned ? getCommentsFromLocalStorage() : [];
  if (!canUseCloudStorage(syncUserId)) return localComments;

  try {
    const { data, error } = await supabase
      .from('document_comments')
      .select('*')
      .eq('user_id', syncUserId)
      .order('updated_at', { ascending: false });

    if (error) {
      isMissingTableError(error, 'document_comments');
      return localComments;
    }

    const remote = (data || []).map(mapRowToNoteComment);
    const byId = new Map<string, NoteComment>();
    remote.forEach((c) => byId.set(c.id, c));
    localComments.forEach((lc) => {
      if (!byId.has(lc.id)) {
        byId.set(lc.id, lc);
      }
    });
    const merged = Array.from(byId.values());
    saveCommentsToLocalStorage(merged);
    return merged;
  } catch {
    return localComments;
  }
}

export async function reconcileCommentsWithSupabase(
  userId: string,
  localComments: NoteComment[],
  options?: { forceFullSync?: boolean }
): Promise<NoteComment[]> {
  const syncUserId = resolveSyncUserId(userId);
  if (!canUseCloudStorage(syncUserId)) return localComments;
  const savedCursor = !options?.forceFullSync ? readSyncCursor(syncUserId, 'comments') : null;
  const deltaCursor = localComments.length > 0 ? computeDeltaCursorWithSkew(savedCursor) : null;
  const isDeltaSync = Boolean(deltaCursor);

  try {
    let query = supabase
      .from('document_comments')
      .select('*')
      .eq('user_id', syncUserId);

    if (deltaCursor) {
      query = query.gt('updated_at', deltaCursor);
    }

    const { data, error } = await query.order('updated_at', { ascending: false });

    if (error) {
      isMissingTableError(error, 'document_comments');
      return localComments;
    }

    const remote = (data || []).map(mapRowToNoteComment);
    const byId = new Map<string, NoteComment>();
    remote.forEach((rc) => byId.set(rc.id, rc));

    const toPush: NoteComment[] = [];
    for (const lc of localComments) {
      if (!lc?.id) continue;
      const rc = byId.get(lc.id);
      if (!rc) {
        byId.set(lc.id, lc);
        if (!isDeltaSync) {
          toPush.push(lc);
        }
      } else if ((lc.replies?.length || 0) > (rc.replies?.length || 0)) {
        byId.set(lc.id, lc);
        toPush.push(lc);
      }
    }

    const merged = Array.from(byId.values());
    if (remote.length > 0 || !isDeltaSync) {
      saveCommentsToLocalStorage(merged);
    }
    if (toPush.length > 0) {
      for (let offset = 0; offset < toPush.length; offset += 100) {
        const batch = toPush.slice(offset, offset + 100);
        const { error } = await upsertTableWithSchemaFallback('document_comments', batch.map(c => buildCommentRow(syncUserId, c, new Date().toISOString())), 'id');
        if (error) throw error;
      }
    }
    writeSyncCursor(
      syncUserId,
      'comments',
      computeNextSyncCursor([...(data || []).map((r: any) => r?.updated_at), savedCursor])
    );
    return merged;
  } catch {
    return localComments;
  }
}

function buildCommentRow(syncUserId: string, comment: NoteComment, nowIso: string) {
  return {
      id: comment.id,
      user_id: syncUserId,
      ...(isUuid(syncUserId) ? { auth_user_id: syncUserId } : {}),
      doc_id: comment.docId || null,
      block_id: comment.blockId || null,
      author: comment.author || 'Reviewer',
      avatar_color: comment.avatarColor || '#6366f1',
      content: comment.content || '',
      tag: comment.tag || 'Review',
      selected_text: comment.selectedText || null,
      is_resolved: Boolean(comment.isResolved),
      replies: comment.replies || [],
      updated_by: CLIENT_INSTANCE_ID,
      updated_at: nowIso,
    };
}

export async function saveUserComment(
  userId: string,
  comment: NoteComment,
  options?: { skipLocalWrite?: boolean }
): Promise<boolean> {
  if (!comment || !comment.id) return false;
  const syncUserId = resolveSyncUserId(userId);

  if (!options?.skipLocalWrite) {
    try {
      const existing = getCommentsFromLocalStorage();
      const idx = existing.findIndex((c) => c.id === comment.id);
      if (idx >= 0) existing[idx] = comment;
      else existing.unshift(comment);
      saveCommentsToLocalStorage(existing);
    } catch {}
  }

  if (!canUseCloudStorage(syncUserId)) return false;

  try {
    const nowIso = new Date().toISOString();
    const row = buildCommentRow(syncUserId, comment, nowIso);
    const { error } = await upsertTableWithSchemaFallback('document_comments', [row], 'id');
    if (error) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export async function deleteUserComment(userId: string, commentId: string): Promise<boolean> {
  if (!commentId) return false;
  const syncUserId = resolveSyncUserId(userId);
  try {
    saveCommentsToLocalStorage(getCommentsFromLocalStorage().filter((c) => c.id !== commentId));
  } catch {}
  if (!canUseCloudStorage(syncUserId)) return false;

  try {
    const { error } = await supabase
      .from('document_comments')
      .delete()
      .eq('id', commentId)
      .eq('user_id', syncUserId);
    if (error) {
      isMissingTableError(error, 'document_comments');
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function subscribeToCommentsChanges(
  userId: string,
  onRemoteChange: (payload: any) => void
) {
  const syncUserId = resolveSyncUserId(userId);
  if (!canUseCloudStorage(syncUserId)) return { unsubscribe: () => {} };
  try {
    return supabase
      .channel(`document-comments-${syncUserId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'document_comments',
          filter: `user_id=eq.${syncUserId}`,
        },
        onRemoteChange
      )
      .subscribe();
  } catch {
    return { unsubscribe: () => {} };
  }
}

// ============================================================================
// Unified App State & Preferences Sync (`user_app_state` + Realtime)
// ============================================================================
export interface UserAppStatePayload {
  settings?: Record<string, any>;
  theme?: 'dark' | 'light';
  userPlan?: PlanTier;
  editingMode?: 'live' | 'source';
  uiState?: {
    isLeftPanelOpen?: boolean;
    isRightPanelOpen?: boolean;
    isRulerVisible?: boolean;
    showDetailedRuler?: boolean;
    currentDocId?: string;
    openTabDocIds?: string[];
    workspaceContextByWs?: Record<string, string[]>;
    workspaceContextUpdatedAtByWs?: Record<string, number>;
  };
  bookmarkedDocIds?: string[];
  customTemplates?: any[];
  customPlugins?: any[];
  enabledPluginIds?: string[];
  attachments?: Attachment[];
  selectedSourceIds?: string[];
  quickLinks?: QuickLink[];
  flashcards?: Flashcard[];
  updatedBy?: string;
  updatedAt?: string;
}

export function mapRowToUserAppState(row: any): UserAppStatePayload {
  return {
    settings: row.settings && typeof row.settings === 'object' ? row.settings : undefined,
    theme: row.theme === 'light' || row.theme === 'dark' ? row.theme : undefined,
    userPlan: row.user_plan || undefined,
    editingMode: row.editing_mode === 'source' || row.editing_mode === 'live' ? row.editing_mode : undefined,
    uiState: row.ui_state && typeof row.ui_state === 'object' ? row.ui_state : undefined,
    bookmarkedDocIds: Array.isArray(row.bookmarked_doc_ids) ? row.bookmarked_doc_ids : undefined,
    customTemplates: Array.isArray(row.custom_templates) ? row.custom_templates : undefined,
    customPlugins: Array.isArray(row.custom_plugins) ? row.custom_plugins : undefined,
    enabledPluginIds: Array.isArray(row.enabled_plugin_ids) ? row.enabled_plugin_ids : undefined,
    attachments: Array.isArray(row.attachments) ? row.attachments : undefined,
    selectedSourceIds: Array.isArray(row.selected_source_ids) ? row.selected_source_ids : undefined,
    quickLinks: Array.isArray(row.quick_links) ? row.quick_links : undefined,
    flashcards: Array.isArray(row.flashcards) ? row.flashcards : undefined,
    updatedBy: row.updated_by || undefined,
    updatedAt: row.updated_at || undefined,
  };
}

const LOCAL_APP_STATE_PREFIX = 'jottings_user_app_state_';

function getLocalAppStateFallback(syncUserId: string): UserAppStatePayload | null {
  if (typeof window === 'undefined' || !window.localStorage || !syncUserId) return null;
  try {
    const raw = window.localStorage.getItem(`${LOCAL_APP_STATE_PREFIX}${syncUserId}`);
    return raw ? (JSON.parse(raw) as UserAppStatePayload) : null;
  } catch {
    return null;
  }
}

function saveLocalAppStateFallback(syncUserId: string, state: Partial<UserAppStatePayload>): void {
  if (typeof window === 'undefined' || !window.localStorage || !syncUserId) return;
  try {
    const existing = getLocalAppStateFallback(syncUserId) || {};
    const merged: UserAppStatePayload = {
      ...existing,
      ...state,
      updatedBy: CLIENT_INSTANCE_ID,
      updatedAt: state.updatedAt || new Date().toISOString(),
    };
    window.localStorage.setItem(`${LOCAL_APP_STATE_PREFIX}${syncUserId}`, JSON.stringify(merged));
  } catch {}
}

export async function fetchUserAppState(
  userId?: string,
  options?: { forceFullSync?: boolean }
): Promise<UserAppStatePayload | null> {
  const syncUserId = resolveSyncUserId(userId);
  const localFallback = getLocalAppStateFallback(syncUserId);
  if (!canUseCloudStorage(syncUserId)) return localFallback;
  if (missingCloudTables.has('user_app_state')) {
    return localFallback;
  }
  const savedCursor = !options?.forceFullSync ? readSyncCursor(syncUserId, 'app_state') : null;
  const deltaCursor = localFallback ? computeDeltaCursorWithSkew(savedCursor) : null;

  try {
    let query = supabase
      .from('user_app_state')
      .select('*')
      .eq('user_id', syncUserId);

    if (deltaCursor) {
      query = query.gt('updated_at', deltaCursor);
    }

    const { data, error } = await query.maybeSingle();

    if (error) {
      isMissingTableError(error, 'user_app_state');
      return localFallback;
    }
    if (!data) {
      // Zero rows returned during delta check means our local app state is already up to date
      return localFallback;
    }
    const remote = mapRowToUserAppState(data);
    saveLocalAppStateFallback(syncUserId, remote);
    writeSyncCursor(syncUserId, 'app_state', computeNextSyncCursor([remote.updatedAt, savedCursor]));
    return remote;
  } catch {
    return localFallback;
  }
}

export async function saveUserAppState(
  userId: string,
  state: Partial<UserAppStatePayload>
): Promise<boolean> {
  const syncUserId = resolveSyncUserId(userId);
  saveLocalAppStateFallback(syncUserId, state);
  if (!canUseCloudStorage(syncUserId)) return false;
  try {
    const nowIso = state.updatedAt || new Date().toISOString();
    const row: Record<string, any> = {
      user_id: syncUserId,
      ...(isUuid(syncUserId) ? { auth_user_id: syncUserId } : {}),
      updated_by: CLIENT_INSTANCE_ID,
      updated_at: nowIso,
    };

    if (state.settings !== undefined) row.settings = state.settings;
    if (state.theme !== undefined) row.theme = state.theme;
    if (state.userPlan !== undefined) row.user_plan = state.userPlan;
    if (state.editingMode !== undefined) row.editing_mode = state.editingMode;
    if (state.uiState !== undefined) row.ui_state = state.uiState;
    if (state.bookmarkedDocIds !== undefined) row.bookmarked_doc_ids = state.bookmarkedDocIds;
    if (state.customTemplates !== undefined) row.custom_templates = state.customTemplates;
    if (state.customPlugins !== undefined) row.custom_plugins = state.customPlugins;
    if (state.enabledPluginIds !== undefined) row.enabled_plugin_ids = state.enabledPluginIds;
    if (state.attachments !== undefined) row.attachments = sanitizeAttachmentsForCloudState(state.attachments);
    if (state.selectedSourceIds !== undefined) row.selected_source_ids = state.selectedSourceIds;
    if (state.quickLinks !== undefined) row.quick_links = state.quickLinks;
    if (state.flashcards !== undefined) row.flashcards = state.flashcards;

    const { error } = await upsertTableWithSchemaFallback('user_app_state', [row], 'user_id');
    if (error) {
      return false;
    }
    writeSyncCursor(syncUserId, 'app_state', nowIso);
    return true;
  } catch {
    return false;
  }
}

export function subscribeToUserAppStateChanges(
  userId: string,
  onRemoteChange: (payload: any) => void
) {
  const syncUserId = resolveSyncUserId(userId);
  if (!canUseCloudStorage(syncUserId)) return { unsubscribe: () => {} };
  try {
    return supabase
      .channel(`user-app-state-${syncUserId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'user_app_state',
          filter: `user_id=eq.${syncUserId}`,
        },
        onRemoteChange
      )
      .subscribe();
  } catch {
    return { unsubscribe: () => {} };
  }
}

// ============================================================================
// Offline Sync Queue Processor (Handles ALL entity domains on reconnect / boot)
// ============================================================================
const MAX_OFFLINE_RETRY_DELAY_MS = 300_000;

let activeOfflineQueueFlushPromise: Promise<{
  processed: number;
  failed: number;
  dropped: number;
  remaining: OfflineAction[];
}> | null = null;

async function runFlushOfflineSyncQueue(
  explicitUserId?: string
): Promise<{ processed: number; failed: number; dropped: number; remaining: OfflineAction[] }> {
  const owner = getActiveVaultCacheOwner();
  const requestedOwner = resolveSyncUserId(explicitUserId);
  const queue = getOfflineQueue();
  if (!owner || requestedOwner !== owner) return { processed: 0, failed: 0, dropped: 0, remaining: queue };
  if (!queue || queue.length === 0) {
    return { processed: 0, failed: 0, dropped: 0, remaining: [] };
  }

  if (!isOnline()) {
    return { processed: 0, failed: 0, dropped: 0, remaining: queue };
  }

  const supaReady = await ensureSupabaseInitialized();
  if (!supaReady) {
    return { processed: 0, failed: 0, dropped: 0, remaining: queue };
  }

  const snapshotIds = new Set(queue.map((a) => a.id));
  const remaining: OfflineAction[] = [];
  let processed = 0;
  let failed = 0;
  let dropped = 0;

  const ordered = [...queue].sort((a, b) => Number(b.type === 'SAVE_WORKSPACE') - Number(a.type === 'SAVE_WORKSPACE'));
  for (const action of ordered) {
    if (getActiveVaultCacheOwner() !== owner) return { processed, failed, dropped, remaining: queue };
    if (!isValidOfflineAction(action)) { dropped++; continue; }
    if (action.userId !== owner) { remaining.push(action); failed++; continue; }
    const delay = Math.min(MAX_OFFLINE_RETRY_DELAY_MS, 1000 * 2 ** Math.min(action.attempts || 0, 9));
    if (action.lastAttemptAt && Date.now() - Date.parse(action.lastAttemptAt) < delay) {
      remaining.push(action); failed++; continue;
    }
    const syncUserId = owner;
    if (!canUseCloudStorage(syncUserId)) {
      remaining.push(action);
      continue;
    }

    let ok = true;
    let unrecoverableOptionalTable = false;

    try {
      switch (action.type) {
        case 'SAVE_DOC':
          if (action.docData) {
            const checked = validateAndSanitizeDocument(action.docData);
            if (!checked.valid || !checked.value) {
              dropped++;
              continue;
            }
            ok = await saveUserNotebook(syncUserId, checked.value, { skipLocalWrite: true });
          }
          break;
        case 'DELETE_DOC':
          if (action.entityId || action.docData?.id) {
            ok = await deleteUserNotebook(syncUserId, action.entityId || action.docData!.id, action.payload?.expectedRevision ?? action.docData?.revision);
          }
          break;
        case 'SAVE_WORKSPACE':
          if (action.payload) {
            ok = await saveUserWorkspace(syncUserId, action.payload, { skipLocalWrite: true });
          }
          break;
        case 'DELETE_WORKSPACE':
          if (action.entityId || action.payload?.id) {
            ok = await deleteUserWorkspace(syncUserId, action.entityId || action.payload.id);
          }
          break;
        case 'SAVE_WORKSPACE_FILE':
          if (action.payload) {
            ok = await saveWorkspaceFile(syncUserId, action.payload);
          }
          break;
        case 'DELETE_WORKSPACE_FILE':
          if (action.entityId || action.payload?.id) {
            ok = await deleteWorkspaceFile(
              syncUserId,
              action.entityId || action.payload.id,
              action.payload?.storagePath
            );
          }
          break;
        case 'SAVE_APP_STATE':
          if (action.payload) {
            ok = await saveUserAppState(syncUserId, action.payload);
            if (!ok && isCloudTableMissing('user_app_state')) {
              unrecoverableOptionalTable = true;
            }
          }
          break;
        case 'SAVE_COMMENT':
          if (action.payload) {
            ok = await saveUserComment(syncUserId, action.payload, { skipLocalWrite: true });
            if (!ok && isCloudTableMissing('document_comments')) {
              unrecoverableOptionalTable = true;
            }
          }
          break;
        case 'DELETE_COMMENT':
          if (action.entityId || action.payload?.id) {
            ok = await deleteUserComment(syncUserId, action.entityId || action.payload.id);
            if (!ok && isCloudTableMissing('document_comments')) {
              unrecoverableOptionalTable = true;
            }
          }
          break;
        case 'SAVE_MINDMAP':
          if (action.payload) {
            const p = action.payload;
            ok = await saveMindmapToNotebook(
              syncUserId,
              p.notebookId,
              p.mindmapId,
              p.fileName,
              p.tree,
              p.options
            );
          }
          break;
        case 'SAVE_VERSION':
          if (action.payload) {
            const v = action.payload;
            const saved = await saveDocumentVersion(
              v.jotting_id,
              v.title,
              v.blocks,
              v.version_name,
              syncUserId,
              v.id
            );
            ok = Boolean(saved);
          }
          break;
        default:
          ok = true;
      }
    } catch {
      ok = false;
    }

    if (ok) {
      processed++;
    } else {
      failed++;
      remaining.push({
        ...action,
        attempts: Math.min((action.attempts || 0) + 1, 1000),
        lastAttemptAt: new Date().toISOString(),
        lastError: unrecoverableOptionalTable ? 'Required cloud table unavailable' : lastCloudSyncIssue?.message || action.lastError,
      });
    }
  }

  if (getActiveVaultCacheOwner() !== owner) return { processed, failed, dropped, remaining: queue };

  // Preserve any newer actions enqueued concurrently while this flush ran
  const latestQueueNow = getOfflineQueue();
  const concurrentAdditions = latestQueueNow.filter((item) => !snapshotIds.has(item.id));
  const concurrentKeys = new Set(
    concurrentAdditions.map((item) => {
      const t = getOfflineActionDomainAndKey(item);
      return `${t.domain}:${t.key}`;
    })
  );
  const mergedRemaining = [
    ...remaining.filter((item) => {
      const t = getOfflineActionDomainAndKey(item);
      return !concurrentKeys.has(`${t.domain}:${t.key}`);
    }),
    ...concurrentAdditions,
  ];

  setOfflineQueue(mergedRemaining);
  return { processed, failed, dropped, remaining: mergedRemaining };
}

export async function flushOfflineSyncQueue(
  explicitUserId?: string
): Promise<{ processed: number; failed: number; dropped: number; remaining: OfflineAction[] }> {
  if (activeOfflineQueueFlushPromise) {
    return activeOfflineQueueFlushPromise;
  }
  activeOfflineQueueFlushPromise = runFlushOfflineSyncQueue(explicitUserId).finally(() => {
    activeOfflineQueueFlushPromise = null;
  });
  return activeOfflineQueueFlushPromise;
}

export { enqueueOfflineAction };

// ============================================================================
// Public Reading-Mode Viewer Link Helpers (Auth-Gated + Live Presence + Remix)
// ============================================================================
export interface SharedDocumentPreview {
  id: string;
  title: string;
  author: string;
  shareSlug?: string;
  updatedAt?: string;
}

export interface DocumentViewerPresence {
  id: string;
  name: string;
  email?: string;
  avatarUrl?: string;
  joinedAt: string;
  isAuthor?: boolean;
}

function generateCryptoHex(byteLength = 4): string {
  try {
    if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
      const bytes = new Uint8Array(byteLength);
      crypto.getRandomValues(bytes);
      return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    }
  } catch {}
  return Math.random().toString(16).slice(2, 2 + byteLength * 2).padEnd(byteLength * 2, '0');
}

function generateSecureId(prefix: string): string {
  try {
    if (typeof crypto !== 'undefined' && crypto.randomUUID) {
      return `${prefix}-${crypto.randomUUID()}`;
    }
  } catch {}
  return `${prefix}-${Date.now()}-${generateCryptoHex(6)}`;
}

function stableHashHex(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 ^= ch + (i << 1);
    h2 = Math.imul(h2, 0x85ebca6b) >>> 0;
  }
  return h1.toString(16).padStart(8, '0') + h2.toString(16).padStart(8, '0');
}

export function getPermanentFileShareSlug(doc: Pick<JotDocument, 'id' | 'title' | 'shareSlug'>): string {
  if (doc.shareSlug && doc.shareSlug.trim() && !doc.shareSlug.trim().startsWith('tree-')) {
    return doc.shareSlug.trim();
  }
  const cleanTitle = (doc.title || 'note')
    .toLowerCase()
    .replace(/\.md$/i, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
  const hash = stableHashHex(`file::${doc.id}`).slice(0, 10);
  return `${cleanTitle || 'note'}-${hash}`;
}

export function getPermanentTreeShareSlug(userId?: string, workspaceId?: string): string {
  const syncUserId = resolveSyncUserId(userId);
  const wsKey = (workspaceId || 'default-workspace').trim() || 'default-workspace';
  const hash = stableHashHex(`tree::${syncUserId}::${wsKey}`).slice(0, 12);
  const cleanWs = wsKey
    .toLowerCase()
    .replace(/^ws-/, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 20);
  return `tree-${cleanWs || 'workspace'}-${hash}`;
}

export function getAssignedTreeShareSlug(
  doc: Pick<JotDocument, 'id' | 'workspaceId' | 'treeShareSlug'>,
  userId?: string,
  allDocs?: JotDocument[]
): string {
  if (doc.treeShareSlug && doc.treeShareSlug.trim()) {
    return doc.treeShareSlug.trim();
  }
  if (allDocs && allDocs.length > 0) {
    const siblingWithSlug = allDocs.find(
      (d) =>
        Boolean(d.treeShareSlug) &&
        ((!doc.workspaceId && !d.workspaceId) || (doc.workspaceId && d.workspaceId === doc.workspaceId))
    );
    if (siblingWithSlug?.treeShareSlug) {
      return siblingWithSlug.treeShareSlug;
    }
  }
  return getPermanentTreeShareSlug(userId, doc.workspaceId);
}

export function isShareTimestampActive(expiresAt?: string, nowMs = Date.now()): boolean {
  if (!expiresAt) return false;
  const ts = new Date(expiresAt).getTime();
  return Number.isFinite(ts) && ts > nowMs;
}

export function getEffectiveFileShareExpiry(doc?: JotDocument): string | undefined {
  if (!doc) return undefined;
  if (doc.fileShareExpiresAt) return doc.fileShareExpiresAt;
  if (doc.shareScope !== 'tree' && doc.shareExpiresAt) return doc.shareExpiresAt;
  if (doc.isPublic && doc.shareScope !== 'tree' && doc.updatedAt) {
    const baseMs = new Date(doc.updatedAt).getTime();
    if (Number.isFinite(baseMs)) return new Date(baseMs + SHARE_LINK_TTL_MS).toISOString();
  }
  return undefined;
}

export function getEffectiveTreeShareExpiry(doc?: JotDocument): string | undefined {
  if (!doc) return undefined;
  if (doc.treeShareExpiresAt) return doc.treeShareExpiresAt;
  if (doc.shareScope === 'tree' && doc.shareExpiresAt) return doc.shareExpiresAt;
  if (doc.isPublic && doc.shareScope === 'tree' && doc.updatedAt) {
    const baseMs = new Date(doc.updatedAt).getTime();
    if (Number.isFinite(baseMs)) return new Date(baseMs + SHARE_LINK_TTL_MS).toISOString();
  }
  return undefined;
}

export function isFileShareActive(doc?: JotDocument, nowMs = Date.now()): boolean {
  if (!doc || !doc.isPublic) return false;
  return isShareTimestampActive(getEffectiveFileShareExpiry(doc), nowMs);
}

export function isTreeShareActive(doc?: JotDocument, nowMs = Date.now()): boolean {
  if (!doc || !doc.isPublic) return false;
  return isShareTimestampActive(getEffectiveTreeShareExpiry(doc), nowMs);
}

export function getRemainingShareTimeLabel(expiresAt?: string): string {
  if (!expiresAt) return 'Not active';
  const ts = new Date(expiresAt).getTime();
  if (!Number.isFinite(ts)) return 'Not active';
  const diff = ts - Date.now();
  if (diff <= 0) return 'Expired (7-day limit ended)';
  const totalMinutes = Math.max(1, Math.floor(diff / 60000));
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  const mins = totalMinutes % 60;
  if (days >= 1) return `${days}d ${hours}h left`;
  if (hours >= 1) return `${hours}h ${mins}m left`;
  return `${mins}m left`;
}

export function createShareSlug(title: string, docId: string): string {
  return getPermanentFileShareSlug({ id: docId, title });
}

export function buildViewerShareUrl(shareSlugOrId: string, noteDocId?: string): string {
  const qs = noteDocId
    ? `?view=${encodeURIComponent(shareSlugOrId)}&note=${encodeURIComponent(noteDocId)}`
    : `?view=${encodeURIComponent(shareSlugOrId)}`;
  if (typeof window === 'undefined') return qs;
  const url = new URL(window.location.href);
  url.search = qs;
  url.hash = '';
  return url.toString();
}

export function mergeWorkspaceContextStates(
  localMap: Record<string, string[]> = {},
  localMeta: Record<string, number> = {},
  remoteMap: Record<string, string[]> = {},
  remoteMeta: Record<string, number> = {}
): {
  mergedMap: Record<string, string[]>;
  mergedMeta: Record<string, number>;
  localWonAny: boolean;
} {
  const cleanIds = (list: unknown): string[] => {
    if (!Array.isArray(list)) return [];
    const seen = new Set<string>();
    const out: string[] = [];
    for (const id of list) {
      if (typeof id === 'string') {
        const trimmed = id.trim();
        if (trimmed && !seen.has(trimmed)) {
          seen.add(trimmed);
          out.push(trimmed);
        }
      }
    }
    return out;
  };

  const allWsIds = new Set<string>([
    ...Object.keys(localMap || {}),
    ...Object.keys(remoteMap || {}),
  ]);
  const mergedMap: Record<string, string[]> = {};
  const mergedMeta: Record<string, number> = {};
  let localWonAny = false;

  for (const wsId of allWsIds) {
    const hasLocal = Object.prototype.hasOwnProperty.call(localMap || {}, wsId);
    const hasRemote = Object.prototype.hasOwnProperty.call(remoteMap || {}, wsId);
    const localIds = hasLocal ? cleanIds(localMap[wsId]) : [];
    const remoteIds = hasRemote ? cleanIds(remoteMap[wsId]) : [];
    const lTs = typeof localMeta?.[wsId] === 'number' && Number.isFinite(localMeta[wsId]) ? localMeta[wsId] : 0;
    const rTs = typeof remoteMeta?.[wsId] === 'number' && Number.isFinite(remoteMeta[wsId]) ? remoteMeta[wsId] : 0;

    if (lTs > rTs) {
      mergedMap[wsId] = localIds;
      mergedMeta[wsId] = lTs;
      localWonAny = true;
    } else if (rTs > lTs) {
      mergedMap[wsId] = remoteIds;
      mergedMeta[wsId] = rTs;
    } else if (hasLocal && localIds.length > 0 && (!hasRemote || remoteIds.length === 0)) {
      mergedMap[wsId] = localIds;
      mergedMeta[wsId] = lTs;
      localWonAny = true;
    } else if (hasRemote) {
      mergedMap[wsId] = remoteIds;
      mergedMeta[wsId] = rTs;
    } else if (hasLocal) {
      mergedMap[wsId] = localIds;
      mergedMeta[wsId] = lTs;
      localWonAny = true;
    }
  }

  return { mergedMap, mergedMeta, localWonAny };
}

export function resolveStrictTreeShareCandidates(
  rootDoc: Pick<JotDocument, 'id' | 'workspaceId' | 'treeShareSlug'>,
  allDocs: JotDocument[],
  contextDocIds?: string[],
  targetTreeSlug?: string
): { included: JotDocument[]; excludedFromTree: JotDocument[] } {
  const activeDocs = (allDocs || []).filter((d) => d && !d.isDeleted);
  const activeJottings = activeDocs.filter((d) => isMarkdownJottingDoc(d));

  if (contextDocIds !== undefined) {
    const byId = new Map<string, JotDocument>();
    for (const d of activeJottings) {
      byId.set(d.id, d);
    }
    const seen = new Set<string>();
    const included: JotDocument[] = [];
    for (const rawId of contextDocIds) {
      if (typeof rawId !== 'string') continue;
      const id = rawId.trim();
      if (!id || seen.has(id)) continue;
      const match = byId.get(id);
      if (match) {
        seen.add(id);
        included.push(match);
      }
    }
    const excludedFromTree = activeDocs.filter((d) => {
      if (seen.has(d.id)) return false;
      const sameWorkspace = rootDoc.workspaceId
        ? d.workspaceId === rootDoc.workspaceId
        : !d.workspaceId;
      const sameTreeSlug = Boolean(targetTreeSlug && d.treeShareSlug === targetTreeSlug);
      return sameWorkspace || sameTreeSlug;
    });
    return { included, excludedFromTree };
  }

  const fallbackIncluded = collectTreeJottingDocs(rootDoc as JotDocument, activeJottings);
  const fallbackIds = new Set(fallbackIncluded.map((d) => d.id));
  const excludedFromTree = activeDocs.filter((d) => {
    if (fallbackIds.has(d.id)) return false;
    return Boolean(targetTreeSlug && d.treeShareSlug === targetTreeSlug);
  });
  return { included: fallbackIncluded, excludedFromTree };
}

function collectTreeJottingDocs(rootDoc: JotDocument, allDocs: JotDocument[]): JotDocument[] {
  const activeJottings = (allDocs || []).filter((d) => isMarkdownJottingDoc(d));
  if (!activeJottings.some((d) => d.id === rootDoc.id) && isMarkdownJottingDoc(rootDoc)) {
    activeJottings.unshift(rootDoc);
  }

  // Start with all jottings in the same workspace (or all workspace-less jottings if rootDoc has no workspaceId)
  const selectedIds = new Set<string>([rootDoc.id]);
  activeJottings.forEach((d) => {
    const sameWorkspace = rootDoc.workspaceId
      ? d.workspaceId === rootDoc.workspaceId
      : !d.workspaceId;
    if (sameWorkspace) {
      selectedIds.add(d.id);
    }
  });

  // Expand transitively across wikilink/backlink connections so no link or backlink is broken
  const { incomingByDocId, outgoingByDocId } = buildJottingsBacklinkGraph(activeJottings, rootDoc.id);
  const queue = Array.from(selectedIds);
  while (queue.length > 0) {
    const curId = queue.shift()!;
    const neighbors = [
      ...(outgoingByDocId[curId] || []),
      ...(incomingByDocId[curId] || []),
    ];
    for (const neighborId of neighbors) {
      if (!selectedIds.has(neighborId)) {
        selectedIds.add(neighborId);
        queue.push(neighborId);
      }
    }
  }

  return activeJottings.filter((d) => selectedIds.has(d.id));
}

export async function publishDocumentForViewer(
  userId: string,
  doc: JotDocument,
  options?: { scope?: 'file' | 'tree'; allDocs?: JotDocument[]; contextDocIds?: string[] }
): Promise<{
  updatedDoc: JotDocument;
  updatedDocs: JotDocument[];
  syncedIds: string[];
  shareUrl: string;
  fileShareUrl: string;
  treeShareUrl: string;
  syncedToCloud: boolean;
  shareScope: 'file' | 'tree';
  sharedCount: number;
  expiresAt: string;
} | null> {
  const syncUserId = resolveSyncUserId(userId);
  if (!canUseCloudStorage(syncUserId)) return null;
  const shareScope: 'file' | 'tree' = options?.scope === 'tree' ? 'tree' : 'file';
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const expiresAtIso = new Date(nowMs + SHARE_LINK_TTL_MS).toISOString();

  const fileSlug = getPermanentFileShareSlug(doc);
  const allDocs = options?.allDocs || [doc];

  if (shareScope === 'file') {
    const assignedTreeSlug = getAssignedTreeShareSlug(doc, syncUserId, allDocs);
    const hasActiveTree = isTreeShareActive(doc, nowMs);
    const updatedDoc: JotDocument = {
      ...doc,
      isPublic: true,
      shareSlug: fileSlug,
      shareScope: hasActiveTree ? 'tree' : 'file',
      shareExpiresAt: expiresAtIso,
      fileShareExpiresAt: expiresAtIso,
      treeShareSlug: assignedTreeSlug,
      updatedAt: nowIso,
      updatedBy: CLIENT_INSTANCE_ID,
    };
    const syncedToCloud = await saveUserNotebook(syncUserId, updatedDoc);
    return {
      updatedDoc,
      updatedDocs: [updatedDoc],
      syncedIds: syncedToCloud ? [updatedDoc.id] : [],
      shareUrl: buildViewerShareUrl(fileSlug),
      fileShareUrl: buildViewerShareUrl(fileSlug),
      treeShareUrl: buildViewerShareUrl(assignedTreeSlug),
      syncedToCloud,
      shareScope: 'file',
      sharedCount: 1,
      expiresAt: expiresAtIso,
    };
  }

  // Entire file tree share: include ONLY documents in the user's Workspace Context block (when provided)
  const existingTreeSlug =
    doc.treeShareSlug ||
    allDocs.find(
      (d) =>
        Boolean(d.treeShareSlug) &&
        (doc.workspaceId ? d.workspaceId === doc.workspaceId : !d.workspaceId)
    )?.treeShareSlug ||
    getPermanentTreeShareSlug(syncUserId, doc.workspaceId);

  const { included: candidateDocs, excludedFromTree } = resolveStrictTreeShareCandidates(
    doc,
    allDocs,
    options?.contextDocIds,
    existingTreeSlug
  );

  if (options?.contextDocIds !== undefined && candidateDocs.length === 0) {
    return null;
  }

  const effectiveRootDocId = candidateDocs.some((d) => d.id === doc.id)
    ? doc.id
    : candidateDocs[0]?.id || doc.id;

  const includedUpdatedDocs: JotDocument[] = candidateDocs.map((d, idx) => ({
    ...d,
    isPublic: true,
    shareSlug: getPermanentFileShareSlug(d),
    shareScope: 'tree',
    shareExpiresAt: expiresAtIso,
    treeShareSlug: existingTreeSlug,
    treeShareExpiresAt: expiresAtIso,
    treeRootDocId: effectiveRootDocId,
    treeContextOrder: idx,
    updatedAt: nowIso,
    updatedBy: CLIENT_INSTANCE_ID,
  }));

  // Strip tree-share metadata from non-context workspace docs so ONLY context-block docs appear in Share Mode
  const excludedUpdatedDocs: JotDocument[] = excludedFromTree
    .filter(
      (d) =>
        Boolean(d.treeShareExpiresAt) ||
        Boolean(d.treeShareSlug && d.treeShareSlug === existingTreeSlug) ||
        d.shareScope === 'tree' ||
        typeof d.treeContextOrder === 'number'
    )
    .map((d) => {
      const keepFile = isFileShareActive(d, nowMs);
      const fileExp = keepFile ? getEffectiveFileShareExpiry(d) : undefined;
      return {
        ...d,
        shareSlug: getPermanentFileShareSlug(d),
        treeShareSlug: undefined,
        treeShareExpiresAt: undefined,
        treeRootDocId: undefined,
        treeContextOrder: undefined,
        isPublic: keepFile,
        shareScope: keepFile ? 'file' : undefined,
        shareExpiresAt: fileExp,
        updatedAt: nowIso,
        updatedBy: CLIENT_INSTANCE_ID,
      };
    });

  const updatedDocs = [...includedUpdatedDocs, ...excludedUpdatedDocs];
  const updatedDoc =
    includedUpdatedDocs.find((d) => d.id === doc.id) ||
    excludedUpdatedDocs.find((d) => d.id === doc.id) ||
    includedUpdatedDocs[0] || {
      ...doc,
      isPublic: true,
      shareSlug: fileSlug,
      shareScope: 'tree' as const,
      shareExpiresAt: expiresAtIso,
      treeShareSlug: existingTreeSlug,
      treeShareExpiresAt: expiresAtIso,
      treeRootDocId: effectiveRootDocId,
      treeContextOrder: 0,
      updatedAt: nowIso,
      updatedBy: CLIENT_INSTANCE_ID,
    };

  // Update local cache immediately
  try {
    const localDocs = getDocsFromLocalStorage();
    const byId = new Map(updatedDocs.map((d) => [d.id, d]));
    const nextLocal = localDocs.map((d) => byId.get(d.id) || d);
    updatedDocs.forEach((d) => {
      if (!nextLocal.some((ld) => ld.id === d.id)) {
        nextLocal.unshift(d);
      }
    });
    saveDocsToLocalStorage(nextLocal);
  } catch {}

  let syncedIds: string[] = [];
  if (canUseCloudStorage(syncUserId)) {
    syncedIds = await saveUserNotebooksBatch(syncUserId, updatedDocs);
  }
  const syncedToCloud = updatedDocs.length > 0 && syncedIds.length === updatedDocs.length;

  return {
    updatedDoc,
    updatedDocs,
    syncedIds,
    shareUrl: buildViewerShareUrl(existingTreeSlug),
    fileShareUrl: buildViewerShareUrl(fileSlug),
    treeShareUrl: buildViewerShareUrl(existingTreeSlug),
    syncedToCloud,
    shareScope: 'tree',
    sharedCount: includedUpdatedDocs.length,
    expiresAt: expiresAtIso,
  };
}

export async function unpublishDocumentShare(
  userId: string,
  doc: JotDocument,
  options?: { scope?: 'file' | 'tree' | 'all'; allDocs?: JotDocument[] }
): Promise<{ updatedDoc: JotDocument; updatedDocs: JotDocument[]; syncedIds: string[]; syncedToCloud: boolean }> {
  const syncUserId = resolveSyncUserId(userId);
  const scope = options?.scope || 'all';
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const permanentFileSlug = getPermanentFileShareSlug(doc);
  const targetTreeSlug = doc.treeShareSlug || getAssignedTreeShareSlug(doc, syncUserId, options?.allDocs);

  if (scope === 'tree') {
    const allDocs = options?.allDocs || getDocsFromLocalStorage();
    const matchingDocs = allDocs.filter(
      (d) =>
        d.id === doc.id ||
        (targetTreeSlug && d.treeShareSlug === targetTreeSlug) ||
        (!targetTreeSlug && (!doc.workspaceId || d.workspaceId === doc.workspaceId) && d.shareScope === 'tree')
    );
    const updatedDocs: JotDocument[] = matchingDocs.map((d) => {
      const keepFile = isFileShareActive(d, nowMs);
      const fileExp = keepFile ? getEffectiveFileShareExpiry(d) : undefined;
      return {
        ...d,
        shareSlug: getPermanentFileShareSlug(d),
        treeShareSlug: d.treeShareSlug || targetTreeSlug,
        treeShareExpiresAt: undefined,
        treeRootDocId: undefined,
        isPublic: keepFile,
        shareScope: keepFile ? 'file' : undefined,
        shareExpiresAt: fileExp,
        updatedAt: nowIso,
        updatedBy: CLIENT_INSTANCE_ID,
      };
    });

    const updatedDoc =
      updatedDocs.find((d) => d.id === doc.id) ||
      (() => {
        const keepFile = isFileShareActive(doc, nowMs);
        const fileExp = keepFile ? getEffectiveFileShareExpiry(doc) : undefined;
        return {
          ...doc,
          shareSlug: permanentFileSlug,
          treeShareSlug: targetTreeSlug,
          treeShareExpiresAt: undefined,
          treeRootDocId: undefined,
          isPublic: keepFile,
          shareScope: keepFile ? ('file' as const) : undefined,
          shareExpiresAt: fileExp,
          updatedAt: nowIso,
          updatedBy: CLIENT_INSTANCE_ID,
        };
      })();

    try {
      const localDocs = getDocsFromLocalStorage();
      const byId = new Map(updatedDocs.map((d) => [d.id, d]));
      saveDocsToLocalStorage(localDocs.map((d) => byId.get(d.id) || d));
    } catch {}

    let syncedIds: string[] = [];
    if (canUseCloudStorage(syncUserId)) {
      syncedIds = await saveUserNotebooksBatch(syncUserId, updatedDocs);
    }
    const syncedToCloud = updatedDocs.length > 0 && syncedIds.length === updatedDocs.length;
    return { updatedDoc, updatedDocs, syncedIds, syncedToCloud };
  }

  if (scope === 'file') {
    const keepTree = isTreeShareActive(doc, nowMs);
    const treeExp = keepTree ? getEffectiveTreeShareExpiry(doc) : undefined;
    const updatedDoc: JotDocument = {
      ...doc,
      shareSlug: permanentFileSlug,
      treeShareSlug: targetTreeSlug,
      fileShareExpiresAt: undefined,
      isPublic: keepTree,
      shareScope: keepTree ? 'tree' : undefined,
      shareExpiresAt: treeExp,
      updatedAt: nowIso,
      updatedBy: CLIENT_INSTANCE_ID,
    };
    const syncedToCloud = await saveUserNotebook(syncUserId, updatedDoc);
    return { updatedDoc, updatedDocs: [updatedDoc], syncedIds: syncedToCloud ? [updatedDoc.id] : [], syncedToCloud };
  }

  // scope === 'all': unpublish both file and tree sharing on this doc while preserving permanent slugs
  const updatedDoc: JotDocument = {
    ...doc,
    isPublic: false,
    shareSlug: permanentFileSlug,
    treeShareSlug: targetTreeSlug,
    shareScope: undefined,
    shareExpiresAt: undefined,
    fileShareExpiresAt: undefined,
    treeShareExpiresAt: undefined,
    treeRootDocId: undefined,
    updatedAt: nowIso,
    updatedBy: CLIENT_INSTANCE_ID,
  };
  const syncedToCloud = await saveUserNotebook(syncUserId, updatedDoc);
  return { updatedDoc, updatedDocs: [updatedDoc], syncedIds: syncedToCloud ? [updatedDoc.id] : [], syncedToCloud };
}

export async function fetchSharedDocumentPreview(
  idOrSlug: string
): Promise<SharedDocumentPreview | null> {
  const clean = idOrSlug.trim();
  if (!clean) return null;

  try {
    const resp = await fetch(`/api/public/jotting/${encodeURIComponent(clean)}/preview`);
    if (resp.ok) {
      const json = await resp.json();
      if (json?.preview) {
        return json.preview as SharedDocumentPreview;
      }
    }
  } catch {}

  return null;
}

export interface PublicSharedFetchResult {
  document: JotDocument | null;
  graphDocuments: JotDocument[];
  expired?: boolean;
  expiredScope?: 'file' | 'tree';
  expiresAt?: string;
}

export async function fetchPublicSharedDocumentWithGraph(
  idOrSlug: string,
  options?: { noteId?: string }
): Promise<PublicSharedFetchResult | null> {
  const clean = idOrSlug.trim();
  if (!clean) return null;

  const token = await getSupabaseAccessToken();
  const noteId = options?.noteId?.trim() || '';

  // 1. Server endpoint (allows public is_public=true documents for guests; attaches Bearer token if signed in for owner access)
  try {
    const serverUrl = noteId
      ? `/api/public/jotting/${encodeURIComponent(clean)}?note=${encodeURIComponent(noteId)}`
      : `/api/public/jotting/${encodeURIComponent(clean)}`;
    const resp = await fetch(serverUrl, {
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    });
    if (resp.status === 410) {
      const errJson = await resp.json().catch(() => ({}));
      return {
        document: null,
        graphDocuments: [],
        expired: true,
        expiredScope: errJson?.shareScope === 'tree' ? 'tree' : 'file',
        expiresAt: errJson?.expiresAt,
      };
    }
    if (resp.ok) {
      const json = await resp.json();
      if (json?.document) {
        const mappedDoc = mapRowToJotDocument(json.document);
        const mappedGraph: JotDocument[] = Array.isArray(json.graphDocuments)
          ? json.graphDocuments
              .map((row: any) => mapRowToJotDocument(row))
              .filter((d: JotDocument) => !d.isDeleted)
          : [mappedDoc];
        const isTreeAccess =
          json?.shareScope === 'tree' ||
          (json?.shareScope !== 'file' &&
            ((Boolean(mappedDoc.treeShareSlug) && mappedDoc.treeShareSlug === clean) ||
              (mappedDoc.shareScope === 'tree' && mappedGraph.length > 1)));
        if (!isTreeAccess) {
          return {
            document: { ...mappedDoc, shareScope: 'file' },
            graphDocuments: [{ ...mappedDoc, shareScope: 'file' }],
            expired: false,
          };
        }
        const rawFullGraph = mappedGraph.some((d) => d.id === mappedDoc.id)
          ? mappedGraph
          : [mappedDoc, ...mappedGraph];
        const fullGraph = [...rawFullGraph].sort((a, b) => {
          const ao = typeof a.treeContextOrder === 'number' ? a.treeContextOrder : Number.MAX_SAFE_INTEGER;
          const bo = typeof b.treeContextOrder === 'number' ? b.treeContextOrder : Number.MAX_SAFE_INTEGER;
          return ao - bo;
        });
        const targetInitial =
          (noteId ? fullGraph.find((d) => d.id === noteId) : undefined) ||
          (mappedDoc.treeRootDocId ? fullGraph.find((d) => d.id === mappedDoc.treeRootDocId) : undefined) ||
          mappedDoc;
        return {
          document: { ...targetInitial, shareScope: 'tree' },
          graphDocuments: fullGraph,
          expired: false,
        };
      }
    }
  } catch {}

  const nowMs = Date.now();
  const resolveDocFromTree = (docs: JotDocument[], fallback: JotDocument): JotDocument => {
    if (noteId) {
      const byNote = docs.find((d) => d.id === noteId);
      if (byNote) return byNote;
    }
    if (fallback.treeRootDocId) {
      const byRoot = docs.find((d) => d.id === fallback.treeRootDocId);
      if (byRoot) return byRoot;
    }
    return fallback;
  };

  // 2. Direct Supabase public lookup fallback (strictly filtered to is_public = true + 7-day expiry check)
  try {
    const baseSelectCols = [
      'id',
      'user_id',
      'workspace_id',
      'title',
      'author',
      'tags',
      'properties',
      'blocks',
      'notepads',
      'doc_type',
      'is_public',
      'share_slug',
      'created_at',
      'updated_at',
      'is_deleted',
      'deleted_at',
    ];

    const runSelectFallback = async <T,>(
      buildQuery: (selectStr: string) => any
    ): Promise<{ data: T | null; error: any | null }> => {
      let cols = [...baseSelectCols];
      for (let i = 0; i < 6; i++) {
        const res = await buildQuery(cols.join(', '));
        if (!res?.error) return { data: res?.data ?? null, error: null };
        if (!isMissingColumnError(res.error)) return { data: null, error: res.error };
        const missing = extractMissingColumnName(res.error);
        if (!missing || !cols.includes(missing)) return { data: null, error: res.error };
        cols = cols.filter((c) => c !== missing);
      }
      return { data: null, error: null };
    };

    let matchedRow: any = null;
    let matchedViaTreeSlug = false;

    const { data: slugData, error: slugErr } = await runSelectFallback<any>((sel) =>
      supabase
        .from('jottings')
        .select(sel)
        .eq('share_slug', clean)
        .eq('is_public', true)
        .maybeSingle()
    );

    if (!slugErr && slugData) {
      matchedRow = slugData;
    }

    if (!matchedRow) {
      const { data: treeRows } = await runSelectFallback<any[]>((sel) =>
        supabase
          .from('jottings')
          .select(sel)
          .contains('properties', [{ key: TREE_SHARE_SLUG_PROP, value: clean }])
          .eq('is_public', true)
          .limit(200)
      );
      if (Array.isArray(treeRows) && treeRows.length > 0) {
        const mappedTreeRows = treeRows.map(mapRowToJotDocument).filter((d) => !d.isDeleted);
        const activeOrFirst =
          mappedTreeRows.find((d) => d.id === d.treeRootDocId && isTreeShareActive(d, nowMs)) ||
          mappedTreeRows.find((d) => isTreeShareActive(d, nowMs)) ||
          mappedTreeRows[0];
        if (activeOrFirst) {
          matchedRow = treeRows.find((r: any) => r.id === activeOrFirst.id) || treeRows[0];
          matchedViaTreeSlug = true;
        }
      }
    }

    if (!matchedRow && clean.startsWith('tree-')) {
      const { data: scanRows } = await runSelectFallback<any[]>((sel) =>
        supabase
          .from('jottings')
          .select(sel)
          .eq('is_public', true)
          .order('updated_at', { ascending: false })
          .limit(300)
      );
      if (Array.isArray(scanRows)) {
        const mappedScan = scanRows
          .map(mapRowToJotDocument)
          .filter((d) => !d.isDeleted && d.treeShareSlug === clean);
        const activeOrFirst =
          mappedScan.find((d) => d.id === d.treeRootDocId && isTreeShareActive(d, nowMs)) ||
          mappedScan.find((d) => isTreeShareActive(d, nowMs)) ||
          mappedScan[0];
        if (activeOrFirst) {
          matchedRow = scanRows.find((r: any) => r.id === activeOrFirst.id) || scanRows[0];
          matchedViaTreeSlug = true;
        }
      }
    }

    if (!matchedRow) {
      const { data: idData, error: idErr } = await runSelectFallback<any>((sel) =>
        supabase
          .from('jottings')
          .select(sel)
          .eq('id', clean)
          .eq('is_public', true)
          .maybeSingle()
      );
      if (!idErr && idData && idData.is_public) {
        matchedRow = idData;
      }
    }

    if (matchedRow) {
      const mapped = mapRowToJotDocument(matchedRow);
      if (!mapped.isDeleted) {
        const isTreeAccess =
          matchedViaTreeSlug ||
          (Boolean(mapped.treeShareSlug) && mapped.treeShareSlug === clean) ||
          (!mapped.treeShareSlug && mapped.shareScope === 'tree' && mapped.shareSlug !== clean);

        if (isTreeAccess) {
          const treeExpiry = getEffectiveTreeShareExpiry(mapped);
          if (!isShareTimestampActive(treeExpiry, nowMs)) {
            return {
              document: null,
              graphDocuments: [],
              expired: true,
              expiredScope: 'tree',
              expiresAt: treeExpiry,
            };
          }
          let treeDocs: JotDocument[] = [{ ...mapped, shareScope: 'tree' }];
          if (matchedRow.user_id) {
            try {
              const { data: siblingRows } = await runSelectFallback<any[]>((sel) =>
                supabase
                  .from('jottings')
                  .select(sel)
                  .eq('user_id', matchedRow.user_id)
                  .eq('is_public', true)
                  .limit(500)
              );
              if (Array.isArray(siblingRows) && siblingRows.length > 0) {
                const targetTreeSlug = mapped.treeShareSlug || clean;
                const mappedSiblings = siblingRows
                  .map((r: any) => mapRowToJotDocument(r))
                  .filter((d: JotDocument) => {
                    if (!isMarkdownJottingDoc(d) || d.isDeleted || !d.isPublic) return false;
                    const sameWorkspace = mapped.workspaceId
                      ? d.workspaceId === mapped.workspaceId
                      : !d.workspaceId;
                    const sameTree = d.treeShareSlug
                      ? d.treeShareSlug === targetTreeSlug
                      : sameWorkspace;
                    return sameTree && isTreeShareActive(d, nowMs);
                  })
                  .map((d: JotDocument) => ({ ...d, shareScope: 'tree' as const }));
                if (mappedSiblings.length > 0) {
                  treeDocs = mappedSiblings.some((d) => d.id === mapped.id)
                    ? mappedSiblings
                    : [{ ...mapped, shareScope: 'tree' }, ...mappedSiblings];
                }
              }
            } catch {}
          }
          treeDocs = [...treeDocs].sort((a, b) => {
            const ao = typeof a.treeContextOrder === 'number' ? a.treeContextOrder : Number.MAX_SAFE_INTEGER;
            const bo = typeof b.treeContextOrder === 'number' ? b.treeContextOrder : Number.MAX_SAFE_INTEGER;
            return ao - bo;
          });
          const initialDoc = resolveDocFromTree(treeDocs, { ...mapped, shareScope: 'tree' });
          return { document: initialDoc, graphDocuments: treeDocs, expired: false };
        }

        const fileExpiry = getEffectiveFileShareExpiry(mapped);
        if (!isShareTimestampActive(fileExpiry, nowMs)) {
          return {
            document: null,
            graphDocuments: [],
            expired: true,
            expiredScope: 'file',
            expiresAt: fileExpiry,
          };
        }
        return {
          document: { ...mapped, shareScope: 'file' },
          graphDocuments: [{ ...mapped, shareScope: 'file' }],
          expired: false,
        };
      }
    }
  } catch (err) {
    console.warn('Supabase public viewer fetch notice:', err);
  }

  // 3. Owner same-browser fallback ONLY if cache belongs to the currently authenticated user AND doc is shared/owned
  try {
    const currentUser = getCurrentStoredUser();
    const cacheOwner = getActiveVaultCacheOwner();
    if (currentUser?.id && cacheOwner === currentUser.id) {
      const localDocs = getDocsFromLocalStorage().filter((d) => !d.isDeleted);
      const matched = localDocs.find(
        (d) =>
          d.isPublic === true &&
          (d.treeShareSlug === clean || d.shareSlug === clean || d.id === clean)
      );
      if (matched) {
        const isTreeAccess =
          (Boolean(matched.treeShareSlug) && matched.treeShareSlug === clean) ||
          (!matched.treeShareSlug && matched.shareScope === 'tree' && matched.shareSlug !== clean);
        if (isTreeAccess) {
          const treeExpiry = getEffectiveTreeShareExpiry(matched);
          if (!isShareTimestampActive(treeExpiry, nowMs)) {
            return {
              document: null,
              graphDocuments: [],
              expired: true,
              expiredScope: 'tree',
              expiresAt: treeExpiry,
            };
          }
          const targetTreeSlug = matched.treeShareSlug || clean;
          const treeDocs = localDocs
            .filter((d) => {
              if (!isMarkdownJottingDoc(d) || d.isPublic !== true || !isTreeShareActive(d, nowMs)) {
                return false;
              }
              const sameWorkspace = matched.workspaceId
                ? d.workspaceId === matched.workspaceId
                : !d.workspaceId;
              return d.treeShareSlug ? d.treeShareSlug === targetTreeSlug : sameWorkspace;
            })
            .map((d) => ({ ...d, shareScope: 'tree' as const }));
          const rawFullTree = treeDocs.some((d) => d.id === matched.id)
            ? treeDocs
            : [{ ...matched, shareScope: 'tree' as const }, ...treeDocs];
          const fullTree = [...rawFullTree].sort((a, b) => {
            const ao = typeof a.treeContextOrder === 'number' ? a.treeContextOrder : Number.MAX_SAFE_INTEGER;
            const bo = typeof b.treeContextOrder === 'number' ? b.treeContextOrder : Number.MAX_SAFE_INTEGER;
            return ao - bo;
          });
          const initialDoc = resolveDocFromTree(fullTree, { ...matched, shareScope: 'tree' });
          return { document: initialDoc, graphDocuments: fullTree, expired: false };
        }

        const fileExpiry = getEffectiveFileShareExpiry(matched);
        if (!isShareTimestampActive(fileExpiry, nowMs)) {
          return {
            document: null,
            graphDocuments: [],
            expired: true,
            expiredScope: 'file',
            expiresAt: fileExpiry,
          };
        }
        return {
          document: { ...matched, shareScope: 'file' },
          graphDocuments: [{ ...matched, shareScope: 'file' }],
          expired: false,
        };
      }
    }
  } catch {}

  return null;
}

export async function fetchPublicSharedDocument(idOrSlug: string): Promise<JotDocument | null> {
  const result = await fetchPublicSharedDocumentWithGraph(idOrSlug);
  return result?.document || null;
}

export async function cloneSharedDocumentToUserWorkspace(
  targetUser: UnisonUser,
  sourceDoc: JotDocument
): Promise<JotDocument | null> {
  if (!targetUser?.id || !sourceDoc || !canUseCloudStorage(targetUser.id)) return null;
  const syncUserId = resolveSyncUserId(targetUser.id);
  await setActiveVaultCacheOwner(syncUserId);
  const nowIso = new Date().toISOString();

  // Resolve target user's primary workspace (or create one if empty) and link cloned doc ID
  let targetWorkspace: Workspace | null = null;
  try {
    const existingWs = await fetchUserWorkspaces(syncUserId);
    if (existingWs && existingWs.length > 0) {
      targetWorkspace = existingWs[0];
    } else {
      targetWorkspace = {
        id: 'ws-default-my-workspace',
        name: 'My Workspace',
        description: 'Personal UNISON workspace',
        documentIds: [],
        createdAt: nowIso,
        updatedAt: nowIso,
      };
    }
  } catch {
    targetWorkspace = {
      id: 'ws-default-my-workspace',
      name: 'My Workspace',
      description: 'Personal UNISON workspace',
      documentIds: [],
      createdAt: nowIso,
      updatedAt: nowIso,
    };
  }

  const targetWorkspaceId = targetWorkspace.id;
  const clonedDocId = generateSecureId('doc');
  const cleanTitle = (sourceDoc.title || 'Untitled Jotting')
    .replace(/\s+\((?:Copy|Remix)\)$/i, '')
    .trim();

  const clonedBlocks = (sourceDoc.blocks || []).map((block) => ({
    ...JSON.parse(JSON.stringify(block)),
    id: generateSecureId('b'),
  }));

  const clonedNotepads = Array.isArray(sourceDoc.notepads)
    ? sourceDoc.notepads.map((pad) => ({
        ...JSON.parse(JSON.stringify(pad)),
        id: generateSecureId('pad'),
      }))
    : undefined;

  const existingProperties = Array.isArray(sourceDoc.properties)
    ? JSON.parse(JSON.stringify(sourceDoc.properties)).filter(
        (p: any) => p?.key !== 'Remixed From' && p?.key !== 'Original Author'
      )
    : [];

  const remixProperties = [
    ...existingProperties,
    {
      id: generateSecureId('prop'),
      key: 'Remixed From',
      type: 'text' as const,
      value: sourceDoc.title || sourceDoc.id,
    },
    ...(sourceDoc.author
      ? [
          {
            id: generateSecureId('prop'),
            key: 'Original Author',
            type: 'text' as const,
            value: sourceDoc.author,
          },
        ]
      : []),
  ];

  const clonedDoc: JotDocument = {
    ...JSON.parse(JSON.stringify(sourceDoc)),
    id: clonedDocId,
    revision: undefined,
    title: `${cleanTitle} (Remix)`,
    author: targetUser.name || targetUser.email?.split('@')[0] || 'Workspace Member',
    workspaceId: targetWorkspaceId,
    properties: remixProperties,
    blocks: clonedBlocks,
    notepads: clonedNotepads,
    isPublic: false,
    shareSlug: undefined,
    shareScope: undefined,
    shareExpiresAt: undefined,
    fileShareExpiresAt: undefined,
    treeShareSlug: undefined,
    treeShareExpiresAt: undefined,
    treeRootDocId: undefined,
    createdAt: nowIso,
    updatedAt: nowIso,
    updatedBy: CLIENT_INSTANCE_ID,
  };

  // Update target workspace documentIds & persist both doc and workspace
  const updatedWorkspace: Workspace = {
    ...targetWorkspace,
    documentIds: Array.from(new Set([clonedDoc.id, ...(targetWorkspace.documentIds || [])])),
    updatedAt: nowIso,
  };

  try {
    const existingLocal = getDocsFromLocalStorage();
    const updatedLocal = [clonedDoc, ...existingLocal.filter((d) => d.id !== clonedDoc.id)];
    saveDocsToLocalStorage(updatedLocal);
  } catch {}

  await saveUserWorkspace(syncUserId, updatedWorkspace);
  await saveUserNotebook(syncUserId, clonedDoc);
  return clonedDoc;
}

export function subscribeToDocumentViewerPresence(
  docId: string,
  viewerUser: UnisonUser,
  options: {
    authorName?: string;
    onViewersChange: (viewers: DocumentViewerPresence[]) => void;
  }
) {
  if (!docId || !viewerUser?.id) {
    return { unsubscribe: () => {} };
  }

  const displayName =
    viewerUser.name?.trim() ||
    viewerUser.email?.split('@')[0] ||
    'Reader';

  const selfPresence: DocumentViewerPresence = {
    id: viewerUser.id,
    name: displayName,
    avatarUrl: viewerUser.avatarUrl,
    joinedAt: new Date().toISOString(),
    isAuthor: Boolean(
      options.authorName &&
        displayName.toLowerCase() === options.authorName.trim().toLowerCase()
    ),
  };

  // Seed with current viewer immediately so the left viewer stack renders right away
  options.onViewersChange([selfPresence]);

  let channel: ReturnType<typeof supabase.channel> | null = null;
  let subscribed = false;
  let unsubscribed = false;

  // Enrich missing avatarUrl from profiles / unison_users if not present on JWT metadata
  if (!selfPresence.avatarUrl) {
    Promise.all([
      fetchUserProfile(viewerUser.id).catch(() => null),
      fetchUnisonUser(viewerUser.id).catch(() => null),
    ])
      .then(([prof, uUser]) => {
        if (unsubscribed) return;
        const resolvedAvatar = prof?.avatar_url || uUser?.avatarUrl;
        if (resolvedAvatar) {
          selfPresence.avatarUrl = resolvedAvatar;
          if (subscribed && channel && typeof (channel as any).track === 'function') {
            (channel as any).track(selfPresence).catch?.(() => {});
          } else {
            options.onViewersChange([{ ...selfPresence }]);
          }
        }
      })
      .catch(() => {});
  }

  try {
    channel = supabase.channel(`doc-viewers-${docId}`, {
      config: {
        presence: {
          key: viewerUser.id,
        },
      },
    });

    const emitSyncedViewers = () => {
      if (!channel || typeof (channel as any).presenceState !== 'function') {
        options.onViewersChange([selfPresence]);
        return;
      }
      const state = (channel as any).presenceState() as Record<string, any[]>;
      const byId = new Map<string, DocumentViewerPresence>();

      Object.entries(state || {}).forEach(([presenceKey, entries]) => {
        const list = Array.isArray(entries) ? entries : [];
        const latest = list[list.length - 1] || {};
        const uid = String(latest.id || presenceKey || '').trim();
        if (!uid) return;
        byId.set(uid, {
          id: uid,
          name: String(latest.name || 'Reader'),
          avatarUrl: typeof latest.avatarUrl === 'string' && latest.avatarUrl ? latest.avatarUrl : undefined,
          joinedAt: String(latest.joinedAt || new Date().toISOString()),
          isAuthor: Boolean(latest.isAuthor),
        });
      });

      if (!byId.has(selfPresence.id)) {
        byId.set(selfPresence.id, selfPresence);
      }

      const sorted = Array.from(byId.values()).sort((a, b) => {
        if (a.id === viewerUser.id) return -1;
        if (b.id === viewerUser.id) return 1;
        return a.joinedAt.localeCompare(b.joinedAt);
      });

      options.onViewersChange(sorted);
    };

    channel
      .on('presence', { event: 'sync' }, emitSyncedViewers)
      .on('presence', { event: 'join' }, emitSyncedViewers)
      .on('presence', { event: 'leave' }, emitSyncedViewers)
      .subscribe(async (status: string) => {
        if (status === 'SUBSCRIBED' && channel && typeof (channel as any).track === 'function') {
          subscribed = true;
          try {
            await (channel as any).track(selfPresence);
          } catch {}
        }
      });

    return {
      unsubscribe: () => {
        unsubscribed = true;
        try {
          if (channel && typeof (channel as any).untrack === 'function') {
            (channel as any).untrack().catch?.(() => {});
          }
        } catch {}
        try {
          if (channel) supabase.removeChannel(channel);
        } catch {}
      },
    };
  } catch {
    return { unsubscribe: () => {} };
  }
}

export function subscribeToPublicDocument(
  docId: string,
  onRemoteUpdate: (doc: JotDocument) => void
) {
  if (!docId) return { unsubscribe: () => {} };
  try {
    return supabase
      .channel(`public-viewer-${docId}`)
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'jottings',
          filter: `id=eq.${docId}`,
        },
        (payload: any) => {
          if (payload?.new) {
            onRemoteUpdate(mapRowToJotDocument(payload.new));
          }
        }
      )
      .subscribe();
  } catch {
    return { unsubscribe: () => {} };
  }
}

// ============================================================================
// Multi-Tenant SaaS Helpers: Profiles, Team Members & Usage Analytics
// ============================================================================

export interface SaasProfile {
  id: string;
  email: string;
  full_name: string;
  avatar_url?: string;
  plan_tier: PlanTier;
  monthly_item_limit: number;
  updated_at?: string;
}

export interface WorkspaceMember {
  id: string;
  workspace_id: string;
  invited_email: string;
  role: 'owner' | 'admin' | 'editor' | 'viewer';
  status: 'pending' | 'active';
  created_at: string;
}

export interface UsageSummaryData {
  planTier: PlanTier;
  isDeveloper?: boolean;
  userPoolSharePct?: number;
  monthlyLimit: number | null;
  documentsCount: number;
  workspacesCount: number;
  aiRunsThisMonth: number;
  codeRunsThisMonth: number;
  teamMembersCount: number;
  storageUsedBytes?: number;
  storageLimitBytes?: number;
  storageUsedPct?: number;
  events: Array<{
    id: string;
    action_type: string;
    workspace_id?: string;
    resource_id?: string;
    created_at: string;
  }>;
}

export interface ServerAuthCapabilities {
  authenticated: boolean;
  email: string | null;
  userId: string | null;
  cloudPlan: PlanTier;
  isDeveloper: boolean;
  isAdmin: boolean;
  isProGranted: boolean;
}

const EMPTY_CAPABILITIES: ServerAuthCapabilities = {
  authenticated: false,
  email: null,
  userId: null,
  cloudPlan: 'free',
  isDeveloper: false,
  isAdmin: false,
  isProGranted: false,
};

let serverAuthCapabilities: ServerAuthCapabilities = { ...EMPTY_CAPABILITIES };
let inFlightCapabilitiesKey: string | null = null;
let inFlightCapabilitiesPromise: Promise<ServerAuthCapabilities> | null = null;

function dispatchCapabilitiesUpdated(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent('jottinglabs:capabilities-updated', {
        detail: serverAuthCapabilities,
      })
    );
  }
}

export function getServerAuthCapabilities(): ServerAuthCapabilities {
  return { ...serverAuthCapabilities };
}

export function clearServerAuthCapabilities(): void {
  const changed =
    serverAuthCapabilities.authenticated ||
    serverAuthCapabilities.isDeveloper ||
    serverAuthCapabilities.isAdmin ||
    serverAuthCapabilities.isProGranted;
  serverAuthCapabilities = { ...EMPTY_CAPABILITIES };
  inFlightCapabilitiesKey = null;
  inFlightCapabilitiesPromise = null;
  if (changed) {
    dispatchCapabilitiesUpdated();
  }
}

export async function syncServerAuthCapabilities(
  accessToken?: string | null,
  expectedEmail?: string | null
): Promise<ServerAuthCapabilities> {
  const normalizedToken = String(accessToken || '').trim();
  const normalizedExpectedEmail = expectedEmail ? expectedEmail.trim().toLowerCase() : null;
  if (!normalizedToken) {
    clearServerAuthCapabilities();
    return { ...EMPTY_CAPABILITIES };
  }

  const reqKey = `${normalizedToken}:${normalizedExpectedEmail || ''}`;
  if (inFlightCapabilitiesKey === reqKey && inFlightCapabilitiesPromise) {
    return inFlightCapabilitiesPromise;
  }

  inFlightCapabilitiesKey = reqKey;
  inFlightCapabilitiesPromise = (async () => {
    try {
      const res = await fetch('/api/auth/capabilities', {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          Authorization: `Bearer ${normalizedToken}`,
        },
        credentials: 'same-origin',
      });
      if (!res.ok) {
        if (inFlightCapabilitiesKey !== reqKey) return { ...EMPTY_CAPABILITIES };
        serverAuthCapabilities = { ...EMPTY_CAPABILITIES };
        dispatchCapabilitiesUpdated();
        return { ...EMPTY_CAPABILITIES };
      }
      const data = await res.json();
      if (inFlightCapabilitiesKey !== reqKey) return { ...EMPTY_CAPABILITIES };
      const verifiedEmail = data?.email ? String(data.email).trim().toLowerCase() : null;
      const emailMatches =
        !normalizedExpectedEmail || !verifiedEmail || verifiedEmail === normalizedExpectedEmail;
      serverAuthCapabilities =
        data?.authenticated && verifiedEmail && emailMatches
          ? {
              authenticated: true,
              email: verifiedEmail,
              userId: typeof data.userId === 'string' ? data.userId : null,
              cloudPlan: ['pro','team','developer'].includes(data.cloudPlan) ? data.cloudPlan : 'free',
              isDeveloper: Boolean(data.isDeveloper),
              isAdmin: Boolean(data.isAdmin),
              isProGranted: Boolean(data.isProGranted),
            }
          : { ...EMPTY_CAPABILITIES };
      dispatchCapabilitiesUpdated();
      return { ...serverAuthCapabilities };
    } catch {
      if (inFlightCapabilitiesKey === reqKey) { serverAuthCapabilities = { ...EMPTY_CAPABILITIES }; dispatchCapabilitiesUpdated(); }
      return { ...EMPTY_CAPABILITIES };
    } finally {
      if (inFlightCapabilitiesKey === reqKey) {
        inFlightCapabilitiesKey = null;
        inFlightCapabilitiesPromise = null;
      }
    }
  })();

  return inFlightCapabilitiesPromise;
}

export const SUPABASE_TOTAL_QUOTA_BYTES = 500 * 1024 * 1024; // 500 MB Supabase Free DB ceiling
export const USER_POOL_SHARE_PCT = 60; // 60% (300 MB) shared pool for all regular users

export function isDeveloperAccount(email?: string | null): boolean {
  if (!email) return false;
  const normalized = email.trim().toLowerCase();
  if (!serverAuthCapabilities.authenticated || !serverAuthCapabilities.email) {
    return false;
  }
  return serverAuthCapabilities.email === normalized && serverAuthCapabilities.isDeveloper;
}

export function isProGrantedAccount(email?: string | null): boolean {
  if (!email) return false;
  const normalized = email.trim().toLowerCase();
  if (!serverAuthCapabilities.authenticated || !serverAuthCapabilities.email) {
    return false;
  }
  return serverAuthCapabilities.email === normalized && serverAuthCapabilities.isProGranted;
}

export function getPlanStorageLimitBytes(
  planTier: PlanTier | string,
  userEmail?: string | null
): number {
  // Exclusive Max Space ONLY for the Developer account (full 500 MB Supabase ceiling)
  if (isDeveloperAccount(userEmail)) {
    return SUPABASE_TOTAL_QUOTA_BYTES;
  }
  // Specific per-user caps bounded within the 60% shared user storage pool (300 MB collective)
  if (planTier === 'team') return 30 * 1024 * 1024; // 30 MB per Team user
  if (planTier === 'pro' || isProGrantedAccount(userEmail)) return 15 * 1024 * 1024; // 15 MB per Pro user
  return 0; // Free accounts have no cloud allocation
}

export function formatBytesCompact(bytes: number): string {
  const safe = Math.max(0, Number.isFinite(bytes) ? bytes : 0);
  if (safe < 1024) return `${safe} B`;
  const kb = safe / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb.toFixed(2)} MB`;
  return `${(mb / 1024).toFixed(2)} GB`;
}

export async function fetchUserProfile(userId: string): Promise<SaasProfile | null> {
  if (!isSupabaseConfigured || !userId) return null;
  try {
    const { data, error } = await supabase
      .from('profiles')
      .select('id, email, full_name, avatar_url, plan_tier, monthly_item_limit, updated_at')
      .eq('id', userId)
      .maybeSingle();
    if (!error && data) {
      return data as SaasProfile;
    }
  } catch {}
  return null;
}

export async function updateUserProfile(
  userId: string,
  updates: { full_name?: string; avatar_url?: string }
): Promise<boolean> {
  if (!isSupabaseConfigured || !userId) return false;
  try {
    const safeUpdates: { full_name?: string; avatar_url?: string } = {};
    if (typeof updates.full_name === 'string') {
      safeUpdates.full_name = updates.full_name.trim().slice(0, 120);
    }
    if (typeof updates.avatar_url === 'string') {
      const trimmedAvatar = updates.avatar_url.trim();
      if (!trimmedAvatar) {
        safeUpdates.avatar_url = '';
      } else {
        try {
          const parsed = new URL(trimmedAvatar);
          if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
            safeUpdates.avatar_url = trimmedAvatar.slice(0, 1024);
          }
        } catch {}
      }
    }

    await supabase.auth.updateUser({
      data: {
        ...(safeUpdates.full_name !== undefined ? { full_name: safeUpdates.full_name } : {}),
        ...(safeUpdates.avatar_url !== undefined ? { avatar_url: safeUpdates.avatar_url } : {}),
      },
    });
    const { error } = await supabase
      .from('profiles')
      .upsert(
        {
          id: userId,
          ...safeUpdates,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'id' }
      );
    return !error;
  } catch {
    return false;
  }
}

export async function fetchWorkspaceMembers(workspaceId: string): Promise<WorkspaceMember[]> {
  if (!workspaceId || !canUseCloudStorage(resolveSyncUserId())) return [];
  try {
    const headers = await getSupabaseAuthHeaders();
    const res = await fetch(`/api/workspaces/${encodeURIComponent(workspaceId)}/members`, {
      headers,
    });
    if (res.ok) {
      const json = await res.json();
      if (Array.isArray(json.members)) return json.members;
    }
  } catch {}

  if (!isSupabaseConfigured) return [];
  try {
    const { data, error } = await supabase
      .from('workspace_members')
      .select('id, workspace_id, invited_email, role, status, created_at')
      .eq('workspace_id', workspaceId)
      .order('created_at', { ascending: false });
    if (!error && Array.isArray(data)) return data as WorkspaceMember[];
  } catch {}
  return [];
}

export async function inviteWorkspaceMember(
  workspaceId: string,
  invitedEmail: string,
  role: 'admin' | 'editor' | 'viewer'
): Promise<{ member?: WorkspaceMember; error?: string }> {
  try {
    const headers = await getSupabaseAuthHeaders();
    const res = await fetch(`/api/workspaces/${encodeURIComponent(workspaceId)}/members`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify({ email: invitedEmail, role }),
    });
    const json = await res.json();
    if (!res.ok) {
      return { error: json.error || 'Failed to invite member' };
    }
    return { member: json.member };
  } catch (err: any) {
    return { error: err?.message || 'Failed to invite member' };
  }
}

export async function updateWorkspaceMemberRole(
  workspaceId: string,
  memberId: string,
  role: 'admin' | 'editor' | 'viewer'
): Promise<boolean> {
  try {
    const headers = await getSupabaseAuthHeaders();
    const res = await fetch(
      `/api/workspaces/${encodeURIComponent(workspaceId)}/members/${encodeURIComponent(memberId)}`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({ role }),
      }
    );
    return res.ok;
  } catch {
    return false;
  }
}

export async function removeWorkspaceMember(workspaceId: string, memberId: string): Promise<boolean> {
  try {
    const headers = await getSupabaseAuthHeaders();
    const res = await fetch(
      `/api/workspaces/${encodeURIComponent(workspaceId)}/members/${encodeURIComponent(memberId)}`,
      {
        method: 'DELETE',
        headers,
      }
    );
    return res.ok;
  } catch {
    return false;
  }
}

export async function fetchUsageSummary(): Promise<UsageSummaryData | null> {
  if (!canUseCloudStorage(resolveSyncUserId())) return null;
  try {
    const headers = await getSupabaseAuthHeaders();
    const res = await fetch('/api/usage/summary', { headers });
    if (res.ok) {
      return (await res.json()) as UsageSummaryData;
    }
  } catch {}
  return null;
}

export async function recordUsageEvent(
  userId: string,
  actionType: string,
  workspaceId?: string,
  resourceId?: string
): Promise<void> {
  if (!isSupabaseConfigured || !canUseCloudStorage(userId)) return;
  try {
    await supabase.from('usage_events').insert({
      user_id: userId,
      action_type: actionType,
      workspace_id: workspaceId || null,
      resource_id: resourceId || null,
    });
  } catch {}
}

// ============================================================================
// UNISON Legal Verification, GDPR Consent & Erasure Helpers
// ============================================================================
export const LEGAL_DOC_VERSION = '2026.1';
export const PENDING_LEGAL_STORAGE_KEY = 'unison_pending_legal_consent_v1';
export const SITE_SETTINGS_STORAGE_KEY = 'unison_site_settings_v1';
export const REMEMBERED_LOGIN_STORAGE_KEY = 'jottings_remembered_login_v1';
export const USER_LEGAL_CACHE_STORAGE_KEY = 'unison_legal_accepted_by_uid_v1';

export interface RememberedLoginProfile {
  email: string;
  name?: string;
  avatarUrl?: string;
  userId?: string;
  provider?: string;
  lastSignedInAt?: string;
  legalAcceptedVersion?: string;
  legalAcceptedAt?: string;
  marketingConsent?: boolean;
}

export interface UserLegalCacheEntry {
  version: string;
  termsAcceptedAt: string;
  privacyAcceptedAt?: string;
  marketingConsent?: boolean;
}

export function getRememberedLoginProfile(): RememberedLoginProfile | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const raw = window.localStorage.getItem(REMEMBERED_LOGIN_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed.email !== 'string' || !parsed.email.includes('@')) return null;
    return parsed as RememberedLoginProfile;
  } catch {
    return null;
  }
}

export function saveRememberedLoginProfile(profile: Partial<RememberedLoginProfile> & { email: string }): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    const cleanEmail = profile.email.trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes('@')) return;
    const prev = getRememberedLoginProfile();
    const isSameEmail = prev?.email?.toLowerCase() === cleanEmail;
    const next: RememberedLoginProfile = {
      ...(isSameEmail ? prev : {}),
      ...profile,
      email: cleanEmail,
      lastSignedInAt: profile.lastSignedInAt || new Date().toISOString(),
    };
    window.localStorage.setItem(REMEMBERED_LOGIN_STORAGE_KEY, JSON.stringify(next));
  } catch {}
}

export function clearRememberedLoginProfile(): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.removeItem(REMEMBERED_LOGIN_STORAGE_KEY);
    }
  } catch {}
}

export function getUserLegalCache(userId?: string | null): UserLegalCacheEntry | null {
  try {
    if (!userId || typeof window === 'undefined' || !window.localStorage) return null;
    const raw = window.localStorage.getItem(USER_LEGAL_CACHE_STORAGE_KEY);
    if (!raw) return null;
    const map = JSON.parse(raw);
    const entry = map?.[userId];
    if (entry && entry.termsAcceptedAt) return entry as UserLegalCacheEntry;
    return null;
  } catch {
    return null;
  }
}

export function saveUserLegalCache(userId: string, entry: UserLegalCacheEntry): void {
  try {
    if (!userId || typeof window === 'undefined' || !window.localStorage) return;
    const raw = window.localStorage.getItem(USER_LEGAL_CACHE_STORAGE_KEY);
    const map = raw ? JSON.parse(raw) : {};
    map[userId] = { ...(map[userId] || {}), ...entry };
    window.localStorage.setItem(USER_LEGAL_CACHE_STORAGE_KEY, JSON.stringify(map));
  } catch {}
}

export interface CookieConsentPreferences {
  essential: true;
  preferences: boolean;
  diagnostics: boolean;
  reducedMotion?: boolean;
  version?: string;
  updatedAt?: string | null;
}

export interface LegalConsentLogEntry {
  id: string;
  document_code: string;
  document_version: string;
  action: string;
  metadata?: Record<string, any>;
  created_at: string;
}

export interface LegalVerificationStatus {
  termsAcceptedAt: string | null;
  termsVersion: string;
  privacyAcceptedAt: string | null;
  dpaAcceptedAt: string | null;
  cookieConsent: CookieConsentPreferences;
  marketingConsent: boolean;
  marketingConsentUpdatedAt: string | null;
  logs: LegalConsentLogEntry[];
}

export function getLocalCookieConsent(): CookieConsentPreferences {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return { essential: true, preferences: true, diagnostics: false, version: LEGAL_DOC_VERSION };
    }
    const raw = window.localStorage.getItem(SITE_SETTINGS_STORAGE_KEY);
    if (!raw) {
      return { essential: true, preferences: true, diagnostics: false, version: LEGAL_DOC_VERSION };
    }
    const parsed = JSON.parse(raw);
    return {
      essential: true,
      preferences: parsed.preferences !== false,
      diagnostics: Boolean(parsed.diagnostics),
      reducedMotion: Boolean(parsed.reducedMotion),
      version: LEGAL_DOC_VERSION,
      updatedAt: parsed.consentSavedAt || null,
    };
  } catch {
    return { essential: true, preferences: true, diagnostics: false, version: LEGAL_DOC_VERSION };
  }
}

export function saveLocalCookieConsent(prefs: Partial<CookieConsentPreferences>): CookieConsentPreferences {
  const next: CookieConsentPreferences & { consentSavedAt: string } = {
    essential: true,
    preferences: prefs.preferences !== false,
    diagnostics: Boolean(prefs.diagnostics),
    reducedMotion: Boolean(prefs.reducedMotion),
    version: LEGAL_DOC_VERSION,
    consentSavedAt: new Date().toISOString(),
  };
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(SITE_SETTINGS_STORAGE_KEY, JSON.stringify(next));
    }
  } catch {}
  return next;
}

export function savePendingLegalConsent(payload: {
  termsAccepted?: boolean;
  privacyAccepted?: boolean;
  marketingConsent?: boolean;
}) {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(
        PENDING_LEGAL_STORAGE_KEY,
        JSON.stringify({
          ...payload,
          cookieConsent: getLocalCookieConsent(),
          queuedAt: new Date().toISOString(),
        })
      );
    }
  } catch {}
}

export async function fetchLegalStatus(): Promise<LegalVerificationStatus | null> {
  try {
    await ensureSupabaseInitialized();
    const [{ data: sessionData }, headers] = await Promise.all([
      supabase.auth.getSession(),
      getSupabaseAuthHeaders(),
    ]);
    const sessionUser = sessionData?.session?.user;
    const userId = sessionUser?.id || '';
    const userMeta = (sessionUser?.user_metadata || {}) as Record<string, any>;
    const localCache = getUserLegalCache(userId);

    let serverStatus: LegalVerificationStatus | null = null;
    if (headers.Authorization) {
      try {
        const res = await fetch('/api/legal/status', { headers });
        if (res.ok) {
          serverStatus = (await res.json()) as LegalVerificationStatus;
        }
      } catch {}
    }

    const metaAcceptedAt =
      userMeta.terms_accepted_at ||
      userMeta.legal_accepted_at ||
      (userMeta.legal_accepted_version === LEGAL_DOC_VERSION ? new Date().toISOString() : null);

    const resolvedTermsAt =
      serverStatus?.termsAcceptedAt ||
      (metaAcceptedAt ? String(metaAcceptedAt) : null) ||
      localCache?.termsAcceptedAt ||
      null;

    const resolvedPrivacyAt =
      serverStatus?.privacyAcceptedAt ||
      (userMeta.privacy_accepted_at ? String(userMeta.privacy_accepted_at) : null) ||
      localCache?.privacyAcceptedAt ||
      resolvedTermsAt;

    const resolvedMarketing =
      typeof serverStatus?.marketingConsent === 'boolean' && serverStatus.marketingConsentUpdatedAt
        ? serverStatus.marketingConsent
        : typeof userMeta.marketing_consent === 'boolean'
        ? userMeta.marketing_consent
        : Boolean(localCache?.marketingConsent);

    if (userId && resolvedTermsAt) {
      saveUserLegalCache(userId, {
        version: serverStatus?.termsVersion || LEGAL_DOC_VERSION,
        termsAcceptedAt: resolvedTermsAt,
        privacyAcceptedAt: resolvedPrivacyAt || resolvedTermsAt,
        marketingConsent: resolvedMarketing,
      });

      const remembered = getRememberedLoginProfile();
      if (remembered && sessionUser?.email && remembered.email.toLowerCase() === sessionUser.email.toLowerCase()) {
        saveRememberedLoginProfile({
          email: remembered.email,
          legalAcceptedVersion: serverStatus?.termsVersion || LEGAL_DOC_VERSION,
          legalAcceptedAt: resolvedTermsAt,
          marketingConsent: resolvedMarketing,
        });
      }

      // Silently backfill backend if only auth metadata / local cache had the acceptance
      if (!serverStatus?.termsAcceptedAt && headers.Authorization) {
        fetch('/api/legal/consent', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...headers },
          body: JSON.stringify({
            termsAccepted: true,
            privacyAccepted: true,
            marketingConsent: resolvedMarketing,
            cookieConsent: getLocalCookieConsent(),
            documentCode: '01-02',
            action: 'METADATA_LEGAL_SYNC',
          }),
        }).catch(() => {});
      }
    }

    if (serverStatus) {
      return {
        ...serverStatus,
        termsAcceptedAt: resolvedTermsAt,
        privacyAcceptedAt: resolvedPrivacyAt,
        marketingConsent: resolvedMarketing,
      };
    }

    if (userId) {
      return {
        termsAcceptedAt: resolvedTermsAt,
        termsVersion: LEGAL_DOC_VERSION,
        privacyAcceptedAt: resolvedPrivacyAt,
        dpaAcceptedAt: null,
        cookieConsent: getLocalCookieConsent(),
        marketingConsent: resolvedMarketing,
        marketingConsentUpdatedAt: null,
        logs: [],
      };
    }
  } catch {}
  return null;
}

export async function recordLegalConsent(payload: {
  termsAccepted?: boolean;
  privacyAccepted?: boolean;
  dpaAccepted?: boolean;
  cookieConsent?: Partial<CookieConsentPreferences>;
  marketingConsent?: boolean;
  documentCode?: string;
  action?: string;
}): Promise<{ verified: boolean; legalStatus?: Partial<LegalVerificationStatus> } | null> {
  const nowIso = new Date().toISOString();
  try {
    await ensureSupabaseInitialized();
    if (payload.cookieConsent) {
      saveLocalCookieConsent(payload.cookieConsent);
    }

    const { data: sessionData } = await supabase.auth.getSession();
    const sessionUser = sessionData?.session?.user;

    // 1. Always persist legal acceptance to local per-user cache & Supabase Auth user_metadata
    if (sessionUser?.id && (payload.termsAccepted || payload.privacyAccepted)) {
      saveUserLegalCache(sessionUser.id, {
        version: LEGAL_DOC_VERSION,
        termsAcceptedAt: nowIso,
        privacyAcceptedAt: nowIso,
        marketingConsent: payload.marketingConsent,
      });

      const remembered = getRememberedLoginProfile();
      if (remembered && sessionUser.email && remembered.email.toLowerCase() === sessionUser.email.toLowerCase()) {
        saveRememberedLoginProfile({
          email: remembered.email,
          legalAcceptedVersion: LEGAL_DOC_VERSION,
          legalAcceptedAt: nowIso,
          marketingConsent: payload.marketingConsent,
        });
      }

      try {
        await supabase.auth.updateUser({
          data: {
            legal_accepted_version: LEGAL_DOC_VERSION,
            legal_accepted_at: nowIso,
            ...(payload.termsAccepted ? { terms_accepted_at: nowIso } : {}),
            ...(payload.privacyAccepted ? { privacy_accepted_at: nowIso } : {}),
            ...(typeof payload.marketingConsent === 'boolean'
              ? { marketing_consent: payload.marketingConsent }
              : {}),
          },
        });
      } catch {}
    }

    const headers = await getSupabaseAuthHeaders();
    if (!headers.Authorization) {
      return sessionUser?.id ? { verified: Boolean(payload.termsAccepted) } : null;
    }

    const res = await fetch('/api/legal/consent', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify(payload),
    });
    if (res.ok) {
      return await res.json();
    }
    if (sessionUser?.id && payload.termsAccepted) {
      return {
        verified: true,
        legalStatus: {
          termsAcceptedAt: nowIso,
          termsVersion: LEGAL_DOC_VERSION,
          privacyAcceptedAt: nowIso,
          marketingConsent: Boolean(payload.marketingConsent),
        },
      };
    }
  } catch {}
  return null;
}

export async function flushPendingLegalConsent(): Promise<void> {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    const raw = window.localStorage.getItem(PENDING_LEGAL_STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw);
    const result = await recordLegalConsent({
      termsAccepted: Boolean(parsed.termsAccepted),
      privacyAccepted: Boolean(parsed.privacyAccepted),
      ...(typeof parsed.marketingConsent === 'boolean'
        ? { marketingConsent: parsed.marketingConsent }
        : {}),
      cookieConsent: parsed.cookieConsent || getLocalCookieConsent(),
      documentCode: '01-02',
      action: 'LOGIN_LEGAL_VERIFICATION',
    });
    if (result?.verified) {
      window.localStorage.removeItem(PENDING_LEGAL_STORAGE_KEY);
    }
  } catch {}
}

export async function exportPersonalDataBundle(): Promise<boolean> {
  try {
    await ensureSupabaseInitialized();
    const headers = await getSupabaseAuthHeaders();
    const res = await fetch('/api/legal/export-data', { headers });
    if (!res.ok) return false;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `unison-gdpr-data-export-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    return true;
  } catch {
    return false;
  }
}

export async function deleteAccountAndData(
  confirmEmail: string,
  confirmationPhrase: string
): Promise<{ deleted: boolean; error?: string }> {
  try {
    await ensureSupabaseInitialized();
    const headers = await getSupabaseAuthHeaders();
    const res = await fetch('/api/legal/account', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify({ confirmEmail, confirmationPhrase }),
    });
    const json = await res.json();
    if (!res.ok || json.deleted !== true || json.authUserDeleted !== true) {
      return { deleted: false, error: json.error || 'Account deletion failed.' };
    }
    try {
      await signOut();
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.clear();
      }
    } catch {}
    return { deleted: true };
  } catch (err: any) {
    return { deleted: false, error: err?.message || 'Account deletion failed.' };
  }
}


