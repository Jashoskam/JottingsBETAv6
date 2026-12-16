import React, { useState, useMemo, useEffect, useLayoutEffect, useRef, Suspense } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { 
  Play, 
  Trash2, 
  ChevronUp, 
  ChevronDown, 
  ChevronRight, 
  Heading1, 
  Heading2,
  Heading3,
  Code, 
  Sigma, 
  AlertCircle, 
  FileText, 
  Plus,
  GripVertical,
  MoreHorizontal,
  BookOpen,
  Edit3,
  GitFork,
  Copy,
  Check,
  Search,
  X,
  Palette,
  Image as ImageIcon,
  ExternalLink,
  Lightbulb,
  AlertTriangle,
  Info,
  AlignLeft,
  AlignCenter,
  AlignRight,
  Maximize2,
  Link2,
  Unlink,
  RefreshCw,
  Sparkles,
  Table as TableIcon,
  Scissors,
  Printer,
  Settings,
  Lock,
  Unlock,
  CheckSquare,
  Layers,
  List,
  PanelLeft,
  PanelRight,
  PanelLeftClose,
  PanelRightClose,
  Terminal,
  Box,
  Cpu,
  Smile,
  Quote,
  HelpCircle,
  Calculator,
  Wand2,
  ArrowDownToLine,
  AppWindow,
  ListOrdered,
  ArrowLeft,
  ArrowRight,
  FileDown,
  Brain,
  Clock,
  SlidersHorizontal,
  Eye,
  EyeOff,
} from 'lucide-react';
import { 
  JotDocument, 
  ContentBlock, 
  BlockType, 
  CodeLanguage,
  PlanTier,
  Workspace,
  NoteComment,
  DocumentProperty,
  Attachment,
  WorkspaceNotepad,
  DocumentPageLayout,
  CollaboratorPresence,
  Flashcard,
  BlockCraftStyle,
  DocumentCanvasStyleConfig,
  DocumentHeaderConfig,
} from '../types';
import { WorkspaceNotepadLayer, NotepadAnchorMeta } from './WorkspaceNotepadLayer';
import { KatexRenderer } from './KatexRenderer';
import { LatexObject } from './LatexObject';
import type { LatexAnchorRect } from './LatexEquationDialog';
import { FormattedContent, cleanRawMarkup } from './FormattedContent';
import { FloatingFormattingToolbar } from './FloatingFormattingToolbar';
import { ControlledContentEditable } from './ControlledContentEditable';
import { SelectionFloatingToolbar } from './SelectionFloatingToolbar';
import { DocumentRuler } from './DocumentRuler';
import { TableBlock } from './TableBlock';
import { VirtualBlockItem } from './VirtualBlockItem';
import { QuoteBlock } from './QuoteBlock';
import { QuestionBlock } from './QuestionBlock';
import { InteractiveBlock } from './InteractiveBlock';
import { VoiceTranscriberBlock } from './VoiceTranscriberBlock';
import { CircuitSimulatorBlock, CIRCUIT_PRESETS } from './CircuitSimulatorBlock';
import { Cad3dViewportBlock } from './Cad3dViewportBlock';
import { PdfAnnotationBlock } from './PdfAnnotationBlock';
import { isCardDueNow } from './FlashcardsDeckPanel';
import { PdfExportModal } from './PdfExportModal';
import { LatexQuickReferenceSidebar } from './LatexQuickReferenceSidebar';
import { WorkspaceUiCustomizerModal } from './WorkspaceUiCustomizerModal';
import { BlockCraftPopover } from './BlockCraftPopover';
import {
  buildBlockCraftInlineStyle,
  DEFAULT_CANVAS_STYLE,
  DEFAULT_HEADER_CONFIG,
  loadWorkspaceUiDefaults,
  resolveCanvasStyle,
  resolveHeaderConfig,
} from '../utils/editorCraftConfig';
import { LatexAutocompleteMenu } from './LatexAutocompleteMenu';
import { WikilinkAutocompleteMenu } from './WikilinkAutocompleteMenu';
import { CodeBlock } from './CodeBlock';
import { SlashAutocompleteMenu, SlashMenuOption } from './SlashAutocompleteMenu';
import { JottingPropertiesEditor } from './JottingPropertiesEditor';
import { JottingSettingsState } from './JottingSettingsModal';
import { SmartImage, ImageSourceBadge } from './SmartImage';
import { isMarkdownJottingDoc } from '../utils/wikilinkParser';
import { extractDocumentHeadings, scrollToTocHeading } from '../utils/tocParser';
import { generateRandomGrainyBanner, getBannerVisualStyles } from '../utils/grainyBannerGenerator';

const MermaidAndFreehandDiagram = React.lazy(() =>
  import('./MermaidAndFreehandDiagram').then((m) => ({ default: m.MermaidAndFreehandDiagram }))
);
const LatexEquationDialog = React.lazy(() =>
  import('./LatexEquationDialog').then((m) => ({ default: m.LatexEquationDialog }))
);
const InteractiveMindmap = React.lazy(() =>
  import('./InteractiveMindmap').then((m) => ({ default: m.InteractiveMindmap }))
);
const FullPageGraphView = React.lazy(() =>
  import('./FullPageGraphView').then((m) => ({ default: m.FullPageGraphView }))
);
const BannerCustomizerModal = React.lazy(() =>
  import('./BannerCustomizerModal').then((m) => ({ default: m.BannerCustomizerModal }))
);
const SourceModeEditor = React.lazy(() =>
  import('./SourceModeEditor').then((m) => ({ default: m.SourceModeEditor }))
);
const ImagePasteModal = React.lazy(() =>
  import('./ImagePasteModal').then((m) => ({ default: m.ImagePasteModal }))
);
const ImageSettingsPanel = React.lazy(() =>
  import('./ImageSettingsPanel').then((m) => ({ default: m.ImageSettingsPanel }))
);
import {
  parseClipboardData,
  extractCodeBlockStartCommand,
  normalizeCodeFences,
  mapCodeLanguageToken,
  isPureMarkdownTable,
} from '../utils/clipboardParser';
import { isPlainTextContent } from '../utils/codeLanguageUtils';
import { detectCodeLanguage, mapLanguageToBlockCodeLanguage } from '../utils/codeLanguageUtils';
import { registerWorkspaceCodeSymbols } from '../utils/codeIntelliSense';
import { importMarkdownToDocument } from '../utils/markdownUtils';
import { detectSelectionState, applySelectionFormat, insertCitationPill, insertLatexSyntax, insertTableMarkdown, insertChartMarkdown } from '../lib/textFormatter';
import { applySemanticFormattingToRange } from '../utils/semanticStyleEngine';
import { captureClickCaretHint, placeCaretInContentEditable, placeCaretInTextarea, ClickCaretHint } from '../utils/caretUtils';
import { extractCleanRawDocumentText, handleReadingModeClipboardCopy } from '../utils/rawTextExtractor';
import { EquationSolveResult, naturalMathToLatex, solveLatexEquation, trySolveEquationLocally } from '../utils/latexSolver';
import { getSupabaseAuthHeaders } from '../lib/supabase';

async function requestAiBlockContent(
  action: 'summarize' | 'continue' | 'code' | 'math' | 'table' | 'mindmap',
  documentTitle: string,
  prevBlocks: ContentBlock[]
): Promise<Partial<ContentBlock>> {
  const contextText = prevBlocks
    .map((b) => b.content || b.bannerTitle || b.customSummary || '')
    .filter(Boolean)
    .join('\n\n')
    .slice(0, 14000);

  const authHeaders = await getSupabaseAuthHeaders();
  const response = await fetch('/api/ai/generate-block', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...authHeaders,
    },
    body: JSON.stringify({
      action,
      documentTitle,
      contextText,
    }),
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data?.block) {
    throw new Error(data?.error || `AI generation failed (HTTP ${response.status}).`);
  }

  return data.block as Partial<ContentBlock>;
}

interface CenterPanelProps {
  document: JotDocument;
  selectedSourceCount: number;
  userPlan?: PlanTier;
  theme?: 'dark' | 'light';
  viewMode?: 'edit' | 'reading' | 'mindmap' | 'graph';
  onSetViewMode?: (mode: 'edit' | 'reading' | 'mindmap' | 'graph') => void;
  onUpdateTitle?: (title: string) => void;
  onUpdateBlock: (blockId: string, updatedBlock: Partial<ContentBlock>) => void;
  onInsertBlocks?: (
    newBlocks: ContentBlock[],
    targetBlockId?: string,
    options?: { replaceIfEmpty?: boolean }
  ) => void;
  onAddBlock: (type: BlockType, index?: number) => string | void;
  onInsertSideBlock?: (
    anchorBlockId: string,
    side: 'left' | 'right',
    type: BlockType,
    options?: {
      anchorUpdates?: Partial<ContentBlock>;
      newBlockUpdates?: Partial<ContentBlock>;
      rowId?: string;
    }
  ) => string | void;
  onRemoveBlock: (blockId: string) => void;
  onMoveBlock: (blockId: string, direction: 'up' | 'down') => void;
  onReorderBlocks?: (dragIndex: number, hoverIndex: number) => void;
  onReplaceBlocks?: (newBlocks: ContentBlock[], newTitle?: string) => void;
  onAiAssistPrompt: (prompt: string, context?: string) => void;
  isSearchOpen?: boolean;
  onToggleSearch?: () => void;
  isRulerVisible?: boolean;
  onToggleRuler?: () => void;
  showDetailedRuler?: boolean;
  onToggleDetailedRuler?: () => void;
  showBlockBorders?: boolean;
  onToggleBlockBorders?: () => void;
  showPropertiesInReadingMode?: boolean;
  onTogglePropertiesInReadingMode?: () => void;
  onOpenPropertiesExplorer?: () => void;
  isLeftPanelOpen?: boolean;
  onToggleLeftPanel?: () => void;
  isRightPanelOpen?: boolean;
  onToggleRightPanel?: () => void;
  allDocuments?: JotDocument[];
  workspaces?: Workspace[];
  workspaceContextDocIds?: string[];
  onSelectDocument?: (docId: string, options?: { preserveReadingMode?: boolean }) => void;
  onCreateLinkedDocument?: (title: string, parentDocId?: string) => void;
  onUpdateTagsAndWorkspace?: (docId: string, tags: string[], workspaceId?: string) => void;
  onUpdateProperties?: (properties: DocumentProperty[]) => void;
  comments?: NoteComment[];
  onAddComment?: (content: string, blockId?: string, selectedText?: string, tag?: string) => void;
  onReplyComment?: (commentId: string, replyText: string) => void;
  onResolveComment?: (commentId: string) => void;
  onDeleteComment?: (commentId: string) => void;
  jottingSettings?: JottingSettingsState;
  obsidianSettings?: JottingSettingsState;
  editingMode?: 'live' | 'source';
  onSetEditingMode?: (mode: 'live' | 'source') => void;
  canUndo?: boolean;
  canRedo?: boolean;
  onUndo?: () => void;
  onRedo?: () => void;
  onAddAttachment?: (attachment: Attachment) => void;
  onDuplicateBlock?: (blockId: string) => void;
  isPlacingNotepad?: boolean;
  onCancelPlacingNotepad?: () => void;
  onPlaceNotepadAt?: (x: number, y: number, anchor?: NotepadAnchorMeta) => void;
  onUpdateNotepad?: (padId: string, updates: Partial<WorkspaceNotepad>) => void;
  onCommitNotepad?: (padId: string, updates: Partial<WorkspaceNotepad>) => void;
  onDeleteNotepad?: (padId: string) => void;
  onBringNotepadToFront?: (padId: string) => void;
  focusedNotepadId?: string | null;
  onClearFocusedNotepad?: () => void;
  onUpdatePageLayout?: (layout: DocumentPageLayout) => void;
  onResizeTransactionStart?: (label?: string) => void;
  onResizeTransactionEnd?: () => void;
  onPushLayoutSnapshot?: (label: string) => void;
  activeImageSettingsBlockId?: string | null;
  onOpenImageSettings?: (blockId: string, docId: string) => void;
  onCloseImageSettings?: () => void;
  onFlushLocalSave?: () => void;
  userId?: string;
  syncStatus?: 'saving' | 'saved' | 'idle' | 'offline' | 'error';
  activeCollaborators?: CollaboratorPresence[];
  onActiveBlockFocusChange?: (blockId: string | null) => void;
  attachments?: Attachment[];
  flashcards?: Flashcard[];
  onOpenReferenceAttachment?: (attachment: Attachment) => void;
  onOpenFlashcards?: () => void;
  onOpenSyncModal?: () => void;
  isProCloudMode?: boolean;
  localVaultTargetLabel?: string;
  localVaultActivityLabel?: string;
}

export const BLOCK_COLOR_OPTIONS = [
  { id: 'default', label: 'Default', bg: 'bg-neutral-800', border: 'border-neutral-700' },
  { id: 'rose', label: 'Rose Red', bg: 'bg-rose-500', border: 'border-rose-500' },
  { id: 'amber', label: 'Amber Orange', bg: 'bg-amber-500', border: 'border-amber-500' },
  { id: 'emerald', label: 'Emerald Green', bg: 'bg-emerald-500', border: 'border-emerald-500' },
  { id: 'cyan', label: 'Cyan Sky', bg: 'bg-cyan-500', border: 'border-cyan-500' },
  { id: 'indigo', label: 'Indigo Blue', bg: 'bg-indigo-500', border: 'border-indigo-500' },
  { id: 'purple', label: 'Purple Violet', bg: 'bg-purple-500', border: 'border-purple-500' },
  { id: 'slate', label: 'Slate Steel', bg: 'bg-slate-500', border: 'border-slate-500' },
];

export const getBlockAppearance = (color?: string, backgroundColor?: string) => {
  const effective = backgroundColor || color;
  if (!effective || effective === 'default' || effective === 'transparent' || effective === 'none') {
    return { containerClass: '', containerStyle: {}, accentColor: undefined, bgTint: undefined };
  }

  const PRESETS: Record<string, { bg: string; border: string; glow: string; text: string }> = {
    red: { bg: 'rgba(244, 63, 94, 0.12)', border: '#f43f5e', glow: 'rgba(244, 63, 94, 0.22)', text: '#f43f5e' },
    rose: { bg: 'rgba(244, 63, 94, 0.12)', border: '#f43f5e', glow: 'rgba(244, 63, 94, 0.22)', text: '#f43f5e' },
    amber: { bg: 'rgba(245, 158, 11, 0.12)', border: '#f59e0b', glow: 'rgba(245, 158, 11, 0.22)', text: '#f59e0b' },
    yellow: { bg: 'rgba(234, 179, 8, 0.12)', border: '#eab308', glow: 'rgba(234, 179, 8, 0.22)', text: '#eab308' },
    emerald: { bg: 'rgba(16, 185, 129, 0.12)', border: '#10b981', glow: 'rgba(16, 185, 129, 0.22)', text: '#10b981' },
    green: { bg: 'rgba(16, 185, 129, 0.12)', border: '#10b981', glow: 'rgba(16, 185, 129, 0.22)', text: '#10b981' },
    cyan: { bg: 'rgba(6, 182, 212, 0.12)', border: '#06b6d4', glow: 'rgba(6, 182, 212, 0.22)', text: '#06b6d4' },
    sky: { bg: 'rgba(14, 165, 233, 0.12)', border: '#0ea5e9', glow: 'rgba(14, 165, 233, 0.22)', text: '#0ea5e9' },
    indigo: { bg: 'rgba(99, 102, 241, 0.12)', border: '#6366f1', glow: 'rgba(99, 102, 241, 0.22)', text: '#6366f1' },
    blue: { bg: 'rgba(59, 130, 246, 0.12)', border: '#3b82f6', glow: 'rgba(59, 130, 246, 0.22)', text: '#3b82f6' },
    purple: { bg: 'rgba(168, 85, 247, 0.12)', border: '#a855f7', glow: 'rgba(168, 85, 247, 0.22)', text: '#a855f7' },
    violet: { bg: 'rgba(139, 92, 246, 0.12)', border: '#8b5cf6', glow: 'rgba(139, 92, 246, 0.22)', text: '#8b5cf6' },
    slate: { bg: 'rgba(100, 116, 139, 0.15)', border: '#64748b', glow: 'rgba(100, 116, 139, 0.25)', text: '#94a3b8' },
  };

  const key = effective.toLowerCase();
  let p = PRESETS[key];
  if (!p) {
    if (effective.startsWith('#') || effective.startsWith('rgb')) {
      const isSolid = effective.startsWith('#') && (effective.length === 7 || effective.length === 4);
      p = {
        bg: isSolid ? `${effective}22` : effective,
        border: effective,
        glow: isSolid ? `${effective}33` : effective,
        text: effective,
      };
    }
  }

  if (!p) return { containerClass: '', containerStyle: {}, accentColor: undefined, bgTint: undefined };

  return {
    containerClass: 'border-l-[5px] rounded-r-2xl shadow-sm transition-all',
    containerStyle: {
      backgroundColor: p.bg,
      borderLeftColor: p.border,
      boxShadow: `0 4px 20px -2px ${p.glow}`,
    },
    accentColor: p.border,
    bgTint: p.bg,
  };
};

const BLOCK_COLOR_STYLES: Record<string, string> = {
  default: '',
  red: 'border-l-4 border-rose-500 bg-rose-950/10',
  amber: 'border-l-4 border-amber-500 bg-amber-950/10',
  emerald: 'border-l-4 border-emerald-500 bg-emerald-950/10',
  indigo: 'border-l-4 border-indigo-500 bg-indigo-950/10',
  purple: 'border-l-4 border-purple-500 bg-purple-950/10',
  cyan: 'border-l-4 border-cyan-500 bg-cyan-950/10',
};

