import React, { useState, useRef, useEffect } from 'react';
import { 
  Maximize2, 
  ChevronLeft, 
  ChevronRight, 
  Ruler, 
  Target, 
  Layers, 
  RotateCcw, 
  CheckCheck,
  MoveHorizontal,
  Sparkles,
  Zap,
  AlignJustify,
  Lock,
  Unlock,
  Sliders,
} from 'lucide-react';
import { ContentBlock } from '../types';

interface DocumentRulerProps {
  pageWidthMode: 'standard' | 'wide' | 'full' | 'custom';
  customWidthPx: number;
  leftMarginPx: number;
  rightMarginPx: number;
  onChangePageWidthMode: (mode: 'standard' | 'wide' | 'full' | 'custom') => void;
  onChangeCustomWidthPx: (width: number) => void;
  onChangeLeftMarginPx: (margin: number) => void;
  onChangeRightMarginPx: (margin: number) => void;
  focusedBlock?: ContentBlock | null;
  allBlocks?: ContentBlock[];
  selectedBlockIds?: string[];
  onToggleSelectBlock?: (blockId: string) => void;
  onBatchResizeWidth?: (widthPx: number, blockIds?: string[]) => void;
  onSelectAllBlocks?: () => void;
  onClearSelectedBlocks?: () => void;
  onUpdateBlock?: (blockId: string, updates: Partial<ContentBlock>) => void;
  onApplyMarginToAllBlocks?: (leftMargin: number, rightMargin: number, widthPx?: number) => void;
  onResetAllBlockMargins?: () => void;
  onResizeTransactionStart?: (label?: string) => void;
  onResizeTransactionEnd?: () => void;
  onDragStateChange?: (isDragging: boolean) => void;
  theme?: 'dark' | 'light';
  showDetailedRuler?: boolean;
  onToggleDetailedRuler?: () => void;
}

