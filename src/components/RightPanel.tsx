import React, { useState, useMemo, useEffect } from 'react';
import { 
  GitFork, 
  Tag, 
  List, 
  Search, 
  Edit3, 
  ExternalLink,
  ChevronsUpDown,
  ChevronDown,
  ChevronRight,
  Maximize2,
  PanelRightClose,
  Bot,
  Terminal,
  Hash,
  Copy,
  Check,
  Plus,
  Compass,
  Layers
} from 'lucide-react';
import { Attachment, ContentBlock, DocumentProperty, Flashcard, JotDocument, UnisonUser, Workspace } from '../types';
import { WorkspacePropertiesExplorer } from './WorkspacePropertiesExplorer';
import { BacklinksPanel } from './BacklinksPanel';
import { FullPageGraphView } from './FullPageGraphView';
import { computeBacklinks } from '../utils/wikilinkParser';
import { parseMarkdownTextToBlocks } from '../utils/clipboardParser';
import {
  AiChatbot,
  WorkspaceMutationRequest,
  WorkspaceMutationResult,
} from './AiChatbot';
import { CCodeRunner } from './CCodeRunner';
import { FlashcardsDeckPanel } from './FlashcardsDeckPanel';
import {
  TocTreeNode,
  buildNestedTocTree,
  extractDocumentHeadings,
  filterTocTree,
  scrollToTocHeading,
  tocTreeToMarkdown,
} from '../utils/tocParser';

export type RightPanelTab = 'chat' | 'code' | 'outline' | 'graph_backlinks' | 'outgoing' | 'tags' | 'flashcards';

export interface RightPanelProps {
  documentTitle?: string;
  documentBlocks?: ContentBlock[];
  currentDocument?: JotDocument;
  allDocs?: JotDocument[];
  workspaces?: Workspace[];
  activeWorkspaceId?: string;
  attachments?: Attachment[];
  flashcards?: Flashcard[];
  isGeneratingFlashcards?: boolean;
  onGenerateFlashcards?: () => void;
  onUpdateFlashcards?: (nextCards: Flashcard[]) => void;
  user?: UnisonUser | null;
  workspaceId?: string;
  activeStudioTool?: string | null;
  onSelectStudioTool?: (tool: string | null) => void;
  onSelectDocument?: (docId: string, options?: { preserveReadingMode?: boolean }) => void;
  onCreateDocument?: (title: string, initialBlocks?: ContentBlock[]) => void;
  onCreateDocumentWithContent?: (title: string, markdownContent: string) => void;
  onInsertMarkdownBlocks?: (markdownContent: string) => void;
  onWorkspaceMutation?: (
    mutation: WorkspaceMutationRequest
  ) => Promise<WorkspaceMutationResult> | WorkspaceMutationResult;
  onDeleteDocument?: (docId: string) => void;
  onRenameDocument?: (docId: string, newTitle: string) => void;
  onTogglePanel?: () => void;
  onAddBlockToDoc?: (type: ContentBlock['type'], content: string, extra?: Partial<ContentBlock>) => void;
  onAddConceptWikilink?: (conceptTitle: string, targetDocId?: string) => void;
  onOpenFullGraph?: () => void;
  viewMode?: 'edit' | 'reading' | 'mindmap' | 'graph';
  onActiveTabChange?: (tab: RightPanelTab) => void;
  isCodeMaximized?: boolean;
  onToggleCodeMaximize?: () => void;
  onUpdateTags?: (tags: string[]) => void;
  onUpdateProperties?: (properties: DocumentProperty[]) => void;
  showPropertiesInReadingMode?: boolean;
  onTogglePropertiesInReadingMode?: () => void;
}

