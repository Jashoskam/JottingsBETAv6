import React, { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import { getSupabaseAuthHeaders } from '../lib/supabase';
import {
  Palette,
  Type,
  Plus,
  Trash2,
  Sparkles,
  Maximize2,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  FilePlus,
  Bold,
  AlignLeft,
  AlignCenter,
  AlignRight,
  Link as LinkIcon,
  Image as ImageIcon,
  Paperclip,
  ChevronDown,
  Workflow,
  Network,
  Fish,
  Scale,
  Move,
  Layers,
  Square,
  Circle,
  X,
  ExternalLink,
  Edit2
} from 'lucide-react';
import { MindMapNode } from '../types';
import { FloatingFormattingToolbar } from './FloatingFormattingToolbar';
import { ConnectorToolbar } from './ConnectorToolbar';
import { MindmapThemePanel, MapDensity, MapStyle } from './MindmapThemePanel';
import { detectSelectionState, applySelectionFormat } from '../lib/textFormatter';
import {
  saveMindmapToNotebook,
  fetchNotebookMindmaps,
  resolveSyncUserId,
} from '../lib/supabase';
import { enqueueOfflineAction } from '../utils/offlineStorage';
import { useAppTheme } from '../context/ThemeContext';

interface InteractiveMindmapProps {
  initialData?: MindMapNode;
  readOnly?: boolean;
  onSave?: (data: MindMapNode) => void;
  onAddToDocument?: (data: MindMapNode) => void;
  height?: string;
  documentTitle?: string;
  notebookId?: string;
  userId?: string;
  initialFileName?: string;
  onFileNameChange?: (name: string) => void;
  mindmapFiles?: { id: string; name: string; mindmapData?: any }[];
  activeMindmapFileId?: string;
  onSelectMindmapFile?: (id: string) => void;
  onCreateNewMindmapFile?: () => void;
  disableRemoteSync?: boolean;
}

export type DiagramLayoutMode = 'mindmap' | 'orgChart' | 'fishbone' | 'argument';

// Color Presets
const COLOR_PRESETS = [
  { label: 'Dark Dark', bg: 'bg-[#25272c]', border: 'border-neutral-700', text: 'text-white' },
  { label: 'Indigo Purple', bg: 'bg-indigo-950/80', border: 'border-indigo-500', text: 'text-indigo-100' },
  { label: 'Cyan Blue', bg: 'bg-cyan-950/80', border: 'border-cyan-500', text: 'text-cyan-100' },
  { label: 'Emerald Green', bg: 'bg-emerald-950/80', border: 'border-emerald-500', text: 'text-emerald-100' },
  { label: 'Amber Orange', bg: 'bg-amber-950/80', border: 'border-amber-500', text: 'text-amber-100' },
  { label: 'Rose Pink', bg: 'bg-rose-950/80', border: 'border-rose-500', text: 'text-rose-100' },
];

const DEFAULT_ROOT_NODE: MindMapNode = {
  id: 'root-1',
  text: 'Main Concept',
  bgColor: 'bg-[#25272c]',
  children: [
    {
      id: 'node-1',
      text: 'Tasks & Operations',
      children: [
        { id: 'node-1-1', text: 'Subtask Alpha' },
        { id: 'node-1-2', text: 'Subtask Beta' },
      ],
    },
    {
      id: 'node-2',
      text: 'Key Insights',
      children: [
        { id: 'node-2-1', text: 'Research findings' },
      ],
    },
  ],
};

interface PositionedNode {
  node: MindMapNode;
  x: number;
  y: number;
  width: number;
  height: number;
  parentId?: string;
  parentX?: number;
  parentY?: number;
  parentWidth?: number;
  parentHeight?: number;
}

export const InteractiveMindmap: React.FC<InteractiveMindmapProps> = ({
  initialData,
  readOnly = false,
  onSave,
  onAddToDocument,
  height = '520px',
  documentTitle = 'Jotting Mindmap',
  notebookId,
  userId,
  initialFileName,
  onFileNameChange,
  mindmapFiles = [],
  activeMindmapFileId,
  onSelectMindmapFile,
  onCreateNewMindmapFile,
  disableRemoteSync = false,
}) => {
  const effectiveUserId = resolveSyncUserId(userId);
  const [tree, setTree] = useState<MindMapNode>(() => {
    if (initialData) return initialData;
    return {
      ...DEFAULT_ROOT_NODE,
      text: documentTitle || 'Main Concept',
    };
  });

  const [fileName, setFileName] = useState<string>(
    initialFileName || (documentTitle ? `${documentTitle} Mind Map` : 'My First NEW Mind Map')
  );
  const [isThemePanelOpen, setIsThemePanelOpen] = useState<boolean>(false);
  const [mapDensity, setMapDensity] = useState<MapDensity>('comfortable');
  const [mapStyle, setMapStyle] = useState<MapStyle>('bubbles');
  const [fontFamily, setFontFamily] = useState<string>('Plus Jakarta Sans');
  const [saveStatus, setSaveStatus] = useState<'saved' | 'saving' | 'idle'>('saved');

  // Mode and View Options
  const [isReadingMode, setIsReadingMode] = useState<boolean>(readOnly || false);
  const [showGrid, setShowGrid] = useState<boolean>(true);
  const [showComments, setShowComments] = useState<boolean>(true);
  const [showReactions, setShowReactions] = useState<boolean>(true);
  const [showLabels, setShowLabels] = useState<boolean>(true);

  const [nodeSelection, setNodeSelection] = useState<{ start: number; end: number }>({ start: 0, end: 0 });
  const [layoutMode, setLayoutMode] = useState<DiagramLayoutMode>('mindmap');
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [editingNodeId, setEditingNodeId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState<string>('');
  const [isAiLoading, setIsAiLoading] = useState(false);

  const [selectedConnectorId, setSelectedConnectorId] = useState<string | null>(null);
  const [editingConnectorTextId, setEditingConnectorTextId] = useState<string | null>(null);
  const [editingConnectorTextValue, setEditingConnectorTextValue] = useState<string>('');
  const [connectorTextSelection, setConnectorTextSelection] = useState<{ start: number; end: number }>({ start: 0, end: 0 });
  const [showColorPickerForNode, setShowColorPickerForNode] = useState(false);

  // Active Toolbar Tab
  const [activeTab, setActiveTab] = useState<'layout' | 'color' | 'text' | 'shape'>('layout');
  const { isLight } = useAppTheme();
  const [connectorStrokeWidth, setConnectorStrokeWidth] = useState<number>(2);
  const [connectorStyle, setConnectorStyle] = useState<'bezier' | 'straight' | 'step'>('bezier');
  const [connectorColor, setConnectorColor] = useState<string>('#818cf8');
  const [canvasBg, setCanvasBg] = useState<string>(() => (isLight ? '#f8fafc' : '#18191c'));

  useEffect(() => {
    setCanvasBg((prev) => {
      if (isLight && (prev === '#18191c' || prev === '#0a0a0a' || prev === '#111111')) return '#f8fafc';
      if (!isLight && (prev === '#f8fafc' || prev === '#ffffff')) return '#18191c';
      return prev;
    });
  }, [isLight]);

  // Node Attachments Modal State
  const [showNodeAttachmentModal, setShowNodeAttachmentModal] = useState(false);
  const [attachmentNodeId, setAttachmentNodeId] = useState<string | null>(null);
  const [hyperlinkInput, setHyperlinkInput] = useState('');
  const [imageInput, setImageInput] = useState('');

  const openAttachmentModalForNode = (nodeId: string, currentHyperlink?: string, currentImageUrl?: string) => {
    setAttachmentNodeId(nodeId);
    setHyperlinkInput(currentHyperlink || '');
    setImageInput(currentImageUrl || '');
    setShowNodeAttachmentModal(true);
  };

  // Dragging node positions
  const [draggedNodeId, setDraggedNodeId] = useState<string | null>(null);
  const [nodeDragOffsets, setNodeDragOffsets] = useState<Record<string, { x: number; y: number }>>({});

  // Canvas Zoom and Pan state
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isPanning, setIsPanning] = useState(false);
  const [startPan, setStartPan] = useState({ x: 0, y: 0 });
  const userInteractedViewportRef = useRef(false);

  const containerRef = useRef<HTMLDivElement>(null);
  const lastMindmapFpRef = useRef<string>(
    JSON.stringify({ tree, fileName, layoutMode, mapDensity, mapStyle })
  );

  // Hydrate mindmap from Supabase if remote exists & initialData had no custom content
  useEffect(() => {
    if (disableRemoteSync || !notebookId) return;
    let cancelled = false;
    fetchNotebookMindmaps(notebookId, effectiveUserId)
      .then((records) => {
        if (cancelled || !records || records.length === 0) return;
        const targetId = `mindmap-${notebookId}`;
        const matched = records.find((r) => r.id === targetId) || records[0];
        if (!matched || !matched.tree) return;
        const hasInitialTree = Boolean(initialData && initialData.id && (initialData.children?.length || 0) > 0);
        if (!hasInitialTree) {
          const nextFileName = matched.fileName || fileName;
          const nextLayout = (matched.layoutMode as DiagramLayoutMode) || layoutMode;
          const nextDensity = (matched.mapDensity as MapDensity) || mapDensity;
          const nextStyle = (matched.mapStyle as MapStyle) || mapStyle;
          lastMindmapFpRef.current = JSON.stringify({
            tree: matched.tree,
            fileName: nextFileName,
            layoutMode: nextLayout,
            mapDensity: nextDensity,
            mapStyle: nextStyle,
          });
          setTree(matched.tree);
          if (matched.fileName) setFileName(matched.fileName);
          if (matched.layoutMode) setLayoutMode(matched.layoutMode as DiagramLayoutMode);
          if (matched.mapDensity) setMapDensity(matched.mapDensity as MapDensity);
          if (matched.mapStyle) setMapStyle(matched.mapStyle as MapStyle);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [notebookId, effectiveUserId, disableRemoteSync]);

  // Save to Supabase under the specific notebook only when edited (never on readOnly mount)
  useEffect(() => {
    if (readOnly) return;
    const fp = JSON.stringify({ tree, fileName, layoutMode, mapDensity, mapStyle });
    if (fp === lastMindmapFpRef.current) return;

    if (onSave) {
      onSave(tree);
    }

    if (disableRemoteSync) {
      lastMindmapFpRef.current = fp;
      setSaveStatus('saved');
      return;
    }

    setSaveStatus('saving');
    const resolvedNotebookId = notebookId || 'default-notebook';
    const mindmapId = `mindmap-${resolvedNotebookId}`;
    const timer = setTimeout(async () => {
      const payload = {
        notebookId: resolvedNotebookId,
        mindmapId,
        fileName,
        tree,
        options: { layoutMode, mapDensity, mapStyle },
      };
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        enqueueOfflineAction({
          type: 'SAVE_MINDMAP',
          userId: effectiveUserId,
          entityId: mindmapId,
          payload,
        });
        setSaveStatus('idle');
        return;
      }
      const ok = await saveMindmapToNotebook(
        effectiveUserId,
        resolvedNotebookId,
        mindmapId,
        fileName,
        tree,
        { layoutMode, mapDensity, mapStyle }
      );
      if (ok) {
        lastMindmapFpRef.current = fp;
        setSaveStatus('saved');
      } else {
        enqueueOfflineAction({
          type: 'SAVE_MINDMAP',
          userId: effectiveUserId,
          entityId: mindmapId,
          payload,
        });
        setSaveStatus('idle');
      }
    }, 600);

    return () => clearTimeout(timer);
  }, [tree, fileName, layoutMode, mapDensity, mapStyle, notebookId, effectiveUserId, readOnly]);


  // Layout Calculator for Mindmap, Org Chart, Fishbone, Argument Visualisation
  const positionedNodes = useMemo(() => {
    const nodesList: PositionedNode[] = [];

    if (layoutMode === 'orgChart') {
      // Hierarchical Top-Down
      const levelHeight = 120;
      const getWidth = (node: MindMapNode): number => {
        if (!node.children || node.children.length === 0 || node.collapsed) return 180;
        return node.children.reduce((acc, c) => acc + getWidth(c), 0) + 20;
      };

      const layoutOrgNode = (
        node: MindMapNode,
        level: number,
        startX: number,
        parentId?: string,
        parentX?: number,
        parentY?: number
      ) => {
        const totalW = getWidth(node);
        const x = startX + totalW / 2 - 80;
        const y = level * levelHeight + 60;
        const customDrag = nodeDragOffsets[node.id] || { x: 0, y: 0 };

        nodesList.push({
          node,
          x: x + customDrag.x,
          y: y + customDrag.y,
          width: 160,
          height: 54,
          parentId,
          parentX,
          parentY,
          parentWidth: 160,
          parentHeight: 54,
        });

        if (!node.collapsed && node.children && node.children.length > 0) {
          let currX = startX;
          node.children.forEach((c) => {
            const childW = getWidth(c);
            layoutOrgNode(c, level + 1, currX, node.id, x + customDrag.x, y + customDrag.y);
            currX += childW + 20;
          });
        }
      };

      layoutOrgNode(tree, 0, 100);
      return nodesList;
    } else if (layoutMode === 'fishbone') {
      // Cause & Effect Spine Layout
      const spineY = 250;
      const rootCustom = nodeDragOffsets[tree.id] || { x: 0, y: 0 };

      // Root/Effect at right end
      nodesList.push({
        node: tree,
        x: 800 + rootCustom.x,
        y: spineY - 25 + rootCustom.y,
        width: 180,
        height: 50,
      });

      if (tree.children) {
        tree.children.forEach((catNode, idx) => {
          const isTop = idx % 2 === 0;
          const catX = 200 + idx * 180;
          const catY = isTop ? spineY - 140 : spineY + 100;
          const catDrag = nodeDragOffsets[catNode.id] || { x: 0, y: 0 };

          nodesList.push({
            node: catNode,
            x: catX + catDrag.x,
            y: catY + catDrag.y,
            width: 150,
            height: 46,
            parentId: tree.id,
            parentX: 800 + rootCustom.x,
            parentY: spineY - 25 + rootCustom.y,
            parentWidth: 180,
            parentHeight: 50,
          });

          if (catNode.children) {
            catNode.children.forEach((sub, sIdx) => {
              const subX = catX + (isTop ? -30 : 30);
              const subY = catY + (isTop ? -50 * (sIdx + 1) : 50 * (sIdx + 1));
              const subDrag = nodeDragOffsets[sub.id] || { x: 0, y: 0 };

              nodesList.push({
                node: sub,
                x: subX + subDrag.x,
                y: subY + subDrag.y,
                width: 130,
                height: 40,
                parentId: catNode.id,
                parentX: catX + catDrag.x,
                parentY: catY + catDrag.y,
                parentWidth: 150,
                parentHeight: 46,
              });
            });
          }
        });
      }
      return nodesList;
    } else {
      // Standard Mindmap & Argument Visualisation Layouts
      const levelSpacing = 240;
      const nodeHeight = 60;
      const verticalGap = 30;

      const getSubtreeHeight = (node: MindMapNode): number => {
        if (node.collapsed || !node.children || node.children.length === 0) return nodeHeight;
        const childrenHeight = node.children.reduce((sum, child) => sum + getSubtreeHeight(child), 0);
        return Math.max(nodeHeight, childrenHeight + (node.children.length - 1) * verticalGap);
      };

      const layoutNode = (
        node: MindMapNode,
        level: number,
        startY: number,
        parentId?: string,
        parentX?: number,
        parentY?: number
      ) => {
        const subtreeH = getSubtreeHeight(node);
        const x = level * levelSpacing + 80;
        const y = startY + subtreeH / 2 - 25;
        const customDrag = nodeDragOffsets[node.id] || { x: 0, y: 0 };

        nodesList.push({
          node,
          x: x + customDrag.x,
          y: y + customDrag.y,
          width: level === 0 ? 180 : 150,
          height: 50,
          parentId,
          parentX,
          parentY,
          parentWidth: level === 0 ? 180 : 150,
          parentHeight: 50,
        });

        if (!node.collapsed && node.children && node.children.length > 0) {
          let currentY = startY;
          node.children.forEach((child) => {
            const childH = getSubtreeHeight(child);
            layoutNode(child, level + 1, currentY, node.id, x + customDrag.x, y + customDrag.y);
            currentY += childH + verticalGap;
          });
        }
      };

      layoutNode(tree, 0, 0);

      if (nodesList.length > 0) {
        const minY = Math.min(...nodesList.map((n) => n.y));
        const maxY = Math.max(...nodesList.map((n) => n.y + n.height));
        const totalH = maxY - minY;
        const offsetY = 180 - minY - totalH / 2;
        return nodesList.map((n) => ({
          ...n,
          y: n.y + offsetY,
          parentY: n.parentY !== undefined ? n.parentY + offsetY : undefined,
        }));
      }

      return nodesList;
    }
  }, [tree, layoutMode, nodeDragOffsets]);

  const positionedNodesRef = useRef<PositionedNode[]>(positionedNodes);
  positionedNodesRef.current = positionedNodes;

  // Compute exact bounding box of all positioned nodes and zoom/pan so the ENTIRE mindmap fits cleanly
  const fitToView = useCallback(() => {
    const container = containerRef.current;
    const nodes = positionedNodesRef.current;
    if (!container || nodes.length === 0) return;

    const rect = container.getBoundingClientRect();
    if (rect.width < 40 || rect.height < 40) return;

    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;

    for (const p of nodes) {
      const nodeLeft = p.x;
      const nodeRight = p.x + Math.max(p.width, 180) + 34;
      const nodeTop = p.y - 6;
      const nodeBottom = p.y + Math.max(p.height, 56) + 14;
      if (nodeLeft < minX) minX = nodeLeft;
      if (nodeRight > maxX) maxX = nodeRight;
      if (nodeTop < minY) minY = nodeTop;
      if (nodeBottom > maxY) maxY = nodeBottom;
    }

    const contentW = Math.max(1, maxX - minX);
    const contentH = Math.max(1, maxY - minY);

    const padX = 36;
    const topInset = readOnly ? 28 : 74;
    const bottomInset = 56;

    const availW = Math.max(120, rect.width - padX * 2);
    const availH = Math.max(120, rect.height - topInset - bottomInset);

    const nextZoom = Math.min(1.05, Math.max(0.24, Math.min(availW / contentW, availH / contentH)));
    const nextPanX = padX + (availW - contentW * nextZoom) / 2 - minX * nextZoom;
    const nextPanY = topInset + (availH - contentH * nextZoom) / 2 - minY * nextZoom;

    setZoom(Number(nextZoom.toFixed(3)));
    setPan({ x: Math.round(nextPanX), y: Math.round(nextPanY) });
  }, [readOnly]);

  // Auto-fit on mount and layout switch (until the user manually pans/zooms)
  useEffect(() => {
    userInteractedViewportRef.current = false;
    const raf1 = requestAnimationFrame(() => {
      fitToView();
    });
    const timer = window.setTimeout(() => {
      if (!userInteractedViewportRef.current) {
        fitToView();
      }
    }, 120);
    return () => {
      cancelAnimationFrame(raf1);
      window.clearTimeout(timer);
    };
  }, [layoutMode, fitToView]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    let rafId = 0;
    const ro = new ResizeObserver(() => {
      if (userInteractedViewportRef.current) return;
      if (rafId) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        rafId = 0;
        if (!userInteractedViewportRef.current) {
          fitToView();
        }
      });
    });
    ro.observe(el);
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, [fitToView]);

  // Tree mutation helpers
  const updateNodeInTree = (
    root: MindMapNode,
    targetId: string,
    updater: (node: MindMapNode) => MindMapNode
  ): MindMapNode => {
    if (root.id === targetId) return updater(root);
    if (!root.children) return root;
    return {
      ...root,
      children: root.children.map((c) => updateNodeInTree(c, targetId, updater)),
    };
  };

  const addChildNode = (parentId: string) => {
    if (readOnly || isReadingMode) return;
    const newChild: MindMapNode = {
      id: `node-${Date.now()}-${Math.random().toString(36).substring(2, 5)}`,
      text: layoutMode === 'argument' ? 'Reason / Support' : 'New Topic',
      nodeType: layoutMode === 'argument' ? 'reason' : 'standard',
    };

    setTree((prev) =>
      updateNodeInTree(prev, parentId, (node) => ({
        ...node,
        collapsed: false,
        children: [...(node.children || []), newChild],
      }))
    );

    setSelectedNodeId(newChild.id);
    setEditingNodeId(newChild.id);
    setEditingText(newChild.text);
  };

  const addParentNode = (targetId?: string) => {
    if (readOnly || isReadingMode) return;
    const idToWrap = targetId || selectedNodeId || tree.id;

    if (idToWrap === tree.id) {
      const newRootId = `node-parent-${Date.now()}`;
      const newRoot: MindMapNode = {
        id: newRootId,
        text: 'New Root Topic',
        children: [tree],
      };
      setTree(newRoot);
      setSelectedNodeId(newRootId);
      setEditingNodeId(newRootId);
      setEditingText('New Root Topic');
      return;
    }

    const wrapNode = (parent: MindMapNode): MindMapNode => {
      if (!parent.children) return parent;
      const idx = parent.children.findIndex((c) => c.id === idToWrap);
      if (idx !== -1) {
        const childToWrap = parent.children[idx];
        const newParentId = `node-parent-${Date.now()}`;
        const newParent: MindMapNode = {
          id: newParentId,
          text: 'New Parent Node',
          children: [childToWrap],
        };
        const updatedChildren = [...parent.children];
        updatedChildren[idx] = newParent;
        setSelectedNodeId(newParentId);
        setEditingNodeId(newParentId);
        setEditingText('New Parent Node');
        return { ...parent, children: updatedChildren };
      }
      return {
        ...parent,
        children: parent.children.map((c) => wrapNode(c)),
      };
    };

    setTree((prev) => wrapNode(prev));
  };

  const addSiblingNode = (targetId: string) => {
    if (readOnly || isReadingMode || targetId === tree.id) return;

    const insertSibling = (parent: MindMapNode): MindMapNode => {
      if (!parent.children) return parent;
      const idx = parent.children.findIndex((c) => c.id === targetId);
      if (idx !== -1) {
        const newSibling: MindMapNode = {
          id: `node-${Date.now()}-${Math.random().toString(36).substring(2, 5)}`,
          text: 'New Sibling',
        };
        const updated = [...parent.children];
        updated.splice(idx + 1, 0, newSibling);
        setSelectedNodeId(newSibling.id);
        setEditingNodeId(newSibling.id);
        setEditingText('New Sibling');
        return { ...parent, children: updated };
      }
      return { ...parent, children: parent.children.map((c) => insertSibling(c)) };
    };

    setTree((prev) => insertSibling(prev));
  };

  const addImageNode = (parentId?: string, customUrl?: string) => {
    if (readOnly || isReadingMode) return;
    const targetParentId = parentId || selectedNodeId || tree.id;
    const url =
      customUrl ||
      prompt(
        'Enter Image URL for Node:',
        '/assets/screenshots/app_mindmap_widget.png'
      );
    if (!url) return;

    const newChild: MindMapNode = {
      id: `node-img-${Date.now()}-${Math.random().toString(36).substring(2, 5)}`,
      text: 'Image Node',
      imageUrl: url.trim(),
    };

    setTree((prev) =>
      updateNodeInTree(prev, targetParentId, (node) => ({
        ...node,
        collapsed: false,
        children: [...(node.children || []), newChild],
      }))
    );

    setSelectedNodeId(newChild.id);
  };

  const toggleFoldUnfoldAll = () => {
    setTree((prev) => {
      let hasExpanded = false;
      const checkExpanded = (n: MindMapNode) => {
        if (n.children && n.children.length > 0 && !n.collapsed) hasExpanded = true;
        n.children?.forEach(checkExpanded);
      };
      checkExpanded(prev);

      const shouldCollapse = hasExpanded;
      const setCollapsed = (node: MindMapNode): MindMapNode => ({
        ...node,
        collapsed: shouldCollapse,
        children: node.children ? node.children.map(setCollapsed) : undefined,
      });
      return setCollapsed(prev);
    });
  };

  const handleNewMindmap = () => {
    if (readOnly || isReadingMode) return;
    const newRoot: MindMapNode = {
      id: `root-${Date.now()}`,
      text: fileName || 'Central Theme',
      children: [
        { id: `node-${Date.now()}-1`, text: 'Main Idea 1' },
        { id: `node-${Date.now()}-2`, text: 'Main Idea 2' },
      ],
    };
    setTree(newRoot);
    setSelectedNodeId(newRoot.id);
  };

  const handleDeleteMindmap = () => {
    if (readOnly || isReadingMode) return;
    const emptyRoot: MindMapNode = {
      id: `root-${Date.now()}`,
      text: 'New Central Theme',
    };
    setTree(emptyRoot);
    setSelectedNodeId(emptyRoot.id);
  };

  const handleResetAllStyling = () => {
    setCanvasBg('#18191c');
    setConnectorColor('#818cf8');
    setConnectorStyle('bezier');
    setMapDensity('comfortable');
    setMapStyle('bubbles');
    setFontFamily('Plus Jakarta Sans');
    setLayoutMode('mindmap');
    setNodeDragOffsets({});
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  const handleAutoLayout = () => {
    setNodeDragOffsets({});
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  // Keyboard Shortcuts Handler
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (readOnly || isReadingMode) return;

      const activeElem = document.activeElement;
      if (
        activeElem &&
        (activeElem.tagName === 'INPUT' ||
          activeElem.tagName === 'TEXTAREA' ||
          (activeElem as HTMLElement).isContentEditable)
      ) {
        return;
      }

      // Shortcut: Option+I or Alt+I -> Image node
      if ((e.altKey || e.metaKey) && e.key.toLowerCase() === 'i') {
        e.preventDefault();
        addImageNode(selectedNodeId || tree.id);
        return;
      }

      // Shortcut: Shift+Tab -> Parent node
      if (e.shiftKey && e.key === 'Tab') {
        e.preventDefault();
        addParentNode(selectedNodeId || tree.id);
        return;
      }

      // Shortcut: Tab -> Child node
      if (e.key === 'Tab') {
        e.preventDefault();
        addChildNode(selectedNodeId || tree.id);
        return;
      }

      // Shortcut: Enter -> Sibling node
      if (e.key === 'Enter') {
        e.preventDefault();
        if (selectedNodeId && selectedNodeId !== tree.id) {
          addSiblingNode(selectedNodeId);
        } else {
          addChildNode(tree.id);
        }
        return;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectedNodeId, tree.id, readOnly, isReadingMode]);

  const deleteNode = (nodeId: string) => {
    if (readOnly || nodeId === tree.id) return;

    const removeRecursive = (parent: MindMapNode): MindMapNode => {
      if (!parent.children) return parent;
      return {
        ...parent,
        children: parent.children.filter((c) => c.id !== nodeId).map((c) => removeRecursive(c)),
      };
    };

    setTree((prev) => removeRecursive(prev));
    setSelectedNodeId(null);
    setEditingNodeId(null);
  };

  const saveTextEdit = () => {
    if (editingNodeId) {
      const trimmed = editingText.trim() || 'Untitled';
      setTree((prev) =>
        updateNodeInTree(prev, editingNodeId, (node) => ({ ...node, text: trimmed }))
      );
      setEditingNodeId(null);
    }
  };

  // AI Branch Generation
  const handleAiExpandBranch = async () => {
    if (!selectedNodeId || isAiLoading) return;
    const target = positionedNodes.find((n) => n.node.id === selectedNodeId);
    if (!target) return;

    setIsAiLoading(true);
    try {
      const prompt = `Given the topic "${target.node.text}", generate 3 concise sub-topic labels as a JSON array of strings. Output ONLY JSON, e.g. ["Subtopic 1", "Subtopic 2", "Subtopic 3"].`;
      const authHeaders = await getSupabaseAuthHeaders();
      const res = await fetch('/api/ai/assist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        body: JSON.stringify({ prompt }),
      });

      let subtopics: string[] = ['AI Insight 1', 'AI Insight 2', 'AI Insight 3'];
      if (res.ok) {
        const data = await res.json();
        const rawText = data.result || data.text || '';
        const match = rawText.match(/\[[\s\S]*\]/);
        if (match) subtopics = JSON.parse(match[0]);
      }

      const newChildren: MindMapNode[] = subtopics.slice(0, 4).map((st, i) => ({
        id: `node-ai-${Date.now()}-${i}`,
        text: st,
      }));

      setTree((prev) =>
        updateNodeInTree(prev, selectedNodeId, (node) => ({
          ...node,
          collapsed: false,
          children: [...(node.children || []), ...newChildren],
        }))
      );
    } catch (err) {
      console.error('AI expand error:', err);
    } finally {
      setIsAiLoading(false);
    }
  };

  // Dragging node logic
  const handleNodeDragStart = (nodeId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setDraggedNodeId(nodeId);
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (draggedNodeId) {
      setNodeDragOffsets((prev) => {
        const current = prev[draggedNodeId] || { x: 0, y: 0 };
        return {
          ...prev,
          [draggedNodeId]: { x: current.x + e.movementX / zoom, y: current.y + e.movementY / zoom },
        };
      });
      return;
    }

    if (isPanning) {
      setPan({ x: e.clientX - startPan.x, y: e.clientY - startPan.y });
    }
  };

  const handleMouseUp = () => {
    setDraggedNodeId(null);
    setIsPanning(false);
  };

  const selectedNode = positionedNodes.find((n) => n.node.id === selectedNodeId)?.node;

  return (
    <div
      ref={containerRef}
      style={{ height, backgroundColor: canvasBg }}
      className="relative w-full rounded-2xl border border-neutral-800 overflow-hidden select-none flex flex-col font-sans transition-colors duration-200"
      onMouseDown={(e) => {
        const target = e.target as HTMLElement;
        if (
          !target.closest('.mindmap-node') &&
          !target.closest('.mindmap-controls') &&
          !target.closest('.floating-toolbar') &&
          !target.closest('.connector-toolbar')
        ) {
          userInteractedViewportRef.current = true;
          setIsPanning(true);
          setStartPan({ x: e.clientX - pan.x, y: e.clientY - pan.y });
        }
      }}
      onClick={(e) => {
        const target = e.target as HTMLElement;
        if (
          !target.closest('.mindmap-node') &&
          !target.closest('.mindmap-controls') &&
          !target.closest('.floating-toolbar') &&
          !target.closest('.connector-toolbar')
        ) {
          setSelectedNodeId(null);
          setSelectedConnectorId(null);
          setEditingNodeId(null);
          setEditingConnectorTextId(null);
        }
      }}
      onMouseMove={handleMouseMove}
      onMouseUp={handleMouseUp}
    >
      {/* Canvas Grid Pattern */}
      {showGrid && (
        <div
          className="absolute inset-0 opacity-20 pointer-events-none"
          style={{
            backgroundImage: 'radial-gradient(#808898 1.5px, transparent 1.5px)',
            backgroundSize: `${20 * zoom}px ${20 * zoom}px`,
            backgroundPosition: `${pan.x}px ${pan.y}px`,
          }}
        />
      )}

      {/* Retractable Customize Theme Panel & Header Control Pill */}
      {!readOnly && (
        <MindmapThemePanel
          fileName={fileName}
          onFileNameChange={(newName) => {
            setFileName(newName);
            if (onFileNameChange) onFileNameChange(newName);
          }}
          badgeText="Starter"
          saveStatus={saveStatus}
          mindmapFiles={mindmapFiles}
          activeMindmapFileId={activeMindmapFileId}
          onSelectMindmapFile={onSelectMindmapFile}
          onCreateNewMindmapFile={onCreateNewMindmapFile}
          isReadingMode={isReadingMode}
          onToggleReadingMode={(reading) => setIsReadingMode(reading)}
          onNewMindmap={handleNewMindmap}
          onSaveMindmap={() => {
            setSaveStatus('saving');
            setTimeout(() => setSaveStatus('saved'), 400);
          }}
          onDeleteMindmap={handleDeleteMindmap}
          onFoldUnfoldAll={toggleFoldUnfoldAll}
          showGrid={showGrid}
          onToggleShowGrid={() => setShowGrid((prev) => !prev)}
          onAutoLayout={handleAutoLayout}
          showComments={showComments}
          onToggleShowComments={() => setShowComments((prev) => !prev)}
          showReactions={showReactions}
          onToggleShowReactions={() => setShowReactions((prev) => !prev)}
          showLabels={showLabels}
          onToggleShowLabels={() => setShowLabels((prev) => !prev)}
          onResetAllStyling={handleResetAllStyling}
          onInsertRootNode={() => addParentNode(tree.id)}
          onInsertChildNode={() => addChildNode(selectedNodeId || tree.id)}
          onInsertParentNode={() => addParentNode(selectedNodeId || tree.id)}
          onInsertSiblingNode={() =>
            selectedNodeId && selectedNodeId !== tree.id
              ? addSiblingNode(selectedNodeId)
              : addChildNode(tree.id)
          }
          onInsertImageNode={() => addImageNode(selectedNodeId || tree.id)}
          isOpen={isThemePanelOpen}
          onToggleOpen={() => setIsThemePanelOpen((prev) => !prev)}
          activeTab={activeTab}
          onTabChange={setActiveTab}
          layoutMode={layoutMode}
          onLayoutModeChange={(mode) => {
            setLayoutMode(mode);
            setSelectedConnectorId(null);
          }}
          mapDensity={mapDensity}
          onMapDensityChange={setMapDensity}
          mapStyle={mapStyle}
          onMapStyleChange={setMapStyle}
          connectorColor={connectorColor}
          onConnectorColorChange={setConnectorColor}
          canvasBg={canvasBg}
          onCanvasBgChange={setCanvasBg}
          fontFamily={fontFamily}
          onFontFamilyChange={setFontFamily}
          connectorCurve={connectorStyle}
          onConnectorCurveChange={setConnectorStyle}
        />
      )}


      {/* Main Interactive Canvas */}
      <div
        className="flex-1 w-full h-full relative cursor-grab active:cursor-grabbing"
        style={{
          transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
          transformOrigin: '0 0',
        }}
      >
        {/* SVG Connection Edges */}
        <svg className="absolute inset-0 w-[3500px] h-[3500px] pointer-events-none overflow-visible">
          {positionedNodes.map((pNode) => {
            if (pNode.parentX === undefined || pNode.parentY === undefined) return null;

            const startX = pNode.parentX + (pNode.parentWidth || 150);
            const startY = pNode.parentY + (pNode.parentHeight || 50) / 2;
            const endX = pNode.x;
            const endY = pNode.y + pNode.height / 2;

            const midX = (startX + endX) / 2;
            const midY = (startY + endY) / 2;

            const edgeId = `edge-${pNode.node.id}`;
            const isConnectorSelected = selectedConnectorId === edgeId;
            const isEditingThisConnectorText = editingConnectorTextId === edgeId;
            const isSelectedBranch = selectedNodeId === pNode.node.id || selectedNodeId === pNode.parentId || isConnectorSelected;

            const strokeColor =
              pNode.node.connectorColor ||
              (isConnectorSelected
                ? connectorColor
                : isSelectedBranch
                ? '#6366f1'
                : isLight
                ? '#94a3b8'
                : '#333742');
            const strokeWidth = (pNode.node.connectorWidth || connectorStrokeWidth) + (isConnectorSelected ? 1.5 : 0);
            const cPathStyle = pNode.node.connectorPath || connectorStyle;
            const isDashed = pNode.node.connectorStyle === 'dashed';
            const dashArray = isDashed ? '6 3' : isConnectorSelected ? '6 3' : 'none';

            const hasText = Boolean(pNode.node.connectorText || isEditingThisConnectorText);
            const textVal = isEditingThisConnectorText ? editingConnectorTextValue : (pNode.node.connectorText || '');
            const textLength = textVal.length || 6;
            const gap = hasText ? Math.max(30, textLength * 4 + 16) : 0;

            let pathSegments: string[] = [];

            if (hasText) {
              // SEPARATED INTO TWO DISTINCT CONNECTORS WITH TEXT AT THE MIDDLE
              if (cPathStyle === 'straight') {
                pathSegments.push(`M ${startX} ${startY} L ${midX - gap} ${midY}`);
                pathSegments.push(`M ${midX + gap} ${midY} L ${endX} ${endY}`);
              } else if (cPathStyle === 'step') {
                pathSegments.push(`M ${startX} ${startY} L ${midX - gap} ${startY} L ${midX - gap} ${midY}`);
                pathSegments.push(`M ${midX + gap} ${midY} L ${midX + gap} ${endY} L ${endX} ${endY}`);
              } else {
                // Bezier curved split
                const dx1 = Math.abs((midX - gap) - startX) * 0.5;
                pathSegments.push(`M ${startX} ${startY} C ${startX + dx1} ${startY}, ${(midX - gap) - dx1} ${midY}, ${midX - gap} ${midY}`);
                const dx2 = Math.abs(endX - (midX + gap)) * 0.5;
                pathSegments.push(`M ${midX + gap} ${midY} C ${(midX + gap) + dx2} ${midY}, ${endX - dx2} ${endY}, ${endX} ${endY}`);
              }
            } else {
              // SINGLE CONTINUOUS CONNECTOR
              if (cPathStyle === 'straight') {
                pathSegments.push(`M ${startX} ${startY} L ${endX} ${endY}`);
              } else if (cPathStyle === 'step') {
                pathSegments.push(`M ${startX} ${startY} L ${midX} ${startY} L ${midX} ${endY} L ${endX} ${endY}`);
              } else {
                const dx = Math.abs(endX - startX) * 0.5;
                pathSegments.push(`M ${startX} ${startY} C ${startX + dx} ${startY}, ${endX - dx} ${endY}, ${endX} ${endY}`);
              }
            }

            return (
              <g key={edgeId} className="pointer-events-auto">
                {pathSegments.map((pD, segIdx) => (
                  <React.Fragment key={segIdx}>
                    {/* Thick hit area */}
                    <path
                      d={pD}
                      fill="none"
                      stroke="transparent"
                      strokeWidth="18"
                      className="cursor-pointer"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedConnectorId(edgeId);
                        setSelectedNodeId(null);
                      }}
                    />
                    <path
                      d={pD}
                      fill="none"
                      stroke={strokeColor}
                      strokeWidth={strokeWidth}
                      strokeDasharray={dashArray}
                      strokeLinecap="round"
                      className="transition-all duration-200 cursor-pointer hover:stroke-indigo-400"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedConnectorId(edgeId);
                        setSelectedNodeId(null);
                      }}
                    />
                  </React.Fragment>
                ))}
              </g>
            );
          })}
        </svg>

        {/* HTML Connector Overlay Layer: Connector Toolbar & Middle Text Editor */}
        {positionedNodes.map((pNode) => {
          if (pNode.parentX === undefined || pNode.parentY === undefined) return null;

          const startX = pNode.parentX + (pNode.parentWidth || 150);
          const startY = pNode.parentY + (pNode.parentHeight || 50) / 2;
          const endX = pNode.x;
          const endY = pNode.y + pNode.height / 2;
          const midX = (startX + endX) / 2;
          const midY = (startY + endY) / 2;

          const edgeId = `edge-${pNode.node.id}`;
          const isConnectorSelected = selectedConnectorId === edgeId;
          const isEditingThisConnectorText = editingConnectorTextId === edgeId;

          return (
            <React.Fragment key={`conn-overlay-${pNode.node.id}`}>
              {/* Connector Customization Toolbar floating over midpoint */}
              {isConnectorSelected && !isEditingThisConnectorText && !readOnly && (
                <ConnectorToolbar
                  position={{ x: midX, y: midY }}
                  color={pNode.node.connectorColor || connectorColor}
                  pathStyle={pNode.node.connectorPath || connectorStyle}
                  dashStyle={pNode.node.connectorStyle || 'solid'}
                  strokeWidth={pNode.node.connectorWidth || connectorStrokeWidth}
                  connectorText={pNode.node.connectorText || ''}
                  isEditingText={isEditingThisConnectorText}
                  onChangeColor={(col) => {
                    setTree((prev) =>
                      updateNodeInTree(prev, pNode.node.id, (n) => ({ ...n, connectorColor: col }))
                    );
                  }}
                  onChangePathStyle={(path) => {
                    setTree((prev) =>
                      updateNodeInTree(prev, pNode.node.id, (n) => ({ ...n, connectorPath: path }))
                    );
                  }}
                  onChangeDashStyle={(style) => {
                    setTree((prev) =>
                      updateNodeInTree(prev, pNode.node.id, (n) => ({ ...n, connectorStyle: style }))
                    );
                  }}
                  onChangeStrokeWidth={(w) => {
                    setTree((prev) =>
                      updateNodeInTree(prev, pNode.node.id, (n) => ({ ...n, connectorWidth: w }))
                    );
                  }}
                  onToggleTextEdit={() => {
                    if (isEditingThisConnectorText) {
                      setEditingConnectorTextId(null);
                    } else {
                      setEditingConnectorTextId(edgeId);
                      setEditingConnectorTextValue(pNode.node.connectorText || '');
                    }
                  }}
                  onClearText={() => {
                    setTree((prev) =>
                      updateNodeInTree(prev, pNode.node.id, (n) => ({ ...n, connectorText: '' }))
                    );
                  }}
                  onDelete={() => {
                    setTree((prev) =>
                      updateNodeInTree(prev, pNode.node.id, (n) => ({
                        ...n,
                        connectorColor: undefined,
                        connectorPath: undefined,
                        connectorStyle: undefined,
                        connectorWidth: undefined,
                        connectorText: undefined,
                      }))
                    );
                    setSelectedConnectorId(null);
                  }}
                />
              )}

              {/* Text Badge or Inline Text Editor exactly at the middle between connectors */}
              {(pNode.node.connectorText || isEditingThisConnectorText) && (
                <div
                  style={{ left: `${midX}px`, top: `${midY}px` }}
                  className="absolute -translate-x-1/2 -translate-y-1/2 z-30 pointer-events-auto"
                  onClick={(e) => e.stopPropagation()}
                >
                  {isEditingThisConnectorText ? (
                    <div className="relative flex flex-col items-center">
                      {/* Floating Text Formatting Toolbar while in text editing */}
                      {(() => {
                        const selState = detectSelectionState(
                          editingConnectorTextValue,
                          connectorTextSelection.start,
                          connectorTextSelection.end
                        );
                        return (
                          <FloatingFormattingToolbar
                            variant="node"
                            fontFamily="Plus Jakarta Sans"
                            fontSize={selState.fontSize || '14px'}
                            isBold={selState.isBold}
                            isItalic={selState.isItalic}
                            isUnderline={selState.isUnderline}
                            isStrikethrough={selState.isStrikethrough}
                            onChangeFontSize={(s) => {
                              const res = applySelectionFormat(
                                editingConnectorTextValue,
                                connectorTextSelection.start,
                                connectorTextSelection.end,
                                'fontSize',
                                s
                              );
                              setEditingConnectorTextValue(res.newText);
                            }}
                            onToggleBold={() => {
                              const res = applySelectionFormat(
                                editingConnectorTextValue,
                                connectorTextSelection.start,
                                connectorTextSelection.end,
                                'bold'
                              );
                              setEditingConnectorTextValue(res.newText);
                            }}
                            onToggleItalic={() => {
                              const res = applySelectionFormat(
                                editingConnectorTextValue,
                                connectorTextSelection.start,
                                connectorTextSelection.end,
                                'italic'
                              );
                              setEditingConnectorTextValue(res.newText);
                            }}
                            onToggleUnderline={() => {
                              const res = applySelectionFormat(
                                editingConnectorTextValue,
                                connectorTextSelection.start,
                                connectorTextSelection.end,
                                'underline'
                              );
                              setEditingConnectorTextValue(res.newText);
                            }}
                            onToggleStrikethrough={() => {
                              const res = applySelectionFormat(
                                editingConnectorTextValue,
                                connectorTextSelection.start,
                                connectorTextSelection.end,
                                'strikethrough'
                              );
                              setEditingConnectorTextValue(res.newText);
                            }}
                          />
                        );
                      })()}

                      <input
                        type="text"
                        autoFocus
                        value={editingConnectorTextValue}
                        onChange={(e) => setEditingConnectorTextValue(e.target.value)}
                        onSelect={(e) => {
                          const target = e.target as HTMLInputElement | null;
                          setConnectorTextSelection({
                            start: target?.selectionStart || 0,
                            end: target?.selectionEnd || 0,
                          });
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            const val = editingConnectorTextValue.trim();
                            setTree((prev) =>
                              updateNodeInTree(prev, pNode.node.id, (n) => ({ ...n, connectorText: val }))
                            );
                            setEditingConnectorTextId(null);
                          }
                        }}
                        onBlur={() => {
                          const val = editingConnectorTextValue.trim();
                          setTree((prev) =>
                            updateNodeInTree(prev, pNode.node.id, (n) => ({ ...n, connectorText: val }))
                          );
                          setEditingConnectorTextId(null);
                        }}
                        placeholder="Connector label..."
                        className="bg-[#18191c] border-2 border-indigo-500 text-white text-xs font-semibold px-3 py-1 rounded-xl shadow-2xl focus:outline-none min-w-[90px] text-center"
                      />
                    </div>
                  ) : (
                    <div
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedConnectorId(edgeId);
                        setSelectedNodeId(null);
                      }}
                      onDoubleClick={(e) => {
                        e.stopPropagation();
                        setEditingConnectorTextId(edgeId);
                        setEditingConnectorTextValue(pNode.node.connectorText || '');
                      }}
                      className={`bg-[#18191c]/95 border text-xs font-semibold px-2.5 py-1 rounded-xl shadow-md cursor-pointer transition-all flex items-center gap-1 hover:scale-105 select-none ${
                        isConnectorSelected
                          ? 'border-indigo-500 text-white ring-2 ring-indigo-500/30'
                          : 'border-neutral-700 text-neutral-200 hover:border-neutral-500'
                      }`}
                    >
                      <span>{pNode.node.connectorText}</span>
                    </div>
                  )}
                </div>
              )}
            </React.Fragment>
          );
        })}

        {/* Render Node Components */}
        {positionedNodes.map((pNode) => {
          const isSelected = selectedNodeId === pNode.node.id;
          const isRoot = pNode.node.id === tree.id;
          const isEditing = editingNodeId === pNode.node.id;
          const customBg = pNode.node.bgColor || (isRoot ? 'bg-[#25272c]' : 'bg-[#1e2025]');

          const radiusClass =
            pNode.node.cornerRadius === 'S'
              ? 'rounded-md'
              : pNode.node.cornerRadius === 'L'
              ? 'rounded-3xl'
              : pNode.node.cornerRadius === 'Rnd'
              ? 'rounded-full'
              : 'rounded-2xl';

          return (
            <div
              key={pNode.node.id}
              style={{
                left: `${pNode.x}px`,
                top: `${pNode.y}px`,
                width: `${pNode.width}px`,
              }}
              className={`absolute mindmap-node group z-10 ${
                draggedNodeId === pNode.node.id ? 'opacity-90 scale-105 z-40' : ''
              }`}
              onMouseDown={(e) => handleNodeDragStart(pNode.node.id, e)}
              onClick={(e) => {
                e.stopPropagation();
                setSelectedNodeId(pNode.node.id);
                setSelectedConnectorId(null);
              }}
            >
              {/* NODE OVERLAY TOOLBAR TOUCHING TOP BORDER OF SELECTED NODE */}
              {!readOnly && isSelected && (() => {
                const selState = detectSelectionState(pNode.node.text, nodeSelection.start, nodeSelection.end);
                return (
                  <FloatingFormattingToolbar
                    variant="node"
                    fontFamily={pNode.node.fontFamily || 'Plus Jakarta Sans'}
                    fontSize={pNode.node.fontSize || '16px'}
                    isBold={selState.isBold || pNode.node.isBold || false}
                    isItalic={selState.isItalic}
                    isUnderline={selState.isUnderline}
                    isStrikethrough={selState.isStrikethrough}
                    textAlign={pNode.node.textAlign || 'center'}
                    bgColor={pNode.node.bgColor}
                    onChangeFontFamily={(f) => {
                      setTree((prev) =>
                        updateNodeInTree(prev, pNode.node.id, (n) => ({
                          ...n,
                          fontFamily: f as any,
                        }))
                      );
                    }}
                    onChangeFontSize={(s) => {
                      const res = applySelectionFormat(pNode.node.text, nodeSelection.start, nodeSelection.end, 'fontSize', s);
                      setTree((prev) =>
                        updateNodeInTree(prev, pNode.node.id, (n) => ({
                          ...n,
                          text: res.newText,
                          fontSize: s as any,
                        }))
                      );
                    }}
                    onToggleBold={() => {
                      const res = applySelectionFormat(pNode.node.text, nodeSelection.start, nodeSelection.end, 'bold');
                      setTree((prev) =>
                        updateNodeInTree(prev, pNode.node.id, (n) => ({
                          ...n,
                          text: res.newText,
                          isBold: !n.isBold,
                        }))
                      );
                    }}
                    onToggleItalic={() => {
                      const res = applySelectionFormat(pNode.node.text, nodeSelection.start, nodeSelection.end, 'italic');
                      setTree((prev) =>
                        updateNodeInTree(prev, pNode.node.id, (n) => ({
                          ...n,
                          text: res.newText,
                        }))
                      );
                    }}
                    onToggleUnderline={() => {
                      const res = applySelectionFormat(pNode.node.text, nodeSelection.start, nodeSelection.end, 'underline');
                      setTree((prev) =>
                        updateNodeInTree(prev, pNode.node.id, (n) => ({
                          ...n,
                          text: res.newText,
                        }))
                      );
                    }}
                    onToggleStrikethrough={() => {
                      const res = applySelectionFormat(pNode.node.text, nodeSelection.start, nodeSelection.end, 'strikethrough');
                      setTree((prev) =>
                        updateNodeInTree(prev, pNode.node.id, (n) => ({
                          ...n,
                          text: res.newText,
                        }))
                      );
                    }}
                    onChangeTextAlign={(align) => {
                      setTree((prev) =>
                        updateNodeInTree(prev, pNode.node.id, (n) => ({
                          ...n,
                          textAlign: align,
                        }))
                      );
                    }}
                    onChangeBgColor={(bg) => {
                      setTree((prev) =>
                        updateNodeInTree(prev, pNode.node.id, (n) => ({
                          ...n,
                          bgColor: bg,
                        }))
                      );
                    }}
                    onAttachLink={() => openAttachmentModalForNode(pNode.node.id, pNode.node.hyperlink, pNode.node.imageUrl)}
                    onAttachImage={() => openAttachmentModalForNode(pNode.node.id, pNode.node.hyperlink, pNode.node.imageUrl)}
                    onAttachFile={() => openAttachmentModalForNode(pNode.node.id, pNode.node.hyperlink, pNode.node.imageUrl)}
                    onChangeShapeRadius={(r) => {
                      setTree((prev) =>
                        updateNodeInTree(prev, pNode.node.id, (n) => ({
                          ...n,
                          cornerRadius: r,
                        }))
                      );
                    }}
                    onAddChild={() => addChildNode(pNode.node.id)}
                    onDelete={!isRoot ? () => deleteNode(pNode.node.id) : undefined}
                  />
                );
              })()}

              <div
                className={`relative px-4 py-3 ${radiusClass} transition-all duration-200 border cursor-pointer ${
                  isSelected
                    ? 'ring-2 ring-indigo-500 border-indigo-400 bg-neutral-900 shadow-2xl scale-[1.02]'
                    : `${customBg} border-neutral-800 hover:border-neutral-700 shadow-lg`
                }`}
              >
                {/* Node Drag Handle */}
                <div className="absolute top-1 left-1 opacity-0 group-hover:opacity-100 text-neutral-500 cursor-move">
                  <Move className="w-3 h-3" />
                </div>

                {/* Optional Attached Image Thumbnail */}
                {pNode.node.imageUrl && (
                  <img
                    src={pNode.node.imageUrl}
                    alt="Node Attachment"
                    className="w-full h-16 object-cover rounded-lg mb-1.5 border border-neutral-800"
                  />
                )}

                {/* Node Content / Inline Editor */}
                {isEditing ? (
                  <input
                    type="text"
                    value={editingText}
                    onChange={(e) => setEditingText(e.target.value)}
                    onSelect={(e) => {
                      const target = e.target as HTMLInputElement | null;
                      setNodeSelection({ start: target?.selectionStart || 0, end: target?.selectionEnd || 0 });
                    }}
                    onBlur={saveTextEdit}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') saveTextEdit();
                    }}
                    autoFocus
                    className="w-full bg-transparent text-white font-semibold focus:outline-none text-center text-sm"
                  />
                ) : (
                  <div
                    onDoubleClick={() => {
                      if (readOnly) return;
                      setEditingNodeId(pNode.node.id);
                      setEditingText(pNode.node.text);
                    }}
                    className={`text-center truncate ${
                      isRoot ? 'text-sm font-extrabold text-white' : 'text-xs font-semibold text-neutral-100'
                    } ${pNode.node.isBold ? 'font-bold' : ''}`}
                  >
                    {pNode.node.text}
                  </div>
                )}

                {/* External Hyperlink Badge */}
                {pNode.node.hyperlink && (
                  <a
                    href={pNode.node.hyperlink}
                    target="_blank"
                    rel="noreferrer"
                    onClick={(e) => e.stopPropagation()}
                    className="mt-1 flex items-center justify-center gap-1 text-[10px] text-indigo-400 hover:underline"
                  >
                    <ExternalLink className="w-3 h-3" /> Link
                  </a>
                )}

                {/* Right Add Child Handle */}
                {!readOnly && isSelected && (
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      addChildNode(pNode.node.id);
                    }}
                    className="absolute -right-3 top-1/2 -translate-y-1/2 w-6 h-6 bg-indigo-600 text-white rounded-full flex items-center justify-center shadow-lg cursor-pointer hover:scale-110"
                    title="Add Child Node"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Attachments Modal Dialog */}
      {showNodeAttachmentModal && (() => {
        const attachNode = positionedNodes.find((n) => n.node.id === (attachmentNodeId || selectedNodeId))?.node;
        if (!attachNode) return null;

        return (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-[#1c1d21] border border-neutral-800 text-white w-full max-w-md rounded-3xl p-6 shadow-2xl space-y-4 animate-in fade-in zoom-in-95 duration-150">
              <div className="flex items-center justify-between border-b border-neutral-800 pb-3">
                <div className="flex items-center gap-2">
                  <Paperclip className="w-4 h-4 text-indigo-400" />
                  <h3 className="text-sm font-extrabold text-white">Attach Link or Image to Node</h3>
                </div>
                <button
                  onClick={() => setShowNodeAttachmentModal(false)}
                  className="text-neutral-400 hover:text-white p-1 rounded-lg hover:bg-neutral-800 cursor-pointer transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="space-y-4">
                {/* Node Target Label */}
                <div className="p-2.5 bg-neutral-900/90 border border-neutral-800 rounded-xl text-xs font-semibold text-neutral-300 flex items-center justify-between">
                  <span className="text-neutral-400 font-bold uppercase text-[10px]">Target Node:</span>
                  <span className="text-indigo-300 font-extrabold truncate max-w-[220px]">{attachNode.text}</span>
                </div>

                {/* Hyperlink Input */}
                <div className="space-y-1">
                  <label className="text-xs font-bold text-neutral-300 uppercase tracking-wider block flex items-center gap-1.5">
                    <LinkIcon className="w-3.5 h-3.5 text-indigo-400" /> Hyperlink URL
                  </label>
                  <input
                    type="url"
                    placeholder="https://example.com"
                    value={hyperlinkInput}
                    onChange={(e) => setHyperlinkInput(e.target.value)}
                    className="w-full bg-black border border-neutral-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-indigo-500 font-mono"
                  />
                </div>

                {/* Image Attachment (File Upload + URL) */}
                <div className="space-y-2">
                  <label className="text-xs font-bold text-neutral-300 uppercase tracking-wider block flex items-center gap-1.5">
                    <ImageIcon className="w-3.5 h-3.5 text-emerald-400" /> Attached Image
                  </label>

                  <div className="space-y-2.5 bg-black border border-neutral-800 p-3 rounded-xl">
                    {/* Local File Selector */}
                    <div>
                      <label className="block text-[10px] text-neutral-400 mb-1 font-bold uppercase">
                        Upload Image File from Device:
                      </label>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) {
                            const reader = new FileReader();
                            reader.onload = (ev) => {
                              if (ev.target?.result) {
                                setImageInput(ev.target.result as string);
                              }
                            };
                            reader.readAsDataURL(file);
                          }
                        }}
                        className="w-full text-xs text-neutral-400 file:mr-3 file:py-1 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-bold file:bg-emerald-600 file:text-white hover:file:bg-emerald-500 cursor-pointer"
                      />
                    </div>

                    <div className="relative flex items-center my-1.5">
                      <div className="flex-grow border-t border-neutral-800" />
                      <span className="flex-shrink mx-2 text-[9px] text-neutral-500 uppercase font-bold">OR PASTE URL</span>
                      <div className="flex-grow border-t border-neutral-800" />
                    </div>

                    <input
                      type="url"
                      placeholder="https://your-domain.com/node-image.png"
                      value={imageInput}
                      onChange={(e) => setImageInput(e.target.value)}
                      className="w-full bg-neutral-900 border border-neutral-800 rounded-lg px-3 py-1.5 text-xs text-white focus:outline-none focus:border-emerald-500 font-mono"
                    />

                    {/* Quick Sample Presets */}
                    <div className="flex items-center gap-1 pt-1 flex-wrap">
                      <span className="text-[10px] text-neutral-500 font-bold">Presets:</span>
                      {[
                        { name: 'Mind Map', url: '/assets/screenshots/app_mindmap_widget.png' },
                        { name: 'Knowledge Graph', url: '/assets/screenshots/app_knowledge_graph.png' },
                        { name: 'Gauss Diagram', url: '/assets/aistudio/gauss_divergence_diagram.png' },
                      ].map((p) => (
                        <button
                          key={p.name}
                          type="button"
                          onClick={() => setImageInput(p.url)}
                          className="px-2 py-0.5 bg-neutral-900 hover:bg-neutral-800 text-neutral-300 rounded text-[10px] border border-neutral-800 cursor-pointer"
                        >
                          {p.name}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Attachment Live Preview */}
                  {imageInput && (
                    <div className="relative p-2 bg-black border border-neutral-800 rounded-xl text-center group">
                      <img src={imageInput} alt="Preview" className="h-20 mx-auto object-cover rounded-lg" />
                      <button
                        type="button"
                        onClick={() => setImageInput('')}
                        className="absolute top-1 right-1 p-1 bg-rose-950 text-rose-300 rounded-lg text-xs font-bold hover:bg-rose-900 cursor-pointer"
                        title="Remove image"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 pt-3 border-t border-neutral-800">
                <button
                  type="button"
                  onClick={() => {
                    setHyperlinkInput('');
                    setImageInput('');
                    setTree((prev) =>
                      updateNodeInTree(prev, attachNode.id, (n) => ({
                        ...n,
                        hyperlink: undefined,
                        imageUrl: undefined,
                      }))
                    );
                    setShowNodeAttachmentModal(false);
                  }}
                  className="px-3 py-1.5 bg-neutral-900 hover:bg-rose-950/60 text-neutral-400 hover:text-rose-300 rounded-xl text-xs font-bold cursor-pointer transition-colors"
                >
                  Clear All
                </button>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowNodeAttachmentModal(false)}
                    className="px-4 py-1.5 bg-neutral-800 hover:bg-neutral-700 text-neutral-300 rounded-xl text-xs font-bold cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setTree((prev) =>
                        updateNodeInTree(prev, attachNode.id, (n) => ({
                          ...n,
                          hyperlink: hyperlinkInput.trim() || undefined,
                          imageUrl: imageInput.trim() || undefined,
                        }))
                      );
                      setShowNodeAttachmentModal(false);
                    }}
                    className="px-4 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-xs font-bold cursor-pointer shadow-lg"
                  >
                    Save Attachments
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Canvas Controls Overlay (Bottom Right) */}
      <div className="mindmap-controls absolute bottom-4 right-4 z-20 flex items-center gap-1.5 bg-[#202124]/90 border border-neutral-800 backdrop-blur-md p-1.5 rounded-xl text-neutral-300">
        <button
          type="button"
          onClick={() => {
            userInteractedViewportRef.current = true;
            setZoom((z) => Math.min(z + 0.15, 2.5));
          }}
          className="p-1.5 hover:bg-neutral-800 rounded-lg hover:text-white cursor-pointer"
          title="Zoom In"
        >
          <ZoomIn className="w-4 h-4" />
        </button>
        <span className="text-[11px] font-mono font-bold w-10 text-center">{Math.round(zoom * 100)}%</span>
        <button
          type="button"
          onClick={() => {
            userInteractedViewportRef.current = true;
            setZoom((z) => Math.max(z - 0.15, 0.24));
          }}
          className="p-1.5 hover:bg-neutral-800 rounded-lg hover:text-white cursor-pointer"
          title="Zoom Out"
        >
          <ZoomOut className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => {
            userInteractedViewportRef.current = false;
            fitToView();
          }}
          className="px-2 py-1 hover:bg-neutral-800 rounded-lg hover:text-white cursor-pointer inline-flex items-center gap-1 text-[11px] font-semibold"
          title="Fit Entire Mind Map"
        >
          <Maximize2 className="w-3.5 h-3.5" />
          <span>Fit</span>
        </button>
        <button
          type="button"
          onClick={() => {
            userInteractedViewportRef.current = false;
            setNodeDragOffsets({});
            requestAnimationFrame(() => fitToView());
          }}
          className="p-1.5 hover:bg-neutral-800 rounded-lg hover:text-white cursor-pointer"
          title="Reset & Fit View"
        >
          <RotateCcw className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};
