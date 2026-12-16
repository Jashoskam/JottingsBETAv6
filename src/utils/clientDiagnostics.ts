/**
 * Client-side diagnostic telemetry, live workspace problem detector,
 * and Tailwind-v4-safe screenshot capture with zero-fail canvas fallback.
 * Strips sensitive tokens/credentials before storing any diagnostic text.
 */

import type { FeedbackCategory, FeedbackSeverity } from '../types/admin';

const MAX_CAPTURED_ERRORS = 12;
const MAX_NETWORK_FAILURES = 10;
const MAX_BREADCRUMBS = 8;

const capturedErrors: string[] = [];
const networkFailures: string[] = [];
const actionBreadcrumbs: string[] = [];
let longTaskCount = 0;
let maxLongTaskMs = 0;
let errorCaptureInstalled = false;

export interface DetectedWorkspaceProblem {
  id: string;
  title: string;
  detail: string;
  category: FeedbackCategory;
  severity: FeedbackSeverity;
  source: 'runtime' | 'network' | 'layout' | 'media' | 'permission' | 'performance';
}

export interface WorkspaceProblemScanResult {
  scannedAt: string;
  problems: DetectedWorkspaceProblem[];
  breadcrumbs: string[];
  suggestedTitle: string;
  suggestedDescription: string;
  suggestedSteps: string;
  suggestedCategory: FeedbackCategory;
  suggestedSeverity: FeedbackSeverity;
}

