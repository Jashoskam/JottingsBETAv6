export interface PortalContextResult {
  isAdminPortal: boolean;
  mode: 'subdomain' | 'path' | 'query' | 'consumer';
  rootDomain: string | null;
  isCustomDomain: boolean;
  isPreviewHost: boolean;
  normalizedHost: string;
}

const PREVIEW_HOST_SUFFIXES = [
  '.run.app',
  '.onrender.com',
  '.web.app',
  '.firebaseapp.com',
  '.vercel.app',
  '.netlify.app',
  '.pages.dev',
  '.github.dev',
  '.repl.co',
];

const IPV4_REGEX = /^\d{1,3}(\.\d{1,3}){3}$/;
const VALID_DOMAIN_REGEX = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i;

export function stripPortFromHost(rawHost: string): string {
  const cleaned = String(rawHost || '').trim().toLowerCase();
  if (!cleaned) return '';
  if (cleaned.startsWith('[')) {
    const end = cleaned.indexOf(']');
    return end !== -1 ? cleaned.slice(1, end) : cleaned;
  }
  const colonIdx = cleaned.indexOf(':');
  return colonIdx !== -1 ? cleaned.slice(0, colonIdx) : cleaned;
}

export function isAdminSubdomainHost(rawHost: string): boolean {
  const hostname = stripPortFromHost(rawHost);
  if (!hostname) return false;
  return hostname.startsWith('admin.') && hostname.length > 'admin.'.length;
}

export function isPreviewOrSingleHost(rawHost: string): boolean {
  const hostname = stripPortFromHost(rawHost);
  if (!hostname) return true;
  if (hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '::1') {
    return true;
  }
  if (IPV4_REGEX.test(hostname)) return true;
  return PREVIEW_HOST_SUFFIXES.some((suffix) => hostname.endsWith(suffix));
}

export function normalizeRootDomainInput(input: string): string {
  const raw = String(input || '')
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/\/.*$/, '');
  const noPort = stripPortFromHost(raw);
  const withoutPrefix = noPort.replace(/^(www|admin)\./, '');
  if (!withoutPrefix) return '';
  return VALID_DOMAIN_REGEX.test(withoutPrefix) ? withoutPrefix : '';
}

export function isValidCustomDomain(domain: string): boolean {
  const normalized = normalizeRootDomainInput(domain);
  return Boolean(normalized && !isPreviewOrSingleHost(normalized));
}

export function extractRootDomainFromHost(rawHost: string): string | null {
  const hostname = stripPortFromHost(rawHost);
  if (!hostname) return null;
  if (hostname === 'admin.localhost') return 'localhost';
  if (isPreviewOrSingleHost(hostname)) return null;
  const cleaned = hostname.replace(/^(admin|www)\./, '');
  return VALID_DOMAIN_REGEX.test(cleaned) ? cleaned : null;
}

export function detectAdminPortalContext(
  rawHost: string,
  pathname: string = '/',
  search: string = ''
): PortalContextResult {
  const normalizedHost = stripPortFromHost(rawHost);
  const isSubdomain = isAdminSubdomainHost(normalizedHost);
  const rootDomain = extractRootDomainFromHost(normalizedHost);
  const isPreviewHost = !isSubdomain && isPreviewOrSingleHost(normalizedHost);
  const isCustomDomain = Boolean(rootDomain && rootDomain !== 'localhost');

  if (isSubdomain) {
    return {
      isAdminPortal: true,
      mode: 'subdomain',
      rootDomain,
      isCustomDomain,
      isPreviewHost: false,
      normalizedHost,
    };
  }

  const normalizedPath = String(pathname || '/').trim().toLowerCase();
  if (normalizedPath === '/admin' || normalizedPath.startsWith('/admin/')) {
    return {
      isAdminPortal: true,
      mode: 'path',
      rootDomain,
      isCustomDomain,
      isPreviewHost,
      normalizedHost,
    };
  }

  try {
    const params = new URLSearchParams(search || '');
    const portalParam = (params.get('portal') || '').trim().toLowerCase();
    if (portalParam === 'admin') {
      return {
        isAdminPortal: true,
        mode: 'query',
        rootDomain,
        isCustomDomain,
        isPreviewHost,
        normalizedHost,
      };
    }
  } catch {
    // ignore malformed query strings
  }

  return {
    isAdminPortal: false,
    mode: 'consumer',
    rootDomain,
    isCustomDomain,
    isPreviewHost,
    normalizedHost,
  };
}

