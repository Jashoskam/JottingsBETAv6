import React, { useState, useMemo, useRef, useEffect } from 'react';
import { 
  Folder, 
  FolderOpen,
  FolderPlus, 
  FileText, 
  FilePlus, 
  Search, 
  Bookmark, 
  Info, 
  Share2, 
  List, 
  Settings,
  ArrowUpDown, 
  ChevronRight, 
  ChevronDown, 
  Plus, 
  X, 
  Edit3, 
  Trash2, 
  Star, 
  Clock, 
  Tag, 
  Link2, 
  Calendar, 
  Terminal, 
  Layers, 
  Sparkles,
  PanelRightClose,
  PanelLeftOpen,
  PanelLeftClose,
  Puzzle,
  BarChart2,
  FileCheck,
  LayoutGrid,
  BookOpen,
  GitFork,
  User,
  Bot,
  Home,
  Key,
  ChevronsUpDown,
  ExternalLink,
  LogOut,
  Check,
  ListOrdered,
} from 'lucide-react';
import {
  TocTreeNode,
  buildNestedTocTree,
  extractDocumentHeadings,
  scrollToTocHeading,
} from '../utils/tocParser';
import { JotDocument, ContentBlock, BlockType, PlanTier, UnisonUser } from '../types';
import { DocumentMenuBar } from './DocumentMenuBar';
import { RealtimeFileExplorer } from './RealtimeFileExplorer';
import { WorkspaceContextPanel } from './WorkspaceContextPanel';
import { computeBacklinks, extractWikilinks, isMarkdownJottingDoc } from '../utils/wikilinkParser';
import { resolveSyncUserId } from '../lib/supabase';
import { getRealtimeTreeStorageKey } from '../utils/offlineStorage';
import { workspaceSearchIndex, SearchHit } from '../utils/searchEngine';
import { AnchoredPortal } from './AnchoredPortal';

export type LeftSidebarTab = 'files' | 'context' | 'search' | 'bookmarks' | 'outline' | 'info';

export interface JottingRightSidebarProps {
  currentDocument?: JotDocument;
  activeDocId?: string;
  allDocs?: JotDocument[];
  onSelectDocument?: (docId: string, options?: { preserveReadingMode?: boolean }) => void;
  onCreateDocument?: (
    title: string,
    workspaceId?: string,
    initialMarkdown?: string
  ) => Promise<JotDocument | void> | JotDocument | void;
  onOpenReferenceFile?: (node: any) => void;
  onDeleteDocument?: (docId: string) => void;
  onRenameDocument?: (docId: string, newTitle: string) => void;
  onBulkDeleteDocuments?: (docIds: string[]) => void;
  onBulkMoveDocuments?: (docIds: string[], targetWorkspaceId: string) => void;
  workspaces?: any[];
  activeWorkspaceId?: string;
  onSelectWorkspace?: (wsId: string) => void;
  onCreateWorkspace?: (name: string) => void;
  onRenameWorkspace?: (wsId: string, newName: string) => void;
  onDeleteWorkspace?: (wsId: string) => void;
  onTogglePanel?: () => void;
  onAddBlockToDoc?: (type: ContentBlock['type'], content: string) => void;
  isCollapsed?: boolean;

  // Menu bar & topbar props forwarded
  userPlan?: PlanTier;
  user?: UnisonUser | null;
  syncStatus?: 'synced' | 'syncing' | 'offline' | 'error' | 'idle' | 'saved' | 'saving';
  onOpenUnisonAccount?: () => void;
  onSignOut?: () => void;
  onOpenPlanModal?: () => void;
  theme?: 'dark' | 'light';
  viewMode?: 'edit' | 'reading' | 'mindmap' | 'graph';
  onSetViewMode?: (mode: 'edit' | 'reading' | 'mindmap' | 'graph', targetDocId?: string) => void;
  activeTab?: LeftSidebarTab;
  onActiveTabChange?: (tab: LeftSidebarTab) => void;
  workspaceContextDocIds?: string[];
  onUpdateWorkspaceContextDocIds?: (nextDocIds: string[]) => void;
  onToggleTheme?: () => void;
  onUpdateTags?: (tags: string[]) => void;
  onSaveDocumentJson?: () => void;
  onSaveDocumentMarkdown?: () => void;
  onLoadDocumentFile?: (file: File) => void;
  isRightPanelOpen?: boolean;
  onToggleRightPanel?: () => void;
  onGoHome?: () => void;
  onOpenVersionHistory?: () => void;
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
  onUpdatePageLayout?: (layout: import('../types').DocumentPageLayout) => void;
  onOpenJottingLabs?: () => void;
  onOpenPluginsModal?: () => void;
  onOpenSettingsModal?: () => void;
  canUndo?: boolean;
  canRedo?: boolean;
  onUndo?: () => void;
  onRedo?: () => void;
  onCreateWorkspaceDir?: (workspaceName: string) => void;
  bookmarkedDocIds?: string[];
  onToggleBookmark?: (docId: string) => void;
  trashedCount?: number;
  onOpenTrashBin?: () => void;
  onCreateDailyNote?: () => void;
  dailyNotesEnabled?: boolean;
}

