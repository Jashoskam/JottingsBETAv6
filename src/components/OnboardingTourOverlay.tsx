import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { getActiveSupabaseToken } from './admin/adminApiClient';

// Bumped to v3 after fixing panel auto-open & empty-canvas spotlight targeting
export const ONBOARDING_TOUR_STORAGE_KEY = 'jottinglabs_onboarding_tour_v3_done';

export type OnboardingTelemetryStatus = 'in_progress' | 'completed' | 'skipped';

interface OnboardingTourOverlayProps {
  isOpen: boolean;
  onClose: () => void;
  onPrepareStep?: (stepId: string) => void;
  onOpenHelp?: () => void;
  onOpenFeedback?: () => void;
  isProCloudMode?: boolean;
  userId?: string | null;
  userEmail?: string | null;
}

interface SpotlightStep {
  id: string;
  selectors: string[];
  headline: string;
  subline: string;
  proSubline?: string;
  pad?: number;
  maxFocusHeight?: number;
  reserveBottomSpace?: number;
  minExpectedWidth?: number;
  accentColor: string;
}

const SPOTLIGHT_STEPS: SpotlightStep[] = [
  {
    id: 'local-files',
    selectors: ['[data-tour-target="local-files"]'],
    headline: 'Your local files live here.',
    subline: 'Free mode stays 100% on your device — private & offline (no cloud link sharing).',
    proSubline: 'Manage local folders and cloud-synced notebooks side by side.',
    pad: 6,
    maxFocusHeight: 560,
    minExpectedWidth: 120,
    accentColor: '#a5b4fc',
  },
  {
    id: 'file-menus',
    selectors: ['[data-tour-target="file-menus"]'],
    headline: 'File, View & Insert menus.',
    subline: 'Export Print-Optimized PDFs with live preview, switch layouts, or insert blocks.',
    pad: 8,
    accentColor: '#fde68a',
  },
  {
    id: 'canvas-editor',
    selectors: ['#main-document-workspace-canvas', '[data-tour-target="canvas-area"]'],
    headline: 'Write, compute & link here.',
    subline: 'Create a note or type / anywhere for headings, runnable code, LaTeX math, or tables.',
    pad: 8,
    reserveBottomSpace: 195,
    accentColor: '#c4b5fd',
  },
  {
    id: 'ai-panel',
    selectors: ['[data-tour-target="ai-panel"]'],
    headline: 'Local Ollama AI — optional.',
    subline: 'Auto-detects Ollama models on your device. Zero forced cloud chatbot.',
    pad: 6,
    maxFocusHeight: 560,
    minExpectedWidth: 160,
    accentColor: '#67e8f9',
  },
  {
    id: 'profile-help',
    selectors: ['[data-tour-target="profile-help"]'],
    headline: 'Help manual & settings.',
    subline: 'Press ⌘H / Ctrl+H anytime for the guide, or replay this tour from here.',
    pad: 8,
    accentColor: '#fcd34d',
  },
  {
    id: 'feedback-btn',
    selectors: ['[data-tour-target="feedback-btn"]'],
    headline: 'Found a bug? Send it fast.',
    subline: 'Press Ctrl+Shift+Alt+R to snap a screenshot and send feedback in seconds.',
    pad: 10,
    accentColor: '#fda4af',
  },
];

interface TargetRect {
  top: number;
  left: number;
  width: number;
  height: number;
  right: number;
  bottom: number;
}

interface ClickRipple {
  id: number;
  x: number;
  y: number;
}

function measureTarget(step: SpotlightStep): TargetRect | null {
  if (typeof window === 'undefined') return null;

  for (const selector of step.selectors) {
    const el = document.querySelector<HTMLElement>(selector);
    if (!el) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 12 || r.height < 12) continue;
    if (r.right < 0 || r.left > window.innerWidth || r.bottom < 0 || r.top > window.innerHeight) {
      continue;
    }

    const pad = step.pad ?? 8;
    const clampedTop = Math.max(4, r.top - pad);
    const clampedLeft = Math.max(4, r.left - pad);
    let rawBottom = Math.min(window.innerHeight - 4, r.bottom + pad);
    const rawRight = Math.min(window.innerWidth - 4, r.right + pad);

    // Reserve clean dark blurred space underneath large center-canvas targets so text & arrow sit cleanly below
    if (step.reserveBottomSpace && rawBottom > window.innerHeight - step.reserveBottomSpace) {
      rawBottom = Math.max(clampedTop + 140, window.innerHeight - step.reserveBottomSpace);
    }

    const maxH = step.maxFocusHeight
      ? Math.min(step.maxFocusHeight, window.innerHeight - clampedTop - 16)
      : rawBottom - clampedTop;
    const height = Math.max(28, Math.min(rawBottom - clampedTop, maxH));
    const width = Math.max(28, rawRight - clampedLeft);

    return {
      top: clampedTop,
      left: clampedLeft,
      width,
      height,
      right: clampedLeft + width,
      bottom: clampedTop + height,
    };
  }

  return null;
}

