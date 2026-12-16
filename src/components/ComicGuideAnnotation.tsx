import React from 'react';
import { motion } from 'motion/react';

export type ComicColorKey = 'amber' | 'sky' | 'emerald' | 'rose' | 'violet';

export interface ComicPaletteStyle {
  stroke: string;
  text: string;
  markBg: string;
  ring: string;
}

const AUTO_PALETTES: Record<ComicColorKey, ComicPaletteStyle> = {
  amber: {
    stroke: 'text-amber-500 dark:text-amber-300',
    text: 'text-slate-900 dark:text-amber-200',
    markBg: 'bg-amber-300/80 dark:bg-amber-400/25',
    ring: 'decoration-amber-500/80 dark:decoration-amber-300/80',
  },
  sky: {
    stroke: 'text-sky-600 dark:text-sky-300',
    text: 'text-slate-900 dark:text-sky-200',
    markBg: 'bg-sky-300/75 dark:bg-sky-400/25',
    ring: 'decoration-sky-500/80 dark:decoration-sky-300/80',
  },
  emerald: {
    stroke: 'text-emerald-600 dark:text-emerald-300',
    text: 'text-slate-900 dark:text-emerald-200',
    markBg: 'bg-emerald-300/75 dark:bg-emerald-400/25',
    ring: 'decoration-emerald-500/80 dark:decoration-emerald-300/80',
  },
  rose: {
    stroke: 'text-rose-600 dark:text-rose-300',
    text: 'text-slate-900 dark:text-rose-200',
    markBg: 'bg-rose-300/75 dark:bg-rose-400/25',
    ring: 'decoration-rose-500/80 dark:decoration-rose-300/80',
  },
  violet: {
    stroke: 'text-violet-600 dark:text-violet-300',
    text: 'text-slate-900 dark:text-violet-200',
    markBg: 'bg-violet-300/75 dark:bg-violet-400/25',
    ring: 'decoration-violet-500/80 dark:decoration-violet-300/80',
  },
};

const DARK_SURFACE_PALETTES: Record<ComicColorKey, ComicPaletteStyle> = {
  amber: {
    stroke: 'text-amber-300',
    text: 'text-amber-100',
    markBg: 'bg-amber-400/25',
    ring: 'decoration-amber-300/80',
  },
  sky: {
    stroke: 'text-sky-300',
    text: 'text-sky-100',
    markBg: 'bg-sky-400/25',
    ring: 'decoration-sky-300/80',
  },
  emerald: {
    stroke: 'text-emerald-300',
    text: 'text-emerald-100',
    markBg: 'bg-emerald-400/25',
    ring: 'decoration-emerald-300/80',
  },
  rose: {
    stroke: 'text-rose-300',
    text: 'text-rose-100',
    markBg: 'bg-rose-400/25',
    ring: 'decoration-rose-300/80',
  },
  violet: {
    stroke: 'text-violet-300',
    text: 'text-violet-100',
    markBg: 'bg-violet-400/25',
    ring: 'decoration-violet-300/80',
  },
};

export function getComicPalette(
  color: ComicColorKey,
  surface: 'auto' | 'dark' = 'auto'
): ComicPaletteStyle {
  return surface === 'dark' ? DARK_SURFACE_PALETTES[color] : AUTO_PALETTES[color];
}

export const COMIC_FONT_STYLE: React.CSSProperties = {
  fontFamily: "'Patrick Hand', 'Comic Sans MS', cursive",
};

interface ComicHighlightTextProps {
  prefix?: string;
  highlight: string;
  suffix?: string;
  color: ComicColorKey;
  surface?: 'auto' | 'dark';
  rotateClass?: string;
  sizeClass?: string;
  reducedMotion?: boolean;
  changeKey?: string | number;
  className?: string;
}

/**
 * Hand-lettered cursive annotation with a tilted marker-pen highlighter swipe.
 */
