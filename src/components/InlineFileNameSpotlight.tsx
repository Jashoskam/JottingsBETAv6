import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'motion/react';

export function ensureDefaultMdExtension(rawName: string, isFolder = false): string {
  const trimmed = rawName.trim();
  if (!trimmed) return '';
  if (isFolder) return trimmed;
  // Preserve explicit file extensions like .md, .py, .ts, .json, .canvas, .txt, etc.
  const withoutTrailingDots = trimmed.replace(/\.+$/, '').trim();
  if (!withoutTrailingDots) return '';
  const hasExtension = /\.[a-zA-Z0-9]{1,12}$/.test(withoutTrailingDots);
  return hasExtension ? withoutTrailingDots : `${withoutTrailingDots}.md`;
}

export interface InlineFileNameSpotlightProps {
  isOpen: boolean;
  targetRef: React.RefObject<HTMLElement | null>;
  mode: 'createFile' | 'rename';
  isFolder?: boolean;
  currentValue: string;
  onBackdropClick: () => void;
}

interface SpotlightRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

export const InlineFileNameSpotlight: React.FC<InlineFileNameSpotlightProps> = ({
  isOpen,
  targetRef,
  mode,
  isFolder = false,
  currentValue,
  onBackdropClick,
}) => {
  const [rect, setRect] = useState<SpotlightRect | null>(null);

  useEffect(() => {
    if (!isOpen) {
      setRect(null);
      return;
    }

    let rafId = 0;
    let framesLeft = 20;

    const measure = () => {
      const el = targetRef.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) {
        setRect({
          top: r.top,
          left: r.left,
          width: r.width,
          height: r.height,
        });
      }
    };

    const tick = () => {
      measure();
      if (framesLeft > 0) {
        framesLeft -= 1;
        rafId = window.requestAnimationFrame(tick);
      }
    };

    measure();
    rafId = window.requestAnimationFrame(tick);

    let roRafId = 0;
    const handleSync = () => {
      if (roRafId) window.cancelAnimationFrame(roRafId);
      roRafId = window.requestAnimationFrame(() => {
        roRafId = 0;
        measure();
      });
    };
    window.addEventListener('resize', handleSync);
    window.addEventListener('scroll', handleSync, true);

    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined' && targetRef.current) {
      observer = new ResizeObserver(handleSync);
      observer.observe(targetRef.current);
    }

    return () => {
      window.cancelAnimationFrame(rafId);
      if (roRafId) window.cancelAnimationFrame(roRafId);
      window.removeEventListener('resize', handleSync);
      window.removeEventListener('scroll', handleSync, true);
      observer?.disconnect();
    };
  }, [isOpen, targetRef]);

  if (!isOpen || typeof document === 'undefined') return null;

  const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800;

  const padX = 5;
  const padY = 4;
  const cutoutTop = rect ? Math.max(0, rect.top - padY) : 0;
  const cutoutLeft = rect ? Math.max(0, rect.left - padX) : 0;
  const cutoutWidth = rect ? Math.min(vw - cutoutLeft, rect.width + padX * 2) : 0;
  const cutoutHeight = rect ? Math.min(vh - cutoutTop, rect.height + padY * 2) : 0;
  const cutoutRight = cutoutLeft + cutoutWidth;
  const cutoutBottom = cutoutTop + cutoutHeight;

  const placeRight = rect ? vw - cutoutRight >= 260 : true;
  const calloutTop = rect
    ? placeRight
      ? Math.max(16, Math.min(vh - 120, cutoutTop - 22))
      : Math.min(vh - 110, cutoutBottom + 14)
    : 120;
  const calloutLeft = rect
    ? placeRight
      ? cutoutRight + 16
      : Math.max(16, Math.min(vw - 260, cutoutLeft + 6))
    : 280;

  const trimmed = currentValue.trim();
  const resolvedPreview = trimmed ? ensureDefaultMdExtension(trimmed, isFolder) : '';
  const willAutoAppendMd =
    !isFolder && Boolean(trimmed) && resolvedPreview.toLowerCase() !== trimmed.toLowerCase();

  const headline =
    mode === 'createFile'
      ? 'Type the file name'
      : isFolder
      ? 'Type the new folder name'
      : 'Type the new file name';

  const helperLine = isFolder
    ? 'Press Enter to save · Esc to cancel'
    : 'No extension? Automatically saved as .md · Enter to save';

  const backdropClass =
    'fixed bg-slate-950/48 dark:bg-black/62 backdrop-blur-[6px] transition-opacity duration-150 cursor-pointer';

  return createPortal(
    <div
      className="fixed inset-0 z-[155] pointer-events-none select-none"
      role="presentation"
    >
      {/* 4-Panel Cutout Blur Backdrop so ONLY the inline input stays razor-sharp & interactive */}
      {rect ? (
        <>
          <div
            onMouseDown={(e) => {
              e.preventDefault();
              onBackdropClick();
            }}
            className={`${backdropClass} pointer-events-auto`}
            style={{ top: 0, left: 0, right: 0, height: `${cutoutTop}px` }}
          />
          <div
            onMouseDown={(e) => {
              e.preventDefault();
              onBackdropClick();
            }}
            className={`${backdropClass} pointer-events-auto`}
            style={{
              top: `${cutoutTop}px`,
              left: 0,
              width: `${cutoutLeft}px`,
              height: `${cutoutHeight}px`,
            }}
          />
          <div
            onMouseDown={(e) => {
              e.preventDefault();
              onBackdropClick();
            }}
            className={`${backdropClass} pointer-events-auto`}
            style={{
              top: `${cutoutTop}px`,
              left: `${cutoutRight}px`,
              right: 0,
              height: `${cutoutHeight}px`,
            }}
          />
          <div
            onMouseDown={(e) => {
              e.preventDefault();
              onBackdropClick();
            }}
            className={`${backdropClass} pointer-events-auto`}
            style={{ top: `${cutoutBottom}px`, left: 0, right: 0, bottom: 0 }}
          />

          {/* Glowing Cutout Focus Ring around the active inline file row */}
          <div
            aria-hidden="true"
            className="fixed pointer-events-none rounded-xl ring-2 ring-amber-400/95 shadow-[0_0_0_4px_rgba(251,191,36,0.22),0_12px_34px_rgba(15,23,42,0.45)]"
            style={{
              top: `${cutoutTop}px`,
              left: `${cutoutLeft}px`,
              width: `${cutoutWidth}px`,
              height: `${cutoutHeight}px`,
            }}
          />

          {/* Hand-drawn Curved Arrow + Cursive Instruction */}
          <motion.div
            initial={{ opacity: 0, x: placeRight ? 10 : 0, y: placeRight ? 0 : 8 }}
            animate={{ opacity: 1, x: 0, y: 0 }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            className="fixed pointer-events-none flex items-start gap-2.5 max-w-[290px]"
            style={{ top: `${calloutTop}px`, left: `${calloutLeft}px` }}
          >
            {placeRight ? (
              <svg
                viewBox="0 0 74 44"
                fill="none"
                aria-hidden="true"
                className="w-16 h-10 shrink-0 mt-2 text-amber-300 drop-shadow-[0_2px_8px_rgba(0,0,0,0.65)] overflow-visible"
              >
                <motion.path
                  d="M 70 10 C 48 6, 26 14, 7 29"
                  stroke="currentColor"
                  strokeWidth="2.8"
                  strokeLinecap="round"
                  initial={{ pathLength: 0 }}
                  animate={{ pathLength: 1 }}
                  transition={{ duration: 0.36, ease: [0.22, 1, 0.36, 1] }}
                />
                <motion.path
                  d="M 18 29 L 5 30 L 11 18"
                  stroke="currentColor"
                  strokeWidth="2.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  initial={{ pathLength: 0 }}
                  animate={{ pathLength: 1 }}
                  transition={{ duration: 0.2, delay: 0.22 }}
                />
              </svg>
            ) : (
              <svg
                viewBox="0 0 44 46"
                fill="none"
                aria-hidden="true"
                className="w-9 h-10 shrink-0 -mt-1 text-amber-300 drop-shadow-[0_2px_8px_rgba(0,0,0,0.65)] overflow-visible"
              >
                <motion.path
                  d="M 26 42 C 26 26, 20 15, 11 6"
                  stroke="currentColor"
                  strokeWidth="2.8"
                  strokeLinecap="round"
                  initial={{ pathLength: 0 }}
                  animate={{ pathLength: 1 }}
                  transition={{ duration: 0.34, ease: [0.22, 1, 0.36, 1] }}
                />
                <motion.path
                  d="M 8 17 L 10 4 L 21 10"
                  stroke="currentColor"
                  strokeWidth="2.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  initial={{ pathLength: 0 }}
                  animate={{ pathLength: 1 }}
                  transition={{ duration: 0.2, delay: 0.2 }}
                />
              </svg>
            )}

            <div className="space-y-1 drop-shadow-[0_2px_12px_rgba(0,0,0,0.85)]">
              <div
                style={{ fontFamily: "'Patrick Hand', 'Comic Sans MS', cursive" }}
                className="text-[22px] leading-tight text-white tracking-wide -rotate-1"
              >
                <span className="inline-block px-2 py-0.5 rounded-md bg-amber-400/90 text-slate-950 font-bold -skew-x-6">
                  <span className="inline-block skew-x-6">{headline}</span>
                </span>
              </div>
              <p
                style={{ fontFamily: "'Patrick Hand', 'Comic Sans MS', cursive" }}
                className="text-[15px] leading-snug text-amber-100/95 pl-0.5"
              >
                {helperLine}
              </p>
              {willAutoAppendMd && (
                <div className="inline-flex items-center gap-1.5 text-[11px] font-mono text-emerald-200 bg-slate-950/85 border border-emerald-400/40 px-2 py-0.5 rounded-md">
                  <span className="text-slate-400">Saves as</span>
                  <span className="font-semibold text-emerald-300 truncate max-w-[180px]">
                    {resolvedPreview}
                  </span>
                </div>
              )}
            </div>
          </motion.div>
        </>
      ) : null}
    </div>,
    document.body
  );
};
