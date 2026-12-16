import React, { useState, useRef, useEffect } from 'react';
import { ContentBlock } from '../types';

interface VirtualBlockItemProps {
  block: ContentBlock;
  index: number;
  isFocused?: boolean;
  isSearchMatched?: boolean;
  equalHeight?: boolean;
  rootMargin?: string;
  defaultHeight?: number;
  children: React.ReactNode;
  renderHeaderPlaceholder?: () => React.ReactNode;
}

const DEFAULT_BLOCK_HEIGHTS: Record<string, number> = {
  heading: 64,
  paragraph: 56,
  code: 160,
  latex: 100,
  mindmap: 320,
  table: 200,
  banner: 220,
  image: 260,
  todo: 52,
  callout: 80,
  quote: 90,
  diagram: 340,
  circuit: 380,
  cad3d: 360,
  audio: 260,
  pdfAnnotation: 220,
  spacedRepetition: 190,
  interactive: 260,
};

// Heavy block types that should genuinely unmount when scrolled far outside the viewport
// while preserving their cached height to prevent layout jump.
const UNMOUNTABLE_HEAVY_TYPES = new Set<string>([
  'code',
  'table',
  'mindmap',
  'diagram',
  'circuit',
  'cad3d',
  'interactive',
  'image',
  'banner',
  'latex',
]);

// ============================================================================
// SHARED OBSERVER POOLS (1 IntersectionObserver per rootMargin + 1 ResizeObserver)
// Replaces O(N) browser observers with O(1) shared observers across all blocks.
// ============================================================================

type VisibilityCallback = (isIntersecting: boolean) => void;
interface SharedIntersectionPoolEntry {
  observer: IntersectionObserver;
  callbacks: Map<Element, VisibilityCallback>;
}

const intersectionPools = new Map<string, SharedIntersectionPoolEntry>();

function observeSharedIntersection(
  node: Element,
  rootMargin: string,
  callback: VisibilityCallback
): () => void {
  if (typeof IntersectionObserver === 'undefined') {
    callback(true);
    return () => {};
  }

  let pool = intersectionPools.get(rootMargin);
  if (!pool) {
    const callbacks = new Map<Element, VisibilityCallback>();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const cb = callbacks.get(entry.target);
          if (cb) cb(entry.isIntersecting);
        }
      },
      { rootMargin, threshold: 0.01 }
    );
    pool = { observer, callbacks };
    intersectionPools.set(rootMargin, pool);
  }

  pool.callbacks.set(node, callback);
  pool.observer.observe(node);

  return () => {
    const currentPool = intersectionPools.get(rootMargin);
    if (!currentPool) return;
    currentPool.observer.unobserve(node);
    currentPool.callbacks.delete(node);
    if (currentPool.callbacks.size === 0) {
      currentPool.observer.disconnect();
      intersectionPools.delete(rootMargin);
    }
  };
}

type ResizeCallback = (height: number) => void;
let sharedResizeObserver: ResizeObserver | null = null;
const sharedResizeCallbacks = new Map<Element, ResizeCallback>();
const pendingResizeHeights = new Map<Element, number>();
let sharedResizeRafId = 0;

function flushSharedResizeUpdates() {
  sharedResizeRafId = 0;
  pendingResizeHeights.forEach((height, target) => {
    const cb = sharedResizeCallbacks.get(target);
    if (cb) cb(height);
  });
  pendingResizeHeights.clear();
}

function observeSharedResize(node: Element, callback: ResizeCallback): () => void {
  if (typeof ResizeObserver === 'undefined') {
    return () => {};
  }

  if (!sharedResizeObserver) {
    sharedResizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        if (!sharedResizeCallbacks.has(entry.target)) continue;
        const rawHeight =
          entry.borderBoxSize?.[0]?.blockSize ?? entry.contentRect?.height ?? 0;
        if (rawHeight > 10) {
          pendingResizeHeights.set(entry.target, Math.round(rawHeight));
        }
      }
      if (pendingResizeHeights.size > 0 && !sharedResizeRafId) {
        sharedResizeRafId = requestAnimationFrame(flushSharedResizeUpdates);
      }
    });
  }

  sharedResizeCallbacks.set(node, callback);
  sharedResizeObserver.observe(node);

  return () => {
    sharedResizeCallbacks.delete(node);
    pendingResizeHeights.delete(node);
    sharedResizeObserver?.unobserve(node);
    if (sharedResizeCallbacks.size === 0 && sharedResizeObserver) {
      if (sharedResizeRafId) {
        cancelAnimationFrame(sharedResizeRafId);
        sharedResizeRafId = 0;
      }
      sharedResizeObserver.disconnect();
      sharedResizeObserver = null;
    }
  };
}

