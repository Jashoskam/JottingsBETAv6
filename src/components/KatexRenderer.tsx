import React, { useMemo, useState, useRef, useEffect } from 'react';
import katex from 'katex';
import { Download, Copy, Image as ImageIcon, Check, Code, Edit3, FileText } from 'lucide-react';
import { sanitizeLatexCandidate, prepareLatexForKatex, requiresDisplayMode, validateAndRepairLatex } from '../utils/latexRepair';
import { sanitizeMathOrSvgHtml } from '../utils/htmlSanitizer';

export interface KatexElementClickInfo {
  caret: number;
  start: number;
  end: number;
  text: string;
  type: 'sub' | 'sup' | 'num' | 'den' | 'token';
  domElement: HTMLElement;
}

interface KatexRendererProps {
  math: string;
  displayMode?: boolean;
  className?: string;
  textColor?: string;
  bgColor?: string;
  style?: React.CSSProperties;
  onElementClick?: (info: KatexElementClickInfo) => void;
  activeRange?: { start: number; end: number } | null;
  caretIndex?: number | null;
  enableInteractiveEditing?: boolean;
  onEdit?: () => void;
  onConvertToText?: (plainText: string) => void;
}

export function insertCursorIntoLatex(math: string, caretIndex: number | null | undefined): string {
  if (caretIndex === null || caretIndex === undefined || caretIndex < 0) return math;
  const clampedCaret = Math.max(0, Math.min(math.length, caretIndex));

  let pos = clampedCaret;
  if (pos > 0 && math[pos - 1] === '\\') {
    while (pos < math.length && /[a-zA-Z]/.test(math[pos])) {
      pos++;
    }
  }

  const cursorStr = '\\text{\\textcolor{#818cf8}{|}}';
  return math.slice(0, pos) + cursorStr + math.slice(pos);
}

// Module-level LRU compile cache for KaTeX formulas to prevent re-parsing identical LaTeX expressions
const KATEX_COMPILE_CACHE = new Map<string, string>();
const MAX_CACHE_SIZE = 500;

function getCachedKatex(mathStr: string, displayMode: boolean): string {
  // Sanitize math string (removes trailing backslashes, leaked $, \\cmd, unicode symbols, unsupported macros/envs)
  const sanitized = sanitizeLatexCandidate(mathStr);
  const effectiveDisplay = displayMode || requiresDisplayMode(sanitized);
  const cacheKey = `${effectiveDisplay ? 'D' : 'I'}:${sanitized}`;
  if (KATEX_COMPILE_CACHE.has(cacheKey)) {
    return KATEX_COMPILE_CACHE.get(cacheKey)!;
  }

  let rendered = '';
  try {
    rendered = katex.renderToString(prepareLatexForKatex(sanitized), {
      displayMode: effectiveDisplay,
      throwOnError: true,
    });
  } catch {
    // Attempt deterministic heuristic auto-repair before graceful non-throwing render
    const repaired = validateAndRepairLatex(sanitized, effectiveDisplay);
    const candidate = repaired.recommendedFix || sanitized;
    const candidateDisplay = effectiveDisplay || requiresDisplayMode(candidate);
    try {
      rendered = katex.renderToString(prepareLatexForKatex(candidate), {
        displayMode: candidateDisplay,
        throwOnError: false,
      });
    } catch (err) {
      console.error('KaTeX error:', err);
      rendered = `<span class="text-indigo-300 font-mono text-xs">${sanitized || mathStr}</span>`;
    }
  }

  if (KATEX_COMPILE_CACHE.size >= MAX_CACHE_SIZE) {
    const firstKey = KATEX_COMPILE_CACHE.keys().next().value;
    if (firstKey) KATEX_COMPILE_CACHE.delete(firstKey);
  }
  KATEX_COMPILE_CACHE.set(cacheKey, rendered);
  return rendered;
}

