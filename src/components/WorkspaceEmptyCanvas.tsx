import React, { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { motion, MotionConfig } from 'motion/react';
import { Mic, PanelLeftOpen, Plus } from 'lucide-react';

interface WorkspaceEmptyCanvasProps {
  userName?: string | null;
  wsDocCount: number;
  isLeftPanelOpen: boolean;
  onOpenSidebar: () => void;
  onNewJotting: () => void;
  onOpenQuickVoice: () => void;
}

interface ArrowGeometry {
  path: string;
  head: string;
}

interface LabeledArrowGeometry extends ArrowGeometry {
  labelX: number;
  labelY: number;
  alignRight?: boolean;
  text: string;
}

interface MeasuredGuides {
  width: number;
  height: number;
  centerArrow: ArrowGeometry | null;
  tabArrow: LabeledArrowGeometry | null;
  sidebarArrow: LabeledArrowGeometry | null;
}

const clamp = (val: number, min: number, max: number) =>
  max <= min ? min : Math.min(Math.max(val, min), max);

const buildArrowHead = (
  tipX: number,
  tipY: number,
  fromX: number,
  fromY: number,
  size = 8
): string => {
  const angle = Math.atan2(tipY - fromY, tipX - fromX);
  const spread = 0.6;
  const x1 = tipX - size * Math.cos(angle - spread);
  const y1 = tipY - size * Math.sin(angle - spread);
  const x2 = tipX - size * Math.cos(angle + spread);
  const y2 = tipY - size * Math.sin(angle + spread);
  return `M ${x1.toFixed(1)} ${y1.toFixed(1)} L ${tipX.toFixed(1)} ${tipY.toFixed(1)} L ${x2.toFixed(1)} ${y2.toFixed(1)}`;
};

function getSimpleGreeting(userName?: string | null): string {
  const hour = new Date().getHours();
  const base =
    hour >= 5 && hour < 12
      ? 'Good morning'
      : hour >= 12 && hour < 17
      ? 'Good afternoon'
      : 'Good evening';
  const cleaned = (userName || '').trim();
  const first = cleaned.includes('@')
    ? cleaned.split('@')[0].split(/[._-]+/)[0] || ''
    : cleaned.split(/\s+/)[0] || '';
  const display = first ? first.charAt(0).toUpperCase() + first.slice(1) : '';
  return display ? `${base}, ${display}` : 'Ready when you are';
}

export const WorkspaceEmptyCanvas: React.FC<WorkspaceEmptyCanvasProps> = ({
  userName,
  wsDocCount,
  isLeftPanelOpen,
  onOpenSidebar,
  onNewJotting,
  onOpenQuickVoice,
}) => {
  const canvasRef = useRef<HTMLDivElement>(null);
  const heroRef = useRef<HTMLDivElement>(null);
  const subtitleRef = useRef<HTMLParagraphElement>(null);
  const newJottingBtnRef = useRef<HTMLButtonElement>(null);

  const [guides, setGuides] = useState<MeasuredGuides>({
    width: 0,
    height: 0,
    centerArrow: null,
    tabArrow: null,
    sidebarArrow: null,
  });

  const headline = getSimpleGreeting(userName);

  const measureGuides = useCallback(() => {
    const canvasEl = canvasRef.current;
    const heroEl = heroRef.current;
    const anchorEl = subtitleRef.current;
    const newBtnEl = newJottingBtnRef.current;
    if (!canvasEl || !heroEl || !anchorEl || !newBtnEl) return;

    const cRect = canvasEl.getBoundingClientRect();
    if (cRect.width < 120 || cRect.height < 160) return;

    const hRect = heroEl.getBoundingClientRect();
    const sRect = anchorEl.getBoundingClientRect();
    const bRect = newBtnEl.getBoundingClientRect();

    const heroLeft = hRect.left - cRect.left;
    const heroTop = hRect.top - cRect.top;
    const subCenterX = sRect.left + sRect.width / 2 - cRect.left;
    const subBottom = sRect.bottom - cRect.top;
    const btnCenterX = bRect.left + bRect.width / 2 - cRect.left;
    const btnTop = bRect.top - cRect.top;

    // 1. Centerpiece sweeping S-curve pointing straight onto the + New Jotting button
    let centerArrow: ArrowGeometry | null = null;
    const startY = subBottom + 10;
    const endY = btnTop - 8;
    const dy = endY - startY;
    if (dy >= 40) {
      const sx = clamp(subCenterX - 18, 24, cRect.width - 24);
      const ex = clamp(btnCenterX, 24, cRect.width - 24);
      const bellyX = Math.max(20, Math.min(sx, ex) - 48);
      const midX = (sx + ex) / 2 + 20;
      const midY = startY + dy * 0.62;
      const c1x = bellyX;
      const c1y = startY + dy * 0.36;
      const c2x = bellyX + 24;
      const c2y = startY + dy * 0.68;
      const c3x = Math.min(cRect.width - 20, 2 * midX - c2x);
      const c3y = 2 * midY - c2y;
      const c4x = Math.min(cRect.width - 20, ex + 16);
      const c4y = endY - dy * 0.28;

      centerArrow = {
        path: `M ${sx.toFixed(1)} ${startY.toFixed(1)} C ${c1x.toFixed(1)} ${c1y.toFixed(1)}, ${c2x.toFixed(1)} ${c2y.toFixed(1)}, ${midX.toFixed(1)} ${midY.toFixed(1)} C ${c3x.toFixed(1)} ${c3y.toFixed(1)}, ${c4x.toFixed(1)} ${c4y.toFixed(1)}, ${ex.toFixed(1)} ${endY.toFixed(1)}`,
        head: buildArrowHead(ex, endY, c4x, c4y, 8),
      };
    }

    // 2. Top tab-bar "+" New Tab guide
    let tabArrow: LabeledArrowGeometry | null = null;
    const tabNewBtn = document.querySelector('[data-guide-target="tabbar-new-tab"]');
    if (tabNewBtn && heroTop > 102 && cRect.width >= 480) {
      const tRect = tabNewBtn.getBoundingClientRect();
      const targetCx = tRect.left + tRect.width / 2 - cRect.left;
      const isVisible =
        tRect.width >= 12 &&
        tRect.height >= 12 &&
        targetCx >= 14 &&
        targetCx <= cRect.width - 14 &&
        tRect.left >= cRect.left - 4 &&
        tRect.right <= cRect.right + 4;

      if (isVisible) {
        const ex = targetCx;
        const ey = 8;
        const sy = clamp(heroTop - 38, 46, 72);

        if (ex + 205 <= cRect.width) {
          const sx = ex + 60;
          const c1x = sx - 32;
          const c1y = sy - 4;
          const c2x = ex + 6;
          const c2y = sy - 26;
          tabArrow = {
            path: `M ${sx.toFixed(1)} ${sy.toFixed(1)} C ${c1x.toFixed(1)} ${c1y.toFixed(1)}, ${c2x.toFixed(1)} ${c2y.toFixed(1)}, ${ex.toFixed(1)} ${ey.toFixed(1)}`,
            head: buildArrowHead(ex, ey, c2x, c2y, 7),
            labelX: sx + 8,
            labelY: sy - 9,
            text: 'Quick create from tab bar',
          };
        } else if (ex - 205 >= 16) {
          const sx = ex - 60;
          const c1x = sx + 32;
          const c1y = sy - 4;
          const c2x = ex - 6;
          const c2y = sy - 26;
          tabArrow = {
            path: `M ${sx.toFixed(1)} ${sy.toFixed(1)} C ${c1x.toFixed(1)} ${c1y.toFixed(1)}, ${c2x.toFixed(1)} ${c2y.toFixed(1)}, ${ex.toFixed(1)} ${ey.toFixed(1)}`,
            head: buildArrowHead(ex, ey, c2x, c2y, 7),
            labelX: sx - 8,
            labelY: sy - 9,
            alignRight: true,
            text: 'Quick create from tab bar',
          };
        }
      }
    }

    // 3. Sidebar guide arrow
    let sidebarArrow: LabeledArrowGeometry | null = null;
    if (cRect.width >= 540) {
      const sidebarTarget = document.querySelector(
        isLeftPanelOpen
          ? '[data-guide-target="sidebar-files"]'
          : '[data-guide-target="sidebar-expand"]'
      );
      const sidebarLabel = isLeftPanelOpen
        ? 'Pick a jotting in the sidebar'
        : 'Expand sidebar files';

      let desiredY = isLeftPanelOpen ? Math.min(cRect.height * 0.34, 210) : 28;
      if (sidebarTarget) {
        const sTargetRect = sidebarTarget.getBoundingClientRect();
        if (sTargetRect.height > 8) {
          desiredY = isLeftPanelOpen
            ? sTargetRect.top - cRect.top + Math.min(72, sTargetRect.height * 0.22)
            : sTargetRect.top + sTargetRect.height / 2 - cRect.top;
        }
      }

      const leftGutter = heroLeft;
      const minTopY = tabArrow ? 108 : 26;

      if (leftGutter >= 218) {
        const ey = clamp(desiredY, minTopY, cRect.height - 44);
        const ex = 10;
        const labelMaxLeft = leftGutter - 134;
        const sx = clamp(92, 68, labelMaxLeft);
        const sy = clamp(ey - 16, minTopY, cRect.height - 56);
        const c1x = sx - 32;
        const c1y = sy - 8;
        const c2x = ex + 42;
        const c2y = ey + 18;

        sidebarArrow = {
          path: `M ${sx.toFixed(1)} ${sy.toFixed(1)} C ${c1x.toFixed(1)} ${c1y.toFixed(1)}, ${c2x.toFixed(1)} ${c2y.toFixed(1)}, ${ex.toFixed(1)} ${ey.toFixed(1)}`,
          head: buildArrowHead(ex, ey, c2x, c2y, 7),
          labelX: sx + 8,
          labelY: sy - 10,
          text: sidebarLabel,
        };
      }
    }

    setGuides({
      width: cRect.width,
      height: cRect.height,
      centerArrow,
      tabArrow,
      sidebarArrow,
    });
  }, [isLeftPanelOpen]);

  useLayoutEffect(() => {
    let rafId = 0;
    const scheduleMeasure = () => {
      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(measureGuides);
    };

    measureGuides();

    const observer = new ResizeObserver(scheduleMeasure);
    if (canvasRef.current) observer.observe(canvasRef.current);
    if (heroRef.current) observer.observe(heroRef.current);
    if (newJottingBtnRef.current) observer.observe(newJottingBtnRef.current);

    window.addEventListener('resize', scheduleMeasure);

    let transitionRaf = 0;
    const startMs = performance.now();
    const trackSidebarTransition = () => {
      measureGuides();
      if (performance.now() - startMs < 280) {
        transitionRaf = requestAnimationFrame(trackSidebarTransition);
      }
    };
    transitionRaf = requestAnimationFrame(trackSidebarTransition);

    return () => {
      cancelAnimationFrame(rafId);
      cancelAnimationFrame(transitionRaf);
      observer.disconnect();
      window.removeEventListener('resize', scheduleMeasure);
    };
  }, [measureGuides, wsDocCount, isLeftPanelOpen]);

  return (
    <MotionConfig reducedMotion="user">
      <div
        ref={canvasRef}
        className="flex-1 flex flex-col items-center justify-center p-6 sm:p-10 text-center bg-[#f8fafc] dark:bg-[#090a0f] text-slate-900 dark:text-white relative overflow-hidden select-none"
      >
        {/* Dynamic Resize-Aware SVG Curve Layer */}
        {guides.width > 0 && guides.height > 0 && (
          <svg
            className="absolute inset-0 w-full h-full pointer-events-none z-0 text-slate-400/80 dark:text-neutral-500/80"
            viewBox={`0 0 ${guides.width} ${guides.height}`}
            fill="none"
            aria-hidden="true"
          >
            {guides.tabArrow && (
              <g>
                <motion.path
                  d={guides.tabArrow.path}
                  stroke="currentColor"
                  strokeWidth="1.4"
                  strokeLinecap="round"
                  initial={{ pathLength: 0, opacity: 0 }}
                  animate={{ pathLength: 1, opacity: 1 }}
                  transition={{ duration: 0.75, delay: 0.25, ease: [0.22, 1, 0.36, 1] }}
                />
                <motion.path
                  d={guides.tabArrow.head}
                  stroke="currentColor"
                  strokeWidth="1.4"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  initial={{ pathLength: 0, opacity: 0 }}
                  animate={{ pathLength: 1, opacity: 1 }}
                  transition={{ duration: 0.25, delay: 0.85, ease: 'easeOut' }}
                />
              </g>
            )}

            {guides.sidebarArrow && (
              <g>
                <motion.path
                  d={guides.sidebarArrow.path}
                  stroke="currentColor"
                  strokeWidth="1.4"
                  strokeLinecap="round"
                  initial={{ pathLength: 0, opacity: 0 }}
                  animate={{ pathLength: 1, opacity: 1 }}
                  transition={{ duration: 0.8, delay: 0.3, ease: [0.22, 1, 0.36, 1] }}
                />
                <motion.path
                  d={guides.sidebarArrow.head}
                  stroke="currentColor"
                  strokeWidth="1.4"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  initial={{ pathLength: 0, opacity: 0 }}
                  animate={{ pathLength: 1, opacity: 1 }}
                  transition={{ duration: 0.25, delay: 0.9, ease: 'easeOut' }}
                />
              </g>
            )}

            {guides.centerArrow && (
              <g>
                <motion.path
                  d={guides.centerArrow.path}
                  stroke="currentColor"
                  strokeWidth="1.65"
                  strokeLinecap="round"
                  initial={{ pathLength: 0, opacity: 0 }}
                  animate={{ pathLength: 1, opacity: 1 }}
                  transition={{ duration: 0.95, delay: 0.18, ease: [0.22, 1, 0.36, 1] }}
                />
                <motion.path
                  d={guides.centerArrow.head}
                  stroke="currentColor"
                  strokeWidth="1.65"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  initial={{ pathLength: 0, opacity: 0 }}
                  animate={{ pathLength: 1, opacity: 1 }}
                  transition={{ duration: 0.3, delay: 0.95, ease: 'easeOut' }}
                />
              </g>
            )}
          </svg>
        )}

        {/* Anchored Guide Labels */}
        {guides.tabArrow && (
          <motion.span
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35, delay: 0.6 }}
            style={{
              left: guides.tabArrow.labelX,
              top: guides.tabArrow.labelY,
              transform: guides.tabArrow.alignRight ? 'translateX(-100%)' : undefined,
            }}
            className="hidden sm:block absolute pointer-events-none z-0 text-[11px] font-medium tracking-tight text-slate-400 dark:text-neutral-500 whitespace-nowrap"
          >
            {guides.tabArrow.text}
          </motion.span>
        )}

        {guides.sidebarArrow && (
          <motion.span
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.35, delay: 0.65 }}
            style={{
              left: guides.sidebarArrow.labelX,
              top: guides.sidebarArrow.labelY,
            }}
            className="hidden md:block absolute pointer-events-none z-0 text-[11px] font-medium tracking-tight text-slate-400 dark:text-neutral-500 max-w-[116px] text-left leading-snug"
          >
            {guides.sidebarArrow.text}
          </motion.span>
        )}

        {/* Clean Empty Canvas Hero */}
        <div
          ref={heroRef}
          className="relative z-10 max-w-lg w-full flex flex-col items-center"
        >
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
            className="space-y-2"
          >
            <h2 className="text-2xl sm:text-[30px] font-bold tracking-tight text-slate-900 dark:text-white leading-tight [text-wrap:balance]">
              {headline}
            </h2>
            <p
              ref={subtitleRef}
              className="text-sm sm:text-[15px] text-slate-500 dark:text-neutral-400 leading-relaxed max-w-md mx-auto"
            >
              {wsDocCount > 0
                ? `Pick one of your ${wsDocCount} note${wsDocCount === 1 ? '' : 's'} from the sidebar, speak a quick voice note, or start a fresh jotting.`
                : 'Start a fresh jotting or speak aloud to capture ideas in real time.'}
            </p>
          </motion.div>

          {/* Reserved Vertical Breathing Space for the Measured Centerpiece S-Curve */}
          <div className="h-20 sm:h-24 w-full pointer-events-none" aria-hidden="true" />

          {/* Clean Action Buttons */}
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35, delay: 0.2 }}
            className="flex flex-wrap items-center justify-center gap-2.5"
          >
            {!isLeftPanelOpen && (
              <button
                type="button"
                onClick={onOpenSidebar}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-white/[0.12] bg-white/90 dark:bg-white/[0.04] hover:bg-white dark:hover:bg-white/[0.08] text-xs font-semibold text-slate-700 dark:text-neutral-200 transition-colors cursor-pointer whitespace-nowrap"
              >
                <PanelLeftOpen className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                <span>Open Files</span>
              </button>
            )}

            <button
              type="button"
              onClick={onOpenQuickVoice}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-slate-200 dark:border-white/[0.12] bg-white/90 dark:bg-white/[0.05] hover:bg-white dark:hover:bg-white/[0.09] text-xs font-semibold text-slate-800 dark:text-neutral-100 transition-colors cursor-pointer whitespace-nowrap"
              title="Dictate locally in real time (Alt+V)"
            >
              <Mic className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
              <span>Speak a Note</span>
            </button>

            <button
              ref={newJottingBtnRef}
              type="button"
              onClick={onNewJotting}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-xs font-semibold text-white shadow-sm transition-colors cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>New Jotting</span>
            </button>
          </motion.div>
        </div>
      </div>
    </MotionConfig>
  );
};
