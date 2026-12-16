import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useAppTheme } from '../context/ThemeContext';

interface TooltipState {
  text: string;
  target: HTMLElement;
  rect: DOMRect;
}

function parseTooltipContent(raw: string): { main: string; shortcut?: string; secondary?: string } {
  const trimmed = raw.trim();
  const pipeParts = trimmed.split('|').map((s) => s.trim()).filter(Boolean);
  const head = pipeParts[0] || trimmed;
  const secondary = pipeParts.length > 1 ? pipeParts.slice(1).join(' · ') : undefined;

  // Match concise shortcut hints in parentheses at the end, e.g. "Select (V)", "Search canvas (Cmd/Ctrl+F)"
  const match = head.match(/^(.*?)\s*\(([^()]{1,18})\)$/);
  if (match && match[1].trim().length > 0) {
    return { main: match[1].trim(), shortcut: match[2].trim(), secondary };
  }
  return { main: head, secondary };
}

function findTooltipHost(start: EventTarget | null): { el: HTMLElement; text: string } | null {
  if (!(start instanceof Element)) return null;
  let cur: Element | null = start;
  while (cur && cur !== document.documentElement) {
    if (cur instanceof HTMLElement) {
      const tag = cur.tagName.toLowerCase();
      // Preserve HTML citation metadata tags and SVG <title> nodes
      if (tag !== 'cite') {
        const nativeTitle = cur.getAttribute('title');
        if (nativeTitle && nativeTitle.trim().length > 0) {
          const clean = nativeTitle.trim();
          cur.setAttribute('data-tooltip', clean);
          if (!cur.getAttribute('aria-label')) {
            cur.setAttribute('aria-label', clean);
          }
          cur.removeAttribute('title');
          return { el: cur, text: clean };
        }
        const customTip = cur.getAttribute('data-tooltip');
        if (customTip && customTip.trim().length > 0) {
          return { el: cur, text: customTip.trim() };
        }
      }
    }
    cur = cur.parentElement;
  }
  return null;
}