const KatexRendererBase: React.FC<KatexRendererProps> = ({
  math,
  displayMode = true,
  className = '',
  textColor,
  bgColor,
  style,
  onElementClick,
  activeRange,
  caretIndex,
  enableInteractiveEditing = true,
  onEdit,
  onConvertToText,
}) => {
  const containerRef = useRef<HTMLSpanElement>(null);
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number } | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [isVisible, setIsVisible] = useState(true);

  useEffect(() => {
    if (!isVisible) {
      setIsVisible(true);
    }
  }, [isVisible]);

  const html = useMemo(() => {
    const mathWithCursor = caretIndex !== undefined && caretIndex !== null
      ? insertCursorIntoLatex(math || '', caretIndex)
      : (math || '');
    return getCachedKatex(mathWithCursor, displayMode);
  }, [math, displayMode, caretIndex]);

  // Highlight active element in KaTeX DOM whenever activeRange or html changes
  useEffect(() => {
    if (!containerRef.current) return;
    
    // Clear old active highlights
    const oldActive = containerRef.current.querySelectorAll('.katex-active-element');
    oldActive.forEach((el) => {
      el.classList.remove('katex-active-element');
    });

    if (activeRange && math && activeRange.start !== activeRange.end) {
      const activeText = math.slice(Math.min(activeRange.start, activeRange.end), Math.max(activeRange.start, activeRange.end)).trim();
      if (activeText) {
        const allSpans = containerRef.current.querySelectorAll('.mord, .mop, .mbin, .mrel, .sub, .sup, .num, .den');
        allSpans.forEach((span) => {
          if (span.textContent?.trim() === activeText) {
            span.classList.add('katex-active-element');
          }
        });
      }
    }
  }, [activeRange, math, html]);

  // Click on rendered KaTeX DOM element -> calculate exact character offset & trigger onElementClick
  const handleContainerClick = (e: React.MouseEvent<HTMLSpanElement>) => {
    if (!enableInteractiveEditing || !onElementClick || !containerRef.current) return;

    const target = e.target as HTMLElement;
    if (!target || target === containerRef.current) return;

    // Detect if target is inside a subscript, superscript, numerator, denominator or base symbol
    const subNode = target.closest('.sub, .vlist-t2') || 
      (target.closest('.msupsub') && (target.closest('.vlist-r:last-child') || target.classList.contains('sub')));
    const supNode = target.closest('.sup') || 
      (target.closest('.msupsub') && (target.closest('.vlist-r:first-child') || target.classList.contains('sup')));
    const numNode = target.closest('.num') || 
      (target.closest('.mfrac') && target.closest('.vlist-r:first-child'));
    const denNode = target.closest('.den') || 
      (target.closest('.mfrac') && target.closest('.vlist-r:last-child'));

    let type: 'sub' | 'sup' | 'num' | 'den' | 'token' = 'token';
    if (subNode) type = 'sub';
    else if (supNode) type = 'sup';
    else if (numNode) type = 'num';
    else if (denNode) type = 'den';

    const text = (target.textContent || '').trim();
    if (!text) return;

    const clickPos = findMathStringPosition(math, text, type, e, target);

    onElementClick({
      caret: clickPos.caret,
      start: clickPos.start,
      end: clickPos.end,
      text,
      type,
      domElement: target,
    });
  };

  // Close context menu when clicking outside
  useEffect(() => {
    if (!contextMenu) return;
    const handleClickOutside = () => setContextMenu(null);
    window.addEventListener('click', handleClickOutside);
    window.addEventListener('scroll', handleClickOutside, true);
    return () => {
      window.removeEventListener('click', handleClickOutside);
      window.removeEventListener('scroll', handleClickOutside, true);
    };
  }, [contextMenu]);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 2500);
  };

  const handleContextMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setContextMenu({ x: e.clientX, y: e.clientY });
  };

  // Helper to collect embedded KaTeX styles
  const getKatexStyles = () => {
    let styles = '';
    try {
      Array.from(document.styleSheets).forEach((sheet) => {
        try {
          Array.from(sheet.cssRules || []).forEach((rule) => {
            if (rule.cssText.includes('katex')) {
              styles += rule.cssText + '\n';
            }
          });
        } catch (e) {
          // ignore cross-origin stylesheet rules
        }
      });
    } catch (e) {
      // ignore
    }
    return styles;
  };

  const downloadAsSvg = (e: React.MouseEvent) => {
    e.stopPropagation();
    setContextMenu(null);
    if (!containerRef.current) return;

    const el = containerRef.current;
    const width = Math.max(el.scrollWidth || 250, 180) + 32;
    const height = Math.max(el.scrollHeight || 70, 50) + 32;
    const katexCss = getKatexStyles();

    const svgString = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
      <style>
        ${katexCss}
        .katex { font-size: 1.25rem; color: #0f172a; }
        body { margin: 0; padding: 16px; background: #ffffff; display: flex; justify-content: center; align-items: center; box-sizing: border-box; }
      </style>
      <foreignObject width="100%" height="100%">
        <div xmlns="http://www.w3.org/1999/xhtml">
          ${el.outerHTML}
        </div>
      </foreignObject>
    </svg>`;

    const blob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `equation-${Date.now()}.svg`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Saved SVG file');
  };

  const downloadAsPng = (e: React.MouseEvent) => {
    e.stopPropagation();
    setContextMenu(null);
    if (!containerRef.current) return;

    const el = containerRef.current;
    const width = Math.max(el.scrollWidth || 250, 180) + 40;
    const height = Math.max(el.scrollHeight || 70, 50) + 40;
    const katexCss = getKatexStyles();

    const svgString = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
      <style>
        ${katexCss}
        .katex { font-size: 1.4rem; color: #0f172a; }
        body { margin: 0; padding: 20px; background: #ffffff; display: flex; justify-content: center; align-items: center; box-sizing: border-box; }
      </style>
      <foreignObject width="100%" height="100%">
        <div xmlns="http://www.w3.org/1999/xhtml">
          ${el.outerHTML}
        </div>
      </foreignObject>
    </svg>`;

    const img = new Image();
    const svgBlob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(svgBlob);

    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = width * 2; // HD high DPI
      canvas.height = height * 2;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.scale(2, 2);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0);
        const pngUrl = canvas.toDataURL('image/png');
        const a = document.createElement('a');
        a.href = pngUrl;
        a.download = `equation-${Date.now()}.png`;
        a.click();
        showToast('Saved PNG image');
      }
      URL.revokeObjectURL(url);
    };
    img.src = url;
  };

  const copyLatexSource = (e: React.MouseEvent) => {
    e.stopPropagation();
    setContextMenu(null);
    const formatted = displayMode ? `$$${math}$$` : `$${math}$`;
    navigator.clipboard.writeText(formatted);
    showToast('Copy LaTeX');
  };

  const convertToText = (e: React.MouseEvent) => {
    e.stopPropagation();
    setContextMenu(null);
    let plainText = '';
    if (containerRef.current) {
      plainText = containerRef.current.innerText.trim();
    }
    if (!plainText) {
      plainText = math.replace(/\\[a-zA-Z]+/g, '').replace(/[\{\}\_]/g, ' ').trim();
    }
    navigator.clipboard.writeText(plainText);
    if (onConvertToText) {
      onConvertToText(plainText);
    }
    showToast('Converted to Text & Copied');
  };

  const copyAsImage = (e: React.MouseEvent) => {
    e.stopPropagation();
    setContextMenu(null);
    if (!containerRef.current) return;

    const el = containerRef.current;
    const width = Math.max(el.scrollWidth || 250, 180) + 40;
    const height = Math.max(el.scrollHeight || 70, 50) + 40;
    const katexCss = getKatexStyles();

    const svgString = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
      <style>
        ${katexCss}
        .katex { font-size: 1.4rem; color: #0f172a; }
        body { margin: 0; padding: 20px; background: #ffffff; display: flex; justify-content: center; align-items: center; box-sizing: border-box; }
      </style>
      <foreignObject width="100%" height="100%">
        <div xmlns="http://www.w3.org/1999/xhtml">
          ${el.outerHTML}
        </div>
      </foreignObject>
    </svg>`;

    const img = new Image();
    const svgBlob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(svgBlob);

    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = width * 2;
        canvas.height = height * 2;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.scale(2, 2);
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, width, height);
          ctx.drawImage(img, 0, 0);
          canvas.toBlob(async (blob) => {
            if (blob) {
              try {
                await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
                showToast('Copy as Image (Copied to Clipboard)');
              } catch (err) {
                const pngUrl = canvas.toDataURL('image/png');
                const a = document.createElement('a');
                a.href = pngUrl;
                a.download = `latex-formula-${Date.now()}.png`;
                a.click();
                showToast('Copy as Image (Saved PNG)');
              }
            }
          }, 'image/png');
        }
      } catch (e) {
        showToast('Image render failed');
      } finally {
        URL.revokeObjectURL(url);
      }
    };
    img.src = url;
  };

  const customStyle: React.CSSProperties = {
    color: textColor || undefined,
    backgroundColor: bgColor || undefined,
    padding: bgColor ? '2px 6px' : undefined,
    borderRadius: bgColor ? '4px' : undefined,
    ...style,
  };

  const wrapperClass = displayMode
    ? `katex-display-wrapper katex-interactive-container my-3 flex justify-center items-center text-center w-full overflow-x-auto cursor-pointer group relative text-slate-900 dark:text-white [&_.katex]:text-current [&_.katex-html]:text-current [&_.mord]:text-current [&_.mbin]:text-current [&_.mrel]:text-current [&_.mop]:text-current [&_.base]:text-current ${className}`
    : `katex-inline-wrapper katex-interactive-container inline-block align-middle px-0.5 cursor-pointer group relative text-slate-900 dark:text-white [&_.katex]:text-current [&_.katex-html]:text-current [&_.mord]:text-current [&_.mbin]:text-current [&_.mrel]:text-current [&_.mop]:text-current [&_.base]:text-current ${className}`;

  return (
    <span className={displayMode ? "relative block w-full text-center my-2 clear-both" : "relative inline-block max-w-full"}>
      <span
        ref={containerRef}
        className={wrapperClass}
        style={customStyle}
        onClick={handleContainerClick}
        onContextMenu={handleContextMenu}
        title="Click subscript/superscript/variable to edit directly | Right-click to export SVG/PNG"
        dangerouslySetInnerHTML={{ __html: sanitizeMathOrSvgHtml(html) }}
      />

      {/* TOAST FEEDBACK NOTIFICATION */}
      {toastMessage && (
        <span className="fixed bottom-6 right-6 z-50 bg-neutral-900 border border-emerald-500/60 text-emerald-300 text-xs font-bold px-3.5 py-2 rounded-xl shadow-2xl flex items-center gap-2 animate-in fade-in slide-in-from-bottom-2 duration-200">
          <Check className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{toastMessage}</span>
        </span>
      )}

      {/* RIGHT-CLICK CONTEXT MENU POPUP */}
      {contextMenu && (
        <div
          className="fixed z-50 bg-[#1a1b1e] border border-neutral-700 text-white rounded-2xl p-1.5 shadow-2xl w-60 text-xs animate-in fade-in zoom-in-95 duration-150 select-none"
          style={{
            left: Math.min(contextMenu.x, window.innerWidth - 250),
            top: Math.min(contextMenu.y, window.innerHeight - 260),
          }}
          onClick={(e) => e.stopPropagation()}
        >
          <div className="px-2.5 py-1.5 border-b border-neutral-800 text-[10px] font-bold text-indigo-400 uppercase tracking-wider flex items-center justify-between">
            <span>LaTeX Equation Menu</span>
            <Code className="w-3.5 h-3.5 text-neutral-500" />
          </div>

          <button
            onClick={copyLatexSource}
            className="w-full text-left px-2.5 py-2 hover:bg-neutral-800 rounded-xl flex items-center gap-2.5 text-neutral-200 hover:text-white transition-colors cursor-pointer"
          >
            <Copy className="w-3.5 h-3.5 text-indigo-400" />
            <span>Copy LaTeX</span>
          </button>

          {onEdit && (
            <button
              onClick={(e) => {
                e.stopPropagation();
                setContextMenu(null);
                onEdit();
              }}
              className="w-full text-left px-2.5 py-2 hover:bg-neutral-800 rounded-xl flex items-center gap-2.5 text-neutral-200 hover:text-white transition-colors cursor-pointer"
            >
              <Edit3 className="w-3.5 h-3.5 text-indigo-400" />
              <span>Edit Formula</span>
            </button>
          )}

          <button
            onClick={convertToText}
            className="w-full text-left px-2.5 py-2 hover:bg-neutral-800 rounded-xl flex items-center gap-2.5 text-neutral-200 hover:text-white transition-colors cursor-pointer"
          >
            <FileText className="w-3.5 h-3.5 text-cyan-400" />
            <span>Convert to Text</span>
          </button>

          <button
            onClick={copyAsImage}
            className="w-full text-left px-2.5 py-2 hover:bg-neutral-800 rounded-xl flex items-center gap-2.5 text-neutral-200 hover:text-white transition-colors cursor-pointer"
          >
            <ImageIcon className="w-3.5 h-3.5 text-emerald-400" />
            <span>Copy as Image</span>
          </button>

          <div className="my-1 border-t border-neutral-800" />

          <button
            onClick={downloadAsSvg}
            className="w-full text-left px-2.5 py-1.5 hover:bg-neutral-800 rounded-xl flex items-center gap-2 text-neutral-400 hover:text-neutral-200 text-[11px] transition-colors cursor-pointer"
          >
            <Download className="w-3 h-3 text-neutral-400" />
            <span>Save as SVG Vector (.svg)</span>
          </button>

          <button
            onClick={downloadAsPng}
            className="w-full text-left px-2.5 py-1.5 hover:bg-neutral-800 rounded-xl flex items-center gap-2 text-neutral-400 hover:text-neutral-200 text-[11px] transition-colors cursor-pointer"
          >
            <Download className="w-3 h-3 text-neutral-400" />
            <span>Save as PNG Image (.png)</span>
          </button>
        </div>
      )}
    </span>
  );
};

export const KatexRenderer = React.memo(KatexRendererBase, (prev, next) => {
  return (
    prev.math === next.math &&
    prev.displayMode === next.displayMode &&
    prev.className === next.className &&
    prev.textColor === next.textColor &&
    prev.bgColor === next.bgColor &&
    prev.style === next.style &&
    prev.enableInteractiveEditing === next.enableInteractiveEditing &&
    prev.caretIndex === next.caretIndex &&
    prev.activeRange?.start === next.activeRange?.start &&
    prev.activeRange?.end === next.activeRange?.end &&
    Boolean(prev.onEdit) === Boolean(next.onEdit) &&
    Boolean(prev.onElementClick) === Boolean(next.onElementClick) &&
    Boolean(prev.onConvertToText) === Boolean(next.onConvertToText)
  );
});

// Helper to map clicked KaTeX DOM element to exact character index in LaTeX string
function findMathStringPosition(
  math: string,
  text: string,
  type: 'sub' | 'sup' | 'num' | 'den' | 'token',
  event: React.MouseEvent,
  target: HTMLElement
): { caret: number; start: number; end: number } {
  if (!math) return { caret: 0, start: 0, end: 0 };

  let start = -1;
  const escaped = escapeRegex(text);

  if (type === 'sub') {
    // Look for _{...text...} or _text
    const subBraceRegex = new RegExp(`_\\{([^}]*?${escaped}[^}]*?)\\}`);
    const match = math.match(subBraceRegex);
    if (match && match.index !== undefined) {
      const insideText = match[1];
      const textSubIdx = insideText.indexOf(text);
      start = match.index + 2 + (textSubIdx >= 0 ? textSubIdx : 0);
    } else {
      const simpleSub = math.indexOf(`_${text}`);
      if (simpleSub >= 0) start = simpleSub + 1;
    }
  } else if (type === 'sup') {
    // Look for ^{...text...} or ^text
    const supBraceRegex = new RegExp(`\\^\\{([^}]*?${escaped}[^}]*?)\\}`);
    const match = math.match(supBraceRegex);
    if (match && match.index !== undefined) {
      const insideText = match[1];
      const textSupIdx = insideText.indexOf(text);
      start = match.index + 2 + (textSupIdx >= 0 ? textSupIdx : 0);
    } else {
      const simpleSup = math.indexOf(`^${text}`);
      if (simpleSup >= 0) start = simpleSup + 1;
    }
  } else if (type === 'num') {
    const fracMatch = math.match(/\\frac\{([^}]*)\}\{([^}]*)\}/);
    if (fracMatch && fracMatch.index !== undefined) {
      const numText = fracMatch[1];
      const idx = numText.indexOf(text);
      start = fracMatch.index + 6 + (idx >= 0 ? idx : 0);
    }
  } else if (type === 'den') {
    const fracMatch = math.match(/\\frac\{([^}]*)\}\{([^}]*)\}/);
    if (fracMatch && fracMatch.index !== undefined) {
      const numText = fracMatch[1];
      const denText = fracMatch[2];
      const idx = denText.indexOf(text);
      start = fracMatch.index + 6 + numText.length + 2 + (idx >= 0 ? idx : 0);
    }
  }

  // Fallback direct text search in math
  if (start < 0) {
    start = math.indexOf(text);
    if (start < 0) start = 0;
  }

  const rect = target.getBoundingClientRect();
  const relX = event.clientX - rect.left;
  const ratio = Math.max(0, Math.min(1, relX / (rect.width || 1)));
  const charOffset = Math.round(ratio * text.length);

  const caret = Math.min(math.length, start + charOffset);
  const end = Math.min(math.length, start + text.length);

  return { caret, start, end };
}

function escapeRegex(string: string) {
  return string.replace(/[-\/\\^$*+?.()|[\]{}]/g, '\\$&');
}