export const RightPanel: React.FC<RightPanelProps> = React.memo(({
  currentDocument,
  allDocs = [],
  workspaces = [],
  activeWorkspaceId,
  attachments = [],
  flashcards = [],
  isGeneratingFlashcards = false,
  onGenerateFlashcards,
  onUpdateFlashcards,
  user,
  activeStudioTool,
  onSelectStudioTool,
  onSelectDocument = () => {},
  onCreateDocument,
  onCreateDocumentWithContent,
  onInsertMarkdownBlocks,
  onWorkspaceMutation,
  onTogglePanel,
  onOpenFullGraph,
  onAddConceptWikilink,
  onAddBlockToDoc,
  onRenameDocument,
  viewMode = 'edit',
  onActiveTabChange,
  isCodeMaximized = false,
  onToggleCodeMaximize,
  onUpdateTags,
  onUpdateProperties,
  showPropertiesInReadingMode = true,
  onTogglePropertiesInReadingMode,
}) => {
  const [activeTab, setActiveTab] = useState<RightPanelTab>(() => {
    if (activeStudioTool === 'tags') return 'tags';
    if (viewMode === 'reading' || activeStudioTool === 'graph') return 'graph_backlinks';
    if (activeStudioTool === 'chat') return 'chat';
    if (activeStudioTool === 'code') return 'code';
    if (activeStudioTool === 'flashcards') return 'flashcards';
    return 'outline';
  });

  useEffect(() => {
    onActiveTabChange?.(activeTab);
  }, [activeTab, onActiveTabChange]);

  // Sync with external activeStudioTool requests (e.g. from Left menu or topbar)
  useEffect(() => {
    if (activeStudioTool === 'chat') {
      setActiveTab('chat');
    } else if (activeStudioTool === 'code') {
      setActiveTab('code');
    } else if (activeStudioTool === 'graph') {
      setActiveTab('graph_backlinks');
    } else if (activeStudioTool === 'flashcards') {
      setActiveTab('flashcards');
    } else if (activeStudioTool === 'outline') {
      setActiveTab('outline');
    } else if (activeStudioTool === 'tags') {
      setActiveTab('tags');
    }
  }, [activeStudioTool]);

  // Always show Graph View in sidebar when entering Reader Mode
  useEffect(() => {
    if (viewMode === 'reading') {
      setActiveTab('graph_backlinks');
    }
  }, [viewMode]);

  const [isExpandingGraph, setIsExpandingGraph] = useState(false);
  const [outlineFilter, setOutlineFilter] = useState('');
  const [copiedOutline, setCopiedOutline] = useState(false);
  const [activeHeadingId, setActiveHeadingId] = useState<string | null>(null);
  const [collapsedTocNodes, setCollapsedTocNodes] = useState<Record<string, boolean>>({});

  const handleExpandToFullGraph = () => {
    setIsExpandingGraph(true);
    if (onOpenFullGraph) {
      onOpenFullGraph();
    } else if (onSelectDocument) {
      onSelectDocument('view-graph');
    }
    setTimeout(() => setIsExpandingGraph(false), 800);
  };

  // Search & Filters inside Backlinks / Mentions
  const [mentionsSearch, setMentionsSearch] = useState('');
  const [showSearchInput, setShowSearchInput] = useState(false);
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});

  // Debounce heavy derived analytics (TOC, backlinks across all docs, word/char stats) while typing
  // while updating instantaneously whenever the user switches to a different document.
  const [debouncedDoc, setDebouncedDoc] = useState<JotDocument | undefined>(currentDocument);
  const [debouncedAllDocs, setDebouncedAllDocs] = useState<JotDocument[]>(allDocs);
  const lastDocIdRef = React.useRef<string | undefined>(currentDocument?.id);

  useEffect(() => {
    const switchedDoc = currentDocument?.id !== lastDocIdRef.current;
    lastDocIdRef.current = currentDocument?.id;
    if (switchedDoc) {
      setDebouncedDoc(currentDocument);
      setDebouncedAllDocs(allDocs);
      return;
    }
    const timer = setTimeout(() => {
      setDebouncedDoc(currentDocument);
      setDebouncedAllDocs(allDocs);
    }, 350);
    return () => clearTimeout(timer);
  }, [currentDocument, allDocs]);

  // 1. Table of Contents Generator: Parse heading blocks + #/##/### lines inside paragraph blocks
  const parsedHeadings = useMemo(() => {
    if (!debouncedDoc || !debouncedDoc.blocks) return [];
    return extractDocumentHeadings(debouncedDoc.blocks);
  }, [debouncedDoc]);

  // Nested parent-child tree representation
  const headingTree = useMemo(() => {
    return buildNestedTocTree(parsedHeadings);
  }, [parsedHeadings]);

  const hasNestedHeadings = useMemo(
    () => headingTree.some((node) => node.children.length > 0),
    [headingTree]
  );

  // Filtered Table of Contents tree (auto-keeps parent headers of matching sub-headers)
  const filteredHeadingTree = useMemo(() => {
    return filterTocTree(headingTree, outlineFilter);
  }, [headingTree, outlineFilter]);

  const toggleTocNodeCollapse = (nodeId: string) => {
    setCollapsedTocNodes((prev) => ({
      ...prev,
      [nodeId]: !prev[nodeId],
    }));
  };

  const toggleCollapseAllToc = () => {
    const expandableIds: string[] = [];
    const collect = (nodes: TocTreeNode[]) => {
      nodes.forEach((n) => {
        if (n.children.length > 0) {
          expandableIds.push(n.id);
          collect(n.children);
        }
      });
    };
    collect(headingTree);
    const allCollapsed = expandableIds.length > 0 && expandableIds.every((id) => collapsedTocNodes[id]);
    const next: Record<string, boolean> = {};
    if (!allCollapsed) {
      expandableIds.forEach((id) => {
        next[id] = true;
      });
    }
    setCollapsedTocNodes(next);
  };

  // Click-to-scroll to heading block or inline #/##/### heading inside paragraph block
  const handleScrollToHeading = (node: TocTreeNode) => {
    setActiveHeadingId(node.id);
    scrollToTocHeading(node);
  };

  // Copy complete nested Table of Contents as Markdown
  const handleCopyOutline = () => {
    if (headingTree.length === 0) return;
    const md = tocTreeToMarkdown(headingTree);
    navigator.clipboard.writeText(md);
    setCopiedOutline(true);
    setTimeout(() => setCopiedOutline(false), 2000);
  };

  // Calculate live backlinks (debounced while typing, skipped entirely when tab is chat/code)
  const liveBacklinks = useMemo(() => {
    if (!debouncedDoc) return [];
    if (activeTab === 'chat' || activeTab === 'code' || activeTab === 'tags') return [];
    return computeBacklinks(debouncedDoc.title, debouncedDoc.id, debouncedAllDocs);
  }, [debouncedDoc, debouncedAllDocs, activeTab]);

  // Compute linked mentions groups
  const mentionsData = useMemo(() => {
    if (liveBacklinks.length === 0) return [];
    const map = new Map<string, { docId: string; title: string; snippets: string[] }>();
    liveBacklinks.forEach((b) => {
      if (!map.has(b.sourceDocTitle)) {
        map.set(b.sourceDocTitle, { docId: b.sourceDocId, title: b.sourceDocTitle, snippets: [] });
      }
      map.get(b.sourceDocTitle)!.snippets.push(b.snippet);
    });
    return Array.from(map.values());
  }, [liveBacklinks]);

  // Document statistics (debounced while typing)
  const docStats = useMemo(() => {
    if (!debouncedDoc || !debouncedDoc.blocks) {
      return { words: 0, chars: 0, backlinksCount: mentionsData.length };
    }
    let words = 0;
    let chars = 0;
    for (const b of debouncedDoc.blocks) {
      const piece = (b.content || b.bannerTitle || '').trim();
      if (!piece) continue;
      chars += piece.length;
      words += piece.split(/\s+/).length;
    }
    return {
      words,
      chars,
      backlinksCount: liveBacklinks.length || mentionsData.length,
    };
  }, [debouncedDoc, liveBacklinks, mentionsData]);

  const toggleGroupCollapse = (title: string) => {
    setCollapsedGroups((prev) => ({
      ...prev,
      [title]: !prev[title]
    }));
  };

  const toggleCollapseAll = () => {
    const allCollapsed = mentionsData.every((g) => collapsedGroups[g.title]);
    const nextState: Record<string, boolean> = {};
    mentionsData.forEach((g) => {
      nextState[g.title] = !allCollapsed;
    });
    setCollapsedGroups(nextState);
  };

  // Helper to render text with highlighted [[Wikilink]] tags
  const renderHighlightedSnippet = (snippetText: string) => {
    const regex = /\[\[(.*?)\]\]/g;
    const parts = [];
    let lastIndex = 0;
    let match;

    while ((match = regex.exec(snippetText)) !== null) {
      if (match.index > lastIndex) {
        parts.push(snippetText.substring(lastIndex, match.index));
      }
      parts.push(
        <span 
          key={match.index}
          className="bg-amber-50 dark:bg-amber-500/20 border border-amber-200 dark:border-amber-500/40 text-amber-800 dark:text-amber-200 font-mono px-1.5 py-0.5 rounded text-[11px] inline-block font-semibold"
        >
          [[{match[1]}]]
        </span>
      );
      lastIndex = regex.lastIndex;
    }

    if (lastIndex < snippetText.length) {
      parts.push(snippetText.substring(lastIndex));
    }

    return parts;
  };

  // Handler for AI Chat action triggers
  const handleAiAction = (actionType: string, payload: Record<string, string>) => {
    if (actionType === 'add_code' && onAddBlockToDoc) {
      onAddBlockToDoc('code', payload.content || '', {
        language: (payload.language || 'c') as any,
      });
    } else if (actionType === 'add_math' && onAddBlockToDoc) {
      onAddBlockToDoc('latex', payload.latex || payload.content || '');
    } else if (actionType === 'add_markdown') {
      const mdContent = payload.content || payload.text || '';
      if (onInsertMarkdownBlocks) {
        onInsertMarkdownBlocks(mdContent);
      } else if (onAddBlockToDoc) {
        const parsed = parseMarkdownTextToBlocks(mdContent);
        if (parsed.length > 0) {
          parsed.forEach((b) => onAddBlockToDoc((b.type || 'paragraph') as ContentBlock['type'], b.content || '', b));
        } else {
          onAddBlockToDoc('paragraph', mdContent);
        }
      }
    } else if (actionType === 'create_document') {
      const title = payload.title || 'AI Generated Note';
      const content = payload.content || '';
      if (onCreateDocumentWithContent) {
        onCreateDocumentWithContent(title, content);
      } else if (onCreateDocument) {
        const parsed = parseMarkdownTextToBlocks(content).map((b, i) => ({
          id: `b-ai-${Date.now()}-${i}`,
          type: (b.type || 'paragraph') as ContentBlock['type'],
          content: b.content || '',
          ...b,
        }));
        onCreateDocument(title, parsed);
      }
    } else if (actionType === 'update_title' && onRenameDocument && currentDocument) {
      onRenameDocument(currentDocument.id, payload.title || 'Updated Title');
    } else if (onAddBlockToDoc) {
      onAddBlockToDoc('paragraph', payload.content || payload.text || '');
    }
  };

  return (
    <aside className="w-full bg-slate-50 dark:bg-[#0c0d12] border-l border-slate-200 dark:border-neutral-800/80 flex flex-col h-full overflow-hidden shrink-0 select-none text-slate-900 dark:text-neutral-200 font-sans relative shadow-xl">
      {/* Top Header Bar with Tabs: Chatbot, C Code Runner, TOC Outline, Graph, Links, Tags */}
      <div className="bg-white dark:bg-[#111218] border-b border-slate-200 dark:border-neutral-800/80 px-2 py-1.5 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-1">
          {/* AI Chatbot Copilot */}
          <button
            onClick={() => {
              setActiveTab('chat');
              onSelectStudioTool?.('chat');
            }}
            title="AI Chatbot Copilot"
            className={`p-1.5 rounded-lg transition-all cursor-pointer ${
              activeTab === 'chat'
                ? 'bg-indigo-600 text-white shadow-sm'
                : 'text-slate-500 dark:text-neutral-400 hover:text-slate-900 dark:hover:text-neutral-200 hover:bg-slate-100 dark:hover:bg-neutral-900'
            }`}
          >
            <Bot className="w-4 h-4" />
          </button>

          {/* C Code Runner & Compiler */}
          <button
            onClick={() => {
              setActiveTab('code');
              onSelectStudioTool?.('code');
            }}
            title="C Code Runner & GCC Compiler"
            className={`p-1.5 rounded-lg transition-all cursor-pointer ${
              activeTab === 'code'
                ? 'bg-emerald-600 text-white shadow-sm'
                : 'text-slate-500 dark:text-neutral-400 hover:text-slate-900 dark:hover:text-neutral-200 hover:bg-slate-100 dark:hover:bg-neutral-900'
            }`}
          >
            <Terminal className="w-4 h-4" />
          </button>

          {/* Table of Contents (Outline) */}
          <button
            onClick={() => {
              setActiveTab('outline');
              onSelectStudioTool?.(null);
            }}
            title="Table of Contents Generator"
            className={`p-1.5 rounded-lg transition-all cursor-pointer ${
              activeTab === 'outline'
                ? 'bg-slate-900 dark:bg-neutral-800 text-white border border-slate-900 dark:border-neutral-700/80 shadow-sm'
                : 'text-slate-500 dark:text-neutral-400 hover:text-slate-900 dark:hover:text-neutral-200 hover:bg-slate-100 dark:hover:bg-neutral-900'
            }`}
          >
            <List className="w-4 h-4" />
          </button>

          {/* Graph & Backlinks View */}
          <button
            onClick={() => {
              setActiveTab('graph_backlinks');
              onSelectStudioTool?.('graph');
            }}
            title="Vault & Linked Mentions"
            className={`p-1.5 rounded-lg transition-all cursor-pointer ${
              activeTab === 'graph_backlinks'
                ? 'bg-slate-900 dark:bg-neutral-800 text-white border border-slate-900 dark:border-neutral-700/80 shadow-sm'
                : 'text-slate-500 dark:text-neutral-400 hover:text-slate-900 dark:hover:text-neutral-200 hover:bg-slate-100 dark:hover:bg-neutral-900'
            }`}
          >
            <GitFork className="w-4 h-4" />
          </button>

          {/* Outgoing Links */}
          <button
            onClick={() => {
              setActiveTab('outgoing');
              onSelectStudioTool?.(null);
            }}
            title="Outgoing Links & Concepts"
            className={`p-1.5 rounded-lg transition-all cursor-pointer ${
              activeTab === 'outgoing'
                ? 'bg-slate-900 dark:bg-neutral-800 text-white border border-slate-900 dark:border-neutral-700/80 shadow-sm'
                : 'text-slate-500 dark:text-neutral-400 hover:text-slate-900 dark:hover:text-neutral-200 hover:bg-slate-100 dark:hover:bg-neutral-900'
            }`}
          >
            <ExternalLink className="w-4 h-4" />
          </button>

          {/* Properties & Tags Explorer */}
          <button
            onClick={() => {
              setActiveTab('tags');
              onSelectStudioTool?.('tags');
            }}
            title="Properties & Tags Explorer"
            className={`p-1.5 rounded-lg transition-all cursor-pointer ${
              activeTab === 'tags'
                ? 'bg-slate-900 dark:bg-neutral-800 text-white border border-slate-900 dark:border-neutral-700/80 shadow-sm'
                : 'text-slate-500 dark:text-neutral-400 hover:text-slate-900 dark:hover:text-neutral-200 hover:bg-slate-100 dark:hover:bg-neutral-900'
            }`}
          >
            <Tag className="w-4 h-4" />
          </button>

          {/* Study Flashcards Deck */}
          <button
            onClick={() => {
              setActiveTab('flashcards');
              onSelectStudioTool?.('flashcards');
            }}
            title="Flashcards Study Deck"
            className={`p-1.5 rounded-lg transition-all cursor-pointer ${
              activeTab === 'flashcards'
                ? 'bg-indigo-600 text-white shadow-sm'
                : 'text-slate-500 dark:text-neutral-400 hover:text-slate-900 dark:hover:text-neutral-200 hover:bg-slate-100 dark:hover:bg-neutral-900'
            }`}
          >
            <Layers className="w-4 h-4" />
          </button>
        </div>

        {/* Right close panel button */}
        {onTogglePanel && (
          <button
            onClick={onTogglePanel}
            title="Collapse Right Sidebar"
            className="p-1.5 text-slate-500 dark:text-neutral-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-neutral-800 rounded-lg cursor-pointer transition-colors"
          >
            <PanelRightClose className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Main Tab Content Body */}
      <div className="flex-1 overflow-hidden flex flex-col min-h-0 bg-slate-50 dark:bg-[#0e0f15]">
        {/* TAB 1: AI CHATBOT COPILOT */}
        {activeTab === 'chat' && (
          <div className="flex-1 h-full min-h-0 overflow-hidden">
            <AiChatbot
              currentDocument={currentDocument}
              allDocs={allDocs}
              workspaces={workspaces}
              activeWorkspaceId={activeWorkspaceId}
              attachments={attachments}
              flashcards={flashcards}
              user={user}
              onApplyAction={handleAiAction}
              onWorkspaceMutation={onWorkspaceMutation}
              onSelectDocument={onSelectDocument}
              onClose={() => {
                setActiveTab('outline');
                onSelectStudioTool?.(null);
              }}
            />
          </div>
        )}

        {/* TAB 2: C CODE RUNNER & COMPILER */}
        {activeTab === 'code' && (
          <div className="flex-1 h-full min-h-0 overflow-hidden">
            <CCodeRunner
              promptUser={user?.email ? user.email.split('@')[0] : 'developer'}
              isMaximized={isCodeMaximized}
              onToggleMaximize={onToggleCodeMaximize}
              onInsertCodeToDoc={(code, lang, executionResult) => {
                onAddBlockToDoc?.('code', code, {
                  language: lang as any,
                  ...(executionResult
                    ? {
                        executionResult,
                        output: executionResult.stdout || executionResult.stderr || '',
                      }
                    : {}),
                });
              }}
            />
          </div>
        )}

        {/* TAB 3: TABLE OF CONTENTS GENERATOR */}
        {activeTab === 'outline' && (
          <div className="flex-1 flex flex-col h-full min-h-0 overflow-hidden bg-slate-50 dark:bg-[#0c0d12]">
            {/* TOC Sub-header */}
            <div className="bg-white dark:bg-[#111218] border-b border-slate-200 dark:border-neutral-800/80 px-3 py-2 flex items-center justify-between shrink-0 text-xs">
              <div className="flex items-center gap-1.5">
                <span className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                  <List className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" /> Table of Contents
                </span>
                <span className="text-[10px] font-mono text-slate-500 dark:text-neutral-400 bg-slate-100 dark:bg-neutral-900 px-1.5 py-0.2 rounded border border-slate-200 dark:border-neutral-800">
                  {parsedHeadings.length} {parsedHeadings.length === 1 ? 'heading' : 'headings'}
                </span>
              </div>

              <div className="flex items-center gap-1">
                {hasNestedHeadings && (
                  <button
                    onClick={toggleCollapseAllToc}
                    className="p-1 text-slate-500 dark:text-neutral-400 hover:text-slate-900 dark:hover:text-white bg-slate-100 dark:bg-neutral-900 hover:bg-slate-200 dark:hover:bg-neutral-800 rounded border border-slate-200 dark:border-neutral-800 transition-colors cursor-pointer"
                    title="Expand / Collapse Nested Sub-headers"
                  >
                    <ChevronsUpDown className="w-3 h-3" />
                  </button>
                )}

                {parsedHeadings.length > 0 && (
                  <button
                    onClick={handleCopyOutline}
                    className="flex items-center gap-1 text-[11px] text-slate-600 dark:text-neutral-400 hover:text-slate-900 dark:hover:text-white bg-slate-100 dark:bg-neutral-900 hover:bg-slate-200 dark:hover:bg-neutral-800 px-2 py-0.5 rounded border border-slate-200 dark:border-neutral-800 transition-colors cursor-pointer"
                    title="Copy Table of Contents as Markdown"
                  >
                    {copiedOutline ? (
                      <>
                        <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                        <span className="text-emerald-600 dark:text-emerald-400">Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" />
                        <span>Copy MD</span>
                      </>
                    )}
                  </button>
                )}
              </div>
            </div>

            {/* Quick Filter Input */}
            {parsedHeadings.length > 3 && (
              <div className="px-3 py-1.5 bg-white/80 dark:bg-[#0e0f15] border-b border-slate-200 dark:border-neutral-800/80 flex items-center gap-1.5 shrink-0">
                <Search className="w-3 h-3 text-slate-400 dark:text-neutral-500 shrink-0" />
                <input
                  type="text"
                  placeholder="Filter headings in document..."
                  value={outlineFilter}
                  onChange={(e) => setOutlineFilter(e.target.value)}
                  className="w-full bg-transparent text-[11px] text-slate-800 dark:text-neutral-200 placeholder-slate-400 dark:placeholder-neutral-500 focus:outline-none font-sans"
                />
                {outlineFilter && (
                  <button
                    onClick={() => setOutlineFilter('')}
                    className="text-slate-400 dark:text-neutral-500 hover:text-slate-900 dark:hover:text-white cursor-pointer text-xs"
                  >
                    ✕
                  </button>
                )}
              </div>
            )}

            {/* Nested Clickable Heading Navigation Tree */}
            <div className="flex-1 overflow-y-auto p-2.5 space-y-1 custom-scrollbar min-h-0">
              {filteredHeadingTree.length > 0 ? (
                (() => {
                  const isFiltering = outlineFilter.trim().length > 0;
                  const renderTocNode = (node: TocTreeNode, depth = 0): React.ReactNode => {
                    const isActive = activeHeadingId === node.id;
                    const hasChildren = node.children.length > 0;
                    const isCollapsed = !isFiltering && Boolean(collapsedTocNodes[node.id]);

                    const badgeColors = {
                      1: 'bg-indigo-50 dark:bg-indigo-950/80 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800/70',
                      2: 'bg-sky-50 dark:bg-cyan-950/80 text-sky-700 dark:text-cyan-300 border-sky-200 dark:border-cyan-800/70',
                      3: 'bg-emerald-50 dark:bg-emerald-950/80 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/70',
                    }[node.level] || 'bg-slate-100 dark:bg-neutral-900 text-slate-600 dark:text-neutral-400 border-slate-200 dark:border-neutral-800';

                    return (
                      <div key={node.id} className="space-y-0.5">
                        <div
                          onClick={() => handleScrollToHeading(node)}
                          className={`group py-1.5 px-1.5 rounded-lg flex items-center justify-between text-xs cursor-pointer transition-all ${
                            isActive
                              ? 'bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-300 dark:border-indigo-700/80 text-slate-950 dark:text-white font-semibold'
                              : 'hover:bg-slate-200/60 dark:hover:bg-neutral-900/90 text-slate-700 dark:text-neutral-300 hover:text-slate-950 dark:hover:text-white border border-transparent'
                          }`}
                          title={`Jump to: ${node.text}`}
                        >
                          <div className="flex items-center gap-1.5 min-w-0 flex-1">
                            {hasChildren ? (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  toggleTocNodeCollapse(node.id);
                                }}
                                className="p-0.5 rounded hover:bg-slate-200 dark:hover:bg-neutral-800 text-slate-400 dark:text-neutral-400 hover:text-slate-900 dark:hover:text-white shrink-0 cursor-pointer transition-colors"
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
                                <span
                                  className={`w-1 h-1 rounded-full ${
                                    depth === 0 ? 'bg-slate-400 dark:bg-neutral-600' : 'bg-slate-300 dark:bg-neutral-700'
                                  }`}
                                />
                              </span>
                            )}

                            <span
                              className={`text-[9px] font-mono px-1 py-0.2 rounded border shrink-0 ${badgeColors}`}
                            >
                              H{node.level}
                            </span>
                            <span
                              className={`truncate group-hover:translate-x-0.5 transition-transform ${
                                node.level === 1
                                  ? 'font-semibold text-slate-900 dark:text-neutral-100'
                                  : node.level === 2
                                  ? 'font-medium text-slate-800 dark:text-neutral-200'
                                  : 'text-slate-600 dark:text-neutral-300'
                              }`}
                            >
                              {node.text}
                            </span>
                          </div>

                          <div className="flex items-center gap-1 shrink-0 ml-1">
                            {hasChildren && isCollapsed && (
                              <span className="text-[9px] font-mono text-slate-500 dark:text-neutral-500 bg-slate-100 dark:bg-neutral-900 border border-slate-200 dark:border-neutral-800 px-1 rounded">
                                {node.children.length}
                              </span>
                            )}
                            <ChevronRight className="w-3 h-3 text-slate-400 dark:text-neutral-600 group-hover:text-indigo-600 dark:group-hover:text-indigo-400 opacity-0 group-hover:opacity-100 transition-opacity" />
                          </div>
                        </div>

                        {hasChildren && !isCollapsed && (
                          <div className="ml-3 pl-2 border-l border-slate-200 dark:border-neutral-800/80 space-y-0.5">
                            {node.children.map((child) => renderTocNode(child, depth + 1))}
                          </div>
                        )}
                      </div>
                    );
                  };

                  return filteredHeadingTree.map((node) => renderTocNode(node, 0));
                })()
              ) : (
                <div className="p-6 text-center space-y-3">
                  <div className="w-10 h-10 rounded-2xl bg-white dark:bg-neutral-900 border border-slate-200 dark:border-neutral-800 flex items-center justify-center mx-auto text-slate-400 dark:text-neutral-500">
                    <Hash className="w-5 h-5" />
                  </div>
                  <div>
                    <p className="text-xs font-semibold text-slate-700 dark:text-neutral-300">
                      {outlineFilter ? 'No matching headings found' : 'No headings in active document'}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-neutral-500 mt-1">
                      {outlineFilter
                        ? 'Try clearing the search query.'
                        : 'Add heading blocks or # / ## / ### lines in paragraphs to automatically generate your nested outline.'}
                    </p>
                  </div>

                  {!outlineFilter && onAddBlockToDoc && (
                    <button
                      onClick={() => onAddBlockToDoc('heading', 'New Section Heading')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold transition-all cursor-pointer shadow-sm mx-auto"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add First Heading</span>
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* TOC Footer Guidance */}
            <div className="bg-white dark:bg-[#0e0f15] border-t border-slate-200 dark:border-neutral-800/80 px-3 py-2 flex items-center justify-between text-[10px] font-mono text-slate-500 dark:text-neutral-500 shrink-0">
              <span>Click any heading to scroll into view</span>
              {onAddBlockToDoc && (
                <button
                  onClick={() => onAddBlockToDoc('heading', 'New Section')}
                  className="text-indigo-600 dark:text-indigo-400 hover:text-indigo-500 dark:hover:text-indigo-300 flex items-center gap-1 cursor-pointer"
                  title="Add new heading block"
                >
                  <Plus className="w-3 h-3" /> Add H1
                </button>
              )}
            </div>
          </div>
        )}

        {/* TAB 4: GRAPH & LINKED MENTIONS VIEW */}
        {activeTab === 'graph_backlinks' && (
          <div className="flex-1 flex flex-col h-full min-h-0 overflow-hidden bg-slate-50 dark:bg-[#0c0d12]">
            <div
              className={`${
                viewMode === 'reading' ? 'h-[270px]' : 'h-[230px]'
              } w-full shrink-0 border-b border-slate-200 dark:border-neutral-800/80 relative bg-slate-100 dark:bg-[#090a0d] overflow-hidden`}
            >
              <FullPageGraphView
                mode="compact"
                readOnly={viewMode === 'reading'}
                document={currentDocument}
                allDocuments={allDocs}
                onSelectDocument={onSelectDocument}
                onExpand={handleExpandToFullGraph}
              />
            </div>

            <div className="bg-white dark:bg-[#111218] border-b border-slate-200 dark:border-neutral-800/80 px-3 py-2 flex items-center justify-between shrink-0 text-xs">
              <span className="font-bold text-slate-800 dark:text-neutral-300">
                Backlinks ({mentionsData.length})
              </span>
              <div className="flex items-center gap-1">
                <button
                  onClick={() => setShowSearchInput(!showSearchInput)}
                  className="p-1 hover:bg-slate-100 dark:hover:bg-neutral-800 rounded text-slate-500 dark:text-neutral-400 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
                  title="Search mentions"
                >
                  <Search className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={toggleCollapseAll}
                  className="p-1 hover:bg-slate-100 dark:hover:bg-neutral-800 rounded text-slate-500 dark:text-neutral-400 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
                  title="Collapse / Expand All"
                >
                  <ChevronsUpDown className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {showSearchInput && (
              <div className="px-3 py-1.5 bg-white dark:bg-[#0b0c10] border-b border-slate-200 dark:border-neutral-800 flex items-center gap-2">
                <input
                  type="text"
                  placeholder="Filter mentions..."
                  value={mentionsSearch}
                  onChange={(e) => setMentionsSearch(e.target.value)}
                  className="w-full bg-slate-50 dark:bg-neutral-900 border border-slate-200 dark:border-neutral-800 rounded px-2 py-1 text-xs text-slate-900 dark:text-neutral-200 placeholder-slate-400 dark:placeholder-neutral-500 focus:outline-none focus:border-indigo-500"
                />
              </div>
            )}

            <div className="flex-1 overflow-y-auto custom-scrollbar p-3 space-y-3">
              {mentionsData.length === 0 ? (
                <div className="py-6 px-3 text-center space-y-1.5">
                  <p className="text-xs font-medium text-slate-600 dark:text-neutral-400">No backlinks to this jotting yet</p>
                  <p className="text-[11px] text-slate-500 dark:text-neutral-500">
                    Reference <span className="font-mono text-indigo-600 dark:text-indigo-400">[[{currentDocument?.title || 'Note Title'}]]</span> from another .md jotting to link them here.
                  </p>
                </div>
              ) : (
                mentionsData
                  .filter((group) => group.title.toLowerCase().includes(mentionsSearch.toLowerCase()))
                  .map((group) => {
                    const isCollapsed = collapsedGroups[group.title];
                    return (
                      <div key={group.title} className="space-y-1.5">
                        <div
                          onClick={() => toggleGroupCollapse(group.title)}
                          className="flex items-center justify-between py-1 px-1.5 rounded hover:bg-slate-200/70 dark:hover:bg-neutral-800/60 cursor-pointer text-xs font-semibold text-slate-800 dark:text-neutral-300 transition-colors"
                        >
                          <div className="flex items-center gap-1.5 truncate">
                            {isCollapsed ? (
                              <ChevronRight className="w-3.5 h-3.5 text-slate-400 dark:text-neutral-500 shrink-0" />
                            ) : (
                              <ChevronDown className="w-3.5 h-3.5 text-slate-400 dark:text-neutral-500 shrink-0" />
                            )}
                            <span
                              onClick={(e) => {
                                e.stopPropagation();
                                onSelectDocument(group.docId);
                              }}
                              className="text-indigo-600 dark:text-indigo-400 hover:underline truncate"
                            >
                              {group.title}
                            </span>
                          </div>
                          <span className="text-[10px] font-mono text-slate-500 dark:text-neutral-500 bg-white dark:bg-neutral-900 px-1.5 py-0.5 rounded border border-slate-200 dark:border-neutral-800 shrink-0">
                            {group.snippets.length}
                          </span>
                        </div>

                        {!isCollapsed && (
                          <div className="pl-4 space-y-1.5">
                            {group.snippets.map((snippet, sIdx) => (
                              <div
                                key={sIdx}
                                onClick={() => onSelectDocument(group.docId)}
                                className="bg-white dark:bg-[#12131a] hover:bg-slate-50 dark:hover:bg-[#171822] border border-slate-200 dark:border-neutral-800/80 hover:border-slate-300 dark:hover:border-neutral-700/80 rounded-lg p-2.5 transition-all cursor-pointer shadow-xs"
                              >
                                <p className="text-xs text-slate-700 dark:text-neutral-300 leading-relaxed font-sans">
                                  {renderHighlightedSnippet(snippet)}
                                </p>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })
              )}
            </div>

            <div className="bg-white dark:bg-[#0a0b0e] border-t border-slate-200 dark:border-neutral-800/80 px-3 py-1.5 flex items-center justify-between text-[11px] font-mono text-slate-500 dark:text-neutral-400 shrink-0 select-none">
              <span>{docStats.backlinksCount} backlinks</span>
              <Edit3 className="w-3 h-3 text-slate-400 dark:text-neutral-500" />
              <span>{docStats.words} words {docStats.chars} chars</span>
            </div>
          </div>
        )}

        {/* TAB 5: OUTGOING LINKS */}
        {activeTab === 'outgoing' && currentDocument && (
          <div className="p-3 h-full overflow-y-auto custom-scrollbar">
            <BacklinksPanel
              currentDocument={currentDocument}
              allDocs={allDocs}
              onSelectDocument={onSelectDocument}
              onAddConceptWikilink={onAddConceptWikilink}
              onAddBlockToDoc={onAddBlockToDoc}
            />
          </div>
        )}

        {/* TAB 6: WORKSPACE PROPERTIES & TAGS EXPLORER */}
        {activeTab === 'tags' && (
          <WorkspacePropertiesExplorer
            currentDocument={currentDocument}
            allDocs={allDocs}
            activeWorkspaceId={activeWorkspaceId}
            viewMode={viewMode}
            showPropertiesInReadingMode={showPropertiesInReadingMode}
            onTogglePropertiesInReadingMode={onTogglePropertiesInReadingMode}
            onSelectDocument={onSelectDocument}
            onUpdateTags={onUpdateTags}
            onUpdateProperties={onUpdateProperties}
          />
        )}

        {/* TAB 7: INTERACTIVE FLASHCARDS DECK */}
        {activeTab === 'flashcards' && (
          <FlashcardsDeckPanel
            flashcards={flashcards}
            documentTitle={currentDocument?.title}
            isGenerating={isGeneratingFlashcards}
            onGenerateFlashcards={onGenerateFlashcards}
            onUpdateFlashcards={onUpdateFlashcards}
          />
        )}
      </div>
    </aside>
  );
});

RightPanel.displayName = 'RightPanel';