export const ComicHighlightText: React.FC<ComicHighlightTextProps> = ({
  prefix,
  highlight,
  suffix,
  color,
  surface = 'auto',
  rotateClass = '-rotate-1',
  sizeClass = 'text-base sm:text-[17px]',
  reducedMotion = false,
  changeKey,
  className = '',
}) => {
  const palette = getComicPalette(color, surface);

  return (
    <motion.span
      key={changeKey}
      initial={reducedMotion ? false : { opacity: 0, y: 4, scale: 0.96 }}
      whileInView={{ opacity: 1, y: 0, scale: 1 }}
      viewport={{ once: true, amount: 0.2 }}
      transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
      style={COMIC_FONT_STYLE}
      className={`inline-flex items-baseline flex-wrap gap-x-1.5 leading-snug tracking-wide select-none ${sizeClass} ${palette.text} ${rotateClass} ${className}`}
    >
      {prefix && <span className="opacity-90">{prefix}</span>}
      <span
        className={`relative inline-block px-2 py-0.5 rounded-[5px] font-semibold -skew-x-6 ${palette.markBg}`}
      >
        <span className="inline-block skew-x-6">{highlight}</span>
      </span>
      {suffix && <span className="opacity-90">{suffix}</span>}
    </motion.span>
  );
};

interface SketchyCircleHighlightProps {
  children: React.ReactNode;
  color: ComicColorKey;
  surface?: 'auto' | 'dark';
  reducedMotion?: boolean;
  paddingClass?: string;
  animateLoop?: boolean;
  changeKey?: string | number;
  className?: string;
}

/**
 * Hand-drawn marker oval/circle loop around emphasized words, numbers, or badges.
 */
export const SketchyCircleHighlight: React.FC<SketchyCircleHighlightProps> = ({
  children,
  color,
  surface = 'auto',
  reducedMotion = false,
  paddingClass = 'px-2.5 py-0.5',
  changeKey,
  className = '',
}) => {
  const palette = getComicPalette(color, surface);

  return (
    <span className={`relative inline-flex items-center ${paddingClass} ${className}`}>
      <span className="relative z-10 inline-flex items-center">{children}</span>
      <svg
        key={changeKey}
        viewBox="0 0 220 76"
        preserveAspectRatio="none"
        fill="none"
        aria-hidden="true"
        className={`pointer-events-none absolute -inset-x-2 -inset-y-1.5 w-[calc(100%+16px)] h-[calc(100%+12px)] z-0 overflow-visible ${palette.stroke}`}
      >
        <motion.path
          d="M 24 14 C 72 2, 166 2, 204 20 C 222 30, 218 54, 186 64 C 138 75, 52 74, 18 58 C -2 48, 2 22, 40 12"
          stroke="currentColor"
          strokeWidth="2.6"
          strokeLinecap="round"
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
          initial={reducedMotion ? false : { pathLength: 0, opacity: 0.2 }}
          whileInView={{ pathLength: 1, opacity: 0.92 }}
          viewport={{ once: true, amount: 0.25 }}
          transition={{ duration: 0.65, ease: [0.22, 1, 0.36, 1] }}
        />
        <motion.path
          d="M 48 67 C 98 73, 152 70, 188 60"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
          opacity="0.55"
          initial={reducedMotion ? false : { pathLength: 0, opacity: 0 }}
          whileInView={{ pathLength: 1, opacity: 0.55 }}
          viewport={{ once: true, amount: 0.25 }}
          transition={{ duration: 0.45, delay: 0.22, ease: [0.22, 1, 0.36, 1] }}
        />
      </svg>
    </span>
  );
};

interface ComicCurvedArrowProps {
  direction?: 'left' | 'right' | 'left-up' | 'right-up' | 'left-down' | 'right-down';
  color?: ComicColorKey;
  surface?: 'auto' | 'dark';
  reducedMotion?: boolean;
  changeKey?: string | number;
  className?: string;
}

