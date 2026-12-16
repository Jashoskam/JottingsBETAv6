import DOMPurify from 'dompurify';

const SAFE_URL_PROTOCOLS = new Set(['http:', 'https:', 'mailto:', 'blob:']);

/**
 * Validates URLs to block javascript:, vbscript:, and non-image data: payloads.
 */
export function sanitizeSafeUrl(rawUrl: string | null | undefined, options?: { allowDataImage?: boolean }): string {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return '';

  // Allow fragment links and relative app paths
  if (trimmed.startsWith('#') || (trimmed.startsWith('/') && !trimmed.startsWith('//'))) {
    return trimmed;
  }

  // Strip control chars and whitespace obfuscation before checking scheme
  const normalized = trimmed.replace(/[\u0000-\u001F\u007F\s]+/g, '');
  if (/^(javascript|vbscript|file):/i.test(normalized)) {
    return '';
  }

  if (/^data:/i.test(normalized)) {
    if (options?.allowDataImage && /^data:image\/(png|jpeg|jpg|gif|webp|avif|bmp|ico);base64,/i.test(normalized)) {
      return trimmed;
    }
    return '';
  }

  try {
    const parsed = new URL(trimmed);
    if (SAFE_URL_PROTOCOLS.has(parsed.protocol.toLowerCase())) {
      return trimmed;
    }
    return '';
  } catch {
    // Allow plain host/relative slugs only when no scheme-like prefix is present
    if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(normalized)) {
      return trimmed;
    }
    return '';
  }
}

const RICH_HTML_ALLOWED_TAGS = [
  'a', 'b', 'strong', 'i', 'em', 'u', 's', 'del', 'mark', 'code', 'pre',
  'span', 'div', 'p', 'br', 'hr', 'sub', 'sup', 'blockquote',
  'ul', 'ol', 'li', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
  'table', 'thead', 'tbody', 'tr', 'th', 'td', 'img',
  // KaTeX & MathML rendering tags
  'math', 'semantics', 'mrow', 'mi', 'mo', 'mn', 'ms', 'mspace', 'mtext',
  'mfrac', 'msqrt', 'mroot', 'mstyle', 'merror', 'mpadded', 'mphantom',
  'mfenced', 'mover', 'munder', 'munderover', 'msub', 'msup', 'msubsup',
  'mtable', 'mtr', 'mtd', 'annotation', 'svg', 'path', 'line', 'rect', 'g',
];

const RICH_HTML_ALLOWED_ATTR = [
  'href', 'target', 'rel', 'src', 'alt', 'title', 'class', 'style',
  'data-latex', 'data-katex', 'data-display', 'data-source-url', 'data-block-id',
  'contenteditable', 'aria-hidden', 'aria-label', 'role',
  'xmlns', 'encoding', 'mathvariant', 'stretchy', 'fence', 'separator',
  'lspace', 'rspace', 'width', 'height', 'viewBox', 'd', 'fill', 'stroke',
  'stroke-width', 'x', 'y', 'x1', 'y1', 'x2', 'y2', 'preserveAspectRatio',
];

function stripDangerousHtmlFallback(html: string): string {
  return String(html || '')
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<(iframe|object|embed|applet|base|meta|link|form)\b[^>]*>[\s\S]*?<\/\1>/gi, '')
    .replace(/<(iframe|object|embed|applet|base|meta|link)\b[^>]*\/?>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/(href|src)\s*=\s*(["'])\s*(?:javascript|vbscript):[\s\S]*?\2/gi, '$1=$2#$2');
}

function getPurifier(): typeof DOMPurify | null {
  try {
    if (typeof window !== 'undefined' && typeof (DOMPurify as any)?.sanitize === 'function') {
      return DOMPurify;
    }
  } catch {}
  return null;
}

/**
 * Sanitizes rich inline HTML rendered inside ContentEditable blocks while preserving
 * KaTeX math spans, formatting highlights, and safe links/images.
 */
export function sanitizeRichHtml(html: string): string {
  if (!html) return '';
  const purifier = getPurifier();
  if (!purifier) {
    return stripDangerousHtmlFallback(html);
  }
  const clean = purifier.sanitize(html, {
    ALLOWED_TAGS: RICH_HTML_ALLOWED_TAGS,
    ALLOWED_ATTR: RICH_HTML_ALLOWED_ATTR,
    ALLOW_DATA_ATTR: true,
    FORBID_TAGS: ['script', 'iframe', 'object', 'embed', 'form', 'input', 'textarea', 'button', 'select', 'base'],
    FORBID_ATTR: ['onerror', 'onload', 'onclick', 'onmouseover', 'onfocus', 'onblur', 'oninput'],
    ALLOWED_URI_REGEXP: /^(?:(?:https?|mailto|blob):|data:image\/(?:png|jpeg|jpg|gif|webp|avif);base64,|#|\/(?!\/))/i,
  });
  return String(clean);
}

/**
 * Sanitizes KaTeX HTML + inline SVG output before dangerouslySetInnerHTML injection.
 */
export function sanitizeMathOrSvgHtml(html: string): string {
  if (!html) return '';
  const purifier = getPurifier();
  if (!purifier) {
    return stripDangerousHtmlFallback(html);
  }
  const clean = purifier.sanitize(html, {
    USE_PROFILES: { html: true, svg: true, mathMl: true },
    ADD_TAGS: ['annotation', 'semantics'],
    ADD_ATTR: ['data-latex', 'aria-hidden', 'encoding', 'mathvariant', 'stretchy', 'style', 'class'],
    FORBID_TAGS: ['script', 'iframe', 'object', 'embed', 'foreignObject'],
    FORBID_ATTR: ['onerror', 'onload', 'onclick', 'onmouseover'],
  });
  return String(clean);
}