async function reportOnboardingTelemetry(payload: {
  status: OnboardingTelemetryStatus;
  stepReached: number;
  totalSteps: number;
  userId?: string | null;
  userEmail?: string | null;
}) {
  try {
    const token = await getActiveSupabaseToken();
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    };
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
    await fetch('/api/telemetry/onboarding', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        status: payload.status,
        stepReached: payload.stepReached,
        totalSteps: payload.totalSteps,
        userId: payload.userId || undefined,
        userEmail: payload.userEmail || undefined,
      }),
      keepalive: true,
    });
  } catch {
    // Silent non-blocking telemetry
  }
}

export const OnboardingTourOverlay: React.FC<OnboardingTourOverlayProps> = ({
  isOpen,
  onClose,
  onPrepareStep,
  isProCloudMode = false,
  userId = null,
  userEmail = null,
}) => {
  const [stepIndex, setStepIndex] = useState(0);
  const [rect, setRect] = useState<TargetRect | null>(null);
  const [viewport, setViewport] = useState({ w: 1280, h: 800 });
  const [ripple, setRipple] = useState<ClickRipple | null>(null);
  const reportedStartRef = useRef(false);
  const prepareStepRef = useRef(onPrepareStep);
  prepareStepRef.current = onPrepareStep;

  const totalSteps = SPOTLIGHT_STEPS.length;

  useEffect(() => {
    if (isOpen) {
      setStepIndex(0);
      if (!reportedStartRef.current) {
        reportedStartRef.current = true;
        void reportOnboardingTelemetry({
          status: 'in_progress',
          stepReached: 1,
          totalSteps,
          userId,
          userEmail,
        });
      }
    } else {
      reportedStartRef.current = false;
    }
  }, [isOpen, totalSteps, userId, userEmail]);

  // Ask host workspace to reveal/focus the relevant panel BEFORE measuring
  useEffect(() => {
    if (!isOpen) return;
    const step = SPOTLIGHT_STEPS[stepIndex];
    prepareStepRef.current?.(step.id);
  }, [isOpen, stepIndex]);

  const finishTour = useCallback(
    (outcome: 'completed' | 'skipped', reachedStep: number) => {
      try {
        window.localStorage?.setItem(ONBOARDING_TOUR_STORAGE_KEY, 'true');
      } catch {
        // ignore
      }
      void reportOnboardingTelemetry({
        status: outcome,
        stepReached: reachedStep,
        totalSteps,
        userId,
        userEmail,
      });
      onClose();
    },
    [onClose, totalSteps, userId, userEmail]
  );

  const handleAdvance = useCallback(
    (clickEvent?: React.MouseEvent<HTMLDivElement>) => {
      if (clickEvent) {
        setRipple({ id: Date.now(), x: clickEvent.clientX, y: clickEvent.clientY });
      }
      if (stepIndex < totalSteps - 1) {
        const nextStep = stepIndex + 1;
        setStepIndex(nextStep);
        void reportOnboardingTelemetry({
          status: 'in_progress',
          stepReached: nextStep + 1,
          totalSteps,
          userId,
          userEmail,
        });
      } else {
        finishTour('completed', totalSteps);
      }
    },
    [stepIndex, totalSteps, userId, userEmail, finishTour]
  );

  // Continuously track the target element while Framer Motion panels slide open (200-350ms)
  useLayoutEffect(() => {
    if (!isOpen) return;
    const step = SPOTLIGHT_STEPS[stepIndex];
    let cancelled = false;
    let frameCount = 0;
    let rafId = 0;

    const update = () => {
      if (cancelled) return;
      setViewport({ w: window.innerWidth, h: window.innerHeight });
      const measured = measureTarget(step);
      setRect(measured);
    };

    // Poll smoothly across the first ~32 animation frames (~520ms) so sliding panels are tracked frame-by-frame
    const trackLoop = () => {
      if (cancelled) return;
      update();
      frameCount += 1;
      if (frameCount < 34) {
        rafId = window.requestAnimationFrame(trackLoop);
      }
    };

    update();
    rafId = window.requestAnimationFrame(trackLoop);
    window.addEventListener('resize', update);
    window.addEventListener('scroll', update, true);

    return () => {
      cancelled = true;
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', update);
      window.removeEventListener('scroll', update, true);
    };
  }, [isOpen, stepIndex]);

  // Keyboard shortcuts: Space/Enter/Right -> Next, Left -> Back, Esc -> Skip
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        finishTour('skipped', stepIndex + 1);
      } else if (e.key === 'ArrowRight' || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        handleAdvance();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setStepIndex((i) => Math.max(0, i - 1));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, stepIndex, handleAdvance, finishTour]);

  if (!isOpen || typeof window === 'undefined') return null;

  const step = SPOTLIGHT_STEPS[stepIndex];
  const subline = isProCloudMode && step.proSubline ? step.proSubline : step.subline;
  const isLast = stepIndex === totalSteps - 1;

  // Smart non-overlapping floating callout placement & organic hand-drawn arrow geometry
  const CALLOUT_W = Math.min(324, viewport.w - 32);
  const CALLOUT_H = 116;
  const GAP = 56;

  let calloutLeft = Math.round((viewport.w - CALLOUT_W) / 2);
  let calloutTop = Math.round((viewport.h - CALLOUT_H) / 2);
  let arrowStart = { x: 0, y: 0 };
  let arrowEnd = { x: 0, y: 0 };
  let showArrow = false;

  if (rect) {
    const spaceRight = viewport.w - rect.right;
    const spaceLeft = rect.left;
    const spaceBelow = viewport.h - rect.bottom;
    const spaceAbove = rect.top;

    const targetCenterX = rect.left + rect.width / 2;
    const targetCenterY = rect.top + rect.height / 2;

    if (spaceRight >= CALLOUT_W + GAP) {
      calloutLeft = Math.min(viewport.w - CALLOUT_W - 24, rect.right + GAP);
      calloutTop = Math.max(28, Math.min(viewport.h - CALLOUT_H - 28, targetCenterY - CALLOUT_H / 2));
      arrowStart = { x: calloutLeft - 12, y: calloutTop + 34 };
      arrowEnd = {
        x: rect.right + 10,
        y: Math.max(rect.top + 16, Math.min(rect.bottom - 16, targetCenterY)),
      };
      showArrow = true;
    } else if (spaceLeft >= CALLOUT_W + GAP) {
      calloutLeft = Math.max(24, rect.left - CALLOUT_W - GAP);
      calloutTop = Math.max(28, Math.min(viewport.h - CALLOUT_H - 28, targetCenterY - CALLOUT_H / 2));
      arrowStart = { x: calloutLeft + CALLOUT_W + 12, y: calloutTop + 34 };
      arrowEnd = {
        x: rect.left - 10,
        y: Math.max(rect.top + 16, Math.min(rect.bottom - 16, targetCenterY)),
      };
      showArrow = true;
    } else if (spaceBelow >= CALLOUT_H + GAP) {
      calloutLeft = Math.max(20, Math.min(viewport.w - CALLOUT_W - 20, targetCenterX - CALLOUT_W / 2));
      calloutTop = Math.min(viewport.h - CALLOUT_H - 22, rect.bottom + GAP);
      arrowStart = { x: calloutLeft + CALLOUT_W / 2, y: calloutTop - 12 };
      arrowEnd = {
        x: Math.max(rect.left + 24, Math.min(rect.right - 24, targetCenterX)),
        y: rect.bottom + 10,
      };
      showArrow = true;
    } else if (spaceAbove >= CALLOUT_H + GAP) {
      calloutLeft = Math.max(20, Math.min(viewport.w - CALLOUT_W - 20, targetCenterX - CALLOUT_W / 2));
      calloutTop = Math.max(24, rect.top - CALLOUT_H - GAP);
      arrowStart = { x: calloutLeft + CALLOUT_W / 2, y: calloutTop + CALLOUT_H + 10 };
      arrowEnd = {
        x: Math.max(rect.left + 24, Math.min(rect.right - 24, targetCenterX)),
        y: rect.top - 10,
      };
      showArrow = true;
    } else {
      calloutLeft = Math.round((viewport.w - CALLOUT_W) / 2);
      calloutTop = Math.max(24, viewport.h - CALLOUT_H - 34);
      arrowStart = { x: calloutLeft + CALLOUT_W / 2, y: calloutTop - 10 };
      arrowEnd = { x: calloutLeft + CALLOUT_W / 2 - 12, y: Math.max(rect.top + 32, calloutTop - 52) };
      showArrow = true;
    }
  }

  // Smooth hand-drawn quadratic curve control point for the arrow
  const ctrlX = (arrowStart.x + arrowEnd.x) / 2 + (arrowEnd.y - arrowStart.y) * 0.18;
  const ctrlY = (arrowStart.y + arrowEnd.y) / 2 - (arrowEnd.x - arrowStart.x) * 0.18;

  // Arrowhead vector aligned to curve tangent at end
  const angle = Math.atan2(arrowEnd.y - ctrlY, arrowEnd.x - ctrlX);
  const headLen = 12;
  const headX1 = arrowEnd.x - headLen * Math.cos(angle - Math.PI / 5.6);
  const headY1 = arrowEnd.y - headLen * Math.sin(angle - Math.PI / 5.6);
  const headX2 = arrowEnd.x - headLen * Math.cos(angle + Math.PI / 5.6);
  const headY2 = arrowEnd.y - headLen * Math.sin(angle + Math.PI / 5.6);

  return createPortal(
    <div
      data-keep-dark="true"
      onClick={handleAdvance}
      className="fixed inset-0 z-[10060] cursor-pointer select-none overflow-hidden"
      role="dialog"
      aria-modal="true"
      aria-label="JottingLabs spotlight onboarding walkthrough"
    >
      {/* 4-Panel Real Blur Spotlight Backdrop: strongly blurs & dims everything outside the active element */}
      {rect ? (
        <>
          <div
            data-keep-dark="true"
            className="fixed left-0 right-0 top-0 bg-slate-950/64 dark:bg-slate-950/64 backdrop-blur-[8px]"
            style={{ height: `${Math.max(0, rect.top)}px` }}
          />
          <div
            data-keep-dark="true"
            className="fixed left-0 right-0 bottom-0 bg-slate-950/64 dark:bg-slate-950/64 backdrop-blur-[8px]"
            style={{ top: `${Math.min(viewport.h, rect.bottom)}px` }}
          />
          <div
            data-keep-dark="true"
            className="fixed left-0 bg-slate-950/64 dark:bg-slate-950/64 backdrop-blur-[8px]"
            style={{
              top: `${rect.top}px`,
              height: `${rect.height}px`,
              width: `${Math.max(0, rect.left)}px`,
            }}
          />
          <div
            data-keep-dark="true"
            className="fixed right-0 bg-slate-950/64 dark:bg-slate-950/64 backdrop-blur-[8px]"
            style={{
              top: `${rect.top}px`,
              height: `${rect.height}px`,
              left: `${Math.min(viewport.w, rect.right)}px`,
            }}
          />
          {/* Crisp illuminated focus ring around the unblurred spotlighted element */}
          <div
            data-keep-dark="true"
            className="fixed rounded-xl pointer-events-none"
            style={{
              top: `${rect.top}px`,
              left: `${rect.left}px`,
              width: `${rect.width}px`,
              height: `${rect.height}px`,
              boxShadow: `0 0 0 2.5px ${step.accentColor}, 0 0 0 7px rgba(99, 102, 241, 0.24), 0 18px 48px rgba(0, 0, 0, 0.48)`,
            }}
          />
        </>
      ) : (
        <div
          data-keep-dark="true"
          className="fixed inset-0 bg-slate-950/68 dark:bg-slate-950/68 backdrop-blur-[8px]"
        />
      )}

      {/* Subtle click-anywhere kinetic feedback ring */}
      {ripple && (
        <span
          key={ripple.id}
          data-keep-dark="true"
          className="pointer-events-none fixed z-[10064] w-9 h-9 -ml-4.5 -mt-4.5 rounded-full border-2 border-indigo-200/80 animate-ping"
          style={{ left: `${ripple.x}px`, top: `${ripple.y}px`, animationDuration: '420ms', animationIterationCount: 1 }}
        />
      )}

      {/* Hand-drawn curved SVG arrow pointing straight from the handwritten text to the focused element */}
      {showArrow && (
        <svg
          key={`arrow-${step.id}`}
          data-keep-dark="true"
          className="fixed inset-0 w-full h-full pointer-events-none z-[10061]"
          aria-hidden="true"
        >
          <path
            d={`M ${arrowStart.x} ${arrowStart.y} Q ${ctrlX} ${ctrlY} ${arrowEnd.x} ${arrowEnd.y}`}
            fill="none"
            stroke={step.accentColor}
            strokeWidth="2.8"
            strokeLinecap="round"
            style={{ filter: 'drop-shadow(0 2px 8px rgba(0,0,0,0.75))' }}
          />
          <path
            d={`M ${headX1} ${headY1} L ${arrowEnd.x} ${arrowEnd.y} L ${headX2} ${headY2}`}
            fill="none"
            stroke={step.accentColor}
            strokeWidth="2.8"
            strokeLinecap="round"
            strokeLinejoin="round"
            style={{ filter: 'drop-shadow(0 2px 8px rgba(0,0,0,0.75))' }}
          />
        </svg>
      )}

      {/* Minimal 1-2 Line Floating Callout (NO bulky box, NO Next button — click anywhere to continue) */}
      <div
        key={`callout-${step.id}`}
        data-keep-dark="true"
        className="fixed z-[10062] pointer-events-none"
        style={{
          left: `${calloutLeft}px`,
          top: `${calloutTop}px`,
          width: `${CALLOUT_W}px`,
        }}
      >
        <div data-keep-dark="true" className="space-y-1.5 drop-shadow-[0_4px_16px_rgba(0,0,0,0.92)]">
          <div className="inline-block relative">
            <div
              data-keep-dark="true"
              className="text-[26px] leading-[1.12] text-white dark:text-white tracking-wide"
              style={{ fontFamily: "'Patrick Hand', cursive" }}
            >
              {step.headline}
            </div>
            {/* Hand-drawn marker underline */}
            <svg
              className="w-full h-2.5 -mt-0.5 overflow-visible"
              viewBox="0 0 220 10"
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              <path
                d="M 2 7 Q 65 2, 130 6 T 218 4"
                fill="none"
                stroke={step.accentColor}
                strokeWidth="3"
                strokeLinecap="round"
                opacity="0.88"
              />
            </svg>
          </div>

          <p
            data-keep-dark="true"
            className="text-[13.5px] leading-snug text-slate-100 dark:text-slate-100 font-medium"
          >
            {subline}
          </p>

          <div
            data-keep-dark="true"
            className="pt-1.5 flex items-center gap-2.5 text-[11px] font-mono text-indigo-200 dark:text-indigo-200"
          >
            <div className="flex items-center gap-1" aria-hidden="true">
              {SPOTLIGHT_STEPS.map((s, idx) => (
                <span
                  key={s.id}
                  data-keep-dark="true"
                  className="h-1.5 rounded-full transition-all duration-200"
                  style={{
                    width: idx === stepIndex ? '16px' : '6px',
                    backgroundColor: idx === stepIndex ? step.accentColor : 'rgba(255,255,255,0.32)',
                  }}
                />
              ))}
            </div>
            <span className="opacity-95">
              {isLast ? 'Click anywhere to finish' : 'Click anywhere'}
            </span>
          </div>
        </div>
      </div>

      {/* Subtle corner Skip button (only interactive escape hatch — stops propagation) */}
      <button
        type="button"
        data-keep-dark="true"
        onClick={(e) => {
          e.stopPropagation();
          finishTour('skipped', stepIndex + 1);
        }}
        className="fixed top-4 right-4 z-[10063] px-3.5 py-1.5 rounded-full bg-zinc-900/85 dark:bg-zinc-900/85 hover:bg-zinc-800 dark:hover:bg-zinc-800 text-slate-100 dark:text-slate-100 hover:text-white border border-white/20 dark:border-white/20 text-xs font-medium backdrop-blur-md transition-colors cursor-pointer"
      >
        Skip · Esc
      </button>
    </div>,
    window.document.body
  );
};
