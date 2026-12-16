import React, { useState, useEffect, useLayoutEffect, useRef } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  PaintBucket,
  ChevronDown,
  Bold,
  Italic,
  Underline,
  Strikethrough,
  Highlighter,
  AlignLeft,
  AlignCenter,
  AlignRight,
  Link as LinkIcon,
  Square,
  Image as ImageIcon,
  Paperclip,
  Plus,
  Trash2,
  BookmarkCheck,
  Sigma,
  BookOpen,
  X,
  Table as TableIcon,
  BarChart2,
  PieChart,
  TrendingUp,
  Grid3X3,
  Search,
  Check,
  Type,
  Maximize2,
  Sparkles,
  Quote,
  ArrowRightLeft,
  Heading1,
  Heading2,
  Heading3,
  Code2,
  AlertCircle,
  CheckSquare,
  FileText,
  ChevronUp,
  Copy,
  MoreHorizontal,
  GripVertical,
  Link2,
  HelpCircle,
  AppWindow,
  SlidersHorizontal,
} from 'lucide-react';
import { BlockType } from '../types';
import { KatexRenderer } from './KatexRenderer';
import { FONT_LIBRARY, ensureFontLoaded, FontOption } from '../lib/fonts';
import { FontSizeEditor } from './FontSizeEditor';

export interface FormattingToolbarProps {
  // Current values
  fontFamily?: string;
  fontSize?: string; // e.g. '14px', '16px', '18px', '24px' or 'Small', 'Medium', 'Large'
  isBold?: boolean;
  isItalic?: boolean;
  isUnderline?: boolean;
  isStrikethrough?: boolean;
  textAlign?: 'left' | 'center' | 'right';
  bgColor?: string;
  color?: string;
  
  // Callbacks
  onChangeFontFamily?: (font: string) => void;
  onChangeFontSize?: (size: string) => void;
  onToggleBold?: () => void;
  onToggleItalic?: () => void;
  onToggleUnderline?: () => void;
  onToggleStrikethrough?: () => void;
  onToggleHighlight?: () => void;
  onChangeTextAlign?: (align: 'left' | 'center' | 'right') => void;
  onChangeBgColor?: (color: string) => void;
  onAttachLink?: () => void;
  onAttachImage?: () => void;
  onAttachFile?: () => void;
  onAddChild?: () => void;
  onDelete?: () => void;
  onChangeShapeRadius?: (radius: 'S' | 'M' | 'L' | 'Rnd') => void;
  onInsertCitation?: (url?: string, title?: string, note?: string) => void;
  onInsertLatex?: (latexFormula?: string) => void;
  onToggleQuickRefSidebar?: () => void;
  onInsertTable?: (rows?: number, cols?: number) => void;
  onModifyTableRowsCols?: (action: 'addRow' | 'removeRow' | 'addCol' | 'removeCol') => void;
  onOpenImagenModal?: () => void;
  onInsertChart?: (chartType?: 'bar' | 'line' | 'pie', title?: string) => void;
  onFitToPage?: () => void;
  currentBlockType?: BlockType;
  headingLevel?: number;
  onTransformBlockType?: (newType: BlockType, extra?: any) => void;
  onMoveBlockUp?: () => void;
  onMoveBlockDown?: () => void;
  canMoveUp?: boolean;
  canMoveDown?: boolean;
  onDuplicateBlock?: () => void;
  isFullWidth?: boolean;
  onToggleSelectBatch?: () => void;
  isBatchSelected?: boolean;
  onCopyRefId?: () => void;
  copiedRefId?: boolean;
  allDocs?: { id: string; title: string; tags?: string[] }[];
  onInsertWikilink?: (targetTitle: string) => void;
  onCreateAndLinkJotting?: (title: string) => void;
  onOpenBlockCraft?: () => void;
  isBlockCraftOpen?: boolean;

  // Placement mode: 'node' (attached directly touching node top) or 'block' (attached to document block top border)
  variant?: 'node' | 'block';
}

const COLOR_SWATCHES = [
  '#ef4444', '#f59e0b', '#eab308', '#10b981', '#06b6d4', '#3b82f6', '#6366f1', '#a855f7',
  '#ec4899', '#18191c', '#27272a', '#3f3f46', '#71717a', '#ffffff', '#25272c', '#0f172a'
];

export const COLOR_PRESET_ITEMS = [
  { id: 'rose', label: 'Rose', color: '#f43f5e' },
  { id: 'amber', label: 'Amber', color: '#f59e0b' },
  { id: 'yellow', label: 'Yellow', color: '#eab308' },
  { id: 'emerald', label: 'Emerald', color: '#10b981' },
  { id: 'cyan', label: 'Cyan', color: '#06b6d4' },
  { id: 'indigo', label: 'Indigo', color: '#6366f1' },
  { id: 'purple', label: 'Purple', color: '#a855f7' },
  { id: 'slate', label: 'Slate', color: '#64748b' },
];

export const DEEP_TONES = [
  { label: 'Midnight', color: '#090a0f' },
  { label: 'Charcoal', color: '#181920' },
  { label: 'Deep Blue', color: '#0f172a' },
  { label: 'Dark Emerald', color: '#062e24' },
  { label: 'Wine', color: '#280d19' },
  { label: 'Espresso', color: '#24160d' },
  { label: 'Dark Violet', color: '#1c0d28' },
  { label: 'Carbon', color: '#22252b' },
];

const FONT_SIZES = ['12px', '14px', '16px', '18px', '20px', '24px', '28px', '32px', '40px', '48px'];