export const CenterPanel: React.FC<CenterPanelProps> = ({
  document,
  selectedSourceCount,
  userPlan = 'free',
  theme = 'dark',
  viewMode: controlledViewMode,
  onSetViewMode,
  onUpdateTitle,
  onUpdateBlock,
  onInsertBlocks,
  onAddBlock,
  onInsertSideBlock,
  onRemoveBlock,
  onMoveBlock,
  onReorderBlocks,
  onReplaceBlocks,
  onAiAssistPrompt,
  isSearchOpen = false,
  onToggleSearch,
  isRulerVisible = true,
  onToggleRuler,
  showDetailedRuler = false,
  onToggleDetailedRuler,
  showBlockBorders = true,
  onToggleBlockBorders,
  showPropertiesInReadingMode = true,
  onTogglePropertiesInReadingMode,
  onOpenPropertiesExplorer,
  isLeftPanelOpen = false,
  onToggleLeftPanel,
  isRightPanelOpen = false,
  onToggleRightPanel,
  allDocuments = [],
  workspaces = [],
  workspaceContextDocIds = [],
  onSelectDocument,
  onCreateLinkedDocument,
  onUpdateTagsAndWorkspace,
  onUpdateProperties,
  comments = [],
  onAddComment,
  onReplyComment,
  onResolveComment,
  onDeleteComment,
  jottingSettings: inputJottingSettings,
  obsidianSettings,
  editingMode: controlledEditingMode,
  onSetEditingMode,
  canUndo = false,
  canRedo = false,
  onUndo,
  onRedo,
  onAddAttachment,
  onDuplicateBlock: customOnDuplicateBlock,
  isPlacingNotepad = false,
  onCancelPlacingNotepad,
  onPlaceNotepadAt,
  onUpdateNotepad,
  onCommitNotepad,
  onDeleteNotepad,
  onBringNotepadToFront,
  focusedNotepadId,
  onClearFocusedNotepad,
  onUpdatePageLayout,
  onResizeTransactionStart,
  onResizeTransactionEnd,
  onPushLayoutSnapshot,
  activeImageSettingsBlockId: controlledImageSettingsBlockId,
  onOpenImageSettings,
  onCloseImageSettings,
  onFlushLocalSave,
  userId,
  syncStatus = 'saved',
  activeCollaborators = [],
  onActiveBlockFocusChange,
  attachments = [],
  flashcards = [],
  onOpenReferenceAttachment,
  onOpenFlashcards,
  onOpenSyncModal,
  isProCloudMode = false,
  localVaultTargetLabel = 'Browser Local Vault',
  localVaultActivityLabel = 'Saved',
}) => {
  const jottingSettings = inputJottingSettings || obsidianSettings;
  const latestBlocksRef = useRef<ContentBlock[]>(document.blocks);
  latestBlocksRef.current = document.blocks;
  const editorScrollRef = useRef<HTMLDivElement | null>(null);
  const readingScrollRef = useRef<HTMLDivElement | null>(null);
  const titleTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const scrollAnchorRef = useRef<{
    docId: string;
    viewMode: 'edit' | 'reading' | 'mindmap' | 'graph';
    blockId: string | null;
    offsetTop: number;
    ratio: number;
    scrollTop: number;
  } | null>(null);
  const scrollSaveTimerRef = useRef<number | null>(null);
  const userInteractedSinceSwitchRef = useRef(false);
  const prevScrollContextRef = useRef<{ docId: string; viewMode: 'edit' | 'reading' | 'mindmap' | 'graph' }>({
    docId: document.id,
    viewMode: controlledViewMode ?? 'edit',
  });
  const [runningBlockIds, setRunningBlockIds] = useState<Record<string, boolean>>({});
  const [selectedBlockIds, setSelectedBlockIds] = useState<string[]>([]);
  const [draggedIndex, setDraggedIndex] = useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);
  const [activeInsertMenuIndex, setActiveInsertMenuIndex] = useState<number | null>(null);
  const [isPdfExportModalOpen, setIsPdfExportModalOpen] = useState(false);
  const [localViewMode, setLocalViewMode] = useState<'edit' | 'reading' | 'mindmap'>('edit');
  
  const viewMode = controlledViewMode ?? localViewMode;
  const setViewMode = onSetViewMode ?? setLocalViewMode;

  const [localEditingMode, setLocalEditingMode] = useState<'live' | 'source'>(() => jottingSettings?.defaultEditingMode || 'live');
  const editingMode = controlledEditingMode ?? localEditingMode;
  const setEditingMode = onSetEditingMode ?? setLocalEditingMode;

  const docText = useMemo(() => {
    return document.blocks.map((b) => b.content || b.bannerTitle || b.customSummary || '').join(' ');
  }, [document.blocks]);

  const wordCount = useMemo(() => {
    return docText.trim() ? docText.trim().split(/\s+/).length : 0;
  }, [docText]);

  const charCount = useMemo(() => {
    return docText.length;
  }, [docText]);

  const checklistStats = useMemo(() => {
    let completed = 0;
    let total = 0;
    document.blocks.forEach((b) => {
      if (b.type === 'todo') {
        total += 1;
        if (b.checked) completed += 1;
      } else if (typeof b.content === 'string' && b.content.includes('[')) {
        const doneMatches = b.content.match(/^\s*[-*]\s+\[[xX]\]\s+/gm);
        const openMatches = b.content.match(/^\s*[-*]\s+\[\s\]\s+/gm);
        completed += doneMatches ? doneMatches.length : 0;
        total += (doneMatches ? doneMatches.length : 0) + (openMatches ? openMatches.length : 0);
      }
    });
    return { completed, total };
  }, [document.blocks]);

  const readingHeadings = useMemo(() => {
    if (viewMode !== 'reading') return [];
    return extractDocumentHeadings(document.blocks);
  }, [viewMode, document.blocks]);

  const [readingProgress, setReadingProgress] = useState(0);
  const [isReadingTocOpen, setIsReadingTocOpen] = useState(false);

  useEffect(() => {
    setReadingProgress(0);
    setIsReadingTocOpen(false);
  }, [document.id, viewMode]);

  const [activeMindmapBlockId, setActiveMindmapBlockId] = useState<string | null>(null);

  const mindmapBlocks = useMemo(() => {
    return document.blocks.filter((b) => b.type === 'mindmap');
  }, [document.blocks]);

  const activeMindmapBlock = useMemo(() => {
    if (activeMindmapBlockId) {
      const found = mindmapBlocks.find((b) => b.id === activeMindmapBlockId);
      if (found) return found;
    }
    return mindmapBlocks[0];
  }, [mindmapBlocks, activeMindmapBlockId]);
  const [copiedFullText, setCopiedFullText] = useState(false);
  const [isBannerModalOpen, setIsBannerModalOpen] = useState(false);
  const [editingBannerBlock, setEditingBannerBlock] = useState<ContentBlock | undefined>(undefined);


  // Document Ruler & Width States (synced with document.pageLayout for Ctrl+Z undo/redo & persistence)
  const [localPageWidthMode, setLocalPageWidthMode] = useState<'standard' | 'wide' | 'full' | 'custom'>('standard');
  const [localCustomWidthPx, setLocalCustomWidthPx] = useState(1000);
  const [localLeftMarginPx, setLocalLeftMarginPx] = useState(0);
  const [localRightMarginPx, setLocalRightMarginPx] = useState(0);
  const [isRulerDragging, setIsRulerDragging] = useState(false);
  const [edgeResizingBlockId, setEdgeResizingBlockId] = useState<string | null>(null);
  const edgeResizeSessionRef = useRef<{
    blockId: string;
    side: 'left' | 'right';
    startClientX: number;
    initialLeft: number;
    initialRight: number;
    initialWidth: number;
    isMultiBlockRow: boolean;
  } | null>(null);

  const pageWidthMode = document.pageLayout?.pageWidthMode ?? localPageWidthMode;
  const customWidthPx = document.pageLayout?.customWidthPx ?? localCustomWidthPx;
  const leftMarginPx = document.pageLayout?.leftMarginPx ?? localLeftMarginPx;
  const rightMarginPx = document.pageLayout?.rightMarginPx ?? localRightMarginPx;
  const pagePreset = document.pageLayout?.pagePreset;
  const pageScale =
    typeof document.pageLayout?.pageScale === 'number' &&
    Number.isFinite(document.pageLayout.pageScale)
      ? Math.min(1.5, Math.max(0.5, document.pageLayout.pageScale))
      : 1;

  useEffect(() => {
    setLocalPageWidthMode(document.pageLayout?.pageWidthMode ?? 'standard');
    setLocalCustomWidthPx(document.pageLayout?.customWidthPx ?? 1000);
    setLocalLeftMarginPx(document.pageLayout?.leftMarginPx ?? 0);
    setLocalRightMarginPx(document.pageLayout?.rightMarginPx ?? 0);
  }, [
    document.id,
    document.pageLayout?.pageWidthMode,
    document.pageLayout?.customWidthPx,
    document.pageLayout?.leftMarginPx,
    document.pageLayout?.rightMarginPx,
  ]);

  // Modular Header & Workspace UI Craft Studio State
  const [isUiCustomizerOpen, setIsUiCustomizerOpen] = useState(false);
  const [uiCustomizerTab, setUiCustomizerTab] = useState<'header' | 'widgets' | 'surface'>('header');
  const [workspaceUiDefaults, setWorkspaceUiDefaults] = useState(() => loadWorkspaceUiDefaults());
  const [craftBlockId, setCraftBlockId] = useState<string | null>(null);
  const [copiedCraftStyle, setCopiedCraftStyle] = useState<BlockCraftStyle | null>(null);

  useEffect(() => {
    const onOpenUiCustomizer = () => {
      setUiCustomizerTab('header');
      setIsUiCustomizerOpen(true);
    };
    window.addEventListener('jotting:open-ui-customizer', onOpenUiCustomizer);
    return () => window.removeEventListener('jotting:open-ui-customizer', onOpenUiCustomizer);
  }, []);

  const headerConfig = useMemo(
    () =>
      resolveHeaderConfig(
        document.pageLayout?.headerConfig,
        workspaceUiDefaults.headerConfig
      ),
    [document.pageLayout?.headerConfig, workspaceUiDefaults.headerConfig]
  );

  const canvasStyle = useMemo(
    () =>
      resolveCanvasStyle(
        document.pageLayout?.canvasStyle,
        workspaceUiDefaults.canvasStyle
      ),
    [document.pageLayout?.canvasStyle, workspaceUiDefaults.canvasStyle]
  );

  // Ensure Document Title textarea always reflows height on window, sidebar, or page-width resizes
  useLayoutEffect(() => {
    const el = titleTextareaRef.current;
    if (!el) return;
    let rafId = 0;
    const resize = () => {
      const node = titleTextareaRef.current;
      if (!node) return;
      const prevHeight = node.style.height;
      node.style.height = 'auto';
      const nextHeight = `${node.scrollHeight}px`;
      if (nextHeight !== prevHeight) {
        node.style.height = nextHeight;
      } else {
        node.style.height = prevHeight;
      }
    };
    const scheduleResize = () => {
      if (rafId) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        rafId = 0;
        resize();
      });
    };
    resize();
    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined' && el.parentElement) {
      ro = new ResizeObserver(scheduleResize);
      // Observe only the parent container width (never the textarea itself) to prevent ResizeObserver loops
      ro.observe(el.parentElement);
    }
    window.addEventListener('resize', scheduleResize);
    scheduleResize();
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      window.removeEventListener('resize', scheduleResize);
      ro?.disconnect();
    };
  }, [
    document.id,
    document.title,
    viewMode,
    editingMode,
    pageWidthMode,
    customWidthPx,
    leftMarginPx,
    rightMarginPx,
    isLeftPanelOpen,
    isRightPanelOpen,
    headerConfig.fontSizePx,
    headerConfig.fontFamily,
    headerConfig.placement,
  ]);

  const commitPageLayout = (patch: Partial<DocumentPageLayout>) => {
    const next: DocumentPageLayout = {
      pageWidthMode: patch.pageWidthMode ?? pageWidthMode,
      customWidthPx: patch.customWidthPx ?? customWidthPx,
      leftMarginPx: patch.leftMarginPx ?? leftMarginPx,
      rightMarginPx: patch.rightMarginPx ?? rightMarginPx,
      pagePreset: patch.pagePreset !== undefined ? patch.pagePreset : pagePreset,
      pageScale: patch.pageScale !== undefined ? patch.pageScale : pageScale,
      headerConfig:
        patch.headerConfig !== undefined
          ? patch.headerConfig
          : document.pageLayout?.headerConfig,
      canvasStyle:
        patch.canvasStyle !== undefined
          ? patch.canvasStyle
          : document.pageLayout?.canvasStyle,
    };
    if (patch.pageWidthMode !== undefined) setLocalPageWidthMode(patch.pageWidthMode);
    if (patch.customWidthPx !== undefined) setLocalCustomWidthPx(patch.customWidthPx);
    if (patch.leftMarginPx !== undefined) setLocalLeftMarginPx(patch.leftMarginPx);
    if (patch.rightMarginPx !== undefined) setLocalRightMarginPx(patch.rightMarginPx);
    onUpdatePageLayout?.(next);
  };

  const handleUpdateHeaderConfig = (patch: Partial<DocumentHeaderConfig>) => {
    commitPageLayout({
      headerConfig: {
        ...(document.pageLayout?.headerConfig || {}),
        ...patch,
      },
    });
  };

  const handleUpdateCanvasStyle = (patch: Partial<DocumentCanvasStyleConfig>) => {
    commitPageLayout({
      canvasStyle: {
        ...(document.pageLayout?.canvasStyle || {}),
        ...patch,
      },
    });
  };

  const handleResetUiCraft = () => {
    commitPageLayout({
      headerConfig: { ...DEFAULT_HEADER_CONFIG },
      canvasStyle: { ...DEFAULT_CANVAS_STYLE },
    });
  };

  // Subtle Spring Entry Animation Tracking: animate ONLY newly inserted blocks after initial doc load
  const knownBlockIdsDocRef = useRef<string>(document.id);
  const knownBlockIdsRef = useRef<Set<string>>(new Set(document.blocks.map((b) => b.id)));
  const [newlyInsertedBlockIds, setNewlyInsertedBlockIds] = useState<Set<string>>(() => new Set());
  const springTimersRef = useRef<Map<string, number>>(new Map());

  useEffect(() => {
    if (knownBlockIdsDocRef.current !== document.id) {
      knownBlockIdsDocRef.current = document.id;
      knownBlockIdsRef.current = new Set(document.blocks.map((b) => b.id));
      springTimersRef.current.forEach((timerId) => window.clearTimeout(timerId));
      springTimersRef.current.clear();
      setNewlyInsertedBlockIds(new Set());
      setCraftBlockId(null);
      return;
    }

    const added: string[] = [];
    const currentIdSet = new Set<string>();
    for (const b of document.blocks) {
      currentIdSet.add(b.id);
      if (!knownBlockIdsRef.current.has(b.id)) {
        added.push(b.id);
        knownBlockIdsRef.current.add(b.id);
      }
    }

    // Prune deleted IDs so re-adding via undo/redo can still animate nicely
    knownBlockIdsRef.current.forEach((id) => {
      if (!currentIdSet.has(id)) knownBlockIdsRef.current.delete(id);
    });

    if (added.length > 0) {
      setNewlyInsertedBlockIds((prev) => {
        const next = new Set(prev);
        added.forEach((id) => next.add(id));
        return next;
      });
      added.forEach((id) => {
        const existingTimer = springTimersRef.current.get(id);
        if (existingTimer) window.clearTimeout(existingTimer);
        const timerId = window.setTimeout(() => {
          springTimersRef.current.delete(id);
          setNewlyInsertedBlockIds((prev) => {
            if (!prev.has(id)) return prev;
            const next = new Set(prev);
            next.delete(id);
            return next;
          });
        }, 650);
        springTimersRef.current.set(id, timerId);
      });
    }
  }, [document.id, document.blocks]);

  useEffect(() => {
    return () => {
      springTimersRef.current.forEach((timerId) => window.clearTimeout(timerId));
      springTimersRef.current.clear();
    };
  }, []);

  const setPageWidthMode = (mode: 'standard' | 'wide' | 'full' | 'custom') =>
    commitPageLayout({ pageWidthMode: mode, pagePreset: mode === 'custom' ? 'custom' : mode });
  const setCustomWidthPx = (width: number) =>
    commitPageLayout({ customWidthPx: width, pagePreset: 'custom' });
  const setLeftMarginPx = (margin: number) => commitPageLayout({ leftMarginPx: margin });
  const setRightMarginPx = (margin: number) => commitPageLayout({ rightMarginPx: margin });

  const isAnyScaleDragging = isRulerDragging || edgeResizingBlockId !== null;
  const docWidthPx = pageWidthMode === 'standard' ? 896 : pageWidthMode === 'wide' ? 1152 : customWidthPx;
  const effectiveContentWidth = Math.max(240, docWidthPx - 48 - leftMarginPx - rightMarginPx);
  const MIN_SIDE_SLOT_PX = 68;
  const ROW_GAP_PX = 12;

  // Search state
  const [searchQuery, setSearchQuery] = useState('');
  const [currentMatchIdx, setCurrentMatchIdx] = useState(0);

  // Active color picker block ID, transform dropdown block ID, more menu block ID, image drawer block ID & capsule drawer block ID
  const [activeColorBlockId, setActiveColorBlockId] = useState<string | null>(null);
  const [activeTransformBlockId, setActiveTransformBlockId] = useState<string | null>(null);
  const [activeMoreMenuBlockId, setActiveMoreMenuBlockId] = useState<string | null>(null);
  const [internalImageDrawerBlockId, setInternalImageDrawerBlockId] = useState<string | null>(null);
  const activeImageDrawerBlockId =
    controlledImageSettingsBlockId !== undefined
      ? controlledImageSettingsBlockId
      : internalImageDrawerBlockId;
  const openImageSettingsPanel = (blockId: string) => {
    if (onOpenImageSettings) {
      onOpenImageSettings(blockId, document.id);
    } else {
      setInternalImageDrawerBlockId(blockId);
    }
  };
  const closeImageSettingsPanel = () => {
    if (onCloseImageSettings) {
      onCloseImageSettings();
    } else {
      setInternalImageDrawerBlockId(null);
    }
  };
  const [activeCapsuleDrawerBlockId, setActiveCapsuleDrawerBlockId] = useState<string | null>(null);
  const [copiedRefBlockId, setCopiedRefBlockId] = useState<string | null>(null);
  const [focusedBlockId, setFocusedBlockId] = useState<string | null>(null);
  useEffect(() => {
    onActiveBlockFocusChange?.(focusedBlockId);
  }, [focusedBlockId, onActiveBlockFocusChange]);
  useEffect(() => {
    for (const blk of document.blocks) {
      if (blk.type === 'code' && blk.content) {
        const lang = blk.language || detectCodeLanguage(blk.content);
        registerWorkspaceCodeSymbols(blk.id, blk.content, lang);
      }
    }
  }, [document.blocks]);
  const [isSelectionToolbarVisible, setIsSelectionToolbarVisible] = useState(false);
  const [blockSelections, setBlockSelections] = useState<Record<string, { start: number; end: number }>>({});
  const [activeSideAddSlot, setActiveSideAddSlot] = useState<{
    rowKey: string;
    anchorBlockId: string;
    side: 'left' | 'right';
  } | null>(null);
  const pendingClickTimerRef = useRef<number | null>(null);
  const lastRealDocIdRef = useRef<string>(document.id);
  const lastScrollCaptureAtRef = useRef<number>(0);

  const computeAndPersistScrollSnapshot = (
    container: HTMLDivElement | null,
    docId: string,
    mode: 'edit' | 'reading' | 'mindmap' | 'graph',
    persistToStorage: boolean
  ) => {
    if (!container || !docId || docId === 'empty-jotting') return;
    const maxScroll = Math.max(1, container.scrollHeight - container.clientHeight);
    const ratio = container.scrollTop / maxScroll;
    const containerRect = container.getBoundingClientRect();
    let anchorBlockId: string | null = null;
    let offsetTop = 0;

    const candidates = container.querySelectorAll<HTMLElement>('[id^="block-read-"], [id^="block-"]');
    for (let i = 0; i < candidates.length; i++) {
      const el = candidates[i];
      if (el.id.startsWith('block-input-')) continue;
      const rect = el.getBoundingClientRect();
      if (rect.height > 0 && rect.bottom > containerRect.top + 8) {
        anchorBlockId = el.id.replace(/^block-read-/, '').replace(/^block-/, '');
        offsetTop = rect.top - containerRect.top;
        break;
      }
    }

    const snapshot = {
      docId,
      viewMode: mode,
      blockId: anchorBlockId,
      offsetTop,
      ratio,
      scrollTop: container.scrollTop,
    };
    scrollAnchorRef.current = snapshot;

    if (persistToStorage) {
      try {
        localStorage.setItem(`jotting_doc_scroll_${docId}`, JSON.stringify(snapshot));
      } catch {}
    }
  };

  const captureScrollSnapshot = (
    container: HTMLDivElement | null,
    docId: string,
    mode: 'edit' | 'reading' | 'mindmap' | 'graph'
  ) => {
    if (!container || !docId || docId === 'empty-jotting') return;

    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (now - lastScrollCaptureAtRef.current >= 120) {
      lastScrollCaptureAtRef.current = now;
      computeAndPersistScrollSnapshot(container, docId, mode, false);
    }

    if (scrollSaveTimerRef.current !== null) {
      window.clearTimeout(scrollSaveTimerRef.current);
    }
    scrollSaveTimerRef.current = window.setTimeout(() => {
      lastScrollCaptureAtRef.current = typeof performance !== 'undefined' ? performance.now() : Date.now();
      computeAndPersistScrollSnapshot(container, docId, mode, true);
    }, 140);
  };

  useEffect(() => {
    if (!document.id || document.id === 'empty-jotting') return;
    if (lastRealDocIdRef.current === document.id) return;
    lastRealDocIdRef.current = document.id;
    setFocusedBlockId(null);
    setSelectedBlockIds([]);
    setActiveColorBlockId(null);
    setActiveTransformBlockId(null);
    setActiveMoreMenuBlockId(null);
    setInternalImageDrawerBlockId(null);
    setActiveCapsuleDrawerBlockId(null);
    setActiveInsertMenuIndex(null);
    setActiveSideAddSlot(null);
    setIsSelectionToolbarVisible(false);
    setSearchQuery('');
    setCurrentMatchIdx(0);
    setSlashMenuState((prev) => (prev.isOpen ? { ...prev, isOpen: false, blockId: null, query: '' } : prev));
    setWikilinkMenuState((prev) => (prev.isOpen ? { ...prev, isOpen: false, blockId: null, query: '' } : prev));
    setLatexAutocompleteState((prev) => (prev.isOpen ? { ...prev, isOpen: false, blockId: null, searchQuery: '' } : prev));
  }, [document.id]);

  // Preserve exact content/block scroll position when toggling Reading <-> Edit Mode, and restore saved doc scroll on reopen
  useLayoutEffect(() => {
    const prevCtx = prevScrollContextRef.current;
    prevScrollContextRef.current = { docId: document.id, viewMode };

    if (!document.id || document.id === 'empty-jotting') return;
    if (viewMode !== 'reading' && viewMode !== 'edit') return;

    const targetContainer = viewMode === 'reading' ? readingScrollRef.current : editorScrollRef.current;
    if (!targetContainer) return;

    const isSameDocModeSwitch =
      prevCtx.docId === document.id &&
      prevCtx.viewMode !== viewMode &&
      (prevCtx.viewMode === 'reading' || prevCtx.viewMode === 'edit');

    let targetSnapshot =
      isSameDocModeSwitch && scrollAnchorRef.current?.docId === document.id
        ? scrollAnchorRef.current
        : null;

    if (!targetSnapshot && prevCtx.docId !== document.id) {
      try {
        const raw = localStorage.getItem(`jotting_doc_scroll_${document.id}`);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && typeof parsed.scrollTop === 'number') {
            targetSnapshot = parsed;
          }
        }
      } catch {}
      if (!targetSnapshot) {
        targetContainer.scrollTop = 0;
        return;
      }
    }

    if (!targetSnapshot) return;

    userInteractedSinceSwitchRef.current = false;

    const applyAnchoredScroll = () => {
      if (userInteractedSinceSwitchRef.current) return;
      const container = viewMode === 'reading' ? readingScrollRef.current : editorScrollRef.current;
      if (!container) return;

      if (targetSnapshot!.blockId) {
        const prefix = viewMode === 'reading' ? 'block-read-' : 'block-';
        const matchedEl = window.document.getElementById(`${prefix}${targetSnapshot!.blockId}`);
        if (matchedEl) {
          const cRect = container.getBoundingClientRect();
          const eRect = matchedEl.getBoundingClientRect();
          const currentOffset = eRect.top - cRect.top;
          const nextScrollTop = Math.max(0, container.scrollTop + (currentOffset - targetSnapshot!.offsetTop));
          container.scrollTop = nextScrollTop;
          return;
        }
      }

      const maxScroll = Math.max(0, container.scrollHeight - container.clientHeight);
      if (maxScroll > 0 && targetSnapshot!.ratio > 0) {
        container.scrollTop = Math.round(targetSnapshot!.ratio * maxScroll);
      } else {
        container.scrollTop = Math.max(0, targetSnapshot!.scrollTop || 0);
      }
    };

    applyAnchoredScroll();
    const rafId = window.requestAnimationFrame(applyAnchoredScroll);
    const settleId = window.setTimeout(applyAnchoredScroll, 90);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(settleId);
    };
  }, [viewMode, document.id]);

  // Clear focus only if the currently focused block was explicitly removed
  useEffect(() => {
    if (focusedBlockId && !document.blocks.some((b) => b.id === focusedBlockId)) {
      setFocusedBlockId(null);
    }
  }, [document.blocks, focusedBlockId]);

  const blockRowGroups = useMemo(() => {
    const groups: {
      rowKey: string;
      rowId?: string;
      items: { block: ContentBlock; index: number }[];
    }[] = [];

    document.blocks.forEach((block, index) => {
      const isFloatedImg = block.type === 'image' && (block.imageWrap === 'left' || block.imageWrap === 'right');
      const last = groups[groups.length - 1];
      if (block.layoutRowId && !isFloatedImg && last && last.rowId === block.layoutRowId) {
        last.items.push({ block, index });
      } else {
        groups.push({
          rowKey: block.layoutRowId ? `row-${block.layoutRowId}-${index}` : `single-${block.id}`,
          rowId: !isFloatedImg ? block.layoutRowId : undefined,
          items: [{ block, index }],
        });
      }
    });

    return groups;
  }, [document.blocks]);

  const getStandaloneSideLayout = (block: ContentBlock) => {
    const isFloatedLeft = block.type === 'image' && block.imageWrap === 'left';
    const isFloatedRight = block.type === 'image' && block.imageWrap === 'right';
    const isFloatedCenter = block.type === 'image' && block.imageWrap === 'center';
    const effLeft = block.blockLeftMarginPx ?? 0;
    const effRight = block.blockRightMarginPx ?? 0;
    const effWidth = block.blockWidthPx;
    const isNegativeBleed = effLeft < 0 || effRight < 0;

    if (block.type === 'pagebreak' || isFloatedLeft || isFloatedRight || isFloatedCenter || isNegativeBleed) {
      return {
        leftSpacePx: 0,
        rightSpacePx: 0,
        occupiedWidth: effectiveContentWidth,
        hasLeftSlot: false,
        hasRightSlot: false,
        smallLeftOffset: 0,
      };
    }

    let leftSpacePx = 0;
    let rightSpacePx = 0;
    let occupiedWidth = effectiveContentWidth;

    if (effLeft === 0 && effRight === 0 && effWidth && effWidth > 0 && effWidth < effectiveContentWidth) {
      occupiedWidth = effWidth;
      leftSpacePx = Math.max(0, (effectiveContentWidth - occupiedWidth) / 2);
      rightSpacePx = Math.max(0, (effectiveContentWidth - occupiedWidth) / 2);
    } else if (effLeft > 0 || effRight > 0) {
      leftSpacePx = Math.max(0, effLeft);
      const maxAvail = Math.max(120, effectiveContentWidth - leftSpacePx - Math.max(0, effRight));
      occupiedWidth = effWidth && effWidth > 0 ? Math.min(effWidth, maxAvail) : maxAvail;
      rightSpacePx = Math.max(0, effectiveContentWidth - leftSpacePx - occupiedWidth);
    }

    const hasLeftSlot = leftSpacePx >= MIN_SIDE_SLOT_PX;
    const hasRightSlot = rightSpacePx >= MIN_SIDE_SLOT_PX;
    const smallLeftOffset = !hasLeftSlot && hasRightSlot && leftSpacePx > 0 ? leftSpacePx : 0;

    return { leftSpacePx, rightSpacePx, occupiedWidth, hasLeftSlot, hasRightSlot, smallLeftOffset };
  };

  const handleInsertIntoSideSlot = (
    anchorBlock: ContentBlock,
    side: 'left' | 'right',
    type: BlockType,
    slotContext: {
      occupiedWidth: number;
      leftSpacePx: number;
      rightSpacePx: number;
      isAlreadyMultiRow: boolean;
    }
  ) => {
    const rowId = anchorBlock.layoutRowId || `row-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
    const anchorUpdates: Partial<ContentBlock> = {
      blockLeftMarginPx: 0,
      blockRightMarginPx: 0,
    };
    const newBlockUpdates: Partial<ContentBlock> = {};

    if (!slotContext.isAlreadyMultiRow) {
      anchorUpdates.blockWidthPx = Math.round(slotContext.occupiedWidth);
      if (side === 'left') {
        newBlockUpdates.blockWidthPx = Math.max(140, Math.round(slotContext.leftSpacePx - ROW_GAP_PX));
      }
    }

    if (onInsertSideBlock) {
      const insertedId = onInsertSideBlock(anchorBlock.id, side, type, {
        anchorUpdates,
        newBlockUpdates,
        rowId,
      });
      if (typeof insertedId === 'string' && insertedId) {
        setFocusedBlockId(insertedId);
      }
    } else {
      onUpdateBlock(anchorBlock.id, { ...anchorUpdates, layoutRowId: rowId });
      const idx = document.blocks.findIndex((b) => b.id === anchorBlock.id);
      handleAddNewBlock(type, side === 'left' ? Math.max(-1, idx - 1) : idx);
    }
    setActiveSideAddSlot(null);
  };

  const SIDE_ADD_OPTIONS: {
    type: BlockType;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    iconClass: string;
  }[] = [
    { type: 'paragraph', label: 'Paragraph', icon: FileText, iconClass: 'text-emerald-400' },
    { type: 'heading', label: 'Heading', icon: Heading1, iconClass: 'text-white' },
    { type: 'code', label: 'Code', icon: Code, iconClass: 'text-cyan-400' },
    { type: 'latex', label: 'LaTeX', icon: Sigma, iconClass: 'text-indigo-400' },
    { type: 'callout', label: 'Callout', icon: AlertCircle, iconClass: 'text-amber-400' },
    { type: 'table', label: 'Table', icon: TableIcon, iconClass: 'text-cyan-400' },
    { type: 'quote', label: 'Quote', icon: Quote, iconClass: 'text-purple-400' },
    { type: 'question', label: 'Question', icon: HelpCircle, iconClass: 'text-blue-400' },
    { type: 'interactive', label: 'Preview Block', icon: AppWindow, iconClass: 'text-sky-400' },
    { type: 'image', label: 'Image', icon: ImageIcon, iconClass: 'text-emerald-400' },
    { type: 'mindmap', label: 'Mind Map', icon: GitFork, iconClass: 'text-indigo-400' },
  ];

  const renderSideAddSlot = (params: {
    rowKey: string;
    anchorBlock: ContentBlock;
    side: 'left' | 'right';
    approxSlotWidth: number;
    fixedWidthPx?: number;
    slotContext: {
      occupiedWidth: number;
      leftSpacePx: number;
      rightSpacePx: number;
      isAlreadyMultiRow: boolean;
    };
  }) => {
    const { rowKey, anchorBlock, side, approxSlotWidth, fixedWidthPx, slotContext } = params;
    const isMenuOpen =
      activeSideAddSlot?.rowKey === rowKey &&
      activeSideAddSlot?.anchorBlockId === anchorBlock.id &&
      activeSideAddSlot?.side === side;

    return (
      <div
        key={`side-slot-${rowKey}-${side}`}
        style={
          fixedWidthPx
            ? { flex: `0 0 ${Math.max(MIN_SIDE_SLOT_PX, Math.round(fixedWidthPx))}px`, minWidth: 0 }
            : undefined
        }
        className={`${fixedWidthPx ? '' : 'flex-1 min-w-[68px]'} self-stretch flex flex-col justify-start items-start rounded-2xl border border-dashed transition-all p-2.5 relative ${
          isMenuOpen
            ? 'border-indigo-500/70 bg-indigo-500/[0.06] z-30'
            : 'border-slate-300/70 dark:border-neutral-800/80 hover:border-indigo-500/50 bg-slate-50/40 dark:bg-neutral-950/35 hover:bg-indigo-500/[0.03]'
        }`}
      >
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setActiveSideAddSlot(
              isMenuOpen ? null : { rowKey, anchorBlockId: anchorBlock.id, side }
            );
          }}
          className="side-add-trigger inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-neutral-900 hover:bg-white text-neutral-300 hover:text-black border border-neutral-800 hover:border-white shadow-md transition-all cursor-pointer text-xs font-semibold shrink-0 self-start whitespace-nowrap"
          title={`Add block on ${side} side`}
        >
          <Plus className="w-3.5 h-3.5 shrink-0" />
          {approxSlotWidth >= 145 && <span>Add block</span>}
        </button>

        {isMenuOpen && (
          <div
            onClick={(e) => e.stopPropagation()}
            className="side-add-menu absolute left-2 top-12 z-40 w-52 bg-[#111218] border border-neutral-700 rounded-2xl p-2 shadow-2xl animate-in fade-in zoom-in-95 duration-150"
          >
            <div className="flex items-center justify-between px-2 pb-1.5 mb-1 border-b border-neutral-800">
              <span className="text-[10px] font-bold uppercase tracking-wider text-neutral-400">
                Add to {side} side
              </span>
              <button
                type="button"
                onClick={() => setActiveSideAddSlot(null)}
                className="p-0.5 text-neutral-400 hover:text-white rounded cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-1">
              {SIDE_ADD_OPTIONS.map((opt) => {
                const IconComp = opt.icon;
                return (
                  <button
                    key={opt.type}
                    type="button"
                    onClick={() => handleInsertIntoSideSlot(anchorBlock, side, opt.type, slotContext)}
                    className="flex items-center gap-1.5 px-2 py-1.5 rounded-xl bg-neutral-900/90 hover:bg-white text-neutral-200 hover:text-black border border-neutral-800/80 text-xs font-medium transition-colors cursor-pointer text-left"
                  >
                    <IconComp className={`w-3.5 h-3.5 shrink-0 ${opt.iconClass}`} />
                    <span className="truncate">{opt.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>
    );
  };

  const focusedBlock = useMemo(() => {
    if (!focusedBlockId) return null;
    return document.blocks.find((b) => b.id === focusedBlockId) || null;
  }, [document.blocks, focusedBlockId]);

  const handleApplyMarginToAllBlocks = (leftMargin: number, rightMargin: number, widthPx?: number) => {
    onPushLayoutSnapshot?.('Apply margins to all blocks');
    document.blocks.forEach((b) => {
      onUpdateBlock(b.id, {
        blockLeftMarginPx: leftMargin,
        blockRightMarginPx: rightMargin,
        blockWidthPx: widthPx,
      });
    });
  };

  useEffect(() => {
    if (!edgeResizingBlockId) return;

    const handleMouseMove = (e: MouseEvent) => {
      const session = edgeResizeSessionRef.current;
      if (!session) return;
      const deltaX = e.clientX - session.startClientX;

      if (session.isMultiBlockRow) {
        const nextWidth =
          session.side === 'right'
            ? Math.max(140, Math.min(effectiveContentWidth, Math.round(session.initialWidth + deltaX)))
            : Math.max(140, Math.min(effectiveContentWidth, Math.round(session.initialWidth - deltaX)));
        onUpdateBlock(session.blockId, {
          blockLeftMarginPx: 0,
          blockRightMarginPx: 0,
          blockWidthPx: nextWidth,
        });
        return;
      }

      if (session.side === 'left') {
        const maxLeft = Math.max(-24, effectiveContentWidth - Math.max(0, session.initialRight) - 140);
        const clampedLeft = Math.round(Math.max(-24, Math.min(maxLeft, session.initialLeft + deltaX)));
        onUpdateBlock(session.blockId, {
          blockLeftMarginPx: clampedLeft,
          blockRightMarginPx: Math.round(session.initialRight),
          blockWidthPx: undefined,
        });
      } else {
        const maxRight = Math.max(-24, effectiveContentWidth - Math.max(0, session.initialLeft) - 140);
        const clampedRight = Math.round(Math.max(-24, Math.min(maxRight, session.initialRight - deltaX)));
        onUpdateBlock(session.blockId, {
          blockLeftMarginPx: Math.round(session.initialLeft),
          blockRightMarginPx: clampedRight,
          blockWidthPx: undefined,
        });
      }
    };

    const handleMouseUp = () => {
      edgeResizeSessionRef.current = null;
      setEdgeResizingBlockId(null);
      onResizeTransactionEnd?.();
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [edgeResizingBlockId, effectiveContentWidth]);

  const [pastedImageModal, setPastedImageModal] = useState<{
    isOpen: boolean;
    imageDataUrl: string;
    imageFile?: File | null;
    targetBlockId?: string;
  }>({
    isOpen: false,
    imageDataUrl: '',
    imageFile: null,
  });

  const openPastedImageModal = (dataUrl: string, file?: File | null, targetBlockId?: string) => {
    setPastedImageModal({
      isOpen: true,
      imageDataUrl: dataUrl,
      imageFile: file || null,
      targetBlockId: targetBlockId || focusedBlockId || undefined,
    });
  };

  const handleConfirmPastedImageAsBlock = (options: {
    caption?: string;
    width?: number;
    wrap?: 'none' | 'left' | 'right' | 'center';
  }) => {
    if (!pastedImageModal.imageDataUrl) return;
    const newBlock: ContentBlock = {
      id: `blk-img-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      type: 'image',
      imageUrl: pastedImageModal.imageDataUrl,
      caption: options.caption || 'Pasted Image',
      imageWidth: options.width || 640,
      imageWrap: options.wrap || 'center',
    };
    if (onInsertBlocks) {
      onInsertBlocks([newBlock], pastedImageModal.targetBlockId);
    } else {
      onAddBlock('image');
    }
    setTransformToast('Pasted Image Block into document!');
    setTimeout(() => setTransformToast(null), 3000);
  };

  const handleConfirmPastedImageAsDiagram = () => {
    if (!pastedImageModal.imageDataUrl) return;
    const newBlock: ContentBlock = {
      id: `blk-diag-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      type: 'diagram',
      diagramType: 'freehand',
      freehandData: pastedImageModal.imageDataUrl,
      content: 'Pasted Architecture Diagram',
    };
    if (onInsertBlocks) {
      onInsertBlocks([newBlock], pastedImageModal.targetBlockId);
    }
    setTransformToast('Pasted Diagram Canvas into document!');
    setTimeout(() => setTransformToast(null), 3000);
  };

  const handleConfirmPastedImageAsBanner = () => {
    if (!pastedImageModal.imageDataUrl) return;
    const existingBanner = document.blocks.find((b) => b.type === 'banner');
    if (existingBanner) {
      onUpdateBlock(existingBanner.id, { imageUrl: pastedImageModal.imageDataUrl });
    } else {
      const bannerBlock: ContentBlock = {
        id: `blk-banner-${Date.now()}`,
        type: 'banner',
        bannerTitle: document.title,
        imageUrl: pastedImageModal.imageDataUrl,
        content: 'Cover banner',
      };
      if (onInsertBlocks) {
        onInsertBlocks([bannerBlock]);
      }
    }
    setTransformToast('Set document cover banner!');
    setTimeout(() => setTransformToast(null), 3000);
  };

  const handleConfirmPastedImageAsAttachment = () => {
    if (!pastedImageModal.imageDataUrl) return;
    const newAtt: Attachment = {
      id: `att-${Date.now()}`,
      name: pastedImageModal.imageFile?.name || `Clipboard Image ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}.png`,
      type: 'image',
      size: pastedImageModal.imageFile ? `${(pastedImageModal.imageFile.size / 1024).toFixed(1)} KB` : 'Pasted PNG',
      url: pastedImageModal.imageDataUrl,
      addedAt: new Date().toISOString(),
      uploadedAt: new Date().toISOString(),
    };
    if (onAddAttachment) {
      onAddAttachment(newAtt);
    }
    setTransformToast('Added pasted image to Vault Attachments!');
    setTimeout(() => setTransformToast(null), 3000);
  };

  const handleDuplicateBlock = (blockId: string) => {
    if (customOnDuplicateBlock) {
      customOnDuplicateBlock(blockId);
      return;
    }
    const blockIndex = document.blocks.findIndex((b) => b.id === blockId);
    if (blockIndex === -1) return;
    const original = document.blocks[blockIndex];
    const cloned: ContentBlock = {
      ...JSON.parse(JSON.stringify(original)),
      id: `blk-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
    };
    if (onInsertBlocks) {
      onInsertBlocks([cloned], blockId);
    }
    setTransformToast('Duplicated block successfully!');
    setTimeout(() => setTransformToast(null), 2500);
  };

  const handleResetAllBlockMargins = () => {
    onPushLayoutSnapshot?.('Reset all block margins');
    document.blocks.forEach((b) => {
      onUpdateBlock(b.id, {
        blockLeftMarginPx: undefined,
        blockRightMarginPx: undefined,
        blockWidthPx: undefined,
        layoutRowId: undefined,
      });
    });
  };

  // Global window paste listener: Automatically captures pasted images from clipboard (Ctrl+V) anywhere in workspace
  useEffect(() => {
    const handleGlobalWindowPaste = (e: ClipboardEvent) => {
      if (e.defaultPrevented) return;
      const target = e.target as HTMLElement | null;
      // Do not intercept if actively typing inside Monaco Code editor or REPL
      if (target?.closest('.monaco-editor') || target?.closest('#dockable-repl-terminal')) {
        return;
      }

      // Check for image data in clipboard items
      const items = e.clipboardData?.items;
      if (items && items.length > 0) {
        for (let i = 0; i < items.length; i++) {
          const item = items[i];
          if (item.type.indexOf('image') !== -1) {
            const file = item.getAsFile();
            if (file) {
              e.preventDefault();
              e.stopPropagation();
              const reader = new FileReader();
              reader.onload = (loadEvt) => {
                const dataUrl = loadEvt.target?.result as string;
                if (dataUrl) {
                  openPastedImageModal(dataUrl, file, focusedBlockId || undefined);
                }
              };
              reader.readAsDataURL(file);
              return;
            }
          }
        }
      }

      // Check for image files in clipboard files
      const files = e.clipboardData?.files;
      if (files && files.length > 0) {
        for (let i = 0; i < files.length; i++) {
          const file = files[i];
          if (file.type.startsWith('image/')) {
            e.preventDefault();
            e.stopPropagation();
            const reader = new FileReader();
            reader.onload = (loadEvt) => {
              const dataUrl = loadEvt.target?.result as string;
              if (dataUrl) {
                openPastedImageModal(dataUrl, file, focusedBlockId || undefined);
              }
            };
            reader.readAsDataURL(file);
            return;
          }
        }
      }
    };

    window.addEventListener('paste', handleGlobalWindowPaste);
    return () => window.removeEventListener('paste', handleGlobalWindowPaste);
  }, [focusedBlockId]);

  // Close block management expanded menus on outside pointerdown
  useEffect(() => {
    if (!activeColorBlockId && !activeTransformBlockId && !activeMoreMenuBlockId && !activeSideAddSlot) return;

    const handleOutsidePointerDown = (e: MouseEvent | TouchEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (
        target.closest('.block-management-toolbar') ||
        target.closest('.block-menu-dropdown') ||
        target.closest('.side-add-menu') ||
        target.closest('.side-add-trigger')
      ) {
        return;
      }
      setActiveColorBlockId(null);
      setActiveTransformBlockId(null);
      setActiveMoreMenuBlockId(null);
      setActiveSideAddSlot(null);
    };

    window.addEventListener('pointerdown', handleOutsidePointerDown);
    return () => {
      window.removeEventListener('pointerdown', handleOutsidePointerDown);
    };
  }, [activeColorBlockId, activeTransformBlockId, activeMoreMenuBlockId, activeSideAddSlot]);

  const handleSmartPaste = (e: React.ClipboardEvent<HTMLElement>, targetBlockId?: string) => {
    if (!e.clipboardData) return;

    const htmlData = e.clipboardData.getData('text/html') || '';
    const plainText = e.clipboardData.getData('text/plain') || '';
    const hasSubstantialText =
      plainText.trim().length > 20 ||
      /<(?:p|h[1-6]|ul|ol|li|pre|table|blockquote|a)\b/i.test(htmlData);

    // Find optional image file in clipboard items or files
    let clipboardImageFile: File | null = null;
    const items = e.clipboardData.items;
    if (items && items.length > 0) {
      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        if (item.type.indexOf('image') !== -1) {
          const file = item.getAsFile();
          if (file) {
            clipboardImageFile = file;
            break;
          }
        }
      }
    }
    if (!clipboardImageFile) {
      const files = e.clipboardData.files;
      if (files && files.length > 0) {
        for (let i = 0; i < files.length; i++) {
          if (files[i].type.startsWith('image/')) {
            clipboardImageFile = files[i];
            break;
          }
        }
      }
    }

    // Standalone binary image paste (no substantial accompanying text/HTML)
    if (clipboardImageFile && !hasSubstantialText) {
      e.preventDefault();
      e.stopPropagation();
      const reader = new FileReader();
      reader.onload = (loadEvt) => {
        const dataUrl = loadEvt.target?.result as string;
        if (dataUrl) {
          openPastedImageModal(dataUrl, clipboardImageFile, targetBlockId);
        }
      };
      reader.readAsDataURL(clipboardImageFile);
      return;
    }

    const targetBlock = targetBlockId ? document.blocks.find((b) => b.id === targetBlockId) : undefined;
    if (targetBlockId && targetBlock?.type === 'paragraph' && !(targetBlock.content || '').trim()) {
      const rawClipText = (e.clipboardData.getData('text/plain') || '').trim();
      const isFencedStart = /^(?:```|['‘’′ʼ]{3,})/.test(rawClipText);
      if (rawClipText && !isFencedStart) {
        const detectedLang = detectCodeLanguage(rawClipText);
        const hasCodeSyntax =
          rawClipText.includes('\n') &&
          /[{};=<>()]/.test(rawClipText) &&
          /(#include\b|\bint\s+main\s*\(|\bdef\s+\w+\s*\(|\bfunction\s+\w+\s*\(|\bconst\s+\w+\s*=|\blet\s+\w+\s*=|\bfn\s+\w+\s*\(|\bfunc\s+\w+\s*\(|\b(printf|scanf|console\.log|print|println!|fmt\.Println|SELECT\s+.+\s+FROM|CREATE\s+TABLE)\b)/i.test(
            rawClipText
          );
        if (detectedLang !== 'text' && hasCodeSyntax) {
          e.preventDefault();
          e.stopPropagation();
          handleTransformBlock(targetBlockId, 'code', {
            language: undefined,
            content: rawClipText,
          });
          setFocusedBlockId(targetBlockId);
          setTransformToast(`Auto-detected ${detectedLang.toUpperCase()} code block!`);
          setTimeout(() => setTransformToast(null), 2800);
          return;
        }
      }
    }

    const parsed = parseClipboardData(e.clipboardData);
    if (parsed) {
      // Keep ALL pastes inside an existing heading or paragraph block within that same single block;
      // only expand into multiple structured blocks when pasting directly onto the canvas (no targetBlockId)
      // or into non-text container blocks.
      if (targetBlockId && (targetBlock?.type === 'heading' || targetBlock?.type === 'paragraph')) {
        return;
      }

      e.preventDefault();
      e.stopPropagation();

      const buildBlocksList = (fallbackBlobDataUrl?: string): ContentBlock[] =>
        parsed.blocks.map((b) => ({
          id: `b-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`,
          type: b.type || 'paragraph',
          content: b.content || '',
          headingLevel: b.headingLevel,
          language: b.language,
          tableData: b.tableData,
          diagramCode: b.diagramCode,
          diagramType: b.diagramType,
          freehandData: b.freehandData,
          equationLatex: b.equationLatex,
          equationSolution: b.equationSolution,
          equationSteps: b.equationSteps,
          aiSummary: b.aiSummary,
          checked: b.checked,
          calloutType: b.calloutType,
          imageUrl: b.type === 'image' && !b.imageUrl && fallbackBlobDataUrl ? fallbackBlobDataUrl : b.imageUrl,
          caption: b.caption,
          imageWrap: b.imageWrap,
          imageWidth: b.imageWidth,
          sourceUrl: b.sourceUrl,
          sourceTitle: b.sourceTitle,
          executionResult: b.executionResult,
          output: b.output,
        }));

      const finishInsert = (newBlocks: ContentBlock[]) => {
        if (onInsertBlocks && newBlocks.length > 0) {
          onInsertBlocks(newBlocks, targetBlockId);
          setFocusedBlockId(null);
        }
      };

      if (parsed.hasBlobImages && clipboardImageFile) {
        const reader = new FileReader();
        reader.onload = (loadEvt) => {
          const dataUrl = loadEvt.target?.result as string;
          finishInsert(buildBlocksList(dataUrl || undefined));
        };
        reader.readAsDataURL(clipboardImageFile);
        return;
      }

      finishInsert(buildBlocksList());
    }
  };

  const handleToggleSelectBlock = (blockId: string) => {
    setSelectedBlockIds((prev) =>
      prev.includes(blockId) ? prev.filter((id) => id !== blockId) : [...prev, blockId]
    );
  };

  const handleSelectAllBlocks = () => {
    setSelectedBlockIds(document.blocks.map((b) => b.id));
  };

  const handleClearSelectedBlocks = () => {
    setSelectedBlockIds([]);
  };

  const handleBatchResizeWidth = (widthPx: number, targetBlockIds?: string[]) => {
    const ids = targetBlockIds && targetBlockIds.length > 0 ? targetBlockIds : selectedBlockIds;
    if (ids.length === 0) return;
    onPushLayoutSnapshot?.('Batch resize blocks');
    ids.forEach((id) => {
      onUpdateBlock(id, { blockWidthPx: widthPx });
    });
  };

  // LaTeX Equation Dialog State
  const [isLatexDialogOpen, setIsLatexDialogOpen] = useState(false);
  const [latexDialogBlockId, setLatexDialogBlockId] = useState<string | null>(null);
  const [latexDialogInitialMath, setLatexDialogInitialMath] = useState('');
  const [latexDialogOriginalMath, setLatexDialogOriginalMath] = useState<string | null>(null);
  const [latexDialogInitialDisplayMode, setLatexDialogInitialDisplayMode] = useState(true);
  const [latexDialogAnchorRect, setLatexDialogAnchorRect] = useState<LatexAnchorRect | null>(null);
  const [latexBlockSolvingIds, setLatexBlockSolvingIds] = useState<Record<string, boolean>>({});
  const [latexBlockSolutions, setLatexBlockSolutions] = useState<Record<string, EquationSolveResult>>({});

  // LaTeX Quick Reference Sidebar & Autocomplete State
  const [isQuickRefSidebarOpen, setIsQuickRefSidebarOpen] = useState(false);
  const [latexAutocompleteState, setLatexAutocompleteState] = useState<{
    isOpen: boolean;
    blockId: string | null;
    searchQuery: string;
    position?: { top: number; left: number };
  }>({
    isOpen: false,
    blockId: null,
    searchQuery: '',
  });


  // Wikilink Autocomplete State ([[)
  const [wikilinkMenuState, setWikilinkMenuState] = useState<{
    isOpen: boolean;
    blockId: string | null;
    query: string;
    position: { top: number; left: number };
  }>({
    isOpen: false,
    blockId: null,
    query: '',
    position: { top: 300, left: 300 },
  });

  // Slash Autocomplete & AI Command State
  const [slashMenuState, setSlashMenuState] = useState<{
    isOpen: boolean;
    blockId: string | null;
    query: string;
    position: { top: number; left: number };
  }>({
    isOpen: false,
    blockId: null,
    query: '',
    position: { top: 300, left: 300 },
  });


  // Active block transform Toast
  const [transformToast, setTransformToast] = useState<string | null>(null);

  const handleTransformBlock = (blockId: string, newType: BlockType, extra?: Partial<ContentBlock>) => {
    const targetBlock = document.blocks.find((b) => b.id === blockId);
    if (!targetBlock) return;
    const cleanContent = targetBlock.content || '';
    const updates: Partial<ContentBlock> = {
      type: newType,
      content: cleanContent,
      ...extra,
    };
    if (newType === 'quote') {
      updates.quoteStyle = targetBlock.quoteStyle || 'bordered';
      if (!updates.quoteAuthor && targetBlock.quoteAuthor) {
        updates.quoteAuthor = targetBlock.quoteAuthor;
      }
    }
    if (newType === 'question' && (!targetBlock.questionItems || targetBlock.questionItems.length === 0)) {
      updates.questionItems = [
        {
          id: `q-${Date.now()}-0`,
          question: cleanContent || 'Key Question?',
          subtitle: '',
          answer: 'Write concise answer here. Supports **Markdown**, `inline code`, fenced ```code blocks```, ==highlights==, and $LaTeX$.',
          isExpanded: true,
        },
      ];
    }
    onUpdateBlock(blockId, updates);
    setActiveTransformBlockId(null);
    setTransformToast(
      newType === 'quote'
        ? 'Transformed block to Quote Block!'
        : newType === 'question'
        ? 'Transformed block to Collapsible Question!'
        : `Transformed block to ${newType.charAt(0).toUpperCase() + newType.slice(1)}!`
    );
    setTimeout(() => setTransformToast(null), 3200);
  };

  const handleAddNewBlock = (type: BlockType, index?: number) => {
    const newId = onAddBlock(type, index);
    if (typeof newId === 'string' && newId) {
      setFocusedBlockId(newId);
    } else {
      setTimeout(() => {
        if (index !== undefined && index >= -1 && document.blocks[index + 1]) {
          setFocusedBlockId(document.blocks[index + 1].id);
        } else if (document.blocks.length > 0) {
          setFocusedBlockId(document.blocks[document.blocks.length - 1].id);
        }
      }, 50);
    }
  };

  const handleBlockEnterPress = (
    blockId: string,
    startOffset: number,
    endOffset: number,
    splitMarkdown?: { beforeContent: string; afterContent: string }
  ) => {
    const currentBlocks = latestBlocksRef.current;
    const curIdx = currentBlocks.findIndex((b) => b.id === blockId);
    if (curIdx === -1) return;
    const curBlock = currentBlocks[curIdx];

    // If heading: pressing enter creates a new empty paragraph block below and focuses it (or splits at cursor if mid-heading)
    if (curBlock.type === 'heading') {
      if (splitMarkdown && splitMarkdown.beforeContent !== (curBlock.content || '')) {
        onUpdateBlock(blockId, { content: splitMarkdown.beforeContent });
      }
      const newBlockId = `b-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;
      const newBlock: ContentBlock = {
        id: newBlockId,
        type: 'paragraph',
        content: splitMarkdown ? splitMarkdown.afterContent : '',
      };
      if (onInsertBlocks) {
        onInsertBlocks([newBlock], blockId, { replaceIfEmpty: false });
      } else {
        onAddBlock('paragraph', curIdx);
      }
      setFocusedBlockId(newBlockId);
      return;
    }

    // If paragraph: check if user entered a code-block command (', 'python, ''', '''python, ```, ```python) before splitting
    const curContent = curBlock.content || '';
    const codeEnterCmd = extractCodeBlockStartCommand(curContent, 'enter');
    if (curBlock.type === 'paragraph' && codeEnterCmd) {
      handleTransformBlock(blockId, 'code', {
        language: codeEnterCmd.language,
        content: codeEnterCmd.remainingContent,
      });
      setFocusedBlockId(blockId);
      setTransformToast(`Transformed block to Code (${codeEnterCmd.language || 'auto-detect'})!`);
      setTimeout(() => setTransformToast(null), 2800);
      return;
    }

    // If paragraph: split content at exact cursor position
    let contentBefore = '';
    let contentAfter = '';
    if (splitMarkdown) {
      contentBefore = splitMarkdown.beforeContent;
      contentAfter = splitMarkdown.afterContent;
    } else {
      const rawContent = curBlock.content || '';
      const safeStart = Math.max(0, Math.min(startOffset, rawContent.length));
      const safeEnd = Math.max(safeStart, Math.min(endOffset, rawContent.length));
      contentBefore = rawContent.slice(0, safeStart);
      contentAfter = rawContent.slice(safeEnd);
    }

    if (contentBefore !== (curBlock.content || '')) {
      onUpdateBlock(blockId, { content: contentBefore });
    }

    const newBlockId = `b-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;
    const newBlock: ContentBlock = {
      id: newBlockId,
      type: 'paragraph',
      content: contentAfter,
    };

    if (onInsertBlocks) {
      onInsertBlocks([newBlock], blockId, { replaceIfEmpty: false });
    } else {
      onAddBlock('paragraph', curIdx);
    }
    setFocusedBlockId(newBlockId);
  };

  const handleBlockBackspaceAtStart = (blockId: string) => {
    const currentBlocks = latestBlocksRef.current;
    const curIdx = currentBlocks.findIndex((b) => b.id === blockId);
    if (curIdx === -1) return;
    const curBlock = currentBlocks[curIdx];

    const isEmpty = !(curBlock.content && curBlock.content.trim());
    if (isEmpty) {
      if (curBlock.type === 'heading' || curBlock.type === 'todo') {
        if (currentBlocks.length === 1) {
          handleTransformBlock(blockId, 'paragraph', { content: '' });
          return;
        }
      }
      if (currentBlocks.length > 1) {
        const prevBlock = curIdx > 0 ? currentBlocks[curIdx - 1] : currentBlocks[1];
        onRemoveBlock(blockId);
        if (prevBlock) {
          setFocusedBlockId(prevBlock.id);
        }
      }
      return;
    }

    if (curIdx > 0 && curBlock.type === 'paragraph') {
      const prevBlock = currentBlocks[curIdx - 1];
      if (prevBlock.type === 'paragraph' || prevBlock.type === 'heading') {
        const prevText = prevBlock.content || '';
        const curText = curBlock.content || '';
        const needsSpace =
          prevText.length > 0 &&
          curText.length > 0 &&
          !/\s$/.test(prevText) &&
          !/^\s/.test(curText);
        const mergedContent = prevText + (needsSpace ? ' ' : '') + curText;
        onUpdateBlock(prevBlock.id, { content: mergedContent });
        onRemoveBlock(blockId);
        setFocusedBlockId(prevBlock.id);
      }
    }
  };

  const handleBlockContentChange = (blockId: string, val: string) => {
    const targetBlock = latestBlocksRef.current.find((b) => b.id === blockId);

    if (targetBlock?.type === 'paragraph') {
      // Check for interactive single-line '> ' Markdown Blockquote Trigger (e.g. typing '> quote text')
      // Do not hijack multi-line pasted content into a quote block.
      if (!val.includes('\n') && (val.startsWith('> ') || val.startsWith('>\t'))) {
        const remainingText = val.replace(/^>\s?/, '');
        handleTransformBlock(blockId, 'quote', { content: remainingText });
        return;
      }

      // Check for interactive ''' / '''lang / ``` / ```lang + Space/Newline trigger,
      // but keep multi-component pastes (e.g. a code fence followed by prose/tables/headings) inside the paragraph block.
      const codePrefixCmd = extractCodeBlockStartCommand(val, 'prefix');
      const hasContentAfterClosingFence = /\r?\n\s*(?:```|['‘’′ʼ]{3,})\s*\r?\n[\s\S]*\S/.test(val);
      if (codePrefixCmd && !hasContentAfterClosingFence) {
        handleTransformBlock(blockId, 'code', {
          language: codePrefixCmd.language,
          content: codePrefixCmd.remainingContent,
        });
        setFocusedBlockId(blockId);
        setTransformToast(`Transformed block to Code (${codePrefixCmd.language || 'auto-detect'})!`);
        setTimeout(() => setTransformToast(null), 2800);
        return;
      }

      // Check if an entire standalone fenced code/plaintext block ('''...\n...''' or ```...\n...```) was pasted alone into this paragraph
      const normalizedWhole = normalizeCodeFences(val.trim());
      const standaloneFenceMatch = normalizedWhole.match(/^```([a-zA-Z0-9_+#-]*)\r?\n([\s\S]*?)\r?\n```$/);
      if (standaloneFenceMatch && !normalizedWhole.slice(3, -3).includes('```')) {
        const rawTag = standaloneFenceMatch[1];
        const innerBody = standaloneFenceMatch[2];
        const isPlain = isPlainTextContent(innerBody, rawTag);
        const detected = detectCodeLanguage(innerBody, rawTag);
        const lang = isPlain
          ? 'text'
          : rawTag
            ? mapCodeLanguageToken(rawTag, mapLanguageToBlockCodeLanguage(detected))
            : mapLanguageToBlockCodeLanguage(detected);
        handleTransformBlock(blockId, 'code', {
          language: lang,
          content: innerBody,
        });
        setFocusedBlockId(blockId);
        setTransformToast(isPlain ? 'Converted to Plain text block!' : `Converted fenced block to Code (${lang})!`);
        setTimeout(() => setTransformToast(null), 2800);
        return;
      }
    }

    onUpdateBlock(blockId, { content: val });

    // Check for '[[' Wikilink Autocomplete Trigger
    const wikilinkMatch = val.match(/\[\[([^\[\]\n]*)$/);
    if (wikilinkMatch) {
      const query = wikilinkMatch[1];
      const blockEl = window.document.getElementById(`block-${blockId}`);
      let pos = { top: 300, left: 300 };
      if (blockEl) {
        const rect = blockEl.getBoundingClientRect();
        pos = {
          top: Math.min(rect.bottom + 8, window.innerHeight - 340),
          left: Math.max(rect.left + 24, 80),
        };
      }
      setWikilinkMenuState({
        isOpen: true,
        blockId,
        query,
        position: pos,
      });
      return;
    } else if (wikilinkMenuState.isOpen) {
      setWikilinkMenuState((prev) => ({ ...prev, isOpen: false }));
    }

    // Check for '/' Slash Command Autocomplete Trigger
    const slashMatch = val.match(/^\/([a-zA-Z0-9\s]*)$/) || val.match(/\s\/([a-zA-Z0-9\s]*)$/);
    if (slashMatch) {
      const query = slashMatch[1];
      const blockEl = window.document.getElementById(`block-${blockId}`);
      let pos = { top: 300, left: 300 };
      if (blockEl) {
        const rect = blockEl.getBoundingClientRect();
        pos = {
          top: Math.min(rect.bottom + 8, window.innerHeight - 340),
          left: Math.max(rect.left + 24, 80),
        };
      }
      setSlashMenuState({
        isOpen: true,
        blockId,
        query,
        position: pos,
      });
      return;
    } else {
      if (slashMenuState.isOpen) {
        setSlashMenuState((prev) => ({ ...prev, isOpen: false }));
      }
    }

    // Check for '++' AI Floating Autocomplete Trigger

    // Check if user typed '$$' as a trigger command (e.g. content equals '$$' or ends with '$$')
    if (val.trim() === '$$' || val.endsWith('$$') || val.endsWith('$$ ')) {
      let caretAnchor: LatexAnchorRect | null = null;
      try {
        const sel = window.getSelection();
        if (sel && sel.rangeCount > 0) {
          const r = sel.getRangeAt(0).getBoundingClientRect();
          if (r && (r.width > 0 || r.height > 0 || r.top > 0 || r.left > 0)) {
            caretAnchor = {
              top: r.top,
              left: r.left,
              width: Math.max(24, r.width),
              height: Math.max(24, r.height),
              bottom: r.bottom,
              right: r.right,
            };
          }
        }
        if (!caretAnchor) {
          const blockEl = window.document.getElementById(`block-${blockId}`);
          if (blockEl) {
            const br = blockEl.getBoundingClientRect();
            caretAnchor = { top: br.top, left: br.left, width: br.width, height: br.height, bottom: br.bottom, right: br.right };
          }
        }
      } catch {}
      setLatexDialogAnchorRect(caretAnchor);
      setLatexDialogBlockId(blockId);
      setLatexDialogInitialMath('\\int_{0}^{\\infty} e^{-x^2} dx = \\frac{\\sqrt{\\pi}}{2}');
      setLatexDialogOriginalMath(null);
      setLatexDialogInitialDisplayMode(true);
      setIsLatexDialogOpen(true);
      setLatexAutocompleteState((prev) => ({ ...prev, isOpen: false }));
      return;
    }

    // $ Autocomplete Menu Trigger Detection
    const match = val.match(/\$([a-zA-Z0-9\\]*)$/);
    if (match && !val.endsWith('$$')) {
      const query = match[1];
      const blockEl = window.document.getElementById(`block-${blockId}`);
      let pos = { top: 300, left: 300 };
      if (blockEl) {
        const rect = blockEl.getBoundingClientRect();
        pos = {
          top: Math.min(rect.bottom + 8, window.innerHeight - 300),
          left: Math.max(rect.left + 24, 100),
        };
      }
      setLatexAutocompleteState({
        isOpen: true,
        blockId,
        searchQuery: query,
        position: pos,
      });
    } else {
      setLatexAutocompleteState((prev) => ({ ...prev, isOpen: false }));
    }
  };

  const handleSelectSlashOption = (option: SlashMenuOption) => {
    if (!slashMenuState.blockId) return;
    const blockIndex = document.blocks.findIndex((b) => b.id === slashMenuState.blockId);
    if (blockIndex === -1) return;


    if (option.id === 'block-wikilink') {
      const targetId = slashMenuState.blockId;
      const existingContent = document.blocks[blockIndex]?.content || '';
      const stripped = existingContent.replace(/(?:^|\s)\/[a-zA-Z0-9\s]*$/, (m) =>
        m.startsWith(' ') || m.startsWith('\n') ? `${m[0]}[[` : '[['
      );
      const nextContent = stripped.endsWith('[[')
        ? stripped
        : `${stripped ? `${stripped} ` : ''}[[`;

      onUpdateBlock(targetId, { content: nextContent });
      setSlashMenuState((prev) => ({ ...prev, isOpen: false }));
      setFocusedBlockId(targetId);

      const blockEl = window.document.getElementById(`block-${targetId}`);
      let pos = { top: 300, left: 300 };
      if (blockEl) {
        const rect = blockEl.getBoundingClientRect();
        pos = {
          top: Math.min(rect.bottom + 8, window.innerHeight - 340),
          left: Math.max(rect.left + 24, 80),
        };
      }
      setWikilinkMenuState({
        isOpen: true,
        blockId: targetId,
        query: '',
        position: pos,
      });
      return;
    }

    if (option.id === 'block-code-sandbox') {
      onUpdateBlock(slashMenuState.blockId, {
        type: 'code',
        language: 'python',
        content: `# Live Code Sandbox\nimport math\nimport numpy as np\n\nx = np.linspace(0, 10, 100)\ny = np.sin(x)\nprint("Calculated array with", len(y), "points")`,
      });
      setSlashMenuState((prev) => ({ ...prev, isOpen: false }));
      return;
    }

    if (option.id === 'block-c-code') {
      onUpdateBlock(slashMenuState.blockId, {
        type: 'code',
        language: 'c',
        content: `#include <stdio.h>\n\nint main() {\n    printf("========================================\\n");\n    printf(" Hello from C with GCC Native Compiler! \\n");\n    printf("========================================\\n\\n");\n\n    int a = 15;\n    int b = 27;\n    printf("Arithmetic: %d + %d = %d\\n", a, b, a + b);\n    printf("Product:    %d * %d = %d\\n", a, b, a * b);\n    return 0;\n}`,
      });
      setSlashMenuState((prev) => ({ ...prev, isOpen: false }));
      return;
    }

    if (option.id === 'block-quote' || option.blockType === 'quote') {
      const existingContent = document.blocks[blockIndex]?.content;
      const clean = existingContent?.replace(/^\/[a-zA-Z0-9]*\s?/, '').trim() || '';
      onUpdateBlock(slashMenuState.blockId, {
        type: 'quote',
        content: clean || 'The best way to predict the future is to invent it.',
        quoteAuthor: clean ? undefined : 'Alan Kay',
        quoteStyle: 'bordered',
      });
      setSlashMenuState((prev) => ({ ...prev, isOpen: false }));
      setTransformToast('Transformed to Quote Block!');
      setTimeout(() => setTransformToast(null), 3000);
      return;
    }

    if (option.id === 'block-question' || option.blockType === 'question') {
      const existingContent = document.blocks[blockIndex]?.content;
      const clean = existingContent?.replace(/^\/[a-zA-Z0-9]*\s?/, '').trim() || '';
      const qTitle = clean || 'What is the key concept covered in this section?';
      onUpdateBlock(slashMenuState.blockId, {
        type: 'question',
        content: qTitle,
        questionItems: [
          {
            id: `q-${Date.now()}-0`,
            question: qTitle,
            subtitle: '',
            answer:
              'Click to edit this answer with **Markdown**, `inline code`, fenced ```code blocks```, ==highlighted phrases==, bullets, links, or math ($1 \\times 10^{19}$).',
            isExpanded: true,
          },
          {
            id: `q-${Date.now()}-1`,
            question: 'Follow-up question or related detail?',
            subtitle: '',
            answer: 'Add a concise answer using **Markdown**, `inline code`, or ```code blocks```.',
            isExpanded: false,
          },
        ],
      });
      setSlashMenuState((prev) => ({ ...prev, isOpen: false }));
      setTransformToast('Inserted Collapsible Question Block!');
      setTimeout(() => setTransformToast(null), 3000);
      return;
    }

    const targetBlock = document.blocks[blockIndex];
    const prevBlocks = document.blocks.slice(0, blockIndex);

    if (option.category === 'ai' && option.aiAction) {
      const targetBlockId = slashMenuState.blockId;
      const aiAction = option.aiAction;
      const previousContent = targetBlock?.content || '';
      onUpdateBlock(targetBlockId, {
        type: 'paragraph',
        content: `Generating ${aiAction} with Gemini...`,
      });
      setTransformToast(`Generating ${aiAction} block...`);
      requestAiBlockContent(aiAction, document.title || 'Untitled Document', prevBlocks)
        .then((generated) => {
          onUpdateBlock(targetBlockId, generated);
          setTransformToast(`Generated ${aiAction} block!`);
          setTimeout(() => setTransformToast(null), 2600);
        })
        .catch((err: any) => {
          onUpdateBlock(targetBlockId, {
            type: targetBlock?.type || 'paragraph',
            content: previousContent.replace(/^\/\S*\s*/, ''),
          });
          setTransformToast(err?.message || 'AI block generation failed. Please sign in and verify server AI config.');
          setTimeout(() => setTransformToast(null), 4200);
        });
    } else if (option.blockType) {
      if (option.blockType === 'heading') {
        onUpdateBlock(slashMenuState.blockId, {
          type: 'heading',
          headingLevel: (option.headingLevel || 1) as 1 | 2 | 3,
          content: 'Heading ' + (option.headingLevel || 1),
        });
      } else if (option.blockType === 'code') {
        onUpdateBlock(slashMenuState.blockId, {
          type: 'code',
          language: 'python',
          content: '# Write code here...\nprint("Hello World")',
        });
      } else if (option.blockType === 'latex') {
        onUpdateBlock(slashMenuState.blockId, {
          type: 'latex',
          content: '\\int_{0}^{\\infty} e^{-x^2} dx = \\frac{\\sqrt{\\pi}}{2}',
        });
      } else if (option.blockType === 'table') {
        onUpdateBlock(slashMenuState.blockId, {
          type: 'table',
          tableData: {
            headers: ['Header 1', 'Header 2', 'Header 3'],
            rows: [
              ['Data 1', 'Data 2', 'Data 3'],
              ['Data 4', 'Data 5', 'Data 6'],
            ],
            caption: 'Data Table',
          },
        });
      } else if (option.blockType === 'callout') {
        onUpdateBlock(slashMenuState.blockId, {
          type: 'callout',
          calloutType: 'note',
          content: 'Important note or warning callout...',
        });
      } else if (option.blockType === 'todo') {
        onUpdateBlock(slashMenuState.blockId, {
          type: 'todo',
          checked: false,
          content: 'New task item',
        });
      } else if (option.blockType === 'mindmap') {
        onUpdateBlock(slashMenuState.blockId, {
          type: 'mindmap',
          content: '# Concept Overview\n## Section 1\n### Key Point A\n## Section 2\n### Key Point B',
        });
      } else if (option.blockType === 'banner') {
        const isLightTheme = theme === 'light';
        const generated = generateRandomGrainyBanner(isLightTheme ? 'light' : 'dark');
        onUpdateBlock(slashMenuState.blockId, {
          type: 'banner',
          bannerTitle: 'New Banner Title',
          imageUrl: generated.url,
          bannerBgOverlay: isLightTheme ? 'light' : 'dark',
          bannerBorderColor: isLightTheme ? '#0284c7' : '#38bdf8',
          bannerBorderWidth: '1px',
          content: 'Banner summary description...',
        });
      } else if (option.blockType === 'image') {
        onUpdateBlock(slashMenuState.blockId, {
          type: 'image',
          imageUrl: '',
          caption: 'Figure: Paste or upload an image',
        });
      } else if (option.blockType === 'circuit') {
        onUpdateBlock(slashMenuState.blockId, {
          type: 'circuit',
          content: 'Half Adder Digital Logic Schematic',
          circuitData: CIRCUIT_PRESETS.halfAdder.data,
        });
      } else if (option.blockType === 'cad3d') {
        onUpdateBlock(slashMenuState.blockId, {
          type: 'cad3d',
          content: '3D CAD Assembly Viewport',
          cadModelData: {
            modelType: 'procedural',
            geometryType: 'gear',
            color: '#6366f1',
            wireframe: false,
            autoRotate: true,
            showGrid: true,
          },
        });
      } else if (option.blockType === 'audio') {
        onUpdateBlock(slashMenuState.blockId, {
          type: 'audio',
          content: '',
          audioData: {
            transcript: '',
            recordedAt: new Date().toISOString(),
          },
        });
      } else if (option.blockType === 'pdfAnnotation') {
        onUpdateBlock(slashMenuState.blockId, {
          type: 'pdfAnnotation',
          content: '',
          pdfAnnotationData: {
            pageNumber: 1,
            selectedText: '',
            highlightColor: 'amber',
            createdAt: new Date().toISOString(),
          },
        });
      } else if (option.blockType === 'spacedRepetition') {
        onUpdateBlock(slashMenuState.blockId, {
          type: 'spacedRepetition',
          content: `${document.title || 'Workspace'} SM-2 Review Queue`,
          spacedRepetitionData: {
            deckTitle: `${document.title || 'Workspace'} · SM-2 Deck`,
          },
        });
      } else {
        onUpdateBlock(slashMenuState.blockId, {
          type: option.blockType,
          content: '',
        });
      }
    }

    setSlashMenuState((prev) => ({ ...prev, isOpen: false }));
  };

  const handleSelectAutocompleteSuggestion = (command: string, isDisplay?: boolean) => {
    if (latexAutocompleteState.blockId) {
      const targetBlock = document.blocks.find((b) => b.id === latexAutocompleteState.blockId);
      if (targetBlock) {
        const curContent = targetBlock.content || '';
        const formatted = isDisplay ? `$$${command}$$` : `$${command}$`;
        const updated = curContent.replace(/\$([a-zA-Z0-9\\]*)$/, () => formatted);
        onUpdateBlock(latexAutocompleteState.blockId, { content: updated });
      }
    }
    setLatexAutocompleteState((prev) => ({ ...prev, isOpen: false }));
  };

  const handleInsertLatexFromSidebar = (latexCode: string) => {
    const isDisplay = latexCode.includes('\\begin{') || latexCode.includes('\\int') || latexCode.includes('\\sum');
    const formatted = isDisplay ? `$$${latexCode}$$` : `$${latexCode}$`;

    const targetBlockId = focusedBlockId || (document.blocks.length > 0 ? document.blocks[document.blocks.length - 1].id : null);
    if (targetBlockId) {
      const block = document.blocks.find((b) => b.id === targetBlockId);
      if (block) {
        const cur = block.content || '';
        onUpdateBlock(targetBlockId, { content: cur ? `${cur} ${formatted}` : formatted });
      }
    } else {
      handleAddNewBlock('paragraph');
      const lastBlock = document.blocks[document.blocks.length - 1];
      if (lastBlock) {
        onUpdateBlock(lastBlock.id, { content: formatted });
      }
    }
  };

  const insertLatexSolutionBlocks = (anchorBlockId: string | null, result: EquationSolveResult) => {
    const stepsLines = result.steps.map((s, idx) => `${idx + 1}. **${s.title}**: ${s.explanation}${s.latex ? ` — $${s.latex}$` : ''}`);
    const solutionBlock: ContentBlock = {
      id: `b-sol-${Date.now()}`,
      type: 'callout',
      calloutType: 'tip',
      equationLatex: result.originalLatex,
      equationSolution: result.solution,
      equationSteps: result.steps,
      content: `**Solution** (${result.summary})\n\n$$${result.solution}$$\n\n${stepsLines.join('\n')}`,
    };
    if (onInsertBlocks) {
      onInsertBlocks([solutionBlock], anchorBlockId || undefined);
    } else {
      handleAddNewBlock('callout');
      const lastBlock = document.blocks[document.blocks.length - 1];
      if (lastBlock) {
        onUpdateBlock(lastBlock.id, solutionBlock);
      }
    }
  };

  const handleSolveLatexBlock = async (blockId: string, math: string) => {
    const clean = (math || '').trim();
    if (!clean) return;
    setLatexBlockSolvingIds((prev) => ({ ...prev, [blockId]: true }));
    try {
      const res = await solveLatexEquation(clean);
      setLatexBlockSolutions((prev) => ({ ...prev, [blockId]: res }));
      onUpdateBlock(blockId, {
        equationLatex: res.originalLatex,
        equationSolution: res.solution,
        equationSteps: res.steps,
      });
    } finally {
      setLatexBlockSolvingIds((prev) => ({ ...prev, [blockId]: false }));
    }
  };

  const handleInsertEquationFromDialog = (formula: string, isDisplay: boolean) => {
    const formatted = isDisplay ? `$$${formula}$$` : `$${formula}$`;
    if (latexDialogBlockId) {
      const targetBlock = document.blocks.find((b) => b.id === latexDialogBlockId);
      if (targetBlock) {
        if (targetBlock.type === 'latex') {
          onUpdateBlock(latexDialogBlockId, { content: formula });
        } else {
          const curContent = targetBlock.content || '';
          if (latexDialogOriginalMath) {
            const escaped = latexDialogOriginalMath.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            const flexEscaped = latexDialogOriginalMath
              .trim()
              .split(/\s+/)
              .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
              .join('\\s*');
            const displayRegex = new RegExp(`\\$\\$\\s*${escaped}\\s*\\$\\$`);
            const inlineRegex = new RegExp(`\\$\\s*${escaped}\\s*\\$`);
            const flexDisplayRegex = new RegExp(`\\$\\$\\s*${flexEscaped}\\s*\\$\\$`);
            const flexInlineRegex = new RegExp(`\\$\\s*${flexEscaped}\\s*\\$`);
            if (displayRegex.test(curContent)) {
              onUpdateBlock(latexDialogBlockId, { content: curContent.replace(displayRegex, () => formatted) });
            } else if (inlineRegex.test(curContent)) {
              onUpdateBlock(latexDialogBlockId, { content: curContent.replace(inlineRegex, () => formatted) });
            } else if (flexDisplayRegex.test(curContent)) {
              onUpdateBlock(latexDialogBlockId, { content: curContent.replace(flexDisplayRegex, () => formatted) });
            } else if (flexInlineRegex.test(curContent)) {
              onUpdateBlock(latexDialogBlockId, { content: curContent.replace(flexInlineRegex, () => formatted) });
            } else if (curContent.includes(latexDialogOriginalMath)) {
              onUpdateBlock(latexDialogBlockId, { content: curContent.replace(latexDialogOriginalMath, () => formatted) });
            } else {
              onUpdateBlock(latexDialogBlockId, { content: curContent ? `${curContent} ${formatted}` : formatted });
            }
          } else if (curContent.trim() === '$$' || curContent.trim() === '') {
            onUpdateBlock(latexDialogBlockId, { content: formatted });
          } else if (curContent.trim().endsWith('$$')) {
            const idx = curContent.lastIndexOf('$$');
            const updated = curContent.substring(0, idx) + formatted;
            onUpdateBlock(latexDialogBlockId, { content: updated });
          } else {
            const updated = curContent ? `${curContent} ${formatted}` : formatted;
            onUpdateBlock(latexDialogBlockId, { content: updated });
          }
        }
      }
    } else {
      handleAddNewBlock('paragraph');
      const lastBlock = document.blocks[document.blocks.length - 1];
      if (lastBlock) {
        onUpdateBlock(lastBlock.id, { content: formatted });
      }
    }
    setIsLatexDialogOpen(false);
    setLatexDialogBlockId(null);
    setLatexDialogOriginalMath(null);
  };

  const handleInsertEquationWithSolution = (formula: string, isDisplay: boolean, solution: EquationSolveResult) => {
    const anchorId = latexDialogBlockId;
    handleInsertEquationFromDialog(formula, isDisplay);
    insertLatexSolutionBlocks(anchorId, solution);
  };

  // Matching blocks for live text search
  const matchingBlocks = useMemo(() => {
    if (!searchQuery.trim()) return [];
    const q = searchQuery.toLowerCase();
    return document.blocks.filter((b) => {
      const contentMatch = b.content && b.content.toLowerCase().includes(q);
      const titleMatch = b.bannerTitle && b.bannerTitle.toLowerCase().includes(q);
      return contentMatch || titleMatch;
    });
  }, [document.blocks, searchQuery]);

  const scrollToMatch = (matchIdx: number) => {
    if (matchingBlocks.length === 0) return;
    const targetBlock = matchingBlocks[matchIdx];
    if (targetBlock) {
      const el = window.document.getElementById(`block-${targetBlock.id}`);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }
  };

  const handleNextMatch = () => {
    if (matchingBlocks.length === 0) return;
    const next = (currentMatchIdx + 1) % matchingBlocks.length;
    setCurrentMatchIdx(next);
    scrollToMatch(next);
  };

  const handlePrevMatch = () => {
    if (matchingBlocks.length === 0) return;
    const prev = (currentMatchIdx - 1 + matchingBlocks.length) % matchingBlocks.length;
    setCurrentMatchIdx(prev);
    scrollToMatch(prev);
  };

  const handleSaveBanner = (updates: {
    bannerTitle: string;
    imageUrl: string;
    useCustomSummary: boolean;
    customSummary: string;
    bannerBorderStyle?: 'solid' | 'dashed' | 'dotted' | 'double' | 'none';
    bannerBorderColor?: string;
    bannerBorderWidth?: string;
    bannerBgOverlay?: string;
    bannerTextColor?: string;
    bannerBadgeText?: string;
    bannerHeight?: 'compact' | 'standard' | 'tall';
    bannerRadius?: 'none' | 'lg' | 'xl' | '2xl' | '3xl' | 'full';
  }) => {
    let targetBlock = editingBannerBlock || document.blocks.find((b) => b.type === 'banner');
    if (targetBlock) {
      onUpdateBlock(targetBlock.id, {
        bannerTitle: updates.bannerTitle,
        imageUrl: updates.imageUrl,
        useCustomSummary: updates.useCustomSummary,
        customSummary: updates.customSummary,
        content: updates.customSummary,
        bannerBorderStyle: updates.bannerBorderStyle,
        bannerBorderColor: updates.bannerBorderColor,
        bannerBorderWidth: updates.bannerBorderWidth,
        bannerBgOverlay: updates.bannerBgOverlay,
        bannerTextColor: updates.bannerTextColor,
        bannerBadgeText: updates.bannerBadgeText,
        bannerHeight: updates.bannerHeight,
        bannerRadius: updates.bannerRadius,
      });
    } else {
      onAddBlock('banner', -1);
    }

    if (updates.bannerTitle && updates.bannerTitle !== document.title && onUpdateTitle) {
      onUpdateTitle(updates.bannerTitle);
    }
  };

  // Platform Icon helper for Capsule Blocks
  const renderPlatformIcon = (platform?: string) => {
    switch (platform) {
      case 'colab':
        return (
          <span className="w-6 h-6 rounded-lg bg-amber-500/20 text-amber-400 flex items-center justify-center shrink-0 border border-amber-500/30 font-bold text-xs">
            <svg className="w-4 h-4 fill-current text-amber-400" viewBox="0 0 24 24">
              <path d="M16.91 10.17a4.5 4.5 0 0 0-4.41-4.17 4.5 4.5 0 0 0-4.41 4.17 6.5 6.5 0 1 0 8.82 0ZM12 19a4.5 4.5 0 1 1 0-9 4.5 4.5 0 0 1 0 9Z" />
            </svg>
          </span>
        );
      case 'jupyter':
        return (
          <span className="w-6 h-6 rounded-lg bg-orange-500/20 text-orange-400 flex items-center justify-center shrink-0 border border-orange-500/30 font-bold text-xs">
            <svg className="w-4 h-4 fill-current text-orange-400" viewBox="0 0 24 24">
              <circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" strokeWidth="2" />
              <circle cx="12" cy="6" r="1.5" />
              <circle cx="12" cy="18" r="1.5" />
            </svg>
          </span>
        );
      case 'github':
        return (
          <span className="w-6 h-6 rounded-lg bg-neutral-800 text-white flex items-center justify-center shrink-0 border border-neutral-700 font-bold text-xs">
            <svg className="w-4 h-4 fill-current text-white" viewBox="0 0 24 24">
              <path d="M12 0C5.37 0 0 5.37 0 12c0 5.31 3.435 9.795 8.205 11.385.6.105.825-.255.825-.57 0-.285-.015-1.23-.015-2.235-3.015.555-3.795-.735-4.035-1.41-.135-.345-.72-1.41-1.23-1.695-.42-.225-1.02-.78-.015-.795.945-.015 1.62.87 1.845 1.23 1.08 1.815 2.805 1.305 3.495.99.105-.78.42-1.305.765-1.605-2.67-.3-5.46-1.335-5.46-5.925 0-1.305.465-2.385 1.23-3.225-.12-.3-.54-1.53.12-3.18 0 0 1.005-.315 3.3 1.23.96-.27 1.98-.405 3-.405s2.04.135 3 .405c2.295-1.56 3.3-1.23 3.3-1.23.66 1.65.24 2.88.12 3.18.765.84 1.23 1.905 1.23 3.225 0 4.605-2.805 5.625-5.475 5.925.435.375.81 1.095.81 2.22 0 1.605-.015 2.895-.015 3.3 0 .315.225.69.825.57A12.02 12.02 0 0 0 24 12c0-6.63-5.37-12-12-12Z" />
            </svg>
          </span>
        );
      case 'huggingface':
        return (
          <span className="w-6 h-6 rounded-lg bg-yellow-500/20 text-yellow-300 flex items-center justify-center shrink-0 border border-yellow-500/30 font-bold text-xs">
            <Smile className="w-4 h-4 text-yellow-400" />
          </span>
        );
      case 'kaggle':
        return (
          <span className="w-6 h-6 rounded-lg bg-cyan-500/20 text-cyan-400 flex items-center justify-center shrink-0 border border-cyan-500/30 font-bold text-[11px]">
            K
          </span>
        );
      default:
        return (
          <span className="w-6 h-6 rounded-lg bg-indigo-500/20 text-indigo-400 flex items-center justify-center shrink-0 border border-indigo-500/30 font-bold text-xs">
            <ExternalLink className="w-3.5 h-3.5" />
          </span>
        );
    }
  };

  // Vibrant Syntax Highlighting Monaco Theme
  const handleMonacoWillMount = (monaco: any) => {
    monaco.editor.defineTheme('vibrantSyntax', {
      base: 'vs-dark',
      inherit: true,
      rules: [
        { token: 'comment', foreground: '6A9955', fontStyle: 'italic' },
        { token: 'keyword', foreground: 'C586C0', fontStyle: 'bold' },
        { token: 'string', foreground: 'CE9178' },
        { token: 'number', foreground: 'B5CEA8' },
        { token: 'type', foreground: '4EC9B0' },
        { token: 'function', foreground: 'DCDCAA' },
        { token: 'variable', foreground: '9CDCFE' },
        { token: 'operator', foreground: 'D4D4D4' },
        { token: 'predefined', foreground: '4EC9B0' },
      ],
      colors: {
        'editor.background': '#0a0a0c',
        'editor.foreground': '#D4D4D4',
        'editor.lineHighlightBackground': '#18191f',
        'editorCursor.foreground': '#A78BFA',
        'editorWhitespace.foreground': '#333333',
      },
    });
  };


  // Render Floating '+' Insert Bar
  const renderFloatingInsertBar = (insertIndex: number) => {
    const isOpen = activeInsertMenuIndex === insertIndex;

    return (
      <div className="relative my-2 group flex items-center justify-center z-20">
        <div className="absolute inset-0 flex items-center">
          <div className="w-full border-t border-slate-200 dark:border-neutral-800/80 group-hover:border-slate-300 dark:group-hover:border-neutral-700 transition-colors"></div>
        </div>

        {isOpen ? (
          <div className="relative bg-black border border-neutral-700 rounded-2xl px-3 py-2 flex items-center gap-2 shadow-2xl animate-in fade-in zoom-in-95 duration-150 max-w-full overflow-x-auto custom-scrollbar flex-nowrap">
            <span className="text-[10px] font-bold text-neutral-400 uppercase tracking-wider mr-1 shrink-0">Insert:</span>
            <button
              onClick={() => { handleAddNewBlock('heading', insertIndex); setActiveInsertMenuIndex(null); }}
              className="flex items-center gap-1.5 px-2.5 py-1 bg-neutral-900 hover:bg-white text-neutral-200 hover:text-black rounded-xl text-xs font-semibold border border-neutral-800 transition-all cursor-pointer shrink-0"
            >
              <Heading1 className="w-3.5 h-3.5 text-white" /> Heading
            </button>
            <button
              onClick={() => { handleAddNewBlock('paragraph', insertIndex); setActiveInsertMenuIndex(null); }}
              className="flex items-center gap-1.5 px-2.5 py-1 bg-neutral-900 hover:bg-white text-neutral-200 hover:text-black rounded-xl text-xs font-semibold border border-neutral-800 transition-all cursor-pointer shrink-0"
            >
              <FileText className="w-3.5 h-3.5 text-emerald-400" /> Paragraph
            </button>
            <button
              onClick={() => { handleAddNewBlock('table', insertIndex); setActiveInsertMenuIndex(null); }}
              className="flex items-center gap-1.5 px-2.5 py-1 bg-neutral-900 hover:bg-white text-neutral-200 hover:text-black rounded-xl text-xs font-semibold border border-neutral-800 transition-all cursor-pointer shrink-0"
            >
              <TableIcon className="w-3.5 h-3.5 text-cyan-400" /> Table
            </button>
            <button
              onClick={() => { handleAddNewBlock('code', insertIndex); setActiveInsertMenuIndex(null); }}
              className="flex items-center gap-1.5 px-2.5 py-1 bg-neutral-900 hover:bg-white text-neutral-200 hover:text-black rounded-xl text-xs font-semibold border border-neutral-800 transition-all cursor-pointer shrink-0"
            >
              <Code className="w-3.5 h-3.5 text-white" /> Code
            </button>
            <button
              onClick={() => { handleAddNewBlock('callout', insertIndex); setActiveInsertMenuIndex(null); }}
              className="flex items-center gap-1.5 px-2.5 py-1 bg-neutral-900 hover:bg-white text-neutral-200 hover:text-black rounded-xl text-xs font-semibold border border-neutral-800 transition-all cursor-pointer shrink-0"
            >
              <AlertCircle className="w-3.5 h-3.5 text-amber-400" /> Callout
            </button>
            <button
              onClick={() => { handleAddNewBlock('latex', insertIndex); setActiveInsertMenuIndex(null); }}
              className="flex items-center gap-1.5 px-2.5 py-1 bg-neutral-900 hover:bg-white text-neutral-200 hover:text-black rounded-xl text-xs font-semibold border border-neutral-800 transition-all cursor-pointer shrink-0"
            >
              <Sigma className="w-3.5 h-3.5 text-indigo-400" /> LaTeX
            </button>
            <button
              onClick={() => { handleAddNewBlock('image', insertIndex); setActiveInsertMenuIndex(null); }}
              className="flex items-center gap-1.5 px-2.5 py-1 bg-neutral-900 hover:bg-white text-neutral-200 hover:text-black rounded-xl text-xs font-semibold border border-neutral-800 transition-all cursor-pointer shrink-0"
            >
              <ImageIcon className="w-3.5 h-3.5 text-emerald-400" /> Image
            </button>
            <button
              onClick={() => { handleAddNewBlock('mindmap', insertIndex); setActiveInsertMenuIndex(null); }}
              className="flex items-center gap-1.5 px-2.5 py-1 bg-neutral-900 hover:bg-white text-neutral-200 hover:text-black rounded-xl text-xs font-semibold border border-neutral-800 transition-all cursor-pointer shrink-0"
            >
              <GitFork className="w-3.5 h-3.5 text-indigo-400" /> Mind Map
            </button>
            <button
              onClick={() => { handleAddNewBlock('question', insertIndex); setActiveInsertMenuIndex(null); }}
              className="flex items-center gap-1.5 px-2.5 py-1 bg-neutral-900 hover:bg-white text-neutral-200 hover:text-black rounded-xl text-xs font-semibold border border-neutral-800 transition-all cursor-pointer shrink-0"
            >
              <HelpCircle className="w-3.5 h-3.5 text-blue-400" /> Question
            </button>
            <button
              onClick={() => { handleAddNewBlock('interactive', insertIndex); setActiveInsertMenuIndex(null); }}
              className="flex items-center gap-1.5 px-2.5 py-1 bg-neutral-900 hover:bg-white text-neutral-200 hover:text-black rounded-xl text-xs font-semibold border border-neutral-800 transition-all cursor-pointer shrink-0"
            >
              <AppWindow className="w-3.5 h-3.5 text-sky-400" /> Preview Block
            </button>
            <button
              onClick={() => { handleAddNewBlock('pagebreak', insertIndex); setActiveInsertMenuIndex(null); }}
              className="flex items-center gap-1.5 px-2.5 py-1 bg-neutral-900 hover:bg-white text-neutral-200 hover:text-black rounded-xl text-xs font-semibold border border-neutral-800 transition-all cursor-pointer shrink-0"
            >
              <Scissors className="w-3.5 h-3.5 text-amber-400" /> Page Break
            </button>
            <button
              onClick={() => setActiveInsertMenuIndex(null)}
              className="ml-1 p-1 text-neutral-400 hover:text-white hover:bg-neutral-800 rounded-lg cursor-pointer transition-colors shrink-0"
              title="Close insert menu"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        ) : (
          <button
            onClick={() => setActiveInsertMenuIndex(insertIndex)}
            className="relative bg-white dark:bg-neutral-900 hover:bg-slate-900 dark:hover:bg-white text-slate-500 dark:text-neutral-400 hover:text-white dark:hover:text-black border border-slate-200 dark:border-neutral-800 hover:border-slate-900 dark:hover:border-white rounded-full p-1 transition-all cursor-pointer shadow-sm group-hover:scale-110"
            title="Quick add block here"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
    );
  };

  const shouldPlaceHeadingBelowCover =
    headerConfig.placement === 'below-cover' &&
    document.blocks[0]?.type === 'banner';

  const renderReadingModularHeadingBlock = () => {
    if (headerConfig.placement === 'hidden') return null;

    return (
      <div
        data-pdf-section="true"
        data-pdf-section-type="title"
        className={`transition-colors ${
          headerConfig.surface === 'transparent' || headerConfig.placement === 'inline-minimal'
            ? 'bg-transparent shadow-none'
            : headerConfig.surface === 'glass'
            ? 'bg-white/60 dark:bg-neutral-900/60 backdrop-blur-md shadow-sm'
            : headerConfig.surface === 'accent-bar'
            ? 'bg-slate-50/70 dark:bg-neutral-950/70 border-l-4 border-l-indigo-500 shadow-xs'
            : headerConfig.surface === 'custom'
            ? 'shadow-sm'
            : 'bg-slate-50 dark:bg-neutral-950 shadow-sm'
        } ${
          headerConfig.showBorder && headerConfig.surface !== 'transparent' && headerConfig.placement !== 'inline-minimal'
            ? 'border border-slate-200 dark:border-neutral-800'
            : ''
        }`}
        style={{
          minHeight: `${headerConfig.minHeightPx}px`,
          paddingLeft: `${headerConfig.paddingX}px`,
          paddingRight: `${headerConfig.paddingX}px`,
          paddingTop: `${headerConfig.paddingY}px`,
          paddingBottom: `${headerConfig.paddingY}px`,
          borderRadius: `${headerConfig.borderRadiusPx}px`,
          ...(headerConfig.surface === 'custom' && headerConfig.customBgColor
            ? { backgroundColor: headerConfig.customBgColor }
            : {}),
        }}
      >
        <div
          className={`flex flex-col gap-3 ${
            headerConfig.align === 'center'
              ? 'items-center text-center'
              : headerConfig.align === 'right'
              ? 'items-end text-right'
              : 'md:flex-row md:items-center justify-between text-left'
          }`}
        >
          <div className="space-y-1 flex-1 min-w-0 w-full">
            <div
              className={`flex items-center gap-2 no-print text-[11px] font-medium text-emerald-700 dark:text-emerald-400 ${
                headerConfig.align === 'center'
                  ? 'justify-center'
                  : headerConfig.align === 'right'
                  ? 'justify-end'
                  : ''
              }`}
            >
              <span className="inline-flex items-center gap-1.5 uppercase tracking-wider font-mono text-[10px] font-semibold">
                <BookOpen className="w-3 h-3" />
                <span>Reading Mode</span>
              </span>
              {checklistStats.total > 0 && (
                <>
                  <span className="text-slate-300 dark:text-neutral-700">·</span>
                  <span className="font-mono text-[10px] tabular-nums text-slate-500 dark:text-neutral-400">
                    {checklistStats.completed}/{checklistStats.total} tasks
                  </span>
                </>
              )}
            </div>
            <h1
              className="w-full min-w-0 bg-transparent leading-tight text-slate-900 dark:text-white tracking-tight break-words [text-wrap:balance]"
              style={{
                fontFamily: headerConfig.fontFamily,
                fontSize: `${headerConfig.fontSizePx}px`,
                fontWeight: headerConfig.fontWeight,
                ...(headerConfig.surface === 'custom' && headerConfig.customTextColor
                  ? { color: headerConfig.customTextColor }
                  : {}),
              }}
            >
              {document.title || 'Untitled Jotting Document'}
            </h1>
            {(headerConfig.showAuthorDate || headerConfig.showWordCount) && (
              <div
                className={`flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-neutral-400 pt-1 font-sans tabular-nums ${
                  headerConfig.align === 'center'
                    ? 'justify-center'
                    : headerConfig.align === 'right'
                    ? 'justify-end'
                    : ''
                }`}
              >
                {headerConfig.showAuthorDate && (
                  <>
                    <span>By {document.author || 'Author'}</span>
                    <span>·</span>
                    <span>Updated {new Date(document.updatedAt).toLocaleDateString()}</span>
                  </>
                )}
                {headerConfig.showAuthorDate && headerConfig.showWordCount && <span>·</span>}
                {headerConfig.showWordCount && (
                  <>
                    <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                      ~{Math.max(1, Math.ceil(wordCount / 200))} min read
                    </span>
                    <span>·</span>
                    <span>{wordCount} words</span>
                  </>
                )}
              </div>
            )}
          </div>

          {/* Quick Reading Actions */}
          <div className="flex flex-wrap items-center gap-1.5 shrink-0 no-print relative">
            {readingHeadings.length > 0 && (
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setIsReadingTocOpen((prev) => !prev)}
                  className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white dark:bg-neutral-900 hover:bg-slate-100 dark:hover:bg-neutral-800 text-slate-700 dark:text-neutral-200 border border-slate-200 dark:border-neutral-800 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap"
                  title="Jump to section in document"
                >
                  <List className="w-3.5 h-3.5 text-slate-500 dark:text-neutral-400" />
                  <span className="hidden sm:inline">Outline</span>
                  <span className="text-[10px] font-mono tabular-nums text-slate-400">
                    {readingHeadings.length}
                  </span>
                </button>
                {isReadingTocOpen && (
                  <div className="absolute right-0 mt-1.5 w-64 max-h-72 overflow-y-auto custom-scrollbar rounded-xl bg-white dark:bg-[#14151c] border border-slate-200 dark:border-neutral-800 shadow-xl p-1.5 z-50 text-left">
                    <div className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-neutral-500 border-b border-slate-100 dark:border-neutral-800/80 mb-1">
                      Jump to Section
                    </div>
                    {readingHeadings.map((h) => (
                      <button
                        key={h.id}
                        type="button"
                        onClick={() => {
                          scrollToTocHeading(h);
                          setIsReadingTocOpen(false);
                        }}
                        style={{ paddingLeft: `${8 + (h.level - 1) * 10}px` }}
                        className="w-full text-left pr-2 py-1.5 rounded-lg text-xs text-slate-700 dark:text-neutral-200 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 hover:text-indigo-700 dark:hover:text-indigo-300 transition-colors truncate cursor-pointer block"
                      >
                        {h.text}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {headerConfig.showPropertiesBar && onTogglePropertiesInReadingMode && (
              <button
                type="button"
                onClick={onTogglePropertiesInReadingMode}
                className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  showPropertiesInReadingMode
                    ? 'bg-white dark:bg-neutral-900 border-slate-200 dark:border-neutral-800 text-slate-700 dark:text-neutral-200 hover:bg-slate-100 dark:hover:bg-neutral-800'
                    : 'bg-slate-100/80 dark:bg-neutral-900/60 border-slate-200/80 dark:border-neutral-800 text-slate-500 dark:text-neutral-400 hover:text-slate-900 dark:hover:text-white'
                }`}
                title={
                  showPropertiesInReadingMode
                    ? 'Hide Properties in Reading Mode (also under View menu)'
                    : 'Show Properties in Reading Mode (also under View menu)'
                }
              >
                {showPropertiesInReadingMode ? (
                  <Eye className="w-3.5 h-3.5 text-emerald-500" />
                ) : (
                  <EyeOff className="w-3.5 h-3.5" />
                )}
                <span className="hidden lg:inline">Properties</span>
              </button>
            )}

            <button
              onClick={() => onSetViewMode && onSetViewMode('edit')}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-semibold text-xs shadow-sm transition-all cursor-pointer active:scale-95"
              title="Switch to Document Editor (Ctrl+E or Click Tab)"
            >
              <Edit3 className="w-3.5 h-3.5" />
              <span>Edit Note</span>
            </button>
            {headerConfig.showExportPdf && (
              <button
                type="button"
                onClick={() => setIsPdfExportModalOpen(true)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white hover:bg-slate-100 text-slate-900 dark:bg-neutral-900 dark:hover:bg-neutral-800 dark:text-white font-semibold text-xs border border-slate-200 dark:border-neutral-800 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                title="Export active document canvas to PDF with print-optimized page breaks"
              >
                <FileDown className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Export PDF</span>
              </button>
            )}
          </div>
        </div>
      </div>
    );
  };

  const renderEditModularHeadingBlock = () => {
    if (headerConfig.placement === 'hidden') {
      return (
        <div className="group/restore flex items-center justify-center py-0.5 no-print">
          <button
            type="button"
            onClick={() => {
              setUiCustomizerTab('header');
              setIsUiCustomizerOpen(true);
            }}
            className="opacity-35 hover:opacity-100 px-2.5 py-0.5 rounded-full text-[10.5px] font-semibold border border-dashed border-slate-300 dark:border-neutral-700 text-slate-500 dark:text-neutral-400 hover:text-indigo-600 dark:hover:text-indigo-300 hover:border-indigo-500/60 transition-all cursor-pointer flex items-center gap-1.5"
          >
            <SlidersHorizontal className="w-3 h-3" />
            <span>Title Header Hidden · Customize / Restore</span>
          </button>
        </div>
      );
    }

    const isFrameless =
      headerConfig.surface === 'transparent' ||
      headerConfig.placement === 'inline-minimal';

    const surfaceClass = isFrameless
      ? 'bg-transparent shadow-none'
      : headerConfig.surface === 'glass'
      ? 'bg-white/60 dark:bg-neutral-900/60 backdrop-blur-md shadow-xs'
      : headerConfig.surface === 'accent-bar'
      ? 'bg-slate-50/70 dark:bg-neutral-950/70 border-l-4 border-l-indigo-500'
      : headerConfig.surface === 'custom'
      ? 'shadow-xs'
      : 'bg-slate-50 dark:bg-neutral-950';

    const hasActionButtons =
      headerConfig.showExportPdf ||
      headerConfig.showAddCover ||
      headerConfig.showQuickReadToggle;

    return (
      <div
        data-pdf-section="true"
        data-pdf-section-type="title"
        className={`group/docheader relative transition-colors flex ${
          headerConfig.align === 'center'
            ? 'flex-col items-center text-center justify-center'
            : headerConfig.align === 'right'
            ? 'flex-col items-end text-right justify-center'
            : 'flex-col sm:flex-row sm:items-center justify-between text-left'
        } gap-3 ${surfaceClass} ${
          headerConfig.showBorder && !isFrameless
            ? 'border border-slate-200 dark:border-neutral-800'
            : ''
        }`}
        style={{
          minHeight: `${headerConfig.minHeightPx}px`,
          paddingLeft: `${headerConfig.paddingX}px`,
          paddingRight: `${headerConfig.paddingX}px`,
          paddingTop: `${headerConfig.paddingY}px`,
          paddingBottom: `${headerConfig.paddingY}px`,
          borderRadius: `${headerConfig.borderRadiusPx}px`,
          ...(headerConfig.surface === 'custom' && headerConfig.customBgColor
            ? { backgroundColor: headerConfig.customBgColor }
            : {}),
        }}
      >
        <div className="min-w-0 flex-1 w-full space-y-1">
          <textarea
            ref={titleTextareaRef}
            rows={1}
            value={document.title}
            onChange={(e) => {
              const singleLine = e.target.value.replace(/[\r\n]+/g, ' ');
              onUpdateTitle?.(singleLine);
              e.currentTarget.style.height = 'auto';
              e.currentTarget.style.height = `${e.currentTarget.scrollHeight}px`;
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                e.currentTarget.blur();
              }
            }}
            onBlur={() => onFlushLocalSave?.()}
            onPaste={(e) => {
              e.stopPropagation();
              e.preventDefault();
              const pastedText = e.clipboardData.getData('text/plain') || '';
              const cleanText = pastedText.replace(/[\r\n\t]+/g, ' ').trim();
              if (!cleanText) return;

              const input = e.currentTarget;
              const start = input.selectionStart ?? (document.title || '').length;
              const end = input.selectionEnd ?? start;
              const prev = document.title || '';
              const next = prev.slice(0, start) + cleanText + prev.slice(end);
              if (onUpdateTitle) {
                onUpdateTitle(next);
              }
              requestAnimationFrame(() => {
                input.setSelectionRange(start + cleanText.length, start + cleanText.length);
              });
            }}
            placeholder="Untitled Jotting Document"
            className="min-w-0 w-full bg-transparent resize-none overflow-hidden leading-tight text-slate-900 dark:text-white focus:outline-none tracking-tight placeholder:text-slate-400 dark:placeholder:text-neutral-600 break-words"
            style={{
              fontFamily: headerConfig.fontFamily,
              fontSize: `${headerConfig.fontSizePx}px`,
              fontWeight: headerConfig.fontWeight,
              textAlign: headerConfig.align,
              ...(headerConfig.surface === 'custom' && headerConfig.customTextColor
                ? { color: headerConfig.customTextColor }
                : {}),
            }}
          />

          {(headerConfig.showAuthorDate || headerConfig.showWordCount) && (
            <div
              className={`flex flex-wrap items-center gap-2 text-[11.5px] opacity-70 font-sans ${
                headerConfig.align === 'center'
                  ? 'justify-center'
                  : headerConfig.align === 'right'
                  ? 'justify-end'
                  : ''
              }`}
            >
              {headerConfig.showAuthorDate && (
                <>
                  <span>By {document.author || 'Author'}</span>
                  <span>•</span>
                  <span>Updated {new Date(document.updatedAt).toLocaleDateString()}</span>
                </>
              )}
              {headerConfig.showAuthorDate && headerConfig.showWordCount && <span>•</span>}
              {headerConfig.showWordCount && (
                <span>
                  {wordCount} words · ~{Math.max(1, Math.ceil(wordCount / 200))} min read
                </span>
              )}
            </div>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0 no-print">
          {headerConfig.showQuickReadToggle && onSetViewMode && (
            <button
              type="button"
              onClick={() => onSetViewMode('reading')}
              className="px-2.5 py-1.5 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 rounded-xl text-xs font-semibold flex items-center gap-1.5 shrink-0 transition-all cursor-pointer"
              title="Switch to Reading View"
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>Read</span>
            </button>
          )}

          {headerConfig.showExportPdf && (
            <button
              type="button"
              onClick={() => setIsPdfExportModalOpen(true)}
              className="px-3 py-1.5 bg-white hover:bg-slate-100 dark:bg-neutral-900 dark:hover:bg-neutral-800 text-slate-800 dark:text-neutral-100 border border-slate-300 dark:border-neutral-700 rounded-xl text-xs font-semibold flex items-center gap-1.5 shrink-0 transition-all cursor-pointer shadow-sm"
              title="Export active document canvas as print-optimized PDF"
            >
              <FileDown className="w-3.5 h-3.5 text-slate-600 dark:text-neutral-300" />
              <span>Export PDF</span>
            </button>
          )}

          {headerConfig.showAddCover && (
            <button
              type="button"
              onClick={() => {
                const existingBanner = document.blocks.find((b) => b.type === 'banner');
                if (existingBanner) {
                  setEditingBannerBlock(existingBanner);
                } else {
                  onAddBlock('banner', -1);
                }
                setIsBannerModalOpen(true);
              }}
              className="px-3.5 py-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 dark:bg-indigo-950/80 dark:hover:bg-indigo-900 dark:text-indigo-300 dark:border-indigo-700/60 rounded-xl text-xs font-bold flex items-center gap-1.5 shrink-0 transition-all cursor-pointer shadow-sm hover:scale-102"
            >
              <ImageIcon className="w-3.5 h-3.5" />
              <span>{document.blocks.some((b) => b.type === 'banner') ? 'Edit Cover' : '+ Add Cover'}</span>
            </button>
          )}

          {/* Subtle always-reachable UI Craft trigger (guardrail for total flexibility) */}
          <button
            type="button"
            onClick={() => {
              setUiCustomizerTab(hasActionButtons ? 'header' : 'widgets');
              setIsUiCustomizerOpen(true);
            }}
            className={`p-1.5 rounded-xl border border-slate-200 dark:border-neutral-700/80 bg-white/90 dark:bg-neutral-900/90 hover:bg-indigo-50 dark:hover:bg-indigo-950/60 text-slate-500 dark:text-neutral-400 hover:text-indigo-600 dark:hover:text-indigo-300 transition-all cursor-pointer ${
              hasActionButtons
                ? 'opacity-45 group-hover/docheader:opacity-100'
                : 'opacity-30 group-hover/docheader:opacity-100'
            }`}
            title="Customize Heading (Placement, Font, Height, Add/Remove Buttons & Page UI)"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    );
  };

  return (
    <main className="flex-1 bg-slate-50 dark:bg-neutral-950 flex flex-col h-full min-h-0 overflow-hidden text-slate-900 dark:text-white relative">
      
      {/* SEARCH BAR INPUT OVERLAY */}
      {isSearchOpen && (
        <div className="bg-neutral-900 border-b border-neutral-800 px-4 py-2 flex items-center justify-between gap-3 animate-in fade-in duration-150">
          <div className="flex items-center gap-2 flex-1 max-w-lg bg-black border border-neutral-800 rounded-xl px-3 py-1">
            <Search className="w-4 h-4 text-neutral-400 shrink-0" />
            <input
              type="text"
              placeholder="Find text across blocks..."
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setCurrentMatchIdx(0);
              }}
              autoFocus
              className="w-full bg-transparent text-xs text-white focus:outline-none"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery('')}
                className="text-neutral-500 hover:text-white text-xs cursor-pointer"
              >
                ✕
              </button>
            )}
          </div>

          <div className="flex items-center gap-2 text-xs text-neutral-400">
            {searchQuery && (
              <span className="font-mono text-[11px]">
                {matchingBlocks.length > 0
                  ? `${currentMatchIdx + 1} of ${matchingBlocks.length} matches`
                  : 'No matches'}
              </span>
            )}
            <button
              onClick={handlePrevMatch}
              disabled={matchingBlocks.length === 0}
              className="p-1 hover:bg-neutral-800 rounded text-neutral-300 disabled:opacity-30 cursor-pointer"
            >
              <ChevronUp className="w-4 h-4" />
            </button>
            <button
              onClick={handleNextMatch}
              disabled={matchingBlocks.length === 0}
              className="p-1 hover:bg-neutral-800 rounded text-neutral-300 disabled:opacity-30 cursor-pointer"
            >
              <ChevronDown className="w-4 h-4" />
            </button>
            <button
              onClick={onToggleSearch}
              className="p-1 hover:bg-neutral-800 text-neutral-400 hover:text-white rounded cursor-pointer ml-2"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* VIEW MODE CONDITIONAL CONTENT */}
      {viewMode === 'graph' ? (
        <motion.div 
          key="full-page-graph-canvas"
          initial={{ opacity: 0, scale: 0.92, x: 80, filter: 'blur(4px)' }}
          animate={{ opacity: 1, scale: 1, x: 0, filter: 'blur(0px)' }}
          exit={{ opacity: 0, scale: 0.95, x: 80 }}
          transition={{ type: 'spring', damping: 24, stiffness: 220, mass: 0.7 }}
          className="flex-1 bg-[#0d0e12] flex flex-col h-full min-h-0 overflow-hidden relative"
        >
          <Suspense fallback={<div className="flex-1 flex items-center justify-center text-xs text-neutral-400">Loading vault...</div>}>
            <FullPageGraphView
              mode="full"
              document={document}
              allDocuments={allDocuments}
              onSelectDocument={(docId) => {
                if (onSelectDocument) onSelectDocument(docId);
              }}
              onSetViewMode={onSetViewMode}
              onCollapse={() => {
                if (onSetViewMode) onSetViewMode('edit');
              }}
              onCreateNewNote={async (title) => {
                if (onCreateLinkedDocument) {
                  onCreateLinkedDocument(title);
                  return undefined;
                }
                return undefined;
              }}
            />
          </Suspense>
        </motion.div>
      ) : viewMode === 'mindmap' || document?.title?.toLowerCase().endsWith('.canvas') || document?.tags?.includes('Mindmap') || document?.id?.includes('-mindmap') ? (
        <div className="flex-1 bg-neutral-950 flex flex-col h-full min-h-0 overflow-hidden relative">
          <Suspense fallback={<div className="flex-1 flex items-center justify-center text-xs text-neutral-400">Loading mindmap canvas...</div>}>
            <InteractiveMindmap
              userId={userId}
              initialData={activeMindmapBlock?.mindmapData || document.blocks?.find((b) => b.type === 'mindmap')?.mindmapData}
              documentTitle={document.title}
              notebookId={document.id}
              initialFileName={(() => {
                let fn = (activeMindmapBlock as any)?.fileName || activeMindmapBlock?.content || document.title;
                if (!fn.toLowerCase().endsWith('.canvas')) {
                  fn = `${fn.replace(/\s*\((Mind Map|Canvas)\)/i, '')}.canvas`;
                }
                return fn;
              })()}
              height="100%"
              mindmapFiles={mindmapBlocks.map((b, idx) => ({
                id: b.id,
                name: (b as any).fileName || b.content || `${document.title}`,
                mindmapData: b.mindmapData,
              }))}
              activeMindmapFileId={activeMindmapBlock?.id}
              onSelectMindmapFile={(blockId) => setActiveMindmapBlockId(blockId)}
              onCreateNewMindmapFile={() => {
                onAddBlock('mindmap');
              }}
              onFileNameChange={(newName) => {
                let formattedName = newName;
                if (!formattedName.toLowerCase().endsWith('.canvas')) {
                  formattedName = `${formattedName}.canvas`;
                }
                if (onUpdateTitle) {
                  onUpdateTitle(formattedName);
                }
                if (activeMindmapBlock) {
                  onUpdateBlock(activeMindmapBlock.id, { fileName: formattedName } as any);
                }
              }}
              onAddToDocument={(treeData) => {
                if (activeMindmapBlock) {
                  onUpdateBlock(activeMindmapBlock.id, { mindmapData: treeData });
                } else {
                  onAddBlock('mindmap');
                }
              }}
            />
          </Suspense>
        </div>
      ) : viewMode === 'reading' ? (
        /* READING MODE */
        <div
          ref={readingScrollRef}
          data-document-scroll-area="true"
          onScroll={(e) => {
            const el = e.currentTarget;
            captureScrollSnapshot(el, document.id, 'reading');
            const maxScroll = el.scrollHeight - el.clientHeight;
            setReadingProgress(maxScroll > 16 ? Math.min(100, Math.max(0, (el.scrollTop / maxScroll) * 100)) : 0);
          }}
          onWheel={() => {
            userInteractedSinceSwitchRef.current = true;
          }}
          onTouchStart={() => {
            userInteractedSinceSwitchRef.current = true;
          }}
          className="flex-1 overflow-y-auto px-3 md:px-6 pt-2 pb-8 custom-scrollbar bg-slate-100/60 dark:bg-black flex flex-col items-center relative"
        >
          {/* Subtle Reading Progress Hairline */}
          <div className="sticky top-0 left-0 right-0 w-full h-[2px] z-30 pointer-events-none shrink-0 bg-transparent -mt-2 mb-1.5">
            <div
              className="h-full bg-indigo-500/80 dark:bg-indigo-400/80 transition-[width] duration-150 ease-out"
              style={{ width: `${readingProgress}%` }}
            />
          </div>
          {/* Floating Sticky Sidebar Toggles Beside Page (Desktop/Tablet) — respects showFloatingSidebarPills */}
          {canvasStyle.showFloatingSidebarPills && (
            <div
              className={`hidden md:flex w-full px-2 sm:px-4 justify-between pointer-events-none shrink-0 ${
                (!isLeftPanelOpen && onToggleLeftPanel) || (!isRightPanelOpen && onToggleRightPanel)
                  ? 'pt-1 pb-1.5'
                  : 'pt-1 pb-0'
              }`}
            >
              <div>
                {!isLeftPanelOpen && onToggleLeftPanel && (
                  <button
                    onClick={onToggleLeftPanel}
                    className="pointer-events-auto flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/95 dark:bg-neutral-900/90 hover:bg-slate-100 dark:hover:bg-neutral-800 text-slate-800 dark:text-white border border-slate-200 dark:border-neutral-700/80 shadow-lg dark:shadow-2xl backdrop-blur-md transition-colors cursor-pointer hover:scale-105 active:scale-95 text-xs font-semibold group"
                    title="Expand Left Sidebar (Sources & Knowledge)"
                  >
                    <ListOrdered className="w-4 h-4 text-cyan-600 dark:text-cyan-400 group-hover:text-cyan-700 dark:group-hover:text-cyan-300 transition-colors shrink-0" />
                    <span className="hidden sm:inline font-sans text-[11px] font-bold">Sources</span>
                  </button>
                )}
              </div>

              <div className="flex items-center gap-2 pointer-events-auto">
                {!isRightPanelOpen && onToggleRightPanel && (
                  <button
                    onClick={onToggleRightPanel}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/95 dark:bg-neutral-900/90 hover:bg-slate-100 dark:hover:bg-neutral-800 text-slate-800 dark:text-white border border-slate-200 dark:border-neutral-700/80 shadow-lg dark:shadow-2xl backdrop-blur-md transition-colors cursor-pointer hover:scale-105 active:scale-95 text-xs font-semibold group"
                    title="Expand Right Sidebar (Tools & Inspector)"
                  >
                    <GitFork className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 group-hover:text-indigo-700 dark:group-hover:text-indigo-300 transition-colors shrink-0" />
                    <span className="hidden sm:inline font-sans text-[11px] font-bold">Tools</span>
                  </button>
                )}
              </div>
            </div>
          )}
          <div className="relative w-full flex justify-center max-w-full">
          <div 
            id="main-document-workspace-canvas"
            onCopy={(e) => handleReadingModeClipboardCopy(e, e.currentTarget)}
            className={`relative w-full select-text bg-white dark:bg-black px-4 sm:px-6 max-sm:!px-4 text-slate-900 dark:text-white transition-colors duration-200 flex flex-col ${
              canvasStyle.showPageBorder ? 'border border-slate-200/90 dark:border-neutral-800' : 'border-0'
            } ${
              canvasStyle.paperShadow === 'none'
                ? 'shadow-none'
                : canvasStyle.paperShadow === 'soft'
                ? 'shadow-sm'
                : 'shadow-xl'
            } ${
              pageWidthMode === 'standard' ? 'max-w-4xl mx-auto' :
              pageWidthMode === 'wide' ? 'max-w-6xl mx-auto' :
              pageWidthMode === 'full' ? 'max-w-none w-full mx-0' :
              'mx-auto'
            }`}
            style={{
              ...(pageWidthMode === 'custom' ? { maxWidth: `${customWidthPx}px` } : {}),
              paddingLeft: `${24 + leftMarginPx}px`,
              paddingRight: `${24 + rightMarginPx}px`,
              paddingTop: `${canvasStyle.pagePaddingY}px`,
              paddingBottom: `${canvasStyle.pagePaddingY}px`,
              borderRadius: `${canvasStyle.pageRadiusPx}px`,
              gap: `${canvasStyle.blockGapPx}px`,
              ...(canvasStyle.customPaperBg ? { backgroundColor: canvasStyle.customPaperBg } : {}),
              ...(pageScale !== 1 ? { zoom: pageScale } : {}),
            }}
          >
            {onUpdateNotepad && onDeleteNotepad && onBringNotepadToFront && (
              <WorkspaceNotepadLayer
                notepads={document.notepads || []}
                isPlacing={isPlacingNotepad}
                onCancelPlacing={() => onCancelPlacingNotepad?.()}
                onPlaceNotepadAt={(x, y, anchor) => onPlaceNotepadAt?.(x, y, anchor)}
                onUpdateNotepad={onUpdateNotepad}
                onCommitNotepad={onCommitNotepad}
                onDeleteNotepad={onDeleteNotepad}
                onBringToFront={onBringNotepadToFront}
                focusedNotepadId={focusedNotepadId}
                onClearFocusedNotepad={onClearFocusedNotepad}
              />
            )}
            {/* Modular Reading Mode Title Header (mirrors Edit Mode headerConfig) */}
            {!shouldPlaceHeadingBelowCover && renderReadingModularHeadingBlock()}

            {/* Jotting Properties Header (modular + View menu Reading Mode toggle) */}
            {headerConfig.showPropertiesBar && showPropertiesInReadingMode && (
              <JottingPropertiesEditor
                documentId={document.id}
                tags={document.tags || []}
                properties={document.properties}
                mode="reading"
                allDocuments={allDocuments}
                wordCount={wordCount}
                blockCount={document.blocks.length}
                checklistStats={checklistStats}
                onSelectDocument={onSelectDocument}
                onTogglePropertiesInReadingMode={onTogglePropertiesInReadingMode}
                onOpenPropertiesExplorer={onOpenPropertiesExplorer}
                onSwitchToEdit={() => onSetViewMode?.('edit')}
                onUpdateTags={(newTags) => {
                  if (onUpdateTagsAndWorkspace) {
                    onUpdateTagsAndWorkspace(document.id, newTags, document.workspaceId);
                  }
                }}
                onUpdateProperties={(newProps) => {
                  if (onUpdateProperties) {
                    onUpdateProperties(newProps);
                  }
                }}
              />
            )}

            {/* Block List Rendering in Reading Mode (Virtualized for fast surfing & loading) */}
            {blockRowGroups.map((group, groupIdx) => {
              const isMultiBlockRow = group.items.length > 1;
              const isRowSearchMatched =
                searchQuery.trim() !== '' &&
                group.items.some(({ block }) => matchingBlocks.some((mb) => mb.id === block.id));

              const renderReadingBlock = (block: ContentBlock) => {
                const appearance = getBlockAppearance(block.color);

                const isFloatedLeft = !isMultiBlockRow && block.type === 'image' && block.imageWrap === 'left';
                const isFloatedRight = !isMultiBlockRow && block.type === 'image' && block.imageWrap === 'right';
                const isFloatedCenter = !isMultiBlockRow && block.type === 'image' && block.imageWrap === 'center';

                return (
                  <div
                    key={block.id}
                    id={`block-read-${block.id}`}
                    data-pdf-block="true"
                    data-pdf-block-type={block.type}
                    onDoubleClick={() => {
                      if (typeof window !== 'undefined' && window.getSelection()?.toString().trim()) {
                        return;
                      }
                      onSetViewMode && onSetViewMode('edit');
                    }}
                    title="Select text to copy raw plain text, or double-click blank space to edit (Ctrl+E)"
                    className={`group relative transition-all cursor-text select-text ${
                      isMultiBlockRow ? 'h-full flex-1 flex flex-col ' : ''
                    }${
                      isFloatedLeft
                        ? 'float-left mr-6 mb-4 z-10 bg-transparent border-0 p-0 shadow-none'
                        : isFloatedRight
                        ? 'float-right ml-6 mb-4 z-10 bg-transparent border-0 p-0 shadow-none'
                        : isFloatedCenter
                        ? 'mx-auto text-center clear-both mb-4 bg-white dark:bg-neutral-950/90 border border-slate-200/90 dark:border-neutral-800 rounded-2xl p-4 shadow-sm'
                        : block.type === 'capsule'
                        ? 'w-full bg-transparent border-0 p-0 shadow-none rounded-[28px]'
                        : ['banner', 'mindmap', 'pagebreak', 'quote', 'question', 'interactive'].includes(block.type)
                        ? 'w-full bg-transparent border-0 p-0 shadow-none rounded-2xl'
                        : block.type === 'code'
                        ? 'w-full bg-transparent border-0 p-0 shadow-none rounded-2xl'
                        : block.type === 'heading'
                        ? `w-full rounded-2xl ${
                            appearance.bgTint
                              ? 'p-3'
                              : isMultiBlockRow
                              ? 'border border-slate-200/70 dark:border-neutral-800/80 bg-white/80 dark:bg-neutral-950/60 p-3 shadow-xs'
                              : 'bg-transparent border-0 p-0 shadow-none'
                          }`
                        : block.type === 'paragraph'
                        ? 'w-full bg-transparent hover:bg-slate-50/70 dark:hover:bg-white/[0.025] border border-transparent rounded-xl px-1.5 py-1 transition-colors'
                        : 'w-full bg-white dark:bg-neutral-950/90 border border-slate-200/90 dark:border-neutral-800 rounded-2xl p-4 shadow-sm'
                    } ${appearance.containerClass}`}
                    style={(() => {
                      if (isMultiBlockRow) {
                        return {
                          width: '100%',
                          maxWidth: 'none',
                          ...appearance.containerStyle,
                        };
                      }

                      const effectiveLeftMargin = block.blockLeftMarginPx ?? 0;
                      const effectiveRightMargin = block.blockRightMarginPx ?? 0;
                      const effectiveBlockWidth = block.blockWidthPx;
                      const isFloated = isFloatedLeft || isFloatedRight;

                      if (isFloated) {
                        return {
                          width: block.imageWidth ? `${block.imageWidth}px` : '360px',
                          maxWidth: '100%',
                          ...appearance.containerStyle,
                        };
                      }

                      let widthVal = '100%';
                      if (effectiveLeftMargin < 0 || effectiveRightMargin < 0) {
                        const compLeft = effectiveLeftMargin < 0 ? Math.abs(effectiveLeftMargin) : 0;
                        const compRight = effectiveRightMargin < 0 ? Math.abs(effectiveRightMargin) : 0;
                        const posLeft = effectiveLeftMargin > 0 ? effectiveLeftMargin : 0;
                        const posRight = effectiveRightMargin > 0 ? effectiveRightMargin : 0;
                        const netDelta = (compLeft + compRight) - (posLeft + posRight);
                        widthVal = netDelta >= 0 ? `calc(100% + ${netDelta}px)` : `calc(100% - ${Math.abs(netDelta)}px)`;
                      } else {
                        const marginSum = effectiveLeftMargin + effectiveRightMargin;
                        if (effectiveBlockWidth && effectiveBlockWidth > 0 && effectiveBlockWidth < docWidthPx) {
                          widthVal = `min(${effectiveBlockWidth}px, calc(100% - ${marginSum}px))`;
                        } else if (marginSum > 0) {
                          widthVal = `calc(100% - ${marginSum}px)`;
                        }
                      }

                      const craftStyleObj = buildBlockCraftInlineStyle(block.craftStyle);
                      const selfAlign = block.craftStyle?.selfAlign;
                      const resolvedMarginLeft =
                        effectiveLeftMargin !== 0
                          ? `${effectiveLeftMargin}px`
                          : selfAlign === 'right' || selfAlign === 'center'
                          ? 'auto'
                          : effectiveBlockWidth && effectiveBlockWidth < docWidthPx && !selfAlign
                          ? 'auto'
                          : undefined;
                      const resolvedMarginRight =
                        effectiveRightMargin !== 0
                          ? `${effectiveRightMargin}px`
                          : selfAlign === 'left' || selfAlign === 'center'
                          ? 'auto'
                          : effectiveBlockWidth && effectiveBlockWidth < docWidthPx && !selfAlign
                          ? 'auto'
                          : undefined;

                      return {
                        width: widthVal,
                        maxWidth: 'none',
                        marginLeft: resolvedMarginLeft,
                        marginRight: resolvedMarginRight,
                        ...appearance.containerStyle,
                        ...craftStyleObj,
                      };
                    })()}
                  >
                    {/* BANNER BLOCK */}
                    {block.type === 'banner' && (() => {
                      const visual = getBannerVisualStyles(
                        {
                          imageUrl: block.imageUrl,
                          bannerBgOverlay: block.bannerBgOverlay,
                          bannerBorderColor: block.bannerBorderColor,
                        },
                        theme === 'light'
                      );
                      return (
                        <div
                          className={`relative w-full overflow-hidden transition-all duration-300 shadow-lg dark:shadow-2xl ${
                            block.bannerRadius === 'none' ? 'rounded-none' :
                            block.bannerRadius === 'lg' ? 'rounded-lg' :
                            block.bannerRadius === 'xl' ? 'rounded-xl' :
                            block.bannerRadius === '3xl' ? 'rounded-3xl' :
                            block.bannerRadius === 'full' ? 'rounded-[40px]' : 'rounded-2xl'
                          }`}
                          style={{
                            height: block.bannerHeight === 'compact' ? '160px' : block.bannerHeight === 'tall' ? '320px' : '240px',
                            borderStyle: block.bannerBorderStyle || 'solid',
                            borderColor: (block.bannerBorderStyle || 'solid') !== 'none' ? (block.bannerBorderColor || (visual.isLightSurface ? '#cbd5e1' : '#38bdf8')) : 'transparent',
                            borderWidth: (block.bannerBorderStyle || 'solid') !== 'none' ? (block.bannerBorderWidth || '1px') : '0px',
                          }}
                        >
                          <img
                            src={visual.resolvedImageUrl}
                            alt="Banner"
                            className="w-full h-full object-cover"
                          />
                          <div
                            data-keep-dark={visual.isLightSurface ? undefined : 'true'}
                            className={`absolute inset-0 p-6 md:p-8 flex flex-col justify-end ${visual.overlayClass}`}
                          >
                            <div className="space-y-1.5 max-w-2xl">
                              <span
                                className="text-[10px] font-bold uppercase tracking-widest px-2.5 py-0.5 rounded-md border backdrop-blur-sm inline-block"
                                style={visual.badgeStyle}
                              >
                                {block.bannerBadgeText || 'DOCUMENT BANNER'}
                              </span>
                              <h2 className={`text-2xl md:text-3xl font-extrabold tracking-tight ${visual.titleClass}`}>
                                {block.bannerTitle || document.title}
                              </h2>
                              <p className={`text-xs md:text-sm max-w-xl leading-relaxed ${visual.summaryClass}`}>
                                {block.useCustomSummary && block.customSummary
                                  ? block.customSummary
                                  : block.content || 'Write your about message or overview description here...'}
                              </p>
                            </div>
                          </div>
                        </div>
                      );
                    })()}

                    {/* HEADING BLOCK */}
                    {block.type === 'heading' && (
                      <div className={`space-y-2 ${isMultiBlockRow ? 'flex-1 flex flex-col' : ''}`}>
                        <div
                          className={`font-extrabold text-slate-900 dark:text-white ${
                            (block.headingLevel || 1) === 1
                              ? 'text-2xl border-b border-slate-200 dark:border-neutral-800 pb-2'
                              : (block.headingLevel || 1) === 2
                              ? 'text-xl'
                              : 'text-lg text-slate-800 dark:text-neutral-200'
                          }`}
                        >
                          <FormattedContent
                            content={block.content || 'Untitled Heading'}
                            sourceUrl={block.sourceUrl}
                            sourceTitle={block.sourceTitle}
                            allDocs={allDocuments}
                            onSelectDocument={onSelectDocument}
                          />
                        </div>
                      </div>
                    )}

                    {/* PARAGRAPH BLOCK */}
                    {block.type === 'paragraph' && (
                      <div className={`min-h-[2.5rem] text-sm text-slate-800 dark:text-neutral-200 leading-relaxed py-1 ${isMultiBlockRow ? 'flex-1' : ''}`}>
                        <FormattedContent
                          content={block.content || ''}
                          sourceUrl={block.sourceUrl}
                          sourceTitle={block.sourceTitle}
                          allDocs={allDocuments}
                          onSelectDocument={onSelectDocument}
                        />
                      </div>
                    )}

                    {/* IMAGE BLOCK */}
                    {block.type === 'image' && (
                      <div className={`relative py-1 ${isMultiBlockRow ? 'flex-1 flex flex-col' : ''}`}>
                        {block.imageUrl ? (
                          <div
                            className={`relative transition-all ${
                              (block.imageWrap || 'none') === 'left'
                                ? 'float-left mr-4 mb-2'
                                : (block.imageWrap || 'none') === 'right'
                                ? 'float-right ml-4 mb-2'
                                : (block.imageWrap || 'none') === 'center'
                                ? 'mx-auto text-center'
                                : 'w-full'
                            }`}
                            style={{
                              maxWidth: block.imageWidth ? `${block.imageWidth}px` : '100%',
                            }}
                          >
                            <div className="relative rounded-2xl overflow-hidden border border-slate-200 dark:border-neutral-800 shadow-md dark:shadow-lg">
                              <SmartImage
                                src={block.imageUrl}
                                alt={block.caption || 'Document Image'}
                                sourceUrl={block.sourceUrl}
                                sourceTitle={block.sourceTitle}
                                className="w-full h-auto object-cover rounded-2xl"
                              />
                            </div>
                            {block.caption && (
                              <figcaption className="mt-1.5 text-xs text-slate-500 dark:text-neutral-400 text-center italic font-sans">
                                {block.caption}
                              </figcaption>
                            )}
                            <ImageSourceBadge
                              sourceUrl={block.sourceUrl}
                              sourceTitle={block.sourceTitle}
                              imageUrl={block.imageUrl}
                            />
                          </div>
                        ) : (
                          <div className="p-4 border border-dashed border-slate-300 dark:border-neutral-800 rounded-2xl text-center text-xs text-slate-500 dark:text-neutral-500 font-sans">
                            [No Image Provided]
                          </div>
                        )}
                      </div>
                    )}

                    {/* MINDMAP BLOCK */}
                    {block.type === 'mindmap' && (
                      <div className="space-y-2 flex-1 flex flex-col">
                        <div className="flex items-center justify-between text-xs font-bold text-slate-600 dark:text-neutral-400 pb-1 border-b border-slate-200 dark:border-neutral-900">
                          <span className="flex items-center gap-1.5">
                            <GitFork className="w-4 h-4 text-indigo-600 dark:text-indigo-400" /> Interactive Mind Map Canvas
                          </span>
                        </div>
                        <Suspense fallback={<div className="h-[480px] flex items-center justify-center text-xs text-neutral-400">Loading mindmap...</div>}>
                          <InteractiveMindmap
                            userId={userId}
                            initialData={block.mindmapData}
                            documentTitle={document.title}
                            notebookId={document.id}
                            initialFileName={(block as any).fileName || `${document.title} Mind Map`}
                            height="480px"
                            readOnly={true}
                          />
                        </Suspense>
                      </div>
                    )}

                    {/* CODE BLOCK */}
                    {block.type === 'code' && (
                      <CodeBlock
                        initialCode={block.content || ''}
                        initialLanguage={(block.language as any) || ''}
                        initialExecutionResult={block.executionResult}
                        initialOutput={block.output}
                        blockId={block.id}
                        readOnly={true}
                        fillHeight={isMultiBlockRow}
                        onExecutionComplete={(result) =>
                          onUpdateBlock(block.id, {
                            executionResult: result,
                            output: result ? (result.stdout || result.stderr || '') : undefined,
                          })
                        }
                      />
                    )}

                    {/* LATEX BLOCK */}
                    {block.type === 'latex' && (
                      <div className={`p-4 bg-slate-50 dark:bg-neutral-950/90 border border-slate-200 dark:border-neutral-800/90 rounded-2xl flex flex-col items-center justify-center shadow-sm dark:shadow-2xl text-slate-900 dark:text-white ${isMultiBlockRow ? 'flex-1' : ''}`}>
                        <LatexObject
                          math={block.content || '\\int_{0}^{\\infty} e^{-x^2} dx = \\frac{\\sqrt{\\pi}}{2}'}
                          displayMode={true}
                          readOnly={true}
                        />
                        {block.sourceUrl && (
                          <div className="mt-2 text-center">
                            <a href={block.sourceUrl} target="_blank" rel="noopener noreferrer" className="text-[11px] text-indigo-600 dark:text-indigo-400 hover:underline inline-flex items-center gap-1 font-mono">
                              <span>Source: {block.sourceTitle || block.sourceUrl}</span>
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          </div>
                        )}
                      </div>
                    )}

                    {/* CALLOUT BLOCK */}
                    {block.type === 'callout' && (() => {
                      const cType = block.calloutType || 'note';
                      const isTip = cType === 'tip';
                      const isWarn = cType === 'warning';
                      const isInfo = cType === 'info';

                      const containerBg = isTip
                        ? 'bg-emerald-50/80 dark:bg-emerald-950/25 border-emerald-500/70'
                        : isWarn
                        ? 'bg-amber-50/80 dark:bg-amber-950/25 border-amber-500/70'
                        : isInfo
                        ? 'bg-sky-50/80 dark:bg-sky-950/25 border-sky-500/70'
                        : 'bg-indigo-50/80 dark:bg-indigo-950/25 border-indigo-500/70';

                      const titleColor = isTip
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : isWarn
                        ? 'text-amber-700 dark:text-amber-400'
                        : isInfo
                        ? 'text-sky-700 dark:text-sky-400'
                        : 'text-indigo-700 dark:text-indigo-400';

                      const labelText = isTip ? 'TIP & BEST PRACTICE' :
                                        isWarn ? 'WARNING & CAUTION' :
                                        isInfo ? 'INFORMATION' :
                                        'CALLOUT NOTE';

                      const IconComp = isTip ? Lightbulb : isWarn ? AlertTriangle : isInfo ? Info : AlertCircle;

                      return (
                        <div className={`p-4 border-l-4 rounded-xl text-xs md:text-sm text-slate-800 dark:text-neutral-200 shadow-sm dark:shadow-xl ${containerBg} ${isMultiBlockRow ? 'flex-1 flex flex-col' : ''}`}>
                          <div className={`flex items-center gap-2 font-extrabold mb-2 pb-1 border-b border-slate-200/80 dark:border-white/10 ${titleColor}`}>
                            <IconComp className="w-4 h-4" />
                            <span className="uppercase text-[10px] tracking-wider">{labelText}</span>
                          </div>
                          <div className={isMultiBlockRow ? 'flex-1' : ''}>
                            <FormattedContent
                              content={block.content}
                              sourceUrl={block.sourceUrl}
                              sourceTitle={block.sourceTitle}
                              allDocs={allDocuments}
                              onSelectDocument={onSelectDocument}
                            />
                          </div>
                        </div>
                      );
                    })()}

                    {/* QUOTE BLOCK */}
                    {block.type === 'quote' && (
                      <QuoteBlock
                        block={block}
                        readOnly={true}
                        fillHeight={isMultiBlockRow}
                        allDocs={allDocuments}
                        onSelectDocument={onSelectDocument}
                        onUpdateBlock={() => {}}
                      />
                    )}

                    {/* COLLAPSIBLE QUESTION BLOCK */}
                    {block.type === 'question' && (
                      <QuestionBlock
                        block={block}
                        readOnly={true}
                        fillHeight={isMultiBlockRow}
                        allDocs={allDocuments}
                        currentDocId={document.id}
                        onSelectDocument={onSelectDocument}
                        onUpdateBlock={(updated) => onUpdateBlock(block.id, updated)}
                      />
                    )}

                    {/* INTERACTIVE HTML/CSS/JS BLOCK */}
                    {block.type === 'interactive' && (
                      <InteractiveBlock
                        block={block}
                        readOnly={true}
                        fillHeight={isMultiBlockRow}
                      />
                    )}

                    {/* TABLE BLOCK */}
                    {block.type === 'table' && (
                      <TableBlock
                        content={block.content}
                        tableData={block.tableData}
                        isFocused={false}
                        readOnly={true}
                        fillHeight={isMultiBlockRow}
                        allDocs={allDocuments}
                        onSelectDocument={onSelectDocument}
                        onChange={() => {}}
                      />
                    )}

                    {/* MERMAID & FREEHAND DIAGRAM BLOCK */}
                    {block.type === 'diagram' && (
                      <Suspense fallback={<div className="h-32 flex items-center justify-center text-xs text-neutral-400">Loading diagram...</div>}>
                        <MermaidAndFreehandDiagram
                          diagramCode={block.diagramCode || block.content}
                          diagramType={block.diagramType || 'mermaid'}
                          freehandData={block.freehandData}
                          isReadonly={true}
                          onChange={() => {}}
                        />
                      </Suspense>
                    )}

                    {/* TODO BLOCK */}
                    {block.type === 'todo' && (
                      <div className={`flex items-start gap-2.5 text-sm text-slate-800 dark:text-neutral-200 py-0.5 ${isMultiBlockRow ? 'flex-1' : ''}`}>
                        <CheckSquare className={`w-4 h-4 mt-0.5 shrink-0 ${block.checked ? 'text-emerald-500' : 'text-neutral-500'}`} />
                        <div className={block.checked ? 'line-through text-neutral-500' : ''}>
                          <FormattedContent
                            content={block.content || ''}
                            allDocs={allDocuments}
                            onSelectDocument={onSelectDocument}
                          />
                        </div>
                      </div>
                    )}

                    {/* CAPSULE BLOCK */}
                    {block.type === 'capsule' && (
                      <div className={`bg-slate-50 dark:bg-[#0e0f14] border border-slate-200 dark:border-neutral-800 rounded-2xl p-4 space-y-2.5 shadow-sm dark:shadow-md ${isMultiBlockRow ? 'flex-1 flex flex-col justify-between' : ''}`}>
                        <div className="flex items-center justify-between gap-3">
                          <div className="min-w-0">
                            <div className="text-sm font-bold text-slate-900 dark:text-white font-mono truncate">
                              {block.capsuleName || 'Linked Notebook'}
                            </div>
                            {block.capsuleNotes && (
                              <p className="text-xs text-slate-600 dark:text-neutral-400 mt-0.5 leading-relaxed">{block.capsuleNotes}</p>
                            )}
                          </div>
                          {block.capsuleUrl && (
                            <a
                              href={block.capsuleUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold flex items-center gap-1.5 shrink-0"
                            >
                              <span>{block.capsuleButtonText || 'Open'}</span>
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          )}
                        </div>
                        {(block.capsuleShowProgress ?? true) && typeof block.capsuleProgress === 'number' && (
                          <div className="space-y-1">
                            <div className="flex justify-between text-[11px] text-slate-500 dark:text-neutral-400 font-mono">
                              <span>{block.capsuleProgressLabel || 'Progress'}</span>
                              <span>{block.capsuleProgress}%</span>
                            </div>
                            <div className="w-full h-1.5 bg-slate-200 dark:bg-neutral-900 rounded-full overflow-hidden">
                              <div
                                className="h-full bg-indigo-600 dark:bg-indigo-500 rounded-full"
                                style={{ width: `${Math.max(0, Math.min(100, block.capsuleProgress))}%` }}
                              />
                            </div>
                          </div>
                        )}
                      </div>
                    )}

                    {/* AUDIO VOICE TRANSCRIBER BLOCK */}
                    {block.type === 'audio' && (
                      <VoiceTranscriberBlock
                        block={block}
                        documentTitle={document.title}
                        readOnly={true}
                        onUpdateBlock={(updates) => onUpdateBlock(block.id, updates)}
                      />
                    )}

                    {/* INTERACTIVE CIRCUIT SIMULATOR BLOCK */}
                    {block.type === 'circuit' && (
                      <CircuitSimulatorBlock block={block} readOnly={true} />
                    )}

                    {/* 3D CAD MODEL VIEWPORT BLOCK */}
                    {block.type === 'cad3d' && (
                      <Cad3dViewportBlock block={block} readOnly={true} />
                    )}

                    {/* PDF ANNOTATION LAYER BLOCK */}
                    {block.type === 'pdfAnnotation' && (
                      <PdfAnnotationBlock
                        block={block}
                        attachments={attachments}
                        readOnly={true}
                        onOpenAttachment={onOpenReferenceAttachment}
                      />
                    )}

                    {/* ANKI SM-2 SPACED REPETITION DECK BLOCK */}
                    {block.type === 'spacedRepetition' && (() => {
                      const dueCount = flashcards.filter((c) => isCardDueNow(c)).length;
                      const avgMastery =
                        flashcards.length > 0
                          ? Math.round(
                              flashcards.reduce((acc, c) => acc + (c.masteryScore ?? 0), 0) / flashcards.length
                            )
                          : 0;
                      return (
                        <div className="rounded-2xl border border-indigo-200 dark:border-indigo-500/35 bg-indigo-50/70 dark:bg-indigo-950/20 p-4 flex flex-wrap items-center justify-between gap-3">
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="w-9 h-9 rounded-xl bg-indigo-600 text-white flex items-center justify-center shrink-0">
                              <Brain className="w-4.5 h-4.5" />
                            </div>
                            <div className="min-w-0">
                              <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                                {block.spacedRepetitionData?.deckTitle || 'SM-2 Spaced Repetition Deck'}
                              </div>
                              <div className="text-xs font-mono text-slate-600 dark:text-neutral-300 flex items-center gap-2">
                                <span>{dueCount} due today</span>
                                <span>·</span>
                                <span>{flashcards.length} cards</span>
                                <span>·</span>
                                <span>{avgMastery}% mastery</span>
                              </div>
                            </div>
                          </div>
                          {onOpenFlashcards && (
                            <button
                              type="button"
                              onClick={onOpenFlashcards}
                              className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
                            >
                              Study Due Queue
                            </button>
                          )}
                        </div>
                      );
                    })()}

                    {/* PAGEBREAK BLOCK */}
                    {block.type === 'pagebreak' && (
                      <div className="my-4 py-2 border-b-2 border-dashed border-amber-500/50 text-center text-xs font-mono text-amber-600 dark:text-amber-400 print:hidden page-break-after-always">
                        <span className="bg-white dark:bg-black px-3 text-slate-500 dark:text-neutral-500">--- Page Break ---</span>
                      </div>
                    )}
                  </div>
                );
              };

              if (isMultiBlockRow) {
                return (
                  <VirtualBlockItem
                    key={group.rowKey}
                    block={group.items[0].block}
                    index={groupIdx}
                    isSearchMatched={isRowSearchMatched}
                  >
                    <div data-pdf-block="true" data-pdf-block-type="row" className="w-full flex flex-col md:flex-row items-stretch gap-3">
                      {group.items.map(({ block }) => (
                        <div
                          key={block.id}
                          style={{
                            flex: block.blockWidthPx && block.blockWidthPx > 0
                              ? `0 1 ${Math.round(block.blockWidthPx)}px`
                              : '1 1 0%',
                            minWidth: 0,
                          }}
                          className="min-w-0 flex flex-col self-stretch"
                        >
                          {renderReadingBlock(block)}
                        </div>
                      ))}
                    </div>
                  </VirtualBlockItem>
                );
              }

              return (
                <div key={group.rowKey} className="w-full">
                  <VirtualBlockItem
                    block={group.items[0].block}
                    index={groupIdx}
                    isSearchMatched={isRowSearchMatched}
                  >
                    {renderReadingBlock(group.items[0].block)}
                  </VirtualBlockItem>
                  {shouldPlaceHeadingBelowCover && groupIdx === 0 && (
                    <div style={{ marginTop: `${canvasStyle.blockGapPx}px` }}>
                      {renderReadingModularHeadingBlock()}
                    </div>
                  )}
                </div>
              );
            })}

            {(() => {
              const docMap = new Map(allDocuments.map((d) => [d.id, d]));
              const sequenceDocs = workspaceContextDocIds
                .map((id) => docMap.get(id))
                .filter((d): d is JotDocument => Boolean(d && isMarkdownJottingDoc(d)));
              const seqIdx = sequenceDocs.findIndex((d) => d.id === document.id);
              if (seqIdx === -1 || sequenceDocs.length === 0) return null;
              const prevDoc = seqIdx > 0 ? sequenceDocs[seqIdx - 1] : null;
              const nextDoc = seqIdx < sequenceDocs.length - 1 ? sequenceDocs[seqIdx + 1] : null;
              const stripMd = (t: string) => (t || 'Untitled').replace(/\.md$/i, '');

              return (
                <div
                  data-workspace-context-reader-nav="true"
                  className="mt-10 pt-5 border-t border-slate-200 dark:border-neutral-800/90 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3"
                >
                  <button
                    type="button"
                    disabled={!prevDoc}
                    onClick={() => prevDoc && onSelectDocument?.(prevDoc.id, { preserveReadingMode: true })}
                    className={`flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl border text-left transition-all ${
                      prevDoc
                        ? 'bg-slate-50 dark:bg-neutral-900/70 border-slate-200 dark:border-neutral-800 hover:border-cyan-500/40 hover:bg-slate-100 dark:hover:bg-neutral-900 text-slate-900 dark:text-neutral-100 cursor-pointer'
                        : 'bg-transparent border-slate-200/50 dark:border-neutral-900 text-slate-400 dark:text-neutral-600 opacity-50 cursor-not-allowed'
                    } sm:max-w-[38%]`}
                  >
                    <ArrowLeft className="w-4 h-4 shrink-0 text-cyan-500 dark:text-cyan-400" />
                    <div className="min-w-0">
                      <div className="text-[10px] uppercase tracking-wider font-semibold text-slate-400 dark:text-neutral-500">
                        Previous in Context
                      </div>
                      <div className="text-xs font-semibold truncate">
                        {prevDoc ? `${stripMd(prevDoc.title)}.md` : 'Start of sequence'}
                      </div>
                    </div>
                  </button>

                  <div className="flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-full bg-cyan-500/10 border border-cyan-500/25 text-cyan-700 dark:text-cyan-300 text-[11px] font-semibold shrink-0 self-center">
                    <ListOrdered className="w-3.5 h-3.5" />
                    <span>
                      Step {seqIdx + 1} of {sequenceDocs.length}
                    </span>
                  </div>

                  <button
                    type="button"
                    disabled={!nextDoc}
                    onClick={() => nextDoc && onSelectDocument?.(nextDoc.id, { preserveReadingMode: true })}
                    className={`flex items-center justify-end gap-2.5 px-3.5 py-2.5 rounded-xl border text-right transition-all ${
                      nextDoc
                        ? 'bg-slate-50 dark:bg-neutral-900/70 border-slate-200 dark:border-neutral-800 hover:border-cyan-500/40 hover:bg-slate-100 dark:hover:bg-neutral-900 text-slate-900 dark:text-neutral-100 cursor-pointer'
                        : 'bg-transparent border-slate-200/50 dark:border-neutral-900 text-slate-400 dark:text-neutral-600 opacity-50 cursor-not-allowed'
                    } sm:max-w-[38%]`}
                  >
                    <div className="min-w-0">
                      <div className="text-[10px] uppercase tracking-wider font-semibold text-slate-400 dark:text-neutral-500">
                        Next in Context
                      </div>
                      <div className="text-xs font-semibold truncate">
                        {nextDoc ? `${stripMd(nextDoc.title)}.md` : 'End of sequence'}
                      </div>
                    </div>
                    <ArrowRight className="w-4 h-4 shrink-0 text-cyan-500 dark:text-cyan-400" />
                  </button>
                </div>
              );
            })()}
          </div>
          </div>
        </div>
      ) : (
        /* EDIT MODE */
        <div
          data-ruler-dragging={isAnyScaleDragging ? 'true' : 'false'}
          className="flex-1 flex flex-col min-h-0 overflow-hidden bg-slate-100/60 dark:bg-black relative"
        >
          <div className="flex-1 flex min-h-0 overflow-hidden relative">
            <div
              ref={editorScrollRef}
              data-document-scroll-area="true"
              onScroll={(e) => captureScrollSnapshot(e.currentTarget, document.id, 'edit')}
              onWheel={() => {
                userInteractedSinceSwitchRef.current = true;
              }}
              onTouchStart={() => {
                userInteractedSinceSwitchRef.current = true;
              }}
              className="flex-1 min-w-0 overflow-y-auto px-3 md:px-6 pt-0 pb-6 custom-scrollbar flex flex-col items-center relative z-10 transition-colors duration-200"
            >
              {/* Document Ruler Bar - Sticky at top inside editorScrollRef so it stays 1:1 aligned above the document canvas */}
              {isRulerVisible && (
                <div
                  data-document-ruler-bar="true"
                  data-preserve-editor-focus="true"
                  onMouseDown={(e) => e.preventDefault()}
                  className="sticky top-0 z-[55] w-[calc(100%+1.5rem)] md:w-[calc(100%+3rem)] -mx-3 md:-mx-6 px-3 md:px-6 py-[1px] bg-slate-100/95 dark:bg-[#0a0a0d]/95 backdrop-blur-md border-b border-slate-200 dark:border-neutral-800 shadow-xs shrink-0 overflow-visible"
                >
                  <DocumentRuler
                    pageWidthMode={pageWidthMode}
                    customWidthPx={customWidthPx}
                    leftMarginPx={leftMarginPx}
                    rightMarginPx={rightMarginPx}
                    onChangePageWidthMode={setPageWidthMode}
                    onChangeCustomWidthPx={setCustomWidthPx}
                    onChangeLeftMarginPx={setLeftMarginPx}
                    onChangeRightMarginPx={setRightMarginPx}
                    focusedBlock={focusedBlock}
                    allBlocks={document.blocks}
                    selectedBlockIds={selectedBlockIds}
                    onToggleSelectBlock={handleToggleSelectBlock}
                    onBatchResizeWidth={handleBatchResizeWidth}
                    onSelectAllBlocks={handleSelectAllBlocks}
                    onClearSelectedBlocks={handleClearSelectedBlocks}
                    onUpdateBlock={onUpdateBlock}
                    onApplyMarginToAllBlocks={handleApplyMarginToAllBlocks}
                    onResetAllBlockMargins={handleResetAllBlockMargins}
                    onResizeTransactionStart={onResizeTransactionStart}
                    onResizeTransactionEnd={onResizeTransactionEnd}
                    onDragStateChange={setIsRulerDragging}
                    theme={theme}
                    showDetailedRuler={showDetailedRuler}
                    onToggleDetailedRuler={onToggleDetailedRuler}
                  />
                </div>
              )}

              {/* Sticky Floating Sidebar Toggles - Desktop & Tablet gutters (respects showFloatingSidebarPills) */}
              {canvasStyle.showFloatingSidebarPills && (
                <div
                  className={`hidden md:flex w-full px-2 sm:px-4 justify-between pointer-events-none shrink-0 ${
                    (!isLeftPanelOpen && onToggleLeftPanel) || (!isRightPanelOpen && onToggleRightPanel)
                      ? 'pt-2 pb-1.5'
                      : 'pt-2 pb-0'
                  }`}
                >
                  <div>
                    {!isLeftPanelOpen && onToggleLeftPanel && (
                      <button
                        onClick={onToggleLeftPanel}
                        className="pointer-events-auto flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/95 dark:bg-neutral-900/90 hover:bg-slate-100 dark:hover:bg-neutral-800 text-slate-800 dark:text-white border border-slate-200 dark:border-neutral-700/80 shadow-lg dark:shadow-2xl backdrop-blur-md transition-colors cursor-pointer hover:scale-105 active:scale-95 text-xs font-semibold group"
                        title="Expand Left Sidebar (Sources & Knowledge)"
                      >
                        <List className="w-4 h-4 text-indigo-600 dark:text-indigo-400 group-hover:text-indigo-700 dark:group-hover:text-indigo-300 transition-colors shrink-0" />
                        <span className="hidden sm:inline font-sans text-[11px] font-bold">Sources</span>
                      </button>
                    )}
                  </div>

                  <div className="flex items-center gap-2 pointer-events-auto">
                    {!isRightPanelOpen && onToggleRightPanel && (
                      <button
                        onClick={onToggleRightPanel}
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/95 dark:bg-neutral-900/90 hover:bg-slate-100 dark:hover:bg-neutral-800 text-slate-800 dark:text-white border border-slate-200 dark:border-neutral-700/80 shadow-lg dark:shadow-2xl backdrop-blur-md transition-colors cursor-pointer hover:scale-105 active:scale-95 text-xs font-semibold group"
                        title="Expand Right Sidebar (Tools & Inspector)"
                      >
                        <span className="hidden sm:inline font-sans text-[11px] font-bold">Tools</span>
                        <PanelRight className="w-4 h-4 text-indigo-600 dark:text-indigo-400 group-hover:text-indigo-700 dark:group-hover:text-indigo-300 transition-colors shrink-0" />
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* Relative Wrapper for Page Card */}
              <div className="relative w-full flex justify-center max-w-full">
            {viewMode === 'edit' && editingMode === 'source' ? (
              <div className="w-full max-w-5xl mx-auto px-4 py-2">
                <Suspense fallback={<div className="py-12 text-center text-xs text-neutral-400">Loading source editor...</div>}>
                  <SourceModeEditor
                    document={document}
                    showLineNumbers={jottingSettings?.showLineNumbers !== false}
                    onUpdateDocumentMarkdown={(newMarkdownText) => {
                      const imported = importMarkdownToDocument(newMarkdownText, document.id);
                      if (onReplaceBlocks && imported.blocks && imported.blocks.length > 0) {
                        onReplaceBlocks(
                          imported.blocks,
                          imported.title && imported.title !== document.title ? imported.title : undefined
                        );
                        return;
                      }
                      if (imported.title && imported.title !== document.title) {
                        onUpdateTitle?.(imported.title);
                      }
                      if (imported.blocks && imported.blocks.length > 0) {
                        imported.blocks.forEach((blk, idx) => {
                          if (document.blocks[idx]) {
                            onUpdateBlock(document.blocks[idx].id, blk);
                          } else {
                            onAddBlock(blk.type || 'paragraph');
                          }
                        });
                      }
                    }}
                    onSwitchToLivePreview={() => setEditingMode('live')}
                  />
                </Suspense>
              </div>
            ) : (
              <div 
                id="main-document-workspace-canvas"
                onPaste={(e) => {
                  const target = e.target as HTMLElement;
                  if (target.closest('input, textarea, [contenteditable="true"], [contenteditable=""], [contenteditable="plaintext-only"]')) {
                    return;
                  }
                  handleSmartPaste(e, focusedBlockId || undefined);
                }}
                onDoubleClick={(e) => {
                  const target = e.target as HTMLElement;
                  if (target.closest('input, textarea, [contenteditable="true"], button, select, a, [role="button"], code, pre')) {
                    return;
                  }
                  e.preventDefault();
                  handleAddNewBlock('paragraph');
                }}
                className={`relative w-full bg-white dark:bg-black px-4 sm:px-6 max-sm:!px-4 text-slate-900 dark:text-white transition-colors duration-200 flex flex-col ${
                  canvasStyle.showPageBorder ? 'border border-slate-200/90 dark:border-neutral-800' : 'border-0'
                } ${
                  canvasStyle.paperShadow === 'none'
                    ? 'shadow-none'
                    : canvasStyle.paperShadow === 'soft'
                    ? 'shadow-sm'
                    : 'shadow-xl'
                } ${
                  pageWidthMode === 'standard' ? 'max-w-4xl mx-auto' :
                  pageWidthMode === 'wide' ? 'max-w-6xl mx-auto' :
                  pageWidthMode === 'full' ? 'max-w-none w-full mx-0' :
                  'mx-auto'
                }`}
              style={{
                ...(pageWidthMode === 'custom' ? { maxWidth: `${customWidthPx}px` } : {}),
                paddingLeft: `${24 + leftMarginPx}px`,
                paddingRight: `${24 + rightMarginPx}px`,
                paddingTop: `${canvasStyle.pagePaddingY}px`,
                paddingBottom: `${canvasStyle.pagePaddingY}px`,
                borderRadius: `${canvasStyle.pageRadiusPx}px`,
                gap: `${canvasStyle.blockGapPx}px`,
                ...(canvasStyle.customPaperBg ? { backgroundColor: canvasStyle.customPaperBg } : {}),
                ...(pageScale !== 1 ? { zoom: pageScale } : {}),
              }}
            >
            {onUpdateNotepad && onDeleteNotepad && onBringNotepadToFront && (
              <WorkspaceNotepadLayer
                notepads={document.notepads || []}
                isPlacing={isPlacingNotepad}
                onCancelPlacing={() => onCancelPlacingNotepad?.()}
                onPlaceNotepadAt={(x, y, anchor) => onPlaceNotepadAt?.(x, y, anchor)}
                onUpdateNotepad={onUpdateNotepad}
                onCommitNotepad={onCommitNotepad}
                onDeleteNotepad={onDeleteNotepad}
                onBringToFront={onBringNotepadToFront}
                focusedNotepadId={focusedNotepadId}
                onClearFocusedNotepad={onClearFocusedNotepad}
              />
            )}
            
            {/* Modular Document Heading Block (Placement, Height, Font, Alignment, Surface & Add/Remove Action Buttons) */}
            {!shouldPlaceHeadingBelowCover && renderEditModularHeadingBlock()}

            {/* Jotting Properties Header (modular show/hide) */}
            {headerConfig.showPropertiesBar && (
              <JottingPropertiesEditor
                documentId={document.id}
                tags={document.tags || []}
                properties={document.properties}
                mode="edit"
                allDocuments={allDocuments}
                wordCount={wordCount}
                blockCount={document.blocks.length}
                checklistStats={checklistStats}
                onSelectDocument={onSelectDocument}
                onOpenPropertiesExplorer={onOpenPropertiesExplorer}
                onUpdateTags={(newTags) => {
                  if (onUpdateTagsAndWorkspace) {
                    onUpdateTagsAndWorkspace(document.id, newTags, document.workspaceId);
                  }
                }}
                onUpdateProperties={(newProps) => {
                  if (onUpdateProperties) {
                    onUpdateProperties(newProps);
                  }
                }}
              />
            )}

            {/* Block List Rendering with Horizontal Row Support & Equal Height Sync */}
            <AnimatePresence initial={false}>
              {blockRowGroups.map((group, groupIdx) => {
                const isMultiBlockRow = group.items.length > 1;
                const firstIndex = group.items[0].index;
                const standaloneLayout = !isMultiBlockRow ? getStandaloneSideLayout(group.items[0].block) : null;
                const hasStandaloneSideSlots = Boolean(
                  standaloneLayout && (standaloneLayout.hasLeftSlot || standaloneLayout.hasRightSlot)
                );

                // Trailing free space in an existing multi-block row if all sibling blocks have explicit widths
                let multiTrailingSpacePx = 0;
                if (isMultiBlockRow) {
                  const allHaveWidth = group.items.every(({ block }) => Boolean(block.blockWidthPx && block.blockWidthPx > 0));
                  if (allHaveWidth) {
                    const usedPx =
                      group.items.reduce((sum, { block }) => sum + (block.blockWidthPx || 0), 0) +
                      (group.items.length - 1) * ROW_GAP_PX;
                    const rem = effectiveContentWidth - usedPx - ROW_GAP_PX;
                    if (rem >= MIN_SIDE_SLOT_PX) {
                      multiTrailingSpacePx = rem;
                    }
                  }
                }

                const isHorizontalRow = isMultiBlockRow || hasStandaloneSideSlots;
                const rowHasMenuOpen =
                  (activeSideAddSlot && activeSideAddSlot.rowKey === group.rowKey) ||
                  group.items.some(
                    ({ block }) =>
                      activeColorBlockId === block.id ||
                      activeTransformBlockId === block.id ||
                      activeMoreMenuBlockId === block.id ||
                      focusedBlockId === block.id
                  );

                const renderEditBlockColumn = (block: ContentBlock, index: number) => {
                  const isRunning = runningBlockIds[block.id] || false;
                  const isMatchedInSearch =
                    searchQuery.trim() !== '' &&
                    matchingBlocks.some((mb) => mb.id === block.id);

                  const appearance = getBlockAppearance(block.color, block.backgroundColor);

                  const isFloatedLeft = !isMultiBlockRow && block.type === 'image' && block.imageWrap === 'left';
                  const isFloatedRight = !isMultiBlockRow && block.type === 'image' && block.imageWrap === 'right';
                  const isFloatedCenter = !isMultiBlockRow && block.type === 'image' && block.imageWrap === 'center';

                  const handleSelectBlock = (_e?: React.SyntheticEvent) => {
                    if (focusedBlockId !== block.id) {
                      setFocusedBlockId(block.id);
                    }
                    if (block.type === 'image' && activeImageDrawerBlockId !== block.id) {
                      openImageSettingsPanel(block.id);
                    }
                  };

                  const focusNearestEditableTextNode = (
                    blockId: string,
                    clickX?: number,
                    clickY?: number,
                    previewRoot?: HTMLElement | null
                  ) => {
                    const hint: ClickCaretHint | undefined =
                      typeof clickX === 'number' && typeof clickY === 'number'
                        ? captureClickCaretHint(previewRoot || null, clickX, clickY)
                        : undefined;

                    const currentInput = window.document.getElementById(`block-input-${blockId}`);
                    if (currentInput && focusedBlockId === blockId) {
                      if (currentInput instanceof HTMLTextAreaElement) {
                        placeCaretInTextarea(currentInput, hint);
                      } else {
                        placeCaretInContentEditable(currentInput, hint);
                      }
                      return;
                    }

                    if (pendingClickTimerRef.current !== null) {
                      window.clearTimeout(pendingClickTimerRef.current);
                      pendingClickTimerRef.current = null;
                    }

                    setFocusedBlockId(blockId);

                    const applyPlacement = () => {
                      const inputEl = window.document.getElementById(`block-input-${blockId}`);
                      if (inputEl) {
                        if (inputEl instanceof HTMLTextAreaElement) {
                          placeCaretInTextarea(inputEl, hint);
                        } else {
                          placeCaretInContentEditable(inputEl, hint);
                        }
                        return true;
                      }
                      const blockEl = window.document.getElementById(`block-${blockId}`);
                      if (blockEl) {
                        const editable = blockEl.querySelector('[contenteditable="true"], textarea') as HTMLElement | null;
                        if (editable) {
                          if (editable instanceof HTMLTextAreaElement) {
                            placeCaretInTextarea(editable, hint);
                          } else {
                            placeCaretInContentEditable(editable, hint);
                          }
                          return true;
                        }
                      }
                      return false;
                    };

                    requestAnimationFrame(() => {
                      if (applyPlacement()) return;
                      pendingClickTimerRef.current = window.setTimeout(() => {
                        pendingClickTimerRef.current = null;
                        applyPlacement();
                      }, 20);
                    });
                  };

                  const isMenuOpen =
                    activeColorBlockId === block.id ||
                    activeTransformBlockId === block.id ||
                    activeMoreMenuBlockId === block.id;

                  // Determine flex sizing for horizontal row column
                  const columnStyle: React.CSSProperties | undefined = isHorizontalRow
                    ? isMultiBlockRow
                      ? {
                          flex: block.blockWidthPx && block.blockWidthPx > 0
                            ? `0 1 ${Math.round(block.blockWidthPx)}px`
                            : '1 1 0%',
                          minWidth: 0,
                        }
                      : standaloneLayout?.hasLeftSlot && !standaloneLayout.hasRightSlot && !(block.blockWidthPx && block.blockWidthPx > 0)
                      ? { flex: '1 1 0%', minWidth: 0 }
                      : {
                          flex: `0 1 ${Math.round(standaloneLayout?.occupiedWidth || effectiveContentWidth)}px`,
                          minWidth: 0,
                        }
                    : undefined;

                  const isNewlyInserted = newlyInsertedBlockIds.has(block.id);

                  return (
                    <motion.div
                      key={block.id}
                      initial={isNewlyInserted ? { opacity: 0, y: 12, scale: 0.985 } : false}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      transition={{ type: 'spring', stiffness: 420, damping: 30, mass: 0.72 }}
                      style={{
                        ...columnStyle,
                        zIndex: isMenuOpen ? 35 : focusedBlockId === block.id ? 20 : 1,
                      }}
                      className={`${isHorizontalRow ? 'min-w-0 flex flex-col self-stretch' : 'w-full'} ${
                        isMenuOpen ? 'relative z-30' : focusedBlockId === block.id ? 'relative z-20' : 'relative z-0'
                      }`}
                    >
                      <VirtualBlockItem
                        block={block}
                        index={index}
                        isFocused={focusedBlockId === block.id}
                        isSearchMatched={isMatchedInSearch}
                        equalHeight={isHorizontalRow}
                      >
                        <div
                          id={`block-${block.id}`}
                          data-pdf-block="true"
                          data-pdf-block-type={block.type}
                          data-block-border-mode={showBlockBorders ? 'shown' : 'hidden'}
                          data-block-focused={focusedBlockId === block.id ? 'true' : 'false'}
                          data-has-custom-tint={appearance.bgTint ? 'true' : 'false'}
                          onClick={handleSelectBlock}
                          onFocus={handleSelectBlock}
                          className={`group relative ${isAnyScaleDragging ? 'transition-none' : 'transition-all'} ${
                            isHorizontalRow ? 'h-full flex-1 flex flex-col ' : ''
                          }${
                            !showBlockBorders
                              ? isFloatedLeft
                                ? `float-left mr-6 mb-4 z-10 ${focusedBlockId === block.id ? 'border border-indigo-500/60 ring-1 ring-indigo-500/50 rounded-xl p-1.5' : 'bg-transparent border-0 p-0 shadow-none'}`
                                : isFloatedRight
                                ? `float-right ml-6 mb-4 z-10 ${focusedBlockId === block.id ? 'border border-indigo-500/60 ring-1 ring-indigo-500/50 rounded-xl p-1.5' : 'bg-transparent border-0 p-0 shadow-none'}`
                                : isFloatedCenter
                                ? `mx-auto text-center clear-both mb-4 ${focusedBlockId === block.id ? 'border border-indigo-500/60 ring-1 ring-indigo-500/50 rounded-xl p-2 shadow-sm' : 'bg-transparent border-0 p-0 shadow-none'}`
                                : focusedBlockId === block.id
                                ? `w-full border border-indigo-500/60 ring-1 ring-indigo-500/50 rounded-xl px-2.5 py-1.5 ${isHorizontalRow ? '' : '-mx-2.5'} shadow-sm`
                                : 'w-full bg-transparent border-0 p-0 shadow-none'
                              : isFloatedLeft
                              ? 'float-left mr-6 mb-4 z-10 bg-transparent border-0 p-0 shadow-none'
                              : isFloatedRight
                              ? 'float-right ml-6 mb-4 z-10 bg-transparent border-0 p-0 shadow-none'
                              : isFloatedCenter
                              ? 'mx-auto text-center clear-both mb-4 bg-white dark:bg-neutral-950/90 border border-slate-200/90 dark:border-neutral-800 rounded-2xl p-4 shadow-sm'
                              : block.type === 'capsule'
                              ? 'w-full bg-transparent border-0 p-0 shadow-none rounded-[28px]'
                              : ['banner', 'mindmap', 'pagebreak', 'quote', 'question', 'interactive'].includes(block.type)
                              ? 'w-full bg-transparent border-0 p-0 shadow-none rounded-2xl'
                              : block.type === 'table'
                              ? `w-full rounded-2xl ${
                                  isMultiBlockRow
                                    ? 'bg-white/80 dark:bg-neutral-950/60 border border-slate-200/60 dark:border-neutral-800/80 p-3 shadow-xs'
                                    : 'bg-transparent border-0 p-0 shadow-none'
                                }`
                              : block.type === 'code'
                              ? 'w-full bg-transparent border-0 p-0 shadow-none rounded-2xl'
                              : block.type === 'heading'
                              ? `w-full rounded-2xl ${
                                  appearance.bgTint
                                    ? 'p-3'
                                    : isMultiBlockRow
                                    ? 'border border-slate-200/70 dark:border-neutral-800/80 bg-white/80 dark:bg-neutral-950/60 p-3 shadow-xs'
                                    : 'bg-transparent border-0 p-0 shadow-none'
                                }`
                              : block.type === 'paragraph'
                              ? `w-full ${appearance.bgTint ? 'bg-transparent' : 'bg-white/80 dark:bg-neutral-950/60 hover:bg-white dark:hover:bg-neutral-950'} border border-slate-200/60 dark:border-neutral-800/80 rounded-2xl p-3 shadow-xs`
                              : 'w-full bg-white dark:bg-neutral-950/90 border border-slate-200/90 dark:border-neutral-800 rounded-2xl p-4 shadow-sm'
                          } ${showBlockBorders || focusedBlockId === block.id ? appearance.containerClass : ''} ${
                            selectedBlockIds.includes(block.id) ? 'ring-2 ring-purple-500/80 border-purple-500/60 bg-purple-950/10' : ''
                          } ${
                            isMatchedInSearch ? 'ring-2 ring-indigo-500 border-indigo-400 bg-indigo-50/50 dark:bg-indigo-950/20' : ''
                          } ${
                            showBlockBorders && focusedBlockId === block.id && !['table', 'banner', 'mindmap', 'pagebreak', 'code', 'question', 'interactive'].includes(block.type)
                              ? 'ring-1 ring-indigo-500/60 border-indigo-500/50 shadow-md'
                              : ''
                          } ${
                            dragOverIndex === index ? 'ring-2 ring-indigo-500 ring-offset-2 scale-[1.01]' : ''
                          } ${
                            draggedIndex === index ? 'opacity-40' : ''
                          }`}
                          style={(() => {
                            if (isHorizontalRow) {
                              return {
                                width: '100%',
                                maxWidth: 'none',
                                ...appearance.containerStyle,
                                zIndex: isMenuOpen ? 35 : focusedBlockId === block.id ? 20 : undefined,
                              };
                            }

                            const effectiveLeftMargin = block.blockLeftMarginPx ?? 0;
                            const effectiveRightMargin = block.blockRightMarginPx ?? 0;
                            const effectiveBlockWidth = block.blockWidthPx;
                            const isFloated = isFloatedLeft || isFloatedRight;

                            if (isFloated) {
                              return {
                                width: block.imageWidth ? `${block.imageWidth}px` : '360px',
                                maxWidth: '100%',
                                ...appearance.containerStyle,
                                zIndex: isMenuOpen ? 35 : focusedBlockId === block.id ? 20 : undefined,
                              };
                            }

                            let widthVal = '100%';
                            if (effectiveLeftMargin < 0 || effectiveRightMargin < 0) {
                              const compLeft = effectiveLeftMargin < 0 ? Math.abs(effectiveLeftMargin) : 0;
                              const compRight = effectiveRightMargin < 0 ? Math.abs(effectiveRightMargin) : 0;
                              const posLeft = effectiveLeftMargin > 0 ? effectiveLeftMargin : 0;
                              const posRight = effectiveRightMargin > 0 ? effectiveRightMargin : 0;
                              const netDelta = (compLeft + compRight) - (posLeft + posRight);
                              widthVal = netDelta >= 0 ? `calc(100% + ${netDelta}px)` : `calc(100% - ${Math.abs(netDelta)}px)`;
                            } else {
                              const marginSum = effectiveLeftMargin + effectiveRightMargin;
                              if (effectiveBlockWidth && effectiveBlockWidth > 0 && effectiveBlockWidth < docWidthPx) {
                                widthVal = `min(${effectiveBlockWidth}px, calc(100% - ${marginSum}px))`;
                              } else if (marginSum > 0) {
                                widthVal = `calc(100% - ${marginSum}px)`;
                              }
                            }

                            const craftStyleObj = buildBlockCraftInlineStyle(block.craftStyle);
                            const selfAlign = block.craftStyle?.selfAlign;
                            const resolvedMarginLeft =
                              effectiveLeftMargin !== 0
                                ? `${effectiveLeftMargin}px`
                                : selfAlign === 'right' || selfAlign === 'center'
                                ? 'auto'
                                : effectiveBlockWidth && effectiveBlockWidth < docWidthPx && !selfAlign
                                ? 'auto'
                                : undefined;
                            const resolvedMarginRight =
                              effectiveRightMargin !== 0
                                ? `${effectiveRightMargin}px`
                                : selfAlign === 'left' || selfAlign === 'center'
                                ? 'auto'
                                : effectiveBlockWidth && effectiveBlockWidth < docWidthPx && !selfAlign
                                ? 'auto'
                                : undefined;

                            return {
                              width: widthVal,
                              maxWidth: 'none',
                              marginLeft: resolvedMarginLeft,
                              marginRight: resolvedMarginRight,
                              ...appearance.containerStyle,
                              ...craftStyleObj,
                              zIndex: isMenuOpen ? 35 : focusedBlockId === block.id ? 20 : undefined,
                            };
                          })()}
                        >
                    {/* Live Remote Collaborator Focus Indicator */}
                    {activeCollaborators.some(
                      (c) => c.activeDocId === document.id && c.activeBlockId === block.id
                    ) && (
                      <div className="absolute -top-2.5 right-3 z-30 flex items-center gap-1 pointer-events-none">
                        {activeCollaborators
                          .filter((c) => c.activeDocId === document.id && c.activeBlockId === block.id)
                          .slice(0, 3)
                          .map((peer) => (
                            <span
                              key={peer.clientId}
                              className="px-1.5 py-0.5 rounded-full text-[9px] font-bold text-white shadow-md"
                              style={{ backgroundColor: peer.color || '#6366f1' }}
                            >
                              {peer.name} editing
                            </span>
                          ))}
                      </div>
                    )}
                    {/* Direct Left & Right Edge Resize Handles for Effortless Focused Block Resizing */}
                    {focusedBlockId === block.id &&
                      !isFloatedLeft &&
                      !isFloatedRight &&
                      block.type !== 'pagebreak' &&
                      block.type !== 'banner' && (() => {
                        const startDirectEdgeResize = (side: 'left' | 'right', e: React.MouseEvent) => {
                          e.preventDefault();
                          e.stopPropagation();
                          const rawLeft = block.blockLeftMarginPx ?? 0;
                          const rawRight = block.blockRightMarginPx ?? 0;
                          const rawWidth = block.blockWidthPx;
                          let initLeft = rawLeft;
                          let initRight = rawRight;
                          let initWidth = rawWidth || effectiveContentWidth;

                          if (rawLeft === 0 && rawRight === 0 && rawWidth && rawWidth > 0 && rawWidth < effectiveContentWidth) {
                            const centeredMargin = Math.round((effectiveContentWidth - rawWidth) / 2);
                            initLeft = centeredMargin;
                            initRight = centeredMargin;
                          } else if (rawLeft >= 0 && rawRight >= 0) {
                            const maxAvail = Math.max(120, effectiveContentWidth - rawLeft - rawRight);
                            const occupied = rawWidth && rawWidth > 0 ? Math.min(rawWidth, maxAvail) : maxAvail;
                            initRight = Math.max(0, effectiveContentWidth - rawLeft - occupied);
                            initWidth = occupied;
                          }

                          edgeResizeSessionRef.current = {
                            blockId: block.id,
                            side,
                            startClientX: e.clientX,
                            initialLeft: initLeft,
                            initialRight: initRight,
                            initialWidth: initWidth,
                            isMultiBlockRow,
                          };
                          onResizeTransactionStart?.(
                            side === 'left' ? 'Resize block left margin' : 'Resize block right margin'
                          );
                          setEdgeResizingBlockId(block.id);
                        };

                        return (
                          <>
                            <div
                              data-preserve-editor-focus="true"
                              onMouseDown={(e) => startDirectEdgeResize('left', e)}
                              className="absolute -left-2 top-3 bottom-3 w-3 flex items-center justify-center cursor-ew-resize z-30 group/edge"
                              title="Drag left edge to resize block margin"
                            >
                              <div
                                className={`w-1 rounded-full transition-all ${
                                  edgeResizingBlockId === block.id
                                    ? 'h-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.8)]'
                                    : 'h-7 bg-indigo-500/40 group-hover/edge:h-full group-hover/edge:bg-emerald-400'
                                }`}
                              />
                            </div>
                            <div
                              data-preserve-editor-focus="true"
                              onMouseDown={(e) => startDirectEdgeResize('right', e)}
                              className="absolute -right-2 top-3 bottom-3 w-3 flex items-center justify-center cursor-ew-resize z-30 group/edge"
                              title="Drag right edge to resize block margin"
                            >
                              <div
                                className={`w-1 rounded-full transition-all ${
                                  edgeResizingBlockId === block.id
                                    ? 'h-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.8)]'
                                    : 'h-7 bg-indigo-500/40 group-hover/edge:h-full group-hover/edge:bg-emerald-400'
                                }`}
                              />
                            </div>
                          </>
                        );
                      })()}

                    {/* Minimal block actions for standalone Preview Block (no text/paragraph formatting toolbar) */}
                    {focusedBlockId === block.id && block.type === 'interactive' && (
                      <div
                        data-preserve-editor-focus="true"
                        onClick={(e) => e.stopPropagation()}
                        className="absolute bottom-full mb-1.5 right-0 z-50 flex items-center gap-1 px-1.5 py-1 rounded-xl bg-[#181920]/95 border border-neutral-700/80 shadow-xl backdrop-blur-md text-neutral-300 select-none"
                      >
                        {index > 0 && (
                          <button
                            type="button"
                            onClick={() => onMoveBlock(block.id, 'up')}
                            className="p-1 rounded-lg hover:bg-neutral-800 hover:text-white transition-colors cursor-pointer"
                            title="Move Block Up"
                          >
                            <ChevronUp className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {index < document.blocks.length - 1 && (
                          <button
                            type="button"
                            onClick={() => onMoveBlock(block.id, 'down')}
                            className="p-1 rounded-lg hover:bg-neutral-800 hover:text-white transition-colors cursor-pointer"
                            title="Move Block Down"
                          >
                            <ChevronDown className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleDuplicateBlock(block.id)}
                          className="p-1 rounded-lg hover:bg-neutral-800 hover:text-white transition-colors cursor-pointer"
                          title="Duplicate Block"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setCraftBlockId((prev) => (prev === block.id ? null : block.id))
                          }
                          className={`p-1 rounded-lg transition-colors cursor-pointer ${
                            craftBlockId === block.id
                              ? 'bg-indigo-600 text-white'
                              : 'hover:bg-neutral-800 text-indigo-300 hover:text-white'
                          }`}
                          title="Craft Block Style & Layout"
                        >
                          <SlidersHorizontal className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onRemoveBlock(block.id)}
                          className="p-1 rounded-lg hover:bg-rose-900/70 text-rose-400 hover:text-white transition-colors cursor-pointer"
                          title="Delete Preview Block"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}

                    {/* Floating Toolbar on Top Border Line of Block when Focused (hidden while text selection toolbar is active) */}
                    {focusedBlockId === block.id && !isSelectionToolbarVisible && block.type !== 'interactive' && (() => {
                      const selRange = blockSelections[block.id] || { start: 0, end: 0 };
                      const selState = detectSelectionState(block.content || '', selRange.start, selRange.end);

                      const getLiveContentEditableRange = (): { el: HTMLElement; range: Range } | null => {
                        const el = window.document.getElementById(`block-input-${block.id}`);
                        if (!el || el.getAttribute('contenteditable') !== 'true') return null;
                        const sel = window.getSelection();
                        if (!sel || sel.rangeCount === 0 || sel.isCollapsed) return null;
                        const range = sel.getRangeAt(0);
                        if (!el.contains(range.commonAncestorContainer)) return null;
                        if (!range.toString().trim()) return null;
                        return { el, range };
                      };

                      const applyDomCommandIfSelected = (
                        cmd: 'bold' | 'italic' | 'underline' | 'strikeThrough'
                      ): boolean => {
                        const live = getLiveContentEditableRange();
                        if (!live) return false;
                        window.document.execCommand(cmd, false);
                        live.el.dispatchEvent(new Event('input', { bubbles: true }));
                        return true;
                      };

                      const applyFormatAndRestoreSelection = (
                        formatterFn: (start: number, end: number) => { newText: string; newStart: number; newEnd: number }
                      ) => {
                        let activeStart = selRange.start;
                        let activeEnd = selRange.end;

                        const el = window.document.getElementById(`block-input-${block.id}`);
                        if (el) {
                          if (el instanceof HTMLTextAreaElement || el instanceof HTMLInputElement) {
                            activeStart = el.selectionStart ?? activeStart;
                            activeEnd = el.selectionEnd ?? activeEnd;
                          } else {
                            try {
                              const sel = window.getSelection();
                              if (sel && sel.rangeCount > 0 && el.contains(sel.getRangeAt(0).commonAncestorContainer)) {
                                const range = sel.getRangeAt(0);
                                const preCaretStart = range.cloneRange();
                                preCaretStart.selectNodeContents(el);
                                preCaretStart.setEnd(range.startContainer, range.startOffset);
                                activeStart = preCaretStart.toString().length;

                                const preCaretEnd = range.cloneRange();
                                preCaretEnd.selectNodeContents(el);
                                preCaretEnd.setEnd(range.endContainer, range.endOffset);
                                activeEnd = preCaretEnd.toString().length;
                              }
                            } catch {}
                          }
                        }

                        if (activeStart === 0 && activeEnd === 0 && (block.content || '').length > 0) {
                          activeStart = (block.content || '').length;
                          activeEnd = (block.content || '').length;
                        }

                        const res = formatterFn(activeStart, activeEnd);
                        onUpdateBlock(block.id, { content: res.newText });
                        setBlockSelections((prev) => ({
                          ...prev,
                          [block.id]: { start: res.newStart, end: res.newEnd },
                        }));
                        setTimeout(() => {
                          const activeEl = window.document.getElementById(`block-input-${block.id}`);
                          if (activeEl) {
                            activeEl.focus();
                          }
                        }, 20);
                      };

                      return (
                        <FloatingFormattingToolbar
                          variant="block"
                          currentBlockType={block.type}
                          onTransformBlockType={(newType, extra) => handleTransformBlock(block.id, newType, extra)}
                          bgColor={block.backgroundColor || block.color}
                          isBold={selState.isBold}
                          isItalic={selState.isItalic}
                          isUnderline={selState.isUnderline}
                          isStrikethrough={selState.isStrikethrough}
                          fontFamily={block.fontFamily || block.styleMetadata?.fontFamily || 'Plus Jakarta Sans'}
                          fontSize={block.fontSize || selState.fontSize || '16px'}
                          onChangeFontFamily={(f) => {
                            const live = getLiveContentEditableRange();
                            if (live) {
                              applySemanticFormattingToRange(live.range, { fontFamily: f });
                            } else if (selRange.start !== selRange.end) {
                              applyFormatAndRestoreSelection((start, end) =>
                                applySelectionFormat(block.content || '', start, end, 'fontFamily', f)
                              );
                            } else {
                              onUpdateBlock(block.id, {
                                fontFamily: f,
                                styleMetadata: {
                                  ...block.styleMetadata,
                                  fontFamily: f,
                                },
                              });
                            }
                          }}
                          onChangeBgColor={(bg) => {
                            const live = getLiveContentEditableRange();
                            if (live) {
                              applySemanticFormattingToRange(live.range, { textColor: bg });
                            } else if (selRange.start !== selRange.end) {
                              applyFormatAndRestoreSelection((start, end) =>
                                applySelectionFormat(block.content || '', start, end, 'textColor', bg)
                              );
                            } else {
                              onUpdateBlock(block.id, {
                                color: bg,
                                backgroundColor: bg,
                                styleMetadata: {
                                  ...block.styleMetadata,
                                  backgroundColor: bg,
                                },
                              });
                            }
                          }}
                          onChangeFontSize={(s) => {
                            const live = getLiveContentEditableRange();
                            if (live) {
                              applySemanticFormattingToRange(live.range, { fontSize: s });
                            } else if (selRange.start !== selRange.end) {
                              applyFormatAndRestoreSelection((start, end) =>
                                applySelectionFormat(block.content || '', start, end, 'fontSize', s)
                              );
                            } else {
                              onUpdateBlock(block.id, {
                                fontSize: s,
                                styleMetadata: {
                                  ...block.styleMetadata,
                                  fontSize: s,
                                },
                              });
                            }
                          }}
                          onToggleBold={() => {
                            if (applyDomCommandIfSelected('bold')) return;
                            applyFormatAndRestoreSelection((start, end) =>
                              applySelectionFormat(block.content || '', start, end, 'bold')
                            );
                          }}
                          onToggleItalic={() => {
                            if (applyDomCommandIfSelected('italic')) return;
                            applyFormatAndRestoreSelection((start, end) =>
                              applySelectionFormat(block.content || '', start, end, 'italic')
                            );
                          }}
                          onToggleUnderline={() => {
                            if (applyDomCommandIfSelected('underline')) return;
                            applyFormatAndRestoreSelection((start, end) =>
                              applySelectionFormat(block.content || '', start, end, 'underline')
                            );
                          }}
                          onToggleStrikethrough={() => {
                            if (applyDomCommandIfSelected('strikeThrough')) return;
                            applyFormatAndRestoreSelection((start, end) =>
                              applySelectionFormat(block.content || '', start, end, 'strikethrough')
                            );
                          }}
                          onToggleHighlight={() => {
                            const live = getLiveContentEditableRange();
                            if (live) {
                              applySemanticFormattingToRange(live.range, { highlightBg: 'rgba(254, 240, 138, 0.4)' });
                              return;
                            }
                            applyFormatAndRestoreSelection((start, end) =>
                              applySelectionFormat(block.content || '', start, end, 'highlight')
                            );
                          }}
                          onInsertCitation={(url, title, note) => {
                            applyFormatAndRestoreSelection((start, end) =>
                              insertCitationPill(block.content || '', start, end, url, title, note)
                            );
                          }}
                          onInsertLatex={(latexFormula) => {
                            applyFormatAndRestoreSelection((start, end) =>
                              insertLatexSyntax(block.content || '', start, end, latexFormula)
                            );
                          }}
                          onToggleQuickRefSidebar={() => setIsQuickRefSidebarOpen((prev) => !prev)}
                          onInsertTable={(rows, cols) => {
                            applyFormatAndRestoreSelection((start, end) =>
                              insertTableMarkdown(block.content || '', start, end, rows, cols)
                            );
                          }}
                          onInsertChart={(chartType, title) => {
                            applyFormatAndRestoreSelection((start, end) =>
                              insertChartMarkdown(block.content || '', start, end, chartType, title)
                            );
                          }}
                          onAttachLink={() => {
                            applyFormatAndRestoreSelection((start, end) => {
                              const cur = block.content || '';
                              const selected = cur.slice(start, end) || 'link text';
                              const snippet = `[${selected}](https://)`;
                              return {
                                newText: `${cur.slice(0, start)}${snippet}${cur.slice(end)}`,
                                newStart: start + snippet.length - 1,
                                newEnd: start + snippet.length - 1,
                              };
                            });
                          }}
                          allDocs={allDocuments.filter((d) => d.id !== document.id)}
                          onInsertWikilink={(targetTitle) => {
                            applyFormatAndRestoreSelection((start, end) => {
                              const cur = block.content || '';
                              const snippet = `[[${targetTitle}]] `;
                              return {
                                newText: `${cur.slice(0, start)}${snippet}${cur.slice(end)}`,
                                newStart: start + snippet.length,
                                newEnd: start + snippet.length,
                              };
                            });
                          }}
                          onCreateAndLinkJotting={(newTitle) => {
                            applyFormatAndRestoreSelection((start, end) => {
                              const cur = block.content || '';
                              const snippet = `[[${newTitle}]] `;
                              return {
                                newText: `${cur.slice(0, start)}${snippet}${cur.slice(end)}`,
                                newStart: start + snippet.length,
                                newEnd: start + snippet.length,
                              };
                            });
                            if (onCreateLinkedDocument) {
                              onCreateLinkedDocument(newTitle, document.id);
                            }
                          }}
                          onAttachImage={() => {
                            const bBlock = document.blocks.find((b) => b.type === 'banner');
                            if (bBlock) {
                              setEditingBannerBlock(bBlock);
                            } else {
                              onAddBlock('banner', index);
                            }
                            setIsBannerModalOpen(true);
                          }}
                          onAttachFile={() => {
                            if (onAiAssistPrompt) onAiAssistPrompt('Attach source file reference', block.content);
                          }}
                          headingLevel={block.headingLevel || 1}
                          onMoveBlockUp={() => onMoveBlock(block.id, 'up')}
                          onMoveBlockDown={() => onMoveBlock(block.id, 'down')}
                          canMoveUp={index > 0}
                          canMoveDown={index < document.blocks.length - 1}
                          onDuplicateBlock={() => handleDuplicateBlock(block.id)}
                          onFitToPage={() => {
                            onPushLayoutSnapshot?.('Fit block to page');
                            const isCurrentlyFull =
                              !block.layoutRowId &&
                              (block.blockWidthPx === docWidthPx ||
                                (block.blockLeftMarginPx === 0 && block.blockRightMarginPx === 0 && block.blockWidthPx !== undefined));
                            if (isCurrentlyFull) {
                              onUpdateBlock(block.id, {
                                blockLeftMarginPx: undefined,
                                blockRightMarginPx: undefined,
                                blockWidthPx: undefined,
                                layoutRowId: undefined,
                              });
                            } else {
                              onUpdateBlock(block.id, {
                                blockLeftMarginPx: 0,
                                blockRightMarginPx: 0,
                                blockWidthPx: docWidthPx,
                                layoutRowId: undefined,
                              });
                            }
                          }}
                          isFullWidth={
                            block.blockLeftMarginPx === 0 &&
                            block.blockRightMarginPx === 0 &&
                            block.blockWidthPx === docWidthPx
                          }
                          onToggleSelectBatch={() => handleToggleSelectBlock(block.id)}
                          isBatchSelected={selectedBlockIds.includes(block.id)}
                          onCopyRefId={() => {
                            const refTag = `[[ref:${block.id}]]`;
                            navigator.clipboard.writeText(refTag);
                            setCopiedRefBlockId(block.id);
                            setTimeout(() => setCopiedRefBlockId(null), 2000);
                          }}
                          copiedRefId={copiedRefBlockId === block.id}
                          onOpenBlockCraft={() =>
                            setCraftBlockId((prev) => (prev === block.id ? null : block.id))
                          }
                          isBlockCraftOpen={craftBlockId === block.id}
                          onDelete={() => onRemoveBlock(block.id)}
                        />
                      );
                    })()}

                    {/* BANNER BLOCK */}
                    {block.type === 'banner' && (() => {
                      const visual = getBannerVisualStyles(
                        {
                          imageUrl: block.imageUrl,
                          bannerBgOverlay: block.bannerBgOverlay,
                          bannerBorderColor: block.bannerBorderColor,
                        },
                        theme === 'light'
                      );
                      return (
                        <div
                          className={`relative w-full overflow-hidden transition-all duration-300 group shadow-lg dark:shadow-2xl ${
                            block.bannerRadius === 'none' ? 'rounded-none' :
                            block.bannerRadius === 'lg' ? 'rounded-lg' :
                            block.bannerRadius === 'xl' ? 'rounded-xl' :
                            block.bannerRadius === '3xl' ? 'rounded-3xl' :
                            block.bannerRadius === 'full' ? 'rounded-[40px]' : 'rounded-2xl'
                          }`}
                          style={{
                            height: block.bannerHeight === 'compact' ? '160px' : block.bannerHeight === 'tall' ? '320px' : '240px',
                            borderStyle: block.bannerBorderStyle || 'solid',
                            borderColor: (block.bannerBorderStyle || 'solid') !== 'none' ? (block.bannerBorderColor || (visual.isLightSurface ? '#cbd5e1' : '#38bdf8')) : 'transparent',
                            borderWidth: (block.bannerBorderStyle || 'solid') !== 'none' ? (block.bannerBorderWidth || '1px') : '0px',
                          }}
                        >
                          <img
                            src={visual.resolvedImageUrl}
                            alt="Banner"
                            className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                          />
                          <div
                            data-keep-dark={visual.isLightSurface ? undefined : 'true'}
                            className={`absolute inset-0 p-6 md:p-8 flex flex-col justify-end ${visual.overlayClass}`}
                          >
                            <div className="flex items-end justify-between gap-4">
                              <div className="space-y-1.5 max-w-2xl min-w-0">
                                <span
                                  className="text-[10px] font-bold uppercase tracking-widest px-2.5 py-0.5 rounded-md border backdrop-blur-sm inline-block"
                                  style={visual.badgeStyle}
                                >
                                  {block.bannerBadgeText || 'DOCUMENT BANNER'}
                                </span>
                                <h2 className={`text-2xl md:text-3xl font-extrabold tracking-tight ${visual.titleClass}`}>
                                  {block.bannerTitle || document.title}
                                </h2>
                                <p className={`text-xs md:text-sm max-w-xl leading-relaxed ${visual.summaryClass}`}>
                                  {block.useCustomSummary && block.customSummary
                                    ? block.customSummary
                                    : block.content || 'Write your about message or overview description here...'}
                                </p>
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => {
                                    const generated = generateRandomGrainyBanner(theme === 'light' ? 'light' : 'dark');
                                    onUpdateBlock(block.id, {
                                      imageUrl: generated.url,
                                      bannerBgOverlay: theme === 'light' ? 'light' : 'dark',
                                    });
                                  }}
                                  title="Generate a new random grainy pattern"
                                  className={`px-3 py-2 text-xs font-semibold rounded-xl shadow-sm backdrop-blur-md border cursor-pointer transition-colors shrink-0 flex items-center gap-1.5 whitespace-nowrap ${
                                    visual.isLightSurface
                                      ? 'bg-white/85 hover:bg-white text-slate-900 border-slate-300/80'
                                      : 'bg-slate-950/75 hover:bg-slate-900 text-white border-white/20'
                                  }`}
                                >
                                  <RefreshCw className="w-3.5 h-3.5" />
                                  <span className="hidden sm:inline">New Grain</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingBannerBlock(block);
                                    setIsBannerModalOpen(true);
                                  }}
                                  className="px-3.5 py-2 bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold rounded-xl shadow-md cursor-pointer transition-colors shrink-0 flex items-center gap-1.5 whitespace-nowrap"
                                >
                                  <Settings className="w-3.5 h-3.5" />
                                  <span>Edit Banner</span>
                                </button>
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    })()}

                    {/* MINDMAP BLOCK */}
                    {block.type === 'mindmap' && (
                      <div className="space-y-2">
                        <div className="flex items-center justify-between text-xs font-bold text-neutral-400 pb-1 border-b border-neutral-900">
                          <span className="flex items-center gap-1.5">
                            <GitFork className="w-4 h-4 text-indigo-400" /> Interactive Mind Map Canvas
                          </span>
                        </div>
                        <Suspense fallback={<div className="h-[480px] flex items-center justify-center text-xs text-neutral-400">Loading mindmap...</div>}>
                          <InteractiveMindmap
                            userId={userId}
                            initialData={block.mindmapData}
                            documentTitle={document.title}
                            notebookId={document.id}
                            initialFileName={(block as any).fileName || `${document.title} Mind Map`}
                            height="480px"
                            onFileNameChange={(newName) => onUpdateBlock(block.id, { fileName: newName } as any)}
                            onSave={(treeData) => onUpdateBlock(block.id, { mindmapData: treeData })}
                          />
                        </Suspense>
                      </div>
                    )}

                    {/* HEADING BLOCK */}
                    {block.type === 'heading' && (
                      <div className={`space-y-2 ${isHorizontalRow ? 'flex-1 flex flex-col' : ''}`}>
                        <div className="flex items-center justify-between text-xs text-slate-500 dark:text-neutral-500">
                          <span className="font-bold uppercase tracking-wider text-[10px] text-indigo-600 dark:text-indigo-400">Heading (H{block.headingLevel || 1})</span>
                          <div className="flex items-center gap-1 bg-slate-100 dark:bg-neutral-900 p-0.5 rounded-lg border border-slate-200 dark:border-neutral-800">
                            {[1, 2, 3].map((lvl) => (
                              <button
                                key={lvl}
                                onClick={() => onUpdateBlock(block.id, { headingLevel: lvl as 1 | 2 | 3 })}
                                className={`px-2 py-0.5 text-xs font-bold rounded cursor-pointer ${
                                  (block.headingLevel || 1) === lvl
                                    ? 'bg-slate-900 text-white dark:bg-white dark:text-black'
                                    : 'text-slate-600 dark:text-neutral-400 hover:text-slate-900 dark:hover:text-white'
                                }`}
                              >
                                H{lvl}
                              </button>
                            ))}
                          </div>
                        </div>
                        {focusedBlockId === block.id ? (
                          <ControlledContentEditable
                            key={block.id}
                            id={`block-input-${block.id}`}
                            tagName={(block.headingLevel || 1) === 1 ? 'h1' : (block.headingLevel || 1) === 2 ? 'h2' : 'h3'}
                            value={block.content || ''}
                            fontSize={block.fontSize || block.styleMetadata?.fontSize}
                            fontFamily={block.fontFamily || block.styleMetadata?.fontFamily}
                            onChange={(val) => handleBlockContentChange(block.id, val)}
                            onFlushCommit={() => onFlushLocalSave?.()}
                            onEnterPress={(e, start, end, splitMd) => handleBlockEnterPress(block.id, start, end, splitMd)}
                            onBackspaceAtStart={() => handleBlockBackspaceAtStart(block.id)}
                            onPaste={(e) => handleSmartPaste(e, block.id)}
                            onPasteImage={(dataUrl, file) => openPastedImageModal(dataUrl, file, block.id)}
                            onChipClick={(math, isDisplay, rect) => {
                              setLatexDialogAnchorRect(rect || null);
                              setLatexDialogBlockId(block.id);
                              setLatexDialogInitialMath(math);
                              setLatexDialogOriginalMath(math);
                              setLatexDialogInitialDisplayMode(isDisplay);
                              setIsLatexDialogOpen(true);
                            }}
                            onSelectionChange={(start, end) =>
                              setBlockSelections((prev) => {
                                const existing = prev[block.id];
                                if (start === end && (!existing || existing.start === existing.end)) {
                                  return prev;
                                }
                                if (existing && existing.start === start && existing.end === end) {
                                  return prev;
                                }
                                return { ...prev, [block.id]: { start, end } };
                              })
                            }
                            onBlur={() => {
                              onFlushLocalSave?.();
                              setTimeout(() => {
                                const curActive = window.document.activeElement;
                                if (
                                  window.document.querySelector('[data-ruler-dragging="true"]') ||
                                  curActive?.id === `block-input-${block.id}` ||
                                  curActive?.closest(`#block-${block.id}`) ||
                                  curActive?.closest('#selection-floating-toolbar') ||
                                  curActive?.closest('.floating-formatting-toolbar') ||
                                  curActive?.closest('.block-management-toolbar') ||
                                  curActive?.closest('[data-preserve-editor-focus="true"]')
                                ) {
                                  return;
                                }
                                setFocusedBlockId((cur) => (cur === block.id ? null : cur));
                              }, 200);
                            }}
                            placeholder="Heading text..."
                            className={`w-full bg-transparent text-slate-900 dark:text-white font-extrabold focus:outline-none border-b focus:border-indigo-500/50 ${
                              isHorizontalRow ? 'flex-1 ' : ''
                            }${
                              (block.headingLevel || 1) === 1
                                ? 'text-2xl border-slate-200 dark:border-neutral-800 pb-2'
                                : (block.headingLevel || 1) === 2
                                ? 'text-xl border-transparent'
                                : 'text-lg text-slate-800 dark:text-neutral-200 border-transparent'
                            }`}
                            autoFocus
                          />
                        ) : (
                          <div
                            onClick={(e) => {
                              const target = e.target as HTMLElement;
                              if (
                                target.tagName === 'A' ||
                                target.tagName === 'BUTTON' ||
                                target.closest('a') ||
                                target.closest('button') ||
                                target.closest('.group\\/latex') ||
                                target.closest('.latex-floating-toolbox') ||
                                target.closest('.katex')
                              ) return;
                              e.stopPropagation();
                              focusNearestEditableTextNode(block.id, e.clientX, e.clientY, e.currentTarget as HTMLElement);
                            }}
                            style={{
                              fontSize: block.fontSize || block.styleMetadata?.fontSize,
                              fontFamily: block.fontFamily || block.styleMetadata?.fontFamily,
                            }}
                            className={`font-extrabold text-slate-900 dark:text-white cursor-pointer ${
                              isHorizontalRow ? 'flex-1 ' : ''
                            }${
                              (block.headingLevel || 1) === 1
                                ? 'text-2xl border-b border-slate-200 dark:border-neutral-800 pb-2'
                                : (block.headingLevel || 1) === 2
                                ? 'text-xl'
                                : 'text-lg text-slate-800 dark:text-neutral-200'
                            }`}
                          >
                            <FormattedContent
                              content={block.content || 'Untitled Heading'}
                              allDocs={allDocuments}
                              onSelectDocument={onSelectDocument}
                              onUpdateContent={(newVal) => onUpdateBlock(block.id, { content: newVal })}
                              disableStandaloneCenter={true}
                            />
                          </div>
                        )}
                      </div>
                    )}

                    {/* PARAGRAPH BLOCK */}
                    {block.type === 'paragraph' && (
                      <div
                        className={`space-y-1 cursor-text select-text ${isHorizontalRow ? 'flex-1 flex flex-col' : ''}`}
                        onClick={(e) => {
                          const target = e.target as HTMLElement;
                          if (
                            target.tagName === 'A' ||
                            target.tagName === 'BUTTON' ||
                            target.closest('a') ||
                            target.closest('button') ||
                            target.closest('.group\\/latex') ||
                            target.closest('.latex-floating-toolbox') ||
                            target.closest('.katex') ||
                            target.closest('table') ||
                            target.closest('.interactive-table-target')
                          ) return;
                          if (focusedBlockId === block.id && target.closest(`#block-input-${block.id}`)) {
                            return;
                          }
                          focusNearestEditableTextNode(block.id, e.clientX, e.clientY, e.currentTarget as HTMLElement);
                        }}
                      >
                        {(() => {
                          const isPureMarkdownTableBlock = isPureMarkdownTable(block.content || '');
                          const isChartPayloadBlock =
                            (block.content || '').includes('"type":') ||
                            (block.content || '').includes('```chart') ||
                            (block.content || '').includes("'''chart");
                          return (
                            focusedBlockId === block.id &&
                            !isPureMarkdownTableBlock &&
                            !isChartPayloadBlock
                          );
                        })() ? (
                          <ControlledContentEditable
                            key={block.id}
                            id={`block-input-${block.id}`}
                            tagName="div"
                            value={block.content || ''}
                            fontSize={block.fontSize || block.styleMetadata?.fontSize}
                            fontFamily={block.fontFamily || block.styleMetadata?.fontFamily}
                            onChange={(val) => handleBlockContentChange(block.id, val)}
                            onFlushCommit={() => onFlushLocalSave?.()}
                            onEnterPress={(e, start, end, splitMd) => handleBlockEnterPress(block.id, start, end, splitMd)}
                            onBackspaceAtStart={() => handleBlockBackspaceAtStart(block.id)}
                            onPaste={(e) => handleSmartPaste(e, block.id)}
                            onPasteImage={(dataUrl, file) => openPastedImageModal(dataUrl, file, block.id)}
                            onChipClick={(math, isDisplay, rect) => {
                              setLatexDialogAnchorRect(rect || null);
                              setLatexDialogBlockId(block.id);
                              setLatexDialogInitialMath(math);
                              setLatexDialogOriginalMath(math);
                              setLatexDialogInitialDisplayMode(isDisplay);
                              setIsLatexDialogOpen(true);
                            }}
                            onSelectionChange={(start, end) =>
                              setBlockSelections((prev) => {
                                const existing = prev[block.id];
                                if (start === end && (!existing || existing.start === existing.end)) {
                                  return prev;
                                }
                                if (existing && existing.start === start && existing.end === end) {
                                  return prev;
                                }
                                return { ...prev, [block.id]: { start, end } };
                              })
                            }
                            onBlur={(e?: any) => {
                              onFlushLocalSave?.();
                              const active = window.document.activeElement;
                              const related = e?.relatedTarget as HTMLElement | null;
                              if (
                                window.document.querySelector('[data-ruler-dragging="true"]') ||
                                active?.closest('#selection-floating-toolbar') ||
                                related?.closest('#selection-floating-toolbar') ||
                                active?.closest('.floating-formatting-toolbar') ||
                                related?.closest('.floating-formatting-toolbar') ||
                                active?.closest('.block-management-toolbar') ||
                                related?.closest('.block-management-toolbar') ||
                                active?.closest('[data-preserve-editor-focus="true"]') ||
                                related?.closest('[data-preserve-editor-focus="true"]')
                              ) {
                                return;
                              }
                              setTimeout(() => {
                                const curActive = window.document.activeElement;
                                if (
                                  window.document.querySelector('[data-ruler-dragging="true"]') ||
                                  curActive?.id === `block-input-${block.id}` ||
                                  curActive?.closest(`#block-${block.id}`) ||
                                  curActive?.closest('#selection-floating-toolbar') ||
                                  curActive?.closest('.floating-formatting-toolbar') ||
                                  curActive?.closest('.block-management-toolbar') ||
                                  curActive?.closest('[data-preserve-editor-focus="true"]')
                                ) {
                                  return;
                                }
                                setFocusedBlockId((cur) => (cur === block.id ? null : cur));
                              }, 250);
                            }}
                            placeholder="Type notes, equations ($E=mc^2$), [[link a jotting]], or paste AI chat here..."
                            className={`w-full bg-transparent text-sm text-slate-800 dark:text-neutral-200 focus:outline-none leading-relaxed min-h-[2.5rem] py-1 ${isHorizontalRow ? 'flex-1 ' : ''}[&_h1]:text-2xl [&_h1]:font-bold [&_h1]:text-slate-900 dark:[&_h1]:text-white [&_h1]:my-3 [&_h2]:text-xl [&_h2]:font-bold [&_h2]:text-slate-900 dark:[&_h2]:text-white [&_h2]:my-2.5 [&_h3]:text-[17px] [&_h3]:font-semibold [&_h3]:text-slate-900 dark:[&_h3]:text-white [&_h3]:mt-4 [&_h3]:mb-2 [&_h4]:text-base [&_h4]:font-semibold [&_h4]:text-slate-900 dark:[&_h4]:text-neutral-100 [&_h4]:my-2 [&_h5]:text-sm [&_h5]:font-semibold [&_h5]:text-slate-800 dark:[&_h5]:text-neutral-200 [&_h5]:my-1.5 [&_h6]:text-xs [&_h6]:font-semibold [&_h6]:text-slate-600 dark:[&_h6]:text-neutral-400 [&_h6]:tracking-wide [&_h6]:my-1`}
                            autoFocus
                          />
                        ) : (
                          <div
                            onClick={(e) => {
                              const target = e.target as HTMLElement;
                              if (
                                target.tagName === 'A' ||
                                target.tagName === 'BUTTON' ||
                                target.closest('a') ||
                                target.closest('button') ||
                                target.closest('.group\\/latex') ||
                                target.closest('.latex-floating-toolbox') ||
                                target.closest('.katex') ||
                                target.closest('table') ||
                                target.closest('.interactive-table-target')
                              ) return;
                              e.stopPropagation();
                              focusNearestEditableTextNode(block.id, e.clientX, e.clientY, e.currentTarget as HTMLElement);
                            }}
                            style={{
                              fontSize: block.fontSize || block.styleMetadata?.fontSize,
                              fontFamily: block.fontFamily || block.styleMetadata?.fontFamily,
                            }}
                            className={`min-h-[2.5rem] cursor-text select-text text-sm text-slate-800 dark:text-neutral-200 leading-relaxed py-1 ${isHorizontalRow ? 'flex-1' : ''}`}
                          >
                            {block.content && block.content.trim().length > 0 ? (
                              <FormattedContent
                                content={block.content}
                                allDocs={allDocuments}
                                onSelectDocument={onSelectDocument}
                                onUpdateContent={(newVal) => onUpdateBlock(block.id, { content: newVal })}
                              />
                            ) : (
                              <span className="text-slate-400 dark:text-neutral-500 italic text-sm select-none">
                                Click to type notes, equations ($E=mc^2$), tables, or citations...
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    )}

                    {/* IMAGE BLOCK IN EDIT MODE (Clean On-Screen Display) */}
                    {block.type === 'image' && (
                      <div
                        onClick={() => {
                          setFocusedBlockId(block.id);
                          openImageSettingsPanel(block.id);
                        }}
                        className="relative group/imgblock py-1 cursor-pointer"
                      >
                        {block.imageUrl ? (
                          <div
                            className={`relative transition-all ${
                              (block.imageWrap || 'none') === 'left'
                                ? 'float-left mr-4 mb-2'
                                : (block.imageWrap || 'none') === 'right'
                                ? 'float-right ml-4 mb-2'
                                : (block.imageWrap || 'none') === 'center'
                                ? 'mx-auto text-center'
                                : 'w-full'
                            }`}
                            style={{
                              maxWidth: block.imageWidth ? `${block.imageWidth}px` : '100%',
                            }}
                          >
                            <div className="relative rounded-2xl overflow-hidden border border-neutral-800 shadow-lg group">
                              <SmartImage
                                src={block.imageUrl}
                                alt={block.caption || 'Document Image'}
                                sourceUrl={block.sourceUrl}
                                sourceTitle={block.sourceTitle}
                                className="w-full h-auto object-cover rounded-2xl"
                              />

                              {/* Hover Quick Bar with Text Wrap Toggles & Drawer Button */}
                              <div className="absolute top-2 right-2 flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity bg-black/90 backdrop-blur-md p-1 rounded-xl border border-neutral-800 shadow-xl z-20">
                                {/* Text Wrap Toggles */}
                                <div className="flex items-center gap-0.5 bg-neutral-900 p-0.5 rounded-lg border border-neutral-800">
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      onUpdateBlock(block.id, { imageWrap: 'left' });
                                    }}
                                    className={`p-1 rounded cursor-pointer transition-all ${
                                      (block.imageWrap || 'none') === 'left'
                                        ? 'bg-indigo-600 text-white font-bold'
                                        : 'text-neutral-400 hover:text-white hover:bg-neutral-800'
                                    }`}
                                    title="Wrap Text Around Right (Float Left)"
                                  >
                                    <AlignLeft className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      onUpdateBlock(block.id, { imageWrap: 'center' });
                                    }}
                                    className={`p-1 rounded cursor-pointer transition-all ${
                                      (block.imageWrap || 'none') === 'center'
                                        ? 'bg-indigo-600 text-white font-bold'
                                        : 'text-neutral-400 hover:text-white hover:bg-neutral-800'
                                    }`}
                                    title="Centered (No Wrap)"
                                  >
                                    <AlignCenter className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      onUpdateBlock(block.id, { imageWrap: 'right' });
                                    }}
                                    className={`p-1 rounded cursor-pointer transition-all ${
                                      (block.imageWrap || 'none') === 'right'
                                        ? 'bg-indigo-600 text-white font-bold'
                                        : 'text-neutral-400 hover:text-white hover:bg-neutral-800'
                                    }`}
                                    title="Wrap Text Around Left (Float Right)"
                                  >
                                    <AlignRight className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      onUpdateBlock(block.id, { imageWrap: 'none' });
                                    }}
                                    className={`p-1 rounded cursor-pointer transition-all ${
                                      (block.imageWrap || 'none') === 'none'
                                        ? 'bg-indigo-600 text-white font-bold'
                                        : 'text-neutral-400 hover:text-white hover:bg-neutral-800'
                                    }`}
                                    title="Full Width Block"
                                  >
                                    <Maximize2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>

                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    openImageSettingsPanel(block.id);
                                  }}
                                  className="flex items-center gap-1 px-2 py-1 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold rounded-lg cursor-pointer transition-colors"
                                  title="Open Image Settings"
                                >
                                  <Settings className="w-3.5 h-3.5" />
                                  <span className="hidden sm:inline">Settings</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onRemoveBlock(block.id);
                                  }}
                                  className="p-1 hover:bg-rose-900/80 text-rose-400 hover:text-white rounded-lg cursor-pointer transition-colors"
                                  title="Delete Image Block"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>

                            {block.caption && (
                              <figcaption className="mt-1.5 text-xs text-neutral-400 text-center italic font-sans">
                                {block.caption}
                              </figcaption>
                            )}
                            <ImageSourceBadge
                              sourceUrl={block.sourceUrl}
                              sourceTitle={block.sourceTitle}
                              imageUrl={block.imageUrl}
                            />
                          </div>
                        ) : (
                          /* Clean Empty Placeholder Card */
                          <div
                            onClick={() => openImageSettingsPanel(block.id)}
                            className="w-full p-6 border-2 border-dashed border-neutral-800 hover:border-indigo-500/60 rounded-3xl bg-neutral-950/60 hover:bg-neutral-900/60 flex flex-col items-center justify-center gap-2.5 cursor-pointer transition-all group"
                          >
                            <div className="p-3 bg-neutral-900 group-hover:bg-indigo-950 rounded-2xl text-emerald-400 group-hover:text-indigo-300 border border-neutral-800 transition-colors">
                              <ImageIcon className="w-6 h-6" />
                            </div>
                            <div className="text-center space-y-1">
                              <p className="text-xs font-bold text-neutral-200">No Image Configured</p>
                              <p className="text-[11px] text-neutral-500">Click to open Image Settings & upload file or paste URL</p>
                            </div>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                openImageSettingsPanel(block.id);
                              }}
                              className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-xs font-bold cursor-pointer transition-colors flex items-center gap-1.5 shadow-md"
                            >
                              <Settings className="w-3.5 h-3.5" />
                              <span>Open Image Settings</span>
                            </button>
                          </div>
                        )}
                      </div>
                    )}

                    {/* CODE BLOCK */}
                    {block.type === 'code' && (
                      <CodeBlock
                        blockId={block.id}
                        initialCode={block.content || ''}
                        initialLanguage={(block.language as any) || ''}
                        initialExecutionResult={block.executionResult}
                        initialOutput={block.output}
                        readOnly={false}
                        autoFocus={focusedBlockId === block.id}
                        fillHeight={isHorizontalRow}
                        onCodeChange={(newCode) => onUpdateBlock(block.id, { content: newCode })}
                        onLanguageChange={(newLang) => onUpdateBlock(block.id, { language: newLang as any })}
                        onExecutionComplete={(result) =>
                          onUpdateBlock(block.id, {
                            executionResult: result,
                            output: result ? (result.stdout || result.stderr || '') : undefined,
                          })
                        }
                      />
                    )}

                    {/* LATEX BLOCK */}
                    {block.type === 'latex' && (() => {
                      const activeMath = block.content || 'E = mc^2';
                      const localPreview = trySolveEquationLocally(activeMath);
                      const blockSolution = latexBlockSolutions[block.id];
                      const isBlockSolving = Boolean(latexBlockSolvingIds[block.id]);

                      return (
                        <div className={`w-full p-4 bg-neutral-950/90 border border-neutral-800/90 rounded-2xl flex flex-col items-center justify-center gap-3 shadow-sm ${isHorizontalRow ? 'flex-1' : ''}`}>
                          <LatexObject
                            math={activeMath}
                            displayMode={true}
                            onUpdateFormula={(newMath) => onUpdateBlock(block.id, { content: newMath })}
                            onInsertSolutionBelow={(res) => insertLatexSolutionBlocks(block.id, res)}
                          />
                          {focusedBlockId === block.id && (
                            <div className="w-full space-y-2">
                              <div className="w-full flex flex-wrap items-center gap-2">
                                <input
                                  id={`block-input-${block.id}`}
                                  type="text"
                                  value={block.content || ''}
                                  onChange={(e) => onUpdateBlock(block.id, { content: e.target.value })}
                                  placeholder="Type natural math (e.g. x^2 - 5x + 6 = 0, sqrt(16), a/b) or LaTeX..."
                                  className="flex-1 min-w-[200px] bg-neutral-900 border border-neutral-800 rounded-lg px-3 py-1.5 text-xs font-mono text-indigo-300 focus:outline-none focus:border-indigo-500"
                                />
                                <button
                                  type="button"
                                  onClick={() => onUpdateBlock(block.id, { content: naturalMathToLatex(block.content || '') })}
                                  className="px-2.5 py-1.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-neutral-200 text-[11px] font-semibold cursor-pointer inline-flex items-center gap-1 border border-neutral-700 whitespace-nowrap shrink-0"
                                  title="Convert plain math (a/b, sqrt(x), <=, ->, Greek names) to clean LaTeX"
                                >
                                  <Wand2 className="w-3 h-3 text-indigo-400" />
                                  <span>Auto-Format</span>
                                </button>
                                <button
                                  type="button"
                                  disabled={isBlockSolving}
                                  onClick={() => handleSolveLatexBlock(block.id, activeMath)}
                                  className="px-2.5 py-1.5 rounded-lg bg-emerald-600/90 hover:bg-emerald-500 disabled:opacity-60 text-white text-[11px] font-semibold cursor-pointer inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                                  title="Solve equation step-by-step"
                                >
                                  <Calculator className="w-3 h-3" />
                                  <span>{isBlockSolving ? 'Solving...' : 'Solve'}</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    const container = e.currentTarget.closest(`#block-${block.id}`) || e.currentTarget.closest('.rounded-2xl');
                                    const r = (container || e.currentTarget).getBoundingClientRect();
                                    setLatexDialogAnchorRect({
                                      top: r.top,
                                      left: r.left,
                                      width: r.width,
                                      height: r.height,
                                      bottom: r.bottom,
                                      right: r.right,
                                    });
                                    setLatexDialogBlockId(block.id);
                                    setLatexDialogInitialMath(activeMath);
                                    setLatexDialogOriginalMath(activeMath);
                                    setLatexDialogInitialDisplayMode(true);
                                    setIsLatexDialogOpen(true);
                                  }}
                                  className="px-2.5 py-1.5 rounded-lg bg-indigo-600/80 hover:bg-indigo-500 text-white text-[11px] font-semibold cursor-pointer whitespace-nowrap shrink-0"
                                >
                                  Equation Editor
                                </button>
                              </div>

                              {localPreview && !blockSolution && (
                                <div className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg bg-emerald-950/30 border border-emerald-500/25 text-[11px]">
                                  <span className="text-emerald-300 font-medium truncate">
                                    Instant Result: <span className="font-mono font-bold text-white">{localPreview.solution}</span>
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => setLatexBlockSolutions((prev) => ({ ...prev, [block.id]: localPreview }))}
                                    className="text-emerald-300 hover:text-emerald-200 font-semibold underline cursor-pointer whitespace-nowrap shrink-0"
                                  >
                                    Show Steps
                                  </button>
                                </div>
                              )}

                              {blockSolution && (
                                <div className="rounded-xl border border-emerald-500/30 bg-emerald-950/20 p-3 space-y-2">
                                  <div className="flex items-center justify-between gap-2">
                                    <div className="text-[11px] font-semibold text-emerald-300">
                                      {blockSolution.summary}
                                    </div>
                                    <div className="flex items-center gap-1.5 shrink-0">
                                      <button
                                        type="button"
                                        onClick={() => insertLatexSolutionBlocks(block.id, blockSolution)}
                                        className="px-2 py-1 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white text-[10px] font-semibold cursor-pointer inline-flex items-center gap-1 whitespace-nowrap"
                                      >
                                        <ArrowDownToLine className="w-3 h-3" />
                                        <span>Insert Below</span>
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setLatexBlockSolutions((prev) => {
                                            const copy = { ...prev };
                                            delete copy[block.id];
                                            return copy;
                                          })
                                        }
                                        className="p-1 rounded text-neutral-400 hover:text-white cursor-pointer"
                                        title="Dismiss solver output"
                                      >
                                        <X className="w-3.5 h-3.5" />
                                      </button>
                                    </div>
                                  </div>
                                  <div className="text-xs font-mono font-bold text-white bg-black/50 border border-neutral-800 rounded-lg px-2.5 py-1.5">
                                    {blockSolution.solution}
                                  </div>
                                  <ol className="space-y-1">
                                    {blockSolution.steps.map((st, idx) => (
                                      <li key={idx} className="text-[11px] text-neutral-300 leading-relaxed">
                                        <span className="font-semibold text-emerald-400">{idx + 1}. {st.title}:</span>{' '}
                                        {st.explanation}
                                        {st.latex && (
                                          <span className="ml-1.5 font-mono text-indigo-300">{st.latex}</span>
                                        )}
                                      </li>
                                    ))}
                                  </ol>
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })()}

                    {/* QUOTE BLOCK */}
                    {block.type === 'quote' && (
                      <QuoteBlock
                        block={block}
                        isFocused={focusedBlockId === block.id}
                        fillHeight={isHorizontalRow}
                        allDocs={allDocuments}
                        onSelectDocument={onSelectDocument}
                        onUpdateBlock={(updated) => onUpdateBlock(block.id, updated)}
                        onFocus={() => setFocusedBlockId(block.id)}
                        onBlur={() => {
                          setTimeout(() => {
                            const curActive = window.document.activeElement;
                            if (
                              window.document.querySelector('[data-ruler-dragging="true"]') ||
                              curActive?.closest(`#block-${block.id}`) ||
                              curActive?.closest('#selection-floating-toolbar') ||
                              curActive?.closest('.floating-formatting-toolbar') ||
                              curActive?.closest('.block-management-toolbar') ||
                              curActive?.closest('[data-preserve-editor-focus="true"]')
                            ) {
                              return;
                            }
                            setFocusedBlockId((cur) => (cur === block.id ? null : cur));
                          }, 200);
                        }}
                        onTransformType={(newType, extra) => handleTransformBlock(block.id, newType, extra)}
                      />
                    )}

                    {/* COLLAPSIBLE QUESTION BLOCK */}
                    {block.type === 'question' && (
                      <QuestionBlock
                        block={block}
                        isFocused={focusedBlockId === block.id}
                        fillHeight={isHorizontalRow}
                        allDocs={allDocuments}
                        currentDocId={document.id}
                        onSelectDocument={onSelectDocument}
                        onCreateAndLinkDocument={(title) => onCreateLinkedDocument?.(title, document.id)}
                        onUpdateBlock={(updated) => onUpdateBlock(block.id, updated)}
                        onPasteImage={(dataUrl, file) => openPastedImageModal(dataUrl, file, block.id)}
                        onFocus={() => setFocusedBlockId(block.id)}
                        onBlur={() => {
                          setTimeout(() => {
                            const curActive = window.document.activeElement;
                            if (
                              window.document.querySelector('[data-ruler-dragging="true"]') ||
                              curActive?.closest(`#block-${block.id}`) ||
                              curActive?.closest('[data-preserve-editor-focus="true"]')
                            ) {
                              return;
                            }
                            setFocusedBlockId((cur) => (cur === block.id ? null : cur));
                          }, 200);
                        }}
                      />
                    )}

                    {/* INTERACTIVE HTML/CSS/JS BLOCK */}
                    {block.type === 'interactive' && (
                      <InteractiveBlock
                        block={block}
                        isFocused={focusedBlockId === block.id}
                        fillHeight={isHorizontalRow}
                        onUpdateBlock={(updated) => onUpdateBlock(block.id, updated)}
                        onFocus={() => setFocusedBlockId(block.id)}
                      />
                    )}

                    {/* CALLOUT BLOCK */}
                    {block.type === 'callout' && (() => {
                      const cType = block.calloutType || 'note';
                      const isTip = cType === 'tip';
                      const isWarn = cType === 'warning';
                      const isInfo = cType === 'info';

                      const calloutStyle = isTip
                        ? 'border-emerald-500/40 bg-emerald-50/80 dark:bg-emerald-950/20 text-emerald-900 dark:text-emerald-200'
                        : isWarn
                        ? 'border-amber-500/40 bg-amber-50/80 dark:bg-amber-950/20 text-amber-900 dark:text-amber-200'
                        : isInfo
                        ? 'border-sky-500/40 bg-sky-50/80 dark:bg-sky-950/20 text-sky-900 dark:text-sky-200'
                        : 'border-indigo-500/40 bg-indigo-50/80 dark:bg-indigo-950/20 text-indigo-900 dark:text-indigo-200';

                      return (
                        <div className={`w-full p-4 rounded-2xl border shadow-sm transition-all space-y-3 ${calloutStyle} ${isHorizontalRow ? 'flex-1 flex flex-col' : ''}`}>
                          <div className="flex items-center justify-between gap-2 flex-wrap border-b border-white/10 pb-2">
                            <div className="flex items-center gap-2 font-bold text-xs uppercase tracking-wider">
                              <AlertCircle className="w-4 h-4" />
                              <span>{cType} Box</span>
                            </div>

                            <div className="flex items-center gap-1 flex-wrap bg-black/40 p-0.5 rounded-lg border border-white/10">
                              {[
                                { id: 'note', label: 'Note' },
                                { id: 'tip', label: 'Tip' },
                                { id: 'warning', label: 'Warn' },
                                { id: 'info', label: 'Info' },
                                { id: 'success', label: 'Check' },
                                { id: 'question', label: 'Help' },
                                { id: 'danger', label: 'Danger' },
                                { id: 'example', label: 'Example' },
                                { id: 'quote', label: 'Quote' },
                              ].map((ct) => (
                                <button
                                  key={ct.id}
                                  onClick={() => onUpdateBlock(block.id, { calloutType: ct.id as any })}
                                  className={`px-2 py-0.5 text-[10px] font-bold rounded cursor-pointer transition-colors ${
                                    (block.calloutType || 'note') === ct.id
                                      ? 'bg-white text-black font-extrabold shadow-xs'
                                      : 'text-neutral-400 hover:text-white'
                                  }`}
                                >
                                  {ct.label}
                                </button>
                              ))}
                            </div>
                          </div>

                          {focusedBlockId === block.id ? (
                            <textarea
                              id={`block-input-${block.id}`}
                              value={block.content}
                              onChange={(e) => handleBlockContentChange(block.id, e.target.value)}
                              onPaste={(e) => handleSmartPaste(e, block.id)}
                              onSelect={(e) => {
                                const target = e.target as HTMLTextAreaElement | null;
                                setBlockSelections((prev) => ({
                                  ...prev,
                                  [block.id]: { start: target?.selectionStart || 0, end: target?.selectionEnd || 0 },
                                }));
                              }}
                              onBlur={() => {
                                setTimeout(() => {
                                  const curActive = window.document.activeElement;
                                  if (
                                    window.document.querySelector('[data-ruler-dragging="true"]') ||
                                    curActive?.id === `block-input-${block.id}` ||
                                    curActive?.closest(`#block-${block.id}`) ||
                                    curActive?.closest('#selection-floating-toolbar') ||
                                    curActive?.closest('.floating-formatting-toolbar') ||
                                    curActive?.closest('.block-management-toolbar') ||
                                    curActive?.closest('[data-preserve-editor-focus="true"]')
                                  ) {
                                    return;
                                  }
                                  setFocusedBlockId((cur) => (cur === block.id ? null : cur));
                                }, 200);
                              }}
                              placeholder="Type callout message..."
                              rows={Math.max(2, (block.content || '').split('\n').length)}
                              className={`w-full bg-transparent text-xs text-white placeholder-neutral-400 focus:outline-none resize-none font-sans leading-relaxed p-0 border-0 ${isHorizontalRow ? 'flex-1' : ''}`}
                            />
                          ) : (
                            <div
                              onClick={(e) => {
                                const target = e.target as HTMLElement;
                                if (
                                  target.tagName === 'A' ||
                                  target.tagName === 'BUTTON' ||
                                  target.closest('a') ||
                                  target.closest('button') ||
                                  target.closest('.group\\/latex') ||
                                  target.closest('.latex-floating-toolbox') ||
                                  target.closest('.katex')
                                ) return;
                                e.stopPropagation();
                                focusNearestEditableTextNode(block.id, e.clientX, e.clientY, e.currentTarget as HTMLElement);
                              }}
                              className={`min-h-[2.5rem] cursor-pointer text-xs text-white leading-relaxed py-1 ${isHorizontalRow ? 'flex-1' : ''}`}
                            >
                              {block.content && block.content.trim().length > 0 ? (
                                <FormattedContent
                                  content={block.content}
                                  allDocs={allDocuments}
                                  onSelectDocument={onSelectDocument}
                                  onUpdateContent={(newVal) => onUpdateBlock(block.id, { content: newVal })}
                                />
                              ) : (
                                <span className="text-neutral-400 italic select-none">
                                  Type callout message here...
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })()}

                    {/* TABLE BLOCK */}
                    {block.type === 'table' && (
                      <div
                        onClick={() => {
                          if (focusedBlockId !== block.id) {
                            setFocusedBlockId(block.id);
                          }
                        }}
                        onFocus={() => {
                          if (focusedBlockId !== block.id) {
                            setTimeout(() => {
                              setFocusedBlockId(block.id);
                            }, 0);
                          }
                        }}
                        className={`w-full ${isHorizontalRow ? 'flex-1 flex flex-col' : ''}`}
                      >
                        <TableBlock
                          content={block.content}
                          tableData={block.tableData}
                          isFocused={focusedBlockId === block.id}
                          fillHeight={isHorizontalRow}
                          allDocs={allDocuments}
                          onSelectDocument={onSelectDocument}
                          onChange={({ content, tableData }) => {
                            onUpdateBlock(block.id, { content, tableData });
                          }}
                        />
                      </div>
                    )}

                    {/* TODO BLOCK */}
                    {block.type === 'todo' && (
                      <div className={`flex items-start gap-2.5 text-sm text-slate-800 dark:text-neutral-200 py-0.5 ${isHorizontalRow ? 'flex-1' : ''}`}>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onUpdateBlock(block.id, { checked: !block.checked });
                          }}
                          className="mt-0.5 shrink-0 cursor-pointer"
                        >
                          <CheckSquare className={`w-4 h-4 ${block.checked ? 'text-emerald-500' : 'text-neutral-500'}`} />
                        </button>
                        <input
                          id={`block-input-${block.id}`}
                          type="text"
                          value={block.content || ''}
                          onFocus={() => setFocusedBlockId(block.id)}
                          onChange={(e) => onUpdateBlock(block.id, { content: e.target.value })}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' && !e.shiftKey && !e.metaKey && !e.ctrlKey) {
                              e.preventDefault();
                              e.stopPropagation();
                              const currentVal = block.content || '';
                              if (!currentVal.trim()) {
                                handleTransformBlock(block.id, 'paragraph', { content: '' });
                                setFocusedBlockId(block.id);
                                return;
                              }
                              const inputEl = e.currentTarget;
                              const start = inputEl.selectionStart ?? currentVal.length;
                              const end = inputEl.selectionEnd ?? currentVal.length;
                              const before = currentVal.slice(0, start);
                              const after = currentVal.slice(end);
                              if (before !== currentVal) {
                                onUpdateBlock(block.id, { content: before });
                              }
                              const newTodoId = `b-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;
                              const newTodoBlock: ContentBlock = {
                                id: newTodoId,
                                type: 'todo',
                                content: after,
                                checked: false,
                              };
                              if (onInsertBlocks) {
                                onInsertBlocks([newTodoBlock], block.id, { replaceIfEmpty: false });
                              } else {
                                onAddBlock('todo');
                              }
                              setFocusedBlockId(newTodoId);
                              setTimeout(() => {
                                const nextInput = window.document.getElementById(`block-input-${newTodoId}`) as HTMLInputElement | null;
                                if (nextInput) {
                                  nextInput.focus();
                                  nextInput.setSelectionRange(0, 0);
                                }
                              }, 20);
                              return;
                            }
                            if (e.key === 'Backspace' && !e.shiftKey && !e.metaKey && !e.ctrlKey) {
                              const inputEl = e.currentTarget;
                              const atStart = inputEl.selectionStart === 0 && inputEl.selectionEnd === 0;
                              if (atStart && !(block.content || '').trim()) {
                                e.preventDefault();
                                e.stopPropagation();
                                handleBlockBackspaceAtStart(block.id);
                              }
                            }
                          }}
                          placeholder="To-do item..."
                          className={`w-full bg-transparent text-sm focus:outline-none ${block.checked ? 'line-through text-neutral-500' : 'text-slate-800 dark:text-neutral-200'}`}
                        />
                      </div>
                    )}

                    {/* CAPSULE BLOCK */}
                    {block.type === 'capsule' && (
                      <div className={`bg-[#0e0f14] border border-neutral-800 rounded-2xl p-4 space-y-2.5 shadow-md ${isHorizontalRow ? 'flex-1 flex flex-col justify-between' : ''}`}>
                        <div className="flex items-center justify-between gap-3">
                          <div className="min-w-0">
                            <div className="text-sm font-bold text-white font-mono truncate">
                              {block.capsuleName || 'Linked Notebook'}
                            </div>
                            {block.capsuleNotes && (
                              <p className="text-xs text-neutral-400 mt-0.5 leading-relaxed">{block.capsuleNotes}</p>
                            )}
                          </div>
                          {block.capsuleUrl && (
                            <a
                              href={block.capsuleUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold flex items-center gap-1.5 shrink-0"
                            >
                              <span>{block.capsuleButtonText || 'Open'}</span>
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          )}
                        </div>
                      </div>
                    )}

                    {/* PAGE BREAK BLOCK */}
                    {block.type === 'pagebreak' && (
                      <div className="my-2 py-3 px-4 bg-amber-950/20 dark:bg-amber-950/30 border-2 border-dashed border-amber-500/60 rounded-xl flex items-center justify-between text-xs font-mono text-amber-500 dark:text-amber-400 select-none print:m-0 print:p-0 print:border-none print:h-0 page-break-after-always">
                        <div className="flex items-center gap-2 font-bold">
                          <Scissors className="w-4 h-4 text-amber-500 dark:text-amber-400" />
                          <span className="uppercase tracking-widest text-[11px]">--- Page Break Boundary (Printer PDF Cut) ---</span>
                        </div>
                        <span className="text-[10px] text-neutral-500 bg-black/60 border border-neutral-800 px-2 py-0.5 rounded-md">
                          page-break-after: always
                        </span>
                      </div>
                    )}

                    {/* MERMAID & FREEHAND DIAGRAM BLOCK */}
                    {block.type === 'diagram' && (
                      <Suspense fallback={<div className="h-32 flex items-center justify-center text-xs text-neutral-400">Loading diagram...</div>}>
                        <MermaidAndFreehandDiagram
                          diagramCode={block.diagramCode || block.content}
                          diagramType={block.diagramType || 'mermaid'}
                          freehandData={block.freehandData}
                          onChange={(updates) => onUpdateBlock(block.id, updates)}
                        />
                      </Suspense>
                    )}

                    {/* LIVE AUDIO VOICE TRANSCRIBER BLOCK */}
                    {block.type === 'audio' && (
                      <VoiceTranscriberBlock
                        block={block}
                        documentTitle={document.title}
                        onUpdateBlock={(updates) => onUpdateBlock(block.id, updates)}
                        onInsertBlocks={(newBlocks, afterId) =>
                          onInsertBlocks(newBlocks, afterId || block.id)
                        }
                      />
                    )}

                    {/* INTERACTIVE DIGITAL LOGIC CIRCUIT SIMULATOR BLOCK */}
                    {block.type === 'circuit' && (
                      <CircuitSimulatorBlock
                        block={block}
                        onUpdateBlock={(updates) => onUpdateBlock(block.id, updates)}
                      />
                    )}

                    {/* 3D CAD MODEL VIEWPORT BLOCK */}
                    {block.type === 'cad3d' && (
                      <Cad3dViewportBlock
                        block={block}
                        onUpdateBlock={(updates) => onUpdateBlock(block.id, updates)}
                      />
                    )}

                    {/* PDF ANNOTATION LAYER BLOCK */}
                    {block.type === 'pdfAnnotation' && (
                      <PdfAnnotationBlock
                        block={block}
                        attachments={attachments}
                        onUpdateBlock={(updates) => onUpdateBlock(block.id, updates)}
                        onOpenAttachment={onOpenReferenceAttachment}
                        onInsertQuoteBlock={(quoteBlock) => onInsertBlocks([quoteBlock], block.id)}
                      />
                    )}

                    {/* ANKI SM-2 SPACED REPETITION DECK BLOCK */}
                    {block.type === 'spacedRepetition' && (() => {
                      const dueCount = flashcards.filter((c) => isCardDueNow(c)).length;
                      const avgMastery =
                        flashcards.length > 0
                          ? Math.round(
                              flashcards.reduce((acc, c) => acc + (c.masteryScore ?? 0), 0) / flashcards.length
                            )
                          : 0;
                      return (
                        <div className="rounded-2xl border border-indigo-200 dark:border-indigo-500/35 bg-indigo-50/70 dark:bg-indigo-950/20 p-4 flex flex-wrap items-center justify-between gap-3">
                          <div className="flex items-center gap-3 min-w-0 flex-1">
                            <div className="w-9 h-9 rounded-xl bg-indigo-600 text-white flex items-center justify-center shrink-0 shadow-sm">
                              <Brain className="w-4.5 h-4.5" />
                            </div>
                            <div className="min-w-0 flex-1">
                              <input
                                type="text"
                                value={block.spacedRepetitionData?.deckTitle ?? 'SM-2 Spaced Repetition Deck'}
                                onChange={(e) =>
                                  onUpdateBlock(block.id, {
                                    spacedRepetitionData: {
                                      ...block.spacedRepetitionData,
                                      deckTitle: e.target.value,
                                    },
                                  })
                                }
                                className="w-full bg-transparent text-sm font-semibold text-slate-900 dark:text-white focus:outline-none"
                              />
                              <div className="text-xs font-mono text-slate-600 dark:text-neutral-300 flex items-center gap-2 mt-0.5">
                                <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-semibold">
                                  <Clock className="w-3 h-3" /> {dueCount} due now
                                </span>
                                <span>·</span>
                                <span>{flashcards.length} total</span>
                                <span>·</span>
                                <span>{avgMastery}% mastery</span>
                              </div>
                            </div>
                          </div>

                          {onOpenFlashcards && (
                            <button
                              type="button"
                              onClick={onOpenFlashcards}
                              className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shadow-sm"
                            >
                              Launch SM-2 Review
                            </button>
                          )}
                        </div>
                      );
                    })()}
                        </div>
                      </VirtualBlockItem>
                    </motion.div>
                  );
                };

                const firstAnchor = group.items[0].block;
                const lastAnchor = group.items[group.items.length - 1].block;

                return (
                  <div
                    key={group.rowKey}
                    className={`w-full ${isHorizontalRow && rowHasMenuOpen ? 'relative z-30' : isHorizontalRow ? 'relative z-0' : ''}`}
                  >
                    {renderFloatingInsertBar(firstIndex - 1)}

                    <div
                      className={isHorizontalRow ? 'w-full flex flex-col md:flex-row items-stretch gap-3' : 'w-full'}
                      style={
                        isHorizontalRow && standaloneLayout?.smallLeftOffset
                          ? { paddingLeft: `${Math.round(standaloneLayout.smallLeftOffset)}px` }
                          : undefined
                      }
                    >
                      {isHorizontalRow &&
                        !isMultiBlockRow &&
                        standaloneLayout?.hasLeftSlot &&
                        renderSideAddSlot({
                          rowKey: group.rowKey,
                          anchorBlock: firstAnchor,
                          side: 'left',
                          approxSlotWidth: standaloneLayout.leftSpacePx - ROW_GAP_PX,
                          fixedWidthPx:
                            standaloneLayout.hasRightSlot || Boolean(firstAnchor.blockWidthPx && firstAnchor.blockWidthPx > 0)
                              ? standaloneLayout.leftSpacePx - ROW_GAP_PX
                              : Math.max(MIN_SIDE_SLOT_PX, standaloneLayout.leftSpacePx - ROW_GAP_PX),
                          slotContext: {
                            occupiedWidth: standaloneLayout.occupiedWidth,
                            leftSpacePx: standaloneLayout.leftSpacePx,
                            rightSpacePx: standaloneLayout.rightSpacePx,
                            isAlreadyMultiRow: false,
                          },
                        })}

                      {group.items.map(({ block, index }) => renderEditBlockColumn(block, index))}

                      {isHorizontalRow &&
                        !isMultiBlockRow &&
                        standaloneLayout?.hasRightSlot &&
                        renderSideAddSlot({
                          rowKey: group.rowKey,
                          anchorBlock: firstAnchor,
                          side: 'right',
                          approxSlotWidth: standaloneLayout.rightSpacePx - ROW_GAP_PX,
                          fixedWidthPx:
                            standaloneLayout.hasLeftSlot || Boolean(firstAnchor.blockWidthPx && firstAnchor.blockWidthPx > 0)
                              ? standaloneLayout.rightSpacePx - ROW_GAP_PX
                              : undefined,
                          slotContext: {
                            occupiedWidth: standaloneLayout.occupiedWidth,
                            leftSpacePx: standaloneLayout.leftSpacePx,
                            rightSpacePx: standaloneLayout.rightSpacePx,
                            isAlreadyMultiRow: false,
                          },
                        })}

                      {isHorizontalRow &&
                        isMultiBlockRow &&
                        multiTrailingSpacePx >= MIN_SIDE_SLOT_PX &&
                        renderSideAddSlot({
                          rowKey: group.rowKey,
                          anchorBlock: lastAnchor,
                          side: 'right',
                          approxSlotWidth: multiTrailingSpacePx,
                          slotContext: {
                            occupiedWidth: lastAnchor.blockWidthPx || effectiveContentWidth,
                            leftSpacePx: 0,
                            rightSpacePx: multiTrailingSpacePx,
                            isAlreadyMultiRow: true,
                          },
                        })}
                    </div>
                    {shouldPlaceHeadingBelowCover && groupIdx === 0 && (
                      <div style={{ marginTop: `${canvasStyle.blockGapPx}px` }}>
                        {renderEditModularHeadingBlock()}
                      </div>
                    )}
                  </div>
                );
              })}
            </AnimatePresence>

            {/* Final Floating '+' Bar */}
            {renderFloatingInsertBar(document.blocks.length - 1)}

            {/* Bottom Add Block Toolbar & Accessible Single-Click Drop Zone */}
            <div className="w-full mt-6 mb-12 flex flex-col items-center justify-center gap-3">
              <div className="flex items-center gap-2 flex-wrap justify-center">
                <button
                  type="button"
                  onClick={() => handleAddNewBlock('paragraph')}
                  className="flex items-center gap-2 px-3.5 py-1.5 bg-slate-100 dark:bg-neutral-900 hover:bg-slate-900 dark:hover:bg-white text-slate-700 dark:text-neutral-200 hover:text-white dark:hover:text-black rounded-xl text-xs font-semibold border border-slate-200 dark:border-neutral-800 transition-all cursor-pointer group shadow-sm"
                >
                  <Plus className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 group-hover:text-white dark:group-hover:text-black" />
                  <span>Paragraph</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleAddNewBlock('heading')}
                  className="flex items-center gap-2 px-3.5 py-1.5 bg-slate-100 dark:bg-neutral-900 hover:bg-slate-900 dark:hover:bg-white text-slate-700 dark:text-neutral-200 hover:text-white dark:hover:text-black rounded-xl text-xs font-semibold border border-slate-200 dark:border-neutral-800 transition-all cursor-pointer group shadow-sm"
                >
                  <Heading1 className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 group-hover:text-white dark:group-hover:text-black" />
                  <span>Heading</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleAddNewBlock('latex')}
                  className="flex items-center gap-2 px-3.5 py-1.5 bg-slate-100 dark:bg-neutral-900 hover:bg-slate-900 dark:hover:bg-white text-slate-700 dark:text-neutral-200 hover:text-white dark:hover:text-black rounded-xl text-xs font-semibold border border-slate-200 dark:border-neutral-800 transition-all cursor-pointer group shadow-sm"
                >
                  <Sigma className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 group-hover:text-white dark:group-hover:text-black" />
                  <span>LaTeX</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleAddNewBlock('code')}
                  className="flex items-center gap-2 px-3.5 py-1.5 bg-slate-100 dark:bg-neutral-900 hover:bg-slate-900 dark:hover:bg-white text-slate-700 dark:text-neutral-200 hover:text-white dark:hover:text-black rounded-xl text-xs font-semibold border border-slate-200 dark:border-neutral-800 transition-all cursor-pointer group shadow-sm"
                >
                  <Code className="w-3.5 h-3.5 text-cyan-600 dark:text-cyan-400 group-hover:text-white dark:group-hover:text-black" />
                  <span>Code</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleAddNewBlock('table')}
                  className="flex items-center gap-2 px-3.5 py-1.5 bg-slate-100 dark:bg-neutral-900 hover:bg-slate-900 dark:hover:bg-white text-slate-700 dark:text-neutral-200 hover:text-white dark:hover:text-black rounded-xl text-xs font-semibold border border-slate-200 dark:border-neutral-800 transition-all cursor-pointer group shadow-sm"
                >
                  <TableIcon className="w-3.5 h-3.5 text-purple-600 dark:text-purple-400 group-hover:text-white dark:group-hover:text-black" />
                  <span>Table</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleAddNewBlock('interactive')}
                  className="flex items-center gap-2 px-3.5 py-1.5 bg-slate-100 dark:bg-neutral-900 hover:bg-slate-900 dark:hover:bg-white text-slate-700 dark:text-neutral-200 hover:text-white dark:hover:text-black rounded-xl text-xs font-semibold border border-slate-200 dark:border-neutral-800 transition-all cursor-pointer group shadow-sm"
                >
                  <AppWindow className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400 group-hover:text-white dark:group-hover:text-black" />
                  <span>Preview Block</span>
                </button>
              </div>

              <div
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  handleAddNewBlock('paragraph');
                }}
                className="w-full py-4 border border-dashed border-slate-300 dark:border-neutral-800 hover:border-slate-400 dark:hover:border-neutral-600 hover:bg-slate-50 dark:hover:bg-neutral-900/40 rounded-2xl flex items-center justify-center text-xs text-slate-500 dark:text-neutral-400 hover:text-slate-700 dark:hover:text-neutral-200 transition-all cursor-pointer select-none"
                title="Single click to add a new paragraph block"
              >
                <span className="flex items-center gap-1.5">
                  <Plus className="w-3.5 h-3.5 text-slate-400 dark:text-neutral-400" /> Click anywhere here or press Enter inside any block to add new blocks
                </span>
              </div>
            </div>
            </div>
          )}
        </div>
      </div>
      {!onOpenImageSettings && activeImageDrawerBlockId && (() => {
        const drawerBlock = document.blocks.find((b) => b.id === activeImageDrawerBlockId);
        if (!drawerBlock) return null;
        return (
          <aside className="w-[320px] lg:w-[372px] shrink-0 h-full p-3 flex flex-col z-20">
            <Suspense fallback={null}>
              <ImageSettingsPanel
                block={drawerBlock}
                onUpdateBlock={onUpdateBlock}
                onDeleteBlock={onRemoveBlock}
                onClose={closeImageSettingsPanel}
              />
            </Suspense>
          </aside>
        );
      })()}
      </div>
    </div>
  )}

      {/* Banner Customizer Modal */}
      {isBannerModalOpen && (
        <Suspense fallback={null}>
          <BannerCustomizerModal
            isOpen={isBannerModalOpen}
            onClose={() => setIsBannerModalOpen(false)}
            documentTitle={document.title}
            bannerBlock={editingBannerBlock || document.blocks.find((b) => b.type === 'banner')}
            onSaveBanner={handleSaveBanner}
          />
        </Suspense>
      )}

      {/* CAPSULE SETTINGS RIGHT SIDEBAR DRAWER */}
      {(() => {
        if (!activeCapsuleDrawerBlockId) return null;
        const capsuleBlock = document.blocks.find((b) => b.id === activeCapsuleDrawerBlockId);
        if (!capsuleBlock) return null;

        return (
          <div className="fixed inset-y-0 right-0 w-96 max-w-full bg-black border-l border-neutral-800 shadow-2xl z-50 flex flex-col p-5 animate-in slide-in-from-right duration-200 text-white">
            {/* Drawer Header */}
            <div className="flex items-center justify-between pb-4 border-b border-neutral-800 mb-4">
              <div className="flex items-center gap-2">
                <Settings className="w-5 h-5 text-indigo-400" />
                <div>
                  <h3 className="font-bold text-sm text-white">Capsule & Button Settings</h3>
                  <p className="text-[10px] text-neutral-400">Configure external link, platform, and progress bar</p>
                </div>
              </div>
              <button
                onClick={() => setActiveCapsuleDrawerBlockId(null)}
                className="p-1.5 hover:bg-neutral-800 rounded-lg text-neutral-400 hover:text-white cursor-pointer transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Form Inputs Container */}
            <div className="flex-1 overflow-y-auto space-y-4 custom-scrollbar pr-1">
              {/* 1. File Name / Identifier */}
              <div className="space-y-1.5">
                <label className="text-[11px] font-bold text-neutral-300 uppercase tracking-wider block">
                  File Name / Identifier
                </label>
                <input
                  type="text"
                  value={capsuleBlock.capsuleName || ''}
                  onChange={(e) => onUpdateBlock(capsuleBlock.id, { capsuleName: e.target.value })}
                  placeholder="e.g. model_training_pipeline.ipynb"
                  className="w-full bg-neutral-900 border border-neutral-800 rounded-xl px-3 py-2 text-xs text-white font-mono focus:outline-none focus:border-indigo-500"
                />
              </div>

              {/* 2. Platform App Select */}
              <div className="space-y-1.5">
                <label className="text-[11px] font-bold text-neutral-300 uppercase tracking-wider block">
                  Platform App / Icon
                </label>
                <select
                  value={capsuleBlock.capsulePlatform || 'colab'}
                  onChange={(e) => onUpdateBlock(capsuleBlock.id, { capsulePlatform: e.target.value as any })}
                  className="w-full bg-neutral-900 border border-neutral-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-indigo-500 cursor-pointer"
                >
                  <option value="colab">Google Colab</option>
                  <option value="jupyter">Jupyter Notebook</option>
                  <option value="github">GitHub Repository</option>
                  <option value="huggingface">HuggingFace Model / Space</option>
                  <option value="kaggle">Kaggle Notebook</option>
                  <option value="custom">Custom Web Link</option>
                </select>
              </div>

              {/* 3. Target Link URL */}
              <div className="space-y-1.5">
                <label className="text-[11px] font-bold text-neutral-300 uppercase tracking-wider block">
                  Target Link URL
                </label>
                <input
                  type="text"
                  value={capsuleBlock.capsuleUrl || ''}
                  onChange={(e) => onUpdateBlock(capsuleBlock.id, { capsuleUrl: e.target.value })}
                  placeholder="https://colab.research.google.com/..."
                  className="w-full bg-neutral-900 border border-neutral-800 rounded-xl px-3 py-2 text-xs text-white font-mono focus:outline-none focus:border-indigo-500"
                />
              </div>

              {/* 4. Custom Action Button Text */}
              <div className="space-y-1.5">
                <label className="text-[11px] font-bold text-neutral-300 uppercase tracking-wider block">
                  Custom Button Label
                </label>
                <input
                  type="text"
                  value={capsuleBlock.capsuleButtonText || ''}
                  onChange={(e) => onUpdateBlock(capsuleBlock.id, { capsuleButtonText: e.target.value })}
                  placeholder="Open in Google Colab"
                  className="w-full bg-neutral-900 border border-neutral-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-indigo-500"
                />
              </div>

              {/* 5. Notes & Description */}
              <div className="space-y-1.5">
                <label className="text-[11px] font-bold text-neutral-300 uppercase tracking-wider block">
                  About / Notes
                </label>
                <textarea
                  value={capsuleBlock.capsuleNotes || ''}
                  onChange={(e) => onUpdateBlock(capsuleBlock.id, { capsuleNotes: e.target.value })}
                  placeholder="Add notes or overview describing this file..."
                  rows={3}
                  className="w-full bg-neutral-900 border border-neutral-800 rounded-xl p-3 text-xs text-neutral-200 focus:outline-none focus:border-indigo-500 leading-relaxed"
                />
              </div>

              {/* 6. Progress Bar Settings */}
              <div className="space-y-3 bg-neutral-900/90 border border-neutral-800 p-3.5 rounded-2xl">
                <div className="flex items-center justify-between">
                  <label className="text-[11px] font-bold text-neutral-300 uppercase tracking-wider">
                    Progress Indicator Bar
                  </label>
                  <input
                    type="checkbox"
                    checked={capsuleBlock.capsuleShowProgress ?? true}
                    onChange={(e) => onUpdateBlock(capsuleBlock.id, { capsuleShowProgress: e.target.checked })}
                    className="rounded bg-black border-neutral-700 text-indigo-600 focus:ring-0 cursor-pointer"
                  />
                </div>

                {(capsuleBlock.capsuleShowProgress ?? true) && (
                  <div className="space-y-2 pt-2 border-t border-neutral-800">
                    <div className="space-y-1">
                      <label className="text-[10px] text-neutral-400 font-bold uppercase">Progress Label</label>
                      <input
                        type="text"
                        value={capsuleBlock.capsuleProgressLabel || ''}
                        onChange={(e) => onUpdateBlock(capsuleBlock.id, { capsuleProgressLabel: e.target.value })}
                        placeholder="e.g. 85% • Epoch 17/20"
                        className="w-full bg-black border border-neutral-800 rounded-lg px-2.5 py-1 text-xs text-emerald-400 font-mono focus:outline-none"
                      />
                    </div>

                    <div className="space-y-1">
                      <div className="flex justify-between text-[10px] text-neutral-400 font-mono">
                        <span>Percentage</span>
                        <span className="font-bold text-white">{capsuleBlock.capsuleProgress || 0}%</span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={capsuleBlock.capsuleProgress || 0}
                        onChange={(e) => {
                          const val = parseInt(e.target.value, 10);
                          onUpdateBlock(capsuleBlock.id, {
                            capsuleProgress: val,
                            capsuleProgressLabel: `${val}% Completed`,
                          });
                        }}
                        className="w-full accent-indigo-500 cursor-pointer"
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Live Preview Card */}
              <div className="space-y-2 bg-neutral-900/90 border border-neutral-800 p-3.5 rounded-2xl shadow-inner">
                <label className="text-[11px] font-bold text-amber-400 uppercase tracking-wider flex items-center gap-1">
                  <Sparkles className="w-3.5 h-3.5 text-amber-400" /> Live Preview
                </label>
                <div className="bg-[#0e0f12] border border-neutral-800 rounded-xl p-3 shadow-md">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      {renderPlatformIcon(capsuleBlock.capsulePlatform)}
                      <span className="text-xs font-bold text-white font-mono truncate">
                        {capsuleBlock.capsuleName || 'notebook_colab.ipynb'}
                      </span>
                    </div>
                    <span className="px-2 py-0.5 text-[9px] font-bold uppercase rounded bg-indigo-600 text-white shrink-0">
                      {capsuleBlock.capsuleButtonText || 'Open'}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Footer Actions */}
            <div className="pt-4 border-t border-neutral-800 flex items-center justify-between gap-3 mt-auto">
              <button
                onClick={() => {
                  onRemoveBlock(capsuleBlock.id);
                  setActiveCapsuleDrawerBlockId(null);
                }}
                className="px-3 py-2 bg-rose-950/80 hover:bg-rose-900 text-rose-300 rounded-xl text-xs font-bold border border-rose-800/60 cursor-pointer transition-colors flex items-center gap-1.5"
              >
                <Trash2 className="w-3.5 h-3.5" /> Delete Block
              </button>
              <button
                onClick={() => setActiveCapsuleDrawerBlockId(null)}
                className="px-5 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-xs font-bold cursor-pointer transition-colors shadow-lg"
              >
                Done
              </button>
            </div>
          </div>
        );
      })()}

      {/* LATEX EQUATION DIALOG MODAL */}
      {isLatexDialogOpen && (
        <Suspense fallback={null}>
          <LatexEquationDialog
            isOpen={isLatexDialogOpen}
            anchorRect={latexDialogAnchorRect}
            initialMath={latexDialogInitialMath}
            initialDisplayMode={latexDialogInitialDisplayMode}
            isEditing={Boolean(latexDialogOriginalMath)}
            onClose={() => {
              setIsLatexDialogOpen(false);
              setLatexDialogBlockId(null);
              setLatexDialogOriginalMath(null);
              setLatexDialogAnchorRect(null);
            }}
            onInsert={handleInsertEquationFromDialog}
            onInsertWithSolution={handleInsertEquationWithSolution}
          />
        </Suspense>
      )}

      {/* LATEX QUICK REFERENCE SIDEBAR */}
      <LatexQuickReferenceSidebar
        isOpen={isQuickRefSidebarOpen}
        onClose={() => setIsQuickRefSidebarOpen(false)}
        onInsertLatex={handleInsertLatexFromSidebar}
      />

      {/* LATEX $ AUTOCOMPLETE MENU */}
      <LatexAutocompleteMenu
        isOpen={latexAutocompleteState.isOpen}
        searchQuery={latexAutocompleteState.searchQuery}
        position={latexAutocompleteState.position}
        onSelect={handleSelectAutocompleteSuggestion}
        onClose={() => setLatexAutocompleteState((prev) => ({ ...prev, isOpen: false }))}
      />

      {/* '/' SLASH AUTOCOMPLETE & AI MENU */}
      <SlashAutocompleteMenu
        isOpen={slashMenuState.isOpen}
        query={slashMenuState.query}
        position={slashMenuState.position}
        onClose={() => setSlashMenuState((prev) => ({ ...prev, isOpen: false }))}
        onSelectOption={handleSelectSlashOption}
      />

      {/* '[[' WIKILINK AUTOCOMPLETE MENU WITH BIDIRECTIONAL SYNC */}
      <WikilinkAutocompleteMenu
        isOpen={wikilinkMenuState.isOpen}
        query={wikilinkMenuState.query}
        position={wikilinkMenuState.position}
        documents={allDocuments.length > 0 ? allDocuments : [document]}
        currentDocId={document.id}
        onClose={() => setWikilinkMenuState((prev) => ({ ...prev, isOpen: false }))}
        onSelectDocument={(targetDoc) => {
          if (!wikilinkMenuState.blockId) return;
          const targetBlock = document.blocks.find((b) => b.id === wikilinkMenuState.blockId);
          if (targetBlock) {
            const rawContent = targetBlock.content || '';
            const updatedContent = rawContent.replace(/\[\[([^\[\]\n]*)$/, `[[${targetDoc.title}]] `);
            onUpdateBlock(targetBlock.id, { content: updatedContent });
          }
          setWikilinkMenuState((prev) => ({ ...prev, isOpen: false }));
        }}
        onCreateAndSelect={(newTitle) => {
          if (!wikilinkMenuState.blockId) return;
          const targetBlock = document.blocks.find((b) => b.id === wikilinkMenuState.blockId);
          if (targetBlock) {
            const rawContent = targetBlock.content || '';
            const updatedContent = rawContent.replace(/\[\[([^\[\]\n]*)$/, `[[${newTitle}]] `);
            onUpdateBlock(targetBlock.id, { content: updatedContent });
          }
          if (onCreateLinkedDocument) {
            onCreateLinkedDocument(newTitle, document.id);
          }
          setWikilinkMenuState((prev) => ({ ...prev, isOpen: false }));
        }}
      />



      {/* GLOBAL SELECTION FLOATING TOOLBAR */}
      <SelectionFloatingToolbar
        onAddComment={onAddComment}
        onUpdateBlock={(bId, updates) => onUpdateBlock(bId, updates)}
        focusedBlockId={focusedBlockId}
        onVisibilityChange={setIsSelectionToolbarVisible}
      />

      {/* JOTTING REAL-TIME STATUS BAR WITH 13 ACTIVE + 7 INACTIVE ACCENT SEGMENTS */}
      {jottingSettings?.showEditingModeInStatusBar !== false && (
        <div className="hidden md:flex w-full bg-slate-50/95 dark:bg-[#0c0d12] border-t border-slate-200 dark:border-neutral-800/80 px-4 py-1.5 flex-wrap items-center justify-between text-xs font-medium text-slate-600 dark:text-neutral-400 shrink-0 z-20 shadow-xs dark:shadow-xl">
          {/* Left: Sync Status & Vault Encoding or Empty Spacer */}

          {/* Center: 13 Active + 7 Inactive Segments Indicator Bar & Word Counter (Hidden by default unless enabled in Settings) */}
          {Boolean(jottingSettings?.showWordCounter) && (
            <div className="flex items-center gap-3">
              <div className="flex items-center gap-0.5 p-1 bg-slate-200/80 dark:bg-black/60 rounded-lg border border-slate-300/80 dark:border-neutral-800/90" title="13 Active Gradient Segments + 7 Inactive Segments Indicator">
                {/* 13 Active Segments */}
                {[
                  '#5855E5', '#5E5CE7', '#6662EB', '#6E6AEE', '#7571F0', '#7C78F3', '#837FF5',
                  '#8A86F7', '#918CF9', '#9893FB', '#A09BFD', '#A8A2FF', '#AFA9FF'
                ].map((color, idx) => (
                  <span
                    key={`act-seg-${idx}`}
                    className="w-1.5 h-3.5 rounded-xs transition-transform hover:scale-125"
                    style={{ backgroundColor: color, boxShadow: `0 0 5px ${color}90` }}
                  />
                ))}
                {/* 7 Inactive Segments */}
                {[
                  '#CBD5E1', '#CBD5E1', '#CBD5E1', '#CBD5E1', '#CBD5E1', '#CBD5E1', '#CBD5E1'
                ].map((color, idx) => (
                  <span
                    key={`inact-seg-${idx}`}
                    className="w-1.5 h-3.5 rounded-xs opacity-60 dark:opacity-25"
                    style={{ backgroundColor: color }}
                  />
                ))}
              </div>

              <span className="text-[11px] font-mono text-slate-700 dark:text-neutral-300 tabular-nums">
                {wordCount} words • {charCount} chars • {document.blocks.length} blocks
              </span>
            </div>
          )}

          {/* Right: Complete Local Sync + Supabase Cloud Sync Breakdown Trigger */}
          <div className="flex items-center gap-2 text-[11px] font-mono text-slate-600 dark:text-neutral-400 ml-auto">
            <button
              type="button"
              onClick={() => onOpenSyncModal?.()}
              title="Inspect complete Local Storage & Supabase Cloud sync status"
              className="flex items-center gap-2 cursor-pointer hover:opacity-95 transition-opacity"
            >
              {/* Local Sync Status */}
              <span className="inline-flex items-center gap-1.5 text-emerald-700 dark:text-emerald-300 font-semibold bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800/50 px-2 py-0.5 rounded-md whitespace-nowrap">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 dark:bg-emerald-400 shrink-0" />
                Local: {localVaultTargetLabel} · {localVaultActivityLabel}
              </span>

              {/* Supabase Cloud Sync Status (Paid Users Only) */}
              {isProCloudMode ? (
                syncStatus === 'saving' ? (
                  <span className="inline-flex items-center gap-1.5 text-amber-700 dark:text-amber-300 font-semibold bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800/50 px-2 py-0.5 rounded-md whitespace-nowrap">
                    <span className="w-1.5 h-1.5 rounded-full bg-amber-500 dark:bg-amber-400 animate-pulse shrink-0" />
                    Supabase Cloud · Syncing...
                  </span>
                ) : syncStatus === 'offline' ? (
                  <span className="inline-flex items-center gap-1.5 text-sky-700 dark:text-sky-300 font-semibold bg-sky-50 dark:bg-sky-950/50 border border-sky-200 dark:border-sky-800/50 px-2 py-0.5 rounded-md whitespace-nowrap">
                    <span className="w-1.5 h-1.5 rounded-full bg-sky-500 dark:bg-sky-400 shrink-0" />
                    Supabase Cloud · Offline
                  </span>
                ) : syncStatus === 'error' ? (
                  <span className="inline-flex items-center gap-1.5 text-rose-700 dark:text-rose-300 font-semibold bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800/50 px-2 py-0.5 rounded-md whitespace-nowrap">
                    <span className="w-1.5 h-1.5 rounded-full bg-rose-500 dark:bg-rose-400 shrink-0" />
                    Supabase Cloud · Retrying
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 text-indigo-700 dark:text-indigo-300 font-semibold bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-200 dark:border-indigo-800/50 px-2 py-0.5 rounded-md whitespace-nowrap">
                    <span className="w-1.5 h-1.5 rounded-full bg-indigo-500 dark:bg-indigo-400 shrink-0" />
                    Supabase Cloud · Synced
                  </span>
                )
              ) : (
                <span className="inline-flex items-center gap-1.5 text-slate-600 dark:text-neutral-400 font-semibold bg-slate-100 dark:bg-neutral-900 border border-slate-200 dark:border-neutral-800 px-2 py-0.5 rounded-md whitespace-nowrap">
                  <Lock className="w-3 h-3 text-slate-500 dark:text-neutral-500" />
                  Supabase Cloud · Paid Only
                </span>
              )}
            </button>
            <span className="bg-slate-200/80 dark:bg-neutral-800/80 border border-slate-300/60 dark:border-neutral-700/60 px-2 py-0.5 rounded-md text-slate-700 dark:text-neutral-300 font-semibold">UTF-8</span>
          </div>
        </div>
      )}

      {/* Block Transformation Toast Notification */}
      {transformToast && (
        <div className="fixed bottom-16 md:bottom-6 right-4 md:right-6 z-50 bg-indigo-950/95 border border-indigo-500/60 text-white px-4 py-2.5 rounded-2xl shadow-2xl backdrop-blur-md flex items-center gap-2.5 animate-in fade-in slide-in-from-bottom-3 duration-200">
          <Quote className="w-4 h-4 text-indigo-400 shrink-0" />
          <span className="text-xs font-semibold">{transformToast}</span>
          <button
            type="button"
            onClick={() => setTransformToast(null)}
            className="p-1 hover:bg-white/10 rounded-lg text-neutral-400 hover:text-white transition-colors cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Image Paste Options Modal */}
      {pastedImageModal.isOpen && (
        <Suspense fallback={null}>
          <ImagePasteModal
            isOpen={pastedImageModal.isOpen}
            imageDataUrl={pastedImageModal.imageDataUrl}
            imageFile={pastedImageModal.imageFile}
            onClose={() => setPastedImageModal((prev) => ({ ...prev, isOpen: false }))}
            onInsertAsImageBlock={handleConfirmPastedImageAsBlock}
            onInsertAsDiagramBlock={handleConfirmPastedImageAsDiagram}
            onSetAsBanner={handleConfirmPastedImageAsBanner}
            onAddToAttachments={handleConfirmPastedImageAsAttachment}
          />
        </Suspense>
      )}
      {/* Print-Optimized Active Canvas PDF Export Modal */}
      <PdfExportModal
        isOpen={isPdfExportModalOpen}
        document={document}
        onClose={() => setIsPdfExportModalOpen(false)}
        onInsertPageBreak={() => onAddBlock('pagebreak')}
      />

      {/* Page & UI Craft Studio Drawer (Heading placement/font/height, Add/Remove Header Buttons, Page Surface) */}
      <WorkspaceUiCustomizerModal
        isOpen={isUiCustomizerOpen}
        onClose={() => {
          setIsUiCustomizerOpen(false);
          setWorkspaceUiDefaults(loadWorkspaceUiDefaults());
        }}
        headerConfig={headerConfig}
        canvasStyle={canvasStyle}
        onUpdateHeaderConfig={handleUpdateHeaderConfig}
        onUpdateCanvasStyle={handleUpdateCanvasStyle}
        onResetAll={handleResetUiCraft}
        isRulerVisible={isRulerVisible}
        onToggleRuler={onToggleRuler}
        showBlockBorders={showBlockBorders}
        onToggleBlockBorders={onToggleBlockBorders}
        initialTab={uiCustomizerTab}
      />

      {/* Per-Block Craft Studio Floating Inspector */}
      {craftBlockId && (() => {
        const targetBlock = document.blocks.find((b) => b.id === craftBlockId);
        if (!targetBlock) return null;
        return (
          <BlockCraftPopover
            block={targetBlock}
            docWidthPx={docWidthPx}
            copiedStyle={copiedCraftStyle}
            onUpdateBlock={(patch) => onUpdateBlock(targetBlock.id, patch)}
            onCopyStyle={(style) => setCopiedCraftStyle(style)}
            onClose={() => setCraftBlockId(null)}
          />
        );
      })()}
    </main>
  );
};
