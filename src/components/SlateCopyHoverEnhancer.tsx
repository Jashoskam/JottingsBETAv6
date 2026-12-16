import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Copy } from 'lucide-react';
import { useAppTheme } from '../context/ThemeContext';

interface HoverCopyTarget {
  el: HTMLElement;
  rect: DOMRect;
  text: string;
}

const EXCLUDED_TAGS = new Set([
  'html',
  'body',
  'main',
  'header',
  'aside',
  'footer',
  'nav',
  'form',
  'section',
  'table',
  'thead',
  'tbody',
  'tr',
  'input',
  'textarea',
  'select',
  'option',
  'button',
  'a',
  'svg',
]);

const EXCLUDED_CLASSES = [
  'min-h-screen',
  'h-screen',
  'h-full',
  'fixed',
  'sticky',
  'inset-0',
];

const TOPBAR_ANCESTOR_SELECTOR =
  'header, nav, [role="banner"], [role="menubar"], [role="tablist"], [role="toolbar"], [data-topbar="true"], [data-slate-copy-ignore="true"]';

function extractCopyableText(el: HTMLElement): string {
  // Prefer raw TeX source when hovering KaTeX formulas
  const texAnnotations = el.querySelectorAll('annotation[encoding="application/x-tex"]');
  if (texAnnotations.length > 0 && el.classList.contains('katex-interactive-container')) {
    const tex = Array.from(texAnnotations)
      .map((node) => node.textContent?.trim() || '')
      .filter(Boolean)
      .join(' ');
    if (tex) return tex;
  }

  // Clone-free clean text extraction ignoring screen-reader/hidden mathML duplicates
  const clone = el.cloneNode(true) as HTMLElement;
  clone.querySelectorAll('.katex-mathml, [aria-hidden="true"], [data-slate-copy-overlay="true"]').forEach((n) => n.remove());
  const raw = (clone.innerText || clone.textContent || '').trim();
  if (el.tagName.toLowerCase() === 'pre') {
    return raw;
  }
  return raw.replace(/\n{3,}/g, '\n\n');
}

function isEligibleSlateElement(el: HTMLElement): boolean {
  if (!el.classList.contains('text-slate-900')) return false;
  const tag = el.tagName.toLowerCase();
  if (EXCLUDED_TAGS.has(tag)) return false;

  if (
    el.isContentEditable ||
    el.getAttribute('contenteditable') === 'true' ||
    el.getAttribute('aria-hidden') === 'true' ||
    el.getAttribute('data-topbar') === 'true' ||
    el.getAttribute('data-slate-copy-ignore') === 'true' ||
    el.getAttribute('data-morph-overlay') === 'true'
  ) {
    return false;
  }

  const role = el.getAttribute('role');
  if (
    role === 'button' ||
    role === 'tab' ||
    role === 'menuitem' ||
    role === 'dialog' ||
    role === 'banner' ||
    role === 'menubar' ||
    role === 'tablist' ||
    role === 'toolbar'
  ) {
    return false;
  }

  for (const cls of EXCLUDED_CLASSES) {
    if (el.classList.contains(cls)) return false;
  }

  // Never attach copy buttons to any topbar, navbar, tabstrip, tooltip, or morph overlay
  if (
    el.matches(TOPBAR_ANCESTOR_SELECTOR) ||
    el.closest(TOPBAR_ANCESTOR_SELECTOR) ||
    el.closest('[data-slate-copy-overlay="true"]') ||
    el.closest('.jl-custom-tooltip') ||
    el.closest('[data-morph-overlay="true"]')
  ) {
    return false;
  }

  if (el.querySelector('[data-pdf-block="true"]') || el.id === 'main-document-workspace-canvas') {
    return false;
  }

  const rect = el.getBoundingClientRect();
  if (rect.width < 12 || rect.height < 12) return false;
  // Guard against broad full-width chrome/topbar wrappers and page wrappers
  if (tag === 'div' && el.classList.contains('w-full') && rect.height < 120 && rect.width > 400) return false;
  if (tag === 'div' && rect.width > 640 && rect.height > 320) return false;
  if (rect.width > window.innerWidth * 0.92 && rect.height > window.innerHeight * 0.55) return false;

  const text = extractCopyableText(el);
  if (!text) return false;

  return true;
}