export const DocumentRuler: React.FC<DocumentRulerProps> = ({
  pageWidthMode,
  customWidthPx,
  leftMarginPx,
  rightMarginPx,
  onChangePageWidthMode,
  onChangeCustomWidthPx,
  onChangeLeftMarginPx,
  onChangeRightMarginPx,
  focusedBlock = null,
  allBlocks = [],
  selectedBlockIds = [],
  onToggleSelectBlock,
  onBatchResizeWidth,
  onSelectAllBlocks,
  onClearSelectedBlocks,
  onUpdateBlock,
  onApplyMarginToAllBlocks,
  onResetAllBlockMargins,
  onResizeTransactionStart,
  onResizeTransactionEnd,
  onDragStateChange,
  theme = 'dark',
  showDetailedRuler,
  onToggleDetailedRuler,
}) => {
  const [internalDetailed, setInternalDetailed] = useState(false);
  const detailedActive = showDetailedRuler !== undefined ? showDetailedRuler : internalDetailed;
  const toggleDetailed = onToggleDetailedRuler || (() => setInternalDetailed((prev) => !prev));
  const [unit, setUnit] = useState<'px' | 'inches' | 'cm'>('px');
  const [targetScope, setTargetScope] = useState<'focused' | 'all'>('all');
  const [isDragging, setIsDragging] = useState<'left' | 'right' | 'width' | null>(null);
  const [isSnapped, setIsSnapped] = useState<boolean>(false);
  const [activeSnapLabel, setActiveSnapLabel] = useState<string | null>(null);
  const [isBatchMenuOpen, setIsBatchMenuOpen] = useState<boolean>(false);
  const [renderedTrackWidth, setRenderedTrackWidth] = useState<number>(0);
  const rulerRef = useRef<HTMLDivElement>(null);
  const dragSessionRef = useRef<{
    mode: 'left' | 'right' | 'width';
    isFocusedMode: boolean;
    blockId: string | null;
    startMousePx: number;
    initialWidth: number;
    initialLeftOffset: number;
    initialRightOffset: number;
    isInMultiBlockRow: boolean;
    lockAspectRatio: boolean;
    aspectRatio?: number;
    currentH?: number;
  } | null>(null);

  const isLight = theme === 'light';

  // Measure actual rendered track width so ruler coordinates stay 1:1 with canvas CSS pixels even when sidebars shrink the viewport
  useEffect(() => {
    const el = rulerRef.current;
    if (!el) return;
    let rafId = 0;
    const measure = () => {
      const node = rulerRef.current;
      if (!node) return;
      const w = Math.round(node.getBoundingClientRect().width);
      if (w > 100) {
        setRenderedTrackWidth((prev) => (prev === w ? prev : w));
      }
    };
    const scheduleMeasure = () => {
      if (rafId) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        rafId = 0;
        measure();
      });
    };
    measure();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(scheduleMeasure);
      ro.observe(el);
      return () => {
        if (rafId) cancelAnimationFrame(rafId);
        ro.disconnect();
      };
    }
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [pageWidthMode, customWidthPx]);

  // Automatically switch targetScope to 'focused' when a block is focused (never flip mid-drag)
  useEffect(() => {
    if (isDragging) return;
    if (focusedBlock) {
      setTargetScope('focused');
    } else {
      setTargetScope('all');
    }
  }, [focusedBlock?.id, isDragging]);

  const activeFocusedBlock =
    focusedBlock ||
    (isDragging && dragSessionRef.current?.isFocusedMode && dragSessionRef.current.blockId
      ? allBlocks.find((b) => b.id === dragSessionRef.current?.blockId) || null
      : null);

  const isFocusedMode =
    (isDragging && dragSessionRef.current
      ? dragSessionRef.current.isFocusedMode
      : targetScope === 'focused' && activeFocusedBlock !== null) &&
    activeFocusedBlock !== null;

  // Base document width in pixels (matches paper card maxWidth)
  const docWidthPx =
    pageWidthMode === 'standard'
      ? 896
      : pageWidthMode === 'wide'
      ? 1152
      : pageWidthMode === 'full'
      ? (renderedTrackWidth > 100 ? renderedTrackWidth : 1200)
      : customWidthPx;
  const effectiveRulerWidthPx = renderedTrackWidth > 100 ? renderedTrackWidth : docWidthPx;

  // Calculate exact pixel position of left margin & right margin relative to rendered page card width
  const CARD_PAD_LEFT = 24 + leftMarginPx;
  const CARD_PAD_RIGHT = 24 + rightMarginPx;
  const CONTENT_WIDTH = Math.max(100, effectiveRulerWidthPx - CARD_PAD_LEFT - CARD_PAD_RIGHT);

  let blockLeftPx = CARD_PAD_LEFT;
  let blockRightPxFromRight = CARD_PAD_RIGHT;

  if (isFocusedMode && activeFocusedBlock) {
    const bLeftMargin = activeFocusedBlock.blockLeftMarginPx ?? 0;
    const bRightMargin = activeFocusedBlock.blockRightMarginPx ?? 0;
    const bWidth = activeFocusedBlock.blockWidthPx;

    if (bLeftMargin < 0 || bRightMargin < 0) {
      blockLeftPx = CARD_PAD_LEFT + bLeftMargin;
      blockRightPxFromRight = CARD_PAD_RIGHT + bRightMargin;
    } else if (bLeftMargin === 0 && bRightMargin === 0 && bWidth && bWidth > 0 && bWidth < CONTENT_WIDTH) {
      const autoMargin = (CONTENT_WIDTH - bWidth) / 2;
      blockLeftPx = CARD_PAD_LEFT + autoMargin;
      blockRightPxFromRight = CARD_PAD_RIGHT + autoMargin;
    } else {
      const effLeft = Math.max(0, bLeftMargin);
      const effRight = Math.max(0, bRightMargin);
      const maxAvail = Math.max(120, CONTENT_WIDTH - effLeft - effRight);
      const occupied = bWidth && bWidth > 0 ? Math.min(bWidth, maxAvail) : maxAvail;
      const actualRight = Math.max(0, CONTENT_WIDTH - effLeft - occupied);
      blockLeftPx = CARD_PAD_LEFT + effLeft;
      blockRightPxFromRight = CARD_PAD_RIGHT + actualRight;
    }
  } else {
    blockLeftPx = CARD_PAD_LEFT;
    blockRightPxFromRight = CARD_PAD_RIGHT;
  }

  // Active margins & width for display
  const currentLeftMargin = isFocusedMode
    ? Math.round(blockLeftPx - CARD_PAD_LEFT)
    : leftMarginPx;

  const currentRightMargin = isFocusedMode
    ? Math.round(blockRightPxFromRight - CARD_PAD_RIGHT)
    : rightMarginPx;

  const currentBlockWidth = isFocusedMode
    ? Math.max(0, Math.round(effectiveRulerWidthPx - blockLeftPx - blockRightPxFromRight))
    : null;

  const activeWidthVal = currentBlockWidth ?? effectiveRulerWidthPx;

  // Calculate percentage positions on the ruler track
  const leftPercent = Math.max(0, Math.min(95, (blockLeftPx / effectiveRulerWidthPx) * 100));
  const rightPercent = Math.max(0, Math.min(95, (blockRightPxFromRight / effectiveRulerWidthPx) * 100));

  // Smooth snapping helper: 1px precision by default, soft 6px magnetic snap only on key guides (hold Alt to bypass)
  const snapToGrid = (val: number, bypassSnap = false): { value: number; isSnapped: boolean; label?: string } => {
    const rounded = Math.round(val);
    if (bypassSnap) {
      return { value: rounded, isSnapped: false, label: undefined };
    }
    const SNAP_THRESHOLD = 6;

    const keySnaps = [
      { pos: 0, label: '0px Edge' },
      { pos: 48, label: '48px (0.5 in)' },
      { pos: 96, label: '96px (1.0 in)' },
      { pos: 144, label: '144px (1.5 in)' },
      { pos: 192, label: '192px (2.0 in)' },
      { pos: 288, label: '288px (3.0 in)' },
      { pos: 384, label: '384px (4.0 in)' },
      { pos: Math.round(effectiveRulerWidthPx / 2), label: 'Center Guide' },
      { pos: effectiveRulerWidthPx, label: 'Full Page' }
    ];

    for (const snap of keySnaps) {
      if (Math.abs(rounded - snap.pos) <= SNAP_THRESHOLD) {
        return { value: snap.pos, isSnapped: true, label: snap.label };
      }
    }

    return { value: rounded, isSnapped: false, label: undefined };
  };

  const isInMultiBlockRow = Boolean(
    isFocusedMode &&
    activeFocusedBlock?.layoutRowId &&
    allBlocks.filter((b) => b.layoutRowId === activeFocusedBlock.layoutRowId).length > 1
  );

  // Handlers for updating Left Margin
  const handleSetLeftMargin = (newLeft: number) => {
    const session = dragSessionRef.current;
    const useFocused = session ? session.isFocusedMode : isFocusedMode;
    const targetBlock =
      (session?.blockId ? allBlocks.find((b) => b.id === session.blockId) : null) || activeFocusedBlock;
    const multiRow = session ? session.isInMultiBlockRow : isInMultiBlockRow;
    const rightAnchor = session ? session.initialRightOffset : currentRightMargin;

    if (useFocused && targetBlock && onUpdateBlock) {
      const maxLeft = Math.max(-24, CONTENT_WIDTH - Math.max(0, rightAnchor) - 140);
      const clamped = Math.round(Math.max(-24, Math.min(maxLeft, newLeft)));
      if (multiRow) {
        const nextWidth = Math.max(140, Math.round(CONTENT_WIDTH - Math.max(0, clamped)));
        onUpdateBlock(targetBlock.id, { blockLeftMarginPx: 0, blockRightMarginPx: 0, blockWidthPx: nextWidth });
      } else {
        onUpdateBlock(targetBlock.id, {
          blockLeftMarginPx: clamped,
          blockRightMarginPx: Math.round(rightAnchor),
          blockWidthPx: undefined,
        });
      }
    } else if (!useFocused) {
      const clamped = Math.round(Math.max(0, Math.min(effectiveRulerWidthPx - rightMarginPx - 140, newLeft)));
      onChangeLeftMarginPx(clamped);
    }
  };

  // Handlers for updating Right Margin
  const handleSetRightMargin = (newRight: number) => {
    const session = dragSessionRef.current;
    const useFocused = session ? session.isFocusedMode : isFocusedMode;
    const targetBlock =
      (session?.blockId ? allBlocks.find((b) => b.id === session.blockId) : null) || activeFocusedBlock;
    const multiRow = session ? session.isInMultiBlockRow : isInMultiBlockRow;
    const leftAnchor = session ? session.initialLeftOffset : currentLeftMargin;

    if (useFocused && targetBlock && onUpdateBlock) {
      const maxRight = Math.max(-24, CONTENT_WIDTH - Math.max(0, leftAnchor) - 140);
      const clamped = Math.round(Math.max(-24, Math.min(maxRight, newRight)));
      if (multiRow) {
        const nextWidth = Math.max(140, Math.round(CONTENT_WIDTH - Math.max(0, clamped)));
        onUpdateBlock(targetBlock.id, { blockLeftMarginPx: 0, blockRightMarginPx: 0, blockWidthPx: nextWidth });
      } else {
        onUpdateBlock(targetBlock.id, {
          blockLeftMarginPx: Math.round(leftAnchor),
          blockRightMarginPx: clamped,
          blockWidthPx: undefined,
        });
      }
    } else if (!useFocused) {
      const clamped = Math.round(Math.max(0, Math.min(effectiveRulerWidthPx - leftMarginPx - 140, newRight)));
      onChangeRightMarginPx(clamped);
    }
  };

  // Handlers for updating Width (supports single block or batch selected blocks)
  const handleSetWidth = (newWidth: number) => {
    const session = dragSessionRef.current;
    const useFocused = session ? session.isFocusedMode : isFocusedMode;
    const targetBlock =
      (session?.blockId ? allBlocks.find((b) => b.id === session.blockId) : null) || activeFocusedBlock;

    if (useFocused && targetBlock && onUpdateBlock) {
      const clamped = Math.round(Math.max(140, Math.min(CONTENT_WIDTH, newWidth)));
      if (selectedBlockIds.length > 1 && onBatchResizeWidth) {
        onBatchResizeWidth(clamped);
        return;
      }
      const updates: Partial<ContentBlock> =
        clamped >= CONTENT_WIDTH
          ? { blockLeftMarginPx: 0, blockRightMarginPx: 0, blockWidthPx: undefined }
          : { blockLeftMarginPx: 0, blockRightMarginPx: 0, blockWidthPx: clamped };

      if (targetBlock.lockAspectRatio) {
        const currentW = targetBlock.blockWidthPx || CONTENT_WIDTH;
        const currentH = targetBlock.blockHeightPx || Math.round(currentW / 1.777);
        const ratio = targetBlock.aspectRatio || (currentW / currentH);
        updates.blockHeightPx = Math.round(clamped / ratio);
      }
      onUpdateBlock(targetBlock.id, updates);
    } else if (!useFocused) {
      const clamped = Math.round(Math.max(320, Math.min(1600, newWidth)));
      if (selectedBlockIds.length > 0 && onBatchResizeWidth) {
        onBatchResizeWidth(clamped);
      } else {
        onChangeCustomWidthPx(clamped);
        onChangePageWidthMode('custom');
      }
    }
  };

  const startDrag = (mode: 'left' | 'right' | 'width', e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();

    let startMousePx = effectiveRulerWidthPx / 2;
    if (rulerRef.current) {
      const rect = rulerRef.current.getBoundingClientRect();
      const relativeX = e.clientX - rect.left;
      const ratio = Math.max(0, Math.min(1, relativeX / rect.width));
      startMousePx = ratio * effectiveRulerWidthPx;
    }

    const lockedFocused = Boolean(focusedBlock);
    const curLeftOffset = lockedFocused ? blockLeftPx - CARD_PAD_LEFT : leftMarginPx;
    const curRightOffset = lockedFocused ? blockRightPxFromRight - CARD_PAD_RIGHT : rightMarginPx;
    const curWidth = lockedFocused
      ? Math.max(140, Math.round(effectiveRulerWidthPx - blockLeftPx - blockRightPxFromRight))
      : docWidthPx;

    dragSessionRef.current = {
      mode,
      isFocusedMode: lockedFocused,
      blockId: focusedBlock?.id ?? null,
      startMousePx,
      initialWidth: curWidth,
      initialLeftOffset: curLeftOffset,
      initialRightOffset: curRightOffset,
      isInMultiBlockRow: Boolean(
        lockedFocused &&
        focusedBlock?.layoutRowId &&
        allBlocks.filter((b) => b.layoutRowId === focusedBlock.layoutRowId).length > 1
      ),
      lockAspectRatio: Boolean(focusedBlock?.lockAspectRatio),
      aspectRatio: focusedBlock?.aspectRatio,
      currentH: focusedBlock?.blockHeightPx,
    };

    if (lockedFocused) {
      setTargetScope('focused');
    }
    const label = lockedFocused
      ? mode === 'left'
        ? 'Resize block left margin'
        : mode === 'right'
        ? 'Resize block right margin'
        : 'Resize block width'
      : mode === 'left'
      ? 'Resize page left margin'
      : mode === 'right'
      ? 'Resize page right margin'
      : 'Resize page width';
    onResizeTransactionStart?.(label);
    onDragStateChange?.(true);
    setIsDragging(mode);
  };

  const handleResetHandle = (mode: 'left' | 'right' | 'width', e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const label = isFocusedMode ? 'Reset block resize' : 'Reset page scale';
    onResizeTransactionStart?.(label);
    if (mode === 'left') {
      handleSetLeftMargin(0);
    } else if (mode === 'right') {
      handleSetRightMargin(0);
    } else if (isFocusedMode && activeFocusedBlock && onUpdateBlock) {
      onUpdateBlock(activeFocusedBlock.id, {
        blockLeftMarginPx: undefined,
        blockRightMarginPx: undefined,
        blockWidthPx: undefined,
      });
    } else {
      onChangePageWidthMode('standard');
      onChangeCustomWidthPx(896);
      onChangeLeftMarginPx(0);
      onChangeRightMarginPx(0);
    }
    onResizeTransactionEnd?.();
  };

  const latestRef = useRef({
    docWidthPx,
    effectiveRulerWidthPx,
    leftMarginPx,
    rightMarginPx,
    snapToGrid,
    handleSetLeftMargin,
    handleSetRightMargin,
    handleSetWidth,
    onResizeTransactionEnd,
    onDragStateChange,
  });
  latestRef.current = {
    docWidthPx,
    effectiveRulerWidthPx,
    leftMarginPx,
    rightMarginPx,
    snapToGrid,
    handleSetLeftMargin,
    handleSetRightMargin,
    handleSetWidth,
    onResizeTransactionEnd,
    onDragStateChange,
  };

  // Dragging logic on ruler track
  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (!isDragging || !rulerRef.current || !dragSessionRef.current) return;
      const latest = latestRef.current;
      const rect = rulerRef.current.getBoundingClientRect();
      const relativeX = e.clientX - rect.left;
      const ratio = Math.max(0, Math.min(1, relativeX / rect.width));
      const mousePx = ratio * latest.effectiveRulerWidthPx;
      const session = dragSessionRef.current;
      const padLeft = 24 + latest.leftMarginPx;
      const padRight = 24 + latest.rightMarginPx;

      if (isDragging === 'left') {
        const rawMargin = mousePx - padLeft;
        const snap = latest.snapToGrid(rawMargin, e.altKey);
        setIsSnapped(snap.isSnapped);
        setActiveSnapLabel(snap.label || null);
        latest.handleSetLeftMargin(snap.value);
      } else if (isDragging === 'right') {
        const mouseFromRightPx = latest.effectiveRulerWidthPx - mousePx;
        const rawMargin = mouseFromRightPx - padRight;
        const snap = latest.snapToGrid(rawMargin, e.altKey);
        setIsSnapped(snap.isSnapped);
        setActiveSnapLabel(snap.label || null);
        latest.handleSetRightMargin(snap.value);
      } else if (isDragging === 'width') {
        const deltaX = mousePx - session.startMousePx;
        const rawWidth = session.initialWidth + deltaX * 2;
        const snap = latest.snapToGrid(rawWidth, e.altKey);
        setIsSnapped(snap.isSnapped);
        setActiveSnapLabel(snap.label || null);
        latest.handleSetWidth(snap.value);
      }
    };

    const handleMouseUp = () => {
      dragSessionRef.current = null;
      setIsDragging(null);
      setIsSnapped(false);
      setActiveSnapLabel(null);
      latestRef.current.onDragStateChange?.(false);
      latestRef.current.onResizeTransactionEnd?.();
    };

    if (isDragging) {
      window.addEventListener('mousemove', handleMouseMove);
      window.addEventListener('mouseup', handleMouseUp);
    }
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isDragging]);

  // Dynamic Scale Ticks based on chosen unit (px, inches, cm)
  const ticks: { label: string; pxPos: number; percent: number; isMajor: boolean }[] = [];
  if (unit === 'px') {
    const step = 50;
    for (let px = 0; px <= effectiveRulerWidthPx; px += step) {
      ticks.push({
        label: `${px}`,
        pxPos: px,
        percent: (px / effectiveRulerWidthPx) * 100,
        isMajor: px % 100 === 0,
      });
    }
  } else if (unit === 'cm') {
    const pxPerCm = 96 / 2.54;
    const numHalfCm = Math.floor(effectiveRulerWidthPx / (pxPerCm / 2));
    for (let i = 0; i <= numHalfCm; i++) {
      const cmVal = i / 2;
      const pxPos = cmVal * pxPerCm;
      if (pxPos <= effectiveRulerWidthPx) {
        ticks.push({
          label: `${cmVal}`,
          pxPos,
          percent: (pxPos / effectiveRulerWidthPx) * 100,
          isMajor: i % 2 === 0,
        });
      }
    }
  } else {
    // Inches
    const pxPerInch = 96;
    const numHalfInches = Math.floor(effectiveRulerWidthPx / (pxPerInch / 2));
    for (let i = 0; i <= numHalfInches; i++) {
      const inchVal = i / 2;
      const pxPos = inchVal * pxPerInch;
      if (pxPos <= effectiveRulerWidthPx) {
        ticks.push({
          label: `${inchVal}`,
          pxPos,
          percent: (pxPos / effectiveRulerWidthPx) * 100,
          isMajor: i % 2 === 0,
        });
      }
    }
  }

  // Value formatting helper for HUD display
  const formatValInUnit = (pxVal: number): string => {
    if (unit === 'inches') return (pxVal / 96).toFixed(1);
    if (unit === 'cm') return ((pxVal / 96) * 2.54).toFixed(1);
    return Math.round(pxVal).toString();
  };

  // Calculated Block Box Width for HUD display
  const calcBlockWidth = Math.max(0, Math.round(effectiveRulerWidthPx - blockLeftPx - blockRightPxFromRight));

  // Center Snapping check for visual alignment guide
  const isHorizontalCenterAligned = isDragging && (
    (activeSnapLabel && activeSnapLabel.includes('Center')) ||
    Math.abs((blockLeftPx + calcBlockWidth / 2) - effectiveRulerWidthPx / 2) <= 15
  );

  return (
    <div 
      data-preserve-editor-focus="true"
      data-ruler-dragging={isDragging ? 'true' : 'false'}
      onMouseDown={(e) => {
        e.preventDefault();
      }}
      className={`w-full flex flex-col items-center select-none relative transition-colors duration-200 ${
        pageWidthMode === 'standard'
          ? 'max-w-4xl mx-auto'
          : pageWidthMode === 'wide'
          ? 'max-w-6xl mx-auto'
          : pageWidthMode === 'full'
          ? 'max-w-none mx-0'
          : 'mx-auto'
      } ${isLight ? 'text-neutral-800' : 'text-neutral-200'}`}
      style={pageWidthMode === 'custom' ? { maxWidth: `${customWidthPx}px` } : undefined}
    >
      {/* Visual Center Alignment Guides (Dotted Lines) */}
      {isDragging && (
        <div className="absolute top-3.5 left-0 right-0 h-[600px] pointer-events-none z-50 overflow-visible">
          {/* Left Vertical Alignment Line */}
          <div 
            className="absolute top-0 bottom-0 w-0.5 border-l-2 border-dashed border-emerald-400/90 bg-emerald-500/20 shadow-[0_0_12px_rgba(52,211,153,0.5)]"
            style={{ left: `${leftPercent}%` }}
          />

          {/* Right Vertical Alignment Line */}
          <div 
            className="absolute top-0 bottom-0 w-0.5 border-r-2 border-dashed border-emerald-400/90 bg-emerald-500/20 shadow-[0_0_12px_rgba(52,211,153,0.5)]"
            style={{ right: `${rightPercent}%` }}
          />

          {/* Page Horizontal Center Dotted Alignment Line */}
          {isHorizontalCenterAligned && (
            <div className="absolute top-0 bottom-0 left-1/2 -translate-x-1/2 w-0.5 border-l-2 border-dashed border-amber-400 bg-amber-400/30 shadow-[0_0_15px_rgba(251,191,36,0.8)] z-50 flex flex-col items-center justify-start pt-10">
              <span className="bg-amber-500 text-black px-2 py-0.5 rounded text-[10px] font-black uppercase whitespace-nowrap shadow-2xl flex items-center gap-1">
                <Zap className="w-3 h-3 text-black animate-pulse" />
                Page Horizontal Center
              </span>
            </div>
          )}

          {/* Page Vertical Center Dotted Alignment Line */}
          {isDragging && (
            <div className="absolute left-0 right-0 top-1/2 -translate-y-1/2 h-0.5 border-t-2 border-dashed border-amber-400/80 bg-amber-400/20 shadow-[0_0_15px_rgba(251,191,36,0.6)] z-40 flex items-center justify-center">
              <span className="bg-amber-500/90 text-black px-2 py-0.5 rounded text-[9px] font-black uppercase whitespace-nowrap shadow-xl flex items-center gap-1">
                <Target className="w-3 h-3 text-black" />
                Page Vertical Center
              </span>
            </div>
          )}

          {/* Ghost Block Outline Frame Box */}
          <div 
            className="absolute top-2 bottom-0 border-2 border-dashed border-emerald-400 bg-emerald-500/10 rounded-2xl backdrop-blur-[1px] shadow-2xl flex items-center justify-center"
            style={{
              left: `${leftPercent}%`,
              right: `${rightPercent}%`,
            }}
          >
            <div className="bg-white/95 dark:bg-black/90 text-emerald-700 dark:text-emerald-300 border border-emerald-400/70 dark:border-emerald-500/60 px-3 py-1.5 rounded-xl font-mono text-[11px] font-bold shadow-2xl flex items-center gap-2">
              <Zap className="w-3.5 h-3.5 text-emerald-500 dark:text-emerald-400 animate-pulse" />
              <span>
                {isFocusedMode ? 'Resizing Block' : 'Resizing Document'}: {calcBlockWidth}px ({formatValInUnit(calcBlockWidth)} {unit})
              </span>
              {activeSnapLabel && (
                <span className="bg-emerald-500 text-black px-1.5 py-0.5 rounded text-[9px] font-black uppercase">
                  {activeSnapLabel}
                </span>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Visual Ruler Scale Track - Ultra-Slim Precision Bar */}
      <div 
        ref={rulerRef}
        className={`w-full h-[11px] relative flex items-center border shadow-inner overflow-visible font-mono text-[6px] rounded ${
          isLight
            ? 'bg-slate-100 border-slate-300 text-slate-600'
            : isFocusedMode
            ? 'bg-[#121318] border-amber-500/40 text-neutral-300'
            : 'bg-[#0f1012] border-neutral-800 text-neutral-400'
        }`}
      >
        {/* Clipped background shading layer so rounded corners stay crisp without slicing handles/edge ticks */}
        <div className="absolute inset-0 rounded overflow-hidden pointer-events-none">
          {/* Left Indent Shade Area (0 to leftPercent) */}
          <div 
            className={`absolute top-0 bottom-0 left-0 border-r transition-colors duration-150 ${
              isLight ? 'bg-indigo-200/60 border-indigo-400/80' : 'bg-indigo-950/60 border-indigo-500/80'
            }`}
            style={{ width: `${leftPercent}%` }}
          />

          {/* Right Indent Shade Area (0 to rightPercent from right) */}
          <div 
            className={`absolute top-0 bottom-0 right-0 border-l transition-colors duration-150 ${
              isLight ? 'bg-indigo-200/60 border-indigo-400/80' : 'bg-indigo-950/60 border-indigo-500/80'
            }`}
            style={{ width: `${rightPercent}%` }}
          />

          {/* Active Content Highlight Region */}
          <div
            className={`absolute top-0 bottom-0 transition-colors duration-150 ${
              isLight ? 'bg-white/70' : 'bg-indigo-500/10'
            }`}
            style={{
              left: `${leftPercent}%`,
              right: `${rightPercent}%`,
            }}
          />

          {/* Active Drag Ghost Outline Box inside Ruler Track */}
          {isDragging && (
            <div 
              className="absolute top-0 bottom-0 border border-dashed border-emerald-400 bg-emerald-400/20 shadow-[0_0_10px_rgba(52,211,153,0.6)] z-15"
              style={{
                left: `${leftPercent}%`,
                right: `${rightPercent}%`,
              }}
            />
          )}
        </div>

        {/* Scale Ticks rendered at exact pixel percentages */}
        <div className="w-full h-full relative pointer-events-none px-0">
          {ticks.map((t, idx) => {
            const labelAlignClass =
              t.percent <= 2
                ? 'translate-x-1'
                : t.percent >= 97
                ? '-translate-x-full -ml-1'
                : '-translate-x-1/2';
            return (
              <div 
                key={idx} 
                className="absolute top-0 bottom-0 flex flex-col items-start justify-end"
                style={{ left: `${t.percent}%` }}
              >
                {t.isMajor && (
                  <span className={`text-[5.5px] font-mono leading-[1] mb-[0.5px] font-semibold select-none whitespace-nowrap ${
                    isLight ? 'text-slate-600' : 'text-neutral-400'
                  } ${labelAlignClass}`}>
                    {t.label}
                  </span>
                )}
                <div 
                  className={`w-px ${
                    t.isMajor
                      ? isLight ? 'h-[3px] bg-slate-500' : 'h-[3px] bg-neutral-400'
                      : isLight ? 'h-[1.5px] bg-slate-400/80' : 'h-[1.5px] bg-neutral-600/80'
                  }`} 
                />
              </div>
            );
          })}
        </div>

        {/* Draggable Left Margin Marker Handle */}
        <div
          onMouseDown={(e) => startDrag('left', e)}
          onDoubleClick={(e) => handleResetHandle('left', e)}
          style={{ left: `${leftPercent}%` }}
          className="absolute -top-1 -bottom-1 w-4 -ml-2 flex flex-col items-center justify-center cursor-ew-resize z-20 group"
          title={`Drag ${isFocusedMode ? 'Block' : 'Page'} Left Margin (${currentLeftMargin}px) • Double-click to reset`}
        >
          <div className={`w-2 h-[9px] rounded-[2px] shadow-xs border border-white/80 flex items-center justify-center transition-transform group-hover:scale-115 ${
            isDragging === 'left' ? 'bg-emerald-500 ring-2 ring-emerald-300' : 'bg-indigo-500 group-hover:bg-indigo-400'
          }`}>
            <ChevronRight className="w-1.5 h-1.5 text-white" />
          </div>
        </div>

        {/* Draggable Right Margin Marker Handle */}
        <div
          onMouseDown={(e) => startDrag('right', e)}
          onDoubleClick={(e) => handleResetHandle('right', e)}
          style={{ right: `${rightPercent}%` }}
          className="absolute -top-1 -bottom-1 w-4 -mr-2 flex flex-col items-center justify-center cursor-ew-resize z-20 group"
          title={`Drag ${isFocusedMode ? 'Block' : 'Page'} Right Margin (${currentRightMargin}px) • Double-click to reset`}
        >
          <div className={`w-2 h-[9px] rounded-[2px] shadow-xs border border-white/80 flex items-center justify-center transition-transform group-hover:scale-115 ${
            isDragging === 'right' ? 'bg-emerald-500 ring-2 ring-emerald-300' : 'bg-indigo-500 group-hover:bg-indigo-400'
          }`}>
            <ChevronLeft className="w-1.5 h-1.5 text-white" />
          </div>
        </div>

        {/* Draggable Width Marker Handle (Center - pinned flush at top so middle tick labels remain unobstructed) */}
        <div
          onMouseDown={(e) => startDrag('width', e)}
          onDoubleClick={(e) => handleResetHandle('width', e)}
          style={{ left: '50%' }}
          className="absolute top-0 h-2.5 w-5 -ml-2.5 flex flex-col items-center justify-start cursor-ew-resize z-20 group opacity-85 hover:opacity-100 transition-opacity"
          title={`Drag ${isFocusedMode ? 'Block' : 'Page'} Width (${activeWidthVal}px) • Double-click to reset`}
        >
          <div className={`w-3 h-[5px] rounded-b-[2px] shadow-xs border border-white/80 flex items-center justify-center ${
            isDragging === 'width' ? 'bg-emerald-400 ring-2 ring-emerald-200' : 'bg-emerald-500 group-hover:bg-emerald-400'
          }`}>
            <MoveHorizontal className="w-1.5 h-1.5 text-white" />
          </div>
        </div>
      </div>
    </div>
  );
};

