import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  GripHorizontal,
  Lock,
  Pin,
  StickyNote,
  Trash2,
  Unlock,
} from 'lucide-react';
import { WorkspaceNotepad } from '../types';

export interface NotepadAnchorMeta {
  anchorBlockId?: string;
  anchorOffsetX?: number;
  anchorOffsetY?: number;
}

interface WorkspaceNotepadLayerProps {
  notepads: WorkspaceNotepad[];
  isPlacing: boolean;
  onCancelPlacing: () => void;
  onPlaceNotepadAt: (x: number, y: number, anchor?: NotepadAnchorMeta) => void;
  onUpdateNotepad: (id: string, updates: Partial<WorkspaceNotepad>) => void;
  onCommitNotepad?: (id: string, updates: Partial<WorkspaceNotepad>) => void;
  onDeleteNotepad: (id: string) => void;
  onBringToFront: (id: string) => void;
  focusedNotepadId?: string | null;
  onClearFocusedNotepad?: () => void;
  readOnly?: boolean;
  zoomScale?: number;
}

const DEFAULT_WIDTH = 340;
const DEFAULT_HEIGHT = 200;
const MIN_WIDTH = 220;
const MIN_HEIGHT = 120;
const COLLAPSED_WIDTH = 230;
const COLLAPSED_HEIGHT = 40;

const HANDWRITTEN_FONT = "'Patrick Hand', 'Comic Neue', 'Segoe Print', cursive, sans-serif";

function getBlockElementsInCanvas(canvasEl: HTMLElement): Array<{ id: string; el: HTMLElement }> {
  const candidates = Array.from(
    canvasEl.querySelectorAll('[data-block-id], [id^="block-"]')
  ) as HTMLElement[];
  const result: Array<{ id: string; el: HTMLElement }> = [];
  const seen = new Set<string>();
  for (const el of candidates) {
    if (el.id.startsWith('block-input-')) continue;
    if (el.closest('[data-notepad-id]')) continue;
    const canonicalId = (
      el.getAttribute('data-block-id') || el.id.replace(/^block-(?:read-)?/, '')
    ).trim();
    if (!canonicalId || seen.has(canonicalId)) continue;
    seen.add(canonicalId);
    result.push({ id: canonicalId, el });
  }
  return result;
}

function shallowEqualNumMap(a: Record<string, number>, b: Record<string, number>): boolean {
  const keysA = Object.keys(a);
  const keysB = Object.keys(b);
  if (keysA.length !== keysB.length) return false;
  for (const k of keysA) {
    if (a[k] !== b[k]) return false;
  }
  return true;
}

interface NotepadTextareaProps {
  padId: string;
  externalContent: string;
  readOnly: boolean;
  onRegisterRef: (el: HTMLTextAreaElement | null) => void;
  onDraftChange: (id: string, content: string) => void;
  onDraftCommit: (id: string, content: string) => void;
  onFocusPad: (id: string) => void;
}

const NotepadTextarea: React.FC<NotepadTextareaProps> = React.memo(
  ({
    padId,
    externalContent,
    readOnly,
    onRegisterRef,
    onDraftChange,
    onDraftCommit,
    onFocusPad,
  }) => {
    const [draft, setDraft] = useState<string>(externalContent);
    const isFocusedRef = useRef(false);
    const isDirtyRef = useRef(false);
    const debounceRef = useRef<number | null>(null);
    const latestDraftRef = useRef<string>(externalContent);
    latestDraftRef.current = draft;

    // Only accept external updates when the user is not actively typing in this textarea
    useEffect(() => {
      if (!isFocusedRef.current && externalContent !== latestDraftRef.current) {
        setDraft(externalContent);
        isDirtyRef.current = false;
      }
    }, [externalContent]);

    useEffect(() => {
      return () => {
        if (debounceRef.current !== null) {
          window.clearTimeout(debounceRef.current);
          debounceRef.current = null;
        }
        if (isDirtyRef.current && !readOnly) {
          isDirtyRef.current = false;
          onDraftCommit(padId, latestDraftRef.current);
        }
      };
    }, [padId, readOnly, onDraftCommit]);

    const handleChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
      if (readOnly) return;
      const nextVal = e.target.value;
      setDraft(nextVal);
      isDirtyRef.current = true;

      if (debounceRef.current !== null) {
        window.clearTimeout(debounceRef.current);
      }
      debounceRef.current = window.setTimeout(() => {
        debounceRef.current = null;
        if (isDirtyRef.current) {
          onDraftChange(padId, nextVal);
        }
      }, 160);
    };

    const handleBlur = () => {
      isFocusedRef.current = false;
      if (debounceRef.current !== null) {
        window.clearTimeout(debounceRef.current);
        debounceRef.current = null;
      }
      if (isDirtyRef.current && !readOnly) {
        isDirtyRef.current = false;
        onDraftCommit(padId, latestDraftRef.current);
      }
    };

    return (
      <textarea
        ref={onRegisterRef}
        value={draft}
        readOnly={readOnly}
        onChange={handleChange}
        onFocus={() => {
          isFocusedRef.current = true;
          onFocusPad(padId);
        }}
        onBlur={handleBlur}
        onPointerDown={(e) => e.stopPropagation()}
        placeholder="Write a quick note..."
        spellCheck={false}
        style={{
          fontFamily: HANDWRITTEN_FONT,
          color: '#2D2E2A',
        }}
        className="w-full flex-1 bg-transparent border-0 outline-none resize-none px-6 pb-5 pt-0.5 text-[20px] leading-[1.42] tracking-[0.01em] placeholder:text-[#8C7B3B]/60 select-text custom-scrollbar"
      />
    );
  }
);

