import React, { useState, useRef, useEffect, useMemo } from 'react';
import { 
  FileText, 
  Download, 
  Printer, 
  FolderOpen, 
  Plus, 
  Trash2, 
  History, 
  Layout, 
  Home,
  RotateCcw,
  RotateCw,
  Search,
  Check,
  Eye,
  Edit3,
  GitFork,
  PanelLeft,
  PanelRight,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  Sun,
  Moon,
  Heading,
  Code,
  Table,
  Sparkles,
  Image as ImageIcon,
  HelpCircle,
  Cpu,
  Type,
  FileCode,
  BrainCircuit,
  Settings,
  Zap,
  Tag,
  BookOpen,
  Layers,
  ExternalLink,
  FolderKanban,
  ChevronDown,
  X,
  Upload,
  Globe,
  Share2,
  Ruler,
  Sliders,
  Maximize2,
  AlignJustify,
  CheckCheck,
  Lock,
  Unlock,
  Archive,
  Activity,
  Terminal,
  Quote,
  LogOut,
  FileDown,
  Mic,
  Palette,
  Square,
  Boxes,
  ChevronRight
} from 'lucide-react';
import { PdfExportModal } from './PdfExportModal';
import { JotDocument, ContentBlock, BlockType, PlanTier, DocumentPageLayout } from '../types';
import { FONT_LIBRARY, applyGlobalFont, ensureFontLoaded } from '../lib/fonts';
import { exportCompleteVaultBackup } from '../utils/offlineStorage';
import { SystemDiagnosticModal } from './SystemDiagnosticModal';
import { getSupabaseAuthHeaders } from '../lib/supabase';
import { AnchoredPortal } from './AnchoredPortal';
import { PAGE_SIZE_PRESETS, PAGE_SCALE_OPTIONS, resolveActivePagePreset } from '../utils/pagePresets';

interface DocumentMenuBarProps {
  currentDocument: JotDocument;
  documents?: JotDocument[];
  userPlan?: PlanTier;
  theme?: 'dark' | 'light';
  viewMode?: 'edit' | 'reading' | 'mindmap' | 'graph';
  onSetViewMode?: (mode: 'edit' | 'reading' | 'mindmap' | 'graph') => void;
  onToggleTheme?: () => void;
  onSelectDocument?: (docId: string) => void;
  onNewDocument?: () => void;
  onUpdateTags?: (tags: string[]) => void;
  onSaveDocumentJson?: () => void;
  onSaveDocumentMarkdown?: () => void;
  onLoadDocumentFile?: (file: File) => void;
  isLeftPanelOpen?: boolean;
  onToggleLeftPanel?: () => void;
  isRightPanelOpen?: boolean;
  onToggleRightPanel?: () => void;
  onGoHome?: () => void;
  onOpenVersionHistory?: () => void;
  onDeleteDocument?: (docId: string) => void;
  onOpenTemplateGallery?: () => void;
  onOpenAdvancedLayout?: () => void;
  onAddBlock?: (type: BlockType) => void;
  onToggleSearch?: () => void;
  onOpenHotkeys?: () => void;
  onOpenAiChat?: () => void;
  onOpenImagenModal?: () => void;
  onOpenCodeRunner?: () => void;
  onOpenFlashcards?: () => void;
  onGenerateFlashcards?: () => void;
  onOpenSimulator?: () => void;
  isRulerVisible?: boolean;
  onToggleRuler?: () => void;
  showDetailedRuler?: boolean;
  onToggleDetailedRuler?: () => void;
  showBlockBorders?: boolean;
  onToggleBlockBorders?: () => void;
  showPropertiesInReadingMode?: boolean;
  onTogglePropertiesInReadingMode?: () => void;
  onOpenPropertiesExplorer?: () => void;
  onOpenThemeStudio?: () => void;
  pageWidthMode?: 'standard' | 'wide' | 'full' | 'custom';
  onChangePageWidthMode?: (mode: 'standard' | 'wide' | 'full' | 'custom') => void;
  rulerUnit?: 'px' | 'inches' | 'cm';
  onChangeRulerUnit?: (unit: 'px' | 'inches' | 'cm') => void;
  onFitFullDocWidth?: () => void;
  onFullBleedWidth?: () => void;
  onApplyMarginToAllBlocks?: () => void;
  onResetAllBlockMargins?: () => void;
  onBatchResizeWidth?: (widthPx: number) => void;
  onOpenSettingsModal?: () => void;
  onOpenDiagnosticModal?: () => void;
  onUpdatePageLayout?: (layout: DocumentPageLayout) => void;
  onOpenJottingLabs?: () => void;
  onSignOut?: () => void;
  canUndo?: boolean;
  canRedo?: boolean;
  onUndo?: () => void;
  onRedo?: () => void;
}

