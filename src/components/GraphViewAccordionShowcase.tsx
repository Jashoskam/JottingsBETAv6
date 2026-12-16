import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Atom,
  BookOpen,
  ChevronDown,
  ChevronUp,
  Code2,
  Cpu,
  FileText,
  GitBranch,
  GitFork,
  Layers,
  Maximize2,
  Network,
  Plus,
  RotateCcw,
  Sigma,
  SlidersHorizontal,
  Trash2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useAppTheme } from '../context/ThemeContext';
import {
  ComicInlineCallout,
  SketchyCircleHighlight,
  type ComicColorKey,
} from './ComicGuideAnnotation';

export type GraphShowcaseMode = 'mindmap' | 'knowledge' | 'toolbars' | 'architecture';
type NodeSizePreset = 'Icon' | 'S' | 'M' | 'L' | 'Full' | 'Custom';
type NodeShapeStyle = 'pill' | 'card' | 'compact';

interface ShowcaseGraphNode {
  id: string;
  title: string;
  subtitle: string;
  tag: string;
  backlinks: number;
  x: number; // 0..100 percentage of canvas width
  y: number; // 0..100 percentage of canvas height
  parentId?: string;
  dashedTo?: string[];
  accent: 'indigo' | 'sky' | 'emerald' | 'amber' | 'rose' | 'violet';
  iconKey: 'atom' | 'sigma' | 'cpu' | 'code' | 'book' | 'branch' | 'file' | 'network';
  isCore?: boolean;
}

interface AccordionItemConfig {
  id: GraphShowcaseMode;
  title: string;
  description: string;
  ctaLabel: string;
  defaultSelectedId: string;
  defaultSize: NodeSizePreset;
}

const ACCORDION_ITEMS: AccordionItemConfig[] = [
  {
    id: 'mindmap',
    title: 'Interactive mind maps',
    description:
      'Map out technical concepts, derivations, and hierarchical notes in seconds. Click any node to edit inline, change card sizing, or branch new child ideas directly on the canvas.',
    ctaLabel: 'Create a mind map',
    defaultSelectedId: 'mm-control',
    defaultSize: 'S',
  },
  {
    id: 'knowledge',
    title: 'Bidirectional knowledge graph',
    description:
      'Visualize [[wikilinks]], mutual citations, and backlink clusters across your entire Markdown vault. Inspect connected documents or spawn linked notes without leaving the graph.',
    ctaLabel: 'Open knowledge graph',
    defaultSelectedId: 'kg-rlc',
    defaultSize: 'S',
  },
  {
    id: 'toolbars',
    title: 'Contextual graph toolbars',
    description:
      'Resize selected nodes from compact Icon badges up to Full metadata cards, toggle node shapes, reveal dashed cross-links, and clean up branches from a floating dark toolbar.',
    ctaLabel: 'Explore graph toolbars',
    defaultSelectedId: 'tb-hub',
    defaultSize: 'M',
  },
  {
    id: 'architecture',
    title: 'System & flow visualization',
    description:
      'Turn Mermaid specs, data pipelines, and algorithmic workflows into clear structured topologies. Switch node styles, zoom or auto-fit, and publish live interactive views.',
    ctaLabel: 'Build a flow diagram',
    defaultSelectedId: 'ar-engine',
    defaultSize: 'S',
  },
];

