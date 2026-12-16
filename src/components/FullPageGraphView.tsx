import React, { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import {
  Info,
  Search,
  Eye,
  EyeOff,
  Filter,
  Maximize2,
  Minimize2,
  RotateCw,
  RotateCcw,
  X,
  FileText,
  ArrowRight,
  GitFork,
} from 'lucide-react';
import { JotDocument } from '../types';
import { buildJottingsBacklinkGraph } from '../utils/wikilinkParser';
import { useAppTheme } from '../context/ThemeContext';

export type VaultNodeRole = 'concept' | 'source' | 'tag';
export type VaultEdgeKind = 'confirmed' | 'user' | 'automatic' | 'source';

export interface GraphNodeData {
  id: string;
  label: string;
  type: 'document' | 'tag';
  role: VaultNodeRole;
  docId?: string;
  tagName?: string;
  color: string;
  radius: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  contentSnippet?: string;
  isParent?: boolean;
  backlinkCount: number;
  outgoingCount: number;
}

export interface GraphEdgeData {
  id: string;
  source: string;
  target: string;
  sourceDocId?: string;
  targetDocId?: string;
  kind: VaultEdgeKind;
  label?: string;
  weight?: number;
  isMutual?: boolean;
}

export interface FullPageGraphViewProps {
  document?: JotDocument;
  allDocuments: JotDocument[];
  onSelectDocument: (docId: string) => void;
  onSetViewMode?: (mode: 'edit' | 'reading' | 'mindmap' | 'graph') => void;
  onCreateNewNote?: (title: string) => Promise<string | undefined>;
  mode?: 'full' | 'compact';
  readOnly?: boolean;
  hideControls?: boolean;
  onExpand?: () => void;
  onCollapse?: () => void;
}

const ROLE_COLORS = {
  concept: '#7696ff', // Periwinkle blue
  source: '#b4bac4',  // Matte silver gray
  tag: '#d99b43',     // Warm amber gold
};

export const FullPageGraphView: React.FC<FullPageGraphViewProps> = ({
  document: activeDoc,
  allDocuments = [],
  onSelectDocument,
  onSetViewMode,
  mode = 'full',
  readOnly = false,
  hideControls = false,
  onExpand,
  onCollapse,
}) => {
  const isCompact = mode === 'compact';
  const { isLight } = useAppTheme();

  // Minimal toolbar states matching reference Vault layout
  const [showLegend, setShowLegend] = useState(true);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [showLabels, setShowLabels] = useState(true);
  const [isFilterOpen, setIsFilterOpen] = useState(false);
  const [selectedFilter, setSelectedFilter] = useState<'all' | 'linked'>('all');
  const [showTags, setShowTags] = useState(true);

  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);
  const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null);
  const [hoveredEdgeId, setHoveredEdgeId] = useState<string | null>(null);

  // Measured canvas container size
  const containerRef = useRef<HTMLDivElement>(null);
  const [canvasSize, setCanvasSize] = useState<{ width: number; height: number }>(() => ({
    width: isCompact ? 320 : 1000,
    height: isCompact ? 240 : 660,
  }));

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    let rafId = 0;
    const updateSize = () => {
      const node = containerRef.current;
      if (!node) return;
      const rect = node.getBoundingClientRect();
      const nextW = Math.round(rect.width);
      const nextH = Math.round(rect.height);
      if (nextW > 40 && nextH > 40) {
        setCanvasSize((prev) =>
          Math.abs(prev.width - nextW) < 1 && Math.abs(prev.height - nextH) < 1
            ? prev
            : { width: nextW, height: nextH }
        );
      }
    };
    const scheduleUpdate = () => {
      if (rafId) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        rafId = 0;
        updateSize();
      });
    };

    updateSize();
    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(scheduleUpdate);
      observer.observe(el);
      return () => {
        if (rafId) cancelAnimationFrame(rafId);
        observer.disconnect();
      };
    }
    window.addEventListener('resize', scheduleUpdate);
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      window.removeEventListener('resize', scheduleUpdate);
    };
  }, []);

  const centerX = canvasSize.width / 2;
  const centerY = canvasSize.height / 2;

  // Transform & interaction state
  const [zoomLevel, setZoomLevel] = useState(1);
  const [panOffset, setPanOffset] = useState({ x: 0, y: 0 });
  const [isDraggingCanvas, setIsDraggingCanvas] = useState(false);
  const [dragStart, setDragStart] = useState({ x: 0, y: 0 });
  const [layoutTick, setLayoutTick] = useState(0);

  const repulsionForce = isCompact ? 42 : 135;
  const linkDistance = isCompact ? 62 : 140;
  const [draggedNodeId, setDraggedNodeId] = useState<string | null>(null);
  const dragOriginRef = useRef<{ x: number; y: number } | null>(null);
  const didDragRef = useRef(false);

  // Build strict .md Jottings backlinks graph
  const graphModel = useMemo(() => {
    return buildJottingsBacklinkGraph(allDocuments, activeDoc?.id);
  }, [allDocuments, activeDoc?.id]);

  // Extract plain excerpts & tags per document
  const { docExcerptMap, tagMap } = useMemo(() => {
    const excerpts = new Map<string, string>();
    const tags = new Map<string, Set<string>>();

    graphModel.jottings.forEach((doc) => {
      const text = (doc.blocks || [])
        .map((b) => (b.content || b.customSummary || '').trim())
        .filter(Boolean)
        .join(' ')
        .replace(/<[^>]*>?/gm, '')
        .replace(/\s+/g, ' ')
        .trim();
      excerpts.set(doc.id, text ? text.slice(0, 220) : 'Empty note');

      const docTags = new Set<string>();
      (doc.tags || []).forEach((t) => {
        const clean = String(t || '').trim().replace(/^#/, '');
        if (clean) docTags.add(clean);
      });
      const inlineMatches: string[] = text.match(/(^|\s)#([a-zA-Z0-9_-]{2,32})/g) ?? [];
      inlineMatches.forEach((raw) => {
        const clean = raw.trim().replace(/^#/, '');
        if (clean) docTags.add(clean);
      });

      docTags.forEach((tagName) => {
        if (!tags.has(tagName)) tags.set(tagName, new Set());
        tags.get(tagName)!.add(doc.id);
      });
    });

    return { docExcerptMap: excerpts, tagMap: tags };
  }, [graphModel.jottings]);

  // Synchronize live physics nodes & edges
  const [nodes, setNodes] = useState<GraphNodeData[]>([]);
  const [edges, setEdges] = useState<GraphEdgeData[]>([]);

  useEffect(() => {
    const builtEdges: GraphEdgeData[] = graphModel.edges.map((e) => ({
      id: e.id,
      source: e.source,
      target: e.target,
      sourceDocId: e.sourceDocId,
      targetDocId: e.targetDocId,
      kind: e.isMutual ? 'user' : 'source',
      label: e.isMutual ? 'mutual link' : 'source link',
      weight: e.weight,
      isMutual: e.isMutual,
    }));

    const tagNodesMeta: Array<{ id: string; tagName: string; docIds: string[] }> = [];
    if (!isCompact && showTags) {
      tagMap.forEach((docIdsSet, tagName) => {
        const docIds = Array.from(docIdsSet);
        const tagNodeId = `tag-${tagName.toLowerCase()}`;
        tagNodesMeta.push({ id: tagNodeId, tagName, docIds });
        docIds.forEach((dId) => {
          builtEdges.push({
            id: `tag-edge-${dId}-${tagName.toLowerCase()}`,
            source: `doc-${dId}`,
            target: tagNodeId,
            sourceDocId: dId,
            kind: 'automatic',
            label: 'tagged',
            weight: 1,
          });
        });
      });
    }

    setEdges(builtEdges);

    setNodes((prevNodes) => {
      const prevById = new Map<string, GraphNodeData>(prevNodes.map((n) => [n.id, n]));
      const total = graphModel.nodes.length + tagNodesMeta.length || 1;
      const spreadRadius = isCompact
        ? Math.min(canvasSize.width, canvasSize.height) * 0.3
        : Math.min(canvasSize.width, canvasSize.height) * 0.29;

      const docNodes: GraphNodeData[] = graphModel.nodes.map((gn, idx) => {
        const isCurrent = gn.docId === activeDoc?.id;
        const incomingCount = graphModel.incomingByDocId[gn.docId]?.length || 0;
        const outgoingCount = graphModel.outgoingByDocId[gn.docId]?.length || 0;
        const degree = incomingCount + outgoingCount;
        const isHub = isCurrent || outgoingCount > 0 || degree >= 2;
        const role: VaultNodeRole = isHub ? 'source' : 'concept';

        const baseRadius = isCompact
          ? isCurrent
            ? 7
            : Math.min(6.5, 4 + degree * 0.45)
          : isHub
          ? Math.min(18, 10.5 + degree * 1.4)
          : Math.min(13, 7.5 + degree * 1.1);

        const existing = layoutTick === 0 ? prevById.get(gn.id) : undefined;
        const angle = (idx / total) * 2 * Math.PI - Math.PI / 2;
        const ringOffset = (idx % 3) * (isCompact ? 10 : 34);
        const initialX = isCurrent
          ? centerX
          : centerX + Math.cos(angle) * (Math.max(40, spreadRadius) + ringOffset);
        const initialY = isCurrent
          ? centerY
          : centerY + Math.sin(angle) * (Math.max(32, spreadRadius) + ringOffset);

        return {
          id: gn.id,
          label: gn.label,
          type: 'document',
          role,
          docId: gn.docId,
          color: ROLE_COLORS[role],
          radius: baseRadius,
          x: existing ? existing.x : initialX,
          y: existing ? existing.y : initialY,
          vx: existing ? existing.vx : 0,
          vy: existing ? existing.vy : 0,
          contentSnippet: docExcerptMap.get(gn.docId) || 'Empty note',
          isParent: isCurrent,
          backlinkCount: incomingCount,
          outgoingCount,
        };
      });

      const tNodes: GraphNodeData[] = tagNodesMeta.map((tMeta, tIdx) => {
        const existing = layoutTick === 0 ? prevById.get(tMeta.id) : undefined;
        const idx = graphModel.nodes.length + tIdx;
        const angle = (idx / total) * 2 * Math.PI - Math.PI / 2;
        const initialX = centerX + Math.cos(angle) * (Math.max(48, spreadRadius) + 22);
        const initialY = centerY + Math.sin(angle) * (Math.max(40, spreadRadius) + 22);
        return {
          id: tMeta.id,
          label: `#${tMeta.tagName}`,
          type: 'tag',
          role: 'tag',
          tagName: tMeta.tagName,
          color: ROLE_COLORS.tag,
          radius: Math.min(11, 7 + tMeta.docIds.length * 0.7),
          x: existing ? existing.x : initialX,
          y: existing ? existing.y : initialY,
          vx: existing ? existing.vx : 0,
          vy: existing ? existing.vy : 0,
          backlinkCount: tMeta.docIds.length,
          outgoingCount: 0,
        };
      });

      return [...docNodes, ...tNodes];
    });
  }, [
    graphModel,
    tagMap,
    showTags,
    activeDoc?.id,
    isCompact,
    docExcerptMap,
    centerX,
    centerY,
    canvasSize.width,
    canvasSize.height,
    layoutTick,
  ]);

  // Clear selection if node/edge disappears
  useEffect(() => {
    if (selectedNodeId && !nodes.some((n) => n.id === selectedNodeId)) {
      setSelectedNodeId(null);
    }
  }, [nodes, selectedNodeId]);

  useEffect(() => {
    if (selectedEdgeId && !edges.some((e) => e.id === selectedEdgeId)) {
      setSelectedEdgeId(null);
    }
  }, [edges, selectedEdgeId]);

  // Smooth wheel zoom
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const onNativeWheel = (e: WheelEvent) => {
      e.preventDefault();
      const zoomFactor = e.deltaY < 0 ? 1.08 : 0.92;
      setZoomLevel((z) =>
        Math.min(Math.max(z * zoomFactor, isCompact ? 0.55 : 0.3), isCompact ? 2.2 : 3.2)
      );
    };
    el.addEventListener('wheel', onNativeWheel, { passive: false });
    return () => el.removeEventListener('wheel', onNativeWheel);
  }, [isCompact]);

  // Force-directed physics loop
  useEffect(() => {
    let animId: number;

    const runPhysicsStep = () => {
      setNodes((prevNodes) => {
        if (prevNodes.length <= 1) {
          if (prevNodes.length === 1 && prevNodes[0].id !== draggedNodeId) {
            const single = prevNodes[0];
            if (Math.abs(single.x - centerX) > 0.5 || Math.abs(single.y - centerY) > 0.5) {
              return [
                {
                  ...single,
                  x: single.x + (centerX - single.x) * 0.12,
                  y: single.y + (centerY - single.y) * 0.12,
                  vx: 0,
                  vy: 0,
                },
              ];
            }
          }
          return prevNodes;
        }

        const nextNodes = prevNodes.map((n) => ({ ...n }));
        const nodeMap = new Map(nextNodes.map((n) => [n.id, n]));

        for (let i = 0; i < nextNodes.length; i++) {
          for (let j = i + 1; j < nextNodes.length; j++) {
            const n1 = nextNodes[i];
            const n2 = nextNodes[j];
            const dx = n2.x - n1.x;
            const dy = n2.y - n1.y;
            const dist = Math.sqrt(dx * dx + dy * dy) || 1;
            const maxDist = isCompact ? 170 : 340;

            if (dist < maxDist) {
              const force = (repulsionForce * repulsionForce) / (dist * dist);
              const fx = (dx / dist) * force * (isCompact ? 0.036 : 0.044);
              const fy = (dy / dist) * force * (isCompact ? 0.036 : 0.044);

              if (n1.id !== draggedNodeId) {
                n1.vx -= fx;
                n1.vy -= fy;
              }
              if (n2.id !== draggedNodeId) {
                n2.vx += fx;
                n2.vy += fy;
              }
            }
          }
        }

        edges.forEach((edge) => {
          const source = nodeMap.get(edge.source);
          const target = nodeMap.get(edge.target);
          if (!source || !target) return;

          const dx = target.x - source.x;
          const dy = target.y - source.y;
          const dist = Math.sqrt(dx * dx + dy * dy) || 1;
          const force = (dist - linkDistance) * (isCompact ? 0.025 : 0.028);
          const fx = (dx / dist) * force;
          const fy = (dy / dist) * force;

          if (source.id !== draggedNodeId) {
            source.vx += fx;
            source.vy += fy;
          }
          if (target.id !== draggedNodeId) {
            target.vx -= fx;
            target.vy -= fy;
          }
        });

        const padX = isCompact ? 26 : 56;
        const padY = isCompact ? 26 : 56;

        nextNodes.forEach((n) => {
          if (n.id === draggedNodeId) return;

          const dx = centerX - n.x;
          const dy = centerY - n.y;
          n.vx += dx * (isCompact ? 0.0028 : 0.0014);
          n.vy += dy * (isCompact ? 0.0028 : 0.0014);

          n.vx *= 0.82;
          n.vy *= 0.82;

          n.x += n.vx;
          n.y += n.vy;

          if (isCompact) {
            n.x = Math.max(padX, Math.min(canvasSize.width - padX, n.x));
            n.y = Math.max(padY, Math.min(canvasSize.height - padY, n.y));
          }
        });

        return nextNodes;
      });

      animId = requestAnimationFrame(runPhysicsStep);
    };

    animId = requestAnimationFrame(runPhysicsStep);
    return () => cancelAnimationFrame(animId);
  }, [
    edges,
    repulsionForce,
    linkDistance,
    draggedNodeId,
    isCompact,
    centerX,
    centerY,
    canvasSize.width,
    canvasSize.height,
  ]);

  const linkedNodeIds = useMemo(() => {
    const ids = new Set<string>();
    edges.forEach((e) => {
      ids.add(e.source);
      ids.add(e.target);
    });
    return ids;
  }, [edges]);

  const filteredNodes = useMemo(() => {
    let result = nodes;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      result = result.filter((n) => n.label.toLowerCase().includes(q));
    }
    if (selectedFilter === 'linked') {
      result = result.filter((n) => linkedNodeIds.has(n.id));
    }
    return result;
  }, [nodes, searchQuery, selectedFilter, linkedNodeIds]);

  const filteredNodeIds = useMemo(
    () => new Set(filteredNodes.map((n) => n.id)),
    [filteredNodes]
  );

  const filteredEdges = useMemo(() => {
    return edges.filter((e) => filteredNodeIds.has(e.source) && filteredNodeIds.has(e.target));
  }, [edges, filteredNodeIds]);

  const activeSelectedNode = useMemo(() => {
    if (!selectedNodeId) return null;
    return nodes.find((n) => n.id === selectedNodeId) || null;
  }, [selectedNodeId, nodes]);

  const activeSelectedEdge = useMemo(() => {
    if (!selectedEdgeId) return null;
    return edges.find((e) => e.id === selectedEdgeId) || null;
  }, [selectedEdgeId, edges]);

  const { incomingNeighbors, outgoingNeighbors } = useMemo(() => {
    if (!activeSelectedNode) {
      return { incomingNeighbors: [] as GraphNodeData[], outgoingNeighbors: [] as GraphNodeData[] };
    }
    const incomingIds = new Set<string>();
    const outgoingIds = new Set<string>();

    edges.forEach((e) => {
      if (e.target === activeSelectedNode.id) incomingIds.add(e.source);
      if (e.source === activeSelectedNode.id) outgoingIds.add(e.target);
    });

    return {
      incomingNeighbors: nodes.filter((n) => incomingIds.has(n.id)),
      outgoingNeighbors: nodes.filter((n) => outgoingIds.has(n.id)),
    };
  }, [activeSelectedNode, edges, nodes]);

  const handleFitToScreen = useCallback(() => {
    if (filteredNodes.length === 0) {
      setZoomLevel(1);
      setPanOffset({ x: 0, y: 0 });
      return;
    }
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    filteredNodes.forEach((n) => {
      minX = Math.min(minX, n.x - 40);
      maxX = Math.max(maxX, n.x + 40);
      minY = Math.min(minY, n.y - 35);
      maxY = Math.max(maxY, n.y + 35);
    });
    const spanW = Math.max(120, maxX - minX);
    const spanH = Math.max(120, maxY - minY);
    const scaleX = (canvasSize.width * 0.78) / spanW;
    const scaleY = (canvasSize.height * 0.72) / spanH;
    const nextZoom = Math.min(1.35, Math.max(0.4, Math.min(scaleX, scaleY)));
    const midX = (minX + maxX) / 2;
    const midY = (minY + maxY) / 2;
    setZoomLevel(nextZoom);
    setPanOffset({
      x: (centerX - midX) * nextZoom,
      y: (centerY - midY) * nextZoom,
    });
  }, [filteredNodes, canvasSize.width, canvasSize.height, centerX, centerY]);

  const handleResetVault = useCallback(() => {
    setZoomLevel(1);
    setPanOffset({ x: 0, y: 0 });
    setLayoutTick((t) => t + 1);
  }, []);

  // Mouse handlers
  const handleCanvasMouseDown = (e: React.MouseEvent) => {
    const tag = (e.target as HTMLElement).tagName;
    if (tag === 'svg' || tag === 'rect') {
      setIsDraggingCanvas(true);
      setDragStart({ x: e.clientX - panOffset.x, y: e.clientY - panOffset.y });
      if (!isCompact) {
        setSelectedNodeId(null);
        setSelectedEdgeId(null);
      }
    }
  };

  const handleCanvasMouseMove = (e: React.MouseEvent) => {
    if (isDraggingCanvas) {
      setPanOffset({
        x: e.clientX - dragStart.x,
        y: e.clientY - dragStart.y,
      });
    } else if (draggedNodeId) {
      if (dragOriginRef.current) {
        const moved = Math.hypot(
          e.clientX - dragOriginRef.current.x,
          e.clientY - dragOriginRef.current.y
        );
        if (moved > 4) {
          didDragRef.current = true;
        }
      }

      const rect = containerRef.current?.getBoundingClientRect();
      if (!rect) return;

      const mouseX = (e.clientX - rect.left - panOffset.x) / zoomLevel;
      const mouseY = (e.clientY - rect.top - panOffset.y) / zoomLevel;

      setNodes((prev) =>
        prev.map((n) =>
          n.id === draggedNodeId ? { ...n, x: mouseX, y: mouseY, vx: 0, vy: 0 } : n
        )
      );
    }
  };

  const handleCanvasMouseUp = () => {
    setIsDraggingCanvas(false);
    setDraggedNodeId(null);
    dragOriginRef.current = null;
  };

  const edgeEndpoints = (source: GraphNodeData, target: GraphNodeData) => {
    const dx = target.x - source.x;
    const dy = target.y - source.y;
    const dist = Math.hypot(dx, dy) || 1;
    const ux = dx / dist;
    const uy = dy / dist;
    const startPad = source.radius + 1;
    const endPad = target.radius + (isCompact ? 4 : 6);
    if (dist <= startPad + endPad) {
      return { x1: source.x, y1: source.y, x2: target.x, y2: target.y };
    }
    return {
      x1: source.x + ux * startPad,
      y1: source.y + uy * startPad,
      x2: target.x - ux * endPad,
      y2: target.y - uy * endPad,
    };
  };

  const edgeColorFor = (kind: VaultEdgeKind, highlighted: boolean) => {
    if (highlighted) return '#7898ff';
    if (kind === 'confirmed') return '#6085f7';
    if (kind === 'user') return '#38b28c';
    if (kind === 'automatic') return '#6476d8';
    return isLight ? '#94a3b8' : '#586070';
  };

  return (
    <div
      className={`w-full h-full flex flex-col relative overflow-hidden select-none font-sans ${
        isLight ? 'bg-slate-50 text-slate-900' : 'bg-[#12141a] text-slate-100'
      }`}
    >
      {/* ================= COMPACT SIDEBAR MODE OVERLAY ================= */}
      {isCompact && (
        <>
          {!hideControls && (
            <div className="absolute top-2 right-2 z-20 flex items-center gap-1">
              <button
                type="button"
                onClick={() => {
                  setZoomLevel(1);
                  setPanOffset({ x: 0, y: 0 });
                }}
                className={`p-1 rounded-md border transition-colors cursor-pointer ${
                  isLight
                    ? 'bg-white/90 hover:bg-slate-100 text-slate-600 hover:text-slate-900 border-slate-200'
                    : 'bg-[#1b1e28]/90 hover:bg-[#252936] text-slate-400 hover:text-white border-white/[0.1]'
                }`}
                title="Reset View"
              >
                <RotateCcw className="w-3 h-3" />
              </button>
              {onExpand && (
                <button
                  type="button"
                  onClick={onExpand}
                  className={`flex items-center gap-1 px-2 py-1 rounded-md border transition-colors cursor-pointer group ${
                    isLight
                      ? 'bg-white/90 hover:bg-slate-900 text-slate-700 hover:text-white border-slate-200'
                      : 'bg-[#1b1e28]/90 hover:bg-[#2b3040] text-slate-300 hover:text-white border-white/[0.1]'
                  }`}
                  title="Expand Vault to main view"
                >
                  <Maximize2 className="w-3 h-3" />
                  <span className="text-[10px] font-medium hidden group-hover:inline">Expand</span>
                </button>
              )}
            </div>
          )}

          <div
            className={`absolute top-2 left-2 z-20 pointer-events-none flex items-center gap-1.5 px-2 py-0.5 rounded-md border text-[10px] font-medium backdrop-blur-xs ${
              isLight
                ? 'bg-white/90 border-slate-200 text-slate-700'
                : 'bg-[#181b24]/90 border-white/[0.1] text-slate-300'
            }`}
          >
            <span className="w-1.5 h-1.5 rounded-full bg-[#7696ff]" />
            <span className="font-semibold">Vault</span>
            <span className="text-slate-500 font-mono">
              {filteredNodes.length} · {filteredEdges.length}
            </span>
          </div>
        </>
      )}

      {/* ================= FULL VAULT GRAPH AREA ================= */}
      <div
        ref={containerRef}
        onMouseDown={handleCanvasMouseDown}
        onMouseMove={handleCanvasMouseMove}
        onMouseUp={handleCanvasMouseUp}
        onMouseLeave={handleCanvasMouseUp}
        className="flex-1 min-h-0 relative cursor-grab active:cursor-grabbing overflow-hidden"
      >
        {/* TOP-RIGHT MINIMAL FLOATING ICON BAR (Matches Reference) */}
        {!isCompact && (
          <div className="absolute top-3 right-3 z-30 flex items-center gap-2 pointer-events-none">
            {isSearchOpen && (
              <div
                className={`pointer-events-auto flex items-center gap-1.5 rounded-lg border px-2.5 py-1 shadow-xl backdrop-blur-md ${
                  isLight
                    ? 'bg-white/95 border-slate-200 text-slate-900'
                    : 'bg-[#181b24]/95 border-white/[0.12] text-slate-100'
                }`}
              >
                <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') {
                      setSearchQuery('');
                      setIsSearchOpen(false);
                    }
                  }}
                  placeholder="Find in vault..."
                  autoFocus
                  className="w-36 sm:w-44 bg-transparent text-xs focus:outline-none placeholder:text-slate-500"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="text-slate-400 hover:text-slate-200 cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>
            )}

            <div className="relative pointer-events-auto">
              <div
                className={`flex items-center gap-0.5 rounded-lg border p-1 shadow-xl backdrop-blur-md ${
                  isLight
                    ? 'bg-white/95 border-slate-200 text-slate-600'
                    : 'bg-[#191c25]/92 border-white/[0.12] text-slate-300'
                }`}
              >
                <button
                  type="button"
                  onClick={() => setShowLegend((v) => !v)}
                  title={showLegend ? 'Hide legend' : 'Show legend'}
                  className={`p-1.5 rounded-md transition-colors cursor-pointer ${
                    showLegend
                      ? isLight
                        ? 'bg-slate-200/80 text-slate-900'
                        : 'bg-white/[0.1] text-white'
                      : 'hover:bg-white/[0.06] hover:text-white'
                  }`}
                >
                  <Info className="w-3.5 h-3.5" />
                </button>

                <button
                  type="button"
                  onClick={() => setIsSearchOpen((v) => !v)}
                  title="Search vault"
                  className={`p-1.5 rounded-md transition-colors cursor-pointer ${
                    isSearchOpen || searchQuery
                      ? isLight
                        ? 'bg-slate-200/80 text-slate-900'
                        : 'bg-white/[0.1] text-white'
                      : 'hover:bg-white/[0.06] hover:text-white'
                  }`}
                >
                  <Search className="w-3.5 h-3.5" />
                </button>

                <button
                  type="button"
                  onClick={() => setShowLabels((v) => !v)}
                  title={showLabels ? 'Hide labels' : 'Show labels'}
                  className={`p-1.5 rounded-md transition-colors cursor-pointer ${
                    !showLabels
                      ? isLight
                        ? 'bg-slate-200/80 text-slate-900'
                        : 'bg-white/[0.1] text-white'
                      : 'hover:bg-white/[0.06] hover:text-white'
                  }`}
                >
                  {showLabels ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                </button>

                <button
                  type="button"
                  onClick={() => setIsFilterOpen((v) => !v)}
                  title="Filter nodes"
                  className={`p-1.5 rounded-md transition-colors cursor-pointer ${
                    isFilterOpen || selectedFilter === 'linked'
                      ? isLight
                        ? 'bg-slate-200/80 text-slate-900'
                        : 'bg-white/[0.1] text-white'
                      : 'hover:bg-white/[0.06] hover:text-white'
                  }`}
                >
                  <Filter className="w-3.5 h-3.5" />
                </button>

                <button
                  type="button"
                  onClick={handleFitToScreen}
                  title="Fit vault to screen"
                  className="p-1.5 rounded-md hover:bg-black/5 dark:hover:bg-white/[0.06] hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
                >
                  <Maximize2 className="w-3.5 h-3.5" />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    if (onCollapse) onCollapse();
                    else if (onSetViewMode) onSetViewMode('edit');
                  }}
                  title="Return to Editor"
                  className="p-1.5 rounded-md hover:bg-black/5 dark:hover:bg-white/[0.06] hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
                >
                  <Minimize2 className="w-3.5 h-3.5" />
                </button>

                <button
                  type="button"
                  onClick={handleResetVault}
                  title="Reset vault layout"
                  className="p-1.5 rounded-md hover:bg-black/5 dark:hover:bg-white/[0.06] hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
                >
                  <RotateCw className="w-3.5 h-3.5" />
                </button>
              </div>

              {isFilterOpen && (
                <div
                  className={`absolute right-0 mt-1.5 w-44 rounded-lg border p-2 shadow-2xl space-y-1.5 text-xs ${
                    isLight
                      ? 'bg-white border-slate-200 text-slate-800'
                      : 'bg-[#191c25] border-white/[0.12] text-slate-200'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedFilter('all');
                      setIsFilterOpen(false);
                    }}
                    className={`w-full text-left px-2 py-1 rounded-md cursor-pointer ${
                      selectedFilter === 'all'
                        ? 'bg-[#7696ff]/20 text-[#7696ff] font-medium'
                        : 'hover:bg-white/[0.05]'
                    }`}
                  >
                    All vault items ({nodes.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedFilter('linked');
                      setIsFilterOpen(false);
                    }}
                    className={`w-full text-left px-2 py-1 rounded-md cursor-pointer ${
                      selectedFilter === 'linked'
                        ? 'bg-[#7696ff]/20 text-[#7696ff] font-medium'
                        : 'hover:bg-white/[0.05]'
                    }`}
                  >
                    Connected only ({linkedNodeIds.size})
                  </button>
                  <label className="flex items-center justify-between px-2 py-1 rounded-md hover:bg-white/[0.04] cursor-pointer">
                    <span>Show tag nodes</span>
                    <input
                      type="checkbox"
                      checked={showTags}
                      onChange={(e) => setShowTags(e.target.checked)}
                      className="accent-[#7696ff]"
                    />
                  </label>
                </div>
              )}
            </div>
          </div>
        )}

        {filteredNodes.length === 0 ? (
          <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center text-slate-500">
            <GitFork className="w-6 h-6 mb-2 opacity-60" />
            <p className="text-xs font-semibold text-slate-400">
              {selectedFilter === 'linked'
                ? 'No connected notes in Vault yet'
                : searchQuery.trim()
                ? 'No matching notes in Vault'
                : 'Vault is empty'}
            </p>
            <p className="text-[11px] text-slate-500 mt-1 max-w-[240px]">
              Connect notes using <span className="font-mono text-[#7696ff]">[[Note Title]]</span> or tags.
            </p>
          </div>
        ) : (
          <svg
            className="w-full h-full"
            style={{
              transform: `translate(${panOffset.x}px, ${panOffset.y}px) scale(${zoomLevel})`,
              transformOrigin: `${centerX}px ${centerY}px`,
              transition: isDraggingCanvas ? 'none' : 'transform 0.05s ease-out',
            }}
          >
            <defs>
              <marker
                id="vault-arrow-source"
                viewBox="0 0 10 10"
                refX="8"
                refY="5"
                markerWidth="5.5"
                markerHeight="5.5"
                orient="auto-start-reverse"
              >
                <path d="M 0 1.5 L 8.5 5 L 0 8.5 z" fill={isLight ? '#94a3b8' : '#656d7f'} />
              </marker>
              <marker
                id="vault-arrow-active"
                viewBox="0 0 10 10"
                refX="8"
                refY="5"
                markerWidth="6"
                markerHeight="6"
                orient="auto-start-reverse"
              >
                <path d="M 0 1.5 L 8.5 5 L 0 8.5 z" fill="#7898ff" />
              </marker>
              <marker
                id="vault-arrow-user"
                viewBox="0 0 10 10"
                refX="8"
                refY="5"
                markerWidth="5.5"
                markerHeight="5.5"
                orient="auto-start-reverse"
              >
                <path d="M 0 1.5 L 8.5 5 L 0 8.5 z" fill="#38b28c" />
              </marker>
            </defs>

            {/* EDGES LAYER */}
            <g className="edges-layer">
              {filteredEdges.map((edge) => {
                const sourceNode = nodes.find((n) => n.id === edge.source);
                const targetNode = nodes.find((n) => n.id === edge.target);
                if (!sourceNode || !targetNode) return null;

                const isConnectedToSelected =
                  selectedNodeId && (edge.source === selectedNodeId || edge.target === selectedNodeId);
                const isConnectedToHovered =
                  hoveredNodeId && (edge.source === hoveredNodeId || edge.target === hoveredNodeId);
                const isEdgeActive =
                  selectedEdgeId === edge.id ||
                  hoveredEdgeId === edge.id ||
                  Boolean(isConnectedToSelected) ||
                  Boolean(isConnectedToHovered);

                const { x1, y1, x2, y2 } = edgeEndpoints(sourceNode, targetNode);
                const strokeColor = edgeColorFor(edge.kind, isEdgeActive);
                const markerId = isEdgeActive
                  ? 'url(#vault-arrow-active)'
                  : edge.kind === 'user'
                  ? 'url(#vault-arrow-user)'
                  : edge.kind === 'automatic'
                  ? undefined
                  : 'url(#vault-arrow-source)';

                return (
                  <g key={edge.id}>
                    {/* Invisible wider hit target for inspecting relationships */}
                    {!isCompact && (
                      <line
                        x1={x1}
                        y1={y1}
                        x2={x2}
                        y2={y2}
                        stroke="transparent"
                        strokeWidth={10}
                        className="cursor-pointer"
                        onMouseEnter={() => setHoveredEdgeId(edge.id)}
                        onMouseLeave={() => setHoveredEdgeId(null)}
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedNodeId(null);
                          setSelectedEdgeId(edge.id);
                        }}
                      />
                    )}
                    <line
                      x1={x1}
                      y1={y1}
                      x2={x2}
                      y2={y2}
                      stroke={strokeColor}
                      strokeWidth={isEdgeActive ? (isCompact ? 1.5 : 1.9) : isCompact ? 1 : 1.15}
                      strokeOpacity={isEdgeActive ? 0.95 : edge.kind === 'automatic' ? 0.65 : 0.72}
                      strokeDasharray={edge.kind === 'automatic' ? '4 4' : undefined}
                      markerEnd={markerId}
                      className="pointer-events-none transition-colors duration-150"
                    />
                  </g>
                );
              })}
            </g>

            {/* NODES LAYER */}
            <g className="nodes-layer">
              {filteredNodes.map((node) => {
                const isSelected = selectedNodeId === node.id;
                const isHovered = hoveredNodeId === node.id;

                const isNeighbor =
                  selectedNodeId &&
                  filteredEdges.some(
                    (e) =>
                      (e.source === selectedNodeId && e.target === node.id) ||
                      (e.target === selectedNodeId && e.source === node.id)
                  );

                const radius = isSelected
                  ? node.radius + (isCompact ? 1.5 : 2.5)
                  : isHovered
                  ? node.radius + (isCompact ? 1 : 1.5)
                  : node.radius;

                const displayLabel =
                  node.label.length > (isCompact ? 18 : 28)
                    ? `${node.label.slice(0, isCompact ? 16 : 26)}...`
                    : node.label;

                return (
                  <g
                    key={node.id}
                    onMouseDown={(e) => {
                      e.stopPropagation();
                      didDragRef.current = false;
                      dragOriginRef.current = { x: e.clientX, y: e.clientY };
                      setDraggedNodeId(node.id);
                    }}
                    onClick={(e) => {
                      e.stopPropagation();
                      if (didDragRef.current) {
                        didDragRef.current = false;
                        return;
                      }
                      setSelectedEdgeId(null);
                      setSelectedNodeId(node.id);
                      if (node.docId && isCompact) {
                        onSelectDocument(node.docId);
                      }
                    }}
                    onDoubleClick={(e) => {
                      e.stopPropagation();
                      if (node.docId) {
                        onSelectDocument(node.docId);
                        if (!readOnly && onSetViewMode) onSetViewMode('edit');
                      }
                    }}
                    onMouseEnter={() => setHoveredNodeId(node.id)}
                    onMouseLeave={() => setHoveredNodeId(null)}
                    className="cursor-pointer"
                  >
                    {/* Crisp node circle */}
                    <circle
                      cx={node.x}
                      cy={node.y}
                      r={radius}
                      fill={node.color}
                      stroke={
                        isSelected
                          ? isLight
                            ? '#0f172a'
                            : '#ffffff'
                          : isHovered || isNeighbor
                          ? isLight
                            ? '#334155'
                            : '#e2e8f0'
                          : 'none'
                      }
                      strokeWidth={isSelected ? 2 : isHovered || isNeighbor ? 1.3 : 0}
                    />

                    {/* Label positioned cleanly ABOVE circle (Matches reference) */}
                    {(showLabels || isSelected || isHovered) && (
                      <text
                        x={node.x}
                        y={node.y - radius - (isCompact ? 4 : 6)}
                        textAnchor="middle"
                        fill={
                          isLight
                            ? isSelected || isHovered
                              ? '#0f172a'
                              : '#475569'
                            : isSelected || isHovered || isNeighbor
                            ? '#f1f5f9'
                            : '#8e96a6'
                        }
                        fontSize={isCompact ? 8.5 : isSelected || isHovered ? 11.5 : 10.5}
                        fontWeight={isSelected ? '600' : '500'}
                        fontFamily="ui-sans-serif, system-ui, sans-serif"
                        className="pointer-events-none select-none"
                      >
                        {displayLabel}
                      </text>
                    )}
                  </g>
                );
              })}
            </g>
          </svg>
        )}

        {/* BOTTOM-RIGHT COMPACT LEGEND OVERLAY (Matches Reference) */}
        {!isCompact && showLegend && (
          <div
            className={`absolute bottom-3 right-3 z-20 rounded-lg border px-3 py-2 text-[10.5px] leading-relaxed backdrop-blur-md pointer-events-none ${
              isLight
                ? 'bg-white/92 border-slate-200 text-slate-700'
                : 'bg-[#141720]/90 border-white/[0.14] text-slate-300'
            }`}
          >
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#7696ff]" />
                <span>concept node</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#b4bac4]" />
                <span>source node (document/section)</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#d99b43]" />
                <span>tag node</span>
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-0.5">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3.5 h-[2px] bg-[#6085f7] rounded-full" />
                <span>confirmed</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3.5 h-[2px] bg-[#38b28c] rounded-full" />
                <span>user</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-4 border-t-2 border-dashed border-[#6476d8]" />
                <span>automatic</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-flex items-center text-[#7c8496]">
                  <span className="w-3 h-[1.5px] bg-[#7c8496]" />
                  <ArrowRight className="w-2.5 h-2.5 -ml-1" />
                </span>
                <span>source link</span>
              </span>
            </div>
          </div>
        )}
      </div>

      {/* ================= BOTTOM DOCKED INSPECTOR STRIP (Matches Reference) ================= */}
      {!isCompact && (
        <div
          className={`shrink-0 border-t px-4 py-2.5 z-20 ${
            isLight
              ? 'bg-slate-100 border-slate-200 text-slate-900'
              : 'bg-[#23252b] border-white/[0.08] text-slate-100'
          }`}
        >
          {activeSelectedNode ? (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex items-center gap-2">
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: activeSelectedNode.color }}
                  />
                  <span className="text-xs font-semibold">
                    {activeSelectedNode.label}
                    {activeSelectedNode.type === 'document' ? '.md' : ''}
                  </span>
                  <span className="text-[11px] text-slate-400">
                    · {activeSelectedNode.role === 'source' ? 'source node' : activeSelectedNode.role === 'tag' ? 'tag node' : 'concept node'}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-400">
                  {activeSelectedNode.contentSnippet && (
                    <span className="truncate max-w-md mr-2">{activeSelectedNode.contentSnippet}</span>
                  )}
                  {incomingNeighbors.slice(0, 4).map((n) => (
                    <button
                      key={`in-${n.id}`}
                      type="button"
                      onClick={() => setSelectedNodeId(n.id)}
                      className="px-1.5 py-0.5 rounded bg-black/20 hover:bg-black/35 text-slate-200 cursor-pointer transition-colors"
                    >
                      ← {n.label}
                    </button>
                  ))}
                  {outgoingNeighbors.slice(0, 4).map((n) => (
                    <button
                      key={`out-${n.id}`}
                      type="button"
                      onClick={() => setSelectedNodeId(n.id)}
                      className="px-1.5 py-0.5 rounded bg-black/20 hover:bg-black/35 text-slate-200 cursor-pointer transition-colors"
                    >
                      → {n.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {activeSelectedNode.docId && (
                  <button
                    type="button"
                    onClick={() => {
                      onSelectDocument(activeSelectedNode.docId!);
                      if (!readOnly && onSetViewMode) onSetViewMode('edit');
                    }}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#6085f7] hover:bg-[#5074e6] text-white text-xs font-medium transition-colors cursor-pointer"
                  >
                    <FileText className="w-3 h-3" />
                    <span>Open Note</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setSelectedNodeId(null)}
                  aria-label="Clear selection"
                  className="p-1 rounded hover:bg-white/[0.08] text-slate-400 hover:text-white cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ) : activeSelectedEdge ? (
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-xs font-semibold">Inspector</div>
                <div className="text-xs text-slate-400 mt-0.5 flex items-center gap-1.5 flex-wrap">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedEdgeId(null);
                      setSelectedNodeId(activeSelectedEdge.source);
                    }}
                    className="text-slate-200 hover:underline cursor-pointer"
                  >
                    {nodes.find((n) => n.id === activeSelectedEdge.source)?.label || 'Source'}
                  </button>
                  <ArrowRight className="w-3 h-3 text-slate-400" />
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedEdgeId(null);
                      setSelectedNodeId(activeSelectedEdge.target);
                    }}
                    className="text-slate-200 hover:underline cursor-pointer"
                  >
                    {nodes.find((n) => n.id === activeSelectedEdge.target)?.label || 'Target'}
                  </button>
                  <span className="text-slate-500">· {activeSelectedEdge.label || activeSelectedEdge.kind}</span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedEdgeId(null)}
                aria-label="Clear selection"
                className="p-1 rounded hover:bg-white/[0.08] text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <div>
              <div className="text-xs font-semibold">Inspector</div>
              <p className="text-xs text-slate-400 mt-0.5">
                Select a concept or relationship to inspect its direction, status, and connections.
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