export const DocumentMenuBar: React.FC<DocumentMenuBarProps> = ({
  currentDocument,
  documents = [],
  userPlan = 'free',
  theme = 'dark',
  viewMode = 'edit',
  onSetViewMode,
  onToggleTheme,
  onSelectDocument,
  onNewDocument,
  onUpdateTags,
  onSaveDocumentJson,
  onSaveDocumentMarkdown,
  onLoadDocumentFile,
  isLeftPanelOpen,
  onToggleLeftPanel,
  isRightPanelOpen,
  onToggleRightPanel,
  onGoHome,
  onOpenVersionHistory,
  onDeleteDocument,
  onOpenTemplateGallery,
  onOpenAdvancedLayout,
  onAddBlock,
  onToggleSearch,
  onOpenHotkeys,
  onOpenAiChat,
  onOpenImagenModal,
  onOpenCodeRunner,
  onOpenDiagnosticModal,
  onOpenFlashcards,
  onGenerateFlashcards,
  onOpenSimulator,
  isRulerVisible = true,
  onToggleRuler,
  showDetailedRuler = false,
  onToggleDetailedRuler,
  showBlockBorders = true,
  onToggleBlockBorders,
  showPropertiesInReadingMode = true,
  onTogglePropertiesInReadingMode,
  onOpenPropertiesExplorer,
  onOpenThemeStudio,
  pageWidthMode,
  onChangePageWidthMode,
  rulerUnit,
  onChangeRulerUnit,
  onFitFullDocWidth,
  onFullBleedWidth,
  onApplyMarginToAllBlocks,
  onResetAllBlockMargins,
  onBatchResizeWidth,
  onOpenSettingsModal,
  onUpdatePageLayout,
  onOpenJottingLabs,
  onSignOut,
  canUndo = false,
  canRedo = false,
  onUndo,
  onRedo,
}) => {
  const [activeMenu, setActiveMenu] = useState<string | null>(null);
  const [isPageSetupExpanded, setIsPageSetupExpanded] = useState(false);
  const [isDiagModalOpen, setIsDiagModalOpen] = useState(false);
  const [selectedFont, setSelectedFont] = useState('Computer Modern');
  const [isFontLibraryOpen, setIsFontLibraryOpen] = useState(false);
  const [fontSearch, setFontSearch] = useState('');
  const [isTagsMenuOpen, setIsTagsMenuOpen] = useState(false);
  const [newTagInput, setNewTagInput] = useState('');
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [isExportingDocx, setIsExportingDocx] = useState(false);
  const [isPdfExportModalOpen, setIsPdfExportModalOpen] = useState(false);
  const [isDownloadingProject, setIsDownloadingProject] = useState(false);
  const [isDownloadMenuOpen, setIsDownloadMenuOpen] = useState(false);
  const [isLayoutMenuOpen, setIsLayoutMenuOpen] = useState(false);

  const [internalUnit, setInternalUnit] = useState<'px' | 'inches' | 'cm'>('px');
  const unit = rulerUnit !== undefined ? rulerUnit : internalUnit;
  const setUnit = onChangeRulerUnit || setInternalUnit;

  const [internalPageWidth, setInternalPageWidth] = useState<'standard' | 'wide' | 'full' | 'custom'>('standard');
  const pageMode = pageWidthMode !== undefined ? pageWidthMode : internalPageWidth;
  const setPageMode = onChangePageWidthMode || setInternalPageWidth;

  const fileInputRef = useRef<HTMLInputElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const fileBtnRef = useRef<HTMLButtonElement>(null);
  const viewBtnRef = useRef<HTMLButtonElement>(null);
  const insertBtnRef = useRef<HTMLButtonElement>(null);
  const menuPortalRef = useRef<HTMLDivElement>(null);

  // Filter search results
  const searchResults = useMemo(() => {
    if (!searchQuery.trim()) return [];
    const query = searchQuery.toLowerCase();
    return documents.map(doc => {
      let matchCount = 0;
      let matchedSnippet = '';
      if (doc.title.toLowerCase().includes(query)) matchCount += 2;
      doc.blocks?.forEach((block: ContentBlock) => {
        if (block.content && block.content.toLowerCase().includes(query)) {
          matchCount += 1;
          if (!matchedSnippet) {
            const idx = block.content.toLowerCase().indexOf(query);
            const start = Math.max(0, idx - 20);
            const end = Math.min(block.content.length, idx + query.length + 40);
            matchedSnippet = `"...${block.content.substring(start, end)}..."`;
          }
        }
      });
      return { doc, matchCount, matchedSnippet };
    }).filter(res => res.matchCount > 0);
  }, [documents, searchQuery]);

  // Global Hotkey for Settings (Cmd+, or Ctrl+,)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === ',') {
        e.preventDefault();
        onOpenSettingsModal?.();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onOpenSettingsModal]);

  // Close menus when clicking outside trigger container AND portaled dropdown
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      const insideTrigger = containerRef.current?.contains(target);
      const insidePortal = menuPortalRef.current?.contains(target);
      if (!insideTrigger && !insidePortal) {
        setActiveMenu(null);
        setIsFontLibraryOpen(false);
        setIsTagsMenuOpen(false);
        setIsDownloadMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const menuNames = ['File', 'View', 'Insert'];

  const toggleMenu = (name: string) => {
    setActiveMenu((prev) => (prev === name ? null : name));
  };

  const handleMenuHover = (name: string) => {
    if (activeMenu !== null) {
      setActiveMenu(name);
    }
  };

  const handleTriggerFileOpen = () => {
    fileInputRef.current?.click();
    setActiveMenu(null);
  };

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file && onLoadDocumentFile) {
      onLoadDocumentFile(file);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleExportDocx = async () => {
    if (!currentDocument) return;
    setIsExportingDocx(true);
    try {
      const { generateDocxBlob } = await import('../utils/docxExport');
      const blob = await generateDocxBlob(currentDocument, {
        margins: { top: 1440, bottom: 1440, left: 1440, right: 1440 },
        includeHeaderFooter: true,
        headerText: currentDocument.title,
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${currentDocument.title.toLowerCase().replace(/[^a-z0-9]/gi, '_')}.docx`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      console.error('Docx export failed:', err);
    } finally {
      setIsExportingDocx(false);
      setActiveMenu(null);
    }
  };

  const handleExportHtml = () => {
    if (!currentDocument) return;
    const sanitizedTitle = (currentDocument.title || 'untitled').toLowerCase().replace(/[^a-z0-9_-]/gi, '_');
    const bodyContent = currentDocument.blocks.map((b) => b.content || '').join('\n\n');
    const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>${currentDocument.title || 'Note'}</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; max-width: 800px; margin: 40px auto; padding: 24px; line-height: 1.6; color: #1e293b; background: #ffffff; }
    h1 { border-bottom: 2px solid #e2e8f0; padding-bottom: 12px; margin-bottom: 24px; color: #0f172a; }
    pre { background: #f1f5f9; padding: 14px; border-radius: 8px; overflow-x: auto; font-family: monospace; }
    blockquote { border-left: 4px solid #6366f1; margin: 16px 0; padding-left: 16px; color: #475569; font-style: italic; }
    p { margin-bottom: 1em; }
  </style>
</head>
<body>
  <h1>${currentDocument.title || 'Untitled Note'}</h1>
  ${bodyContent
    .split('\n\n')
    .map((p) => `<p>${p.replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\n/g, '<br/>')}</p>`)
    .join('')}
</body>
</html>`;
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${sanitizedTitle}.html`;
    a.click();
    URL.revokeObjectURL(url);
    setActiveMenu(null);
    setIsDownloadMenuOpen(false);
  };

  const handlePrintPdf = () => {
    window.print();
    setActiveMenu(null);
    setIsDownloadMenuOpen(false);
  };

  const handleDownloadExecutableProject = async () => {
    if (isDownloadingProject) return;
    setIsDownloadingProject(true);
    try {
      const authHeaders = await getSupabaseAuthHeaders();
      const response = await fetch('/api/project/download', { headers: authHeaders });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'jotting-workspace-project.zip';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      console.error('Executable project download failed:', err);
    } finally {
      setIsDownloadingProject(false);
      setActiveMenu(null);
    }
  };

  const handleSelectFont = (fontName: string) => {
    setSelectedFont(fontName);
    ensureFontLoaded(fontName);
    applyGlobalFont(fontName);
    setIsFontLibraryOpen(false);
    setActiveMenu(null);
  };

  const isLight = theme === 'light';

  const isAnyMenuOpen = activeMenu !== null || isFontLibraryOpen || isTagsMenuOpen || isSearchOpen;

  return (
    <div
      ref={containerRef}
      data-topbar="true"
      data-slate-copy-ignore="true"
      className={`flex items-center text-xs select-none relative ${isAnyMenuOpen ? 'z-[100]' : 'z-30'}`}
    >
      {/* Hidden File Input for Open File */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".json,.md,.ipynb"
        onChange={handleFileInputChange}
        className="hidden"
      />

      <div data-tour-target="file-menus" className="flex items-center gap-0.5 rounded-lg">
          {menuNames.map((menu) => {
            const isOpen = activeMenu === menu;
            const btnRef = menu === 'File' ? fileBtnRef : menu === 'View' ? viewBtnRef : insertBtnRef;
            return (
              <div key={menu} className="relative">
                <button
                  ref={btnRef}
                  type="button"
                  onClick={() => toggleMenu(menu)}
                  onMouseEnter={() => handleMenuHover(menu)}
                  className={`px-3 py-1 rounded-md text-xs font-semibold tracking-wide transition-all cursor-pointer ${
                    isOpen 
                      ? isLight 
                        ? 'bg-slate-200 font-bold text-slate-950 shadow-xs ring-1 ring-slate-300/80' 
                        : 'bg-neutral-800 font-bold text-white shadow-xs ring-1 ring-neutral-700/80'
                      : isLight
                        ? 'hover:bg-slate-200/80 text-slate-700 hover:text-slate-950'
                        : 'text-neutral-400 hover:text-white hover:bg-neutral-800/70'
                  }`}
                >
                  {menu}
                </button>

                {/* Dropdown Menu Content (Portaled above sidebar overflow clipping) */}
                <AnchoredPortal
                  isOpen={isOpen}
                  anchorRef={btnRef}
                  portalRef={menuPortalRef}
                  align="left"
                  offsetY={4}
                >
                  <div
                    className={`w-64 max-h-[75vh] overflow-y-auto custom-scrollbar py-1.5 rounded-xl shadow-2xl border text-xs animate-in fade-in zoom-in-95 duration-100 ${
                      isLight
                        ? 'bg-white border-slate-200 text-slate-800 shadow-slate-900/15'
                        : 'bg-[#14161e] border-neutral-800 text-neutral-200 shadow-black/80'
                    }`}
                  >
                    {/* FILE MENU */}
                    {menu === 'File' && (
                      <>
                        <button 
                          onClick={() => { onNewDocument?.(); setActiveMenu(null); }}
                          className="w-full text-left px-3 py-1.5 flex items-center justify-between hover:bg-indigo-600 hover:text-white transition-colors cursor-pointer"
                        >
                          <span className="flex items-center gap-2">
                            <Plus className="w-3.5 h-3.5 text-indigo-400" />
                            New Jotting
                          </span>
                          <span className="text-[10px] opacity-60">Alt+N</span>
                        </button>

                        <button 
                          onClick={handleTriggerFileOpen}
                          className="w-full text-left px-3 py-1.5 flex items-center justify-between hover:bg-indigo-600 hover:text-white transition-colors cursor-pointer"
                        >
                          <span className="flex items-center gap-2">
                            <FolderOpen className="w-3.5 h-3.5 text-amber-400" />
                            Open File (.md, .canvas, .json)
                          </span>
                          <span className="text-[10px] opacity-60">Cmd+O</span>
                        </button>

                        <button 
                          onClick={() => { exportCompleteVaultBackup(); setActiveMenu(null); }}
                          className="w-full text-left px-3 py-1.5 flex items-center justify-between hover:bg-indigo-600 hover:text-white transition-colors cursor-pointer"
                        >
                          <span className="flex items-center gap-2">
                            <Archive className="w-3.5 h-3.5 text-emerald-400" />
                            Backup Local Vault (.json)
                          </span>
                          <span className="text-[10px] opacity-60">100% Local</span>
                        </button>

                        <button 
                          onClick={handleTriggerFileOpen}
                          className="w-full text-left px-3 py-1.5 flex items-center justify-between hover:bg-indigo-600 hover:text-white transition-colors cursor-pointer"
                        >
                          <span className="flex items-center gap-2">
                            <Download className="w-3.5 h-3.5 text-cyan-400" />
                            Restore Vault Backup
                          </span>
                        </button>

                        {/* Page Size & Rescaling Presets (A4, Letter, A5, A3, Legal, 16:9, Scale) */}
                        {onUpdatePageLayout && (() => {
                          const activePreset = resolveActivePagePreset(currentDocument.pageLayout);
                          const currentScale = currentDocument.pageLayout?.pageScale ?? 1;
                          const applyPreset = (preset: (typeof PAGE_SIZE_PRESETS)[number]) => {
                            onUpdatePageLayout({
                              pageWidthMode: preset.pageWidthMode,
                              customWidthPx: preset.widthPx,
                              leftMarginPx: currentDocument.pageLayout?.leftMarginPx ?? 0,
                              rightMarginPx: currentDocument.pageLayout?.rightMarginPx ?? 0,
                              pagePreset: preset.id,
                              pageScale: currentScale,
                            });
                          };
                          const applyScale = (scaleVal: number) => {
                            onUpdatePageLayout({
                              pageWidthMode: currentDocument.pageLayout?.pageWidthMode ?? activePreset.pageWidthMode,
                              customWidthPx: currentDocument.pageLayout?.customWidthPx ?? activePreset.widthPx,
                              leftMarginPx: currentDocument.pageLayout?.leftMarginPx ?? 0,
                              rightMarginPx: currentDocument.pageLayout?.rightMarginPx ?? 0,
                              pagePreset: currentDocument.pageLayout?.pagePreset ?? activePreset.id,
                              pageScale: scaleVal,
                            });
                          };
                          return (
                            <>
                              <div className="my-1 border-t border-slate-200 dark:border-neutral-700/40" />
                              <button
                                type="button"
                                onClick={() => setIsPageSetupExpanded((prev) => !prev)}
                                className="w-full text-left px-3 py-1.5 flex items-center justify-between hover:bg-indigo-600 hover:text-white transition-colors cursor-pointer"
                              >
                                <span className="flex items-center gap-2">
                                  <Maximize2 className="w-3.5 h-3.5 text-violet-400" />
                                  <span>Page Size &amp; Scale</span>
                                </span>
                                <span className="flex items-center gap-1 text-[10px] font-mono opacity-80">
                                  <span>{activePreset.shortLabel} · {Math.round(currentScale * 100)}%</span>
                                  <ChevronRight className={`w-3 h-3 transition-transform ${isPageSetupExpanded ? 'rotate-90' : ''}`} />
                                </span>
                              </button>

                              {isPageSetupExpanded && (
                                <div className="mx-2 my-1.5 p-2 rounded-lg border border-slate-200 dark:border-neutral-800 bg-slate-50/90 dark:bg-neutral-900/80 space-y-2">
                                  <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-neutral-400">
                                    Standard Sizes
                                  </div>
                                  <div className="grid grid-cols-1 gap-0.5 max-h-44 overflow-y-auto custom-scrollbar pr-0.5">
                                    {PAGE_SIZE_PRESETS.map((preset) => {
                                      const isSelected = activePreset.id === preset.id;
                                      return (
                                        <button
                                          key={preset.id}
                                          type="button"
                                          onClick={() => applyPreset(preset)}
                                          className={`w-full text-left px-2 py-1 rounded-md flex items-center justify-between text-[11px] transition-colors cursor-pointer ${
                                            isSelected
                                              ? 'bg-indigo-600 text-white font-semibold'
                                              : 'hover:bg-slate-200/80 dark:hover:bg-neutral-800 text-slate-700 dark:text-neutral-200'
                                          }`}
                                        >
                                          <span className="truncate">{preset.label}</span>
                                          <span className={`text-[9.5px] font-mono shrink-0 ml-2 ${isSelected ? 'text-indigo-100' : 'opacity-65'}`}>
                                            {preset.dimensionsLabel.split(' · ')[0]}
                                          </span>
                                        </button>
                                      );
                                    })}
                                  </div>

                                  <div className="pt-1.5 border-t border-slate-200 dark:border-neutral-800 space-y-1.5">
                                    <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-neutral-400">
                                      <span>Page Scale</span>
                                      <span className="font-mono text-indigo-600 dark:text-indigo-400">
                                        {Math.round(currentScale * 100)}%
                                      </span>
                                    </div>
                                    <div className="grid grid-cols-3 gap-1">
                                      {PAGE_SCALE_OPTIONS.map((sc) => {
                                        const isCurrent = Math.abs(currentScale - sc) < 0.01;
                                        return (
                                          <button
                                            key={sc}
                                            type="button"
                                            onClick={() => applyScale(sc)}
                                            className={`px-1.5 py-1 rounded-md text-[10.5px] font-mono font-semibold transition-colors cursor-pointer ${
                                              isCurrent
                                                ? 'bg-indigo-600 text-white'
                                                : 'bg-white dark:bg-neutral-800/90 hover:bg-slate-200 dark:hover:bg-neutral-700 text-slate-700 dark:text-neutral-300 border border-slate-200 dark:border-neutral-700/80'
                                            }`}
                                          >
                                            {Math.round(sc * 100)}%
                                          </button>
                                        );
                                      })}
                                    </div>
                                  </div>
                                </div>
                              )}
                            </>
                          );
                        })()}

                        {onOpenJottingLabs && (
                          <>
                            <div className="my-1 border-t border-slate-200 dark:border-neutral-700/40" />
                            <button
                              type="button"
                              onClick={() => {
                                onOpenJottingLabs();
                                setActiveMenu(null);
                              }}
                              className="w-full text-left px-3 py-1.5 flex items-center justify-between hover:bg-indigo-600 hover:text-white transition-colors cursor-pointer"
                            >
                              <span className="flex items-center gap-2 font-semibold">
                                <Boxes className="w-3.5 h-3.5 text-emerald-400" />
                                Open JottingLabs Canvas
                              </span>
                              <span className="text-[10px] font-mono opacity-70">/jottinglabs</span>
                            </button>
                          </>
                        )}

                        <div className="my-1 border-t border-slate-200 dark:border-neutral-700/40" />

                        <button 
                          onClick={() => { onSaveDocumentMarkdown?.(); setActiveMenu(null); }}
                          className="w-full text-left px-3 py-1.5 flex items-center justify-between hover:bg-indigo-600 hover:text-white transition-colors cursor-pointer"
                        >
                          <span className="flex items-center gap-2">
                            <FileText className="w-3.5 h-3.5 text-blue-400" />
                            Download Markdown (.md)
                          </span>
                        </button>

                        <button 
                          onClick={handleExportDocx}
                          disabled={isExportingDocx}
                          className="w-full text-left px-3 py-1.5 flex items-center justify-between hover:bg-indigo-600 hover:text-white transition-colors cursor-pointer"
                        >
                          <span className="flex items-center gap-2">
                            <FileCode className="w-3.5 h-3.5 text-sky-400" />
                            {isExportingDocx ? 'Generating DOCX...' : 'Download Word (.docx)'}
                          </span>
                        </button>

                        <button 
                          onClick={() => { onSaveDocumentJson?.(); setActiveMenu(null); }}
                          className="w-full text-left px-3 py-1.5 flex items-center justify-between hover:bg-indigo-600 hover:text-white transition-colors cursor-pointer"
                        >
                          <span className="flex items-center gap-2">
                            <Download className="w-3.5 h-3.5 text-emerald-400" />
                            Download JSON (.json)
                          </span>
                        </button>

                        <button 
                          onClick={handleExportHtml}
                          className="w-full text-left px-3 py-1.5 flex items-center justify-between hover:bg-indigo-600 hover:text-white transition-colors cursor-pointer"
                        >
                          <span className="flex items-center gap-2">
                            <Globe className="w-3.5 h-3.5 text-teal-400" />
                            Download Web Page (.html)
                          </span>
                        </button>

                        <button
                          onClick={() => {
                            setIsPdfExportModalOpen(true);
                            setActiveMenu(null);
                          }}
                          className="w-full text-left px-3 py-1.5 flex items-center justify-between hover:bg-indigo-600 hover:text-white transition-colors cursor-pointer"
                        >
                          <span className="flex items-center gap-2">
                            <FileDown className="w-3.5 h-3.5 text-rose-400" />
                            Export PDF (Print-Optimized)...
                          </span>
                          <span className="text-[10px] opacity-60">Smart Breaks</span>
                        </button>

                        <button 
                          onClick={handlePrintPdf}
                          className="w-full text-left px-3 py-1.5 flex items-center justify-between hover:bg-indigo-600 hover:text-white transition-colors cursor-pointer"
                        >
                          <span className="flex items-center gap-2">
                            <Printer className="w-3.5 h-3.5 text-amber-400" />
                            Quick Print (Browser Dialog)
                          </span>
                        </button>

                        <button 
                          onClick={handleDownloadExecutableProject}
                          disabled={isDownloadingProject}
                          className="w-full text-left px-3 py-1.5 flex items-center justify-between hover:bg-indigo-600 hover:text-white transition-colors cursor-pointer disabled:opacity-60"
                          title="Download full source & executable project (.zip) with README setup"
                        >
                          <span className="flex items-center gap-2">
                            <Archive className="w-3.5 h-3.5 text-indigo-400" />
                            {isDownloadingProject ? 'Packaging Project...' : 'Download Executable Project (.zip)'}
                          </span>
                        </button>

                        <div className="my-1 border-t border-slate-200 dark:border-neutral-700/40" />

                        <button 
                          onClick={() => { onOpenVersionHistory?.(); setActiveMenu(null); }}
                          className="w-full text-left px-3 py-1.5 flex items-center justify-between hover:bg-indigo-600 hover:text-white transition-colors cursor-pointer"
                        >
                          <span className="flex items-center gap-2">
                            <History className="w-3.5 h-3.5 text-amber-400" />
                            Version Snapshots
                          </span>
                        </button>

                        <button 
                          onClick={() => { onOpenTemplateGallery?.(); setActiveMenu(null); }}
                          className="w-full text-left px-3 py-1.5 flex items-center justify-between hover:bg-indigo-600 hover:text-white transition-colors cursor-pointer"
                        >
                          <span className="flex items-center gap-2">
                            <Layout className="w-3.5 h-3.5 text-pink-400" />
                            Template Gallery
                          </span>
                        </button>

                        <div className="my-1 border-t border-slate-200 dark:border-neutral-700/40" />

                        <button 
                          onClick={() => { onOpenSettingsModal?.(); setActiveMenu(null); }}
                          className="w-full text-left px-3 py-1.5 flex items-center justify-between hover:bg-amber-600 hover:text-white transition-colors cursor-pointer"
                        >
                          <span className="flex items-center gap-2 font-bold text-amber-600 dark:text-amber-400">
                            <Settings className="w-3.5 h-3.5" />
                            Jotting Settings...
                          </span>
                          <span className="text-[10px] opacity-60 font-mono">Cmd+,</span>
                        </button>


                        <div className="my-1 border-t border-slate-200 dark:border-neutral-700/40" />

                        <button 
                          onClick={() => { onGoHome?.(); setActiveMenu(null); }}
                          className="w-full text-left px-3 py-1.5 flex items-center gap-2 hover:bg-indigo-600 hover:text-white transition-colors cursor-pointer"
                        >
                          <Home className="w-3.5 h-3.5 text-slate-500 dark:text-neutral-400" />
                          Dashboard
                        </button>

                        <button 
                          onClick={() => { 
                            setActiveMenu(null);
                            onDeleteDocument?.(currentDocument.id);
                          }}
                          className="w-full text-left px-3 py-1.5 flex items-center gap-2 text-rose-600 dark:text-rose-400 hover:bg-rose-600 hover:text-white transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          Delete Notebook
                        </button>

                        {onSignOut && (
                          <>
                            <div className="my-1 border-t border-slate-200 dark:border-neutral-700/40" />
                            <button
                              onClick={() => {
                                setActiveMenu(null);
                                onSignOut();
                              }}
                              className="w-full text-left px-3 py-1.5 flex items-center gap-2 text-slate-700 dark:text-neutral-300 hover:bg-rose-600 hover:text-white transition-colors cursor-pointer"
                            >
                              <LogOut className="w-3.5 h-3.5" />
                              Sign Out
                            </button>
                          </>
                        )}
                      </>
                    )}

                    {/* EDIT MENU */}
                    {menu === 'Edit' && (
                      <>
                        <button 
                          onClick={() => { onUndo ? onUndo() : document.execCommand('undo'); setActiveMenu(null); }}
                          disabled={!canUndo}
                          className="w-full text-left px-3 py-1.5 flex items-center justify-between hover:bg-indigo-600 hover:text-white transition-colors cursor-pointer disabled:opacity-40"
                        >
                          <span className="flex items-center gap-2">
                            <RotateCcw className="w-3.5 h-3.5 text-indigo-400" />
                            Undo
                          </span>
                          <span className="text-[10px] opacity-60 font-mono">Cmd+Z</span>
                        </button>

                        <button 
                          onClick={() => { onRedo ? onRedo() : document.execCommand('redo'); setActiveMenu(null); }}
                          disabled={!canRedo}
                          className="w-full text-left px-3 py-1.5 flex items-center justify-between hover:bg-indigo-600 hover:text-white transition-colors cursor-pointer disabled:opacity-40"
                        >
                          <span className="flex items-center gap-2">
                            <RotateCw className="w-3.5 h-3.5 text-indigo-400" />
                            Redo
                          </span>
                          <span className="text-[10px] opacity-60 font-mono">Cmd+Shift+Z</span>
                        </button>

                        <div className="my-1 border-t border-slate-200 dark:border-neutral-700/40" />

                        <div className="px-3 py-1 text-[10px] font-bold text-slate-500 dark:text-neutral-400 uppercase tracking-wider">
                          Formatting Shortcuts
                        </div>

                        <div className="px-3 py-1 flex items-center justify-between text-slate-700 dark:text-neutral-300 text-[11px]">
                          <span>Bold</span>
                          <span className="text-[10px] opacity-60 font-mono">Cmd+B</span>
                        </div>
                        <div className="px-3 py-1 flex items-center justify-between text-slate-700 dark:text-neutral-300 text-[11px]">
                          <span>Italic</span>
                          <span className="text-[10px] opacity-60 font-mono">Cmd+I</span>
                        </div>
                        <div className="px-3 py-1 flex items-center justify-between text-slate-700 dark:text-neutral-300 text-[11px]">
                          <span>Underline</span>
                          <span className="text-[10px] opacity-60 font-mono">Cmd+U</span>
                        </div>
                        <div className="px-3 py-1 flex items-center justify-between text-slate-700 dark:text-neutral-300 text-[11px]">
                          <span>Paste Image / Data</span>
                          <span className="text-[10px] opacity-60 font-mono">Cmd+V</span>
                        </div>

                        <div className="my-1 border-t border-slate-200 dark:border-neutral-700/40" />

                        <button 
                          onClick={() => { onToggleSearch?.(); setActiveMenu(null); }}
                          className="w-full text-left px-3 py-1.5 flex items-center justify-between hover:bg-indigo-600 hover:text-white transition-colors cursor-pointer"
                        >
                          <span className="flex items-center gap-2">
                            <Search className="w-3.5 h-3.5 text-amber-400" />
                            Find & Replace
                          </span>
                          <span className="text-[10px] opacity-60 font-mono">Cmd+F</span>
                        </button>

                        <button 
                          onClick={() => { onAddBlock?.('paragraph'); setActiveMenu(null); }}
                          className="w-full text-left px-3 py-1.5 flex items-center justify-between hover:bg-indigo-600 hover:text-white transition-colors cursor-pointer"
                        >
                          <span className="flex items-center gap-2">
                            <Plus className="w-3.5 h-3.5 text-emerald-400" />
                            Add Paragraph Block
                          </span>
                          <span className="text-[10px] opacity-60 font-mono">Ctrl+Shift+Enter</span>
                        </button>
                      </>
                    )}

                    {/* VIEW MENU */}
                    {menu === 'View' && (
                      <>
                        <button 
                          onClick={() => { onSetViewMode?.('edit'); setActiveMenu(null); }}
                          className="w-full text-left px-3 py-1.5 flex items-center justify-between hover:bg-indigo-600 hover:text-white transition-colors cursor-pointer"
                        >
                          <span className="flex items-center gap-2">
                            <Edit3 className="w-3.5 h-3.5 text-emerald-400" />
                            Edit View Mode
                          </span>
                          {viewMode === 'edit' && <Check className="w-3.5 h-3.5 text-indigo-400" />}
                        </button>

                        <button 
                          onClick={() => { onSetViewMode?.('reading'); setActiveMenu(null); }}
                          className="w-full text-left px-3 py-1.5 flex items-center justify-between hover:bg-indigo-600 hover:text-white transition-colors cursor-pointer"
                        >
                          <span className="flex items-center gap-2">
                            <Eye className="w-3.5 h-3.5 text-blue-400" />
                            Reading / Preview Mode
                          </span>
                          {viewMode === 'reading' && <Check className="w-3.5 h-3.5 text-indigo-400" />}
                        </button>

                        <button 
                          onClick={() => { onSetViewMode?.('mindmap'); setActiveMenu(null); }}
                          className="w-full text-left px-3 py-1.5 flex items-center justify-between hover:bg-indigo-600 hover:text-white transition-colors cursor-pointer"
                        >
                          <span className="flex items-center gap-2">
                            <GitFork className="w-3.5 h-3.5 text-amber-400" />
                            Interactive Mindmap Mode
                          </span>
                          {viewMode === 'mindmap' && <Check className="w-3.5 h-3.5 text-indigo-400" />}
                        </button>

                        <div className="my-1 border-t border-slate-200 dark:border-neutral-700/40" />

                        <button 
                          onClick={() => { onToggleLeftPanel?.(); setActiveMenu(null); }}
                          className="w-full text-left px-3 py-1.5 flex items-center justify-between hover:bg-indigo-600 hover:text-white transition-colors cursor-pointer"
                        >
                          <span className="flex items-center gap-2">
                            <PanelLeft className="w-3.5 h-3.5 text-purple-400" />
                            Sources Context Panel (Left)
                          </span>
                          {isLeftPanelOpen && <Check className="w-3.5 h-3.5 text-indigo-400" />}
                        </button>

                        <button
                          onClick={() => { onToggleRightPanel?.(); setActiveMenu(null); }}
                          className="w-full text-left px-3 py-1.5 flex items-center justify-between hover:bg-indigo-600 hover:text-white transition-colors cursor-pointer"
                        >
                          <span className="flex items-center gap-2">
                            <PanelRight className="w-3.5 h-3.5 text-indigo-500 dark:text-indigo-400" />
                            AI &amp; Tools Panel (Right)
                          </span>
                          {isRightPanelOpen && <Check className="w-3.5 h-3.5 text-indigo-500 dark:text-indigo-400" />}
                        </button>

                        {onOpenFlashcards && (
                          <button
                            onClick={() => { onOpenFlashcards(); setActiveMenu(null); }}
                            className="w-full text-left px-3 py-1.5 flex items-center justify-between hover:bg-indigo-600 hover:text-white transition-colors cursor-pointer"
                          >
                            <span className="flex items-center gap-2">
                              <Layers className="w-3.5 h-3.5 text-indigo-400" />
                              Study Flashcards Deck
                            </span>
                          </button>
                        )}

                        <button 
                          onClick={() => { onToggleRuler?.(); setActiveMenu(null); }}
                          className="w-full text-left px-3 py-1.5 flex items-center justify-between hover:bg-indigo-600 hover:text-white transition-colors cursor-pointer"
                        >
                          <span className="flex items-center gap-2">
                            <Ruler className="w-3.5 h-3.5 text-amber-400" />
                            Document Ruler
                          </span>
                          {isRulerVisible && <Check className="w-3.5 h-3.5 text-indigo-400" />}
                        </button>

                        <button
                          onClick={() => { onToggleBlockBorders?.(); setActiveMenu(null); }}
                          className="w-full text-left px-3 py-1.5 flex items-center justify-between hover:bg-indigo-600 hover:text-white transition-colors cursor-pointer"
                          title="When turned off, removes block borders and padding when idle; focused block still shows its border while editing"
                        >
                          <span className="flex items-center gap-2">
                            <Square className="w-3.5 h-3.5 text-sky-400" />
                            Show Block Borders
                          </span>
                          {showBlockBorders && <Check className="w-3.5 h-3.5 text-indigo-400" />}
                        </button>

                        {onTogglePropertiesInReadingMode && (
                          <button
                            onClick={() => { onTogglePropertiesInReadingMode(); setActiveMenu(null); }}
                            className="w-full text-left px-3 py-1.5 flex items-center justify-between hover:bg-indigo-600 hover:text-white transition-colors cursor-pointer group/item"
                            title="Show or hide document properties and tags while viewing in Reading Mode"
                          >
                            <span className="flex items-center gap-2 min-w-0">
                              <Tag className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                              <span className="truncate">Properties in Reading Mode</span>
                            </span>
                            {showPropertiesInReadingMode && <Check className="w-3.5 h-3.5 text-indigo-400 group-hover/item:text-white shrink-0" />}
                          </button>
                        )}

                        {onOpenPropertiesExplorer && (
                          <button
                            onClick={() => { onOpenPropertiesExplorer(); setActiveMenu(null); }}
                            className="w-full text-left px-3 py-1.5 flex items-center justify-between hover:bg-indigo-600 hover:text-white transition-colors cursor-pointer"
                            title="Browse all document properties, status fields, and tags across the workspace"
                          >
                            <span className="flex items-center gap-2">
                              <FolderKanban className="w-3.5 h-3.5 text-cyan-400" />
                              Properties &amp; Tags Explorer
                            </span>
                          </button>
                        )}

                        <button
                          onClick={() => {
                            window.dispatchEvent(new Event('jotting:open-ui-customizer'));
                            setActiveMenu(null);
                          }}
                          className="w-full text-left px-3 py-1.5 flex items-center justify-between hover:bg-indigo-600 hover:text-white transition-colors cursor-pointer"
                          title="Customize heading placement, font, height, action buttons (Export PDF / Cover), and page UI"
                        >
                          <span className="flex items-center gap-2">
                            <Sliders className="w-3.5 h-3.5 text-emerald-400" />
                            Page &amp; UI Craft Studio...
                          </span>
                        </button>

                        {onOpenThemeStudio && (
                          <button
                            onClick={() => { onOpenThemeStudio(); setActiveMenu(null); }}
                            className="w-full text-left px-3 py-1.5 flex items-center justify-between hover:bg-indigo-600 hover:text-white transition-colors cursor-pointer"
                          >
                            <span className="flex items-center gap-2">
                              <Palette className="w-3.5 h-3.5 text-indigo-400" />
                              Workspace Themes &amp; Generator
                            </span>
                          </button>
                        )}

                        <div className="my-1 border-t border-slate-200 dark:border-neutral-700/40" />

                        <div className="px-3 py-1 text-[10px] font-bold text-amber-600 dark:text-amber-400 uppercase tracking-wider flex items-center gap-1">
                          <Ruler className="w-3 h-3" /> Page Layout & Ruler
                        </div>

                        {/* Page Width Options */}
                        <div className="px-3 py-1 space-y-1">
                          <div className="text-[10px] text-slate-500 dark:text-neutral-400 font-semibold">Page Width Mode:</div>
                          <div className="grid grid-cols-3 gap-1 text-[10px] font-bold">
                            <button
                              onClick={() => { setPageMode('standard'); setActiveMenu(null); }}
                              className={`py-0.5 rounded border text-center transition-colors cursor-pointer ${pageMode === 'standard' ? 'bg-indigo-600 text-white border-indigo-500' : 'bg-slate-100 dark:bg-black/40 text-slate-700 dark:text-neutral-400 border-slate-200 dark:border-neutral-700 hover:bg-slate-200 dark:hover:text-white'}`}
                            >
                              Standard
                            </button>
                            <button
                              onClick={() => { setPageMode('wide'); setActiveMenu(null); }}
                              className={`py-0.5 rounded border text-center transition-colors cursor-pointer ${pageMode === 'wide' ? 'bg-indigo-600 text-white border-indigo-500' : 'bg-slate-100 dark:bg-black/40 text-slate-700 dark:text-neutral-400 border-slate-200 dark:border-neutral-700 hover:bg-slate-200 dark:hover:text-white'}`}
                            >
                              Wide
                            </button>
                            <button
                              onClick={() => { setPageMode('full'); setActiveMenu(null); }}
                              className={`py-0.5 rounded border text-center transition-colors cursor-pointer ${pageMode === 'full' ? 'bg-emerald-600 text-white border-emerald-500' : 'bg-slate-100 dark:bg-black/40 text-slate-700 dark:text-neutral-400 border-slate-200 dark:border-neutral-700 hover:bg-slate-200 dark:hover:text-white'}`}
                            >
                              Full
                            </button>
                          </div>
                        </div>

                        {/* Ruler Units Options */}
                        <div className="px-3 py-1 space-y-1">
                          <div className="text-[10px] text-slate-500 dark:text-neutral-400 font-semibold">Measurement Unit:</div>
                          <div className="grid grid-cols-3 gap-1 text-[10px] font-bold">
                            <button
                              onClick={() => { setUnit('px'); setActiveMenu(null); }}
                              className={`py-0.5 rounded border text-center transition-colors cursor-pointer ${unit === 'px' ? 'bg-indigo-600 text-white border-indigo-500' : 'bg-slate-100 dark:bg-black/40 text-slate-700 dark:text-neutral-400 border-slate-200 dark:border-neutral-700 hover:bg-slate-200 dark:hover:text-white'}`}
                            >
                              Pixels
                            </button>
                            <button
                              onClick={() => { setUnit('inches'); setActiveMenu(null); }}
                              className={`py-0.5 rounded border text-center transition-colors cursor-pointer ${unit === 'inches' ? 'bg-indigo-600 text-white border-indigo-500' : 'bg-slate-100 dark:bg-black/40 text-slate-700 dark:text-neutral-400 border-slate-200 dark:border-neutral-700 hover:bg-slate-200 dark:hover:text-white'}`}
                            >
                              Inches
                            </button>
                            <button
                              onClick={() => { setUnit('cm'); setActiveMenu(null); }}
                              className={`py-0.5 rounded border text-center transition-colors cursor-pointer ${unit === 'cm' ? 'bg-indigo-600 text-white border-indigo-500' : 'bg-slate-100 dark:bg-black/40 text-slate-700 dark:text-neutral-400 border-slate-200 dark:border-neutral-700 hover:bg-slate-200 dark:hover:text-white'}`}
                            >
                              CM
                            </button>
                          </div>
                        </div>

                        {/* Quick Sizing Actions */}
                        <div className="px-3 py-1 space-y-1">
                          <div className="text-[10px] text-slate-500 dark:text-neutral-400 font-semibold">Quick Sizing Actions:</div>
                          <div className="grid grid-cols-2 gap-1 text-[10px] font-bold">
                            <button
                              onClick={() => { onFitFullDocWidth?.(); setActiveMenu(null); }}
                              className="py-1 px-1.5 bg-indigo-50 dark:bg-indigo-950 hover:bg-indigo-100 dark:hover:bg-indigo-900 border border-indigo-200 dark:border-indigo-500/40 text-indigo-700 dark:text-indigo-200 rounded flex items-center justify-center gap-1 cursor-pointer"
                            >
                              <Maximize2 className="w-3 h-3 text-indigo-600 dark:text-indigo-400" />
                              Fit to Page
                            </button>

                            <button
                              onClick={() => { onFullBleedWidth?.(); setActiveMenu(null); }}
                              className="py-1 px-1.5 bg-amber-50 dark:bg-amber-950 hover:bg-amber-100 dark:hover:bg-amber-900 border border-amber-200 dark:border-amber-500/40 text-amber-800 dark:text-amber-200 rounded flex items-center justify-center gap-1 cursor-pointer"
                            >
                              <AlignJustify className="w-3 h-3 text-amber-600 dark:text-amber-400" />
                              Full Bleed
                            </button>

                            <button
                              onClick={() => { onApplyMarginToAllBlocks?.(); setActiveMenu(null); }}
                              className="py-1 px-1.5 bg-emerald-50 dark:bg-emerald-950 hover:bg-emerald-100 dark:hover:bg-emerald-900 border border-emerald-200 dark:border-emerald-500/40 text-emerald-800 dark:text-emerald-200 rounded flex items-center justify-center gap-1 cursor-pointer"
                            >
                              <CheckCheck className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                              Apply All
                            </button>

                            <button
                              onClick={() => { onResetAllBlockMargins?.(); setActiveMenu(null); }}
                              className="py-1 px-1.5 bg-slate-100 dark:bg-neutral-800 hover:bg-slate-200 dark:hover:bg-neutral-700 border border-slate-200 dark:border-neutral-700 text-slate-700 dark:text-neutral-300 rounded flex items-center justify-center gap-1 cursor-pointer"
                            >
                              <RotateCcw className="w-3 h-3" />
                              Reset
                            </button>
                          </div>
                        </div>

                        {onOpenHotkeys && (
                          <button
                            onClick={() => { onOpenHotkeys(); setActiveMenu(null); }}
                            className="w-full text-left px-3 py-1.5 flex items-center justify-between hover:bg-indigo-600 hover:text-white transition-colors cursor-pointer"
                          >
                            <span className="flex items-center gap-2">
                              <BookOpen className="w-3.5 h-3.5 text-indigo-400" />
                              Markdown Manual &amp; Hotkeys
                            </span>
                            <span className="text-[10px] opacity-60 font-mono">⌘H</span>
                          </button>
                        )}
                      </>
                    )}

                    {/* INSERT MENU */}
                    {menu === 'Insert' && (
                      <>
                        <button 
                          onClick={() => { onAddBlock?.('heading'); setActiveMenu(null); }}
                          className="w-full text-left px-3 py-1.5 flex items-center gap-2 hover:bg-indigo-600 hover:text-white transition-colors cursor-pointer"
                        >
                          <Heading className="w-3.5 h-3.5 text-indigo-400" />
                          Heading Title
                        </button>

                        <button 
                          onClick={() => { onAddBlock?.('banner'); setActiveMenu(null); }}
                          className="w-full text-left px-3 py-1.5 flex items-center gap-2 hover:bg-indigo-600 hover:text-white transition-colors cursor-pointer"
                        >
                          <ImageIcon className="w-3.5 h-3.5 text-amber-400" />
                          Banner Cover Block
                        </button>

                        <button 
                          onClick={() => { onAddBlock?.('paragraph'); setActiveMenu(null); }}
                          className="w-full text-left px-3 py-1.5 flex items-center gap-2 hover:bg-indigo-600 hover:text-white transition-colors cursor-pointer"
                        >
                          <FileText className="w-3.5 h-3.5 text-emerald-400" />
                          Paragraph Text
                        </button>

                        <button 
                          onClick={() => { onAddBlock?.('latex'); setActiveMenu(null); }}
                          className="w-full text-left px-3 py-1.5 flex items-center gap-2 hover:bg-indigo-600 hover:text-white transition-colors cursor-pointer"
                        >
                          <span className="font-serif italic font-bold text-amber-400 text-xs w-3.5 text-center">f(x)</span>
                          KaTeX Math Equation Block
                        </button>

                        <button 
                          onClick={() => { onAddBlock?.('code'); setActiveMenu(null); }}
                          className="w-full text-left px-3 py-1.5 flex items-center gap-2 hover:bg-indigo-600 hover:text-white transition-colors cursor-pointer"
                        >
                          <Code className="w-3.5 h-3.5 text-sky-400" />
                          Multi-Language Code Runner
                        </button>

                        <button 
                          onClick={() => { onAddBlock?.('table'); setActiveMenu(null); }}
                          className="w-full text-left px-3 py-1.5 flex items-center gap-2 hover:bg-indigo-600 hover:text-white transition-colors cursor-pointer"
                        >
                          <Table className="w-3.5 h-3.5 text-purple-400" />
                          Data Table Block
                        </button>

                        <button 
                          onClick={() => { onAddBlock?.('callout'); setActiveMenu(null); }}
                          className="w-full text-left px-3 py-1.5 flex items-center gap-2 hover:bg-indigo-600 hover:text-white transition-colors cursor-pointer"
                        >
                          <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                          Callout / Highlight Box
                        </button>

                        <button 
                          onClick={() => { onAddBlock?.('image'); setActiveMenu(null); }}
                          className="w-full text-left px-3 py-1.5 flex items-center gap-2 hover:bg-indigo-600 hover:text-white transition-colors cursor-pointer"
                        >
                          <ImageIcon className="w-3.5 h-3.5 text-pink-400" />
                          Image & Diagram Asset
                        </button>


                        <button 
                          onClick={() => { onAddBlock?.('pagebreak'); setActiveMenu(null); }}
                          className="w-full text-left px-3 py-1.5 flex items-center gap-2 hover:bg-indigo-600 hover:text-white transition-colors cursor-pointer"
                        >
                          <Layers className="w-3.5 h-3.5 text-neutral-400" />
                          Page Break Line
                        </button>

                        <button 
                          onClick={() => { onAddBlock?.('quote'); setActiveMenu(null); }}
                          className="w-full text-left px-3 py-1.5 flex items-center gap-2 hover:bg-indigo-600 hover:text-white transition-colors cursor-pointer"
                        >
                          <Quote className="w-3.5 h-3.5 text-violet-400" />
                          Quote Block
                        </button>

                        <button 
                          onClick={() => { onAddBlock?.('question'); setActiveMenu(null); }}
                          className="w-full text-left px-3 py-1.5 flex items-center gap-2 hover:bg-indigo-600 hover:text-white transition-colors cursor-pointer"
                        >
                          <HelpCircle className="w-3.5 h-3.5 text-blue-400" />
                          Collapsible Question Block
                        </button>

                        <button 
                          onClick={() => { onAddBlock?.('interactive'); setActiveMenu(null); }}
                          className="w-full text-left px-3 py-1.5 flex items-center gap-2 hover:bg-indigo-600 hover:text-white transition-colors cursor-pointer"
                        >
                          <FileCode className="w-3.5 h-3.5 text-sky-400" />
                          Preview Block (HTML/CSS/JS)
                        </button>

                        <button 
                          onClick={() => { onAddBlock?.('audio'); setActiveMenu(null); }}
                          className="w-full text-left px-3 py-1.5 flex items-center justify-between hover:bg-indigo-600 hover:text-white transition-colors cursor-pointer"
                        >
                          <span className="flex items-center gap-2">
                            <Mic className="w-3.5 h-3.5 text-rose-500 dark:text-rose-400" />
                            Live Voice Transcriber
                          </span>
                          <span className="text-[10px] opacity-60 font-mono">/voice</span>
                        </button>
                      </>
                    )}
                  </div>
                </AnchoredPortal>
              </div>
            );
          })}
        </div>



      {/* System Diagnostic & Environment Health Modal */}
      <SystemDiagnosticModal
        isOpen={isDiagModalOpen}
        onClose={() => setIsDiagModalOpen(false)}
      />

      {/* Dedicated Print-Optimized PDF Export Modal */}
      <PdfExportModal
        isOpen={isPdfExportModalOpen}
        document={currentDocument}
        onClose={() => setIsPdfExportModalOpen(false)}
        onInsertPageBreak={() => onAddBlock?.('pagebreak')}
      />
    </div>
  );
};
