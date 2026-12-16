import React, { useCallback, useEffect, useLayoutEffect, useState } from 'react';
import { AnimatePresence, motion, MotionConfig } from 'motion/react';
import {
  COMIC_FONT_STYLE,
  getComicPalette,
  type ComicColorKey,
} from './ComicGuideAnnotation';

export type HomeGuideId = 'cta' | 'hero-word' | 'live-canvas' | 'graph-stage';

interface CircleLoopGeometry {
  cx: number;
  cy: number;
  primaryPath: string;
  secondaryPath: string;
}

interface ArrowGeometry {
  path: string;
  head: string;
  circle: CircleLoopGeometry | null;
  labelX: number;
  labelY: number;
  alignRight?: boolean;
  prefix: string;
  highlight: string;
  suffix?: string;
  color: ComicColorKey;
  rotateClass: string;
}

interface MeasuredHomeGuides {
  width: number;
  height: number;
  ctaArrow: ArrowGeometry | null;
  heroWordArrow: ArrowGeometry | null;
  liveCanvasArrow: ArrowGeometry | null;
  graphStageArrow: ArrowGeometry | null;
}

interface HomescreenAnnotationGuidesProps {
  containerRef: React.RefObject<HTMLElement | null>;
  heroWordRef: React.RefObject<HTMLSpanElement | null>;
  ctaRowRef: React.RefObject<HTMLDivElement | null>;
  ctaButtonRef: React.RefObject<HTMLButtonElement | null>;
  introParaRef: React.RefObject<HTMLParagraphElement | null>;
  canvasCardRef: React.RefObject<HTMLDivElement | null>;
  liveBadgeRef: React.RefObject<HTMLDivElement | null>;
  stageTabRef: React.RefObject<HTMLButtonElement | null>;
  showcaseStage: 'markdown' | 'graph' | 'publish';
  hoveredGuide: HomeGuideId | null;
  onHoverGuide: (id: HomeGuideId | null) => void;
  onTriggerGuide: (id: HomeGuideId) => void;
  reducedMotion?: boolean;
}

const clamp = (val: number, min: number, max: number) =>
  max <= min ? min : Math.min(Math.max(val, min), max);

const buildArrowHead = (
  tipX: number,
  tipY: number,
  fromX: number,
  fromY: number,
  size = 8.5
): string => {
  const angle = Math.atan2(tipY - fromY, tipX - fromX);
  const spread = 0.56;
  const x1 = tipX - size * Math.cos(angle - spread);
  const y1 = tipY - size * Math.sin(angle - spread);
  const x2 = tipX - size * Math.cos(angle + spread);
  const y2 = tipY - size * Math.sin(angle + spread);
  return `M ${x1.toFixed(1)} ${y1.toFixed(1)} L ${tipX.toFixed(1)} ${tipY.toFixed(1)} L ${x2.toFixed(1)} ${y2.toFixed(1)}`;
};

/**
 * Generates a hand-drawn double-stroke sketchy oval around a DOM element rectangle.
 */
