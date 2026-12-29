import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Box,
  Check,
  Code2,
  Copy,
  Download,
  FileText,
  FolderPlus,
  Group,
  Image as ImageIcon,
  Layers,
  LayoutGrid,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Search,
  Shapes,
  Sparkles,
  StickyNote,
  Table2,
  Trash2,
  Ungroup,
  X,
} from 'lucide-react';
import { downloadCanvasNodeAsset } from '../../lib/studioExport';
import type {
  AnnotationContextPayload,
  StudioCanvasNode,
  StudioWireEdge,
  VisualAnnotation,
} from '../../types/studio';
import type { CanvasToolMode } from './StudioTopBar';
import { DEFAULT_STUDIO_SETTINGS, type StudioSettingsState } from './StudioModals';
import { Artifact3dViewer } from './Artifact3dViewer';
import { GenerativeUiRenderer } from './GenerativeUiRenderer';
import { VisualAnnotationLayer } from './VisualAnnotationLayer';

interface RemotePeerCursor {
  id: string;
  userName: string;
  color: string;
  cursor?: { x: number; y: number };
}

interface InfiniteCanvasBoardProps {
  localTextOnly?: boolean;
  boardRef: React.RefObject<HTMLDivElement | null>;
  nodes: StudioCanvasNode[];
  edges: StudioWireEdge[];
  selectedIds: string[];
  onSelectIds: (ids: string[]) => void;
  onChangeNodes: (next: StudioCanvasNode[], recordHistory?: boolean) => void;
  onChangeEdges: (next: StudioWireEdge[]) => void;
  onAddNode: (kind: StudioCanvasNode['kind'], x?: number, y?: number) => void;
  onLoadShowcase?: () => void;
  onInspectNode: (node: StudioCanvasNode) => void;
  onSendAnnotationToAssistant: (payload: AnnotationContextPayload) => void;
  onUndo: () => void;
  onRedo: () => void;
  toolMode: CanvasToolMode;
  onChangeToolMode: (mode: CanvasToolMode) => void;
  zoom: number;
  pan: { x: number; y: number };
  onChangeZoom: (z: number) => void;
  onChangePan: (p: { x: number; y: number }) => void;
  onFitToScreen: () => void;
  searchOpen: boolean;
  onCloseSearch: () => void;
  darkMode: boolean;
  studioSettings?: StudioSettingsState;
  morphRevealActive?: boolean;
  peers: RemotePeerCursor[];
  agentCursor?: { x: number; y: number; label: string } | null;
  onCursorMove?: (x: number, y: number) => void;
  wsConnected?: boolean;
  syncingNodeIds?: string[];
  onSyncNodeToApp?: (node: StudioCanvasNode, action?: 'connect' | 'sync' | 'execute' | 'push') => Promise<void>;
  onOpenAppsModal?: () => void;
}