const PRESET_GRAPHS: Record<GraphShowcaseMode, ShowcaseGraphNode[]> = {
  mindmap: [
    {
      id: 'mm-root',
      title: 'Quantum Control',
      subtitle: 'Root Workspace Hub',
      tag: '#vault',
      backlinks: 9,
      x: 50,
      y: 16,
      accent: 'violet',
      iconKey: 'network',
      isCore: true,
    },
    {
      id: 'mm-wave',
      title: 'Maxwell Fields',
      subtitle: 'EM Wave Boundaries',
      tag: '#physics',
      backlinks: 4,
      x: 20,
      y: 46,
      parentId: 'mm-root',
      accent: 'sky',
      iconKey: 'atom',
      isCore: true,
    },
    {
      id: 'mm-control',
      title: 'RLC Step Response',
      subtitle: '2nd-Order Damping',
      tag: '#control',
      backlinks: 6,
      x: 52,
      y: 46,
      parentId: 'mm-root',
      dashedTo: ['mm-pid', 'mm-fft'],
      accent: 'indigo',
      iconKey: 'sigma',
      isCore: true,
    },
    {
      id: 'mm-kalman',
      title: 'Kalman Filter',
      subtitle: 'State Estimation',
      tag: '#robotics',
      backlinks: 5,
      x: 84,
      y: 46,
      parentId: 'mm-root',
      accent: 'emerald',
      iconKey: 'cpu',
      isCore: true,
    },
    {
      id: 'mm-laplace',
      title: 'Laplace Domain',
      subtitle: 's-Plane Poles',
      tag: '#math',
      backlinks: 3,
      x: 13,
      y: 74,
      parentId: 'mm-wave',
      accent: 'amber',
      iconKey: 'book',
      isCore: true,
    },
    {
      id: 'mm-pid',
      title: 'PID Loop Tuning',
      subtitle: 'Phase Margin 62°',
      tag: '#control',
      backlinks: 4,
      x: 37,
      y: 74,
      parentId: 'mm-wave',
      accent: 'rose',
      iconKey: 'branch',
      isCore: true,
    },
    {
      id: 'mm-fft',
      title: 'FFT Latency',
      subtitle: '0.42 ms Radix-2',
      tag: '#simd',
      backlinks: 3,
      x: 68,
      y: 74,
      parentId: 'mm-kalman',
      accent: 'sky',
      iconKey: 'code',
      isCore: true,
    },
    {
      id: 'mm-bode',
      title: 'Bode Plots',
      subtitle: 'Gain Crossover',
      tag: '#charts',
      backlinks: 2,
      x: 91,
      y: 74,
      parentId: 'mm-kalman',
      accent: 'violet',
      iconKey: 'file',
      isCore: true,
    },
    {
      id: 'mm-verify',
      title: 'SciPy Verification',
      subtitle: 'Unit test passed',
      tag: '#python',
      backlinks: 2,
      x: 68,
      y: 90,
      parentId: 'mm-fft',
      accent: 'emerald',
      iconKey: 'code',
      isCore: true,
    },
  ],
  knowledge: [
    {
      id: 'kg-hub',
      title: '[[First Principles]]',
      subtitle: '14 linked jottings',
      tag: '#index',
      backlinks: 14,
      x: 50,
      y: 16,
      accent: 'indigo',
      iconKey: 'network',
      isCore: true,
    },
    {
      id: 'kg-maxwell',
      title: '[[Maxwell Equations]]',
      subtitle: '5 incoming links',
      tag: '#physics',
      backlinks: 5,
      x: 20,
      y: 47,
      parentId: 'kg-hub',
      dashedTo: ['kg-rlc'],
      accent: 'sky',
      iconKey: 'atom',
      isCore: true,
    },
    {
      id: 'kg-rlc',
      title: '[[RLC Step Response]]',
      subtitle: '8 mutual links',
      tag: '#circuits',
      backlinks: 8,
      x: 52,
      y: 47,
      parentId: 'kg-hub',
      dashedTo: ['kg-pid', 'kg-kalman'],
      accent: 'violet',
      iconKey: 'sigma',
      isCore: true,
    },
    {
      id: 'kg-kalman',
      title: '[[Kalman Estimator]]',
      subtitle: '4 incoming links',
      tag: '#bayes',
      backlinks: 4,
      x: 84,
      y: 47,
      parentId: 'kg-hub',
      accent: 'emerald',
      iconKey: 'cpu',
      isCore: true,
    },
    {
      id: 'kg-pid',
      title: '[[PID Loop Tuning]]',
      subtitle: 'Closed-loop stability',
      tag: '#control',
      backlinks: 6,
      x: 30,
      y: 76,
      parentId: 'kg-maxwell',
      accent: 'amber',
      iconKey: 'branch',
      isCore: true,
    },
    {
      id: 'kg-fft',
      title: '[[FFT Benchmarks]]',
      subtitle: 'Zero-alloc DSP',
      tag: '#perf',
      backlinks: 3,
      x: 72,
      y: 76,
      parentId: 'kg-kalman',
      accent: 'rose',
      iconKey: 'code',
      isCore: true,
    },
  ],
  toolbars: [
    {
      id: 'tb-root',
      title: 'Markdown Vault',
      subtitle: 'Local-first .md',
      tag: '#vault',
      backlinks: 11,
      x: 50,
      y: 15,
      accent: 'sky',
      iconKey: 'book',
      isCore: true,
    },
    {
      id: 'tb-left',
      title: 'KaTeX Blocks',
      subtitle: 'Vector math engine',
      tag: '#latex',
      backlinks: 5,
      x: 20,
      y: 48,
      parentId: 'tb-root',
      accent: 'amber',
      iconKey: 'sigma',
      isCore: true,
    },
    {
      id: 'tb-hub',
      title: 'Graph Inspector',
      subtitle: 'Click S / M / L / Full',
      tag: '#toolbar',
      backlinks: 9,
      x: 52,
      y: 48,
      parentId: 'tb-root',
      dashedTo: ['tb-pdf', 'tb-live'],
      accent: 'indigo',
      iconKey: 'network',
      isCore: true,
    },
    {
      id: 'tb-right',
      title: 'Code Sandbox',
      subtitle: 'Python, C++, Rust',
      tag: '#runtime',
      backlinks: 4,
      x: 84,
      y: 48,
      parentId: 'tb-root',
      accent: 'emerald',
      iconKey: 'code',
      isCore: true,
    },
    {
      id: 'tb-pdf',
      title: 'Print-Ready PDF',
      subtitle: 'Smart block-breaks',
      tag: '#export',
      backlinks: 6,
      x: 31,
      y: 79,
      parentId: 'tb-left',
      accent: 'rose',
      iconKey: 'file',
      isCore: true,
    },
    {
      id: 'tb-live',
      title: 'Live Public Share',
      subtitle: '1-click web publish',
      tag: '#pro',
      backlinks: 7,
      x: 71,
      y: 79,
      parentId: 'tb-right',
      accent: 'violet',
      iconKey: 'branch',
      isCore: true,
    },
  ],
  architecture: [
    {
      id: 'ar-input',
      title: 'AI Copilot Stream',
      subtitle: 'Structured blocks',
      tag: '#input',
      backlinks: 5,
      x: 50,
      y: 16,
      accent: 'violet',
      iconKey: 'cpu',
      isCore: true,
    },
    {
      id: 'ar-md',
      title: 'Markdown AST',
      subtitle: 'Open .md + YAML',
      tag: '#parser',
      backlinks: 7,
      x: 20,
      y: 47,
      parentId: 'ar-input',
      accent: 'sky',
      iconKey: 'file',
      isCore: true,
    },
    {
      id: 'ar-engine',
      title: 'Graph Sync Engine',
      subtitle: 'Realtime backlinks',
      tag: '#core',
      backlinks: 10,
      x: 52,
      y: 47,
      parentId: 'ar-input',
      dashedTo: ['ar-pdf', 'ar-cdn'],
      accent: 'indigo',
      iconKey: 'network',
      isCore: true,
    },
    {
      id: 'ar-rls',
      title: 'Supabase RLS',
      subtitle: 'Tenant isolation',
      tag: '#security',
      backlinks: 4,
      x: 84,
      y: 47,
      parentId: 'ar-input',
      accent: 'emerald',
      iconKey: 'branch',
      isCore: true,
    },
    {
      id: 'ar-pdf',
      title: 'Typeset Print',
      subtitle: 'A4 / Letter vector',
      tag: '#pdf',
      backlinks: 3,
      x: 31,
      y: 77,
      parentId: 'ar-md',
      accent: 'amber',
      iconKey: 'book',
      isCore: true,
    },
    {
      id: 'ar-cdn',
      title: 'Edge Content API',
      subtitle: 'SHA-256 scoped keys',
      tag: '#api',
      backlinks: 5,
      x: 72,
      y: 77,
      parentId: 'ar-rls',
      accent: 'rose',
      iconKey: 'code',
      isCore: true,
    },
  ],
};