const buildSketchyOval = (
  left: number,
  top: number,
  width: number,
  height: number,
  padX = 11,
  padY = 7
): CircleLoopGeometry => {
  const cx = left + width / 2;
  const cy = top + height / 2;
  const rx = width / 2 + padX;
  const ry = height / 2 + padY;

  const p1 = `${(cx - rx * 0.92).toFixed(1)} ${(cy - ry * 0.25).toFixed(1)}`;
  const c1 = `${(cx - rx * 0.85).toFixed(1)} ${(cy - ry * 1.15).toFixed(1)}`;
  const c2 = `${(cx + rx * 0.88).toFixed(1)} ${(cy - ry * 1.1).toFixed(1)}`;
  const p2 = `${(cx + rx * 0.96).toFixed(1)} ${(cy - ry * 0.1).toFixed(1)}`;

  const c3 = `${(cx + rx * 1.05).toFixed(1)} ${(cy + ry * 1.02).toFixed(1)}`;
  const c4 = `${(cx - rx * 0.78).toFixed(1)} ${(cy + ry * 1.12).toFixed(1)}`;
  const p3 = `${(cx - rx * 0.98).toFixed(1)} ${(cy + ry * 0.15).toFixed(1)}`;

  const c5 = `${(cx - rx * 1.06).toFixed(1)} ${(cy - ry * 0.55).toFixed(1)}`;
  const c6 = `${(cx - rx * 0.48).toFixed(1)} ${(cy - ry * 1.04).toFixed(1)}`;
  const p4 = `${(cx + rx * 0.14).toFixed(1)} ${(cy - ry * 0.96).toFixed(1)}`;

  const primaryPath = `M ${p1} C ${c1}, ${c2}, ${p2} C ${c3}, ${c4}, ${p3} C ${c5}, ${c6}, ${p4}`;
  const secondaryPath = `M ${(cx - rx * 0.65).toFixed(1)} ${(cy + ry * 0.82).toFixed(1)} C ${(cx - rx * 0.05).toFixed(1)} ${(cy + ry * 1.18).toFixed(1)}, ${(cx + rx * 0.85).toFixed(1)} ${(cy + ry * 0.92).toFixed(1)}, ${(cx + rx * 0.96).toFixed(1)} ${(cy + ry * 0.05).toFixed(1)}`;

  return { cx, cy, primaryPath, secondaryPath };
};

const HERO_WORD_CYCLES: ReadonlyArray<{
  color: ComicColorKey;
  prefix: string;
  highlight: string;
  suffix: string;
}> = [
  { color: 'amber', prefix: 'Whoa—it', highlight: 'shapeshifts!', suffix: '' },
  { color: 'sky', prefix: 'Instant', highlight: 'charts & math!', suffix: '' },
  { color: 'violet', prefix: 'Live', highlight: 'mind-maps!', suffix: '' },
  { color: 'emerald', prefix: 'Quiz-ready', highlight: 'questions!', suffix: '' },
];

const CTA_CYCLES: ReadonlyArray<{
  color: ComicColorKey;
  prefix: string;
  highlight: string;
}> = [
  { color: 'emerald', prefix: 'Psst! Grab a', highlight: '₹0 vault here!' },
  { color: 'rose', prefix: 'No lock-in,', highlight: 'pinky promise!' },
  { color: 'amber', prefix: '100% yours—', highlight: 'start free!' },
];