const ARROW_PATHS: Record<
  NonNullable<ComicCurvedArrowProps['direction']>,
  { viewBox: string; shaft: string; head: string; defaultSize: string }
> = {
  left: {
    viewBox: '0 0 64 26',
    shaft: 'M 60 15 C 44 6, 26 7, 8 14',
    head: 'M 17 7 L 6 14.5 L 18 20',
    defaultSize: 'w-11 h-5',
  },
  right: {
    viewBox: '0 0 64 26',
    shaft: 'M 4 15 C 20 6, 38 7, 56 14',
    head: 'M 47 7 L 58 14.5 L 46 20',
    defaultSize: 'w-11 h-5',
  },
  'left-up': {
    viewBox: '0 0 56 36',
    shaft: 'M 50 30 C 34 30, 18 20, 10 6',
    head: 'M 6 17 L 9.5 5 L 20 11',
    defaultSize: 'w-10 h-7',
  },
  'right-up': {
    viewBox: '0 0 56 36',
    shaft: 'M 6 30 C 22 30, 38 20, 46 6',
    head: 'M 36 11 L 46.5 5 L 50 17',
    defaultSize: 'w-10 h-7',
  },
  'left-down': {
    viewBox: '0 0 56 36',
    shaft: 'M 50 6 C 32 6, 18 14, 10 30',
    head: 'M 6 19 L 9.5 31 L 20 25',
    defaultSize: 'w-10 h-7',
  },
  'right-down': {
    viewBox: '0 0 56 36',
    shaft: 'M 6 6 C 24 6, 38 14, 46 30',
    head: 'M 36 25 L 46.5 31 L 50 19',
    defaultSize: 'w-10 h-7',
  },
};

/**
 * Hand-drawn curved directional arrow for margin annotations and feature callouts.
 */
export const ComicCurvedArrow: React.FC<ComicCurvedArrowProps> = ({
  direction = 'left-down',
  color = 'amber',
  surface = 'auto',
  reducedMotion = false,
  changeKey,
  className,
}) => {
  const palette = getComicPalette(color, surface);
  const spec = ARROW_PATHS[direction];

  return (
    <svg
      key={changeKey}
      viewBox={spec.viewBox}
      fill="none"
      aria-hidden="true"
      className={`shrink-0 overflow-visible ${palette.stroke} ${className || spec.defaultSize}`}
    >
      <motion.path
        d={spec.shaft}
        stroke="currentColor"
        strokeWidth="2.4"
        strokeLinecap="round"
        initial={reducedMotion ? false : { pathLength: 0, opacity: 0.25 }}
        whileInView={{ pathLength: 1, opacity: 1 }}
        viewport={{ once: true, amount: 0.25 }}
        transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
      />
      <motion.path
        d={spec.head}
        stroke="currentColor"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
        initial={reducedMotion ? false : { pathLength: 0, opacity: 0 }}
        whileInView={{ pathLength: 1, opacity: 1 }}
        viewport={{ once: true, amount: 0.25 }}
        transition={{ duration: 0.24, delay: 0.28, ease: 'easeOut' }}
      />
    </svg>
  );
};

interface ComicInlineCalloutProps {
  prefix?: string;
  highlight: string;
  suffix?: string;
  color: ComicColorKey;
  surface?: 'auto' | 'dark';
  direction?: 'left' | 'right' | 'left-up' | 'right-up' | 'left-down' | 'right-down';
  arrowPosition?: 'before' | 'after';
  rotateClass?: string;
  sizeClass?: string;
  changeKey?: string | number;
  reducedMotion?: boolean;
  onClick?: () => void;
  className?: string;
}

/**
 * Inline hand-drawn curved arrow paired with a highlighted cursive margin callout.
 */