export function buildAdminPortalUrl(options: {
  currentOrigin: string;
  currentHostname: string;
  configuredRootDomain?: string | null;
  preferSubdomainOnCustomDomain?: boolean;
  subPath?: string;
}): { url: string; external: boolean; mode: 'subdomain' | 'path' } {
  const {
    currentOrigin,
    currentHostname,
    configuredRootDomain,
    preferSubdomainOnCustomDomain = true,
    subPath = '',
  } = options;

  const cleanSubPath = subPath ? (subPath.startsWith('/') ? subPath : `/${subPath}`) : '';
  const currentHostClean = stripPortFromHost(currentHostname);
  const detectedRoot = extractRootDomainFromHost(currentHostClean);
  const normalizedConfigured = configuredRootDomain
    ? normalizeRootDomainInput(configuredRootDomain)
    : '';

  // If already on admin.* subdomain, stay on subdomain
  if (isAdminSubdomainHost(currentHostClean)) {
    return {
      url: `${currentOrigin.replace(/\/$/, '')}${cleanSubPath || '/'}`,
      external: false,
      mode: 'subdomain',
    };
  }

  // If running on a real custom domain (e.g. myapp.com), prefer https://admin.myapp.com
  const targetRoot = detectedRoot && detectedRoot !== 'localhost'
    ? detectedRoot
    : null;

  if (preferSubdomainOnCustomDomain && targetRoot) {
    const protocol = currentOrigin.startsWith('http://') ? 'http://' : 'https://';
    const portMatch = currentOrigin.match(/:(\d+)$/);
    const portSuffix = portMatch ? `:${portMatch[1]}` : '';
    return {
      url: `${protocol}admin.${targetRoot}${portSuffix}${cleanSubPath || '/'}`,
      external: true,
      mode: 'subdomain',
    };
  }

  // If configured custom root domain explicitly requested while previewing, still use /admin in preview unless external chosen
  void normalizedConfigured;
  return {
    url: `/admin${cleanSubPath}`,
    external: false,
    mode: 'path',
  };
}

export function buildConsumerAppUrl(options: {
  currentOrigin: string;
  currentHostname: string;
  configuredRootDomain?: string | null;
}): { url: string; external: boolean } {
  const { currentOrigin, currentHostname, configuredRootDomain } = options;
  const hostClean = stripPortFromHost(currentHostname);
  if (isAdminSubdomainHost(hostClean)) {
    const baseHost = hostClean.slice('admin.'.length);
    const targetHost = baseHost || normalizeRootDomainInput(configuredRootDomain || '') || 'localhost';
    const protocol = currentOrigin.startsWith('http://') ? 'http://' : 'https://';
    const portMatch = currentOrigin.match(/:(\d+)$/);
    const portSuffix = portMatch ? `:${portMatch[1]}` : '';
    return {
      url: `${protocol}${targetHost}${portSuffix}/`,
      external: true,
    };
  }

  return {
    url: '/',
    external: false,
  };
}

export function validateSafeHttpUrl(rawUrl: string): boolean {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return true;
  if (trimmed.startsWith('/')) return !trimmed.startsWith('//');
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function formatBytesCompact(bytes: number): string {
  const safe = Number.isFinite(bytes) && bytes > 0 ? bytes : 0;
  if (safe < 1024) return `${Math.round(safe)} B`;
  const kb = safe / 1024;
  if (kb < 1024) return `${kb.toFixed(kb >= 100 ? 0 : 1)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb.toFixed(mb >= 100 ? 1 : 2)} MB`;
  const gb = mb / 1024;
  return `${gb.toFixed(2)} GB`;
}