export const HomescreenAnnotationGuides: React.FC<HomescreenAnnotationGuidesProps> = ({
  containerRef,
  heroWordRef,
  ctaRowRef,
  ctaButtonRef,
  introParaRef,
  canvasCardRef,
  liveBadgeRef,
  stageTabRef,
  showcaseStage,
  hoveredGuide,
  onHoverGuide,
  onTriggerGuide,
  reducedMotion = false,
}) => {
  const [beatIndex, setBeatIndex] = useState(0);

  useEffect(() => {
    if (reducedMotion) return;
    const timer = window.setInterval(() => {
      setBeatIndex((prev) => (prev + 1) % 12);
    }, 2800);
    return () => window.clearInterval(timer);
  }, [reducedMotion]);

  const [guides, setGuides] = useState<MeasuredHomeGuides>({
    width: 0,
    height: 0,
    ctaArrow: null,
    heroWordArrow: null,
    liveCanvasArrow: null,
    graphStageArrow: null,
  });

  const measureGuides = useCallback(() => {
    const containerEl = containerRef.current;
    const canvasEl = canvasCardRef.current;
    if (!containerEl || !canvasEl) return;

    const cRect = containerEl.getBoundingClientRect();
    if (cRect.width < 640 || cRect.height < 240) {
      setGuides((prev) =>
        prev.width === 0
          ? prev
          : {
              width: 0,
              height: 0,
              ctaArrow: null,
              heroWordArrow: null,
              liveCanvasArrow: null,
              graphStageArrow: null,
            }
      );
      return;
    }

    const canvasCardRect = canvasEl.getBoundingClientRect();
    const canvasTop = canvasCardRect.top - cRect.top;
    const canvasBottom = canvasCardRect.bottom - cRect.top;

    // 1. Hand-drawn circle + curved upward arrow pointing at "Create Your Free Profile" CTA
    let ctaArrow: ArrowGeometry | null = null;
    const ctaBtnEl = ctaButtonRef.current;
    const ctaRowEl = ctaRowRef.current;
    const ctaQuip = CTA_CYCLES[beatIndex % CTA_CYCLES.length];
    if (ctaBtnEl && ctaRowEl) {
      const btnRect = ctaBtnEl.getBoundingClientRect();
      const rowRect = ctaRowEl.getBoundingClientRect();
      const ctaLeft = btnRect.left - cRect.left;
      const ctaTop = btnRect.top - cRect.top;
      const ctaBottom = btnRect.bottom - cRect.top;
      const rowBottom = rowRect.bottom - cRect.top;
      const verticalGap = canvasTop - rowBottom;

      if (verticalGap >= 44 && btnRect.width > 40) {
        const ex = clamp(ctaLeft + btnRect.width * 0.34, 32, cRect.width - 250);
        const ey = ctaBottom + 11;
        const sx = ex + 64;
        const sy = rowBottom + clamp(verticalGap * 0.62, 32, 48);
        const c1x = sx - 32;
        const c1y = sy - 2;
        const c2x = ex + 8;
        const c2y = sy - 22;

        ctaArrow = {
          path: `M ${sx.toFixed(1)} ${sy.toFixed(1)} C ${c1x.toFixed(1)} ${c1y.toFixed(1)}, ${c2x.toFixed(1)} ${c2y.toFixed(1)}, ${ex.toFixed(1)} ${ey.toFixed(1)}`,
          head: buildArrowHead(ex, ey, c2x, c2y, 8.5),
          circle: buildSketchyOval(ctaLeft, ctaTop, btnRect.width, btnRect.height, 10, 7),
          labelX: sx + 8,
          labelY: sy - 16,
          prefix: ctaQuip.prefix,
          highlight: ctaQuip.highlight,
          color: ctaQuip.color,
          rotateClass: '-rotate-2',
        };
      }
    }

    // 2. Hand-drawn circle around the rotating Hero Headline Word + playful side note
    let heroWordArrow: ArrowGeometry | null = null;
    const wordEl = heroWordRef.current;
    const wordQuip = HERO_WORD_CYCLES[beatIndex % HERO_WORD_CYCLES.length];
    if (wordEl && cRect.width >= 768) {
      const wRect = wordEl.getBoundingClientRect();
      const wLeft = wRect.left - cRect.left;
      const wTop = wRect.top - cRect.top;
      if (wRect.width > 30 && wTop > 34) {
        const ex = clamp(wLeft + wRect.width * 0.72, 120, cRect.width - 180);
        const ey = wTop - 10;
        const sx = clamp(ex + 44, 150, cRect.width - 170);
        const sy = clamp(ey - 28, 12, wTop - 20);
        const c1x = sx - 12;
        const c1y = sy + 18;
        const c2x = ex + 14;
        const c2y = ey - 10;

        heroWordArrow = {
          path: `M ${sx.toFixed(1)} ${sy.toFixed(1)} C ${c1x.toFixed(1)} ${c1y.toFixed(1)}, ${c2x.toFixed(1)} ${c2y.toFixed(1)}, ${ex.toFixed(1)} ${ey.toFixed(1)}`,
          head: buildArrowHead(ex, ey, c2x, c2y, 8),
          circle: buildSketchyOval(wLeft, wTop, wRect.width, wRect.height, 12, 6),
          labelX: sx + 6,
          labelY: sy - 15,
          prefix: wordQuip.prefix,
          highlight: wordQuip.highlight,
          suffix: wordQuip.suffix,
          color: wordQuip.color,
          rotateClass: 'rotate-2',
        };
      }
    }

    // 3. Graceful S-curve under the Hero intro paragraph + circle around "JottingLabs by UNISON" badge
    let liveCanvasArrow: ArrowGeometry | null = null;
    const introEl = introParaRef.current;
    const badgeEl = liveBadgeRef.current;
    if (introEl && badgeEl && cRect.width >= 960) {
      const iRect = introEl.getBoundingClientRect();
      const bRect = badgeEl.getBoundingClientRect();
      const introBottom = iRect.bottom - cRect.top;
      const badgeLeft = bRect.left - cRect.left;
      const badgeTop = bRect.top - cRect.top;
      const badgeCenterX = badgeLeft + bRect.width * 0.5;
      const verticalGap = canvasTop - introBottom;

      if (verticalGap >= 68) {
        const ex = clamp(badgeCenterX, cRect.width * 0.55, cRect.width - 140);
        const ey = canvasTop - 9;
        const sx = clamp(ex + 54, cRect.width * 0.58, cRect.width - 230);
        const sy = introBottom + clamp(verticalGap * 0.35, 20, 40);
        const midX = (sx + ex) / 2 - 18;
        const midY = (sy + ey) / 2;
        const c1x = sx - 28;
        const c1y = sy + (ey - sy) * 0.32;
        const c2x = midX - 18;
        const c2y = midY - 12;
        const c3x = midX + 20;
        const c3y = midY + 12;
        const c4x = ex + 10;
        const c4y = ey - (ey - sy) * 0.28;

        const stageQuip =
          showcaseStage === 'markdown'
            ? { color: 'sky' as const, prefix: 'Not static chat!', highlight: 'Poke it!' }
            : showcaseStage === 'graph'
            ? { color: 'violet' as const, prefix: 'Brain web!', highlight: 'Click dots!' }
            : { color: 'amber' as const, prefix: 'Instant web!', highlight: 'Look ma, live!' };

        liveCanvasArrow = {
          path: `M ${sx.toFixed(1)} ${sy.toFixed(1)} C ${c1x.toFixed(1)} ${c1y.toFixed(1)}, ${c2x.toFixed(1)} ${c2y.toFixed(1)}, ${midX.toFixed(1)} ${midY.toFixed(1)} C ${c3x.toFixed(1)} ${c3y.toFixed(1)}, ${c4x.toFixed(1)} ${c4y.toFixed(1)}, ${ex.toFixed(1)} ${ey.toFixed(1)}`,
          head: buildArrowHead(ex, ey, c4x, c4y, 8.5),
          circle: buildSketchyOval(badgeLeft, badgeTop, bRect.width, bRect.height, 9, 6),
          labelX: sx + 8,
          labelY: sy - 16,
          prefix: stageQuip.prefix,
          highlight: stageQuip.highlight,
          color: stageQuip.color,
          rotateClass: 'rotate-1',
        };
      }
    }

    // 4. Upward curve below the Split Showcase + circle around the stage switcher tab
    let graphStageArrow: ArrowGeometry | null = null;
    const stageEl = stageTabRef.current;
    if (stageEl) {
      const sRect = stageEl.getBoundingClientRect();
      const sLeft = sRect.left - cRect.left;
      const sTop = sRect.top - cRect.top;
      const bottomSpace = cRect.height - canvasBottom;
      if (bottomSpace >= 40 && sRect.width > 20) {
        const ex = clamp(sLeft + sRect.width * 0.5, 48, cRect.width - 260);
        const ey = canvasBottom + 9;
        const sx = ex + 60;
        const sy = canvasBottom + clamp(bottomSpace * 0.62, 34, 46);
        const c1x = sx - 32;
        const c1y = sy - 3;
        const c2x = ex + 6;
        const c2y = sy - 20;

        const stageDetails =
          showcaseStage === 'markdown'
            ? {
                color: 'violet' as const,
                prefix: 'Boop',
                highlight: '[[Links]] & Graph',
                suffix: 'to see the magic!',
              }
            : showcaseStage === 'graph'
            ? {
                color: 'emerald' as const,
                prefix: 'Now peek at',
                highlight: 'Publish mode!',
                suffix: '',
              }
            : {
                color: 'rose' as const,
                prefix: 'Hop back to',
                highlight: 'Direct Canvas!',
                suffix: '',
              };

        graphStageArrow = {
          path: `M ${sx.toFixed(1)} ${sy.toFixed(1)} C ${c1x.toFixed(1)} ${c1y.toFixed(1)}, ${c2x.toFixed(1)} ${c2y.toFixed(1)}, ${ex.toFixed(1)} ${ey.toFixed(1)}`,
          head: buildArrowHead(ex, ey, c2x, c2y, 8.5),
          circle: buildSketchyOval(sLeft, sTop, sRect.width, sRect.height, 8, 5),
          labelX: sx + 8,
          labelY: sy - 16,
          prefix: stageDetails.prefix,
          highlight: stageDetails.highlight,
          suffix: stageDetails.suffix,
          color: stageDetails.color,
          rotateClass: '-rotate-1',
        };
      }
    }

    setGuides({
      width: cRect.width,
      height: cRect.height,
      ctaArrow,
      heroWordArrow,
      liveCanvasArrow,
      graphStageArrow,
    });
  }, [
    containerRef,
    heroWordRef,
    ctaRowRef,
    ctaButtonRef,
    introParaRef,
    canvasCardRef,
    liveBadgeRef,
    stageTabRef,
    showcaseStage,
    beatIndex,
  ]);

  useLayoutEffect(() => {
    let rafId = 0;
    const scheduleMeasure = () => {
      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(measureGuides);
    };

    measureGuides();

    const observer = new ResizeObserver(scheduleMeasure);
    if (containerRef.current) observer.observe(containerRef.current);
    if (canvasCardRef.current) observer.observe(canvasCardRef.current);
    if (ctaRowRef.current) observer.observe(ctaRowRef.current);

    window.addEventListener('resize', scheduleMeasure);
    const settleTimer = window.setTimeout(scheduleMeasure, 240);

    return () => {
      cancelAnimationFrame(rafId);
      window.clearTimeout(settleTimer);
      observer.disconnect();
      window.removeEventListener('resize', scheduleMeasure);
    };
  }, [measureGuides, containerRef, canvasCardRef, ctaRowRef]);

  if (guides.width <= 0 || guides.height <= 0) return null;

  const renderCurveAndCircle = (id: HomeGuideId, arrow: ArrowGeometry | null, delay: number) => {
    if (!arrow) return null;
    const isActive = hoveredGuide === id;
    const palette = getComicPalette(arrow.color, 'auto');

    return (
      <g key={id} className={`transition-colors duration-300 ${palette.stroke}`}>
        {/* Hand-drawn oval/circle loop around the focal element */}
        {arrow.circle && (
          <motion.g
            animate={
              reducedMotion
                ? undefined
                : {
                    scale: isActive ? 1.05 : [1, 1.022, 1],
                  }
            }
            style={{ transformOrigin: `${arrow.circle.cx}px ${arrow.circle.cy}px` }}
            transition={{ duration: 3.8, repeat: Infinity, ease: 'easeInOut' }}
          >
            <motion.path
              key={`${id}-circle-${arrow.color}`}
              d={arrow.circle.primaryPath}
              stroke="currentColor"
              strokeWidth={isActive ? '2.6' : '2.1'}
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeOpacity={isActive ? 1 : 0.88}
              initial={reducedMotion ? false : { pathLength: 0, opacity: 0 }}
              animate={{ pathLength: 1, opacity: isActive ? 1 : 0.88 }}
              transition={{ duration: 0.72, delay: delay * 0.5, ease: [0.22, 1, 0.36, 1] }}
            />
            <motion.path
              key={`${id}-circle2-${arrow.color}`}
              d={arrow.circle.secondaryPath}
              stroke="currentColor"
              strokeWidth={isActive ? '1.6' : '1.3'}
              strokeLinecap="round"
              strokeOpacity={0.58}
              initial={reducedMotion ? false : { pathLength: 0, opacity: 0 }}
              animate={{ pathLength: 1, opacity: 0.6 }}
              transition={{ duration: 0.5, delay: delay * 0.5 + 0.3, ease: [0.22, 1, 0.36, 1] }}
            />
          </motion.g>
        )}

        {/* Curved comic arrow */}
        <motion.path
          d={arrow.path}
          stroke="currentColor"
          strokeWidth={isActive ? '2.5' : '2.05'}
          strokeLinecap="round"
          initial={reducedMotion ? false : { pathLength: 0, opacity: 0 }}
          animate={{ pathLength: 1, opacity: 1 }}
          transition={{ duration: 0.75, delay, ease: [0.22, 1, 0.36, 1] }}
        />
        <motion.path
          d={arrow.head}
          stroke="currentColor"
          strokeWidth={isActive ? '2.5' : '2.05'}
          strokeLinecap="round"
          strokeLinejoin="round"
          initial={reducedMotion ? false : { pathLength: 0, opacity: 0 }}
          animate={{ pathLength: 1, opacity: 1 }}
          transition={{ duration: 0.25, delay: delay + 0.55, ease: 'easeOut' }}
        />
      </g>
    );
  };

  const renderLabel = (id: HomeGuideId, arrow: ArrowGeometry | null, delay: number) => {
    if (!arrow) return null;
    const isActive = hoveredGuide === id;
    const palette = getComicPalette(arrow.color, 'auto');

    return (
      <motion.button
        key={`${id}-label`}
        type="button"
        onClick={() => onTriggerGuide(id)}
        onMouseEnter={() => onHoverGuide(id)}
        onMouseLeave={() => onHoverGuide(null)}
        onFocus={() => onHoverGuide(id)}
        onBlur={() => onHoverGuide(null)}
        initial={reducedMotion ? false : { opacity: 0, y: 4 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35, delay }}
        style={{
          left: arrow.labelX,
          top: arrow.labelY,
          transform: arrow.alignRight ? 'translateX(-100%)' : undefined,
          ...COMIC_FONT_STYLE,
        }}
        className={`hidden md:inline-flex items-center gap-1 absolute z-20 pointer-events-auto min-h-[28px] px-1.5 py-0.5 rounded-md text-[16px] leading-none tracking-wide whitespace-nowrap cursor-pointer transition-transform duration-150 hover:scale-105 focus-visible:outline-2 focus-visible:outline-sky-500 ${arrow.rotateClass} ${palette.text} ${
          isActive ? `underline ${palette.ring} underline-offset-4` : ''
        }`}
      >
        <AnimatePresence mode="wait" initial={false}>
          <motion.span
            key={`${id}-${arrow.highlight}-${arrow.color}`}
            initial={reducedMotion ? false : { opacity: 0, y: 4, scale: 0.94 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reducedMotion ? undefined : { opacity: 0, y: -4, scale: 0.94 }}
            transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
            className="inline-flex items-center gap-1"
          >
            <span>{arrow.prefix}</span>
            <span className="relative inline-block px-1.5 py-0.5">
              <span
                aria-hidden="true"
                className={`absolute inset-0 -skew-x-6 rounded-[4px] ${palette.markBg}`}
              />
              <span className="relative z-10 font-bold">{arrow.highlight}</span>
            </span>
            {arrow.suffix && <span>{arrow.suffix}</span>}
          </motion.span>
        </AnimatePresence>
      </motion.button>
    );
  };

  return (
    <MotionConfig reducedMotion={reducedMotion ? 'always' : 'user'}>
      <div className="hidden md:block absolute inset-0 pointer-events-none z-20 select-none">
        <svg
          className="absolute inset-0 w-full h-full pointer-events-none overflow-visible"
          viewBox={`0 0 ${guides.width} ${guides.height}`}
          fill="none"
          aria-hidden="true"
        >
          {renderCurveAndCircle('hero-word', guides.heroWordArrow, 0.14)}
          {renderCurveAndCircle('cta', guides.ctaArrow, 0.24)}
          {renderCurveAndCircle('live-canvas', guides.liveCanvasArrow, 0.34)}
          {renderCurveAndCircle('graph-stage', guides.graphStageArrow, 0.42)}
        </svg>

        {renderLabel('hero-word', guides.heroWordArrow, 0.42)}
        {renderLabel('cta', guides.ctaArrow, 0.52)}
        {renderLabel('live-canvas', guides.liveCanvasArrow, 0.62)}
        {renderLabel('graph-stage', guides.graphStageArrow, 0.68)}
      </div>
    </MotionConfig>
  );
};