function sanitizeDiagnosticText(raw: string): string {
  return String(raw || '')
    .replace(/Bearer\s+[A-Za-z0-9._~+/-]+=*/gi, 'Bearer [REDACTED]')
    .replace(/(access_token|refresh_token|apikey|api_key|token|code)=([^&\s#]+)/gi, '$1=[REDACTED]')
    .replace(/eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{5,}/g, '[JWT_REDACTED]')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 380);
}

function pushUniqueBounded(list: string[], entry: string, maxLen: number): void {
  if (!entry) return;
  if (list[0] === entry) return;
  list.unshift(entry);
  if (list.length > maxLen) {
    list.length = maxLen;
  }
}

function pushErrorEntry(prefix: string, rawMsg: string): void {
  const cleaned = sanitizeDiagnosticText(rawMsg);
  if (!cleaned) return;
  const ts = new Date().toISOString().slice(11, 19);
  pushUniqueBounded(capturedErrors, `[${ts}] ${prefix}: ${cleaned}`, MAX_CAPTURED_ERRORS);
}

function pushNetworkFailure(rawMsg: string): void {
  const cleaned = sanitizeDiagnosticText(rawMsg);
  if (!cleaned) return;
  const ts = new Date().toISOString().slice(11, 19);
  pushUniqueBounded(networkFailures, `[${ts}] ${cleaned}`, MAX_NETWORK_FAILURES);
}

function pushBreadcrumb(action: string): void {
  const cleaned = sanitizeDiagnosticText(action).slice(0, 110);
  if (!cleaned) return;
  const ts = new Date().toISOString().slice(11, 19);
  pushUniqueBounded(actionBreadcrumbs, `${ts} · ${cleaned}`, MAX_BREADCRUMBS);
}

export function installClientErrorCapture(): void {
  if (typeof window === 'undefined' || errorCaptureInstalled) return;
  errorCaptureInstalled = true;

  const isBenignResizeObserverNoise = (text: string): boolean =>
    /ResizeObserver loop (completed with undelivered notifications|limit exceeded)/i.test(text);

  window.addEventListener('error', (event) => {
    const msg = event.message || (event.error && event.error.message) || 'Uncaught window error';
    if (isBenignResizeObserverNoise(msg)) {
      event.stopImmediatePropagation?.();
      return;
    }
    const loc = event.filename ? ` (${event.filename.split('/').pop()}:${event.lineno || 0})` : '';
    pushErrorEntry('Error', `${msg}${loc}`);
  });

  window.addEventListener('unhandledrejection', (event) => {
    const reason = event.reason;
    const msg =
      typeof reason === 'string'
        ? reason
        : reason && typeof reason.message === 'string'
        ? reason.message
        : String(reason || 'Unhandled promise rejection');
    if (isBenignResizeObserverNoise(msg)) return;
    pushErrorEntry('Promise', msg);
  });

  try {
    const originalConsoleError = console.error.bind(console);
    console.error = (...args: unknown[]) => {
      try {
        const joined = args
          .map((a) => {
            if (a instanceof Error) return `${a.name}: ${a.message}`;
            if (typeof a === 'string') return a;
            try {
              return JSON.stringify(a);
            } catch {
              return String(a);
            }
          })
          .join(' ');
        if (isBenignResizeObserverNoise(joined)) {
          return;
        }
        if (joined && !joined.includes('WebSocket')) {
          pushErrorEntry('Console', joined);
        }
      } catch {
        // ignore collector errors
      }
      originalConsoleError(...args);
    };
  } catch {
    // ignore read-only console environments
  }

  // Track failed network/API requests via read-only PerformanceResourceTiming (never mutates window.fetch)
  if (typeof PerformanceObserver !== 'undefined') {
    try {
      const resourceObserver = new PerformanceObserver((list) => {
        for (const entry of list.getEntries() as Array<
          PerformanceResourceTiming & { responseStatus?: number }
        >) {
          const status = typeof entry.responseStatus === 'number' ? entry.responseStatus : 0;
          if (status >= 400) {
            const safePath = String(entry.name || '').split('?')[0].slice(0, 140);
            if (safePath && !safePath.includes('/api/feedback/report')) {
              pushNetworkFailure(`${entry.initiatorType || 'request'} ${safePath} returned HTTP ${status}`);
            }
          }
        }
      });
      resourceObserver.observe({ type: 'resource', buffered: true });
    } catch {
      // browser does not expose resource observer with buffered option
    }
  }

  // Track failed script/image/stylesheet resource loads in capture phase
  window.addEventListener(
    'error',
    (event) => {
      const target = event.target as (HTMLElement & { src?: string; href?: string }) | null;
      if (!target || target === (window as unknown as HTMLElement)) return;
      const url = target.src || target.href || '';
      if (url) {
        const safePath = url.split('?')[0].slice(0, 140);
        pushNetworkFailure(`Failed to load <${target.tagName.toLowerCase()}> ${safePath}`);
      }
    },
    true
  );

  // Track recent interactive clicks for genuine auto-filled reproduction steps
  document.addEventListener(
    'click',
    (e) => {
      const target = e.target as HTMLElement | null;
      if (!target || target.closest('[data-bug-reporter-ignore="true"]')) return;
      const interactive = target.closest('button, a, [role="button"], [role="tab"]') as HTMLElement | null;
      if (!interactive) return;
      const label =
        interactive.getAttribute('aria-label') ||
        interactive.getAttribute('title') ||
        interactive.textContent?.trim() ||
        '';
      if (label) {
        pushBreadcrumb(`Clicked "${label.replace(/\s+/g, ' ').slice(0, 48)}"`);
      }
    },
    true
  );

  // Track main-thread long tasks (>180ms) if supported by the browser
  if (typeof PerformanceObserver !== 'undefined') {
    try {
      const observer = new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          if (entry.duration >= 180) {
            longTaskCount += 1;
            maxLongTaskMs = Math.max(maxLongTaskMs, Math.round(entry.duration));
          }
        }
      });
      observer.observe({ entryTypes: ['longtask'] });
    } catch {
      // browser does not expose longtask observer
    }
  }
}

export function getRecentClientErrors(): string[] {
  return [...capturedErrors];
}

export function getRecentNetworkFailures(): string[] {
  return [...networkFailures];
}

export function getRecentBreadcrumbs(): string[] {
  return [...actionBreadcrumbs];
}

/**
 * Runs a real client-side scan across runtime errors, network failures, broken media,
 * layout overflow, permissions, and main-thread performance stalls.
 */