function findSlateCopyHost(start: EventTarget | null): HoverCopyTarget | null {
  if (!(start instanceof Element)) return null;
  if (start.closest('[data-slate-copy-overlay="true"]')) return null;
  if (start.closest(TOPBAR_ANCESTOR_SELECTOR)) return null;

  let cur: Element | null = start;
  while (cur && cur !== document.documentElement) {
    if (cur instanceof HTMLElement && isEligibleSlateElement(cur)) {
      return {
        el: cur,
        rect: cur.getBoundingClientRect(),
        text: extractCopyableText(cur),
      };
    }
    cur = cur.parentElement;
  }
  return null;
}

async function copyTextWithFallback(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below
  }

  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.top = '-9999px';
    textarea.style.left = '-9999px';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export const SlateCopyHoverEnhancer: React.FC = () => {
  const { theme } = useAppTheme();
  const darkMode = theme === 'dark';

  const [target, setTarget] = useState<HoverCopyTarget | null>(null);
  const [copied, setCopied] = useState(false);
  const [coords, setCoords] = useState<{ top: number; left: number }>({
    top: -9999,
    left: -9999,
  });

  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const activeElRef = useRef<HTMLElement | null>(null);
  const hideTimerRef = useRef<number | null>(null);
  const copiedTimerRef = useRef<number | null>(null);
  const isPointerOverButtonRef = useRef(false);

  const clearHideTimer = useCallback(() => {
    if (hideTimerRef.current !== null) {
      window.clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
  }, []);

  const clearActiveMarker = useCallback((el: HTMLElement | null) => {
    if (el && el.isConnected) {
      el.removeAttribute('data-slate-hover-active');
    }
  }, []);

  const dismiss = useCallback(() => {
    clearHideTimer();
    clearActiveMarker(activeElRef.current);
    activeElRef.current = null;
    isPointerOverButtonRef.current = false;
    setTarget(null);
    setCopied(false);
  }, [clearActiveMarker, clearHideTimer]);

  const scheduleDismiss = useCallback(
    (delay = 140) => {
      clearHideTimer();
      hideTimerRef.current = window.setTimeout(() => {
        if (isPointerOverButtonRef.current) return;
        dismiss();
      }, delay);
    },
    [clearHideTimer, dismiss]
  );

  useEffect(() => {
    const handleMouseOver = (ev: MouseEvent) => {
      const targetNode = ev.target;
      if (targetNode instanceof Element && targetNode.closest('[data-slate-copy-overlay="true"]')) {
        clearHideTimer();
        return;
      }

      const found = findSlateCopyHost(targetNode);
      if (!found) {
        if (
          activeElRef.current &&
          targetNode instanceof Node &&
          !activeElRef.current.contains(targetNode)
        ) {
          scheduleDismiss(120);
        }
        return;
      }

      clearHideTimer();

      if (activeElRef.current === found.el) {
        setTarget((prev) =>
          prev
            ? { ...prev, rect: found.el.getBoundingClientRect(), text: found.text }
            : found
        );
        return;
      }

      clearActiveMarker(activeElRef.current);
      activeElRef.current = found.el;
      found.el.setAttribute('data-slate-hover-active', 'true');
      setCopied(false);
      setTarget(found);
    };

    const handleMouseOut = (ev: MouseEvent) => {
      const active = activeElRef.current;
      if (!active) return;

      const related = ev.relatedTarget;
      if (related instanceof Element) {
        if (active.contains(related) || related.closest('[data-slate-copy-overlay="true"]')) {
          return;
        }
      }
      scheduleDismiss(140);
    };

    const handleScrollOrResize = () => {
      if (!activeElRef.current || !activeElRef.current.isConnected) {
        dismiss();
        return;
      }
      const rect = activeElRef.current.getBoundingClientRect();
      setTarget((prev) => (prev ? { ...prev, rect } : null));
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') dismiss();
    };

    document.addEventListener('mouseover', handleMouseOver, true);
    document.addEventListener('mouseout', handleMouseOut, true);
    document.addEventListener('scroll', handleScrollOrResize, true);
    window.addEventListener('resize', handleScrollOrResize);
    window.addEventListener('blur', dismiss);
    window.addEventListener('keydown', handleKeyDown, true);

    return () => {
      clearHideTimer();
      if (copiedTimerRef.current !== null) {
        window.clearTimeout(copiedTimerRef.current);
      }
      clearActiveMarker(activeElRef.current);
      document.removeEventListener('mouseover', handleMouseOver, true);
      document.removeEventListener('mouseout', handleMouseOut, true);
      document.removeEventListener('scroll', handleScrollOrResize, true);
      window.removeEventListener('resize', handleScrollOrResize);
      window.removeEventListener('blur', dismiss);
      window.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [clearActiveMarker, clearHideTimer, dismiss, scheduleDismiss]);

  useLayoutEffect(() => {
    if (!target || !buttonRef.current) return;
    const btnRect = buttonRef.current.getBoundingClientRect();
    const { rect } = target;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const margin = 8;

    let left = rect.right - btnRect.width - 4;
    if (rect.width < 110) {
      left = rect.right + 6;
    }
    left = Math.max(margin, Math.min(vw - btnRect.width - margin, left));

    let top = rect.top - btnRect.height - 6;
    if (top < margin) {
      top = Math.min(vh - btnRect.height - margin, rect.top + 4);
    }

    setCoords({ top, left });
  }, [target, copied]);

  const handleCopyClick = async (e: React.MouseEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (!target) return;

    const latestText = target.el.isConnected ? extractCopyableText(target.el) : target.text;
    const success = await copyTextWithFallback(latestText || target.text);
    if (!success) return;

    setCopied(true);
    if (copiedTimerRef.current !== null) {
      window.clearTimeout(copiedTimerRef.current);
    }
    copiedTimerRef.current = window.setTimeout(() => {
      setCopied(false);
    }, 1700);
  };

  if (!target || typeof document === 'undefined') return null;

  return createPortal(
    <button
      ref={buttonRef}
      type="button"
      data-slate-copy-overlay="true"
      onClick={handleCopyClick}
      onMouseDown={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
      onMouseEnter={() => {
        isPointerOverButtonRef.current = true;
        clearHideTimer();
      }}
      onMouseLeave={(ev) => {
        isPointerOverButtonRef.current = false;
        const related = ev.relatedTarget;
        if (related instanceof Node && target.el.contains(related)) {
          return;
        }
        scheduleDismiss(130);
      }}
      aria-label={copied ? 'Copied to clipboard' : 'Copy text to clipboard'}
      style={{ top: coords.top, left: coords.left }}
      className={`jl-slate-copy-btn fixed z-[99998] inline-flex items-center gap-1.5 rounded-lg border px-2 py-1 text-[11px] font-medium leading-none tracking-[-0.005em] shadow-md backdrop-blur-md transition-all duration-200 cursor-pointer select-none ${
        copied
          ? darkMode
            ? 'border-emerald-400/45 bg-emerald-950/95 text-emerald-300 shadow-emerald-950/60 jl-copy-pop'
            : 'border-emerald-500/45 bg-emerald-50/95 text-emerald-700 shadow-emerald-600/15 jl-copy-pop'
          : darkMode
          ? 'border-white/15 bg-[#151917]/95 text-neutral-200 hover:border-white/30 hover:bg-[#1c221f] shadow-black/50'
          : 'border-black/12 bg-white/95 text-slate-700 hover:border-slate-300 hover:text-slate-950 hover:bg-white shadow-slate-900/12'
      }`}
    >
      {copied ? (
        <span className="inline-flex items-center justify-center w-3.5 h-3.5">
          <svg
            viewBox="0 0 16 16"
            fill="none"
            className="w-3.5 h-3.5 text-emerald-500 dark:text-emerald-400"
            aria-hidden="true"
          >
            <path
              d="M3.5 8.5L6.5 11.5L12.5 4.5"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="jl-checkmark-path"
            />
          </svg>
        </span>
      ) : (
        <Copy className="w-3 h-3 opacity-80" strokeWidth={2} />
      )}
      <span>{copied ? 'Copied' : 'Copy'}</span>
    </button>,
    document.body
  );
};