const NODE_SIZE_OPTIONS: NodeSizePreset[] = ['Icon', 'S', 'M', 'L', 'Full', 'Custom'];

const ACCENT_STYLES: Record<
  ShowcaseGraphNode['accent'],
  { lightBg: string; darkBg: string; text: string; ring: string }
> = {
  indigo: {
    lightBg: 'bg-indigo-100 text-indigo-700',
    darkBg: 'dark:bg-indigo-500/20 dark:text-indigo-300',
    text: 'text-indigo-600 dark:text-indigo-300',
    ring: 'ring-indigo-500',
  },
  sky: {
    lightBg: 'bg-sky-100 text-sky-700',
    darkBg: 'dark:bg-sky-500/20 dark:text-sky-300',
    text: 'text-sky-600 dark:text-sky-300',
    ring: 'ring-sky-500',
  },
  emerald: {
    lightBg: 'bg-emerald-100 text-emerald-700',
    darkBg: 'dark:bg-emerald-500/20 dark:text-emerald-300',
    text: 'text-emerald-600 dark:text-emerald-300',
    ring: 'ring-emerald-500',
  },
  amber: {
    lightBg: 'bg-amber-100 text-amber-700',
    darkBg: 'dark:bg-amber-500/20 dark:text-amber-300',
    text: 'text-amber-600 dark:text-amber-300',
    ring: 'ring-amber-500',
  },
  rose: {
    lightBg: 'bg-rose-100 text-rose-700',
    darkBg: 'dark:bg-rose-500/20 dark:text-rose-300',
    text: 'text-rose-600 dark:text-rose-300',
    ring: 'ring-rose-500',
  },
  violet: {
    lightBg: 'bg-violet-100 text-violet-700',
    darkBg: 'dark:bg-violet-500/20 dark:text-violet-300',
    text: 'text-violet-600 dark:text-violet-300',
    ring: 'ring-violet-500',
  },
};

function renderNodeIcon(key: ShowcaseGraphNode['iconKey'], className: string) {
  switch (key) {
    case 'atom':
      return <Atom className={className} />;
    case 'sigma':
      return <Sigma className={className} />;
    case 'cpu':
      return <Cpu className={className} />;
    case 'code':
      return <Code2 className={className} />;
    case 'book':
      return <BookOpen className={className} />;
    case 'branch':
      return <GitBranch className={className} />;
    case 'network':
      return <Network className={className} />;
    default:
      return <FileText className={className} />;
  }
}

interface GraphViewAccordionShowcaseProps {
  reducedMotion?: boolean;
  onActionCta: (mode: GraphShowcaseMode) => void;
}