export const JottingRightSidebar: React.FC<JottingRightSidebarProps> = React.memo(({
  currentDocument,
  activeDocId,
  allDocs = [],
  onSelectDocument = () => {},
  onCreateDocument = () => {},
  onOpenReferenceFile,
  onDeleteDocument,
  onRenameDocument,
  onBulkDeleteDocuments,
  onBulkMoveDocuments,
  workspaces = [],
  activeWorkspaceId,
  onSelectWorkspace,
  onCreateWorkspace,
  onRenameWorkspace,
  onDeleteWorkspace,
  onTogglePanel,
  onAddBlockToDoc,
  isCollapsed = false,
  userPlan = 'developer',
  user,
  syncStatus,
  onOpenUnisonAccount,
  onSignOut,
  onOpenPlanModal,
  theme = 'dark',
  viewMode = 'edit',
  onSetViewMode,
  activeTab: controlledActiveTab,
  onActiveTabChange,
  workspaceContextDocIds = [],
  onUpdateWorkspaceContextDocIds,
  onToggleTheme,
  onUpdateTags,
  onSaveDocumentJson,
  onSaveDocumentMarkdown,
  onLoadDocumentFile,
  isRightPanelOpen = false,
  onToggleRightPanel,
  onGoHome,
  onOpenVersionHistory,
  onOpenTemplateGallery,
  onOpenAdvancedLayout,
  onCreateDailyNote,
  dailyNotesEnabled = true,
  onAddBlock,
  onToggleSearch,
  onOpenHotkeys,
  onOpenAiChat,
  onOpenImagenModal,
  onOpenCodeRunner,
  onOpenFlashcards,
  onGenerateFlashcards,
  onOpenSimulator,
  isRulerVisible,
  onToggleRuler,
  showDetailedRuler,
  onToggleDetailedRuler,
  showBlockBorders = true,
  onToggleBlockBorders,
  showPropertiesInReadingMode = true,
  onTogglePropertiesInReadingMode,
  onOpenPropertiesExplorer,
  onOpenThemeStudio,
  onUpdatePageLayout,
  onOpenJottingLabs,
  onOpenPluginsModal,
  onOpenSettingsModal,
  canUndo = false,
  canRedo = false,
  onUndo,
  onRedo,
  onCreateWorkspaceDir,
  bookmarkedDocIds: controlledBookmarkedDocIds,
  onToggleBookmark,
  trashedCount = 0,
  onOpenTrashBin,
}) => {
  const [internalActiveTab, setInternalActiveTab] = useState<LeftSidebarTab>('files');
  const activeTab = controlledActiveTab ?? internalActiveTab;
  const setActiveTab = (next: LeftSidebarTab) => {
    setInternalActiveTab(next);
    onActiveTabChange?.(next);
  };
  const [collapsedOutlineNodes, setCollapsedOutlineNodes] = useState<Record<string, boolean>>({});
  const [searchQuery, setSearchQuery] = useState('');
  const [sortOrder, setSortOrder] = useState<'a-z' | 'z-a' | 'modified' | 'created'>('a-z');
  const [editingWsId, setEditingWsId] = useState<string | null>(null);
  const [editingWsName, setEditingWsName] = useState('');
  const [localBookmarkedDocIds, setLocalBookmarkedDocIds] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem('jotting_bookmarked_docs');
      return saved ? JSON.parse(saved) : ['doc-adversity-paradox', 'doc-welcome'];
    } catch {
      return ['doc-adversity-paradox', 'doc-welcome'];
    }
  });

  const bookmarkedDocIds = controlledBookmarkedDocIds ?? localBookmarkedDocIds;

  // Inline file creation trigger forwarded to RealtimeFileExplorer (no modal dialog)
  const [inlineCreateRequest, setInlineCreateRequest] = useState<{
    nonce: number;
    preferJottingsFolder?: boolean;
  } | null>(null);

  const triggerInlineNewFile = () => {
    setActiveTab('files');
    setInlineCreateRequest({ nonce: Date.now(), preferJottingsFolder: true });
  };

  // Left Sidebar Workspace Switcher Popover
  const [isSidebarWsMenuOpen, setIsSidebarWsMenuOpen] = useState(false);
  const [sidebarQuickWsName, setSidebarQuickWsName] = useState('');
  const sidebarWsBtnRef = useRef<HTMLButtonElement>(null);
  const sidebarWsPortalRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isSidebarWsMenuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        (!sidebarWsBtnRef.current || !sidebarWsBtnRef.current.contains(target)) &&
        (!sidebarWsPortalRef.current || !sidebarWsPortalRef.current.contains(target))
      ) {
        setIsSidebarWsMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', handleOutside);
    return () => window.removeEventListener('mousedown', handleOutside);
  }, [isSidebarWsMenuOpen]);

  const activeWorkspaceObj =
    workspaces.find((w) => w.id === activeWorkspaceId) || workspaces[0];

  // Toggle Bookmark
  const toggleBookmark = (id: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    if (onToggleBookmark) {
      onToggleBookmark(id);
      return;
    }
    setLocalBookmarkedDocIds((prev) => {
      const updated = prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id];
      localStorage.setItem('jotting_bookmarked_docs', JSON.stringify(updated));
      return updated;
    });
  };

  // Sort Documents
  const sortedDocs = useMemo(() => {
    let docs = [...allDocs];
    if (searchQuery.trim() && (activeTab === 'files' || activeTab === 'search')) {
      docs = docs.filter(
        (d) =>
          d.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
          d.blocks.some((b) => (b.content || '').toLowerCase().includes(searchQuery.toLowerCase()))
      );
    }

    if (sortOrder === 'a-z') {
      return docs.sort((a, b) => a.title.localeCompare(b.title));
    } else if (sortOrder === 'z-a') {
      return docs.sort((a, b) => b.title.localeCompare(a.title));
    } else if (sortOrder === 'modified') {
      return docs.sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
    } else if (sortOrder === 'created') {
      return docs.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    }
    return docs;
  }, [allDocs, searchQuery, sortOrder, activeTab]);

  // Inverted-token Full-Text Search across notes + uploaded reference files
  const fullTextSearchHits = useMemo<SearchHit[]>(() => {
    const cleanQ = searchQuery.trim();
    if (!cleanQ || activeTab !== 'search') return [];
    let refNodes: any[] = [];
    try {
      const uid = resolveSyncUserId(user?.id);
      const rawTree = uid ? localStorage.getItem(getRealtimeTreeStorageKey(uid)) : null;
      if (rawTree) {
        const parsed = JSON.parse(rawTree);
        if (Array.isArray(parsed)) {
          refNodes = parsed.filter(
            (n: any) =>
              n &&
              n.type === 'file' &&
              !n.isJottingFile &&
              typeof n.id === 'string' &&
              !n.id.startsWith('jotting-doc-')
          );
        }
      }
    } catch {}
    workspaceSearchIndex.rebuild(allDocs, refNodes);
    return workspaceSearchIndex.search(cleanQ, {
      limit: 30,
      includeReferenceFiles: true,
    });
  }, [searchQuery, activeTab, allDocs, user?.id]);

  // Bookmarked docs list
  const bookmarkedDocs = useMemo(() => {
    return allDocs.filter((d) => bookmarkedDocIds.includes(d.id));
  }, [allDocs, bookmarkedDocIds]);

  // Calculate file statistics for current document
  const fileStats = useMemo(() => {
    if (!currentDocument) {
      return { words: 0, characters: 0, blocksCount: 0, sizeKb: '0 KB', readTimeMin: 1 };
    }
    let totalText = currentDocument.title + ' ';
    (currentDocument.blocks || []).forEach((b) => {
      totalText += (b.content || '') + ' ' + (b.bannerTitle || '') + ' ';
    });

    const cleanText = totalText.replace(/<[^>]*>?/gm, '').trim();
    const words = cleanText ? cleanText.split(/\s+/).length : 0;
    const characters = cleanText.length;
    const blocksCount = currentDocument.blocks?.length || 0;
    const sizeKb = `${(characters / 1024).toFixed(2)} KB`;
    const readTimeMin = Math.max(1, Math.ceil(words / 200));

    return { words, characters, blocksCount, sizeKb, readTimeMin };
  }, [currentDocument]);

  // Document Headings Outline (includes heading blocks + #/##/### inside paragraphs)
  const headings = useMemo(() => {
    if (!currentDocument) return [];
    return extractDocumentHeadings(currentDocument.blocks || []);
  }, [currentDocument]);

  const headingTree = useMemo(() => {
    return buildNestedTocTree(headings);
  }, [headings]);

  // File creation and renaming now run inline inside RealtimeFileExplorer's directory tree.

  // RENDER COLLAPSED SLIM STRIP (Matching Right Sidebar collapsed aesthetics)
  if (isCollapsed) {
    return (
      <aside className="w-[48px] bg-[#0c0d12] border-r border-neutral-800/80 flex flex-col items-center py-2 shrink-0 select-none text-neutral-300 font-sans h-full relative shadow-xl justify-between">
        <div className="flex flex-col items-center gap-1.5 w-full">
          <button
            data-guide-target="sidebar-expand"
            onClick={onTogglePanel}
            className="p-1.5 text-neutral-400 hover:text-white hover:bg-neutral-800 rounded-lg cursor-pointer transition-colors"
            title="Expand Left Sidebar (Ctrl+\)"
          >
            <PanelLeftOpen className="w-4 h-4" />
          </button>

          <div className="w-6 h-[1px] bg-neutral-800 my-1" />

          <button
            onClick={() => { onTogglePanel?.(); setActiveTab('files'); }}
            className={`p-1.5 rounded-lg transition-all cursor-pointer ${
              activeTab === 'files' ? 'bg-neutral-800 text-white border border-neutral-700/80 shadow-sm' : 'text-neutral-400 hover:text-neutral-200 hover:bg-neutral-900'
            }`}
            title="Files Explorer"
          >
            <Folder className="w-4 h-4" />
          </button>

          <button
            onClick={() => { onTogglePanel?.(); setActiveTab('context'); }}
            className={`p-1.5 rounded-lg transition-all cursor-pointer relative ${
              activeTab === 'context' ? 'bg-indigo-600/30 text-indigo-300 border border-indigo-500/50 shadow-sm' : 'text-neutral-400 hover:text-neutral-200 hover:bg-neutral-900'
            }`}
            title="Workspace Context (Reading Sequence)"
          >
            <ListOrdered className="w-4 h-4" />
            {workspaceContextDocIds.length > 0 && (
              <span className="absolute -top-0.5 -right-0.5 min-w-[13px] h-[13px] px-0.5 rounded-full bg-indigo-600 text-[8px] font-bold text-white flex items-center justify-center tabular-nums">
                {workspaceContextDocIds.length > 9 ? '9+' : workspaceContextDocIds.length}
              </span>
            )}
          </button>

          <button
            onClick={() => { onTogglePanel?.(); setActiveTab('search'); }}
            className={`p-1.5 rounded-lg transition-all cursor-pointer ${
              activeTab === 'search' ? 'bg-neutral-800 text-white border border-neutral-700/80 shadow-sm' : 'text-neutral-400 hover:text-neutral-200 hover:bg-neutral-900'
            }`}
            title="Search Vault"
          >
            <Search className="w-4 h-4" />
          </button>

          <button
            onClick={() => { onTogglePanel?.(); setActiveTab('bookmarks'); }}
            className={`p-1.5 rounded-lg transition-all cursor-pointer ${
              activeTab === 'bookmarks' ? 'bg-neutral-800 text-white border border-neutral-700/80 shadow-sm' : 'text-neutral-400 hover:text-neutral-200 hover:bg-neutral-900'
            }`}
            title="Bookmarks"
          >
            <Bookmark className="w-4 h-4" />
          </button>

          <button
            onClick={() => { onTogglePanel?.(); setActiveTab('outline'); }}
            className={`p-1.5 rounded-lg transition-all cursor-pointer ${
              activeTab === 'outline' ? 'bg-neutral-800 text-white border border-neutral-700/80 shadow-sm' : 'text-neutral-400 hover:text-neutral-200 hover:bg-neutral-900'
            }`}
            title="Outline"
          >
            <List className="w-4 h-4" />
          </button>

          <button
            onClick={() => { onTogglePanel?.(); setActiveTab('info'); }}
            className={`p-1.5 rounded-lg transition-all cursor-pointer ${
              activeTab === 'info' ? 'bg-neutral-800 text-white border border-neutral-700/80 shadow-sm' : 'text-neutral-400 hover:text-neutral-200 hover:bg-neutral-900'
            }`}
            title="File Info & Metadata"
          >
            <Info className="w-4 h-4" />
          </button>
        </div>

        <div className="flex flex-col items-center gap-1 w-full pb-2">
          {onOpenTrashBin && (
            <button
              onClick={onOpenTrashBin}
              title={`Trash Bin (${trashedCount})`}
              className="relative p-1.5 text-neutral-400 hover:text-white hover:bg-neutral-800 rounded-lg cursor-pointer transition-colors"
            >
              <Trash2 className="w-4 h-4" />
              {trashedCount > 0 && (
                <span className="absolute -top-0.5 -right-0.5 min-w-[14px] h-[14px] px-0.5 rounded-full bg-rose-600 text-[9px] font-bold text-white flex items-center justify-center tabular-nums">
                  {trashedCount > 9 ? '9+' : trashedCount}
                </span>
              )}
            </button>
          )}
          {onOpenSettingsModal && (
            <button
              onClick={onOpenSettingsModal}
              title="Settings"
              className="p-1.5 text-neutral-400 hover:text-white hover:bg-neutral-800 rounded-lg cursor-pointer transition-colors"
            >
              <Settings className="w-4 h-4" />
            </button>
          )}
          {onSignOut && (
            <button
              onClick={onSignOut}
              title="Sign Out"
              className="p-1.5 text-neutral-400 hover:text-rose-400 hover:bg-rose-950/40 rounded-lg cursor-pointer transition-colors"
            >
              <LogOut className="w-4 h-4" />
            </button>
          )}
        </div>
      </aside>
    );
  }

  // RENDER FULL EXPANDED SIDEBAR (MATCHING RIGHT SIDEBAR EXACTLY)
  return (
    <aside className="w-[340px] bg-white dark:bg-[#0c0d12] border-r border-slate-200 dark:border-neutral-800/80 flex flex-col h-full overflow-hidden shrink-0 select-none text-slate-800 dark:text-neutral-200 font-sans relative shadow-xl dark:shadow-2xl">
      {/* 1. Top Header Bar (Exact match to RightPanel top bar) */}
      <div className="bg-slate-50 dark:bg-[#111218] border-b border-slate-200 dark:border-neutral-800/80 px-2 py-1.5 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-1">
          {/* Files Explorer */}
          <button
            onClick={() => setActiveTab('files')}
            title="Files & Folders"
            className={`p-1.5 rounded-lg transition-all cursor-pointer ${
              activeTab === 'files'
                ? 'bg-white dark:bg-neutral-800 text-slate-900 dark:text-white border border-slate-200 dark:border-neutral-700/80 shadow-xs'
                : 'text-slate-500 dark:text-neutral-400 hover:text-slate-900 dark:hover:text-neutral-200 hover:bg-slate-200/60 dark:hover:bg-neutral-900'
            }`}
          >
            <Folder className="w-4 h-4" />
          </button>

          {/* Workspace Context (Reading Sequence) */}
          <button
            onClick={() => setActiveTab('context')}
            title="Workspace Context (Reading Sequence)"
            className={`p-1.5 rounded-lg transition-all cursor-pointer relative ${
              activeTab === 'context'
                ? 'bg-indigo-50 dark:bg-indigo-600/30 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-500/50 shadow-xs'
                : 'text-slate-500 dark:text-neutral-400 hover:text-slate-900 dark:hover:text-neutral-200 hover:bg-slate-200/60 dark:hover:bg-neutral-900'
            }`}
          >
            <ListOrdered className="w-4 h-4" />
          </button>

          {/* Search Vault */}
          <button
            onClick={() => setActiveTab('search')}
            title="Search Vault"
            className={`p-1.5 rounded-lg transition-all cursor-pointer ${
              activeTab === 'search'
                ? 'bg-white dark:bg-neutral-800 text-slate-900 dark:text-white border border-slate-200 dark:border-neutral-700/80 shadow-xs'
                : 'text-slate-500 dark:text-neutral-400 hover:text-slate-900 dark:hover:text-neutral-200 hover:bg-slate-200/60 dark:hover:bg-neutral-900'
            }`}
          >
            <Search className="w-4 h-4" />
          </button>

          {/* Bookmarks */}
          <button
            onClick={() => setActiveTab('bookmarks')}
            title="Bookmarked Notes"
            className={`p-1.5 rounded-lg transition-all cursor-pointer ${
              activeTab === 'bookmarks'
                ? 'bg-white dark:bg-neutral-800 text-slate-900 dark:text-white border border-slate-200 dark:border-neutral-700/80 shadow-xs'
                : 'text-slate-500 dark:text-neutral-400 hover:text-slate-900 dark:hover:text-neutral-200 hover:bg-slate-200/60 dark:hover:bg-neutral-900'
            }`}
          >
            <Bookmark className="w-4 h-4" />
          </button>

          {/* Document Outline */}
          <button
            onClick={() => setActiveTab('outline')}
            title="Document Outline"
            className={`p-1.5 rounded-lg transition-all cursor-pointer ${
              activeTab === 'outline'
                ? 'bg-white dark:bg-neutral-800 text-slate-900 dark:text-white border border-slate-200 dark:border-neutral-700/80 shadow-xs'
                : 'text-slate-500 dark:text-neutral-400 hover:text-slate-900 dark:hover:text-neutral-200 hover:bg-slate-200/60 dark:hover:bg-neutral-900'
            }`}
          >
            <List className="w-4 h-4" />
          </button>

          {/* File Info */}
          <button
            onClick={() => setActiveTab('info')}
            title="File Info & Metadata"
            className={`p-1.5 rounded-lg transition-all cursor-pointer ${
              activeTab === 'info'
                ? 'bg-white dark:bg-neutral-800 text-slate-900 dark:text-white border border-slate-200 dark:border-neutral-700/80 shadow-xs'
                : 'text-slate-500 dark:text-neutral-400 hover:text-slate-900 dark:hover:text-neutral-200 hover:bg-slate-200/60 dark:hover:bg-neutral-900'
            }`}
          >
            <Info className="w-4 h-4" />
          </button>
        </div>

        {/* Right Header Controls */}
        <div className="flex items-center gap-1">
          {onOpenSettingsModal && (
            <button
              onClick={onOpenSettingsModal}
              title="Jotting Settings (Cmd+,)"
              className="p-1.5 text-slate-500 dark:text-neutral-400 hover:text-amber-600 dark:hover:text-amber-400 hover:bg-slate-200/70 dark:hover:bg-neutral-800 rounded-lg cursor-pointer transition-colors"
            >
              <Settings className="w-4 h-4" />
            </button>
          )}

          {onTogglePanel && (
            <button
              onClick={onTogglePanel}
              title="Collapse Left Sidebar"
              className="p-1.5 text-slate-500 dark:text-neutral-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-neutral-800 rounded-lg cursor-pointer transition-colors"
            >
              <PanelLeftClose className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* 2. Sleek Sub-Toolbar with File, View, Insert Menu Buttons (Matching RightPanel sub-bar) */}
      <div className="bg-slate-100/85 dark:bg-[#0e0f15] border-b border-slate-200 dark:border-neutral-800/80 px-2.5 py-1 flex items-center justify-between shrink-0 text-xs">
        {/* Left: File, View, Insert Menus */}
        <div className="flex items-center">
          <DocumentMenuBar
            currentDocument={currentDocument || { id: 'temp', title: 'Untitled', author: 'User', tags: [], blocks: [], createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() }}
            documents={allDocs}
            userPlan={userPlan}
            theme={theme}
            viewMode={viewMode}
            onSetViewMode={onSetViewMode}
            onToggleTheme={onToggleTheme}
            onSelectDocument={onSelectDocument}
            onNewDocument={triggerInlineNewFile}
            onUpdateTags={onUpdateTags}
            onSaveDocumentJson={onSaveDocumentJson}
            onSaveDocumentMarkdown={onSaveDocumentMarkdown}
            onLoadDocumentFile={onLoadDocumentFile}
            isLeftPanelOpen={!isCollapsed}
            onToggleLeftPanel={onTogglePanel}
            isRightPanelOpen={isRightPanelOpen}
            onToggleRightPanel={onToggleRightPanel}
            onGoHome={onGoHome}
            onOpenVersionHistory={onOpenVersionHistory}
            onDeleteDocument={onDeleteDocument}
            onOpenTemplateGallery={onOpenTemplateGallery}
            onAddBlock={onAddBlock}
            onToggleSearch={onToggleSearch}
            onOpenHotkeys={onOpenHotkeys}
            onOpenFlashcards={onOpenFlashcards}
            onGenerateFlashcards={onGenerateFlashcards}
            isRulerVisible={isRulerVisible}
            onToggleRuler={onToggleRuler}
            showDetailedRuler={showDetailedRuler}
            onToggleDetailedRuler={onToggleDetailedRuler}
            showBlockBorders={showBlockBorders}
            onToggleBlockBorders={onToggleBlockBorders}
            showPropertiesInReadingMode={showPropertiesInReadingMode}
            onTogglePropertiesInReadingMode={onTogglePropertiesInReadingMode}
            onOpenPropertiesExplorer={onOpenPropertiesExplorer}
            onOpenThemeStudio={onOpenThemeStudio}
            onUpdatePageLayout={onUpdatePageLayout}
            onOpenJottingLabs={onOpenJottingLabs}
            onOpenSettingsModal={onOpenSettingsModal}
            onSignOut={onSignOut}
            canUndo={canUndo}
            canRedo={canRedo}
            onUndo={onUndo}
            onRedo={onRedo}
          />
        </div>

        {/* Right: Quick action buttons */}
        <div className="flex items-center gap-1">
          {dailyNotesEnabled && onCreateDailyNote && (
            <button
              type="button"
              onClick={onCreateDailyNote}
              title="Open Today's Daily Note"
              className="p-1 text-slate-500 dark:text-neutral-400 hover:text-amber-600 dark:hover:text-amber-300 hover:bg-slate-200 dark:hover:bg-neutral-800 rounded-md transition-colors cursor-pointer"
            >
              <Calendar className="w-3.5 h-3.5 text-amber-500 dark:text-amber-400" />
            </button>
          )}

          <button
            onClick={triggerInlineNewFile}
            title="New File in Directory"
            className="p-1 text-slate-500 dark:text-neutral-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200 dark:hover:bg-neutral-800 rounded-md transition-colors cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
          </button>

          <button
            onClick={() => {
              setSortOrder((prev) => (prev === 'a-z' ? 'z-a' : prev === 'z-a' ? 'modified' : 'a-z'));
            }}
            title={`Sort Order: ${sortOrder.toUpperCase()}`}
            className="p-1 text-slate-500 dark:text-neutral-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200 dark:hover:bg-neutral-800 rounded-md transition-colors cursor-pointer"
          >
            <ArrowUpDown className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* 2b. Compact Workspace Switcher Strip */}
      {workspaces.length > 0 && (
        <div className="bg-slate-50 dark:bg-[#090a0f] border-b border-slate-200 dark:border-neutral-800/80 px-2.5 py-1.5 flex items-center justify-between gap-2 shrink-0">
          <button
            ref={sidebarWsBtnRef}
            type="button"
            onClick={() => setIsSidebarWsMenuOpen((prev) => !prev)}
            className="flex-1 min-w-0 flex items-center justify-between gap-2 px-2 py-1 rounded-lg bg-white dark:bg-[#12141e] hover:bg-slate-100 dark:hover:bg-[#181b28] border border-slate-200 dark:border-neutral-800/90 text-left transition-colors cursor-pointer shadow-2xs"
            title={`Active Workspace: ${activeWorkspaceObj?.name || 'My Workspace'} (Click to switch)`}
          >
            <span className="flex items-center gap-1.5 min-w-0">
              <Layers className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
              <span className="text-[11px] font-semibold text-slate-800 dark:text-neutral-100 truncate">
                {activeWorkspaceObj?.name || 'My Workspace'}
              </span>
            </span>
            <ChevronsUpDown className="w-3.5 h-3.5 text-neutral-400 shrink-0" />
          </button>

          <AnchoredPortal
            isOpen={isSidebarWsMenuOpen}
            anchorRef={sidebarWsBtnRef}
            portalRef={sidebarWsPortalRef}
            align="left"
            offsetY={6}
          >
            <div className="w-72 bg-[#11131b] border border-neutral-700/85 rounded-2xl shadow-2xl p-2.5 text-xs space-y-2 text-white">
              <div className="flex items-center justify-between px-1.5 pb-1.5 border-b border-neutral-800">
                <span className="font-semibold text-white">Switch Workspace</span>
                <span className="text-[10px] font-mono text-neutral-400">{workspaces.length} total</span>
              </div>

              <div className="max-h-52 overflow-y-auto custom-scrollbar space-y-1">
                {workspaces.map((ws) => {
                  const isCurrent = ws.id === activeWorkspaceObj?.id;
                  const isEditing = editingWsId === ws.id;
                  const wsDocCount = allDocs.filter(
                    (d) =>
                      d.workspaceId === ws.id ||
                      ws.documentIds?.includes(d.id) ||
                      (!d.workspaceId && ws.id === workspaces[0]?.id)
                  ).length;

                  if (isEditing) {
                    return (
                      <form
                        key={ws.id}
                        onSubmit={(e) => {
                          e.preventDefault();
                          const trimmed = editingWsName.trim();
                          if (trimmed && trimmed !== ws.name) {
                            onRenameWorkspace?.(ws.id, trimmed);
                          }
                          setEditingWsId(null);
                        }}
                        className="flex items-center gap-1 px-2 py-1.5 rounded-xl bg-black/70 border border-indigo-500/60"
                      >
                        <input
                          type="text"
                          autoFocus
                          value={editingWsName}
                          onChange={(e) => setEditingWsName(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Escape') {
                              setEditingWsId(null);
                            }
                          }}
                          className="flex-1 min-w-0 px-2 py-1 rounded bg-neutral-900 border border-neutral-800 text-[11px] text-white focus:outline-none focus:border-indigo-400"
                        />
                        <button
                          type="submit"
                          className="p-1 rounded bg-indigo-600 hover:bg-indigo-500 text-white cursor-pointer shrink-0"
                          title="Save workspace name"
                        >
                          <Check className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingWsId(null)}
                          className="p-1 rounded bg-neutral-800 hover:bg-neutral-700 text-neutral-300 cursor-pointer shrink-0"
                          title="Cancel"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </form>
                    );
                  }

                  return (
                    <div
                      key={ws.id}
                      className={`group w-full flex items-center justify-between gap-1.5 px-2.5 py-2 rounded-xl transition-colors ${
                        isCurrent
                          ? 'bg-indigo-600/20 border border-indigo-500/40 text-white'
                          : 'hover:bg-white/[0.05] text-neutral-300 border border-transparent'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          onSelectWorkspace?.(ws.id);
                          setIsSidebarWsMenuOpen(false);
                        }}
                        className="flex-1 min-w-0 text-left cursor-pointer"
                      >
                        <div className="font-semibold truncate">{ws.name}</div>
                        <div className="text-[10px] text-neutral-400 font-mono tabular-nums">
                          {wsDocCount} note{wsDocCount === 1 ? '' : 's'}
                        </div>
                      </button>
                      <div className="flex items-center gap-1 shrink-0">
                        {onRenameWorkspace && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setEditingWsId(ws.id);
                              setEditingWsName(ws.name);
                            }}
                            className="p-1 rounded-md opacity-70 group-hover:opacity-100 hover:bg-white/10 text-neutral-400 hover:text-white cursor-pointer transition-opacity"
                            title="Rename workspace"
                          >
                            <Edit3 className="w-3 h-3" />
                          </button>
                        )}
                        {onDeleteWorkspace && workspaces.length > 1 && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setIsSidebarWsMenuOpen(false);
                              onDeleteWorkspace(ws.id);
                            }}
                            className="p-1 rounded-md opacity-70 group-hover:opacity-100 hover:bg-rose-500/20 text-neutral-400 hover:text-rose-300 cursor-pointer transition-opacity"
                            title="Delete workspace"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        )}
                        {isCurrent && <Check className="w-3.5 h-3.5 text-indigo-400 shrink-0" />}
                      </div>
                    </div>
                  );
                })}
              </div>

              {(onCreateWorkspace || onCreateWorkspaceDir) && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const trimmed = sidebarQuickWsName.trim();
                    if (!trimmed) return;
                    if (onCreateWorkspace) onCreateWorkspace(trimmed);
                    else onCreateWorkspaceDir?.(trimmed);
                    setSidebarQuickWsName('');
                    setIsSidebarWsMenuOpen(false);
                  }}
                  className="pt-1.5 border-t border-neutral-800 flex items-center gap-1.5"
                >
                  <input
                    type="text"
                    value={sidebarQuickWsName}
                    onChange={(e) => setSidebarQuickWsName(e.target.value)}
                    placeholder="New workspace..."
                    className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg bg-black border border-neutral-800 text-[11px] text-white placeholder-neutral-500 focus:outline-none focus:border-indigo-500"
                  />
                  <button
                    type="submit"
                    className="p-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white cursor-pointer shrink-0"
                    title="Create Workspace"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </form>
              )}
            </div>
          </AnchoredPortal>
        </div>
      )}

      {/* 2c. Directory vs Workspace Context Switcher (right in place of Files Directory) */}
      {(activeTab === 'files' || activeTab === 'context') && (
        <div className="bg-slate-100/90 dark:bg-[#0b0c12] border-b border-slate-200 dark:border-neutral-800/80 px-2.5 py-1.5 flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setActiveTab('files')}
            className={`flex-1 flex items-center justify-center gap-1.5 py-1 px-2 rounded-lg text-[11px] font-semibold transition-all cursor-pointer border ${
              activeTab === 'files'
                ? 'bg-white dark:bg-neutral-800/90 text-slate-900 dark:text-white border-slate-200 dark:border-neutral-700 shadow-xs'
                : 'bg-transparent text-slate-500 dark:text-neutral-400 hover:text-slate-900 dark:hover:text-neutral-200 border-transparent hover:bg-white/70 dark:hover:bg-neutral-900/80'
            }`}
          >
            <Folder className="w-3.5 h-3.5 text-sky-600 dark:text-cyan-400 shrink-0" />
            <span>Files Directory</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('context')}
            onDragOver={(e) => {
              e.preventDefault();
              e.dataTransfer.dropEffect = 'copy';
            }}
            onDrop={async (e) => {
              e.preventDefault();
              const explicitDocId = e.dataTransfer.getData('application/x-jotting-doc-id');
              const plain = e.dataTransfer.getData('text/plain');
              const candidateId =
                explicitDocId ||
                (plain && plain.startsWith('jotting-doc-') && !plain.endsWith('-mindmap')
                  ? plain.replace(/^jotting-doc-/, '')
                  : '');
              if (candidateId && onUpdateWorkspaceContextDocIds) {
                const matched = allDocs.find((d) => d.id === candidateId);
                if (matched && isMarkdownJottingDoc(matched) && !workspaceContextDocIds.includes(matched.id)) {
                  onUpdateWorkspaceContextDocIds([...workspaceContextDocIds, matched.id]);
                }
                setActiveTab('context');
              }
            }}
            className={`flex-1 flex items-center justify-center gap-1.5 py-1 px-2 rounded-lg text-[11px] font-semibold transition-all cursor-pointer border ${
              activeTab === 'context'
                ? 'bg-indigo-50 dark:bg-indigo-600/25 text-indigo-700 dark:text-indigo-200 border-indigo-200 dark:border-indigo-500/60 shadow-xs'
                : 'bg-transparent text-slate-500 dark:text-neutral-400 hover:text-slate-900 dark:hover:text-neutral-200 border-transparent hover:bg-white/70 dark:hover:bg-neutral-900/80'
            }`}
            title="Ordered .md reading sequence for this workspace (drag .md files here to add)"
          >
            <ListOrdered className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
            <span>Context</span>
            <span
              className={`px-1.5 py-0.2 rounded text-[9px] font-mono tabular-nums ${
                activeTab === 'context'
                  ? 'bg-indigo-100 dark:bg-indigo-500/30 text-indigo-700 dark:text-indigo-200'
                  : 'bg-white dark:bg-neutral-900 text-slate-600 dark:text-neutral-400 border border-slate-200 dark:border-neutral-800'
              }`}
            >
              {workspaceContextDocIds.filter((id) => allDocs.some((d) => d.id === id && isMarkdownJottingDoc(d))).length}
            </span>
          </button>
        </div>
      )}

      {/* 3. Main Panel Content Body (Exact match to RightPanel) */}
      <div className="flex-1 flex flex-col min-h-0 overflow-hidden relative bg-[#0c0d12]">
        {/* TAB: WORKSPACE CONTEXT (ORDERED READING SEQUENCE) */}
        {activeTab === 'context' && (
          <WorkspaceContextPanel
            workspaces={workspaces}
            activeWorkspaceId={activeWorkspaceId}
            allDocs={allDocs}
            activeDocId={activeDocId || currentDocument?.id}
            contextDocIds={workspaceContextDocIds}
            onUpdateContextDocIds={(nextIds) => onUpdateWorkspaceContextDocIds?.(nextIds)}
            onSelectDocument={onSelectDocument}
            onCreateDocument={onCreateDocument}
            viewMode={viewMode}
            onSetViewMode={onSetViewMode}
          />
        )}

        {/* TAB: FILES EXPLORER */}
        {activeTab === 'files' && (
          <div data-guide-target="sidebar-files" className="flex-1 flex flex-col h-full min-h-0 overflow-hidden bg-[#0c0d12]">
            <RealtimeFileExplorer
              blocks={currentDocument?.blocks}
              allDocs={allDocs}
              activeDocId={activeDocId || currentDocument?.id}
              documentTitle={currentDocument?.title}
              onRenameWorkspace={onRenameWorkspace}
              onOpenReferenceFile={onOpenReferenceFile}
              onAddToWorkspaceContext={async (node) => {
                if (!onUpdateWorkspaceContextDocIds) return;
                let resolvedId = '';
                if (node.id.startsWith('jotting-doc-') && !node.id.endsWith('-mindmap')) {
                  resolvedId = node.id.replace(/^jotting-doc-/, '');
                } else {
                  const cleanTitle = node.name.replace(/\.md$/i, '').trim();
                  const existing = allDocs.find(
                    (d) =>
                      isMarkdownJottingDoc(d) &&
                      (d.id === node.id || d.title.trim().toLowerCase() === cleanTitle.toLowerCase())
                  );
                  if (existing) {
                    resolvedId = existing.id;
                  } else if (onCreateDocument && cleanTitle) {
                    const created = await onCreateDocument(cleanTitle, node.workspaceId || activeWorkspaceId, node.content);
                    if (created && typeof created === 'object' && created.id) {
                      resolvedId = created.id;
                    }
                  }
                }
                if (resolvedId && !workspaceContextDocIds.includes(resolvedId)) {
                  onUpdateWorkspaceContextDocIds([...workspaceContextDocIds, resolvedId]);
                }
                setActiveTab('context');
              }}
              onOpenFile={(node) => {
                const isCanvasFile = node.name.endsWith('.canvas') || node.id.endsWith('-mindmap');
                const cleanTitle = node.name.replace(/\.md$/i, '').replace(/\.canvas$/i, '').trim();

                if (
                  node.id === 'graph-finder-file' ||
                  node.id.endsWith('-graph-finder') ||
                  (isCanvasFile && cleanTitle.toLowerCase() === 'graph finder')
                ) {
                  if (onSelectDocument) onSelectDocument('view-graph');
                  if (onSetViewMode) onSetViewMode('graph');
                  return;
                }

                if (node.id.startsWith('jotting-doc-')) {
                  const docId = node.id.replace('jotting-doc-', '').replace('-mindmap', '');
                  if (onSelectDocument) {
                    onSelectDocument(docId, { preserveReadingMode: viewMode === 'reading' && !isCanvasFile });
                  }
                  if (onSetViewMode) {
                    onSetViewMode(isCanvasFile ? 'mindmap' : viewMode === 'reading' ? 'reading' : 'edit');
                  }
                  return;
                }

                const isPlainJottingMarkdown =
                  !node.storagePath &&
                  !node.publicUrl &&
                  !node.id.startsWith('imported-') &&
                  (node.name.toLowerCase().endsWith('.md') || isCanvasFile || node.language === 'markdown');

                if (!isPlainJottingMarkdown && onOpenReferenceFile) {
                  onOpenReferenceFile(node);
                  return;
                }

                if (node.name.endsWith('.md') || node.language === 'markdown' || node.type === 'file') {
                  const targetWsId =
                    node.workspaceId ||
                    (node.parentId && node.parentId.endsWith('-jottings')
                      ? node.parentId.slice(0, -'-jottings'.length)
                      : workspaces.some((w) => w.id === node.parentId)
                      ? node.parentId
                      : undefined) ||
                    activeWorkspaceId;

                  const cleanSlug = cleanTitle.toLowerCase().replace(/[^a-z0-9]/g, '-');
                  const titleMatches = (d: JotDocument) =>
                    d.title.toLowerCase() === cleanTitle.toLowerCase() ||
                    d.title.toLowerCase().replace(/[^a-z0-9]/g, '-') === cleanSlug;

                  const matchingDoc =
                    allDocs.find(
                      (d) =>
                        d.id === node.id ||
                        d.id === node.id.replace('jotting-doc-', '').replace('-mindmap', '')
                    ) ||
                    allDocs.find((d) => (!targetWsId || d.workspaceId === targetWsId) && titleMatches(d)) ||
                    allDocs.find((d) => !d.workspaceId && titleMatches(d));

                  if (matchingDoc) {
                    if (onSelectDocument) {
                      onSelectDocument(matchingDoc.id, { preserveReadingMode: viewMode === 'reading' && !isCanvasFile });
                    }
                    if (onSetViewMode) {
                      onSetViewMode(isCanvasFile ? 'mindmap' : viewMode === 'reading' ? 'reading' : 'edit');
                    }
                  } else if (onCreateDocument) {
                    onCreateDocument(cleanTitle || 'Untitled', targetWsId, node.content);
                    if (onSetViewMode) {
                      onSetViewMode(isCanvasFile ? 'mindmap' : 'edit');
                    }
                  } else if (allDocs.length > 0 && onSelectDocument) {
                    onSelectDocument(allDocs[0].id);
                    if (onSetViewMode) {
                      onSetViewMode(isCanvasFile ? 'mindmap' : viewMode === 'reading' ? 'reading' : 'edit');
                    }
                  }
                }
              }}
              onDeleteDocument={onDeleteDocument}
              onRenameDocument={onRenameDocument}
              workspaces={workspaces}
              activeWorkspaceId={activeWorkspaceId}
              onBulkDeleteDocuments={onBulkDeleteDocuments}
              onBulkMoveDocuments={onBulkMoveDocuments}
              onCreateWorkspaceDir={onCreateWorkspaceDir}
              onSelectWorkspace={onSelectWorkspace}
              userId={resolveSyncUserId(user?.id)}
              inlineCreateRequest={inlineCreateRequest}
            />
          </div>
        )}

        {/* TAB: SEARCH VAULT */}
        {activeTab === 'search' && (
          <div className="flex-1 flex flex-col h-full min-h-0 bg-[#0c0d12]">
            <div className="p-2.5 border-b border-neutral-800/80 bg-[#0e0f15]">
              <div className="flex items-center gap-2 bg-neutral-900 border border-neutral-800 px-2.5 py-1.5 rounded-lg">
                <Search className="w-3.5 h-3.5 text-neutral-400 shrink-0" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search titles & note contents..."
                  className="w-full bg-transparent text-xs text-white placeholder-neutral-500 focus:outline-none"
                  autoFocus
                />
                {searchQuery && (
                  <button onClick={() => setSearchQuery('')} className="text-neutral-400 hover:text-white cursor-pointer">
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-3 space-y-2 custom-scrollbar">
              {searchQuery.trim() ? (
                fullTextSearchHits.length > 0 ? (
                  fullTextSearchHits.map((hit) => (
                    <div
                      key={hit.id}
                      onClick={() => {
                        if (hit.kind === 'reference-file' && hit.fileNode && onOpenReferenceFile) {
                          onOpenReferenceFile(hit.fileNode);
                        } else if (hit.docId) {
                          onSelectDocument(hit.docId);
                        }
                      }}
                      className="bg-neutral-900/60 hover:bg-neutral-900 border border-neutral-800/80 rounded-xl p-3 space-y-1 transition-all cursor-pointer shadow-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <h4 className="text-xs font-bold text-white flex items-center gap-1.5 truncate">
                          <FileText
                            className={`w-3.5 h-3.5 shrink-0 ${
                              hit.kind === 'reference-file' ? 'text-sky-400' : 'text-indigo-400'
                            }`}
                          />
                          <span className="truncate">{hit.title}</span>
                        </h4>
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-neutral-800 text-neutral-300 shrink-0">
                          {hit.kind === 'reference-file' ? 'File' : 'Note'}
                        </span>
                      </div>
                      {hit.subtitle && (
                        <div className="text-[10px] text-indigo-300/80 truncate">{hit.subtitle}</div>
                      )}
                      {hit.snippet && (
                        <p className="text-[11px] text-neutral-400 line-clamp-2">{hit.snippet}</p>
                      )}
                    </div>
                  ))
                ) : (
                  <p className="p-6 text-center text-neutral-500 text-xs">No matching notes or files.</p>
                )
              ) : sortedDocs.length > 0 ? (
                sortedDocs.map((doc) => (
                  <div
                    key={doc.id}
                    onClick={() => onSelectDocument(doc.id)}
                    className="bg-neutral-900/60 hover:bg-neutral-900 border border-neutral-800/80 rounded-xl p-3 space-y-1 transition-all cursor-pointer shadow-xs"
                  >
                    <h4 className="text-xs font-bold text-white flex items-center gap-1.5">
                      <FileText className="w-3.5 h-3.5 text-indigo-400" /> {doc.title}
                    </h4>
                    <p className="text-[11px] text-neutral-400 line-clamp-2">
                      {(doc.blocks || []).map((b) => b.content).filter(Boolean).join(' ')}
                    </p>
                  </div>
                ))
              ) : (
                <p className="p-6 text-center text-neutral-500 text-xs">No matching search results.</p>
              )}
            </div>
          </div>
        )}

        {/* TAB: BOOKMARKS */}
        {activeTab === 'bookmarks' && (
          <div className="flex-1 overflow-y-auto p-3 space-y-2 custom-scrollbar bg-[#0c0d12]">
            <div className="pb-2 border-b border-neutral-800/80 flex items-center justify-between">
              <span className="text-xs font-bold text-neutral-200 flex items-center gap-1.5">
                <Star className="w-3.5 h-3.5 text-amber-400 fill-amber-400" /> Bookmarked Notes ({bookmarkedDocs.length})
              </span>
            </div>

            {bookmarkedDocs.length > 0 ? (
              bookmarkedDocs.map((doc) => (
                <div
                  key={doc.id}
                  onClick={() => onSelectDocument(doc.id)}
                  className="bg-neutral-900/60 hover:bg-neutral-900 border border-neutral-800/80 rounded-xl p-2.5 flex items-center justify-between cursor-pointer transition-all shadow-xs"
                >
                  <span className="text-xs font-medium text-white truncate flex items-center gap-2">
                    <FileText className="w-3.5 h-3.5 text-neutral-400" />
                    {doc.title}
                  </span>
                  <button
                    onClick={(e) => toggleBookmark(doc.id, e)}
                    className="text-amber-400 hover:text-neutral-400 p-1 cursor-pointer"
                  >
                    <Star className="w-3.5 h-3.5 fill-amber-400" />
                  </button>
                </div>
              ))
            ) : (
              <div className="p-6 text-center text-neutral-500 text-xs">
                No bookmarked notes yet.
              </div>
            )}
          </div>
        )}

        {/* TAB: OUTLINE */}
        {activeTab === 'outline' && (
          <div className="flex-1 overflow-y-auto p-3.5 space-y-2 custom-scrollbar bg-[#0c0d12]">
            <span className="text-xs font-bold text-neutral-300 uppercase tracking-wider block border-b border-neutral-800/80 pb-2">
              Document Outline ({headings.length})
            </span>

            {headingTree.length > 0 ? (
              (() => {
                const renderOutlineNode = (node: TocTreeNode): React.ReactNode => {
                  const hasChildren = node.children.length > 0;
                  const isCollapsed = Boolean(collapsedOutlineNodes[node.id]);

                  const badgeColor =
                    node.level === 1
                      ? 'text-indigo-300'
                      : node.level === 2
                      ? 'text-cyan-300'
                      : 'text-emerald-300';

                  return (
                    <div key={node.id} className="space-y-0.5">
                      <div
                        onClick={() => scrollToTocHeading(node)}
                        className="flex items-center gap-1.5 text-xs text-neutral-300 hover:text-white py-1 px-1.5 rounded-lg hover:bg-neutral-900/80 cursor-pointer transition-colors"
                        title={`Jump to: ${node.text}`}
                      >
                        {hasChildren ? (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setCollapsedOutlineNodes((prev) => ({
                                ...prev,
                                [node.id]: !prev[node.id],
                              }));
                            }}
                            className="p-0.5 rounded hover:bg-neutral-800 text-neutral-400 hover:text-white shrink-0 cursor-pointer"
                            title={isCollapsed ? 'Expand sub-headers' : 'Collapse sub-headers'}
                          >
                            {isCollapsed ? (
                              <ChevronRight className="w-3 h-3" />
                            ) : (
                              <ChevronDown className="w-3 h-3" />
                            )}
                          </button>
                        ) : (
                          <span className="w-4 flex items-center justify-center shrink-0">
                            <span className="w-1 h-1 rounded-full bg-neutral-700" />
                          </span>
                        )}
                        <span className={`text-[10px] font-mono shrink-0 ${badgeColor}`}>
                          H{node.level}
                        </span>
                        <span className="truncate">{node.text}</span>
                      </div>
                      {hasChildren && !isCollapsed && (
                        <div className="ml-3 pl-2 border-l border-neutral-800/80 space-y-0.5">
                          {node.children.map((child) => renderOutlineNode(child))}
                        </div>
                      )}
                    </div>
                  );
                };
                return headingTree.map((node) => renderOutlineNode(node));
              })()
            ) : (
              <p className="text-xs text-neutral-500 italic p-4 text-center">
                No headings found in current document.
              </p>
            )}
          </div>
        )}

        {/* TAB: FILE INFO & METADATA */}
        {activeTab === 'info' && (
          <div className="flex-1 overflow-y-auto p-3.5 space-y-4 custom-scrollbar bg-[#0c0d12]">
            <div className="border-b border-neutral-800/80 pb-3">
              <span className="text-[10px] font-mono text-neutral-500 uppercase tracking-wider block mb-1">
                Vault Path
              </span>
              <p className="text-xs font-mono text-neutral-300 truncate bg-neutral-900/80 p-2 rounded-lg border border-neutral-800">
                {activeWorkspaceObj?.name || 'My Workspace'} / jottings / {currentDocument?.title || 'Untitled'}.md
              </p>
            </div>

            {/* Statistics Grid */}
            <div className="bg-neutral-900/60 border border-neutral-800/80 rounded-xl p-3.5 space-y-3 shadow-xs">
              <div className="flex items-center justify-between text-xs font-bold text-neutral-200">
                <span className="flex items-center gap-1.5">
                  <BarChart2 className="w-4 h-4 text-emerald-400" /> Document Statistics
                </span>
                <span className="text-[10px] font-mono text-neutral-400">{fileStats.sizeKb}</span>
              </div>

              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="bg-neutral-950 p-2.5 rounded-lg border border-neutral-800 space-y-0.5">
                  <span className="text-[10px] text-neutral-400 font-medium block">Words</span>
                  <span className="text-sm font-extrabold text-white font-mono">{fileStats.words}</span>
                </div>

                <div className="bg-neutral-950 p-2.5 rounded-lg border border-neutral-800 space-y-0.5">
                  <span className="text-[10px] text-neutral-400 font-medium block">Characters</span>
                  <span className="text-sm font-extrabold text-white font-mono">{fileStats.characters}</span>
                </div>

                <div className="bg-neutral-950 p-2.5 rounded-lg border border-neutral-800 space-y-0.5">
                  <span className="text-[10px] text-neutral-400 font-medium block">Blocks</span>
                  <span className="text-sm font-extrabold text-white font-mono">{fileStats.blocksCount}</span>
                </div>

                <div className="bg-neutral-950 p-2.5 rounded-lg border border-neutral-800 space-y-0.5">
                  <span className="text-[10px] text-neutral-400 font-medium block">Reading Time</span>
                  <span className="text-sm font-extrabold text-white font-mono">{fileStats.readTimeMin} min</span>
                </div>
              </div>
            </div>

            {/* Dates & Timestamps */}
            <div className="bg-neutral-900/60 border border-neutral-800/80 rounded-xl p-3.5 space-y-2 text-xs shadow-xs">
              <div className="flex items-center justify-between">
                <span className="text-neutral-400 flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-neutral-500" /> Created
                </span>
                <span className="text-neutral-200 font-mono text-[11px]">
                  {currentDocument ? new Date(currentDocument.createdAt).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' }) : 'N/A'}
                </span>
              </div>

              <div className="flex items-center justify-between border-t border-neutral-800 pt-2">
                <span className="text-neutral-400 flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-neutral-500" /> Last Modified
                </span>
                <span className="text-neutral-200 font-mono text-[11px]">
                  {currentDocument ? new Date(currentDocument.updatedAt).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' }) : 'N/A'}
                </span>
              </div>
            </div>

            {/* Document Tags */}
            <div className="bg-neutral-900/60 border border-neutral-800/80 rounded-xl p-3.5 space-y-2 shadow-xs">
              <span className="text-xs font-bold text-neutral-200 flex items-center gap-1.5">
                <Tag className="w-4 h-4 text-amber-400" /> Tags & Categories
              </span>
              <div className="flex flex-wrap gap-1.5 pt-1">
                {(currentDocument?.tags || ['Note', 'Vault']).map((tag, idx) => (
                  <span key={idx} className="text-[11px] bg-neutral-950 text-amber-200 px-2.5 py-0.5 rounded-full border border-neutral-800 font-mono">
                    #{tag}
                  </span>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* 4. Bottom User Account, Trash Bin & Status Bar */}
      <div className="border-t border-neutral-800/80 bg-[#0c0d12] px-3 py-2 flex items-center justify-between gap-2 text-[11px] text-neutral-400 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0" />
          <span className="truncate font-medium text-neutral-200" title={user?.email || user?.name || 'Signed in'}>
            {user?.email || user?.name || `${allDocs.length} notes`}
          </span>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {onOpenTrashBin && (
            <button
              type="button"
              onClick={onOpenTrashBin}
              title="Open Trash Bin"
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-neutral-900 hover:bg-neutral-800 border border-neutral-800 text-neutral-300 hover:text-white text-[10px] font-medium cursor-pointer transition-colors whitespace-nowrap tabular-nums"
            >
              <Trash2 className="w-3 h-3 text-neutral-400" />
              <span>Trash</span>
              {trashedCount > 0 && (
                <span className="text-rose-400 font-semibold">({trashedCount})</span>
              )}
            </button>
          )}
          {onSignOut && (
            <button
              type="button"
              onClick={onSignOut}
              title="Sign Out to Login Screen"
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-neutral-900 hover:bg-rose-950/60 border border-neutral-800 hover:border-rose-800 text-neutral-300 hover:text-rose-200 text-[10px] font-semibold cursor-pointer transition-colors whitespace-nowrap"
            >
              <LogOut className="w-3 h-3" />
              <span>Logout</span>
            </button>
          )}
        </div>
      </div>

    </aside>
  );
});

JottingRightSidebar.displayName = 'JottingRightSidebar';

