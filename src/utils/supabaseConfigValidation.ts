export interface SupabaseUrlValidationResult {
  valid: boolean;
  normalizedUrl: string;
  wasProvided: boolean;
  reason?: string;
}

const LITERAL_EMPTY_VALUES = new Set(['undefined', 'null', 'none', 'nil', 'false', 'true', 'n/a']);

const PLACEHOLDER_URL_PATTERNS: RegExp[] = [
  /^https?:\/\/your[-_]?project(?:[-_]?id)?\.supabase\.co$/i,
  /^https?:\/\/your[-_]?supabase[-_]?url/i,
  /^https?:\/\/placeholder\.supabase\.co$/i,
  /your[-_]?project[-_]?ref/i,
  /<[^>]*project[^>]*>/i,
  /\[[^\]]*project[^\]]*\]/i,
];

const PLACEHOLDER_KEY_PATTERNS: RegExp[] = [
  /^your[-_]?supabase[-_]?(?:secret[-_]?)?(publishable|anon|secret|service[-_]?role)[-_]?key$/i,
  /^your[-_]?(anon|publishable|service[-_]?role|secret)[-_]?key$/i,
  /^<[^>]+>$/,
];

/**
 * Normalizes a raw Supabase URL string by trimming whitespace, unwrapping accidental
 * surrounding single/double quotes, and removing trailing slashes.
 */
export function normalizeSupabaseValue(raw: unknown): string {
  if (raw === null || raw === undefined) return '';
  let value = String(raw).trim();
  if (
    (value.startsWith('"') && value.endsWith('"') && value.length >= 2) ||
    (value.startsWith("'") && value.endsWith("'") && value.length >= 2)
  ) {
    value = value.slice(1, -1).trim();
  }
  return value;
}

export function normalizeSupabaseUrl(raw: unknown): string {
  return normalizeSupabaseValue(raw).replace(/\/+$/, '');
}

export function isPlaceholderSupabaseKey(raw: unknown): boolean {
  const key = normalizeSupabaseValue(raw);
  if (!key) return true;
  if (LITERAL_EMPTY_VALUES.has(key.toLowerCase())) return true;
  return PLACEHOLDER_KEY_PATTERNS.some((re) => re.test(key));
}

/**
 * Validates that a Supabase URL is a well-formed HTTP/HTTPS URL and not an unedited template placeholder.
 */
export function validateSupabaseUrl(raw: unknown): SupabaseUrlValidationResult {
  const cleaned = normalizeSupabaseUrl(raw);
  if (!cleaned) {
    return {
      valid: false,
      normalizedUrl: '',
      wasProvided: false,
    };
  }

  if (LITERAL_EMPTY_VALUES.has(cleaned.toLowerCase())) {
    return {
      valid: false,
      normalizedUrl: '',
      wasProvided: true,
      reason: 'Supabase URL is set to an empty placeholder value.',
    };
  }

  if (PLACEHOLDER_URL_PATTERNS.some((re) => re.test(cleaned))) {
    return {
      valid: false,
      normalizedUrl: '',
      wasProvided: true,
      reason: 'Supabase URL is still using an example placeholder value.',
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(cleaned);
  } catch {
    return {
      valid: false,
      normalizedUrl: '',
      wasProvided: true,
      reason: 'Supabase URL must be a valid HTTP or HTTPS URL (for example, https://your-ref.supabase.co).',
    };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return {
      valid: false,
      normalizedUrl: '',
      wasProvided: true,
      reason: 'Supabase URL must start with http:// or https://.',
    };
  }

  const host = parsed.hostname;
  const isIpv4 = /^\d{1,3}(\.\d{1,3}){3}$/.test(host);
  const isIpv6 = host.startsWith('[') && host.endsWith(']');
  const isLocalhost = host === 'localhost';
  const hasDomainDot = host.includes('.') && !host.startsWith('.') && !host.endsWith('.');

  if (!host || (!isLocalhost && !isIpv4 && !isIpv6 && !hasDomainDot)) {
    return {
      valid: false,
      normalizedUrl: '',
      wasProvided: true,
      reason: 'Supabase URL hostname is invalid.',
    };
  }

  return {
    valid: true,
    normalizedUrl: cleaned,
    wasProvided: true,
  };
}