export async function detectWorkspaceProblems(): Promise<WorkspaceProblemScanResult> {
  const problems: DetectedWorkspaceProblem[] = [];

  if (typeof window !== 'undefined' && typeof document !== 'undefined') {
    // 1. Offline check
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      problems.push({
        id: 'offline',
        title: 'Browser is currently offline',
        detail: 'Network connection is offline; cloud sync, AI tools, and feedback submission may fail until reconnected.',
        category: 'bug',
        severity: 'high',
        source: 'network',
      });
    }

    // 2. Runtime / console exceptions
    if (capturedErrors.length > 0) {
      const latest = capturedErrors[0];
      problems.push({
        id: 'runtime-errors',
        title: `${capturedErrors.length} runtime error${capturedErrors.length === 1 ? '' : 's'} detected`,
        detail: latest,
        category: 'bug',
        severity: capturedErrors.length >= 3 ? 'high' : 'medium',
        source: 'runtime',
      });
    }

    // 3. Failed API / network requests
    if (networkFailures.length > 0) {
      problems.push({
        id: 'network-failures',
        title: `${networkFailures.length} failed API or network request${networkFailures.length === 1 ? '' : 's'}`,
        detail: networkFailures[0],
        category: 'bug',
        severity: 'high',
        source: 'network',
      });
    }

    // 4. Broken images visible on the page
    const brokenImgs: string[] = [];
    document.querySelectorAll('img').forEach((img) => {
      if (img.closest('[data-bug-reporter-ignore="true"]')) return;
      const rect = img.getBoundingClientRect();
      if (rect.width === 0 && rect.height === 0) return;
      if (img.complete && img.naturalWidth === 0) {
        brokenImgs.push(img.alt || img.src.slice(0, 60) || 'image');
      }
    });
    if (brokenImgs.length > 0) {
      problems.push({
        id: 'broken-images',
        title: `${brokenImgs.length} broken image${brokenImgs.length === 1 ? '' : 's'} in current view`,
        detail: `Failed to load: ${brokenImgs.slice(0, 3).join(', ')}`,
        category: 'ui',
        severity: 'medium',
        source: 'media',
      });
    }

    // 5. Horizontal layout overflow check
    const overflowPx = Math.round(document.documentElement.scrollWidth - window.innerWidth);
    if (overflowPx > 12) {
      problems.push({
        id: 'layout-overflow',
        title: `Horizontal layout overflow (+${overflowPx}px)`,
        detail: `Page width (${document.documentElement.scrollWidth}px) exceeds viewport (${window.innerWidth}px), which can clip controls or create unwanted horizontal scrolling.`,
        category: 'ui',
        severity: 'low',
        source: 'layout',
      });
    }

    // 6. Microphone permission check
    if (typeof navigator !== 'undefined' && navigator.permissions?.query) {
      try {
        const perm = await navigator.permissions.query({ name: 'microphone' as PermissionName });
        if (perm.state === 'denied') {
          problems.push({
            id: 'mic-denied',
            title: 'Microphone permission is blocked',
            detail: 'Browser microphone access is set to Denied, preventing Voice Studio from recording.',
            category: 'bug',
            severity: 'medium',
            source: 'permission',
          });
        }
      } catch {
        // permissions query unsupported in Safari/Firefox for microphone
      }
    }

    // 7. Long-task performance stalls
    if (longTaskCount >= 3 || maxLongTaskMs >= 350) {
      problems.push({
        id: 'long-tasks',
        title: `UI frame stalls detected (peak ${maxLongTaskMs}ms)`,
        detail: `${longTaskCount} main-thread task${longTaskCount === 1 ? '' : 's'} exceeded 180ms during this session.`,
        category: 'performance',
        severity: maxLongTaskMs >= 600 ? 'high' : 'medium',
        source: 'performance',
      });
    }
  }

  const primary = problems[0];
  const breadcrumbs = [...actionBreadcrumbs].reverse();
  const isDark = typeof document !== 'undefined' && document.documentElement.classList.contains('dark');
  const route = typeof window !== 'undefined' ? window.location.pathname : '/';
  const viewport = typeof window !== 'undefined' ? `${window.innerWidth}x${window.innerHeight}` : 'unknown';

  const suggestedTitle = primary ? primary.title : '';
  const suggestedDescription = primary
    ? [
        `Auto-detected ${problems.length} issue${problems.length === 1 ? '' : 's'} on ${route} (${viewport}, ${isDark ? 'dark' : 'light'} theme):`,
        ...problems.map((p, i) => `${i + 1}. ${p.title} — ${p.detail}`),
      ].join('\n')
    : '';

  const suggestedSteps =
    breadcrumbs.length > 0
      ? breadcrumbs.map((b, i) => `${i + 1}. ${b}`).join('\n')
      : `1. Opened ${route} (${viewport}, ${isDark ? 'dark' : 'light'} mode)`;

  return {
    scannedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
    problems,
    breadcrumbs,
    suggestedTitle,
    suggestedDescription,
    suggestedSteps,
    suggestedCategory: primary?.category || 'bug',
    suggestedSeverity: primary?.severity || 'medium',
  };
}