export const GraphViewAccordionShowcase: React.FC<GraphViewAccordionShowcaseProps> = ({
  reducedMotion = false,
  onActionCta,
}) => {
  const { isLight } = useAppTheme();
  const [activeMode, setActiveMode] = useState<GraphShowcaseMode>('mindmap');
  const [graphsByMode, setGraphsByMode] = useState<Record<GraphShowcaseMode, ShowcaseGraphNode[]>>(
    () => ({
      mindmap: PRESET_GRAPHS.mindmap.map((n) => ({ ...n })),
      knowledge: PRESET_GRAPHS.knowledge.map((n) => ({ ...n })),
      toolbars: PRESET_GRAPHS.toolbars.map((n) => ({ ...n })),
      architecture: PRESET_GRAPHS.architecture.map((n) => ({ ...n })),
    })
  );
  const [selectedNodeId, setSelectedNodeId] = useState<string>('mm-control');
  const [nodeSize, setNodeSize] = useState<NodeSizePreset>('S');
  const [nodeShape, setNodeShape] = useState<NodeShapeStyle>('pill');
  const [shapeMenuOpen, setShapeMenuOpen] = useState(false);
  const [showDashedLinks, setShowDashedLinks] = useState(true);
  const [zoom, setZoom] = useState(1);

  const nodes = graphsByMode[activeMode];
  const selectedNode = useMemo(
    () => nodes.find((n) => n.id === selectedNodeId) || nodes[0],
    [nodes, selectedNodeId]
  );

  const handleSelectAccordion = (item: AccordionItemConfig) => {
    setActiveMode(item.id);
    const modeNodes = graphsByMode[item.id];
    const target = modeNodes.find((n) => n.id === item.defaultSelectedId) || modeNodes[0];
    setSelectedNodeId(target.id);
    setNodeSize(item.defaultSize);
    setShapeMenuOpen(false);
    setZoom(1);
  };

  const handleRenameNode = (id: string, nextTitle: string) => {
    setGraphsByMode((prev) => ({
      ...prev,
      [activeMode]: prev[activeMode].map((n) => (n.id === id ? { ...n, title: nextTitle } : n)),
    }));
  };

  const handleAddChildNode = (parent: ShowcaseGraphNode) => {
    const existingChildren = nodes.filter((n) => n.parentId === parent.id).length;
    const offsetX = (existingChildren % 2 === 0 ? -1 : 1) * (10 + existingChildren * 5);
    const nextX = Math.max(14, Math.min(86, parent.x + offsetX));
    const nextY = Math.min(91, parent.y + 23);
    const accents: ShowcaseGraphNode['accent'][] = ['indigo', 'sky', 'emerald', 'amber', 'violet'];
    const newId = `custom-${Date.now()}`;
    const childNode: ShowcaseGraphNode = {
      id: newId,
      title: activeMode === 'knowledge' ? `[[New Link ${existingChildren + 1}]]` : `Branch ${existingChildren + 1}`,
      subtitle: 'Linked child note',
      tag: parent.tag,
      backlinks: 1,
      x: nextX,
      y: nextY,
      parentId: parent.id,
      accent: accents[(nodes.length + 1) % accents.length],
      iconKey: 'file',
      isCore: false,
    };
    setGraphsByMode((prev) => ({
      ...prev,
      [activeMode]: [...prev[activeMode], childNode],
    }));
    setSelectedNodeId(newId);
  };

  const handleDeleteOrResetSelected = () => {
    if (!selectedNode) return;
    if (!selectedNode.isCore) {
      const remaining = nodes.filter(
        (n) => n.id !== selectedNode.id && n.parentId !== selectedNode.id
      );
      setGraphsByMode((prev) => ({
        ...prev,
        [activeMode]: remaining,
      }));
      setSelectedNodeId(remaining[0]?.id || '');
      return;
    }
    // Reset current graph view cleanly if user clicks trash on a core node
    const fresh = PRESET_GRAPHS[activeMode].map((n) => ({ ...n }));
    setGraphsByMode((prev) => ({
      ...prev,
      [activeMode]: fresh,
    }));
    const cfg = ACCORDION_ITEMS.find((i) => i.id === activeMode);
    setSelectedNodeId(cfg?.defaultSelectedId || fresh[0].id);
    setNodeSize(cfg?.defaultSize || 'S');
    setZoom(1);
  };

  const handleResetCanvas = () => {
    const fresh = PRESET_GRAPHS[activeMode].map((n) => ({ ...n }));
    setGraphsByMode((prev) => ({
      ...prev,
      [activeMode]: fresh,
    }));
    const cfg = ACCORDION_ITEMS.find((i) => i.id === activeMode);
    setSelectedNodeId(cfg?.defaultSelectedId || fresh[0].id);
    setNodeSize(cfg?.defaultSize || 'S');
    setNodeShape('pill');
    setShowDashedLinks(true);
    setZoom(1);
  };

  // Clamp toolbar anchor inside the dotted canvas so it never clips off the sides
  const toolbarLeftPct = Math.max(30, Math.min(70, selectedNode ? selectedNode.x : 50));
  const toolbarTopPct = Math.max(9, (selectedNode ? selectedNode.y : 46) - 18);

  const nodeById = useMemo(() => {
    const map = new Map<string, ShowcaseGraphNode>();
    nodes.forEach((n) => map.set(n.id, n));
    return map;
  }, [nodes]);

  // Smooth rounded orthogonal elbow path (matches the exact crisp hierarchy connectors in the reference)
  const buildElbowPath = (from: ShowcaseGraphNode, to: ShowcaseGraphNode) => {
    const midY = from.y + (to.y - from.y) * 0.52;
    const dx = to.x - from.x;
    const r = Math.min(3.2, Math.abs(dx) / 2, Math.abs(to.y - from.y) / 3);
    if (Math.abs(dx) < 1.2) {
      return `M ${from.x} ${from.y} L ${to.x} ${to.y}`;
    }
    const dir = dx > 0 ? 1 : -1;
    return [
      `M ${from.x} ${from.y}`,
      `L ${from.x} ${midY - r}`,
      `Q ${from.x} ${midY} ${from.x + dir * r} ${midY}`,
      `L ${to.x - dir * r} ${midY}`,
      `Q ${to.x} ${midY} ${to.x} ${midY + r}`,
      `L ${to.x} ${to.y}`,
    ].join(' ');
  };

  const buildCurvedDashedPath = (from: ShowcaseGraphNode, to: ShowcaseGraphNode) => {
    const cx = (from.x + to.x) / 2 + (to.x > from.x ? 4 : -4);
    const cy = Math.max(from.y, to.y) + 6;
    return `M ${from.x} ${from.y} Q ${cx} ${cy} ${to.x} ${to.y}`;
  };

  const nodeRadiusClass =
    nodeShape === 'card'
      ? 'rounded-2xl'
      : nodeShape === 'compact'
      ? 'rounded-xl'
      : 'rounded-full';

  const modeGuideConfig: Record<
    GraphShowcaseMode,
    { color: ComicColorKey; prefix: string; highlight: string; canvasTip: string }
  > = {
    mindmap: {
      color: 'violet',
      prefix: 'Click a bubble &',
      highlight: 'hit + to branch!',
      canvasTip: 'Rename nodes inline!',
    },
    knowledge: {
      color: 'sky',
      prefix: 'Peek inside',
      highlight: '[[wikilinks]]!',
      canvasTip: 'Click any note dot!',
    },
    toolbars: {
      color: 'amber',
      prefix: 'Squish or expand:',
      highlight: 'Icon → Full!',
      canvasTip: 'Try S / M / L / Full!',
    },
    architecture: {
      color: 'emerald',
      prefix: 'Zoom & inspect',
      highlight: 'live flows!',
      canvasTip: 'Toggle dashed links!',
    },
  };
  const activeGuide = modeGuideConfig[activeMode];

  return (
    <section
      id="graph"
      className="scroll-mt-16 border-t border-slate-200 dark:border-sky-200/[0.1] py-16 lg:py-24"
    >
      <div className="max-w-[1140px] mx-auto px-6 sm:px-10 lg:px-12 space-y-12">
        {/* Clean Editorial Header */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div className="max-w-2xl space-y-3">
            <div className="inline-flex items-center gap-2 text-xs font-medium text-indigo-600 dark:text-sky-300">
              <GitFork className="w-3.5 h-3.5" />
              <span>Graph View &amp; Contextual Toolbars</span>
            </div>
            <h2
              className="text-2xl sm:text-4xl font-semibold text-slate-950 dark:text-white tracking-tight leading-tight"
              style={{ textWrap: 'balance' }}
            >
              Shape your graph view and toolbars around how your ideas{' '}
              <SketchyCircleHighlight
                color={activeGuide.color}
                reducedMotion={reducedMotion}
                changeKey={`graph-h2-${activeMode}`}
              >
                <span>connect.</span>
              </SketchyCircleHighlight>
            </h2>
          </div>

          <ComicInlineCallout
            prefix={activeGuide.prefix}
            highlight={activeGuide.highlight}
            color={activeGuide.color}
            direction="left-down"
            arrowPosition="before"
            changeKey={`graph-callout-${activeMode}`}
            reducedMotion={reducedMotion}
          />
        </div>

        {/* 2-Column Split: Left Clean Hairline Accordion + Right Interactive Dotted Graph Canvas */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-center">
          {/* LEFT COLUMN: Editorial Accordion List */}
          <div className="lg:col-span-5 divide-y divide-slate-200 dark:divide-white/[0.1] border-t border-b border-slate-200 dark:border-white/[0.1]">
            {ACCORDION_ITEMS.map((item) => {
              const isOpen = item.id === activeMode;
              return (
                <div key={item.id} className="py-5 sm:py-6">
                  <button
                    type="button"
                    onClick={() => handleSelectAccordion(item)}
                    aria-expanded={isOpen}
                    className="w-full flex items-center justify-between gap-4 text-left cursor-pointer group"
                  >
                    <span
                      className={`text-[18px] sm:text-[20px] tracking-tight transition-colors ${
                        isOpen
                          ? 'font-semibold text-slate-950 dark:text-white'
                          : 'font-medium text-slate-600 dark:text-slate-300 group-hover:text-slate-950 dark:group-hover:text-white'
                      }`}
                    >
                      {item.title}
                    </span>
                    <span className="text-slate-500 dark:text-slate-400 group-hover:text-slate-900 dark:group-hover:text-white transition-colors shrink-0">
                      {isOpen ? (
                        <ChevronUp className="w-4 h-4" />
                      ) : (
                        <ChevronDown className="w-4 h-4" />
                      )}
                    </span>
                  </button>

                  <AnimatePresence initial={false}>
                    {isOpen && (
                      <motion.div
                        key={`body-${item.id}`}
                        initial={reducedMotion ? false : { opacity: 0, y: -4 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={reducedMotion ? undefined : { opacity: 0, y: -4 }}
                        transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                        className="pt-3 space-y-5"
                      >
                        <p className="text-[14.5px] sm:text-[15px] leading-[1.65] text-slate-600 dark:text-slate-400">
                          {item.description}
                        </p>
                        <div>
                          <button
                            type="button"
                            onClick={() => onActionCta(item.id)}
                            className="inline-flex items-center gap-1.5 text-[14.5px] font-medium text-[#5B4BFF] dark:text-[#818CF8] hover:text-[#4636EB] dark:hover:text-[#A5B4FC] hover:underline underline-offset-4 transition-colors cursor-pointer"
                          >
                            <span>{item.ctaLabel}</span>
                          </button>
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              );
            })}
          </div>

          {/* RIGHT COLUMN: Dotted Interactive Graph Canvas with Floating Dark Toolbar */}
          <div className="lg:col-span-7">
            <div
              className="relative w-full h-[460px] sm:h-[510px] rounded-[24px] border border-slate-200/90 dark:border-white/[0.1] bg-[#F7F8FA] dark:bg-[#0B0E17] shadow-[0_18px_50px_rgba(15,23,42,0.06)] dark:shadow-[0_24px_64px_rgba(0,0,0,0.65)] overflow-hidden select-none"
              style={{
                backgroundImage: isLight
                  ? 'radial-gradient(rgba(148, 163, 184, 0.42) 1px, transparent 1px)'
                  : 'radial-gradient(rgba(148, 163, 184, 0.2) 1px, transparent 1px)',
                backgroundSize: '18px 18px',
              }}
              onClick={() => setShapeMenuOpen(false)}
            >
              {/* Floating Comical Canvas Guide (Changes Color & Quip With Active Mode) */}
              <div className="pointer-events-none absolute left-4 top-3.5 z-20 hidden sm:block">
                <ComicInlineCallout
                  prefix="Psst!"
                  highlight={activeGuide.canvasTip}
                  color={activeGuide.color}
                  direction="right-down"
                  arrowPosition="after"
                  rotateClass="-rotate-2"
                  changeKey={`canvas-tip-${activeMode}-${selectedNode?.id || 'none'}`}
                  reducedMotion={reducedMotion}
                />
              </div>

              {/* Floating Dark Contextual Graph Toolbar (Anchored Above Selected Node) */}
              <motion.div
                layout={!reducedMotion}
                transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                style={{
                  left: `${toolbarLeftPct}%`,
                  top: `${toolbarTopPct}%`,
                }}
                onClick={(e) => e.stopPropagation()}
                data-keep-dark="true"
                className="absolute -translate-x-1/2 z-30 flex items-center gap-1.5 px-2 py-1.5 rounded-2xl bg-[#1D1F27] text-slate-200 border border-white/[0.1] shadow-[0_18px_40px_rgba(15,23,42,0.35)]"
              >
                {/* Node Shape / Layout Selector */}
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setShapeMenuOpen((v) => !v)}
                    title="Change node card shape"
                    className="inline-flex items-center gap-1 px-2 py-1.5 rounded-xl hover:bg-white/[0.08] text-slate-200 transition-colors cursor-pointer"
                  >
                    <Layers className="w-4 h-4 text-slate-200" />
                    <ChevronDown className="w-3 h-3 text-slate-400" />
                  </button>

                  {shapeMenuOpen && (
                    <div
                      data-keep-dark="true"
                      className="absolute left-0 top-full mt-2 w-40 rounded-xl bg-[#1D1F27] border border-white/[0.12] shadow-2xl p-1.5 z-40 space-y-0.5 text-xs"
                    >
                      {(
                        [
                          { id: 'pill', label: 'Pill nodes' },
                          { id: 'card', label: 'Rounded cards' },
                          { id: 'compact', label: 'Compact blocks' },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => {
                            setNodeShape(opt.id);
                            setShapeMenuOpen(false);
                          }}
                          className={`w-full text-left px-2.5 py-1.5 rounded-lg transition-colors cursor-pointer ${
                            nodeShape === opt.id
                              ? 'bg-[#6D5CE7] text-white font-semibold'
                              : 'text-slate-300 hover:bg-white/[0.08] hover:text-white'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                      <div className="border-t border-white/[0.08] my-1" />
                      <button
                        type="button"
                        onClick={() => {
                          setShowDashedLinks((v) => !v);
                          setShapeMenuOpen(false);
                        }}
                        className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-slate-300 hover:bg-white/[0.08] hover:text-white cursor-pointer"
                      >
                        <span>Cross-links</span>
                        <span className="text-[10px] font-mono text-indigo-300">
                          {showDashedLinks ? 'ON' : 'OFF'}
                        </span>
                      </button>
                    </div>
                  )}
                </div>

                {/* Segmented Density / Size Preset Track (Icon | S | M | L | Full | Custom) */}
                <div className="flex items-center gap-0.5 p-0.5 rounded-xl bg-white/[0.07]">
                  {NODE_SIZE_OPTIONS.map((preset) => {
                    const isActive = nodeSize === preset;
                    return (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => {
                          setNodeSize(preset);
                          if (preset === 'Custom') {
                            setShowDashedLinks((v) => !v);
                          }
                        }}
                        className={`px-2.5 py-1 rounded-lg text-[11.5px] font-medium transition-all cursor-pointer whitespace-nowrap ${
                          isActive
                            ? 'bg-[#6D5CE7] text-white font-semibold shadow-sm'
                            : 'text-slate-300 hover:text-white hover:bg-white/[0.06]'
                        }`}
                      >
                        {preset}
                      </button>
                    );
                  })}
                </div>

                {/* Delete Custom Node / Reset Graph Action */}
                <button
                  type="button"
                  onClick={handleDeleteOrResetSelected}
                  title={
                    selectedNode && !selectedNode.isCore
                      ? 'Delete selected child node'
                      : 'Reset graph layout'
                  }
                  className="p-1.5 rounded-xl text-slate-300 hover:text-rose-300 hover:bg-white/[0.08] transition-colors cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </motion.div>

              {/* Zoomable Interactive Graph Viewport */}
              <div
                className="relative w-full h-full transition-transform duration-200 ease-out"
                style={{ transform: `scale(${zoom})`, transformOrigin: '50% 50%' }}
              >
                {/* SVG Connector Edges Layer */}
                <svg
                  viewBox="0 0 100 100"
                  preserveAspectRatio="none"
                  className="absolute inset-0 w-full h-full pointer-events-none"
                >
                  {/* Hierarchical solid elbow connectors */}
                  {nodes.map((node) => {
                    if (!node.parentId) return null;
                    const parent = nodeById.get(node.parentId);
                    if (!parent) return null;
                    const isConnectedToSelection =
                      node.id === selectedNode?.id || parent.id === selectedNode?.id;
                    return (
                      <path
                        key={`edge-${parent.id}-${node.id}`}
                        d={buildElbowPath(parent, node)}
                        fill="none"
                        stroke={
                          isConnectedToSelection
                            ? isLight
                              ? '#94A3B8'
                              : '#64748B'
                            : isLight
                            ? '#CBD5E1'
                            : 'rgba(148,163,184,0.28)'
                        }
                        strokeWidth={isConnectedToSelection ? 0.42 : 0.32}
                        vectorEffect="non-scaling-stroke"
                      />
                    );
                  })}

                  {/* Secondary dashed wikilink / cross-reference edges */}
                  {showDashedLinks &&
                    nodes.map((node) =>
                      (node.dashedTo || []).map((targetId) => {
                        const target = nodeById.get(targetId);
                        if (!target) return null;
                        return (
                          <path
                            key={`dash-${node.id}-${target.id}`}
                            d={buildCurvedDashedPath(node, target)}
                            fill="none"
                            stroke={isLight ? '#CBD5E1' : 'rgba(129,140,248,0.38)'}
                            strokeWidth={0.34}
                            strokeDasharray="1.4 1.2"
                            vectorEffect="non-scaling-stroke"
                          />
                        );
                      })
                    )}
                </svg>

                {/* Interactive Pill / Card Graph Nodes */}
                {nodes.map((node) => {
                  const isSelected = selectedNode?.id === node.id;
                  const accent = ACCENT_STYLES[node.accent];
                  const isIconOnly = nodeSize === 'Icon';
                  const showSubtitle =
                    nodeSize === 'M' || nodeSize === 'L' || nodeSize === 'Full';
                  const showMetaFooter = nodeSize === 'L' || nodeSize === 'Full';

                  return (
                    <div
                      key={node.id}
                      style={{
                        left: `${node.x}%`,
                        top: `${node.y}%`,
                      }}
                      className={`absolute -translate-x-1/2 -translate-y-1/2 ${
                        isSelected ? 'z-20' : 'z-10'
                      }`}
                    >
                      <motion.div
                        layout={!reducedMotion}
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedNodeId(node.id);
                        }}
                        className={`relative transition-all duration-150 cursor-pointer ${nodeRadiusClass} ${
                          isSelected
                            ? 'p-[3px] bg-white/70 dark:bg-indigo-500/15 ring-2 ring-slate-300 dark:ring-indigo-400/60 shadow-[0_14px_34px_rgba(15,23,42,0.12)] dark:shadow-[0_14px_36px_rgba(0,0,0,0.65)]'
                            : ''
                        }`}
                      >
                        <div
                          className={`flex items-center gap-2.5 bg-white dark:bg-[#131826] border transition-colors ${nodeRadiusClass} ${
                            isSelected
                              ? 'border-slate-300 dark:border-indigo-400/50'
                              : 'border-slate-200/90 dark:border-white/[0.1] hover:border-slate-300 dark:hover:border-white/[0.22] shadow-[0_6px_18px_rgba(15,23,42,0.05)] dark:shadow-[0_8px_22px_rgba(0,0,0,0.4)]'
                          } ${
                            isIconOnly
                              ? 'p-2'
                              : showMetaFooter
                              ? 'px-3.5 py-2.5 min-w-[172px]'
                              : showSubtitle
                              ? 'px-3 py-2 min-w-[148px]'
                              : 'pl-2 pr-3.5 py-1.5'
                          }`}
                        >
                          {/* Circular Node Category Badge */}
                          <div
                            className={`rounded-full flex items-center justify-center shrink-0 transition-all ${
                              accent.lightBg
                            } ${accent.darkBg} ${
                              isSelected
                                ? `ring-2 ${accent.ring} ring-offset-2 ring-offset-white dark:ring-offset-[#131826]`
                                : ''
                            } ${isIconOnly ? 'w-9 h-9' : 'w-8 h-8'}`}
                          >
                            {renderNodeIcon(node.iconKey, 'w-4 h-4')}
                          </div>

                          {/* Node Label / Inline Editor */}
                          {!isIconOnly && (
                            <div className="min-w-0 text-left">
                              {isSelected ? (
                                <input
                                  type="text"
                                  value={node.title}
                                  onChange={(e) => handleRenameNode(node.id, e.target.value)}
                                  onClick={(e) => e.stopPropagation()}
                                  aria-label="Edit node title"
                                  className="w-[122px] sm:w-[136px] text-[12.5px] font-semibold text-slate-900 dark:text-white bg-indigo-50/70 dark:bg-indigo-500/15 px-1.5 py-0.5 rounded-md focus:outline-none focus:ring-1 focus:ring-[#6D5CE7]"
                                />
                              ) : (
                                <div className="text-[12.5px] font-medium text-slate-800 dark:text-slate-100 whitespace-nowrap max-w-[130px] truncate">
                                  {node.title}
                                </div>
                              )}

                              {showSubtitle && (
                                <div className="text-[10.5px] text-slate-500 dark:text-slate-400 truncate max-w-[140px] mt-0.5">
                                  {node.subtitle}
                                </div>
                              )}

                              {showMetaFooter && (
                                <div className="flex items-center gap-2 mt-1.5 pt-1 border-t border-slate-100 dark:border-white/[0.08] text-[10px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                                  <span className={accent.text}>{node.tag}</span>
                                  <span>·</span>
                                  <span>{node.backlinks} links</span>
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      </motion.div>

                      {/* Floating '+' Spawn Child Branch Affordance Below Selected Node */}
                      {isSelected && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleAddChildNode(node);
                          }}
                          title="Add connected child node"
                          className="absolute left-1/2 -translate-x-1/2 -bottom-7 w-6 h-6 rounded-full bg-slate-500/80 dark:bg-indigo-500 hover:bg-[#6D5CE7] text-white flex items-center justify-center shadow-md transition-transform hover:scale-110 cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Subtle Bottom-Left Mode Hint & Bottom-Right Graph Zoom Toolbar */}
              <div className="absolute left-4 bottom-3.5 z-20 hidden sm:flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400 bg-white/85 dark:bg-[#131826]/85 backdrop-blur-md px-3 py-1.5 rounded-xl border border-slate-200/80 dark:border-white/[0.08]">
                <SlidersHorizontal className="w-3 h-3 text-indigo-500 dark:text-indigo-400" />
                <span>Click any node to rename · Press + to branch</span>
              </div>

              <div className="absolute right-4 bottom-3.5 z-20 flex items-center gap-1 bg-white/90 dark:bg-[#131826]/90 backdrop-blur-md p-1 rounded-xl border border-slate-200/90 dark:border-white/[0.1] shadow-sm text-slate-600 dark:text-slate-300">
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.max(0.75, +(z - 0.1).toFixed(2)))}
                  title="Zoom out"
                  className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-white/[0.08] cursor-pointer transition-colors"
                >
                  <ZoomOut className="w-3.5 h-3.5" />
                </button>
                <span className="px-1.5 text-[11px] font-mono tabular-nums text-slate-700 dark:text-slate-200">
                  {Math.round(zoom * 100)}%
                </span>
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.min(1.25, +(z + 0.1).toFixed(2)))}
                  title="Zoom in"
                  className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-white/[0.08] cursor-pointer transition-colors"
                >
                  <ZoomIn className="w-3.5 h-3.5" />
                </button>
                <div className="w-px h-3.5 bg-slate-200 dark:bg-white/[0.1] mx-0.5" />
                <button
                  type="button"
                  onClick={() => setZoom(1)}
                  title="Fit graph"
                  className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-white/[0.08] cursor-pointer transition-colors"
                >
                  <Maximize2 className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={handleResetCanvas}
                  title="Reset demo graph"
                  className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-white/[0.08] cursor-pointer transition-colors"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