export const ComicInlineCallout: React.FC<ComicInlineCalloutProps> = ({
  prefix,
  highlight,
  suffix,
  color,
  surface = 'auto',
  direction = 'left-down',
  arrowPosition = 'before',
  rotateClass = '-rotate-1',
  sizeClass = 'text-base sm:text-[17px]',
  changeKey,
  reducedMotion = false,
  onClick,
  className = '',
}) => {
  const content = (
    <>
      {arrowPosition === 'before' && (
        <ComicCurvedArrow
          direction={direction}
          color={color}
          surface={surface}
          reducedMotion={reducedMotion}
          changeKey={changeKey}
        />
      )}
      <ComicHighlightText
        prefix={prefix}
        highlight={highlight}
        suffix={suffix}
        color={color}
        surface={surface}
        rotateClass={rotateClass}
        sizeClass={sizeClass}
        reducedMotion={reducedMotion}
        changeKey={changeKey}
      />
      {arrowPosition === 'after' && (
        <ComicCurvedArrow
          direction={direction}
          color={color}
          surface={surface}
          reducedMotion={reducedMotion}
          changeKey={changeKey}
        />
      )}
    </>
  );

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        className={`inline-flex items-center gap-1.5 cursor-pointer hover:scale-[1.02] transition-transform ${className}`}
      >
        {content}
      </button>
    );
  }

  return (
    <span className={`inline-flex items-center gap-1.5 ${className}`}>
      {content}
    </span>
  );
};

interface ComicNotepadCardProps {
  title: string;
  lines: string[];
  color?: ComicColorKey;
  variant?: 'spiral' | 'sticky';
  rotateClass?: string;
  arrowDirection?: 'left' | 'right' | 'left-up' | 'right-up' | 'left-down' | 'right-down';
  arrowPosition?: 'top' | 'bottom' | 'left' | 'right';
  reducedMotion?: boolean;
  className?: string;
}

const NOTEPAD_THEMES: Record<
  ComicColorKey,
  {
    paper: string;
    border: string;
    ruleColor: string;
    marginLine: string;
    tape: string;
    highlight: string;
    check: string;
    ringBg: string;
  }
> = {
  amber: {
    paper: 'bg-[#fffbeb] dark:bg-[#1a1710]',
    border: 'border-amber-300/90 dark:border-amber-400/35',
    ruleColor: 'rgba(217, 119, 6, 0.13)',
    marginLine: 'bg-rose-400/35 dark:bg-rose-400/25',
    tape: 'bg-amber-200/75 dark:bg-amber-300/25 border-amber-300/60 dark:border-amber-300/25',
    highlight: 'bg-amber-300/75 dark:bg-amber-400/25 text-slate-900 dark:text-amber-100',
    check: 'text-amber-600 dark:text-amber-300',
    ringBg: 'bg-slate-400/80 dark:bg-amber-200/40',
  },
  sky: {
    paper: 'bg-[#f0f9ff] dark:bg-[#0e1726]',
    border: 'border-sky-300/90 dark:border-sky-400/35',
    ruleColor: 'rgba(2, 132, 199, 0.13)',
    marginLine: 'bg-sky-400/35 dark:bg-sky-400/25',
    tape: 'bg-sky-200/75 dark:bg-sky-300/25 border-sky-300/60 dark:border-sky-300/25',
    highlight: 'bg-sky-300/70 dark:bg-sky-400/25 text-slate-900 dark:text-sky-100',
    check: 'text-sky-600 dark:text-sky-300',
    ringBg: 'bg-slate-400/80 dark:bg-sky-200/40',
  },
  emerald: {
    paper: 'bg-[#ecfdf5] dark:bg-[#0e1c18]',
    border: 'border-emerald-300/90 dark:border-emerald-400/35',
    ruleColor: 'rgba(5, 150, 105, 0.13)',
    marginLine: 'bg-emerald-400/35 dark:bg-emerald-400/25',
    tape: 'bg-emerald-200/75 dark:bg-emerald-300/25 border-emerald-300/60 dark:border-emerald-300/25',
    highlight: 'bg-emerald-300/70 dark:bg-emerald-400/25 text-slate-900 dark:text-emerald-100',
    check: 'text-emerald-600 dark:text-emerald-300',
    ringBg: 'bg-slate-400/80 dark:bg-emerald-200/40',
  },
  rose: {
    paper: 'bg-[#fff1f2] dark:bg-[#1f1218]',
    border: 'border-rose-300/90 dark:border-rose-400/35',
    ruleColor: 'rgba(225, 29, 72, 0.12)',
    marginLine: 'bg-rose-400/35 dark:bg-rose-400/25',
    tape: 'bg-rose-200/75 dark:bg-rose-300/25 border-rose-300/60 dark:border-rose-300/25',
    highlight: 'bg-rose-300/70 dark:bg-rose-400/25 text-slate-900 dark:text-rose-100',
    check: 'text-rose-600 dark:text-rose-300',
    ringBg: 'bg-slate-400/80 dark:bg-rose-200/40',
  },
  violet: {
    paper: 'bg-[#f5f3ff] dark:bg-[#171326]',
    border: 'border-violet-300/90 dark:border-violet-400/35',
    ruleColor: 'rgba(124, 58, 237, 0.13)',
    marginLine: 'bg-violet-400/35 dark:bg-violet-400/25',
    tape: 'bg-violet-200/75 dark:bg-violet-300/25 border-violet-300/60 dark:border-violet-300/25',
    highlight: 'bg-violet-300/70 dark:bg-violet-400/25 text-slate-900 dark:text-violet-100',
    check: 'text-violet-600 dark:text-violet-300',
    ringBg: 'bg-slate-400/80 dark:bg-violet-200/40',
  },
};