export const VirtualBlockItem: React.FC<VirtualBlockItemProps> = React.memo(({
  block,
  index,
  isFocused = false,
  isSearchMatched = false,
  equalHeight = false,
  rootMargin = '900px 0px 900px 0px',
  defaultHeight,
  children,
  renderHeaderPlaceholder,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const isPinned = index < 16 || isFocused || isSearchMatched;
  const canUnmountOffscreen = !isPinned && UNMOUNTABLE_HEAVY_TYPES.has(block.type);

  const [isVisible, setIsVisible] = useState(() => isPinned);
  const [cachedHeight, setCachedHeight] = useState<number | null>(null);
  const hasEverMountedRef = useRef(isPinned);
  const pendingHeightTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const estimatedHeight =
    cachedHeight ||
    defaultHeight ||
    DEFAULT_BLOCK_HEIGHTS[block.type] ||
    70;

  useEffect(() => {
    const node = containerRef.current;
    if (!node) return;

    if (isPinned) {
      hasEverMountedRef.current = true;
      setIsVisible(true);
      return;
    }

    return observeSharedIntersection(node, rootMargin, (intersecting) => {
      if (intersecting) {
        hasEverMountedRef.current = true;
        setIsVisible(true);
      } else if (canUnmountOffscreen || !hasEverMountedRef.current) {
        setIsVisible(false);
      }
    });
  }, [isPinned, canUnmountOffscreen, rootMargin]);

  // Measure and cache actual height using the shared ResizeObserver only for blocks that can virtualize
  useEffect(() => {
    if (!isVisible || isPinned || !containerRef.current) return;
    const node = containerRef.current;

    const commitHeight = (rounded: number) => {
      if (rounded > 10) {
        setCachedHeight((prev) =>
          prev !== null && Math.abs(prev - rounded) <= 2 ? prev : rounded
        );
      }
    };

    const initialRect = node.getBoundingClientRect();
    commitHeight(Math.round(initialRect.height));

    const unobserve = observeSharedResize(node, (rounded) => {
      if (pendingHeightTimerRef.current) {
        clearTimeout(pendingHeightTimerRef.current);
      }
      pendingHeightTimerRef.current = setTimeout(() => {
        pendingHeightTimerRef.current = null;
        commitHeight(rounded);
      }, 220);
    });

    return () => {
      if (pendingHeightTimerRef.current) {
        clearTimeout(pendingHeightTimerRef.current);
        pendingHeightTimerRef.current = null;
      }
      unobserve();
    };
  }, [isVisible, isPinned]);

  const shouldRender =
    isVisible ||
    isPinned ||
    (!canUnmountOffscreen && hasEverMountedRef.current);

  return (
    <div
      ref={containerRef}
      data-block-id={block.id}
      data-block-type={block.type}
      style={{
        minHeight: shouldRender ? undefined : `${estimatedHeight}px`,
        overflow: 'visible',
      }}
      className={`virtual-block-wrapper overflow-visible ${equalHeight ? 'h-full flex-1 flex flex-col' : ''}`}
    >
      {shouldRender ? (
        children
      ) : (
        <div
          className="w-full rounded-2xl border border-dashed border-neutral-800/60 bg-neutral-950/40 p-4 flex items-center justify-between text-neutral-600 select-none pointer-events-none"
          style={{ height: `${estimatedHeight}px` }}
        >
          {renderHeaderPlaceholder ? (
            renderHeaderPlaceholder()
          ) : (
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-mono uppercase bg-neutral-900 px-2 py-0.5 rounded text-neutral-500 border border-neutral-800">
                {block.type} #{index + 1}
              </span>
              <span className="text-xs text-neutral-500 font-mono truncate max-w-sm">
                {block.content ? block.content.slice(0, 45) + '...' : 'Off-screen virtual block'}
              </span>
            </div>
          )}
          <span className="text-[10px] text-neutral-600 font-mono shrink-0">
            {estimatedHeight}px
          </span>
        </div>
      )}
    </div>
  );
});

VirtualBlockItem.displayName = 'VirtualBlockItem';