export const FloatingFormattingToolbar: React.FC<FormattingToolbarProps> = ({
  fontFamily = 'Plus Jakarta Sans',
  fontSize = '16px',
  isBold = false,
  isItalic = false,
  isUnderline = false,
  isStrikethrough = false,
  textAlign = 'center',
  bgColor,
  color,
  onChangeFontFamily,
  onChangeFontSize,
  onToggleBold,
  onToggleItalic,
  onToggleUnderline,
  onToggleStrikethrough,
  onToggleHighlight,
  onChangeTextAlign,
  onChangeBgColor,
  onAttachLink,
  onAttachImage,
  onAttachFile,
  onAddChild,
  onDelete,
  onChangeShapeRadius,
  onInsertCitation,
  onInsertLatex,
  onToggleQuickRefSidebar,
  onInsertTable,
  onModifyTableRowsCols,
  onOpenImagenModal,
  onInsertChart,
  onFitToPage,
  currentBlockType,
  headingLevel,
  onTransformBlockType,
  onMoveBlockUp,
  onMoveBlockDown,
  canMoveUp,
  canMoveDown,
  onDuplicateBlock,
  isFullWidth,
  onToggleSelectBatch,
  isBatchSelected,
  onCopyRefId,
  copiedRefId,
  allDocs = [],
  onInsertWikilink,
  onCreateAndLinkJotting,
  onOpenBlockCraft,
  isBlockCraftOpen = false,
  variant = 'node',
}) => {
  const [activeDropdown, setActiveDropdown] = useState<
    'font' | 'size' | 'color' | 'fill' | 'align' | 'shape' | 'textStyles' | 'citation' | 'latex' | 'table' | 'chart' | 'transform' | 'wikilink' | 'more' | null
  >(null);

  const [customColorInput, setCustomColorInput] = useState('#6366f1');
  const [citeTitle, setCiteTitle] = useState('');
  const [citeUrl, setCiteUrl] = useState('');
  const [citeNote, setCiteNote] = useState('');
  const [jottingSearch, setJottingSearch] = useState('');

  const [latexInput, setLatexInput] = useState('\\int_{0}^{\\infty} e^{-x^2} dx = \\frac{\\sqrt{\\pi}}{2}');

  const [tableRows, setTableRows] = useState(3);
  const [tableCols, setTableCols] = useState(3);

  const [selectedChartType, setSelectedChartType] = useState<'bar' | 'line' | 'pie'>('bar');
  const [chartTitleInput, setChartTitleInput] = useState('');

  const [fontSearch, setFontSearch] = useState('');
  const [fontCategoryFilter, setFontCategoryFilter] = useState<string>('All');

  const toolbarRef = useRef<HTMLDivElement>(null);
  const [flipBelow, setFlipBelow] = useState(false);
  const [pinInsideTop, setPinInsideTop] = useState(false);
  const [openDropdownUp, setOpenDropdownUp] = useState(variant !== 'block');

  useLayoutEffect(() => {
    if (variant !== 'block') {
      setFlipBelow(false);
      setPinInsideTop(false);
      return;
    }

    const evaluatePlacement = () => {
      const toolbarEl = toolbarRef.current;
      const parentBlock = toolbarEl?.parentElement;
      if (!parentBlock) return;

      let scrollParent: HTMLElement | null = parentBlock.parentElement;
      while (scrollParent && scrollParent !== document.body) {
        const overflowY = window.getComputedStyle(scrollParent).overflowY;
        if (overflowY === 'auto' || overflowY === 'scroll') break;
        scrollParent = scrollParent.parentElement;
      }

      const scrollTopEdge = scrollParent ? scrollParent.getBoundingClientRect().top : 0;
      const parentRect = parentBlock.getBoundingClientRect();
      const topClearance = parentRect.top - scrollTopEdge;

      if (topClearance < 52) {
        if (parentRect.height > 200) {
          setPinInsideTop(true);
          setFlipBelow(false);
        } else {
          setPinInsideTop(false);
          setFlipBelow(true);
        }
      } else {
        setPinInsideTop(false);
        setFlipBelow(false);
      }
    };

    evaluatePlacement();
    window.addEventListener('scroll', evaluatePlacement, true);
    window.addEventListener('resize', evaluatePlacement);
    return () => {
      window.removeEventListener('scroll', evaluatePlacement, true);
      window.removeEventListener('resize', evaluatePlacement);
    };
  }, [variant, currentBlockType]);

  useLayoutEffect(() => {
    if (!activeDropdown || !toolbarRef.current) return;
    const rect = toolbarRef.current.getBoundingClientRect();
    if (variant === 'block') {
      const spaceBelow = window.innerHeight - rect.bottom;
      setOpenDropdownUp(spaceBelow < 320 && rect.top > 340);
    } else {
      setOpenDropdownUp(rect.top > 320);
    }
  }, [activeDropdown, variant]);

  // Close dropdown when clicking outside
  useEffect(() => {
    const handleDocumentClick = (e: MouseEvent) => {
      if (toolbarRef.current && !toolbarRef.current.contains(e.target as Node)) {
        setActiveDropdown(null);
      }
    };
    if (activeDropdown) {
      document.addEventListener('mousedown', handleDocumentClick);
    }
    return () => {
      document.removeEventListener('mousedown', handleDocumentClick);
    };
  }, [activeDropdown]);

  // Preload fonts for preview
  useEffect(() => {
    if (activeDropdown === 'font') {
      FONT_LIBRARY.slice(0, 15).forEach(f => ensureFontLoaded(f));
    }
  }, [activeDropdown]);

  const toggleDropdown = (name: typeof activeDropdown) => {
    setActiveDropdown(prev => (prev === name ? null : name));
  };

  // Keep selection active on textarea by preventing default on mouse down
  const handlePreventBlur = (e: React.MouseEvent) => {
    e.preventDefault();
  };

  const dropdownPos = openDropdownUp ? 'bottom-full mb-2' : 'top-full mt-2';
  const dropdownCenterPos = openDropdownUp
    ? 'bottom-full mb-2.5 left-1/2 -translate-x-1/2'
    : 'top-full mt-2 left-1/2 -translate-x-1/2';
  const dropdownRightPos = openDropdownUp ? 'bottom-full mb-2 right-0' : 'top-full mt-2 right-0';

  const renderBlockTypeIcon = (type?: BlockType, hLevel?: number) => {
    if (type === 'heading') {
      if ((hLevel || 1) === 2) return <Heading2 className="w-3.5 h-3.5 text-indigo-300 shrink-0" />;
      if ((hLevel || 1) === 3) return <Heading3 className="w-3.5 h-3.5 text-indigo-300 shrink-0" />;
      return <Heading1 className="w-3.5 h-3.5 text-indigo-300 shrink-0" />;
    }
    if (type === 'quote') return <Quote className="w-3.5 h-3.5 text-indigo-300 shrink-0" />;
    if (type === 'callout') return <AlertCircle className="w-3.5 h-3.5 text-indigo-300 shrink-0" />;
    if (type === 'code') return <Code2 className="w-3.5 h-3.5 text-indigo-300 shrink-0" />;
    if (type === 'todo') return <CheckSquare className="w-3.5 h-3.5 text-indigo-300 shrink-0" />;
    if (type === 'latex') return <Sigma className="w-3.5 h-3.5 text-amber-400 shrink-0" />;
    if (type === 'table') return <TableIcon className="w-3.5 h-3.5 text-cyan-400 shrink-0" />;
    if (type === 'question') return <HelpCircle className="w-3.5 h-3.5 text-blue-400 shrink-0" />;
    if (type === 'interactive') return <AppWindow className="w-3.5 h-3.5 text-sky-400 shrink-0" />;
    return <FileText className="w-3.5 h-3.5 text-indigo-300 shrink-0" />;
  };

  const blockTypeLabel =
    currentBlockType === 'heading'
      ? `Heading ${headingLevel || 1}`
      : currentBlockType
      ? currentBlockType.charAt(0).toUpperCase() + currentBlockType.slice(1)
      : 'Turn into';

  return (
    <div
      ref={toolbarRef}
      className={`z-50 bg-white/95 dark:bg-[#1e2029]/95 border border-slate-200 dark:border-neutral-700/80 text-slate-900 dark:text-white shadow-xl dark:shadow-2xl backdrop-blur-xl animate-in fade-in zoom-in-95 duration-150 select-none ${
        variant === 'node'
          ? 'absolute -top-[52px] left-1/2 -translate-x-1/2 whitespace-nowrap rounded-2xl px-2 py-1 flex items-center gap-0.5 border-slate-200 dark:border-neutral-700'
          : `absolute ${
              pinInsideTop
                ? 'top-2 left-2'
                : flipBelow
                ? 'top-full mt-1.5 left-0'
                : 'bottom-full mb-1.5 left-0'
            } w-max max-w-[min(90vw,calc(100vw-6rem))] md:max-w-[780px] rounded-2xl px-1.5 py-1 flex flex-wrap md:flex-nowrap items-center justify-between gap-0.5 shadow-xl dark:shadow-2xl overflow-visible`
      }`}
      onClick={(e) => e.stopPropagation()}
      onMouseDown={handlePreventBlur}
    >
      <div className="flex flex-wrap md:flex-nowrap items-center gap-0.5 min-w-0 overflow-visible">
        {/* Turn into / Transform Block Dropdown (Icon + Chevron only) */}
        {onTransformBlockType && (
          <div className="relative shrink-0">
            <button
              onMouseDown={handlePreventBlur}
              onClick={() => toggleDropdown('transform')}
              className="p-1.5 bg-indigo-50 dark:bg-indigo-950/60 hover:bg-indigo-100 dark:hover:bg-indigo-900/80 border border-indigo-200 dark:border-indigo-500/40 rounded-xl text-indigo-700 dark:text-indigo-300 hover:text-indigo-900 dark:hover:text-white flex items-center gap-0.5 transition-all cursor-pointer shadow-xs"
              title={`Block Type: ${blockTypeLabel} (Click to transform)`}
            >
              {renderBlockTypeIcon(currentBlockType, headingLevel)}
              <ChevronDown
                className={`w-2.5 h-2.5 text-indigo-500 dark:text-indigo-400/80 transition-transform ${
                  activeDropdown === 'transform' ? 'rotate-180 text-indigo-900 dark:text-white' : ''
                }`}
              />
            </button>

            <AnimatePresence>
              {activeDropdown === 'transform' && (
                <motion.div
                  initial={{ opacity: 0, scale: 0.95, y: variant === 'block' ? 6 : -6 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.95, y: variant === 'block' ? 6 : -6 }}
                  transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                  className={`absolute ${dropdownPos} left-0 z-50 bg-white dark:bg-[#16171b]/95 border border-slate-200 dark:border-neutral-700/90 rounded-2xl p-2.5 shadow-2xl w-60 space-y-1 text-xs backdrop-blur-xl ring-1 ring-slate-200/70 dark:ring-white/10`}
                >
                  <div className="px-2 py-1 text-[10px] font-bold text-slate-500 dark:text-neutral-400 uppercase tracking-wider border-b border-slate-200 dark:border-neutral-800">
                    Transform Block To:
                  </div>
                  {([
                    { type: 'paragraph' as BlockType, label: 'Paragraph (Text)', icon: FileText, desc: 'Standard narrative text' },
                    { type: 'heading' as BlockType, label: 'Heading 1', icon: Heading1, extra: { headingLevel: 1 as const }, desc: 'Large section heading' },
                    { type: 'heading' as BlockType, label: 'Heading 2', icon: Heading2, extra: { headingLevel: 2 as const }, desc: 'Medium subsection' },
                    { type: 'heading' as BlockType, label: 'Heading 3', icon: Heading3, extra: { headingLevel: 3 as const }, desc: 'Small subsection' },
                    { type: 'quote' as BlockType, label: 'Quote Block', icon: Quote, desc: 'Styled quotation with citation' },
                    { type: 'callout' as BlockType, label: 'Callout Note', icon: AlertCircle, extra: { calloutType: 'note' as const }, desc: 'Highlighted alert box' },
                    { type: 'code' as BlockType, label: 'Code Block', icon: Code2, extra: { language: 'python' as const }, desc: 'Live code sandbox' },
                    { type: 'todo' as BlockType, label: 'To-Do Task', icon: CheckSquare, extra: { checked: false }, desc: 'Checkbox list item' },
                    { type: 'latex' as BlockType, label: 'LaTeX Equation', icon: Sigma, desc: 'Math formula renderer' },
                    { type: 'table' as BlockType, label: 'Data Table', icon: TableIcon, desc: 'Structured grid table' },
                    { type: 'question' as BlockType, label: 'Question Accordion', icon: HelpCircle, desc: 'Collapsible Q&A with Markdown & LaTeX' },
                  ] as Array<{ type: BlockType; label: string; icon: any; desc: string; extra?: any }>).map((opt) => {
                    const Icon = opt.icon;
                    const isCurrent =
                      currentBlockType === opt.type &&
                      (opt.type !== 'heading' || (headingLevel || 1) === (opt.extra?.headingLevel || 1));
                    return (
                      <button
                        key={opt.label}
                        type="button"
                        onMouseDown={handlePreventBlur}
                        onClick={() => {
                          onTransformBlockType(opt.type, opt.extra);
                          setActiveDropdown(null);
                        }}
                        className={`w-full text-left px-2.5 py-1.5 rounded-xl hover:bg-neutral-800 flex items-center gap-2 cursor-pointer transition-colors ${
                          isCurrent ? 'bg-indigo-600/20 text-indigo-300 border border-indigo-500/40 font-bold' : 'text-neutral-200 hover:text-white'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
                        <div className="flex flex-col min-w-0">
                          <span className="font-semibold text-xs truncate">{opt.label}</span>
                          <span className="text-[10px] text-neutral-400 truncate">{opt.desc}</span>
                        </div>
                        {isCurrent && <Check className="w-3 h-3 text-indigo-400 ml-auto shrink-0" />}
                      </button>
                    );
                  })}
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        )}

        {/* 1. Fill / Paint Bucket */}
        <div className="relative">
          <button
            onMouseDown={handlePreventBlur}
            onClick={() => toggleDropdown('fill')}
            className={`p-1.5 rounded-xl transition-colors cursor-pointer flex items-center gap-1 ${
              bgColor && bgColor !== 'transparent' && bgColor !== 'default'
                ? 'bg-indigo-600/30 text-indigo-300 border border-indigo-500/40'
                : 'hover:bg-slate-100 dark:hover:bg-neutral-800 text-slate-700 dark:text-neutral-300 hover:text-slate-950 dark:hover:text-white'
            }`}
            title="Fill & Background Color"
          >
            <PaintBucket className="w-3.5 h-3.5 text-amber-400" />
            {bgColor && bgColor !== 'transparent' && bgColor !== 'default' && (
              <span
                className="w-1.5 h-1.5 rounded-full ring-1 ring-white/50"
                style={{ backgroundColor: bgColor.startsWith('#') ? bgColor : '#818cf8' }}
              />
            )}
          </button>

          <AnimatePresence>
            {activeDropdown === 'fill' && (
              <motion.div
                initial={{ opacity: 0, scale: 0.95, y: variant === 'block' ? 6 : -6 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.95, y: variant === 'block' ? 6 : -6 }}
                transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                className={`absolute ${dropdownPos} left-0 z-50 bg-white dark:bg-[#16171b]/98 border border-slate-200 dark:border-neutral-700/90 rounded-2xl p-3 shadow-2xl w-72 space-y-3 backdrop-blur-xl ring-1 ring-white/10`}
              >
                <div className="flex items-center justify-between border-b border-neutral-800 pb-2">
                  <span className="text-[10px] font-bold text-neutral-300 uppercase tracking-wider flex items-center gap-1.5">
                    <PaintBucket className="w-3.5 h-3.5 text-amber-400" />
                    Block Background Color
                  </span>
                  <button
                    type="button"
                    onMouseDown={handlePreventBlur}
                    onClick={() => {
                      if (onChangeBgColor) onChangeBgColor('transparent');
                      setActiveDropdown(null);
                    }}
                    className="text-[10px] text-neutral-400 hover:text-white px-2 py-0.5 rounded-lg hover:bg-neutral-800 transition-colors cursor-pointer border border-neutral-800"
                    title="Reset to default background"
                  >
                    Reset None
                  </button>
                </div>

                {/* Preset Accent Tints */}
                <div className="space-y-1.5">
                  <span className="text-[10px] text-neutral-400 font-semibold block">Accent Tints</span>
                  <div className="grid grid-cols-4 gap-1.5">
                    {COLOR_PRESET_ITEMS.map((p) => {
                      const isSelected = bgColor === p.id || bgColor === p.color;
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onMouseDown={handlePreventBlur}
                          onClick={() => {
                            if (onChangeBgColor) onChangeBgColor(p.id);
                            setActiveDropdown(null);
                          }}
                          className={`px-2 py-1.5 rounded-xl border text-[11px] font-medium flex items-center gap-1.5 transition-all cursor-pointer ${
                            isSelected
                              ? 'border-indigo-400 bg-indigo-950/60 text-white font-bold ring-1 ring-indigo-400'
                              : 'border-neutral-800 bg-neutral-900/80 text-neutral-300 hover:bg-neutral-800 hover:text-white'
                          }`}
                        >
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0 shadow-xs"
                            style={{ backgroundColor: p.color }}
                          />
                          <span className="truncate">{p.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Deep Dark Shades */}
                <div className="space-y-1.5">
                  <span className="text-[10px] text-neutral-400 font-semibold block">Card & Deep Shades</span>
                  <div className="grid grid-cols-4 gap-1.5">
                    {DEEP_TONES.map((d) => {
                      const isSelected = bgColor === d.color;
                      return (
                        <button
                          key={d.color}
                          type="button"
                          onMouseDown={handlePreventBlur}
                          onClick={() => {
                            if (onChangeBgColor) onChangeBgColor(d.color);
                            setActiveDropdown(null);
                          }}
                          className={`px-2 py-1 rounded-xl border text-[10px] font-medium flex items-center gap-1.5 transition-all cursor-pointer ${
                            isSelected
                              ? 'border-indigo-400 bg-neutral-800 text-white font-bold ring-1 ring-indigo-400'
                              : 'border-neutral-800/80 bg-neutral-900/60 text-neutral-300 hover:bg-neutral-800 hover:text-white'
                          }`}
                        >
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0 border border-neutral-700"
                            style={{ backgroundColor: d.color }}
                          />
                          <span className="truncate">{d.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Swatches palette */}
                <div className="space-y-1.5">
                  <span className="text-[10px] text-neutral-400 font-semibold block">Color Swatches</span>
                  <div className="grid grid-cols-8 gap-1.5">
                    {COLOR_SWATCHES.map((swatch) => {
                      const isSelected = bgColor === swatch;
                      return (
                        <button
                          key={swatch}
                          type="button"
                          onMouseDown={handlePreventBlur}
                          onClick={() => {
                            if (onChangeBgColor) onChangeBgColor(swatch);
                            setActiveDropdown(null);
                          }}
                          className={`w-5 h-5 rounded-md border hover:scale-110 transition-transform cursor-pointer relative flex items-center justify-center ${
                            isSelected ? 'border-white ring-2 ring-indigo-500 scale-105' : 'border-neutral-700/80'
                          }`}
                          style={{ backgroundColor: swatch }}
                          title={swatch}
                        >
                          {isSelected && <Check className="w-3 h-3 text-white drop-shadow-md stroke-[3]" />}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Custom Color Input */}
                <div className="pt-2 border-t border-neutral-800 flex items-center gap-2">
                  <label className="relative flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="color"
                      value={customColorInput}
                      onChange={(e) => setCustomColorInput(e.target.value)}
                      className="w-6 h-6 rounded-lg cursor-pointer bg-transparent border-0 p-0 overflow-hidden"
                    />
                    <span className="text-[10px] font-mono text-neutral-400">Custom:</span>
                  </label>
                  <input
                    type="text"
                    value={customColorInput}
                    onChange={(e) => setCustomColorInput(e.target.value)}
                    placeholder="#000000"
                    className="w-20 bg-slate-50 dark:bg-black border border-slate-200 dark:border-neutral-800 rounded-lg px-2 py-0.5 text-xs text-white font-mono uppercase focus:outline-none focus:border-indigo-500"
                  />
                  <button
                    type="button"
                    onMouseDown={handlePreventBlur}
                    onClick={() => {
                      if (onChangeBgColor) onChangeBgColor(customColorInput);
                      setActiveDropdown(null);
                    }}
                    className="ml-auto px-2.5 py-1 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg text-xs font-semibold cursor-pointer transition-colors shadow-xs"
                  >
                    Apply
                  </button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Text formatting controls (Font family, size, bold) */}
        <div className="w-px h-4 bg-slate-200 dark:bg-neutral-800 my-auto" />

            {/* 2. Font Family 'Aa <fontName> ⌄' (Keep Font Face label) */}
            <div className="relative shrink-0">
              <button
                onMouseDown={handlePreventBlur}
                onClick={() => toggleDropdown('font')}
                className="px-1.5 py-1 hover:bg-neutral-800 rounded-xl text-xs font-medium text-neutral-200 hover:text-white flex items-center gap-1 cursor-pointer"
                title={`Font Family: ${fontFamily}`}
              >
                <span className="font-semibold text-indigo-400 text-[11px]">Aa</span>
                <span className="max-w-[88px] truncate text-[11px] font-sans">{fontFamily}</span>
                <ChevronDown className="w-2.5 h-2.5 text-neutral-400 shrink-0" />
              </button>

              <AnimatePresence>
                {activeDropdown === 'font' && (
                  <motion.div
                    initial={{ opacity: 0, scale: 0.95, y: variant === 'block' ? 6 : -6 }}
                    animate={{ opacity: 1, scale: 1, y: 0 }}
                    exit={{ opacity: 0, scale: 0.95, y: variant === 'block' ? 6 : -6 }}
                    transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                    className={`absolute ${dropdownPos} left-0 z-50 bg-white dark:bg-[#16171b]/98 border border-slate-200 dark:border-neutral-700/90 rounded-2xl p-2.5 shadow-2xl w-72 space-y-2 text-xs backdrop-blur-xl ring-1 ring-white/10`}
                  >
                    <div className="flex items-center justify-between border-b border-neutral-800 pb-1.5">
                      <span className="text-[10px] font-bold text-indigo-400 uppercase tracking-wider flex items-center gap-1">
                        <Type className="w-3.5 h-3.5" />
                        Font Family Library
                      </span>
                      <span className="text-[10px] text-neutral-500 font-mono">{FONT_LIBRARY.length} Fonts</span>
                    </div>

                    {/* Search Input */}
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-neutral-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        placeholder="Search font..."
                        value={fontSearch}
                        onChange={(e) => setFontSearch(e.target.value)}
                        onMouseDown={(e) => e.stopPropagation()}
                        onClick={(e) => e.stopPropagation()}
                        className="w-full bg-slate-50 dark:bg-black border border-slate-200 dark:border-neutral-800 rounded-xl pl-8 pr-2.5 py-1 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500"
                      />
                    </div>

                    {/* Category Filter Chips */}
                    <div className="flex items-center gap-1 overflow-x-auto pb-1 no-scrollbar text-[10px]">
                      {['All', 'Sans-Serif', 'Serif', 'Monospace', 'Handwriting', 'Display'].map((cat) => (
                        <button
                          key={cat}
                          onMouseDown={handlePreventBlur}
                          onClick={() => setFontCategoryFilter(cat)}
                          className={`px-2 py-0.5 rounded-lg whitespace-nowrap transition-colors cursor-pointer ${
                            fontCategoryFilter === cat
                              ? 'bg-indigo-600 text-white font-bold'
                              : 'bg-neutral-900 text-neutral-400 hover:text-white'
                          }`}
                        >
                          {cat}
                        </button>
                      ))}
                    </div>

                    {/* Scrollable Font List */}
                    <div className="max-h-56 overflow-y-auto space-y-1 pr-1 border-t border-neutral-800/80 pt-1.5">
                      {FONT_LIBRARY.filter((f) => {
                        const matchesCat = fontCategoryFilter === 'All' || f.category === fontCategoryFilter;
                        const matchesSearch = f.name.toLowerCase().includes(fontSearch.toLowerCase());
                        return matchesCat && matchesSearch;
                      }).map((f) => {
                        const isSelected = fontFamily.toLowerCase() === f.name.toLowerCase() || fontFamily.includes(f.name);
                        return (
                          <button
                            key={f.name}
                            onMouseDown={handlePreventBlur}
                            onClick={() => {
                              ensureFontLoaded(f);
                              if (onChangeFontFamily) onChangeFontFamily(f.name);
                              setActiveDropdown(null);
                            }}
                            onMouseEnter={() => ensureFontLoaded(f)}
                            style={{ fontFamily: f.cssValue }}
                            className={`w-full text-left px-2.5 py-1.5 rounded-xl hover:bg-neutral-800 transition-all cursor-pointer flex items-center justify-between group ${
                              isSelected ? 'bg-indigo-600/30 text-white border border-indigo-500/50 font-bold' : 'text-neutral-200'
                            }`}
                          >
                            <div className="flex flex-col">
                              <span className="text-xs">{f.name}</span>
                              <span className="text-[9px] text-neutral-500 font-sans group-hover:text-neutral-400">{f.category}</span>
                            </div>
                            {isSelected && <Check className="w-3.5 h-3.5 text-indigo-400 shrink-0" />}
                          </button>
                        );
                      })}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* 3. Font Size Editor */}
            <FontSizeEditor
              value={fontSize}
              onChange={(newSize) => {
                if (onChangeFontSize) onChangeFontSize(newSize);
              }}
            />

            <div className="w-px h-4 bg-slate-200 dark:bg-neutral-800 my-auto" />

            {/* 4. Text Styling Group: [ B ] [ I ] [ U ] [ S ] */}
            <div className="relative shrink-0">
              <button
                onMouseDown={handlePreventBlur}
                onClick={() => toggleDropdown('textStyles')}
                className={`p-1.5 hover:bg-neutral-800 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-0.5 ${
                  isBold || isItalic || isUnderline || isStrikethrough
                    ? 'bg-indigo-600/40 text-indigo-300 border border-indigo-500/50'
                    : 'text-neutral-300 hover:text-white'
                }`}
                title="Text Formatting (Bold, Italic, Underline, Strikethrough)"
              >
                <Bold className="w-3.5 h-3.5" />
                <ChevronDown className="w-2.5 h-2.5 text-neutral-400" />
              </button>

              <AnimatePresence>
                {activeDropdown === 'textStyles' && (
                  <motion.div
                    initial={{ opacity: 0, scale: 0.95, y: variant === 'block' ? 6 : -6 }}
                    animate={{ opacity: 1, scale: 1, y: 0 }}
                    exit={{ opacity: 0, scale: 0.95, y: variant === 'block' ? 6 : -6 }}
                    transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                    className={`absolute ${dropdownCenterPos} z-50 bg-white dark:bg-[#18191c]/98 border border-slate-200 dark:border-neutral-700/90 text-slate-900 dark:text-white rounded-2xl px-3 py-1.5 shadow-2xl flex items-center gap-2 backdrop-blur-xl ring-1 ring-white/10`}
                  >
                    <button
                      onMouseDown={handlePreventBlur}
                      onClick={() => { if (onToggleBold) onToggleBold(); }}
                      className={`p-1.5 rounded-xl transition-all cursor-pointer ${
                        isBold ? 'bg-indigo-600 text-white shadow font-bold' : 'hover:bg-slate-100 dark:hover:bg-neutral-800 text-slate-700 dark:text-neutral-300 hover:text-slate-950 dark:hover:text-white'
                      }`}
                      title="Bold"
                    >
                      <Bold className="w-4 h-4" />
                    </button>

                    <button
                      onMouseDown={handlePreventBlur}
                      onClick={() => { if (onToggleItalic) onToggleItalic(); }}
                      className={`p-1.5 rounded-xl transition-all cursor-pointer ${
                        isItalic ? 'bg-indigo-600 text-white shadow' : 'hover:bg-slate-100 dark:hover:bg-neutral-800 text-slate-700 dark:text-neutral-300 hover:text-slate-950 dark:hover:text-white'
                      }`}
                      title="Italic"
                    >
                      <Italic className="w-4 h-4" />
                    </button>

                    <button
                      onMouseDown={handlePreventBlur}
                      onClick={() => { if (onToggleUnderline) onToggleUnderline(); }}
                      className={`p-1.5 rounded-xl transition-all cursor-pointer ${
                        isUnderline ? 'bg-indigo-600 text-white shadow' : 'hover:bg-slate-100 dark:hover:bg-neutral-800 text-slate-700 dark:text-neutral-300 hover:text-slate-950 dark:hover:text-white'
                      }`}
                      title="Underline"
                    >
                      <Underline className="w-4 h-4" />
                    </button>

                    <button
                      onMouseDown={handlePreventBlur}
                      onClick={() => { if (onToggleStrikethrough) onToggleStrikethrough(); }}
                      className={`p-1.5 rounded-xl transition-all cursor-pointer ${
                        isStrikethrough ? 'bg-indigo-600 text-white shadow' : 'hover:bg-slate-100 dark:hover:bg-neutral-800 text-slate-700 dark:text-neutral-300 hover:text-slate-950 dark:hover:text-white'
                      }`}
                      title="Strikethrough"
                    >
                      <Strikethrough className="w-4 h-4" />
                    </button>

                    <button
                      onMouseDown={handlePreventBlur}
                      onClick={() => { if (onToggleHighlight) onToggleHighlight(); }}
                      className="p-1.5 rounded-xl transition-all cursor-pointer hover:bg-amber-500/20 text-amber-400 hover:text-amber-300"
                      title="Jotting Highlight (==text==)"
                    >
                      <Highlighter className="w-4 h-4" />
                    </button>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

        <div className="w-px h-4 bg-slate-200 dark:bg-neutral-800 my-auto" />

        {/* 5. Text Alignment */}
        <div className="relative">
          <button
            onMouseDown={handlePreventBlur}
            onClick={() => toggleDropdown('align')}
            className="p-1.5 hover:bg-neutral-800 rounded-xl text-neutral-300 hover:text-white flex items-center gap-0.5 cursor-pointer"
            title="Text Alignment"
          >
            {textAlign === 'left' ? (
              <AlignLeft className="w-3.5 h-3.5" />
            ) : textAlign === 'right' ? (
              <AlignRight className="w-3.5 h-3.5" />
            ) : (
              <AlignCenter className="w-3.5 h-3.5" />
            )}
            <ChevronDown className="w-2.5 h-2.5 text-neutral-400" />
          </button>

          <AnimatePresence>
            {activeDropdown === 'align' && (
              <motion.div
                initial={{ opacity: 0, scale: 0.95, y: variant === 'block' ? 6 : -6 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.95, y: variant === 'block' ? 6 : -6 }}
                transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                className={`absolute ${dropdownPos} left-0 z-50 bg-white dark:bg-[#1a1b1e]/98 border border-slate-200 dark:border-neutral-700/90 rounded-2xl p-1 shadow-2xl flex items-center gap-1 backdrop-blur-xl ring-1 ring-white/10`}
              >
                <button
                  onMouseDown={handlePreventBlur}
                  onClick={() => {
                    if (onChangeTextAlign) onChangeTextAlign('left');
                    setActiveDropdown(null);
                  }}
                  className="p-1.5 hover:bg-neutral-800 rounded-xl text-neutral-300 hover:text-white cursor-pointer"
                >
                  <AlignLeft className="w-3.5 h-3.5" />
                </button>
                <button
                  onMouseDown={handlePreventBlur}
                  onClick={() => {
                    if (onChangeTextAlign) onChangeTextAlign('center');
                    setActiveDropdown(null);
                  }}
                  className="p-1.5 hover:bg-neutral-800 rounded-xl text-neutral-300 hover:text-white cursor-pointer"
                >
                  <AlignCenter className="w-3.5 h-3.5" />
                </button>
                <button
                  onMouseDown={handlePreventBlur}
                  onClick={() => {
                    if (onChangeTextAlign) onChangeTextAlign('right');
                    setActiveDropdown(null);
                  }}
                  className="p-1.5 hover:bg-neutral-800 rounded-xl text-neutral-300 hover:text-white cursor-pointer"
                >
                  <AlignRight className="w-3.5 h-3.5" />
                </button>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* INLINE LATEX BUTTON (Icon-only) */}
        {onInsertLatex && (
          <div className="relative shrink-0">
            <button
              onMouseDown={handlePreventBlur}
              onClick={() => toggleDropdown('latex')}
              className={`p-1.5 rounded-xl transition-all cursor-pointer flex items-center ${
                activeDropdown === 'latex'
                  ? 'bg-amber-500/20 text-amber-200 ring-1 ring-amber-500/50'
                  : 'hover:bg-neutral-800 text-amber-400 hover:text-amber-300'
              }`}
              title="Insert LaTeX Formula"
            >
              <Sigma className="w-3.5 h-3.5" />
            </button>

              <AnimatePresence>
                {activeDropdown === 'latex' && (
                  <motion.div
                    initial={{ opacity: 0, scale: 0.95, y: variant === 'block' ? 6 : -6 }}
                    animate={{ opacity: 1, scale: 1, y: 0 }}
                    exit={{ opacity: 0, scale: 0.95, y: variant === 'block' ? 6 : -6 }}
                    transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                    className={`absolute ${dropdownPos} left-0 z-50 bg-white dark:bg-[#16171b]/98 border border-slate-200 dark:border-neutral-700/90 rounded-2xl p-3.5 shadow-2xl w-80 space-y-3 text-xs backdrop-blur-xl ring-1 ring-white/10`}
                  >
                    <div className="flex items-center justify-between border-b border-neutral-800 pb-2">
                      <div className="flex items-center gap-1.5 text-amber-400 font-bold">
                        <Sigma className="w-4 h-4" />
                        <span className="uppercase text-[10px] tracking-wider">LaTeX Formula Builder</span>
                      </div>
                      <button
                        onMouseDown={handlePreventBlur}
                        onClick={() => setActiveDropdown(null)}
                        className="p-1 text-neutral-400 hover:text-white rounded-lg hover:bg-neutral-800 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <div className="space-y-1">
                      <label className="text-[10px] font-bold text-neutral-400 uppercase block">LaTeX Expression</label>
                      <textarea
                        value={latexInput}
                        onChange={(e) => setLatexInput(e.target.value)}
                        placeholder="e.g. \\int_{0}^{\\infty} e^{-x^2} dx = \\frac{\\sqrt{\\pi}}{2}"
                        rows={2}
                        className="w-full bg-slate-50 dark:bg-black border border-slate-200 dark:border-neutral-800 rounded-xl p-2.5 text-xs text-amber-300 focus:outline-none focus:border-amber-500 font-mono resize-none leading-relaxed"
                      />
                    </div>

                    {/* LIVE FORMATTED PREVIEW */}
                    <div className="space-y-1">
                      <label className="text-[10px] font-bold text-neutral-400 uppercase block">Live Formatted Preview</label>
                      <div className="p-3 bg-neutral-950 border border-neutral-800 rounded-xl flex items-center justify-center min-h-[48px] overflow-x-auto text-amber-100">
                        <KatexRenderer math={latexInput || '\\text{Enter Formula}'} displayMode={true} />
                      </div>
                    </div>

                    {/* ACTION BUTTONS: Add or Cancel */}
                    <div className="flex items-center justify-end gap-2 pt-1 border-t border-neutral-800">
                      <button
                        onMouseDown={handlePreventBlur}
                        onClick={() => setActiveDropdown(null)}
                        className="px-3 py-1.5 bg-neutral-800 hover:bg-neutral-700 text-neutral-300 hover:text-white rounded-xl text-xs font-semibold cursor-pointer transition-colors"
                      >
                        Cancel
                      </button>
                      <button
                        onMouseDown={handlePreventBlur}
                        onClick={() => {
                          if (onInsertLatex) {
                            onInsertLatex(latexInput);
                          }
                          setActiveDropdown(null);
                        }}
                        className="px-3 py-1.5 bg-amber-600 hover:bg-amber-500 text-white rounded-xl text-xs font-bold shadow cursor-pointer transition-colors flex items-center gap-1"
                      >
                        <Sigma className="w-3.5 h-3.5" />
                        <span>Add Formula</span>
                      </button>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
          </div>
        )}

        {/* TABLE BUTTON & POPUP (Icon-only) */}
        {onInsertTable && (
          <div className="relative shrink-0">
            <button
              onMouseDown={handlePreventBlur}
              onClick={() => toggleDropdown('table')}
              className={`p-1.5 rounded-xl transition-all cursor-pointer flex items-center ${
                activeDropdown === 'table'
                  ? 'bg-cyan-500/20 text-cyan-200 ring-1 ring-cyan-500/50'
                  : 'hover:bg-neutral-800 text-cyan-400 hover:text-cyan-300'
              }`}
              title="Insert Formatted Data Table"
            >
              <TableIcon className="w-3.5 h-3.5" />
            </button>

            <AnimatePresence>
              {activeDropdown === 'table' && (
                <motion.div
                  initial={{ opacity: 0, scale: 0.95, y: variant === 'block' ? 6 : -6 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.95, y: variant === 'block' ? 6 : -6 }}
                  transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                  className={`absolute ${dropdownPos} left-0 z-50 bg-white dark:bg-[#16171b]/98 border border-slate-200 dark:border-neutral-700/90 rounded-2xl p-3.5 shadow-2xl w-72 space-y-3 text-xs backdrop-blur-xl ring-1 ring-white/10`}
                >
                  <div className="flex items-center justify-between border-b border-neutral-800 pb-2">
                    <div className="flex items-center gap-1.5 text-cyan-400 font-bold">
                      <Grid3X3 className="w-4 h-4" />
                      <span className="uppercase text-[10px] tracking-wider">Table Grid Builder</span>
                    </div>
                    <button
                      onMouseDown={handlePreventBlur}
                      onClick={() => setActiveDropdown(null)}
                      className="p-1 text-neutral-400 hover:text-white rounded-lg hover:bg-neutral-800 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {/* Presets */}
                  <div className="space-y-1">
                    <label className="text-[10px] font-bold text-neutral-400 uppercase block">Grid Dimensions Presets</label>
                    <div className="grid grid-cols-4 gap-1.5">
                      {[
                        { r: 2, c: 2, label: '2 × 2' },
                        { r: 3, c: 3, label: '3 × 3' },
                        { r: 4, c: 4, label: '4 × 4' },
                        { r: 5, c: 3, label: '5 × 3' },
                      ].map((p) => (
                        <button
                          key={p.label}
                          onMouseDown={handlePreventBlur}
                          onClick={() => {
                            setTableRows(p.r);
                            setTableCols(p.c);
                          }}
                          className={`px-2 py-1 rounded-lg text-xs font-semibold cursor-pointer border transition-all ${
                            tableRows === p.r && tableCols === p.c
                              ? 'bg-cyan-950 text-cyan-300 border-cyan-500 font-bold'
                              : 'bg-neutral-900 border-neutral-800 text-neutral-300 hover:bg-neutral-800'
                          }`}
                        >
                          {p.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Rows and Cols Sliders */}
                  <div className="space-y-2 pt-1 border-t border-neutral-900">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-neutral-400">Columns: <strong className="text-white">{tableCols}</strong></span>
                      <input
                        type="range"
                        min={1}
                        max={8}
                        value={tableCols}
                        onChange={(e) => setTableCols(parseInt(e.target.value, 10))}
                        className="w-28 accent-cyan-500 cursor-pointer"
                      />
                    </div>
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-neutral-400">Rows: <strong className="text-white">{tableRows}</strong></span>
                      <input
                        type="range"
                        min={1}
                        max={12}
                        value={tableRows}
                        onChange={(e) => setTableRows(parseInt(e.target.value, 10))}
                        className="w-28 accent-cyan-500 cursor-pointer"
                      />
                    </div>
                  </div>

                  {/* Live Mini Grid Preview */}
                  <div className="p-2 bg-neutral-950 border border-neutral-800 rounded-xl space-y-1">
                    <div className="text-[10px] text-neutral-500 font-mono text-center">
                      Preview: {tableRows} rows × {tableCols} columns
                    </div>
                    <div className="flex flex-col gap-0.5 max-h-24 overflow-hidden justify-center items-center">
                      {Array.from({ length: Math.min(tableRows, 4) }).map((_, rIdx) => (
                        <div key={rIdx} className="flex gap-0.5">
                          {Array.from({ length: Math.min(tableCols, 6) }).map((_, cIdx) => (
                            <div
                              key={cIdx}
                              className={`w-4 h-2.5 rounded-xs ${
                                rIdx === 0 ? 'bg-cyan-600' : 'bg-neutral-800'
                              }`}
                            />
                          ))}
                        </div>
                      ))}
                    </div>
                  </div>

                  <button
                    onMouseDown={handlePreventBlur}
                    onClick={() => {
                      if (onInsertTable) {
                        onInsertTable(tableRows, tableCols);
                      }
                      setActiveDropdown(null);
                    }}
                    className="w-full py-2 bg-cyan-600 hover:bg-cyan-500 text-white rounded-xl text-xs font-bold shadow cursor-pointer transition-colors flex items-center justify-center gap-1.5"
                  >
                    <TableIcon className="w-3.5 h-3.5" />
                    <span>Insert Table ({tableRows}x{tableCols})</span>
                  </button>

                  {/* Interactive Table Row & Column Modifications */}
                  {onModifyTableRowsCols && (
                    <div className="pt-2 border-t border-neutral-800 space-y-1.5">
                      <label className="text-[10px] font-bold text-cyan-400 uppercase tracking-wider block">
                        Edit Existing Active Table
                      </label>
                      <div className="grid grid-cols-2 gap-1.5 text-[10px] font-bold">
                        <button
                          onMouseDown={handlePreventBlur}
                          onClick={() => onModifyTableRowsCols('addRow')}
                          className="py-1 px-2 bg-neutral-900 hover:bg-neutral-800 border border-neutral-700 text-cyan-300 rounded-lg flex items-center justify-center gap-1 cursor-pointer"
                        >
                          <Plus className="w-3 h-3 text-cyan-400" />
                          <span>Add Row</span>
                        </button>
                        <button
                          onMouseDown={handlePreventBlur}
                          onClick={() => onModifyTableRowsCols('removeRow')}
                          className="py-1 px-2 bg-neutral-900 hover:bg-neutral-800 border border-neutral-700 text-rose-300 rounded-lg flex items-center justify-center gap-1 cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3 text-rose-400" />
                          <span>Delete Row</span>
                        </button>
                        <button
                          onMouseDown={handlePreventBlur}
                          onClick={() => onModifyTableRowsCols('addCol')}
                          className="py-1 px-2 bg-neutral-900 hover:bg-neutral-800 border border-neutral-700 text-cyan-300 rounded-lg flex items-center justify-center gap-1 cursor-pointer"
                        >
                          <Plus className="w-3 h-3 text-cyan-400" />
                          <span>Add Column</span>
                        </button>
                        <button
                          onMouseDown={handlePreventBlur}
                          onClick={() => onModifyTableRowsCols('removeCol')}
                          className="py-1 px-2 bg-neutral-900 hover:bg-neutral-800 border border-neutral-700 text-rose-300 rounded-lg flex items-center justify-center gap-1 cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3 text-rose-400" />
                          <span>Delete Column</span>
                        </button>
                      </div>
                    </div>
                  )}
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        )}

        {/* CHART BUTTON & POPUP (Icon-only) */}
        {onInsertChart && (
          <div className="relative shrink-0">
            <button
              onMouseDown={handlePreventBlur}
              onClick={() => toggleDropdown('chart')}
              className={`p-1.5 rounded-xl transition-all cursor-pointer flex items-center ${
                activeDropdown === 'chart'
                  ? 'bg-emerald-500/20 text-emerald-200 ring-1 ring-emerald-500/50'
                  : 'hover:bg-neutral-800 text-emerald-400 hover:text-emerald-300'
              }`}
              title="Insert Visual Interactive Chart"
            >
              <BarChart2 className="w-3.5 h-3.5" />
            </button>

            <AnimatePresence>
              {activeDropdown === 'chart' && (
                <motion.div
                  initial={{ opacity: 0, scale: 0.95, y: variant === 'block' ? 6 : -6 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.95, y: variant === 'block' ? 6 : -6 }}
                  transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                  className={`absolute ${dropdownPos} left-0 z-50 bg-white dark:bg-[#16171b]/98 border border-slate-200 dark:border-neutral-700/90 rounded-2xl p-3.5 shadow-2xl w-72 space-y-3 text-xs backdrop-blur-xl ring-1 ring-white/10`}
                >
                  <div className="flex items-center justify-between border-b border-neutral-800 pb-2">
                    <div className="flex items-center gap-1.5 text-emerald-400 font-bold">
                      <BarChart2 className="w-4 h-4" />
                      <span className="uppercase text-[10px] tracking-wider">Visual Chart Builder</span>
                    </div>
                    <button
                      onMouseDown={handlePreventBlur}
                      onClick={() => setActiveDropdown(null)}
                      className="p-1 text-neutral-400 hover:text-white rounded-lg hover:bg-neutral-800 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {/* Chart Type Selector */}
                  <div className="space-y-1">
                    <label className="text-[10px] font-bold text-neutral-400 uppercase block">Chart Visualization Type</label>
                    <div className="grid grid-cols-3 gap-1.5">
                      {[
                        { id: 'bar', label: 'Bar', icon: <BarChart2 className="w-3.5 h-3.5" /> },
                        { id: 'line', label: 'Line', icon: <TrendingUp className="w-3.5 h-3.5" /> },
                        { id: 'pie', label: 'Pie', icon: <PieChart className="w-3.5 h-3.5" /> },
                      ].map((ct) => (
                        <button
                          key={ct.id}
                          onMouseDown={handlePreventBlur}
                          onClick={() => setSelectedChartType(ct.id as any)}
                          className={`flex items-center justify-center gap-1 py-1.5 rounded-xl text-xs font-semibold cursor-pointer border transition-all ${
                            selectedChartType === ct.id
                              ? 'bg-emerald-950 text-emerald-300 border-emerald-500 font-bold'
                              : 'bg-neutral-900 border-neutral-800 text-neutral-400 hover:text-white'
                          }`}
                        >
                          {ct.icon}
                          <span>{ct.label}</span>
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Chart Title */}
                  <div className="space-y-1">
                    <label className="text-[10px] font-bold text-neutral-400 uppercase block">Chart Title</label>
                    <input
                      type="text"
                      value={chartTitleInput}
                      onChange={(e) => setChartTitleInput(e.target.value)}
                      placeholder="e.g. Monthly Active Users"
                      className="w-full bg-slate-50 dark:bg-black border border-slate-200 dark:border-neutral-800 rounded-lg px-2.5 py-1 text-xs text-white focus:outline-none focus:border-emerald-500 font-sans"
                    />
                  </div>

                  {/* Live Preview Box */}
                  <div className="p-3 bg-neutral-950 border border-neutral-800 rounded-xl text-center space-y-2">
                    <span className="text-[10px] font-bold text-neutral-500 uppercase tracking-wider block">
                      Preview Sample Data
                    </span>
                    <div className="flex items-end justify-center gap-2 h-12 pt-1">
                      {selectedChartType === 'bar' ? (
                        <>
                          <div className="w-3 bg-emerald-600 rounded-t h-6" />
                          <div className="w-3 bg-emerald-500 rounded-t h-9" />
                          <div className="w-3 bg-emerald-400 rounded-t h-12" />
                          <div className="w-3 bg-emerald-300 rounded-t h-8" />
                        </>
                      ) : selectedChartType === 'line' ? (
                        <div className="w-full flex items-center justify-center">
                          <TrendingUp className="w-8 h-8 text-emerald-400" />
                        </div>
                      ) : (
                        <div className="w-full flex items-center justify-center">
                          <PieChart className="w-8 h-8 text-emerald-400" />
                        </div>
                      )}
                    </div>
                  </div>

                  <button
                    onMouseDown={handlePreventBlur}
                    onClick={() => {
                      if (onInsertChart) {
                        onInsertChart(selectedChartType, chartTitleInput || 'Data Metrics Overview');
                      }
                      setActiveDropdown(null);
                    }}
                    className="w-full py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold shadow cursor-pointer transition-colors flex items-center justify-center gap-1.5"
                  >
                    <BarChart2 className="w-3.5 h-3.5" />
                    <span>Insert {selectedChartType.toUpperCase()} Chart</span>
                  </button>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        )}

        {/* LINK TO JOTTING [[...]] PICKER */}
        {onInsertWikilink && (
          <div className="relative shrink-0">
            <button
              type="button"
              onMouseDown={handlePreventBlur}
              onClick={() => toggleDropdown('wikilink')}
              className={`p-1.5 rounded-xl transition-all cursor-pointer flex items-center gap-1 ${
                activeDropdown === 'wikilink'
                  ? 'bg-indigo-500/25 text-indigo-200 ring-1 ring-indigo-500/50'
                  : 'hover:bg-neutral-800 text-indigo-400 hover:text-indigo-200'
              }`}
              title="Link to Another Jotting ([[...]])"
            >
              <Link2 className="w-3.5 h-3.5" />
            </button>

            <AnimatePresence>
              {activeDropdown === 'wikilink' && (
                <motion.div
                  initial={{ opacity: 0, scale: 0.95, y: variant === 'block' ? 6 : -6 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.95, y: variant === 'block' ? 6 : -6 }}
                  transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                  className={`absolute ${dropdownPos} left-0 z-50 bg-white dark:bg-[#16171b]/98 border border-slate-200 dark:border-neutral-700/90 rounded-2xl p-2.5 shadow-2xl w-72 space-y-2 text-xs backdrop-blur-xl ring-1 ring-white/10`}
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="flex items-center justify-between border-b border-neutral-800 pb-1.5">
                    <span className="flex items-center gap-1.5 text-[11px] font-bold text-indigo-400">
                      <Link2 className="w-3.5 h-3.5" />
                      <span>Link to Jotting</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => setActiveDropdown(null)}
                      className="p-0.5 text-neutral-400 hover:text-white rounded cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="relative">
                    <Search className="w-3 h-3 text-neutral-500 absolute left-2.5 top-2.5 pointer-events-none" />
                    <input
                      type="text"
                      value={jottingSearch}
                      onChange={(e) => setJottingSearch(e.target.value)}
                      onMouseDown={(e) => e.stopPropagation()}
                      placeholder="Search or type new jotting title..."
                      className="w-full bg-black/80 border border-neutral-800 rounded-xl pl-7 pr-2.5 py-1.5 text-xs text-white placeholder-neutral-500 focus:outline-none focus:border-indigo-500"
                      autoFocus
                    />
                  </div>

                  <div className="max-h-48 overflow-y-auto custom-scrollbar space-y-0.5">
                    {(() => {
                      const q = jottingSearch.trim().toLowerCase();
                      const matches = allDocs.filter((d) =>
                        !q
                          ? true
                          : d.title.toLowerCase().includes(q) ||
                            (d.tags || []).some((t) => t.toLowerCase().includes(q))
                      );
                      const hasExact =
                        !!q && allDocs.some((d) => d.title.toLowerCase().trim() === q);

                      return (
                        <>
                          {matches.length === 0 ? (
                            <div className="px-2 py-2 text-center text-[11px] text-neutral-500">
                              No other jottings match &quot;{jottingSearch}&quot;
                            </div>
                          ) : (
                            matches.map((docItem) => (
                              <button
                                key={docItem.id}
                                type="button"
                                onMouseDown={handlePreventBlur}
                                onClick={() => {
                                  onInsertWikilink(docItem.title);
                                  setJottingSearch('');
                                  setActiveDropdown(null);
                                }}
                                className="w-full text-left px-2.5 py-1.5 rounded-xl hover:bg-indigo-950/70 text-neutral-200 hover:text-white flex items-center justify-between gap-2 cursor-pointer transition-colors"
                              >
                                <span className="flex items-center gap-1.5 truncate">
                                  <FileText className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
                                  <span className="truncate font-medium">{docItem.title}</span>
                                </span>
                                <span className="text-[10px] font-mono text-indigo-400 shrink-0">
                                  [[link]]
                                </span>
                              </button>
                            ))
                          )}

                          {onCreateAndLinkJotting && jottingSearch.trim().length > 0 && !hasExact && (
                            <button
                              type="button"
                              onMouseDown={handlePreventBlur}
                              onClick={() => {
                                const title = jottingSearch.trim();
                                onCreateAndLinkJotting(title);
                                setJottingSearch('');
                                setActiveDropdown(null);
                              }}
                              className="w-full text-left px-2.5 py-1.5 mt-1 rounded-xl bg-indigo-950/50 hover:bg-indigo-900/60 border border-indigo-700/50 text-indigo-200 hover:text-white flex items-center gap-1.5 cursor-pointer transition-colors"
                            >
                              <Plus className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
                              <span className="truncate font-semibold">
                                Create &amp; link [[{jottingSearch.trim()}]]
                              </span>
                            </button>
                          )}
                        </>
                      );
                    })()}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        )}

        <div className="w-px h-4 bg-slate-200 dark:bg-neutral-800 my-auto" />

        {/* Hyperlink 🔗 (Keep inline for node variant; block variant puts it inside More menu) */}
        {variant === 'node' && (
          <button
            onMouseDown={handlePreventBlur}
            onClick={onAttachLink}
            className="p-1.5 hover:bg-neutral-800 rounded-xl text-indigo-400 hover:text-indigo-300 transition-colors cursor-pointer"
            title="Add Hyperlink"
          >
            <LinkIcon className="w-3.5 h-3.5" />
          </button>
        )}

        {/* Shape ▢ */}
        {onChangeShapeRadius && (
          <div className="relative">
            <button
              onMouseDown={handlePreventBlur}
              onClick={() => toggleDropdown('shape')}
              className="p-1.5 hover:bg-neutral-800 rounded-xl text-neutral-300 hover:text-white transition-colors cursor-pointer"
              title="Node Corner Radius / Shape"
            >
              <Square className="w-3.5 h-3.5" />
            </button>

            <AnimatePresence>
              {activeDropdown === 'shape' && (
                <motion.div
                  initial={{ opacity: 0, scale: 0.95, y: variant === 'block' ? 6 : -6 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.95, y: variant === 'block' ? 6 : -6 }}
                  transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                  className={`absolute ${dropdownPos} left-0 z-50 bg-white dark:bg-[#1a1b1e]/98 border border-slate-200 dark:border-neutral-700/90 rounded-2xl p-2 shadow-2xl flex items-center gap-1 text-xs font-bold backdrop-blur-xl ring-1 ring-white/10`}
                >
                  {(['S', 'M', 'L', 'Rnd'] as const).map((r) => (
                    <button
                      key={r}
                      onMouseDown={handlePreventBlur}
                      onClick={() => {
                        onChangeShapeRadius(r);
                        setActiveDropdown(null);
                      }}
                      className="px-2 py-1 bg-neutral-900 hover:bg-neutral-800 border border-neutral-700 rounded-xl hover:text-white cursor-pointer"
                    >
                      {r}
                    </button>
                  ))}
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        )}

        {/* Attach Image 🖼 */}
        <button
          onMouseDown={handlePreventBlur}
          onClick={onAttachImage}
          className="p-1.5 hover:bg-neutral-800 rounded-xl text-emerald-400 hover:text-emerald-300 transition-colors cursor-pointer"
          title="Attach Image"
        >
          <ImageIcon className="w-3.5 h-3.5" />
        </button>

        {/* Imagen 3 AI Image Generator (Icon-only) */}
        {onOpenImagenModal && (
          <button
            onMouseDown={handlePreventBlur}
            onClick={onOpenImagenModal}
            className="p-1.5 hover:bg-cyan-950/80 rounded-xl text-cyan-400 hover:text-cyan-200 transition-all cursor-pointer flex items-center shrink-0"
            title="Generate AI Image with Imagen 3"
          >
            <Sparkles className="w-3.5 h-3.5" />
          </button>
        )}

        {/* Attach File 📎 (Keep inline for node variant; block variant puts it inside More menu) */}
        {variant === 'node' && (
          <button
            onMouseDown={handlePreventBlur}
            onClick={onAttachFile}
            className="p-1.5 hover:bg-neutral-800 rounded-xl text-neutral-300 hover:text-white transition-colors cursor-pointer"
            title="Attach File"
          >
            <Paperclip className="w-3.5 h-3.5" />
          </button>
        )}

        {/* Add Child Node / Connector */}
        {onAddChild && (
          <button
            onMouseDown={handlePreventBlur}
            onClick={onAddChild}
            className="p-1.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl transition-all cursor-pointer shadow hover:scale-105"
            title="Add Child Node"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {/* Right Action Group for Block Management & Node Actions */}
      <div className="flex items-center gap-0.5 shrink-0 ml-1 pl-1.5 border-l border-neutral-800">
        {variant === 'block' && onMoveBlockUp && (
          <button
            type="button"
            onMouseDown={handlePreventBlur}
            onClick={onMoveBlockUp}
            disabled={!canMoveUp}
            className="p-1.5 hover:bg-neutral-800 text-neutral-400 hover:text-white rounded-xl disabled:opacity-20 disabled:hover:bg-transparent cursor-pointer transition-colors"
            title="Move Block Up"
          >
            <ChevronUp className="w-3.5 h-3.5" />
          </button>
        )}

        {variant === 'block' && onMoveBlockDown && (
          <button
            type="button"
            onMouseDown={handlePreventBlur}
            onClick={onMoveBlockDown}
            disabled={!canMoveDown}
            className="p-1.5 hover:bg-neutral-800 text-neutral-400 hover:text-white rounded-xl disabled:opacity-20 disabled:hover:bg-transparent cursor-pointer transition-colors"
            title="Move Block Down"
          >
            <ChevronDown className="w-3.5 h-3.5" />
          </button>
        )}

        {/* More Actions Dropdown (...) */}
        {variant === 'block' && (
          <div className="relative">
            <button
              type="button"
              onMouseDown={handlePreventBlur}
              onClick={() => toggleDropdown('more')}
              className={`p-1.5 rounded-xl cursor-pointer transition-colors ${
                activeDropdown === 'more'
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'hover:bg-neutral-800 text-neutral-400 hover:text-white'
              }`}
              title="More Block Options"
            >
              <MoreHorizontal className="w-3.5 h-3.5" />
            </button>

            <AnimatePresence>
              {activeDropdown === 'more' && (
                <motion.div
                  initial={{ opacity: 0, scale: 0.95, y: 6 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.95, y: 6 }}
                  transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                  className={`absolute ${dropdownRightPos} z-50 bg-white dark:bg-[#16171b]/98 border border-slate-200 dark:border-neutral-700/90 rounded-2xl p-2 shadow-2xl w-56 space-y-1 text-xs backdrop-blur-xl ring-1 ring-white/10`}
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="px-2 py-1 text-[10px] font-bold text-neutral-400 uppercase tracking-wider border-b border-neutral-800">
                    Block Actions
                  </div>

                  {onDuplicateBlock && (
                    <button
                      type="button"
                      onMouseDown={handlePreventBlur}
                      onClick={() => {
                        onDuplicateBlock();
                        setActiveDropdown(null);
                      }}
                      className="w-full text-left px-2.5 py-1.5 rounded-xl hover:bg-neutral-800/90 flex items-center justify-between cursor-pointer transition-colors text-neutral-200 hover:text-white"
                    >
                      <div className="flex items-center gap-2">
                        <Copy className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
                        <span>Duplicate Block</span>
                      </div>
                      <span className="text-[10px] font-mono text-neutral-500">Ctrl+D</span>
                    </button>
                  )}

                  {onFitToPage && (
                    <button
                      type="button"
                      onMouseDown={handlePreventBlur}
                      onClick={() => {
                        onFitToPage();
                        setActiveDropdown(null);
                      }}
                      className={`w-full text-left px-2.5 py-1.5 rounded-xl hover:bg-neutral-800/90 flex items-center justify-between cursor-pointer transition-colors ${
                        isFullWidth ? 'bg-indigo-950/60 text-indigo-300 font-semibold' : 'text-neutral-200 hover:text-white'
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <Maximize2 className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
                        <span>Fit to Page Width</span>
                      </div>
                      {isFullWidth && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-indigo-600 text-white font-mono">On</span>
                      )}
                    </button>
                  )}

                  {onAttachLink && (
                    <button
                      type="button"
                      onMouseDown={handlePreventBlur}
                      onClick={() => {
                        onAttachLink();
                        setActiveDropdown(null);
                      }}
                      className="w-full text-left px-2.5 py-1.5 rounded-xl hover:bg-neutral-800/90 flex items-center gap-2 cursor-pointer transition-colors text-neutral-200 hover:text-white"
                    >
                      <LinkIcon className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
                      <span>Add Hyperlink</span>
                    </button>
                  )}

                  {onAttachFile && (
                    <button
                      type="button"
                      onMouseDown={handlePreventBlur}
                      onClick={() => {
                        onAttachFile();
                        setActiveDropdown(null);
                      }}
                      className="w-full text-left px-2.5 py-1.5 rounded-xl hover:bg-neutral-800/90 flex items-center gap-2 cursor-pointer transition-colors text-neutral-200 hover:text-white"
                    >
                      <Paperclip className="w-3.5 h-3.5 text-neutral-400 shrink-0" />
                      <span>Attach Source File</span>
                    </button>
                  )}

                  {onToggleSelectBatch && (
                    <button
                      type="button"
                      onMouseDown={handlePreventBlur}
                      onClick={() => {
                        onToggleSelectBatch();
                        setActiveDropdown(null);
                      }}
                      className={`w-full text-left px-2.5 py-1.5 rounded-xl hover:bg-neutral-800/90 flex items-center justify-between cursor-pointer transition-colors ${
                        isBatchSelected
                          ? 'bg-purple-950/60 text-purple-300 font-semibold'
                          : 'text-neutral-200 hover:text-white'
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <CheckSquare className="w-3.5 h-3.5 text-purple-400 shrink-0" />
                        <span>Multi-Select Batch</span>
                      </div>
                      {isBatchSelected && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-purple-600 text-white font-mono">
                          Selected
                        </span>
                      )}
                    </button>
                  )}

                  {onCopyRefId && (
                    <button
                      type="button"
                      onMouseDown={handlePreventBlur}
                      onClick={() => {
                        onCopyRefId();
                        setActiveDropdown(null);
                      }}
                      className="w-full text-left px-2.5 py-1.5 rounded-xl hover:bg-neutral-800/90 flex items-center justify-between cursor-pointer transition-colors text-neutral-200 hover:text-white"
                    >
                      <div className="flex items-center gap-2">
                        <Link2 className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                        <span>Copy Cross-Ref ID</span>
                      </div>
                      {copiedRefId ? (
                        <span className="text-[10px] text-emerald-400 font-medium">Copied!</span>
                      ) : (
                        <span className="text-[10px] font-mono text-neutral-500">[[ref:...]]</span>
                      )}
                    </button>
                  )}

                  {onToggleQuickRefSidebar && (
                    <button
                      type="button"
                      onMouseDown={handlePreventBlur}
                      onClick={() => {
                        onToggleQuickRefSidebar();
                        setActiveDropdown(null);
                      }}
                      className="w-full text-left px-2.5 py-1.5 rounded-xl hover:bg-neutral-800/90 flex items-center gap-2 cursor-pointer transition-colors text-neutral-200 hover:text-white"
                    >
                      <BookOpen className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                      <span>LaTeX &amp; Syntax Guide</span>
                    </button>
                  )}
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        )}

        {/* Quick Ref Toggle button for node variant */}
        {variant === 'node' && onToggleQuickRefSidebar && (
          <button
            onMouseDown={handlePreventBlur}
            onClick={onToggleQuickRefSidebar}
            className="p-1.5 bg-amber-950/40 hover:bg-amber-900/60 border border-amber-500/50 rounded-xl text-amber-300 hover:text-amber-100 transition-colors cursor-pointer"
            title="Toggle LaTeX & Scientific Quick Reference Sidebar"
          >
            <BookOpen className="w-3.5 h-3.5 text-amber-400" />
          </button>
        )}

        {/* Node variant actions (mindmap canvas only - icon-only) */}
        {variant === 'node' && onFitToPage && (
          <button
            onMouseDown={handlePreventBlur}
            onClick={onFitToPage}
            className="p-1.5 bg-indigo-950 hover:bg-indigo-900 border border-indigo-500/50 text-indigo-300 hover:text-white rounded-xl transition-all cursor-pointer flex items-center shadow-sm"
            title="Fit to Page"
          >
            <Maximize2 className="w-3.5 h-3.5" />
          </button>
        )}

        {variant === 'block' && onOpenBlockCraft && (
          <button
            type="button"
            onMouseDown={handlePreventBlur}
            onClick={onOpenBlockCraft}
            className={`p-1.5 rounded-xl transition-colors cursor-pointer ${
              isBlockCraftOpen
                ? 'bg-indigo-600 text-white shadow-xs'
                : 'hover:bg-indigo-950/70 text-indigo-300 hover:text-white'
            }`}
            title="Craft Block (Width, Height, Alignment, Font, Surface & Borders)"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
          </button>
        )}

        {onDelete && (
          <button
            type="button"
            onMouseDown={handlePreventBlur}
            onClick={onDelete}
            className="p-1.5 hover:bg-rose-950/80 rounded-xl text-neutral-400 hover:text-rose-400 transition-colors cursor-pointer"
            title={variant === 'node' ? 'Delete Node' : 'Delete Block'}
          >
            <Trash2 className="w-3.5 h-3.5 text-rose-400" />
          </button>
        )}
      </div>
    </div>
  );
};