type TransientRect = { x: number; y: number; width?: number; height?: number };

type ActiveGesture =
  | {
      kind: 'drag';
      id: string;
      startClientX: number;
      startClientY: number;
      originX: number;
      originY: number;
      width: number;
      height: number;
      boundsW: number;
      boundsH: number;
      zoom: number;
      moved: boolean;
      blockSnapshot: Array<{ id: string; top: number; bottom: number }>;
    }
  | {
      kind: 'resize';
      id: string;
      edge: 'right' | 'bottom' | 'both';
      startClientX: number;
      startClientY: number;
      originX: number;
      originY: number;
      originWidth: number;
      originHeight: number;
      boundsW: number;
      boundsH: number;
      zoom: number;
    };

export const WorkspaceNotepadLayer: React.FC<WorkspaceNotepadLayerProps> = ({
  notepads,
  isPlacing,
  onCancelPlacing,
  onPlaceNotepadAt,
  onUpdateNotepad,
  onCommitNotepad,
  onDeleteNotepad,
  onBringToFront,
  focusedNotepadId,
  onClearFocusedNotepad,
  readOnly = false,
  zoomScale,
}) => {
  const layerRef = useRef<HTMLDivElement>(null);
  const textareaRefs = useRef<Record<string, HTMLTextAreaElement | null>>({});

  // Gesture refs & 60fps local transient coordinates (zero parent re-renders while dragging/resizing)
  const gestureRef = useRef<ActiveGesture | null>(null);
  const latestGestureRectRef = useRef<Record<string, TransientRect>>({});
  const rafFrameRef = useRef<number | null>(null);
  const suppressClickIdRef = useRef<string | null>(null);

  const [activeGestureId, setActiveGestureId] = useState<string | null>(null);
  const [transientRects, setTransientRects] = useState<Record<string, TransientRect>>({});
  const [containerBounds, setContainerBounds] = useState<{ width: number; height: number } | null>(null);
  const [blockTopMap, setBlockTopMap] = useState<Record<string, number>>({});
  const [savedNoticeId, setSavedNoticeId] = useState<string | null>(null);

  const onUpdateRef = useRef(onUpdateNotepad);
  onUpdateRef.current = onUpdateNotepad;
  const onCommitRef = useRef(onCommitNotepad);
  onCommitRef.current = onCommitNotepad;

  const getEffectiveZoom = useCallback(() => {
    if (typeof zoomScale === 'number' && zoomScale > 0) return zoomScale;
    const el = layerRef.current;
    if (!el || !el.offsetWidth) return 1;
    const ratio = el.getBoundingClientRect().width / el.offsetWidth;
    return ratio > 0.25 && ratio < 4 ? ratio : 1;
  }, [zoomScale]);

  const captureBlockSnapshot = useCallback((): Array<{ id: string; top: number; bottom: number }> => {
    const canvasEl = layerRef.current?.parentElement;
    if (!canvasEl) return [];
    const safeZoom = getEffectiveZoom();
    const canvasRect = canvasEl.getBoundingClientRect();
    const blockEls = getBlockElementsInCanvas(canvasEl);
    return blockEls.map((item) => {
      const bRect = item.el.getBoundingClientRect();
      return {
        id: item.id,
        top: (bRect.top - canvasRect.top) / safeZoom,
        bottom: (bRect.bottom - canvasRect.top) / safeZoom,
      };
    });
  }, [getEffectiveZoom]);

  const anchorFromSnapshot = (
    x: number,
    y: number,
    snapshot: Array<{ id: string; top: number; bottom: number }>
  ): NotepadAnchorMeta => {
    if (snapshot.length === 0) return {};
    let bestId: string | undefined;
    let bestOffsetY = 0;
    let minDist = Infinity;

    for (const item of snapshot) {
      if (y >= item.top - 12 && y <= item.bottom + 12) {
        bestId = item.id;
        bestOffsetY = Math.round(y - item.top);
        minDist = 0;
        break;
      }
      const dist = y < item.top ? item.top - y : y - item.bottom;
      if (dist < minDist) {
        minDist = dist;
        bestId = item.id;
        bestOffsetY = Math.round(y - item.top);
      }
    }

    return bestId
      ? {
          anchorBlockId: bestId,
          anchorOffsetX: Math.round(x),
          anchorOffsetY: bestOffsetY,
        }
      : {};
  };

  const computeAnchorForPosition = useCallback(
    (x: number, y: number): NotepadAnchorMeta => {
      return anchorFromSnapshot(x, y, captureBlockSnapshot());
    },
    [captureBlockSnapshot]
  );

  const measureLayoutAndBlocks = useCallback(() => {
    if (gestureRef.current) return;
    const el = layerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const z =
      typeof zoomScale === 'number' && zoomScale > 0
        ? zoomScale
        : el.offsetWidth > 0
        ? rect.width / el.offsetWidth
        : 1;
    const safeZoom = z > 0.25 && z < 4 ? z : 1;

    const nextW = Math.round(el.offsetWidth || rect.width / safeZoom);
    const nextH = Math.round(el.offsetHeight || rect.height / safeZoom);

    setContainerBounds((prev) => {
      if (prev && prev.width === nextW && prev.height === nextH) return prev;
      return { width: nextW, height: nextH };
    });

    const canvasEl = el.parentElement;
    if (!canvasEl) return;
    const canvasRect = canvasEl.getBoundingClientRect();
    const blockEls = getBlockElementsInCanvas(canvasEl);
    const nextMap: Record<string, number> = {};
    for (const item of blockEls) {
      const bRect = item.el.getBoundingClientRect();
      nextMap[item.id] = Math.round((bRect.top - canvasRect.top) / safeZoom);
    }

    setBlockTopMap((prev) => (shallowEqualNumMap(prev, nextMap) ? prev : nextMap));
  }, [zoomScale]);

  useEffect(() => {
    // Do not attach expensive canvas-wide ResizeObserver / subtree MutationObserver when no notepads exist
    if (notepads.length === 0 && !isPlacing) {
      return;
    }

    const el = layerRef.current;
    if (!el) return;
    const canvasEl = el.parentElement;
    let rafId: number | null = null;
    const scheduleMeasure = () => {
      if (gestureRef.current) return;
      if (rafId !== null) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        rafId = null;
        measureLayoutAndBlocks();
      });
    };

    measureLayoutAndBlocks();
    const ro = new ResizeObserver(scheduleMeasure);
    ro.observe(el);
    if (canvasEl) ro.observe(canvasEl);

    const mo = canvasEl
      ? new MutationObserver((mutations) => {
          // Ignore DOM mutations originating strictly inside notepads so typing/badges never cause layout loops
          const hasNonNotepadMutation = mutations.some((m) => {
            const targetEl = m.target as HTMLElement | null;
            if (!targetEl) return false;
            if (targetEl === el || el.contains(targetEl)) return false;
            return !targetEl.closest?.('[data-notepad-id]');
          });
          if (hasNonNotepadMutation) {
            scheduleMeasure();
          }
        })
      : null;

    if (mo && canvasEl) {
      mo.observe(canvasEl, { childList: true, subtree: true, attributes: false });
    }

    window.addEventListener('resize', scheduleMeasure);
    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      ro.disconnect();
      mo?.disconnect();
      window.removeEventListener('resize', scheduleMeasure);
    };
  }, [measureLayoutAndBlocks, notepads.length, isPlacing]);

  const flashSavedBadge = useCallback((id: string) => {
    setSavedNoticeId(id);
    window.setTimeout(() => {
      setSavedNoticeId((curr) => (curr === id ? null : curr));
    }, 1400);
  }, []);

  // Cancel placement mode with Escape
  useEffect(() => {
    if (!isPlacing) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onCancelPlacing();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isPlacing, onCancelPlacing]);

  // Auto-focus newly created or selected notepad textarea
  useEffect(() => {
    if (!focusedNotepadId) return;
    const timer = window.setTimeout(() => {
      const el = textareaRefs.current[focusedNotepadId];
      if (el) {
        el.focus();
        const len = el.value.length;
        el.setSelectionRange(len, len);
      }
      onClearFocusedNotepad?.();
    }, 35);
    return () => window.clearTimeout(timer);
  }, [focusedNotepadId, onClearFocusedNotepad]);

  // Window-level drag & resize loop bound ONLY while activeGestureId !== null (never rebound per pixel!)
  useEffect(() => {
    if (!activeGestureId) return;

    const flushRectFrame = () => {
      rafFrameRef.current = null;
      const g = gestureRef.current;
      if (!g) return;
      const rect = latestGestureRectRef.current[g.id];
      if (!rect) return;
      setTransientRects((prev) => ({
        ...prev,
        [g.id]: rect,
      }));
    };

    const scheduleRectUpdate = (id: string, rect: TransientRect) => {
      latestGestureRectRef.current[id] = rect;
      if (rafFrameRef.current === null) {
        rafFrameRef.current = requestAnimationFrame(flushRectFrame);
      }
    };

    const handlePointerMove = (e: PointerEvent) => {
      const g = gestureRef.current;
      if (!g) return;

      const dx = (e.clientX - g.startClientX) / g.zoom;
      const dy = (e.clientY - g.startClientY) / g.zoom;

      if (g.kind === 'drag') {
        if (!g.moved && (Math.abs(dx) > 3 || Math.abs(dy) > 3)) {
          g.moved = true;
        }
        const maxW = Math.max(40, g.boundsW - Math.min(g.width, g.boundsW - 12));
        const maxH = Math.max(40, g.boundsH - Math.min(g.height, g.boundsH - 12));
        const nextX = Math.max(8, Math.min(maxW, Math.round(g.originX + dx)));
        const nextY = Math.max(8, Math.min(maxH, Math.round(g.originY + dy)));
        scheduleRectUpdate(g.id, { x: nextX, y: nextY });
      } else {
        const maxAllowedW = Math.max(MIN_WIDTH, g.boundsW - g.originX - 10);
        const maxAllowedH = Math.max(MIN_HEIGHT, g.boundsH - g.originY - 10);
        const nextWidth =
          g.edge === 'right' || g.edge === 'both'
            ? Math.max(MIN_WIDTH, Math.min(maxAllowedW, Math.round(g.originWidth + dx)))
            : g.originWidth;
        const nextHeight =
          g.edge === 'bottom' || g.edge === 'both'
            ? Math.max(MIN_HEIGHT, Math.min(maxAllowedH, Math.round(g.originHeight + dy)))
            : g.originHeight;

        scheduleRectUpdate(g.id, {
          x: g.originX,
          y: g.originY,
          width: nextWidth,
          height: nextHeight,
        });
      }
    };

    const finishGesture = () => {
      const g = gestureRef.current;
      gestureRef.current = null;

      if (rafFrameRef.current !== null) {
        cancelAnimationFrame(rafFrameRef.current);
        rafFrameRef.current = null;
      }

      if (g) {
        const latest = latestGestureRectRef.current[g.id];
        delete latestGestureRectRef.current[g.id];

        if (g.kind === 'drag' && g.moved) {
          suppressClickIdRef.current = g.id;
          window.setTimeout(() => {
            if (suppressClickIdRef.current === g.id) {
              suppressClickIdRef.current = null;
            }
          }, 120);
        }

        if (latest) {
          const commitFn = onCommitRef.current || onUpdateRef.current;
          if (g.kind === 'drag' && g.moved) {
            const anchor = anchorFromSnapshot(latest.x, latest.y, g.blockSnapshot);
            commitFn(g.id, {
              x: latest.x,
              y: latest.y,
              ...anchor,
              updatedAt: new Date().toISOString(),
            });
            flashSavedBadge(g.id);
          } else if (g.kind === 'resize') {
            commitFn(g.id, {
              ...(latest.width ? { width: latest.width } : {}),
              ...(latest.height ? { height: latest.height } : {}),
              updatedAt: new Date().toISOString(),
            });
            flashSavedBadge(g.id);
          }
        }
      }

      setTransientRects((prev) => {
        if (!g || !(g.id in prev)) return prev;
        const next = { ...prev };
        delete next[g.id];
        return next;
      });
      setActiveGestureId(null);
    };

    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    window.addEventListener('pointerup', finishGesture);
    window.addEventListener('pointercancel', finishGesture);
    window.addEventListener('blur', finishGesture);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', finishGesture);
      window.removeEventListener('pointercancel', finishGesture);
      window.removeEventListener('blur', finishGesture);
    };
  }, [activeGestureId, flashSavedBadge]);

  const startDragGesture = (
    e: React.PointerEvent,
    padId: string,
    originX: number,
    originY: number,
    width: number,
    height: number
  ) => {
    if (e.button !== 0) return;
    const container = layerRef.current;
    const zoom = getEffectiveZoom();
    const boundsW =
      container?.offsetWidth || (container ? container.getBoundingClientRect().width / zoom : 1200);
    const boundsH =
      container?.offsetHeight || (container ? container.getBoundingClientRect().height / zoom : 1200);

    latestGestureRectRef.current[padId] = { x: originX, y: originY };
    gestureRef.current = {
      kind: 'drag',
      id: padId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      originX,
      originY,
      width,
      height,
      boundsW,
      boundsH,
      zoom,
      moved: false,
      blockSnapshot: captureBlockSnapshot(),
    };
    setActiveGestureId(padId);
  };

  const startResizeGesture = (
    e: React.PointerEvent,
    padId: string,
    edge: 'right' | 'bottom' | 'both',
    originX: number,
    originY: number,
    originWidth: number,
    originHeight: number
  ) => {
    if (e.button !== 0) return;
    const container = layerRef.current;
    const zoom = getEffectiveZoom();
    const boundsW =
      container?.offsetWidth || (container ? container.getBoundingClientRect().width / zoom : 1200);
    const boundsH =
      container?.offsetHeight || (container ? container.getBoundingClientRect().height / zoom : 1200);

    latestGestureRectRef.current[padId] = {
      x: originX,
      y: originY,
      width: originWidth,
      height: originHeight,
    };
    gestureRef.current = {
      kind: 'resize',
      id: padId,
      edge,
      startClientX: e.clientX,
      startClientY: e.clientY,
      originX,
      originY,
      originWidth,
      originHeight,
      boundsW,
      boundsH,
      zoom,
    };
    setActiveGestureId(padId);
  };

  const handleDraftChange = useCallback((id: string, content: string) => {
    onUpdateRef.current(id, {
      content,
      updatedAt: new Date().toISOString(),
    });
  }, []);

  const handleDraftCommit = useCallback((id: string, content: string) => {
    const fn = onCommitRef.current || onUpdateRef.current;
    fn(id, {
      content,
      updatedAt: new Date().toISOString(),
    });
  }, []);

  const handlePlacementClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!isPlacing || !layerRef.current) return;
    e.preventDefault();
    e.stopPropagation();

    const rect = layerRef.current.getBoundingClientRect();
    const safeZoom = getEffectiveZoom();
    const clickX = (e.clientX - rect.left) / safeZoom;
    const clickY = (e.clientY - rect.top) / safeZoom;
    const canvasW = layerRef.current.offsetWidth || rect.width / safeZoom;
    const canvasH = layerRef.current.offsetHeight || rect.height / safeZoom;

    const x = Math.max(12, Math.min(Math.max(12, canvasW - DEFAULT_WIDTH - 12), Math.round(clickX - 36)));
    const y = Math.max(12, Math.min(Math.max(12, canvasH - DEFAULT_HEIGHT - 12), Math.round(clickY - 24)));
    const anchor = computeAnchorForPosition(x, y);
    onPlaceNotepadAt(x, y, anchor);
  };

  const clampCoordinate = (val: number, maxSize: number, itemSize: number) => {
    if (maxSize <= itemSize + 16) return 8;
    return Math.max(8, Math.min(maxSize - itemSize - 8, val));
  };

  return (
    <div
      ref={layerRef}
      className={`absolute inset-0 isolate ${
        isPlacing
          ? 'overflow-hidden pointer-events-auto z-40 cursor-crosshair'
          : 'overflow-visible pointer-events-none z-30'
      }`}
    >
      {/* Click-anywhere placement overlay */}
      {isPlacing && (
        <div
          onClick={handlePlacementClick}
          onDoubleClick={(e) => e.stopPropagation()}
          className="absolute inset-0 bg-amber-500/[0.04] backdrop-blur-[0.5px] transition-opacity"
        >
          <div className="sticky top-4 flex justify-center pt-1 pointer-events-none">
            <div
              onClick={(e) => e.stopPropagation()}
              className="flex items-center gap-3 px-4 py-2 rounded-xl shadow-xl border text-xs font-medium pointer-events-auto"
              style={{
                backgroundColor: '#FDF0B3',
                borderColor: '#F1DF8B',
                color: '#2D2E2A',
              }}
            >
              <Pin className="w-4 h-4 shrink-0 text-[#7A6316]" />
              <span>Click anywhere on this document to fix notepad to that section</span>
              <button
                type="button"
                onClick={onCancelPlacing}
                className="px-2 py-0.5 rounded-md bg-[#EED97E] hover:bg-[#E5CC63] text-[#2D2E2A] font-semibold transition-colors cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Workspace Notepads */}
      {notepads.map((pad, idx) => {
        const transient = transientRects[pad.id];
        const isGestureActive = activeGestureId === pad.id;

        const padWidth = transient?.width ?? (pad.width || DEFAULT_WIDTH);
        const padHeight = transient?.height ?? (pad.height || DEFAULT_HEIGHT);

        const anchoredTop =
          transient !== undefined
            ? transient.y
            : pad.anchorBlockId && blockTopMap[pad.anchorBlockId] !== undefined
            ? blockTopMap[pad.anchorBlockId] + (pad.anchorOffsetY ?? 0)
            : pad.y;

        const rawX =
          transient !== undefined
            ? transient.x
            : pad.anchorBlockId && typeof pad.anchorOffsetX === 'number'
            ? pad.anchorOffsetX
            : pad.x;

        const displayX = containerBounds
          ? clampCoordinate(rawX, containerBounds.width, pad.collapsed ? COLLAPSED_WIDTH : padWidth)
          : rawX;
        const displayY = containerBounds
          ? clampCoordinate(anchoredTop, containerBounds.height, pad.collapsed ? COLLAPSED_HEIGHT : padHeight)
          : anchoredTop;
        const z = (pad.zIndex ?? 1) + idx;
        const firstLine =
          (pad.content || '')
            .split('\n')
            .map((l) => l.trim())
            .find(Boolean) || 'Empty notepad...';

        const handleToggleLock = (e: React.MouseEvent) => {
          e.stopPropagation();
          if (readOnly) return;
          const nextLocked = !pad.locked;
          const anchor = computeAnchorForPosition(displayX, displayY);
          const updates: Partial<WorkspaceNotepad> = {
            locked: nextLocked,
            x: displayX,
            y: displayY,
            ...anchor,
            updatedAt: new Date().toISOString(),
          };
          if (onCommitNotepad) {
            onCommitNotepad(pad.id, updates);
          } else {
            onUpdateNotepad(pad.id, updates);
          }
          flashSavedBadge(pad.id);
        };

        if (pad.collapsed) {
          return (
            <div
              key={pad.id}
              data-notepad-id={pad.id}
              style={{
                left: `${displayX}px`,
                top: `${displayY}px`,
                zIndex: isGestureActive ? 999 : z,
                backgroundColor: '#FDF0B3',
                borderColor: pad.locked ? '#D6B645' : '#F1DF8B',
                color: '#2D2E2A',
                boxShadow: isGestureActive
                  ? '0 14px 32px rgba(0, 0, 0, 0.34), 0 4px 10px rgba(0, 0, 0, 0.16)'
                  : '0 8px 22px rgba(0, 0, 0, 0.24), 0 2px 6px rgba(0, 0, 0, 0.12)',
                willChange: isGestureActive ? 'left, top' : undefined,
              }}
              onPointerDown={(e) => {
                if (readOnly || pad.locked) return;
                if ((e.target as HTMLElement).closest('button')) return;
                e.stopPropagation();
                onBringToFront(pad.id);
                startDragGesture(e, pad.id, displayX, displayY, COLLAPSED_WIDTH, COLLAPSED_HEIGHT);
              }}
              onClick={(e) => {
                e.stopPropagation();
                if ((e.target as HTMLElement).closest('button')) return;
                if (suppressClickIdRef.current !== pad.id) {
                  onBringToFront(pad.id);
                }
              }}
              onDoubleClick={(e) => e.stopPropagation()}
              className={`group pointer-events-auto absolute flex items-center justify-between gap-2 px-3 py-1.5 rounded-[14px] border-[1.5px] select-none transition-shadow hover:shadow-xl max-w-[280px] touch-none ${
                readOnly || pad.locked ? 'cursor-default' : 'cursor-grab active:cursor-grabbing'
              }`}
              title={
                readOnly
                  ? 'Pinned document note'
                  : pad.locked
                  ? 'Position locked to document section (unlock to move)'
                  : 'Drag to move anywhere on document, or expand notepad'
              }
            >
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  if (suppressClickIdRef.current === pad.id) return;
                  onBringToFront(pad.id);
                  const fn = onCommitNotepad || onUpdateNotepad;
                  fn(pad.id, { collapsed: false });
                  window.setTimeout(() => textareaRefs.current[pad.id]?.focus(), 40);
                }}
                className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer"
                title="Expand notepad"
              >
                <StickyNote className="w-3.5 h-3.5 shrink-0 text-[#8A711D]" />
                <span
                  className="truncate text-[16px] leading-none pt-0.5"
                  style={{ fontFamily: HANDWRITTEN_FONT }}
                >
                  {firstLine}
                </span>
              </button>

              <div className="flex items-center gap-0.5 shrink-0">
                {!readOnly && (
                  <button
                    type="button"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={handleToggleLock}
                    className={`p-1 rounded-md transition-colors cursor-pointer ${
                      pad.locked
                        ? 'text-[#7A5E10] bg-[#F3DF89]'
                        : 'opacity-0 group-hover:opacity-100 text-[#7B6B2E] hover:text-[#2D2E2A] hover:bg-[#F3DF89]'
                    }`}
                    title={pad.locked ? 'Position fixed to document (click to unlock)' : 'Fix & lock position to this section'}
                    aria-label={pad.locked ? 'Unlock notepad position' : 'Lock notepad position'}
                  >
                    {pad.locked ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
                  </button>
                )}
                <button
                  type="button"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    onBringToFront(pad.id);
                    const fn = onCommitNotepad || onUpdateNotepad;
                    fn(pad.id, { collapsed: false });
                  }}
                  className="p-1 rounded-md text-[#5C4E1B] hover:text-[#2D2E2A] hover:bg-[#F3DF89] transition-colors cursor-pointer"
                  title="Expand notepad"
                  aria-label="Expand notepad"
                >
                  <ChevronDown className="w-3.5 h-3.5" />
                </button>
                {!readOnly && (
                  <button
                    type="button"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation();
                      onDeleteNotepad(pad.id);
                    }}
                    className="opacity-0 group-hover:opacity-100 focus-visible:opacity-100 p-1 rounded-md text-[#7B6B2E] hover:text-rose-700 hover:bg-[#F3DF89] transition-all cursor-pointer"
                    title="Delete notepad"
                    aria-label="Delete notepad"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                )}
              </div>
            </div>
          );
        }

        return (
          <div
            key={pad.id}
            data-notepad-id={pad.id}
            style={{
              left: `${displayX}px`,
              top: `${displayY}px`,
              width: `${padWidth}px`,
              height: `${padHeight}px`,
              zIndex: isGestureActive ? 999 : z,
              backgroundColor: '#FDF0B3',
              borderColor: pad.locked ? '#D6B645' : '#F1DF8B',
              color: '#2D2E2A',
              boxShadow: isGestureActive
                ? '0 18px 42px rgba(0, 0, 0, 0.34), 0 4px 12px rgba(0, 0, 0, 0.16)'
                : '0 10px 28px rgba(0, 0, 0, 0.24), 0 2px 6px rgba(0, 0, 0, 0.10)',
              willChange: isGestureActive ? 'left, top, width, height' : undefined,
            }}
            onPointerDown={() => onBringToFront(pad.id)}
            onClick={(e) => e.stopPropagation()}
            onDoubleClick={(e) => e.stopPropagation()}
            className="group pointer-events-auto absolute rounded-[20px] border-[1.5px] flex flex-col overflow-hidden transition-shadow focus-within:ring-2 focus-within:ring-amber-500/40"
          >
            {/* Top drag bar + fix-position lock, collapse & delete controls */}
            <div
              onPointerDown={(e) => {
                if (readOnly || pad.locked) return;
                if ((e.target as HTMLElement).closest('button')) return;
                e.stopPropagation();
                onBringToFront(pad.id);
                startDragGesture(e, pad.id, displayX, displayY, padWidth, padHeight);
              }}
              className={`h-7 px-3 flex items-center justify-between shrink-0 select-none touch-none ${
                readOnly || pad.locked ? 'cursor-default' : 'cursor-grab active:cursor-grabbing'
              }`}
              title={
                readOnly
                  ? 'Document note'
                  : pad.locked
                  ? 'Position locked to document section — click Lock icon to unlock'
                  : 'Drag to move notepad & anchor to document section'
              }
            >
              {!readOnly ? (
                <span className="flex items-center gap-1.5 text-[#7D6920]">
                  <span
                    className={`${
                      pad.locked ? 'opacity-90' : 'opacity-0 group-hover:opacity-75'
                    } transition-opacity flex items-center gap-1`}
                  >
                    {pad.locked ? <Pin className="w-3 h-3" /> : <GripHorizontal className="w-3.5 h-3.5" />}
                  </span>
                  {savedNoticeId === pad.id ? (
                    <span className="text-[10px] font-sans font-semibold text-[#5C4E1B] bg-[#F3DF89]/90 px-1.5 py-0.5 rounded">
                      Position saved
                    </span>
                  ) : pad.locked ? (
                    <span className="text-[10px] font-sans font-medium text-[#6C591A] opacity-80">
                      Fixed
                    </span>
                  ) : null}
                </span>
              ) : (
                <span className="flex items-center gap-1 text-[#7D6920] opacity-70">
                  {pad.anchorBlockId && <Pin className="w-3 h-3" />}
                </span>
              )}

              <div className="flex items-center gap-1 opacity-40 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity">
                {!readOnly && (
                  <button
                    type="button"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={handleToggleLock}
                    className={`p-1 rounded-lg transition-colors cursor-pointer ${
                      pad.locked
                        ? 'text-[#6A520D] bg-[#F3DF89]'
                        : 'text-[#5C4E1B] hover:text-[#2D2E2A] hover:bg-[#F3DF89]'
                    }`}
                    title={pad.locked ? 'Unlock position' : 'Fix & lock position to this document section'}
                    aria-label={pad.locked ? 'Unlock position' : 'Fix and lock position'}
                  >
                    {pad.locked ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
                  </button>
                )}
                <button
                  type="button"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    const fn = onCommitNotepad || onUpdateNotepad;
                    fn(pad.id, { collapsed: true });
                  }}
                  className="p-1 rounded-lg text-[#5C4E1B] hover:text-[#2D2E2A] hover:bg-[#F3DF89] transition-colors cursor-pointer"
                  title="Collapse notepad"
                  aria-label="Collapse notepad"
                >
                  <ChevronUp className="w-3.5 h-3.5" />
                </button>
                {!readOnly && (
                  <button
                    type="button"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation();
                      onDeleteNotepad(pad.id);
                    }}
                    className="p-1 rounded-lg text-[#7B6B2E] hover:text-rose-700 hover:bg-[#F3DF89] transition-colors cursor-pointer"
                    title="Delete notepad"
                    aria-label="Delete notepad"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                )}
              </div>
            </div>

            {/* Clean Handwritten Paper Area with Zero-Lag Draft Buffer */}
            <NotepadTextarea
              padId={pad.id}
              externalContent={pad.content}
              readOnly={readOnly}
              onRegisterRef={(el) => {
                textareaRefs.current[pad.id] = el;
              }}
              onDraftChange={handleDraftChange}
              onDraftCommit={handleDraftCommit}
              onFocusPad={onBringToFront}
            />

            {!readOnly && !pad.locked && (
              <>
                {/* Right edge resize zone */}
                <div
                  onPointerDown={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    onBringToFront(pad.id);
                    startResizeGesture(e, pad.id, 'right', displayX, displayY, padWidth, padHeight);
                  }}
                  className="absolute top-7 bottom-4 right-0 w-2 cursor-ew-resize touch-none"
                  title="Drag right edge to resize width"
                />

                {/* Bottom edge resize zone */}
                <div
                  onPointerDown={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    onBringToFront(pad.id);
                    startResizeGesture(e, pad.id, 'bottom', displayX, displayY, padWidth, padHeight);
                  }}
                  className="absolute bottom-0 left-4 right-4 h-2 cursor-ns-resize touch-none"
                  title="Drag bottom edge to resize height"
                />

                {/* Bottom-right corner resize handle */}
                <div
                  onPointerDown={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    onBringToFront(pad.id);
                    startResizeGesture(e, pad.id, 'both', displayX, displayY, padWidth, padHeight);
                  }}
                  className="opacity-45 group-hover:opacity-90 hover:!opacity-100 absolute bottom-1 right-1 w-5 h-5 cursor-nwse-resize touch-none flex items-end justify-end p-1 transition-opacity"
                  title="Drag corner to resize notepad"
                >
                  <svg viewBox="0 0 12 12" className="w-3 h-3 text-[#7A6721]">
                    <path
                      d="M10 3L3 10M10 7L7 10"
                      stroke="currentColor"
                      strokeWidth="1.6"
                      strokeLinecap="round"
                    />
                  </svg>
                </div>
              </>
            )}
          </div>
        );
      })}
    </div>
  );
};