/**
 * Tactile hand-annotated mini notepad / sticky note callout with ruled lines and optional curved arrow.
 */
export const ComicNotepadCard: React.FC<ComicNotepadCardProps> = ({
  title,
  lines,
  color = 'amber',
  variant = 'spiral',
  rotateClass = '-rotate-1',
  arrowDirection,
  arrowPosition = 'left',
  reducedMotion = false,
  className = '',
}) => {
  const theme = NOTEPAD_THEMES[color];

  const springCard = {
    type: 'spring' as const,
    stiffness: 380,
    damping: 24,
    mass: 0.78,
  };

  const springChild = {
    type: 'spring' as const,
    stiffness: 440,
    damping: 24,
  };

  const cardVariants = reducedMotion
    ? undefined
    : {
        rest: { y: 0, scale: 1 },
        active: {
          y: -6,
          scale: 1.022,
          transition: springCard,
        },
      };

  const bindingVariants = reducedMotion
    ? undefined
    : {
        rest: { y: 0, scale: 1 },
        active: {
          y: -2,
          scale: 1.04,
          transition: springChild,
        },
      };

  const titleVariants = reducedMotion
    ? undefined
    : {
        rest: { x: 0, scale: 1 },
        active: {
          x: 3,
          scale: 1.03,
          transition: springChild,
        },
      };

  const card = (
    <motion.div
      initial={reducedMotion ? false : { opacity: 0, y: 10, scale: 0.98 }}
      whileInView={{ opacity: 1, y: 0, scale: 1 }}
      viewport={{ once: true, amount: 0.2 }}
      transition={{ duration: 0.34, ease: [0.16, 1, 0.3, 1] }}
      className={`h-full ${className}`}
    >
      <motion.div
        tabIndex={0}
        initial="rest"
        animate="rest"
        whileHover={reducedMotion ? undefined : 'active'}
        whileFocus={reducedMotion ? undefined : 'active'}
        variants={cardVariants}
        style={{
          ...COMIC_FONT_STYLE,
          backgroundImage: `repeating-linear-gradient(to bottom, transparent 0px, transparent 23px, ${theme.ruleColor} 24px)`,
        }}
        className={`relative h-full rounded-xl border ${theme.paper} ${theme.border} px-4 pb-3.5 ${
          variant === 'spiral' ? 'pt-5 pl-6' : 'pt-4'
        } shadow-[0_10px_26px_rgba(15,23,42,0.09)] hover:shadow-[0_18px_36px_rgba(15,23,42,0.14)] dark:shadow-[0_12px_30px_rgba(0,0,0,0.55)] dark:hover:shadow-[0_20px_42px_rgba(0,0,0,0.72)] transition-shadow duration-200 outline-none focus-visible:ring-2 focus-visible:ring-amber-400/80 dark:focus-visible:ring-sky-400/80 ${rotateClass}`}
      >
        {/* Top Binding: Spiral Notebook Rings OR Translucent Masking Tape */}
        {variant === 'spiral' ? (
          <>
            <motion.div
              aria-hidden="true"
              variants={bindingVariants}
              className="pointer-events-none absolute -top-2 inset-x-4 flex items-center justify-between"
            >
              {Array.from({ length: 7 }).map((_, idx) => (
                <span key={idx} className="flex flex-col items-center">
                  <span className={`w-1.5 h-3.5 rounded-full ${theme.ringBg} shadow-xs`} />
                  <span className="w-2 h-2 -mt-1 rounded-full bg-slate-900/15 dark:bg-black/60" />
                </span>
              ))}
            </motion.div>
            {/* Vertical notebook margin rule */}
            <span
              aria-hidden="true"
              className={`pointer-events-none absolute top-0 bottom-0 left-3.5 w-px ${theme.marginLine}`}
            />
          </>
        ) : (
          <motion.span
            aria-hidden="true"
            variants={bindingVariants}
            className={`pointer-events-none absolute -top-2.5 left-1/2 -translate-x-1/2 w-16 h-4 rounded-[3px] border backdrop-blur-[1px] -rotate-2 ${theme.tape}`}
          />
        )}

        <div className="space-y-1.5 relative z-10">
          <motion.div variants={titleVariants} className="inline-block origin-left">
            <span
              className={`inline-block px-2 py-0.5 rounded-[5px] text-[15px] sm:text-base font-bold leading-snug -skew-x-3 ${theme.highlight}`}
            >
              <span className="inline-block skew-x-3">{title}</span>
            </span>
          </motion.div>

          <ul className="space-y-1 text-[14.5px] sm:text-[15px] leading-[1.35] text-slate-800 dark:text-slate-200">
            {lines.map((line, i) => (
              <motion.li
                key={i}
                variants={
                  reducedMotion
                    ? undefined
                    : {
                        rest: { x: 0 },
                        active: {
                          x: 3.5,
                          transition: {
                            ...springChild,
                            delay: i * 0.035,
                          },
                        },
                      }
                }
                className="flex items-start gap-1.5"
              >
                <motion.span
                  variants={
                    reducedMotion
                      ? undefined
                      : {
                          rest: { scale: 1, rotate: 0 },
                          active: {
                            scale: 1.2,
                            rotate: -8,
                            transition: {
                              ...springChild,
                              delay: i * 0.035,
                            },
                          },
                        }
                  }
                  className={`font-bold shrink-0 inline-block ${theme.check}`}
                  aria-hidden="true"
                >
                  ✓
                </motion.span>
                <span>{line}</span>
              </motion.li>
            ))}
          </ul>
        </div>
      </motion.div>
    </motion.div>
  );

  if (!arrowDirection) return card;

  const arrow = (
    <ComicCurvedArrow
      direction={arrowDirection}
      color={color}
      reducedMotion={reducedMotion}
    />
  );

  if (arrowPosition === 'top' || arrowPosition === 'bottom') {
    return (
      <div className="inline-flex flex-col items-center gap-1.5">
        {arrowPosition === 'top' && arrow}
        {card}
        {arrowPosition === 'bottom' && arrow}
      </div>
    );
  }

  return (
    <div className="inline-flex items-center gap-2">
      {arrowPosition === 'left' && arrow}
      {card}
      {arrowPosition === 'right' && arrow}
    </div>
  );
};

