import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  isPlaceholderSupabaseKey,
  normalizeSupabaseUrl,
  validateSupabaseUrl,
} from '../utils/supabaseConfigValidation';
import {
  SUPABASE_URL_KEY,
  SUPABASE_ANON_KEY_KEY,
  getSupabaseConfig,
  setSupabaseConfig,
  getSupabaseConfigIssue,
  clearLastCloudSyncIssue,
  ensureSupabaseInitialized,
  isSupabaseConfigured,
} from '../lib/supabase';

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
}

describe('supabaseConfigValidation & resilient client initialization', () => {
  beforeEach(() => {
    const storage = createMemoryStorage();
    vi.stubGlobal('window', {
      localStorage: storage,
      dispatchEvent: vi.fn(),
      location: { origin: 'https://app.test.local' },
    });
    vi.stubGlobal('localStorage', storage);
    clearLastCloudSyncIssue();
    setSupabaseConfig('', '');
  });

  it('normalizes and accepts valid HTTP and HTTPS Supabase URLs', () => {
    expect(normalizeSupabaseUrl('  "https://abcxyz.supabase.co///"  ')).toBe(
      'https://abcxyz.supabase.co'
    );

    const httpsRes = validateSupabaseUrl(" 'https://abcxyz.supabase.co/' ");
    expect(httpsRes.valid).toBe(true);
    expect(httpsRes.normalizedUrl).toBe('https://abcxyz.supabase.co');

    const localRes = validateSupabaseUrl('http://localhost:54321/');
    expect(localRes.valid).toBe(true);
    expect(localRes.normalizedUrl).toBe('http://localhost:54321');
  });

  it('rejects malformed URLs, non-HTTP protocols, and template placeholders', () => {
    const invalidInputs = [
      'abcxyz.supabase.co', // missing protocol
      'ftp://abcxyz.supabase.co',
      'javascript:alert(1)',
      'https://your-project.supabase.co',
      'https://placeholder.supabase.co',
      'sb_publishable_not_a_url',
      'undefined',
      'null',
      'https://invalidhost',
    ];

    for (const candidate of invalidInputs) {
      const res = validateSupabaseUrl(candidate);
      expect(res.valid, `Expected "${candidate}" to be invalid`).toBe(false);
      expect(res.wasProvided).toBe(true);
      expect(res.normalizedUrl).toBe('');
      expect(res.reason).toBeTruthy();
    }

    const emptyRes = validateSupabaseUrl('   ');
    expect(emptyRes.valid).toBe(false);
    expect(emptyRes.wasProvided).toBe(false);
  });

  it('detects empty and placeholder Supabase keys', () => {
    expect(isPlaceholderSupabaseKey('')).toBe(true);
    expect(isPlaceholderSupabaseKey('your-supabase-publishable-key')).toBe(true);
    expect(isPlaceholderSupabaseKey('your-supabase-secret-service-role-key')).toBe(true);
    expect(isPlaceholderSupabaseKey('undefined')).toBe(true);
    expect(isPlaceholderSupabaseKey('eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.valid')).toBe(false);
  });

  it('never throws when setSupabaseConfig receives an invalid URL and falls back to offline mode with notice', () => {
    expect(() => setSupabaseConfig('not-a-valid-url', 'public-anon-key')).not.toThrow();
    expect(isSupabaseConfigured).toBe(false);
    expect(window.localStorage.getItem(SUPABASE_URL_KEY)).toBeNull();
    const issue = getSupabaseConfigIssue();
    expect(issue?.kind).toBe('invalid_config');
    expect(issue?.message).toContain('HTTP or HTTPS');
  });

  it('auto-cleans corrupted localStorage URL values in getSupabaseConfig', () => {
    window.localStorage.setItem(SUPABASE_URL_KEY, 'corrupted-supabase-url');
    window.localStorage.setItem(SUPABASE_ANON_KEY_KEY, 'valid-anon-key');

    const cfg = getSupabaseConfig();
    expect(cfg.url).toBe('');
    expect(cfg.invalidUrlReason).toBeTruthy();
    expect(window.localStorage.getItem(SUPABASE_URL_KEY)).toBeNull();
  });

  it('clears invalid_config issue once a valid Supabase URL and key are configured', () => {
    setSupabaseConfig('https://your-project.supabase.co', 'public-anon-key');
    expect(getSupabaseConfigIssue()?.kind).toBe('invalid_config');

    setSupabaseConfig('https://validref.supabase.co/', 'valid-publishable-key');
    expect(isSupabaseConfigured).toBe(true);
    expect(getSupabaseConfigIssue()).toBeNull();
    expect(window.localStorage.getItem(SUPABASE_URL_KEY)).toBe('https://validref.supabase.co');
  });

  it('handles invalid server /api/supabase-config payload gracefully in ensureSupabaseInitialized', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        url: '',
        publishableKey: '',
        configured: false,
        configIssue: 'Supabase URL must be a valid HTTP or HTTPS URL.',
      }),
    });
    vi.stubGlobal('fetch', fetchMock);

    const ready = await ensureSupabaseInitialized(true);
    expect(ready).toBe(false);
    expect(isSupabaseConfigured).toBe(false);
    expect(getSupabaseConfigIssue()?.kind).toBe('invalid_config');
    expect(getSupabaseConfigIssue()?.message).toContain('HTTP or HTTPS');
  });
});
