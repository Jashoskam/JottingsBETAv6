export type LinkCategory = 'image' | 'paper' | 'code' | 'docs' | 'video' | 'wiki' | 'web';

export interface IdentifiedLinkInfo {
  url: string;
  hostname: string;
  displayLabel: string;
  category: LinkCategory;
  isGenericLabel: boolean;
  isImage: boolean;
}

const TRACKING_QUERY_PARAMS = new Set([
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_term',
  'utm_content',
  'utm_id',
  'fbclid',
  'gclid',
]);

const GENERIC_LINK_LABELS = new Set([
  '1',
  '2',
  '3',
  '4',
  '5',
  '6',
  '7',
  '8',
  '9',
  '10',
  'source',
  'link',
  'here',
  'more',
  'read more',
  'view',
  'open',
  'image',
  'img',
  'photo',
  'picture',
  'diagram',
  'citation',
  'ref',
  'reference',
  'url',
  'website',
]);

export function isSafeExternalUrl(rawUrl: string): boolean {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('#')) return true;
  try {
    const parsed = new URL(trimmed, 'https://placeholder.invalid');
    if (
      parsed.protocol === 'http:' ||
      parsed.protocol === 'https:' ||
      parsed.protocol === 'mailto:' ||
      parsed.protocol === 'tel:'
    ) {
      // Reject relative URLs that resolved against placeholder origin
      if (!/^(https?:|mailto:|tel:)/i.test(trimmed)) return false;
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export function isSafeImageUrl(rawUrl: string): boolean {
  const u = (rawUrl || '').trim();
  if (!u) return false;
  if (
    u.startsWith('/assets/') ||
    u.startsWith('/public/assets/') ||
    u.startsWith('/api/media/image-proxy?')
  ) {
    return true;
  }
  if (/^https?:\/\//i.test(u)) {
    return isSafeExternalUrl(u);
  }
  if (/^data:image\/(png|jpeg|jpg|gif|webp|avif);base64,[a-zA-Z0-9+/=\s]+$/i.test(u)) {
    return true;
  }
  return false;
}

export function cleanCopiedUrl(rawUrl: string): string {
  const trimmed = (rawUrl || '').trim().replace(/^<|>$/g, '');
  if (!trimmed) return '';
  if (!/^https?:\/\//i.test(trimmed)) return trimmed;

  try {
    const parsed = new URL(trimmed);
    let removedAny = false;
    for (const key of Array.from(parsed.searchParams.keys())) {
      if (TRACKING_QUERY_PARAMS.has(key.toLowerCase())) {
        parsed.searchParams.delete(key);
        removedAny = true;
      }
    }
    if (!removedAny) return trimmed;
    return parsed.toString();
  } catch {
    return trimmed;
  }
}

export function normalizeCopiedUrl(
  rawUrl: string,
  options?: { isChatGpt?: boolean }
): string {
  let u = (rawUrl || '').trim().replace(/^<|>$/g, '');
  if (!u) return '';

  // Resolve protocol-relative URLs
  if (u.startsWith('//')) {
    u = `https:${u}`;
  }

  // Resolve ChatGPT / OpenAI relative asset/estuary paths copied from chatgpt.com
  if (
    options?.isChatGpt &&
    u.startsWith('/') &&
    !u.startsWith('/assets/') &&
    !u.startsWith('/public/assets/') &&
    !u.startsWith('/api/media/image-proxy')
  ) {
    if (
      u.startsWith('/backend-api/') ||
      u.startsWith('/images/') ||
      u.startsWith('/files/')
    ) {
      u = `https://chatgpt.com${u}`;
    }
  }

  return cleanCopiedUrl(u);
}

export function isLikelyImageUrl(rawUrl: string): boolean {
  const u = (rawUrl || '').trim();
  if (!u) return false;
  if (/^data:image\/(png|jpeg|jpg|gif|webp|avif);base64,/i.test(u)) return true;
  if (u.startsWith('/api/media/image-proxy?')) return true;
  if (u.startsWith('/assets/') || u.startsWith('/public/assets/')) {
    return /\.(png|jpe?g|gif|webp|avif|svg|bmp)(\?|#|$)/i.test(u);
  }
  if (!/^https?:\/\//i.test(u)) return false;

  try {
    const parsed = new URL(u);
    const host = parsed.hostname.toLowerCase();
    const pathname = parsed.pathname.toLowerCase();

    // Direct raster/image extension in pathname
    if (/\.(png|jpe?g|gif|webp|avif|bmp|ico)$/i.test(pathname)) {
      return true;
    }

    // OpenAI / ChatGPT generated, uploaded, or search-thumbnail image endpoints
    if (
      host === 'images.openai.com' ||
      host.endsWith('.images.openai.com') ||
      host.endsWith('oaiusercontent.com') ||
      (host === 'chatgpt.com' && pathname.includes('/backend-api/estuary/content')) ||
      (host.endsWith('openai.com') &&
        (pathname.includes('/img') ||
          pathname.includes('/image') ||
          pathname.includes('/thumbnail') ||
          pathname.includes('/generations')))
    ) {
      return true;
    }

    // Known direct image & search thumbnail CDNs (ChatGPT Search, Google, Bing, Wikimedia, Unsplash)
    if (
      host === 'images.unsplash.com' ||
      host === 'images.pexels.com' ||
      host === 'i.imgur.com' ||
      host === 'pbs.twimg.com' ||
      /^lh[3-6]\.googleusercontent\.com$/.test(host) ||
      /^encrypted-tbn\d*\.gstatic\.com$/.test(host) ||
      /^tse\d+\.mm\.bing\.net$/.test(host) ||
      ((host === 'www.bing.com' || host === 'bing.com' || host === 'th.bing.com') &&
        (pathname === '/th' || pathname.startsWith('/th/'))) ||
      (host === 'pollinations.ai' && pathname.startsWith('/p/'))
    ) {
      return true;
    }

    // Common CDN image format query parameters (e.g. Wikimedia, Sanity, Contentful, Imgur, OpenAI)
    const fm = (
      parsed.searchParams.get('fm') ||
      parsed.searchParams.get('format') ||
      parsed.searchParams.get('f') ||
      ''
    ).toLowerCase();
    if (['png', 'jpg', 'jpeg', 'webp', 'gif', 'avif'].includes(fm)) {
      return true;
    }
    const rsct = (parsed.searchParams.get('rsct') || parsed.searchParams.get('mime') || '').toLowerCase();
    if (rsct.startsWith('image/')) {
      return true;
    }
  } catch {
    return false;
  }

  return false;
}

export function getUrlHostname(rawUrl: string): string {
  const u = (rawUrl || '').trim();
  if (!u) return '';
  try {
    const parsed = new URL(u);
    return parsed.hostname.replace(/^www\./i, '');
  } catch {
    return '';
  }
}

export function formatReadableUrlLabel(rawUrl: string): string {
  const u = (rawUrl || '').trim();
  if (!u) return '';
  try {
    const parsed = new URL(u);
    const host = parsed.hostname.replace(/^www\./i, '');
    const path = parsed.pathname.replace(/\/+$/, '');
    if (!path || path === '/') return host;
    const segments = path.split('/').filter(Boolean);
    const tail = segments.slice(-2).join('/');
    const compactTail = tail.length > 32 ? `${tail.slice(0, 29)}...` : tail;
    return `${host}/${compactTail}`;
  } catch {
    return u.length > 48 ? `${u.slice(0, 45)}...` : u;
  }
}

export function identifyLinkInfo(rawUrl: string, rawLabel?: string): IdentifiedLinkInfo {
  const url = cleanCopiedUrl(rawUrl);
  const hostname = getUrlHostname(url) || 'link';
  const trimmedLabel = (rawLabel || '').replace(/\s+/g, ' ').trim();
  const normalizedLabel = trimmedLabel.replace(/^\[|\]$/g, '').trim().toLowerCase();
  const isImage = isLikelyImageUrl(url);

  const isRawUrlLabel =
    !trimmedLabel ||
    trimmedLabel === rawUrl ||
    trimmedLabel === url ||
    /^https?:\/\//i.test(trimmedLabel);

  const isGenericLabel =
    isRawUrlLabel ||
    GENERIC_LINK_LABELS.has(normalizedLabel) ||
    /^\+?\d+$/.test(normalizedLabel);

  let category: LinkCategory = 'web';
  if (isImage) {
    category = 'image';
  } else if (/^(arxiv\.org|doi\.org|scholar\.google\.|semanticscholar\.org|nature\.com|science\.org|ieee\.org|acm\.org|pubmed\.ncbi)/i.test(hostname)) {
    category = 'paper';
  } else if (/^(github\.com|gitlab\.com|bitbucket\.org|huggingface\.co|colab\.research\.google\.com|npmjs\.com|pypi\.org)/i.test(hostname)) {
    category = 'code';
  } else if (/^(youtube\.com|youtu\.be|vimeo\.com)/i.test(hostname)) {
    category = 'video';
  } else if (/wikipedia\.org|wikimedia\.org/i.test(hostname)) {
    category = 'wiki';
  } else if (/^(developer\.mozilla\.org|docs\.|react\.dev|typescriptlang\.org|nodejs\.org|python\.org)/i.test(hostname)) {
    category = 'docs';
  }

  let displayLabel = trimmedLabel;
  if (isRawUrlLabel) {
    displayLabel = formatReadableUrlLabel(url);
  } else if (GENERIC_LINK_LABELS.has(normalizedLabel) || /^\+?\d+$/.test(normalizedLabel)) {
    displayLabel = /^\+?\d+$/.test(normalizedLabel)
      ? `${hostname} [${normalizedLabel}]`
      : `${hostname} · ${trimmedLabel}`;
  }

  return {
    url,
    hostname,
    displayLabel,
    category,
    isGenericLabel,
    isImage,
  };
}

export function getProxiedImageUrl(rawUrl: string): string {
  const clean = (rawUrl || '').trim();
  if (!clean) return '';
  if (!/^https?:\/\//i.test(clean)) return clean;
  return `/api/media/image-proxy?url=${encodeURIComponent(clean)}`;
}

/**
 * Scans a string from an opening '(' index to its balanced closing ')' index,
 * supporting nested parentheses in URLs such as Wikipedia / ChatGPT asset links.
 */
export function findClosingParenIndex(text: string, openParenIdx: number): number {
  if (openParenIdx < 0 || text[openParenIdx] !== '(') return -1;
  let depth = 1;
  for (let i = openParenIdx + 1; i < text.length; i++) {
    const ch = text[i];
    if (ch === '\\') {
      i++;
      continue;
    }
    if (ch === '\n' || ch === '\r') {
      return -1;
    }
    if (ch === '(') {
      depth++;
    } else if (ch === ')') {
      depth--;
      if (depth === 0) return i;
    }
  }
  return -1;
}

/**
 * Parses a Markdown link/image destination target inside (...) supporting:
 * - balanced parentheses in the URL
 * - optional "title" or 'title' after the URL
 */
export function parseMarkdownDestination(rawInsideParens: string): { url: string; title?: string } {
  const trimmed = (rawInsideParens || '').trim();
  if (!trimmed) return { url: '' };

  if (trimmed.startsWith('<')) {
    const closeAngle = trimmed.indexOf('>');
    if (closeAngle > 1) {
      const url = trimmed.slice(1, closeAngle).trim();
      const rest = trimmed.slice(closeAngle + 1).trim();
      const titleMatch = rest.match(/^["']([\s\S]*)["']$/);
      return { url, title: titleMatch ? titleMatch[1] : undefined };
    }
  }

  const titleTailMatch = trimmed.match(/^(\S+?)\s+(?:"([^"]*)"|'([^']*)')$/);
  if (titleTailMatch) {
    return {
      url: titleTailMatch[1],
      title: titleTailMatch[2] ?? titleTailMatch[3],
    };
  }

  return { url: trimmed };
}

export interface ParsedInlineMarkdownLink {
  fullMatch: string;
  label: string;
  url: string;
  start: number;
  end: number;
}

export function extractMarkdownLinksFromText(text: string): ParsedInlineMarkdownLink[] {
  const results: ParsedInlineMarkdownLink[] = [];
  if (!text) return results;

  let i = 0;
  while (i < text.length) {
    if (text[i] === '[' && (i === 0 || text[i - 1] !== '!')) {
      const closeBracket = text.indexOf(']', i + 1);
      if (closeBracket !== -1 && text[closeBracket + 1] === '(') {
        const label = text.slice(i + 1, closeBracket);
        if (!label.includes('\n')) {
          const closeParen = findClosingParenIndex(text, closeBracket + 1);
          if (closeParen !== -1) {
            const dest = parseMarkdownDestination(text.slice(closeBracket + 2, closeParen));
            if (dest.url && (isSafeExternalUrl(dest.url) || dest.url.startsWith('#'))) {
              results.push({
                fullMatch: text.slice(i, closeParen + 1),
                label,
                url: cleanCopiedUrl(dest.url),
                start: i,
                end: closeParen + 1,
              });
              i = closeParen + 1;
              continue;
            }
          }
        }
      }
    }
    i++;
  }
  return results;
}