export const InfiniteCanvasBoard: React.FC<InfiniteCanvasBoardProps> = ({
  localTextOnly = false,
  boardRef,
  nodes,
  edges,
  selectedIds,
  onSelectIds,
  onChangeNodes,
  onChangeEdges,
  onAddNode,
  onLoadShowcase,
  onInspectNode,
  onSendAnnotationToAssistant,
  onUndo,
  onRedo,
  toolMode,
  onChangeToolMode,
  zoom,
  pan,
  onChangeZoom,
  onChangePan,
  onFitToScreen,
  searchOpen,
  onCloseSearch,
  darkMode,
  studioSettings = DEFAULT_STUDIO_SETTINGS,
  morphRevealActive,
  peers,
  agentCursor,
  onCursorMove,
  wsConnected = false,
  syncingNodeIds = [],
  onSyncNodeToApp,
  onOpenAppsModal,
}) => {
  const [viewportSize, setViewportSize] = useState({ width: 1200, height: 800 });
  const [draggingState, setDraggingState] = useState<{
    mode: 'pan' | 'move_nodes' | 'resize_node' | 'marquee' | 'wire';
    startX: number;
    startY: number;
    origPan?: { x: number; y: number };
    origNodes?: Map<string, { x: number; y: number; width: number; height: number }>;
    targetNodeId?: string;
    wireFromId?: string;
    wireCurrWorld?: { x: number; y: number };
    marqueeWorld?: { x1: number; y1: number; x2: number; y2: number };
  } | null>(null);
  const [snapGuides, setSnapGuides] = useState<{ x?: number; y?: number }>({});
  const [contextMenu, setContextMenu] = useState<{ clientX: number; clientY: number; worldX: number; worldY: number; nodeId?: string } | null>(null);
  const [clipboardNodes, setClipboardNodes] = useState<StudioCanvasNode[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [spacePressed, setSpacePressed] = useState(false);
  const [editingNodeId, setEditingNodeId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState('');
  const [draftBody, setDraftBody] = useState('');
  const [draftArtboard, setDraftArtboard] = useState<NonNullable<StudioCanvasNode['artboard']> | null>(null);

  const startInlineEdit = useCallback((node: StudioCanvasNode) => {
    setEditingNodeId(node.id);
    setDraftTitle(node.title);
    if (node.kind === 'artboard' && node.artboard) {
      setDraftArtboard({ ...node.artboard });
      setDraftBody('');
    } else {
      setDraftArtboard(null);
      setDraftBody(node.kind === 'note' ? node.noteText || node.content || '' : node.content || node.noteText || '');
    }
  }, []);

  const commitInlineEdit = useCallback(
    (nodeId: string) => {
      onChangeNodes(
        nodes.map((n) => {
          if (n.id !== nodeId) return n;
          const now = new Date().toISOString();
          if (n.kind === 'artboard' && draftArtboard) {
            return {
              ...n,
              title: draftTitle.trim() || n.title,
              artboard: draftArtboard,
              updatedAt: now,
            };
          }
          if (n.kind === 'note') {
            return {
              ...n,
              title: draftTitle.trim() || n.title,
              noteText: draftBody,
              updatedAt: now,
            };
          }
          return {
            ...n,
            title: draftTitle.trim() || n.title,
            content: draftBody,
            updatedAt: now,
          };
        }),
        true
      );
      setEditingNodeId(null);
    },
    [draftArtboard, draftBody, draftTitle, nodes, onChangeNodes]
  );

  // Track viewport size for virtualization culling
  useEffect(() => {
    const el = boardRef.current;
    if (!el) return;
    const update = () => setViewportSize({ width: el.clientWidth, height: el.clientHeight });
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [boardRef]);

  const screenToWorld = useCallback(
    (clientX: number, clientY: number) => {
      const rect = boardRef.current?.getBoundingClientRect();
      if (!rect) return { x: 0, y: 0 };
      return {
        x: (clientX - rect.left - pan.x) / zoom,
        y: (clientY - rect.top - pan.y) / zoom,
      };
    },
    [boardRef, pan.x, pan.y, zoom]
  );

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput =
        target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);
      if (inInput) return;

      if (e.code === 'Space') {
        setSpacePressed(true);
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) onRedo();
        else onUndo();
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'c') {
        if (selectedIds.length > 0) {
          setClipboardNodes(nodes.filter((n) => selectedIds.includes(n.id)));
        }
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'v') {
        if (clipboardNodes.length > 0) {
          const now = new Date().toISOString();
          const pasted = clipboardNodes.map((n, idx) => ({
            ...n,
            id: `node-${Date.now()}-${idx}`,
            title: `${n.title} Copy`,
            x: n.x + 36,
            y: n.y + 36,
            zIndex: nodes.length + idx + 2,
            createdAt: now,
            updatedAt: now,
          }));
          onChangeNodes([...nodes, ...pasted], true);
          onSelectIds(pasted.map((p) => p.id));
        }
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'g') {
        e.preventDefault();
        if (selectedIds.length >= 2) {
          const gid = `grp-${Date.now()}`;
          onChangeNodes(
            nodes.map((n) => (selectedIds.includes(n.id) ? { ...n, groupId: gid } : n)),
            true
          );
        }
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        if (selectedIds.length > 0) {
          const sel = new Set(selectedIds);
          onChangeNodes(nodes.filter((n) => !sel.has(n.id)), true);
          onChangeEdges(edges.filter((edge) => !sel.has(edge.fromNodeId) && !sel.has(edge.toNodeId)));
          onSelectIds([]);
        }
      } else if (e.key.toLowerCase() === 'v') onChangeToolMode('select');
      else if (e.key.toLowerCase() === 'h') onChangeToolMode('hand');
      else if (e.key.toLowerCase() === 'f' && !(e.metaKey || e.ctrlKey)) onChangeToolMode('frame');
      else if (e.key.toLowerCase() === 'w') onChangeToolMode('wire');
      else if (e.key.toLowerCase() === 'a') onChangeToolMode('annotate');
      else if (e.key === '0' && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        onFitToScreen();
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') setSpacePressed(false);
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [
    clipboardNodes,
    edges,
    nodes,
    onChangeEdges,
    onChangeNodes,
    onChangeToolMode,
    onFitToScreen,
    onRedo,
    onSelectIds,
    onUndo,
    selectedIds,
  ]);

  // Wheel pan + Ctrl/Pinch smooth zoom
  const handleWheel = (e: React.WheelEvent) => {
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      const rect = boardRef.current?.getBoundingClientRect();
      if (!rect) return;
      const mouseX = e.clientX - rect.left;
      const mouseY = e.clientY - rect.top;
      const factor = e.deltaY < 0 ? 1.08 : 0.92;
      const nextZoom = Math.max(0.2, Math.min(2.6, zoom * factor));
      const worldX = (mouseX - pan.x) / zoom;
      const worldY = (mouseY - pan.y) / zoom;
      onChangeZoom(nextZoom);
      onChangePan({ x: mouseX - worldX * nextZoom, y: mouseY - worldY * nextZoom });
    } else {
      onChangePan({ x: pan.x - e.deltaX, y: pan.y - e.deltaY });
    }
  };

  // Virtualization: determine world viewport rectangle with generous buffer
  const visibleNodes = useMemo(() => {
    const buffer = 420;
    const minX = -pan.x / zoom - buffer;
    const minY = -pan.y / zoom - buffer;
    const maxX = (viewportSize.width - pan.x) / zoom + buffer;
    const maxY = (viewportSize.height - pan.y) / zoom + buffer;
    return nodes.filter(
      (n) =>
        n.x + n.width >= minX &&
        n.x <= maxX &&
        n.y + n.height >= minY &&
        n.y <= maxY
    );
  }, [nodes, pan.x, pan.y, viewportSize.height, viewportSize.width, zoom]);

  const sortedVisibleNodes = useMemo(() => {
    return [...visibleNodes].sort((a, b) => {
      if (a.kind === 'frame' && b.kind !== 'frame') return -1;
      if (b.kind === 'frame' && a.kind !== 'frame') return 1;
      return a.zIndex - b.zIndex;
    });
  }, [visibleNodes]);

  const handleBoardMouseDown = (e: React.MouseEvent) => {
    setContextMenu(null);
    const world = screenToWorld(e.clientX, e.clientY);

    if (e.button === 1 || spacePressed || toolMode === 'hand') {
      setDraggingState({
        mode: 'pan',
        startX: e.clientX,
        startY: e.clientY,
        origPan: { ...pan },
      });
      return;
    }

    if (toolMode === 'frame') {
      onAddNode('frame', world.x, world.y);
      onChangeToolMode('select');
      return;
    }

    onSelectIds([]);
    setDraggingState({
      mode: 'marquee',
      startX: e.clientX,
      startY: e.clientY,
      marqueeWorld: { x1: world.x, y1: world.y, x2: world.x, y2: world.y },
    });
  };

  const handleNodeMouseDown = (e: React.MouseEvent, node: StudioCanvasNode) => {
    e.stopPropagation();
    setContextMenu(null);
    if (toolMode === 'annotate' && selectedIds.includes(node.id)) {
      return;
    }

    if (toolMode === 'wire') {
      const world = screenToWorld(e.clientX, e.clientY);
      setDraggingState({
        mode: 'wire',
        startX: e.clientX,
        startY: e.clientY,
        wireFromId: node.id,
        wireCurrWorld: world,
      });
      return;
    }

    let nextSelected: string[];
    if (e.shiftKey) {
      nextSelected = selectedIds.includes(node.id)
        ? selectedIds.filter((id) => id !== node.id)
        : [...selectedIds, node.id];
    } else if (node.groupId) {
      nextSelected = nodes.filter((n) => n.groupId === node.groupId).map((n) => n.id);
    } else {
      nextSelected = selectedIds.includes(node.id) ? selectedIds : [node.id];
    }
    onSelectIds(nextSelected);

    if (node.locked) return;

    const origNodes = new Map<string, { x: number; y: number; width: number; height: number }>();
    for (const n of nodes) {
      if (nextSelected.includes(n.id)) {
        origNodes.set(n.id, { x: n.x, y: n.y, width: n.width, height: n.height });
      }
    }
    setDraggingState({
      mode: 'move_nodes',
      startX: e.clientX,
      startY: e.clientY,
      origNodes,
    });
  };

  const handleBoardMouseMove = (e: React.MouseEvent) => {
    const world = screenToWorld(e.clientX, e.clientY);
    onCursorMove?.(Math.round(world.x), Math.round(world.y));

    if (!draggingState) return;

    if (draggingState.mode === 'pan' && draggingState.origPan) {
      onChangePan({
        x: draggingState.origPan.x + (e.clientX - draggingState.startX),
        y: draggingState.origPan.y + (e.clientY - draggingState.startY),
      });
      return;
    }

    if (draggingState.mode === 'marquee' && draggingState.marqueeWorld) {
      setDraggingState({
        ...draggingState,
        marqueeWorld: { ...draggingState.marqueeWorld, x2: world.x, y2: world.y },
      });
      return;
    }

    if (draggingState.mode === 'wire') {
      setDraggingState({ ...draggingState, wireCurrWorld: world });
      return;
    }

    if (draggingState.mode === 'move_nodes' && draggingState.origNodes) {
      const dx = (e.clientX - draggingState.startX) / zoom;
      const dy = (e.clientY - draggingState.startY) / zoom;

      // Alignment snapping against unselected nodes (when enabled)
      let snapDx = dx;
      let snapDy = dy;
      let guideX: number | undefined;
      let guideY: number | undefined;

      if (studioSettings.snapToGrid) {
        const primaryEntry = Array.from(draggingState.origNodes.entries())[0];
        if (primaryEntry) {
          const [pId, pOrig] = primaryEntry;
          const proposedX = pOrig.x + dx;
          const proposedY = pOrig.y + dy;
          for (const other of nodes) {
            if (draggingState.origNodes.has(other.id) || other.id === pId) continue;
            if (Math.abs(proposedX - other.x) < 9) {
              snapDx = other.x - pOrig.x;
              guideX = other.x;
            }
            if (Math.abs(proposedY - other.y) < 9) {
              snapDy = other.y - pOrig.y;
              guideY = other.y;
            }
          }
        }
      }
      setSnapGuides({ x: guideX, y: guideY });

      onChangeNodes(
        nodes.map((n) => {
          const orig = draggingState.origNodes?.get(n.id);
          if (!orig) return n;
          return { ...n, x: Math.round(orig.x + snapDx), y: Math.round(orig.y + snapDy) };
        }),
        false
      );
      return;
    }

    if (draggingState.mode === 'resize_node' && draggingState.targetNodeId && draggingState.origNodes) {
      const orig = draggingState.origNodes.get(draggingState.targetNodeId);
      if (!orig) return;
      const dx = (e.clientX - draggingState.startX) / zoom;
      const dy = (e.clientY - draggingState.startY) / zoom;
      onChangeNodes(
        nodes.map((n) =>
          n.id === draggingState.targetNodeId
            ? {
                ...n,
                width: Math.max(180, Math.round(orig.width + dx)),
                height: Math.max(110, Math.round(orig.height + dy)),
              }
            : n
        ),
        false
      );
    }
  };

  const handleBoardMouseUp = (e: React.MouseEvent) => {
    if (!draggingState) return;
    if (draggingState.mode === 'marquee' && draggingState.marqueeWorld) {
      const { x1, y1, x2, y2 } = draggingState.marqueeWorld;
      const minX = Math.min(x1, x2);
      const maxX = Math.max(x1, x2);
      const minY = Math.min(y1, y2);
      const maxY = Math.max(y1, y2);
      if (maxX - minX > 8 || maxY - minY > 8) {
        const hits = nodes
          .filter(
            (n) => n.kind !== 'frame' && n.x + n.width >= minX && n.x <= maxX && n.y + n.height >= minY && n.y <= maxY
          )
          .map((n) => n.id);
        onSelectIds(hits);
      }
    } else if (draggingState.mode === 'wire' && draggingState.wireFromId) {
      const world = screenToWorld(e.clientX, e.clientY);
      const target = nodes.find(
        (n) =>
          n.id !== draggingState.wireFromId &&
          world.x >= n.x &&
          world.x <= n.x + n.width &&
          world.y >= n.y &&
          world.y <= n.y + n.height
      );
      if (target) {
        onChangeEdges([
          ...edges,
          { id: `edge-${Date.now()}`, fromNodeId: draggingState.wireFromId, toNodeId: target.id },
        ]);
      }
      onChangeToolMode('select');
    } else if (draggingState.mode === 'move_nodes' || draggingState.mode === 'resize_node') {
      // Commit final position snapshot to undo stack
      onChangeNodes([...nodes], true);
    }
    setSnapGuides({});
    setDraggingState(null);
  };

  const searchMatches = useMemo(() => {
    if (!searchTerm.trim()) return [];
    const q = searchTerm.toLowerCase();
    return nodes.filter((n) => n.title.toLowerCase().includes(q) || (n.content || '').toLowerCase().includes(q));
  }, [nodes, searchTerm]);

  const jumpToNode = (node: StudioCanvasNode) => {
    onSelectIds([node.id]);
    onChangePan({
      x: viewportSize.width / 2 - (node.x + node.width / 2) * zoom,
      y: viewportSize.height / 2 - (node.y + node.height / 2) * zoom,
    });
  };

  // Minimap bounds
  const minimapBounds = useMemo(() => {
    if (nodes.length === 0) return { minX: 0, minY: 0, width: 1000, height: 800 };
    const xs = nodes.map((n) => n.x);
    const ys = nodes.map((n) => n.y);
    const x2s = nodes.map((n) => n.x + n.width);
    const y2s = nodes.map((n) => n.y + n.height);
    const minX = Math.min(...xs) - 100;
    const minY = Math.min(...ys) - 100;
    return {
      minX,
      minY,
      width: Math.max(800, Math.max(...x2s) + 100 - minX),
      height: Math.max(600, Math.max(...y2s) + 100 - minY),
    };
  }, [nodes]);

  return (
    <div
      ref={boardRef}
      onWheel={handleWheel}
      onMouseDown={handleBoardMouseDown}
      onMouseMove={handleBoardMouseMove}
      onMouseUp={handleBoardMouseUp}
      onContextMenu={(e) => {
        e.preventDefault();
        const world = screenToWorld(e.clientX, e.clientY);
        const hit = [...nodes]
          .reverse()
          .find((n) => world.x >= n.x && world.x <= n.x + n.width && world.y >= n.y && world.y <= n.y + n.height);
        setContextMenu({ clientX: e.clientX, clientY: e.clientY, worldX: world.x, worldY: world.y, nodeId: hit?.id });
      }}
      className={`relative flex-1 overflow-hidden select-none ${
        spacePressed || toolMode === 'hand' ? 'cursor-grab active:cursor-grabbing' : 'cursor-default'
      } ${darkMode ? 'bg-[#0B0D0C]' : 'bg-[#F7F7F5]'}`}
      style={{
        backgroundImage:
          studioSettings.canvasPattern === 'clean'
            ? 'none'
            : studioSettings.canvasPattern === 'grid'
            ? darkMode
              ? 'linear-gradient(to right, rgba(255,255,255,0.05) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.05) 1px, transparent 1px)'
              : 'linear-gradient(to right, rgba(20,23,21,0.06) 1px, transparent 1px), linear-gradient(to bottom, rgba(20,23,21,0.06) 1px, transparent 1px)'
            : darkMode
            ? 'radial-gradient(rgba(255,255,255,0.085) 1px, transparent 1px)'
            : 'radial-gradient(rgba(20,23,21,0.12) 1px, transparent 1px)',
        backgroundSize: `${Math.max(12, 22 * zoom)}px ${Math.max(12, 22 * zoom)}px`,
        backgroundPosition: `${pan.x}px ${pan.y}px`,
      }}
    >
      {/* Floating Search Bar (Jotting Style) */}
      {searchOpen && (
        <div
          onMouseDown={(e) => e.stopPropagation()}
          className={`absolute top-3 left-1/2 -translate-x-1/2 z-30 flex items-center gap-2 rounded-xl border px-3.5 py-2 shadow-2xl backdrop-blur-md ${
            darkMode
              ? 'border-white/[0.1] bg-[#0a0b0f]/95 text-neutral-100'
              : 'border-slate-200/90 bg-white/95 text-slate-900'
          }`}
        >
          <Search className="w-3.5 h-3.5 text-neutral-400 shrink-0" />
          <input
            autoFocus
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') onCloseSearch();
              if (e.key === 'Enter' && searchMatches.length > 0) jumpToNode(searchMatches[0]);
            }}
            placeholder="Find frame, asset, document..."
            className="w-56 bg-transparent text-xs outline-none placeholder:text-neutral-400"
          />
          {searchTerm && (
            <span className="font-mono text-[10.5px] tabular-nums text-neutral-500">
              {searchMatches.length} hit{searchMatches.length === 1 ? '' : 's'}
            </span>
          )}
          {searchMatches.length > 0 && (
            <button
              type="button"
              onClick={() => jumpToNode(searchMatches[0])}
              className="rounded-lg bg-[#2E6F4E] hover:bg-[#24593E] px-2.5 py-1 text-[11px] font-medium text-white cursor-pointer"
            >
              Jump
            </button>
          )}
          <button
            type="button"
            onClick={onCloseSearch}
            title="Close (Esc)"
            className="rounded-md p-1 text-neutral-400 hover:text-current hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* World Coordinate Layer */}
      <div
        className="absolute top-0 left-0 origin-top-left"
        style={{
          transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`,
        }}
      >
        {/* Alignment Snap Guides */}
        {snapGuides.x !== undefined && (
          <div
            className="pointer-events-none absolute -top-[4000px] h-[8000px] w-px bg-[#2E6F4E]"
            style={{ left: snapGuides.x }}
          />
        )}
        {snapGuides.y !== undefined && (
          <div
            className="pointer-events-none absolute -left-[4000px] w-[8000px] h-px bg-[#2E6F4E]"
            style={{ top: snapGuides.y }}
          />
        )}

        {/* SVG Wire Connections */}
        <svg className="pointer-events-none absolute top-0 left-0 overflow-visible" width="1" height="1">
          {studioSettings.showWires && edges.map((edge) => {
            const from = nodes.find((n) => n.id === edge.fromNodeId);
            const to = nodes.find((n) => n.id === edge.toNodeId);
            if (!from || !to) return null;
            const x1 = from.x + from.width;
            const y1 = from.y + from.height / 2;
            const x2 = to.x;
            const y2 = to.y + to.height / 2;
            const cx = (x1 + x2) / 2;
            return (
              <g key={edge.id}>
                <path
                  d={`M ${x1} ${y1} C ${cx} ${y1}, ${cx} ${y2}, ${x2} ${y2}`}
                  fill="none"
                  stroke={darkMode ? 'rgba(255,255,255,0.22)' : 'rgba(20,23,21,0.24)'}
                  strokeWidth={2}
                />
                {edge.label && (
                  <text
                    x={cx}
                    y={(y1 + y2) / 2 - 6}
                    textAnchor="middle"
                    fontSize={11}
                    fill={darkMode ? '#9ca3af' : '#525252'}
                  >
                    {edge.label}
                  </text>
                )}
              </g>
            );
          })}
          {draggingState?.mode === 'wire' && draggingState.wireFromId && draggingState.wireCurrWorld && (() => {
            const from = nodes.find((n) => n.id === draggingState.wireFromId);
            if (!from) return null;
            return (
              <line
                x1={from.x + from.width}
                y1={from.y + from.height / 2}
                x2={draggingState.wireCurrWorld.x}
                y2={draggingState.wireCurrWorld.y}
                stroke="#2E6F4E"
                strokeWidth={2}
                strokeDasharray="5 3"
              />
            );
          })()}
        </svg>

        {/* Marquee Box */}
        {draggingState?.mode === 'marquee' && draggingState.marqueeWorld && (
          <div
            className="pointer-events-none absolute border border-[#2E6F4E] bg-[#2E6F4E]/10"
            style={{
              left: Math.min(draggingState.marqueeWorld.x1, draggingState.marqueeWorld.x2),
              top: Math.min(draggingState.marqueeWorld.y1, draggingState.marqueeWorld.y2),
              width: Math.abs(draggingState.marqueeWorld.x2 - draggingState.marqueeWorld.x1),
              height: Math.abs(draggingState.marqueeWorld.y2 - draggingState.marqueeWorld.y1),
            }}
          />
        )}

        {/* Virtualized Canvas Nodes */}
        {sortedVisibleNodes.map((node) => {
          const isSelected = selectedIds.includes(node.id);
          const isFrame = node.kind === 'frame';

          if (isFrame) {
            return (
              <div
                key={node.id}
                data-labs-frame={node.id}
                onMouseDown={(e) => handleNodeMouseDown(e, node)}
                style={{
                  left: node.x,
                  top: node.y,
                  width: node.width,
                  height: node.height,
                  zIndex: node.zIndex,
                }}
                className={`absolute rounded-2xl border transition-[transform,box-shadow,border-color] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] ${
                  isSelected
                    ? 'border-[#2E6F4E] ring-1 ring-[#2E6F4E]/45 shadow-[0_12px_36px_-14px_rgba(46,111,78,0.24)]'
                    : darkMode
                    ? 'border-white/[0.08] bg-white/[0.015] hover:border-white/15'
                    : 'border-black/[0.07] bg-black/[0.015] hover:border-black/15'
                }`}
              >
                <div
                  className={`inline-block -translate-y-6 px-1 text-[11px] font-medium tracking-tight ${
                    isSelected
                      ? 'text-[#2E6F4E] dark:text-emerald-400'
                      : darkMode
                      ? 'text-neutral-400'
                      : 'text-neutral-500'
                  }`}
                >
                  {node.title}
                </div>
                <div
                  onMouseDown={(e) => {
                    e.stopPropagation();
                    const orig = new Map([[node.id, { x: node.x, y: node.y, width: node.width, height: node.height }]]);
                    setDraggingState({
                      mode: 'resize_node',
                      targetNodeId: node.id,
                      startX: e.clientX,
                      startY: e.clientY,
                      origNodes: orig,
                    });
                  }}
                  className="absolute right-1.5 bottom-1.5 h-3 w-3 cursor-nwse-resize rounded-sm opacity-0 hover:opacity-80 bg-[#2E6F4E]"
                />
              </div>
            );
          }

          const isInlineEditable =
            node.kind === 'document' ||
            node.kind === 'code' ||
            node.kind === 'note' ||
            node.kind === 'html' ||
            node.kind === 'artboard';
          const isEditingThis = editingNodeId === node.id;

          return (
            <div
              key={node.id}
              data-labs-node={node.id}
              onMouseDown={(e) => {
                if (isEditingThis) {
                  e.stopPropagation();
                  return;
                }
                handleNodeMouseDown(e, node);
              }}
              onDoubleClick={() => {
                if (isInlineEditable) startInlineEdit(node);
                else onInspectNode(node);
              }}
              style={{
                left: node.x,
                top: node.y,
                width: node.width,
                height: node.height,
                zIndex: node.zIndex,
              }}
              className={`group absolute flex flex-col overflow-hidden rounded-2xl border will-change-transform ${
                draggingState
                  ? 'transition-none'
                  : 'transition-[transform,box-shadow,border-color] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)]'
              } ${
                darkMode ? 'bg-[#141716] text-neutral-100' : 'bg-white text-[#141715]'
              } ${
                isSelected || isEditingThis
                  ? 'border-[#2E6F4E] ring-2 ring-[#2E6F4E]/35 shadow-[0_20px_48px_-14px_rgba(46,111,78,0.28)] scale-[1.01] hover:scale-[1.018]'
                  : darkMode
                  ? 'border-white/[0.08] shadow-[0_8px_24px_-12px_rgba(0,0,0,0.65)] hover:border-white/20 hover:scale-[1.006]'
                  : 'border-black/[0.08] shadow-[0_6px_20px_-10px_rgba(20,23,21,0.12)] hover:border-black/20 hover:scale-[1.006]'
              }`}
            >
              {/* Minimal Hairline Node Header */}
              <div
                className={`flex h-8 shrink-0 items-center justify-between gap-2 border-b px-3 text-[11px] ${
                  darkMode ? 'border-white/[0.06]' : 'border-black/[0.05]'
                }`}
              >
                {isEditingThis ? (
                  <input
                    value={draftTitle}
                    onMouseDown={(e) => e.stopPropagation()}
                    onChange={(e) => setDraftTitle(e.target.value)}
                    className={`min-w-0 flex-1 rounded border px-1.5 py-0.5 text-[11px] font-medium outline-none ${
                      darkMode ? 'border-white/20 bg-black/40 text-white' : 'border-black/20 bg-white text-[#141715]'
                    }`}
                  />
                ) : (
                  <span className="font-medium tracking-tight truncate">{node.title}</span>
                )}
                <div className="flex shrink-0 items-center gap-1">
                  {isEditingThis ? (
                    <>
                      <button
                        type="button"
                        onMouseDown={(e) => e.stopPropagation()}
                        onClick={() => commitInlineEdit(node.id)}
                        title="Save changes | Cmd/Ctrl+Enter"
                        className="rounded bg-[#2E6F4E] p-1 text-white hover:bg-[#24593E]"
                      >
                        <Check className="w-2.5 h-2.5" />
                      </button>
                      <button
                        type="button"
                        onMouseDown={(e) => e.stopPropagation()}
                        onClick={() => setEditingNodeId(null)}
                        title="Cancel (Esc)"
                        className="rounded p-1 hover:bg-black/10 dark:hover:bg-white/10"
                      >
                        <X className="w-2.5 h-2.5" />
                      </button>
                    </>
                  ) : (
                    <>
                      {isInlineEditable && (
                        <button
                          type="button"
                          onMouseDown={(e) => e.stopPropagation()}
                          onClick={() => startInlineEdit(node)}
                          title="Edit inline"
                          className="rounded p-1 opacity-0 group-hover:opacity-100 hover:bg-black/10 dark:hover:bg-white/10 transition-opacity"
                        >
                          <Pencil className="w-2.5 h-2.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onMouseDown={(e) => e.stopPropagation()}
                        onClick={() => void downloadCanvasNodeAsset(node)}
                        title="Download asset"
                        className="rounded p-1 opacity-0 group-hover:opacity-100 hover:bg-black/10 dark:hover:bg-white/10 transition-opacity"
                      >
                        <Download className="w-2.5 h-2.5" />
                      </button>
                      {onSyncNodeToApp && (
                        <button
                          type="button"
                          onMouseDown={(e) => e.stopPropagation()}
                          onClick={() =>
                            void onSyncNodeToApp(node, node.kind === 'code' ? 'execute' : 'sync')
                          }
                          disabled={syncingNodeIds.includes(node.id)}
                          title={
                            node.liveAppConnection?.lastSummary ||
                            `Connect & sync ${node.title} with ${node.sourceApplication || 'Realtime App'}`
                          }
                          className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 font-mono text-[10px] transition-colors cursor-pointer ${
                            node.liveAppConnection?.status === 'synced'
                              ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                              : wsConnected
                              ? darkMode
                                ? 'border-white/10 bg-white/[0.04] text-neutral-300 hover:border-emerald-400/40 hover:text-emerald-300'
                                : 'border-black/10 bg-black/[0.03] text-neutral-700 hover:border-emerald-600/40 hover:text-emerald-700'
                              : darkMode
                              ? 'border-white/10 text-neutral-400 hover:bg-white/10'
                              : 'border-black/10 text-neutral-500 hover:bg-black/5'
                          }`}
                        >
                          {syncingNodeIds.includes(node.id) ? (
                            <RefreshCw className="w-2.5 h-2.5 animate-spin text-emerald-500" />
                          ) : node.kind === 'code' ? (
                            <Play className="w-2 h-2 fill-current text-emerald-500" />
                          ) : (
                            <span
                              className={`h-1.5 w-1.5 rounded-full ${
                                node.liveAppConnection?.status === 'synced'
                                  ? 'bg-emerald-500'
                                  : wsConnected
                                  ? 'bg-emerald-400/80'
                                  : 'bg-amber-400'
                              }`}
                            />
                          )}
                          <span>{node.sourceApplication || node.kind}</span>
                        </button>
                      )}
                      {!onSyncNodeToApp && (
                        <span className="font-mono text-[10px] text-neutral-400">
                          {node.sourceApplication || node.kind}
                          {node.groupId ? ' · grp' : ''}
                        </span>
                      )}
                    </>
                  )}
                </div>
              </div>

              {/* Node Content Body */}
              <div className="relative flex-1 overflow-hidden p-2.5 text-xs">
                {(node.kind === 'image' || node.kind === 'svg') && (node.mediaUrl || node.thumbnailUrl) && (
                  <img
                    src={node.mediaUrl || node.thumbnailUrl}
                    alt={node.title}
                    loading="lazy"
                    className={`h-full w-full rounded-lg pointer-events-none ${
                      node.kind === 'svg' ? 'object-contain' : 'object-cover'
                    }`}
                  />
                )}

                {node.kind === 'video' && node.mediaUrl && (
                  <video
                    src={node.mediaUrl}
                    controls
                    title={node.title || 'Canvas video node'}
                    aria-label={node.title || 'Canvas video node'}
                    className="h-full w-full rounded object-cover"
                  >
                    Your browser does not support embedded video playback.
                  </video>
                )}

                {node.kind === 'audio' && node.mediaUrl && (
                  <div className="flex h-full items-center justify-center px-2">
                    <audio src={node.mediaUrl} controls className="w-full" />
                  </div>
                )}

                {node.kind === 'model3d' && (
                  <Artifact3dViewer
                    title={node.title}
                    modelUrl={node.mediaUrl}
                    specJson={node.content}
                    height={Math.max(150, node.height - 48)}
                  />
                )}

                {node.kind === 'artboard' && node.artboard && (
                  isEditingThis && draftArtboard ? (
                    <div
                      onMouseDown={(e) => e.stopPropagation()}
                      className="flex h-full w-full flex-col gap-1.5 overflow-auto rounded-lg p-2 text-[11px]"
                      style={{ background: draftArtboard.gradient }}
                    >
                      <input
                        value={draftArtboard.eyebrow}
                        onChange={(e) => setDraftArtboard({ ...draftArtboard, eyebrow: e.target.value })}
                        placeholder="Eyebrow"
                        className="rounded bg-black/35 px-2 py-0.5 font-mono text-[10px] text-white outline-none"
                      />
                      <input
                        value={draftArtboard.headline}
                        onChange={(e) => setDraftArtboard({ ...draftArtboard, headline: e.target.value })}
                        placeholder="Headline"
                        className="rounded bg-black/35 px-2 py-1 text-xs font-semibold text-white outline-none"
                      />
                      <textarea
                        value={draftArtboard.subcopy}
                        onChange={(e) => setDraftArtboard({ ...draftArtboard, subcopy: e.target.value })}
                        rows={2}
                        placeholder="Subcopy"
                        className="resize-none rounded bg-black/35 px-2 py-1 text-[11px] text-white outline-none"
                      />
                      <div className="flex items-center gap-1.5">
                        <input
                          value={draftArtboard.cta}
                          onChange={(e) => setDraftArtboard({ ...draftArtboard, cta: e.target.value })}
                          placeholder="CTA"
                          className="flex-1 rounded bg-black/35 px-2 py-0.5 text-[10.5px] text-white outline-none"
                        />
                        {[
                          'linear-gradient(135deg, #161917 0%, #2B4236 100%)',
                          'linear-gradient(135deg, #0F172A 0%, #1E3A5F 100%)',
                          'linear-gradient(135deg, #271C19 0%, #6A3B2B 100%)',
                        ].map((grad) => (
                          <button
                            key={grad}
                            type="button"
                            onClick={() => setDraftArtboard({ ...draftArtboard, gradient: grad })}
                            className="h-4 w-4 rounded-full border border-white/50"
                            style={{ background: grad }}
                            title="Switch gradient"
                          />
                        ))}
                      </div>
                    </div>
                  ) : (
                    <div
                      className="flex h-full w-full flex-col justify-between rounded-lg p-3.5 text-white"
                      style={{ background: node.artboard.gradient }}
                    >
                      <div className="font-mono text-[9px] tracking-widest opacity-70">{node.artboard.eyebrow}</div>
                      <div>
                        <div className="text-sm font-semibold leading-tight">{node.artboard.headline}</div>
                        <div className="mt-1 text-[11px] opacity-80 line-clamp-2">{node.artboard.subcopy}</div>
                      </div>
                      <div className="text-[10px] font-medium underline underline-offset-4">{node.artboard.cta}</div>
                    </div>
                  )
                )}

                {node.kind === 'sheet' && Array.isArray(node.sheetData) && (
                  <div className="h-full overflow-auto rounded border border-black/10 dark:border-white/10">
                    <table className="w-full border-collapse text-left text-[10.5px]">
                      <tbody>
                        {node.sheetData.map((row, rIdx) => (
                          <tr
                            key={rIdx}
                            className={
                              rIdx === 0
                                ? 'bg-black/5 dark:bg-white/5 font-semibold'
                                : 'border-t border-black/5 dark:border-white/5'
                            }
                          >
                            {row.map((cell, cIdx) => (
                              <td key={cIdx} className="px-2 py-1 truncate max-w-[140px]">
                                {cell}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {(node.kind === 'document' || node.kind === 'code' || node.kind === 'note' || node.kind === 'html') && (
                  isEditingThis ? (
                    <textarea
                      autoFocus
                      value={draftBody}
                      onMouseDown={(e) => e.stopPropagation()}
                      onChange={(e) => setDraftBody(e.target.value)}
                      onKeyDown={(e) => {
                        if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                          e.preventDefault();
                          commitInlineEdit(node.id);
                        } else if (e.key === 'Escape') {
                          setEditingNodeId(null);
                        }
                      }}
                      className={`h-full w-full resize-none rounded border p-2 text-[11px] leading-relaxed outline-none ${
                        node.kind === 'code'
                          ? darkMode
                            ? 'border-[#2E6F4E] font-mono bg-black/45 text-neutral-100'
                            : 'border-[#2E6F4E] font-mono bg-neutral-50 text-[#141715]'
                          : darkMode
                          ? 'border-[#2E6F4E] font-sans bg-black/35 text-neutral-100'
                          : 'border-[#2E6F4E] font-sans bg-white text-[#141715]'
                      }`}
                    />
                  ) : (
                    <pre
                      className={`h-full overflow-auto whitespace-pre-wrap rounded p-2 text-[11px] leading-relaxed ${
                        node.kind === 'code'
                          ? darkMode
                            ? 'font-mono bg-black/35 text-neutral-200'
                            : 'font-mono bg-black/[0.03]'
                          : darkMode
                          ? 'font-sans text-neutral-200'
                          : 'font-sans'
                      }`}
                    >
                      {node.content || node.noteText || 'Double-click to inspect or edit.'}
                    </pre>
                  )
                )}

                {node.kind === 'generative_ui' && node.generativeUiSpec && (
                  <div className="h-full overflow-auto">
                    <GenerativeUiRenderer spec={node.generativeUiSpec} darkMode={darkMode} />
                  </div>
                )}

                {node.liveAppConnection && (
                  <button
                    type="button"
                    onMouseDown={(e) => e.stopPropagation()}
                    onClick={() => onOpenAppsModal?.()}
                    title={node.liveAppConnection.channel}
                    className={`mt-1.5 flex w-full items-center justify-between gap-2 rounded-md border px-2 py-1 text-left font-mono text-[10px] transition-colors cursor-pointer ${
                      darkMode
                        ? 'border-emerald-500/25 bg-emerald-950/35 text-emerald-300 hover:bg-emerald-950/55'
                        : 'border-emerald-600/20 bg-emerald-50/90 text-emerald-800 hover:bg-emerald-100/80'
                    }`}
                  >
                    <span className="truncate">
                      {node.liveAppConnection.lastOutput || node.liveAppConnection.lastSummary}
                    </span>
                    <span className="shrink-0 opacity-75">
                      {node.liveAppConnection.transport === 'local_bridge'
                        ? 'Bridge'
                        : node.liveAppConnection.transport === 'sandbox'
                        ? 'Py3 Live'
                        : 'WS Live'}
                    </span>
                  </button>
                )}

                {/* Visual Annotation Overlay */}
                <VisualAnnotationLayer
                  nodeId={node.id}
                  artifactId={node.artifactId}
                  annotations={node.annotations || []}
                  active={toolMode === 'annotate' && isSelected}
                  onAddAnnotation={(ann: VisualAnnotation) => {
                    onChangeNodes(
                      nodes.map((n) =>
                        n.id === node.id ? { ...n, annotations: [...(n.annotations || []), ann] } : n
                      ),
                      true
                    );
                  }}
                  onDeleteAnnotation={(annId) => {
                    onChangeNodes(
                      nodes.map((n) =>
                        n.id === node.id
                          ? { ...n, annotations: (n.annotations || []).filter((a) => a.id !== annId) }
                          : n
                      ),
                      true
                    );
                  }}
                  onSendAnnotationToAssistant={onSendAnnotationToAssistant}
                />
              </div>

              {/* Resize Handle */}
              <div
                onMouseDown={(e) => {
                  e.stopPropagation();
                  const orig = new Map([[node.id, { x: node.x, y: node.y, width: node.width, height: node.height }]]);
                  setDraggingState({
                    mode: 'resize_node',
                    targetNodeId: node.id,
                    startX: e.clientX,
                    startY: e.clientY,
                    origNodes: orig,
                  });
                }}
                className="absolute right-0.5 bottom-0.5 h-3 w-3 cursor-nwse-resize opacity-0 group-hover:opacity-70"
                style={{
                  background: 'linear-gradient(135deg, transparent 50%, #2E6F4E 50%)',
                }}
              />
            </div>
          );
        })}

        {/* Remote Collaborator Cursors */}
        {peers
          .filter((p) => p.cursor)
          .map((p) => (
            <div
              key={p.id}
              className="pointer-events-none absolute z-50 transition-transform duration-75"
              style={{ left: p.cursor!.x, top: p.cursor!.y }}
            >
              <div className="h-3 w-3 rotate-45 rounded-tl-full" style={{ backgroundColor: p.color }} />
              <span
                className="mt-1 inline-block rounded px-1.5 py-0.5 text-[10px] font-medium text-white shadow"
                style={{ backgroundColor: p.color }}
              >
                {p.userName}
              </span>
            </div>
          ))}

        {/* Visual Agent Cursor during active multi-app runs */}
        {agentCursor && (
          <div
            className="pointer-events-none absolute z-50 transition-all duration-300"
            style={{ left: agentCursor.x, top: agentCursor.y }}
          >
            <div className="flex items-center gap-1 rounded-md border border-emerald-500/40 bg-[#141715] px-2 py-1 text-[10px] font-medium text-emerald-300 shadow-lg">
              <Sparkles className="w-3 h-3" />
              {agentCursor.label}
            </div>
          </div>
        )}
      </div>

      {/* Empty Canvas Showcase CTA */}
      {nodes.length === 0 && (
        <div
          onMouseDown={(e) => e.stopPropagation()}
          className="pointer-events-auto absolute inset-0 z-10 flex items-center justify-center p-6"
        >
          <div
            className={`max-w-md w-full rounded-2xl border p-6 text-center shadow-lg backdrop-blur-md space-y-4 ${
              darkMode ? 'border-white/10 bg-[#141716]/90 text-neutral-100' : 'border-black/10 bg-white/92 text-[#141715]'
            }`}
          >
            <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-xl bg-[#2E6F4E]/12 text-[#2E6F4E]">
              <LayoutGrid className="w-5 h-5" />
            </div>
            <div className="space-y-1">
              <h3 className="text-sm font-semibold tracking-tight">Blank Spatial Canvas</h3>
              <p className={`text-xs leading-relaxed ${darkMode ? 'text-neutral-400' : 'text-neutral-500'}`}>
                Add a document or note below. Use the wire tool to connect text sources to a document.
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2">
              {onLoadShowcase && (
                <button
                  type="button"
                  onClick={onLoadShowcase}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#2E6F4E] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#24593E] transition-colors"
                >
                  <Sparkles className="w-3.5 h-3.5" /> Load example data
                </button>
              )}
              <button
                type="button"
                onClick={() => onAddNode('document')}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium ${
                  darkMode ? 'border-white/12 hover:bg-white/5' : 'border-black/12 hover:bg-black/5'
                }`}
              >
                <Box className="w-3.5 h-3.5" /> Add document
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Bottom Floating Quick-Add Tool Showcase Dock */}
      <div
        onMouseDown={(e) => e.stopPropagation()}
        className={`absolute bottom-3 left-1/2 -translate-x-1/2 z-20 flex items-center gap-0.5 rounded-xl border px-1.5 py-1 shadow-[0_10px_30px_-10px_rgba(0,0,0,0.22)] backdrop-blur-md overflow-x-auto max-w-[92vw] ${
          darkMode ? 'border-white/10 bg-[#141816]/88 text-neutral-200' : 'border-black/10 bg-white/88 text-[#141715]'
        }`}
      >
        {(
          [
            { kind: 'document', label: 'Doc', tip: 'Add Markdown Brief | Double-click card to edit', icon: FileText },
            { kind: 'artboard', label: 'Artboard', tip: 'Add 16:9 Artboard | Edit headline & gradient live', icon: ImageIcon },
            { kind: 'model3d', label: '3D Rig', tip: 'Add Interactive 3D Viewport | Orbit, wireframe & turntable', icon: Box },
            { kind: 'svg', label: 'Vector', tip: 'Add SVG Vector Emblem | Scalable brand mark', icon: Shapes },
            { kind: 'code', label: 'Code', tip: 'Add Shader / Script | Python, GLSL, or JSON', icon: Code2 },
            { kind: 'sheet', label: 'Sheet', tip: 'Add Deliverable Matrix | Exportable CSV table', icon: Table2 },
            { kind: 'note', label: 'Note', tip: 'Add Studio Note | Art direction & review feedback', icon: StickyNote },
            { kind: 'frame', label: 'Frame', tip: 'Add Spatial Frame | Organize grouped nodes', icon: FolderPlus },
          ] as const
        ).filter(item=>!localTextOnly||!['model3d','artboard'].includes(item.kind)).map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.kind}
              type="button"
              onClick={() => onAddNode(item.kind)}
              title={item.tip}
              className="whitespace-nowrap shrink-0 rounded-lg px-2.5 py-1.5 text-[11px] font-medium hover:bg-black/[0.05] dark:hover:bg-white/[0.08] inline-flex items-center gap-1.5 transition-colors"
            >
              <Icon className="w-3.5 h-3.5 opacity-75" />
              <span>{item.label}</span>
            </button>
          );
        })}

        {onLoadShowcase && (
          <>
            <div className={`mx-1 h-4 w-px shrink-0 ${darkMode ? 'bg-white/12' : 'bg-black/10'}`} />
            <button
              type="button"
              onClick={onLoadShowcase}
              title="Load Full Showcase | Pre-populate all tools and interconnected previews"
              className="whitespace-nowrap shrink-0 rounded-lg px-2.5 py-1.5 text-[11px] font-medium text-[#2E6F4E] dark:text-emerald-400 hover:bg-[#2E6F4E]/10 inline-flex items-center gap-1.5 transition-colors"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Load example</span>
            </button>
          </>
        )}
      </div>

      {/* Minimap (Bottom Right) */}
      {studioSettings.showMinimap && (
        <div
          onMouseDown={(e) => e.stopPropagation()}
          className={`hidden sm:block absolute right-3 bottom-3 z-20 h-24 w-36 overflow-hidden rounded-xl border p-1.5 backdrop-blur-md ${
            darkMode ? 'border-white/10 bg-[#141716]/85' : 'border-black/10 bg-white/85'
          }`}
        >
          <div className="relative h-full w-full">
            {nodes.map((n) => {
              const left = ((n.x - minimapBounds.minX) / minimapBounds.width) * 100;
              const top = ((n.y - minimapBounds.minY) / minimapBounds.height) * 100;
              const w = Math.max(4, (n.width / minimapBounds.width) * 100);
              const h = Math.max(4, (n.height / minimapBounds.height) * 100);
              return (
                <div
                  key={n.id}
                  style={{ left: `${left}%`, top: `${top}%`, width: `${w}%`, height: `${h}%` }}
                  className={`absolute rounded-[1px] ${
                    selectedIds.includes(n.id)
                      ? 'bg-[#2E6F4E]'
                      : n.kind === 'frame'
                      ? 'border border-neutral-400/50'
                      : darkMode
                      ? 'bg-neutral-500/60'
                      : 'bg-neutral-400/70'
                  }`}
                />
              );
            })}
          </div>
        </div>
      )}

      {/* Right-click Context Menu (Jotting Style) */}
      {contextMenu && (
        <div
          onMouseDown={(e) => e.stopPropagation()}
          style={{ left: contextMenu.clientX, top: contextMenu.clientY }}
          className={`fixed z-50 w-52 rounded-xl border py-1.5 text-xs shadow-2xl backdrop-blur-md ${
            darkMode
              ? 'border-white/[0.1] bg-[#0a0b0f]/95 text-neutral-100'
              : 'border-slate-200/90 bg-white/95 text-slate-900'
          }`}
        >
          <button
            type="button"
            onClick={() => {
              onAddNode('note', contextMenu.worldX, contextMenu.worldY);
              setContextMenu(null);
            }}
            className="flex w-full items-center gap-2 px-3 py-1.5 hover:bg-black/5 dark:hover:bg-white/5"
          >
            <Plus className="w-3.5 h-3.5" /> Add Note Here
          </button>
          <button
            type="button"
            onClick={() => {
              onAddNode('frame', contextMenu.worldX, contextMenu.worldY);
              setContextMenu(null);
            }}
            className="flex w-full items-center gap-2 px-3 py-1.5 hover:bg-black/5 dark:hover:bg-white/5"
          >
            <Layers className="w-3.5 h-3.5" /> Add Frame Here
          </button>
          {selectedIds.length >= 2 && (
            <button
              type="button"
              onClick={() => {
                const gid = `grp-${Date.now()}`;
                onChangeNodes(
                  nodes.map((n) => (selectedIds.includes(n.id) ? { ...n, groupId: gid } : n)),
                  true
                );
                setContextMenu(null);
              }}
              className="flex w-full items-center gap-2 px-3 py-1.5 hover:bg-black/5 dark:hover:bg-white/5"
            >
              <Group className="w-3.5 h-3.5" /> Group Selected
            </button>
          )}
          {selectedIds.some((id) => nodes.find((n) => n.id === id)?.groupId) && (
            <button
              type="button"
              onClick={() => {
                onChangeNodes(
                  nodes.map((n) => (selectedIds.includes(n.id) ? { ...n, groupId: null } : n)),
                  true
                );
                setContextMenu(null);
              }}
              className="flex w-full items-center gap-2 px-3 py-1.5 hover:bg-black/5 dark:hover:bg-white/5"
            >
              <Ungroup className="w-3.5 h-3.5" /> Ungroup
            </button>
          )}
          {contextMenu.nodeId && (
            <>
              <div className="my-1 h-px bg-black/10 dark:bg-white/10" />
              <button
                type="button"
                onClick={() => {
                  const n = nodes.find((item) => item.id === contextMenu.nodeId);
                  if (n) onInspectNode(n);
                  setContextMenu(null);
                }}
                className="flex w-full items-center gap-2 px-3 py-1.5 hover:bg-black/5 dark:hover:bg-white/5"
              >
                <Copy className="w-3.5 h-3.5" /> Inspect &amp; Version History
              </button>
              <button
                type="button"
                onClick={() => {
                  const n = nodes.find((item) => item.id === contextMenu.nodeId);
                  if (n) void downloadCanvasNodeAsset(n);
                  setContextMenu(null);
                }}
                className="flex w-full items-center gap-2 px-3 py-1.5 hover:bg-black/5 dark:hover:bg-white/5"
              >
                <Download className="w-3.5 h-3.5" /> Download Asset
              </button>
              <button
                type="button"
                onClick={() => {
                  onChangeNodes(
                    nodes.filter((item) => item.id !== contextMenu.nodeId),
                    true
                  );
                  setContextMenu(null);
                }}
                className="flex w-full items-center gap-2 px-3 py-1.5 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30"
              >
                <Trash2 className="w-3.5 h-3.5" /> Delete Node
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
};