export const GlobalCustomTooltip: React.FC = () => {
  const { theme } = useAppTheme();
  const darkMode = theme === 'dark';
  const [tooltip, setTooltip] = useState<TooltipState | null>(null);
  const [coords, setCoords] = useState<{ top: number; left: number; placement: 'top' | 'bottom'; arrowOffset: number }>({
    top: -9999,
    left: -9999,
    placement: 'top',
    arrowOffset: 0,
  });
  const tipRef = useRef<HTMLDivElement | null>(null);
  const showTimerRef = useRef<number | null>(null);
  const activeHostRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const clearPending = () => {
      if (showTimerRef.current !== null) {
        window.clearTimeout(showTimerRef.current);
        showTimerRef.current = null;
      }
    };

    const hideTooltip = () => {
      clearPending();
      activeHostRef.current = null;
      setTooltip(null);
    };

    const handlePointerEnter = (ev: Event) => {
      const found = findTooltipHost(ev.target);
      if (!found) {
        if (activeHostRef.current && ev.target instanceof Node && !activeHostRef.current.contains(ev.target)) {
          hideTooltip();
        }
        return;
      }
      if (activeHostRef.current === found.el) {
        // Keep text synced in case label is dynamic
        setTooltip((prev) => (prev && prev.text !== found.text ? { ...prev, text: found.text } : prev));
        return;
      }

      clearPending();
      const hadVisible = Boolean(activeHostRef.current);
      activeHostRef.current = found.el;
      const delay = hadVisible ? 20 : 90;

      showTimerRef.current = window.setTimeout(() => {
        if (!found.el.isConnected) return;
        const rect = found.el.getBoundingClientRect();
        if (rect.width === 0 && rect.height === 0) return;
        setTooltip({
          text: found.text,
          target: found.el,
          rect,
        });
      }, delay);
    };

    const handleMouseOut = (ev: MouseEvent) => {
      const active = activeHostRef.current;
      if (!active) return;
      const related = ev.relatedTarget;
      if (related instanceof Node && active.contains(related)) return;
      hideTooltip();
    };

    document.addEventListener('mouseover', handlePointerEnter, true);
    document.addEventListener('focusin', handlePointerEnter, true);
    document.addEventListener('mouseout', handleMouseOut, true);
    document.addEventListener('focusout', hideTooltip, true);
    document.addEventListener('pointerdown', hideTooltip, true);
    document.addEventListener('scroll', hideTooltip, true);
    window.addEventListener('blur', hideTooltip);

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') hideTooltip();
    };
    window.addEventListener('keydown', handleKeyDown, true);

    return () => {
      clearPending();
      document.removeEventListener('mouseover', handlePointerEnter, true);
      document.removeEventListener('focusin', handlePointerEnter, true);
      document.removeEventListener('mouseout', handleMouseOut, true);
      document.removeEventListener('focusout', hideTooltip, true);
      document.removeEventListener('pointerdown', hideTooltip, true);
      document.removeEventListener('scroll', hideTooltip, true);
      window.removeEventListener('blur', hideTooltip);
      window.removeEventListener('keydown', handleKeyDown, true);
    };
  }, []);

  useLayoutEffect(() => {
    if (!tooltip || !tipRef.current) return;
    const tipRect = tipRef.current.getBoundingClientRect();
    const { rect } = tooltip;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const margin = 10;
    const gap = 8;

    const targetCenterX = rect.left + rect.width / 2;
    let left = targetCenterX - tipRect.width / 2;
    left = Math.max(margin, Math.min(vw - tipRect.width - margin, left));

    let placement: 'top' | 'bottom' = 'top';
    let top = rect.top - tipRect.height - gap;
    if (top < margin) {
      const belowTop = rect.bottom + gap;
      if (belowTop + tipRect.height <= vh - margin) {
        placement = 'bottom';
        top = belowTop;
      } else {
        top = margin;
      }
    }

    const arrowOffset = Math.max(10, Math.min(tipRect.width - 10, targetCenterX - left));
    setCoords({ top, left, placement, arrowOffset });
  }, [tooltip]);

  if (!tooltip || typeof document === 'undefined') return null;

  const parsed = parseTooltipContent(tooltip.text);

  return createPortal(
    <div
      ref={tipRef}
      role="tooltip"
      style={{ top: coords.top, left: coords.left }}
      className={`jl-custom-tooltip pointer-events-none fixed z-[99999] max-w-[290px] rounded-lg border px-2.5 py-1.5 text-[11.5px] leading-snug shadow-xl backdrop-blur-md ${
        darkMode
          ? 'border-white/15 bg-[#151917]/95 text-neutral-100 shadow-black/50'
          : 'border-black/12 bg-white/95 text-[#141715] shadow-slate-900/12'
      }`}
    >
      {/* Pointer caret */}
      <span
        aria-hidden="true"
        style={{ left: coords.arrowOffset }}
        className={`absolute h-2 w-2 -translate-x-1/2 rotate-45 border ${
          coords.placement === 'top'
            ? '-bottom-[5px] border-t-0 border-l-0'
            : '-top-[5px] border-r-0 border-b-0'
        } ${darkMode ? 'border-white/15 bg-[#151917]' : 'border-black/12 bg-white'}`}
      />
      <div className="relative flex items-center gap-2">
        <span className="font-medium tracking-[-0.005em]">{parsed.main}</span>
        {parsed.shortcut && (
          <kbd
            className={`shrink-0 rounded border px-1.5 py-0.5 font-mono text-[10px] font-medium tabular-nums ${
              darkMode
                ? 'border-white/15 bg-white/[0.08] text-emerald-300'
                : 'border-black/10 bg-neutral-100 text-[#2E6F4E]'
            }`}
          >
            {parsed.shortcut}
          </kbd>
        )}
      </div>
      {parsed.secondary && (
        <div className={`mt-0.5 text-[10.5px] ${darkMode ? 'text-neutral-400' : 'text-neutral-500'}`}>
          {parsed.secondary}
        </div>
      )}
    </div>,
    document.body
  );
};