// --- Tailwind v4 Safe Color Normalization & Balanced CSS Sanitizer ---

function createColorNormalizer() {
  const canvas = document.createElement('canvas');
  canvas.width = 1;
  canvas.height = 1;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const cache = new Map<string, string>();

  return (cssColor: string, fallback: string): string => {
    if (!cssColor) return fallback;
    if (!/(oklch|oklab|color-mix|color\(|lab\(|lch\(|light-dark\()/i.test(cssColor)) {
      return cssColor;
    }
    const cached = cache.get(cssColor);
    if (cached) return cached;
    if (!ctx) return fallback;
    try {
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = 'rgba(0,0,0,0)';
      ctx.fillStyle = cssColor;
      ctx.fillRect(0, 0, 1, 1);
      const pixel = ctx.getImageData(0, 0, 1, 1).data;
      const alpha = Number((pixel[3] / 255).toFixed(3));
      const resolved =
        alpha >= 0.999
          ? `rgb(${pixel[0]}, ${pixel[1]}, ${pixel[2]})`
          : `rgba(${pixel[0]}, ${pixel[1]}, ${pixel[2]}, ${alpha})`;
      cache.set(cssColor, resolved);
      return resolved;
    } catch {
      cache.set(cssColor, fallback);
      return fallback;
    }
  };
}

/**
 * Replaces CSS functions with balanced parentheses (handles nested color-mix(in oklab, oklch(...), ...)).
 */
function replaceBalancedCssFunctions(
  input: string,
  fnNames: string[],
  replacer: (fullExpr: string, fnName: string) => string
): string {
  const pattern = new RegExp(`\\b(${fnNames.join('|')})\\(`, 'gi');
  let out = input;

  // Iterate up to 4 passes to resolve arbitrarily nested color functions cleanly
  for (let pass = 0; pass < 4; pass += 1) {
    pattern.lastIndex = 0;
    let match: RegExpExecArray | null;
    let changed = false;
    let result = '';
    let lastIndex = 0;

    while ((match = pattern.exec(out)) !== null) {
      const start = match.index;
      const fnName = match[1].toLowerCase();
      let depth = 1;
      let cursor = pattern.lastIndex;

      while (cursor < out.length && depth > 0) {
        const ch = out[cursor];
        if (ch === '(') depth += 1;
        else if (ch === ')') depth -= 1;
        cursor += 1;
      }

      if (depth === 0) {
        const fullExpr = out.slice(start, cursor);
        result += out.slice(lastIndex, start) + replacer(fullExpr, fnName);
        lastIndex = cursor;
        pattern.lastIndex = cursor;
        changed = true;
      }
    }

    if (!changed) break;
    out = result + out.slice(lastIndex);
  }

  return out;
}

function sanitizeCssForHtml2Canvas(
  cssText: string,
  normalizeColor: (c: string, fallback: string) => string,
  isDark: boolean
): string {
  if (!cssText || !/(oklch|oklab|color-mix|color\(|lab\(|lch\(|light-dark\()/i.test(cssText)) {
    return cssText;
  }

  const fallbackSolid = isDark ? 'rgb(226, 232, 240)' : 'rgb(15, 23, 42)';
  const fallbackMix = isDark ? 'rgba(148, 163, 184, 0.2)' : 'rgba(15, 23, 42, 0.1)';

  return replaceBalancedCssFunctions(
    cssText,
    ['color-mix', 'oklch', 'oklab', 'lab', 'lch', 'color', 'light-dark'],
    (expr, fnName) => {
      if (fnName === 'color-mix') {
        if (expr.includes('var(')) return fallbackMix;
        return normalizeColor(expr, fallbackMix);
      }
      if (expr.includes('var(')) return fallbackSolid;
      return normalizeColor(expr, fallbackSolid);
    }
  );
}

function resizeCanvasToJpegDataUrl(sourceCanvas: HTMLCanvasElement, maxWidth = 1440, quality = 0.82): string {
  const srcW = sourceCanvas.width || 1;
  const srcH = sourceCanvas.height || 1;
  const scale = srcW > maxWidth ? maxWidth / srcW : 1;
  const outW = Math.max(1, Math.round(srcW * scale));
  const outH = Math.max(1, Math.round(srcH * scale));

  if (scale === 1) {
    return sourceCanvas.toDataURL('image/jpeg', quality);
  }
  const out = document.createElement('canvas');
  out.width = outW;
  out.height = outH;
  const ctx = out.getContext('2d');
  if (!ctx) return sourceCanvas.toDataURL('image/jpeg', quality);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(sourceCanvas, 0, 0, outW, outH);
  return out.toDataURL('image/jpeg', quality);
}

/**
 * Checks whether a captured canvas looks completely blank (all identical pixels).
 */
function isCanvasVisuallyBlank(canvas: HTMLCanvasElement): boolean {
  try {
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx || canvas.width < 4 || canvas.height < 4) return true;
    const sample = ctx.getImageData(0, 0, Math.min(canvas.width, 160), Math.min(canvas.height, 120)).data;
    const r0 = sample[0];
    const g0 = sample[1];
    const b0 = sample[2];
    for (let i = 4; i < sample.length; i += 32) {
      if (
        Math.abs(sample[i] - r0) > 4 ||
        Math.abs(sample[i + 1] - g0) > 4 ||
        Math.abs(sample[i + 2] - b0) > 4
      ) {
        return false;
      }
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * Zero-fail direct 2D Canvas viewport renderer fallback.
 * Walks visible DOM geometry, backgrounds, borders, images, live canvases, and text.
 */
function renderDirectViewportCanvasSnapshot(): string | null {
  try {
    const vw = Math.max(320, window.innerWidth);
    const vh = Math.max(240, window.innerHeight);
    const scale = Math.min(window.devicePixelRatio || 1, 1.25);
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(vw * scale);
    canvas.height = Math.round(vh * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.scale(scale, scale);

    const isDark = document.documentElement.classList.contains('dark');
    const normalizeColor = createColorNormalizer();
    ctx.fillStyle = isDark ? '#090b10' : '#f8f9fc';
    ctx.fillRect(0, 0, vw, vh);

    const drawRoundedRect = (x: number, y: number, w: number, h: number, r: number) => {
      const radius = Math.min(r, w / 2, h / 2);
      ctx.beginPath();
      ctx.moveTo(x + radius, y);
      ctx.lineTo(x + w - radius, y);
      ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
      ctx.lineTo(x + w, y + h - radius);
      ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
      ctx.lineTo(x + radius, y + h);
      ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
      ctx.lineTo(x, y + radius);
      ctx.quadraticCurveTo(x, y, x + radius, y);
      ctx.closePath();
    };

    const elements = document.body.querySelectorAll('*');
    const maxNodes = Math.min(elements.length, 2200);

    for (let i = 0; i < maxNodes; i += 1) {
      const el = elements[i] as HTMLElement;
      if (el.closest('[data-bug-reporter-ignore="true"]')) continue;
      const rect = el.getBoundingClientRect();
      if (rect.width < 1 || rect.height < 1) continue;
      if (rect.bottom < 0 || rect.top > vh || rect.right < 0 || rect.left > vw) continue;

      const cs = window.getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity || '1') < 0.04) {
        continue;
      }

      const radius = parseFloat(cs.borderTopLeftRadius || '0') || 0;
      const bg = normalizeColor(cs.backgroundColor, 'rgba(0,0,0,0)');
      if (bg && bg !== 'rgba(0, 0, 0, 0)' && bg !== 'rgba(0,0,0,0)' && bg !== 'transparent') {
        ctx.save();
        ctx.globalAlpha = parseFloat(cs.opacity || '1');
        ctx.fillStyle = bg;
        drawRoundedRect(rect.left, rect.top, rect.width, rect.height, radius);
        ctx.fill();
        ctx.restore();
      }

      const bw = parseFloat(cs.borderTopWidth || '0') || 0;
      const bc = normalizeColor(cs.borderTopColor, 'rgba(0,0,0,0)');
      if (bw > 0 && bc && bc !== 'rgba(0, 0, 0, 0)' && bc !== 'rgba(0,0,0,0)' && bc !== 'transparent') {
        ctx.save();
        ctx.globalAlpha = parseFloat(cs.opacity || '1');
        ctx.strokeStyle = bc;
        ctx.lineWidth = Math.min(bw, 2);
        drawRoundedRect(rect.left + 0.5, rect.top + 0.5, rect.width - 1, rect.height - 1, radius);
        ctx.stroke();
        ctx.restore();
      }

      // Draw live canvases (charts, blackhole, waveform)
      if (el.tagName === 'CANVAS') {
        try {
          ctx.drawImage(el as HTMLCanvasElement, rect.left, rect.top, rect.width, rect.height);
        } catch {
          // ignore tainted canvas
        }
      }

      // Draw loaded images
      if (el.tagName === 'IMG') {
        const img = el as HTMLImageElement;
        if (img.complete && img.naturalWidth > 0) {
          try {
            ctx.drawImage(img, rect.left, rect.top, rect.width, rect.height);
          } catch {
            // ignore cross-origin image
          }
        }
      }

      // Draw direct leaf text nodes cleanly
      const fontSize = Math.max(9, Math.min(40, parseFloat(cs.fontSize || '13') || 13));
      const textColor = normalizeColor(cs.color, isDark ? '#e2e8f0' : '#0f172a');
      for (let c = 0; c < el.childNodes.length; c += 1) {
        const child = el.childNodes[c];
        if (child.nodeType === Node.TEXT_NODE) {
          const text = (child.textContent || '').replace(/\s+/g, ' ').trim();
          if (!text) continue;
          try {
            const range = document.createRange();
            range.selectNodeContents(child);
            const tRect = range.getBoundingClientRect();
            if (tRect.width < 1 || tRect.height < 1) continue;
            ctx.save();
            ctx.globalAlpha = parseFloat(cs.opacity || '1');
            ctx.fillStyle = textColor;
            ctx.font = `${cs.fontWeight || '400'} ${fontSize}px ${cs.fontFamily || 'sans-serif'}`;
            ctx.textBaseline = 'top';
            ctx.fillText(text.slice(0, 140), tRect.left, tRect.top, Math.max(20, rect.width - 4));
            ctx.restore();
          } catch {
            // ignore range errors
          }
        }
      }
    }

    return resizeCanvasToJpegDataUrl(canvas, 1440, 0.82);
  } catch {
    return null;
  }
}

/**
 * Captures the current visible viewport using html2canvas with complete Tailwind v4
 * stylesheet inlining & balanced oklch/color-mix normalization, plus an automatic
 * zero-fail direct Canvas fallback.
 */
export async function captureViewportScreenshot(): Promise<{
  dataUrl: string | null;
  method?: 'dom' | 'fallback';
  error?: string;
}> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return { dataUrl: null, error: 'Browser environment required.' };
  }

  const isDark = document.documentElement.classList.contains('dark');
  const bgColor = isDark ? '#06070a' : '#f8f9fc';
  const normalizeColor = createColorNormalizer();

  // Pre-collect sanitized CSS from all accessible document stylesheets (including <link rel="stylesheet">)
  const preSanitizedSheets: string[] = [];
  try {
    for (let i = 0; i < document.styleSheets.length; i += 1) {
      const sheet = document.styleSheets[i];
      try {
        const rules = sheet.cssRules;
        if (!rules) continue;
        let combined = '';
        for (let r = 0; r < rules.length; r += 1) {
          combined += rules[r].cssText + '\n';
        }
        if (combined) {
          preSanitizedSheets.push(sanitizeCssForHtml2Canvas(combined, normalizeColor, isDark));
        }
      } catch {
        // Cross-origin stylesheet (e.g. Google Fonts) — safe to skip
      }
    }
  } catch {
    // ignore stylesheet collection error
  }

  // Snapshot live canvases before cloning so cloned <canvas> nodes retain real pixels
  const liveCanvases = Array.from(document.querySelectorAll('canvas'));
  const canvasSnapshots = new Map<number, string>();
  liveCanvases.forEach((c, idx) => {
    try {
      if (c.width > 0 && c.height > 0) {
        canvasSnapshots.set(idx, c.toDataURL('image/png'));
      }
    } catch {
      // ignore WebGL preserveDrawingBuffer=false or tainted canvases
    }
  });

  try {
    const html2canvasMod = await import('html2canvas');
    const html2canvas = html2canvasMod.default;

    const canvas = await html2canvas(document.body, {
      useCORS: true,
      allowTaint: false,
      logging: false,
      removeContainer: true,
      backgroundColor: bgColor,
      scale: Math.min(window.devicePixelRatio || 1, 1.25),
      width: window.innerWidth,
      height: window.innerHeight,
      windowWidth: window.innerWidth,
      windowHeight: window.innerHeight,
      x: window.scrollX,
      y: window.scrollY,
      scrollX: -window.scrollX,
      scrollY: -window.scrollY,
      ignoreElements: (el) => {
        if (!(el instanceof Element)) return false;
        return el.getAttribute('data-bug-reporter-ignore') === 'true';
      },
      onclone: (clonedDoc) => {
        // 1. Replace raw <link rel="stylesheet"> & <style> with fully sanitized Tailwind-v4-safe CSS
        try {
          if (preSanitizedSheets.length > 0) {
            clonedDoc.querySelectorAll('link[rel="stylesheet"], style').forEach((node) => {
              const href = node.getAttribute('href') || '';
              if (node.tagName === 'LINK' && href.includes('fonts.googleapis.com')) {
                return; // Keep font links intact
              }
              node.remove();
            });
            const styleEl = clonedDoc.createElement('style');
            styleEl.textContent = preSanitizedSheets.join('\n');
            clonedDoc.head.appendChild(styleEl);
          } else {
            clonedDoc.querySelectorAll('style').forEach((styleEl) => {
              styleEl.textContent = sanitizeCssForHtml2Canvas(
                styleEl.textContent || '',
                normalizeColor,
                isDark
              );
            });
          }
        } catch {
          // best effort
        }

        // 2. Normalize any remaining inline/computed oklch/oklab/color-mix values on cloned elements
        try {
          const view = clonedDoc.defaultView;
          if (view && clonedDoc.body) {
            const allEls = clonedDoc.body.querySelectorAll('*');
            const limit = Math.min(allEls.length, 2800);
            for (let i = 0; i < limit; i += 1) {
              const el = allEls[i] as HTMLElement;
              if (!el || !el.style) continue;
              const cs = view.getComputedStyle(el);
              const props: Array<keyof CSSStyleDeclaration> = [
                'color',
                'backgroundColor',
                'borderTopColor',
                'borderRightColor',
                'borderBottomColor',
                'borderLeftColor',
                'outlineColor',
              ];
              for (const prop of props) {
                const val = String(cs[prop] || '');
                if (val && /(oklch|oklab|color-mix|lab\(|lch\(|color\()/i.test(val)) {
                  (el.style as any)[prop] = normalizeColor(val, isDark ? '#1e293b' : '#ffffff');
                }
              }
              if (cs.backgroundImage && /(oklch|oklab|color-mix|color\()/i.test(cs.backgroundImage)) {
                el.style.backgroundImage = 'none';
              }
              if (cs.boxShadow && /(oklch|oklab|color-mix|color\()/i.test(cs.boxShadow)) {
                el.style.boxShadow = 'none';
              }
            }
          }
        } catch {
          // best effort
        }

        // 3. Copy live canvas snapshots into cloned canvas elements so visuals aren't blank
        try {
          const clonedCanvases = clonedDoc.querySelectorAll('canvas');
          clonedCanvases.forEach((cc, idx) => {
            const snap = canvasSnapshots.get(idx);
            if (!snap) return;
            const img = clonedDoc.createElement('img');
            img.src = snap;
            img.style.width = cc.style.width || `${cc.width}px`;
            img.style.height = cc.style.height || `${cc.height}px`;
            img.className = cc.className;
            cc.parentNode?.replaceChild(img, cc);
          });
        } catch {
          // ignore
        }
      },
    });

    if (!isCanvasVisuallyBlank(canvas)) {
      const dataUrl = resizeCanvasToJpegDataUrl(canvas, 1440, 0.82);
      return { dataUrl, method: 'dom' };
    }
  } catch {
    // Fall through to zero-fail direct Canvas snapshot
  }

  const fallbackUrl = renderDirectViewportCanvasSnapshot();
  if (fallbackUrl) {
    return { dataUrl: fallbackUrl, method: 'fallback' };
  }

  return {
    dataUrl: null,
    error: 'Automatic screenshot was blocked by this browser. Use "Screen", "Upload", or paste with Ctrl+V.',
  };
}

/**
 * Native browser tab/screen capture via getDisplayMedia (prefers current tab when supported).
 */
export async function captureScreenViaDisplayMedia(): Promise<{
  dataUrl: string | null;
  error?: string;
}> {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getDisplayMedia) {
    return {
      dataUrl: null,
      error: 'Native screen share is unavailable here — click "Retake" for instant viewport capture.',
    };
  }
  let stream: MediaStream | null = null;
  try {
    stream = await navigator.mediaDevices.getDisplayMedia({
      video: { frameRate: 5 } as MediaTrackConstraints,
      audio: false,
      preferCurrentTab: true,
    } as DisplayMediaStreamOptions);
    const video = document.createElement('video');
    video.srcObject = stream;
    video.muted = true;
    await video.play();
    await new Promise((resolve) => window.setTimeout(resolve, 180));

    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth || window.innerWidth;
    canvas.height = video.videoHeight || window.innerHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Could not initialize canvas.');
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

    const dataUrl = resizeCanvasToJpegDataUrl(canvas, 1440, 0.84);
    return { dataUrl };
  } catch (err: any) {
    const msg =
      err?.name === 'NotAllowedError'
        ? 'Screen capture was cancelled or blocked by iframe permissions. Click "Retake" to capture the app directly.'
        : err?.message || 'Screen capture failed.';
    return { dataUrl: null, error: msg };
  } finally {
    if (stream) {
      stream.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch {}
      });
    }
  }
}

/**
 * Compresses a user-selected or clipboard-pasted image file into a JPEG data URL safe for upload.
 */
export async function compressImageFileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) {
      reject(new Error('Please select a PNG, JPEG, or WebP image.'));
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the selected image.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Could not decode the selected image.'));
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const maxW = 1440;
        const scale = img.width > maxW ? maxW / img.width : 1;
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas unavailable.'));
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.82));
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}
