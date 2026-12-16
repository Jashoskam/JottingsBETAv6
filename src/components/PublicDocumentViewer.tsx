import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  GitFork,
  ExternalLink,
  Lightbulb,
  AlertTriangle,
  Info,
  AlertCircle,
  CheckSquare,
  Square,
  FileText,
  ArrowLeft,
  LogOut,
  ShieldCheck,
  CopyPlus,
  Check,
  Users,
  Lock,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  PanelLeftClose,
  PanelLeftOpen,
  Maximize2,
  Search,
  X,
  Link2,
  Clock,
  Copy,
  User,
  Plus,
  Minus,
  LogIn,
  ChevronLeft,
  ChevronRight,
  Radio,
} from 'lucide-react';
import { JotDocument, ContentBlock, WorkspaceNotepad, UnisonUser } from '../types';
import { getBannerVisualStyles } from '../utils/grainyBannerGenerator';
import { SmartImage, ImageSourceBadge } from './SmartImage';
import { AppLogo } from './AppLogo';
import {
  fetchPublicSharedDocumentWithGraph,
  subscribeToPublicDocument,
  subscribeToDocumentViewerPresence,
  DocumentViewerPresence,
  getEffectiveFileShareExpiry,
  getEffectiveTreeShareExpiry,
  getRemainingShareTimeLabel,
} from '../lib/supabase';
import {
  fetchLiveJottingApi,
  fetchLiveWorkspaceApi,
  liveJottingToSharedViewerResult,
  liveWorkspaceToSharedViewerResult,
} from '../lib/profileLiveApi';
import { FormattedContent } from './FormattedContent';
import { InteractiveMindmap } from './InteractiveMindmap';
import { CodeBlock } from './CodeBlock';
import { LatexObject } from './LatexObject';
import { QuoteBlock } from './QuoteBlock';
import { QuestionBlock } from './QuestionBlock';
import { InteractiveBlock } from './InteractiveBlock';
import { TableBlock } from './TableBlock';
import { MermaidAndFreehandDiagram } from './MermaidAndFreehandDiagram';
import { WorkspaceNotepadLayer } from './WorkspaceNotepadLayer';
import { FullPageGraphView } from './FullPageGraphView';
import {
  computeBacklinks,
  isMarkdownJottingDoc,
  buildJottingsBacklinkGraph,
  extractWikilinks,
  extractMarkdownFileLinks,
  extractDocumentTextSegments,
  normalizeJottingLookupKey,
} from '../utils/wikilinkParser';
import { getBlockAppearance } from './CenterPanel';
import { JottingLogoLoader } from './JottingLogoLoader';
import { extractCleanRawDocumentText, handleReadingModeClipboardCopy } from '../utils/rawTextExtractor';

export interface LiveViewerRouteTarget {
  kind: 'live-workspace' | 'live-jotting';
  slug: string;
}

interface PublicDocumentViewerProps {
  viewParam?: string;
  liveRoute?: LiveViewerRouteTarget;
  viewerUser?: UnisonUser | null;
  onCopyToWorkspace?: (doc: JotDocument) => Promise<void>;
  onRequestSignIn?: (pendingRemixDoc?: JotDocument) => void;
  onSignOut?: () => void;
  onNavigatePortal?: (queryOrPath: string) => void;
}

export const PublicDocumentViewer: React.FC<PublicDocumentViewerProps> = ({
  viewParam = '',
  liveRoute,
  viewerUser,
  onCopyToWorkspace,
  onRequestSignIn,
  onSignOut,
  onNavigatePortal,
}) => {
  const isLoggedIn = Boolean(viewerUser);
  const [activeViewParam, setActiveViewParam] = useState(viewParam);
  const [activeNoteParam, setActiveNoteParam] = useState<string>(() => {
    if (typeof window === 'undefined') return '';
    const params = new URLSearchParams(window.location.search);
    return (params.get('note') || '').trim();
  });
  const [doc, setDoc] = useState<JotDocument | null>(null);
  const [graphDocuments, setGraphDocuments] = useState<JotDocument[]>([]);
  const [liveMeta, setLiveMeta] = useState<{
    kind: 'live-workspace' | 'live-jotting';
    slug: string;
    title?: string;
    description?: string;
    workspaceName?: string;
    ownerHandle?: string;
    ownerDisplayName?: string;
    contextMode?: string;
    views?: number;
  } | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [expiredInfo, setExpiredInfo] = useState<{
    scope?: 'file' | 'tree';
    expiresAt?: string;
  } | null>(null);
  const [isCopying, setIsCopying] = useState(false);
  const [copySuccess, setCopySuccess] = useState(false);
  const [activeViewers, setActiveViewers] = useState<DocumentViewerPresence[]>([]);
  const [failedAvatarIds, setFailedAvatarIds] = useState<Record<string, boolean>>({});
  const [isLeftSidebarOpen, setIsLeftSidebarOpen] = useState(true);
  const [leftSidebarTab, setLeftSidebarTab] = useState<'jottings' | 'backlinks'>('jottings');
  const [jottingSearch, setJottingSearch] = useState('');
  const [isFullGraphOpen, setIsFullGraphOpen] = useState(false);
  const [isUserMenuOpen, setIsUserMenuOpen] = useState(false);
  const userPillRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isUserMenuOpen) return;
    const handleOutsideClick = (e: MouseEvent) => {
      if (userPillRef.current && !userPillRef.current.contains(e.target as Node)) {
        setIsUserMenuOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsUserMenuOpen(false);
    };
    window.addEventListener('mousedown', handleOutsideClick);
    window.addEventListener('keydown', handleEsc);
    return () => {
      window.removeEventListener('mousedown', handleOutsideClick);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [isUserMenuOpen]);

  useEffect(() => {
    setActiveViewParam(viewParam);
  }, [viewParam]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handlePopState = () => {
      const params = new URLSearchParams(window.location.search);
      const next = (params.get('view') || params.get('share') || '').trim();
      const nextNote = (params.get('note') || '').trim();
      if (next) setActiveViewParam(next);
      setActiveNoteParam(nextNote);
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const getSafeExternalHref = (rawUrl?: string): string | null => {
    if (!rawUrl) return null;
    try {
      const parsed = new URL(rawUrl, typeof window !== 'undefined' ? window.location.origin : 'https://localhost');
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        return parsed.toString();
      }
      return null;
    } catch {
      return null;
    }
  };
  const [readerZoom, setReaderZoom] = useState<number>(() => {
    try {
      const saved = Number(localStorage.getItem('jotting_reader_zoom'));
      if (Number.isFinite(saved) && saved >= 60 && saved <= 180) return saved;
    } catch {}
    return 100;
  });

  useEffect(() => {
    try {
      localStorage.setItem('jotting_reader_zoom', String(readerZoom));
    } catch {}
  }, [readerZoom]);

  // Ephemeral viewer-local UI state for interactive accordions & collapsible sticky notes
  const [questionUiOverrides, setQuestionUiOverrides] = useState<
    Record<string, Partial<ContentBlock>>
  >({});
  const [notepadCollapsedOverrides, setNotepadCollapsedOverrides] = useState<Record<string, boolean>>({});

  const activeDocIdRef = useRef<string | null>(null);
  const isTreeShareRef = useRef<boolean>(false);

  useEffect(() => {
    activeDocIdRef.current = doc?.id || null;
    const jottingCount = (graphDocuments || []).filter(isMarkdownJottingDoc).length;
    isTreeShareRef.current = Boolean(
      doc && doc.shareScope !== 'file' && (doc.shareScope === 'tree' || jottingCount > 1)
    );
  }, [doc?.id, doc?.shareScope, graphDocuments]);

  useEffect(() => {
    let active = true;
    let presenceChannel: { unsubscribe?: () => void } | null = null;
    let pollInterval: number | null = null;

    const loadLiveRoute = async (silent = false) => {
      if (!liveRoute) return;
      if (!silent) {
        setIsLoading(true);
        setNotFound(false);
        setExpiredInfo(null);
      }

      if (liveRoute.kind === 'live-jotting') {
        const res = await fetchLiveJottingApi(liveRoute.slug, silent);
        if (!active) return;
        if (!res) {
          if (!silent) {
            setDoc(null);
            setGraphDocuments([]);
            setLiveMeta(null);
            setNotFound(true);
            setIsLoading(false);
          }
          return;
        }
        const converted = liveJottingToSharedViewerResult(res);
        activeDocIdRef.current = converted.document.id;
        isTreeShareRef.current = false;
        setLiveMeta({
          kind: 'live-jotting',
          slug: res.slug,
          title: res.title,
          workspaceName: res.workspaceName,
          ownerHandle: res.ownerHandle,
          ownerDisplayName: res.ownerDisplayName,
          views: res.views,
        });
        setDoc(converted.document);
        setGraphDocuments(converted.graphDocuments);
        setIsLoading(false);
        if (typeof window !== 'undefined' && converted.document.title) {
          window.document.title = `${converted.document.title} — Reading View`;
        }
        return;
      }

      const ws = await fetchLiveWorkspaceApi(liveRoute.slug, silent);
      if (!active) return;
      if (!ws) {
        if (!silent) {
          setDoc(null);
          setGraphDocuments([]);
          setLiveMeta(null);
          setNotFound(true);
          setIsLoading(false);
        }
        return;
      }
      const targetNote = activeDocIdRef.current || activeNoteParam || undefined;
      const converted = liveWorkspaceToSharedViewerResult(ws, targetNote);
      setLiveMeta({
        kind: 'live-workspace',
        slug: ws.slug,
        title: ws.title,
        description: ws.description,
        ownerHandle: ws.ownerHandle,
        ownerDisplayName: ws.ownerDisplayName,
        contextMode: ws.contextMode,
        views: ws.views,
      });
      if (!converted.document) {
        setDoc(null);
        setGraphDocuments([]);
        setNotFound(true);
        setIsLoading(false);
        return;
      }
      activeDocIdRef.current = converted.document.id;
      isTreeShareRef.current = true;
      setGraphDocuments(converted.graphDocuments);
      setDoc(converted.document);
      setIsLoading(false);
      if (typeof window !== 'undefined' && converted.document.title) {
        window.document.title = `${converted.document.title} — Reading View`;
      }
    };

    const loadShared = async () => {
      setIsLoading(true);
      setNotFound(false);
      setExpiredInfo(null);
      setLiveMeta(null);
      const result = await fetchPublicSharedDocumentWithGraph(activeViewParam, {
        noteId: activeNoteParam || undefined,
      });
      if (!active) return;

      if (result?.expired) {
        setDoc(null);
        setGraphDocuments([]);
        setExpiredInfo({ scope: result.expiredScope, expiresAt: result.expiresAt });
        setIsLoading(false);
        return;
      }

      if (!result?.document) {
        setDoc(null);
        setGraphDocuments([]);
        setNotFound(true);
        setIsLoading(false);
        return;
      }

      const fetched = result.document;
      const initialIsTree = Boolean(
        fetched.shareScope !== 'file' &&
          (fetched.shareScope === 'tree' ||
            result.graphDocuments.filter(isMarkdownJottingDoc).length > 1)
      );
      activeDocIdRef.current = fetched.id;
      isTreeShareRef.current = initialIsTree;

      setDoc(initialIsTree ? { ...fetched, shareScope: 'tree' } : fetched);
      setGraphDocuments(result.graphDocuments);
      setIsLoading(false);

      if (typeof window !== 'undefined' && fetched.title) {
        window.document.title = `${fetched.title} — Reading View`;
      }

      // Live Realtime Presence subscription showing authenticated readers in a vertical stack on the left
      if (viewerUser?.id) {
        presenceChannel = subscribeToDocumentViewerPresence(fetched.id, viewerUser, {
          authorName: fetched.author,
          onViewersChange: (viewers) => {
            if (active) setActiveViewers(viewers);
          },
        });
      }
    };

    if (liveRoute) {
      activeDocIdRef.current = activeNoteParam || null;
      void loadLiveRoute(false);
      pollInterval = window.setInterval(() => {
        void loadLiveRoute(true);
      }, 15_000);
    } else {
      void loadShared();
    }

    return () => {
      active = false;
      if (pollInterval !== null) {
        window.clearInterval(pollInterval);
      }
      try {
        presenceChannel?.unsubscribe?.();
      } catch {
        // ignore cleanup error
      }
    };
  }, [activeViewParam, liveRoute?.kind, liveRoute?.slug, viewerUser?.id]);

  // Live Supabase Realtime subscription keyed to whichever note is currently active in the viewer (skipped for live routes which poll /api/live/*)
  useEffect(() => {
    if (liveRoute) return;
    const activeDocId = doc?.id;
    if (!activeDocId) return;
    let active = true;
    const channel = subscribeToPublicDocument(activeDocId, (updatedDoc) => {
      if (!active) return;
      const nextDoc = isTreeShareRef.current
        ? { ...updatedDoc, shareScope: 'tree' as const }
        : updatedDoc;
      setGraphDocuments((prev) =>
        prev.some((d) => d.id === nextDoc.id)
          ? prev.map((d) => (d.id === nextDoc.id ? nextDoc : d))
          : [nextDoc, ...prev]
      );
      if (activeDocIdRef.current === updatedDoc.id) {
        setDoc(nextDoc);
      }
    });

    return () => {
      active = false;
      try {
        channel?.unsubscribe?.();
      } catch {
        // ignore cleanup error
      }
    };
  }, [doc?.id, liveRoute]);

  // Fast client-side switch when clicking notes or using browser Back/Forward within the same shared file tree
  useEffect(() => {
    if (graphDocuments.length === 0) return;
    const target = activeNoteParam
      ? graphDocuments.find((d) => d.id === activeNoteParam)
      : (doc?.treeRootDocId ? graphDocuments.find((d) => d.id === doc.treeRootDocId) : undefined) ||
        graphDocuments[0];
    if (!target || doc?.id === target.id) return;
    activeDocIdRef.current = target.id;
    setDoc((prev) => ({
      ...target,
      shareScope: prev?.shareScope === 'tree' || isTreeShareRef.current ? 'tree' : target.shareScope,
    }));
    if (typeof window !== 'undefined' && target.title) {
      window.document.title = `${target.title} — Reading View`;
    }
  }, [activeNoteParam, graphDocuments, doc?.id, doc?.treeRootDocId]);

  const handleNavigateGraphDocument = (targetDocIdOrTitle: string) => {
    const cleanTarget = (targetDocIdOrTitle || '').trim();
    if (!cleanTarget) return;
    const lookupKey = normalizeJottingLookupKey(cleanTarget);
    const targetDoc =
      graphDocuments.find((d) => d.id === cleanTarget) ||
      (lookupKey
        ? graphDocuments.find(
            (d) =>
              normalizeJottingLookupKey(d.title || '') === lookupKey ||
              (d.shareSlug && normalizeJottingLookupKey(d.shareSlug) === lookupKey)
          )
        : undefined);
    if (!targetDoc || targetDoc.id === doc?.id) return;

    if (liveRoute?.kind === 'live-workspace') {
      activeDocIdRef.current = targetDoc.id;
      isTreeShareRef.current = true;
      setDoc({ ...targetDoc, shareScope: 'tree' });
      setActiveNoteParam(targetDoc.id);
      if (typeof window !== 'undefined') {
        const url = new URL(window.location.href);
        url.searchParams.set('live-workspace', liveRoute.slug);
        url.searchParams.set('note', targetDoc.id);
        url.searchParams.delete('view');
        url.searchParams.delete('share');
        window.history.pushState({}, '', url.toString());
        if (targetDoc.title) {
          window.document.title = `${targetDoc.title} — Reading View`;
        }
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    const treeSlug = (doc?.treeShareSlug || activeViewParam || '').trim();
    if (treeSlug) {
      activeDocIdRef.current = targetDoc.id;
      isTreeShareRef.current = true;
      setDoc({ ...targetDoc, shareScope: 'tree' });
      setActiveNoteParam(targetDoc.id);
      if (typeof window !== 'undefined') {
        const url = new URL(window.location.href);
        url.searchParams.set('view', treeSlug);
        url.searchParams.set('note', targetDoc.id);
        url.searchParams.delete('share');
        window.history.pushState({}, '', url.toString());
        if (targetDoc.title) {
          window.document.title = `${targetDoc.title} — Reading View`;
        }
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    const nextParam = (targetDoc.shareSlug || targetDoc.id).trim();
    if (!nextParam) return;
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      url.searchParams.set('view', nextParam);
      url.searchParams.delete('note');
      url.searchParams.delete('share');
      window.history.pushState({}, '', url.toString());
    }
    setActiveViewParam(nextParam);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const jottingGraphDocs = useMemo(() => {
    const list = (graphDocuments || []).filter(isMarkdownJottingDoc);
    if (doc && isMarkdownJottingDoc(doc) && !list.some((d) => d.id === doc.id)) {
      return [doc, ...list];
    }
    return list;
  }, [graphDocuments, doc]);

  const isTreeShare = Boolean(
    doc &&
      (liveRoute?.kind === 'live-workspace' ||
        (doc.shareScope !== 'file' && (doc.shareScope === 'tree' || jottingGraphDocs.length > 1)))
  );

  const effectiveAllDocs = useMemo(() => {
    if (!doc) return [];
    return isTreeShare ? (jottingGraphDocs.length > 0 ? jottingGraphDocs : [doc]) : [doc];
  }, [doc, isTreeShare, jottingGraphDocs]);

  const jottingsGraphSummary = useMemo(() => {
    return buildJottingsBacklinkGraph(effectiveAllDocs, doc?.id);
  }, [effectiveAllDocs, doc?.id]);

  // Preserve exact user-assigned workspace context ordering rather than re-sorting A-Z
  const filteredJottingDocs = useMemo(() => {
    const q = jottingSearch.trim().toLowerCase();
    const list = [...jottingGraphDocs];
    if (!q) return list;
    return list.filter((d) => (d.title || 'Untitled Jotting').toLowerCase().includes(q));
  }, [jottingGraphDocs, jottingSearch]);

  const activeSequenceIndex = useMemo(() => {
    if (!doc) return -1;
    return jottingGraphDocs.findIndex((d) => d.id === doc.id);
  }, [jottingGraphDocs, doc]);

  const prevSequenceDoc =
    activeSequenceIndex > 0 ? jottingGraphDocs[activeSequenceIndex - 1] : null;
  const nextSequenceDoc =
    activeSequenceIndex >= 0 && activeSequenceIndex < jottingGraphDocs.length - 1
      ? jottingGraphDocs[activeSequenceIndex + 1]
      : null;

  const incomingBacklinks = useMemo(() => {
    if (!doc || !isTreeShare) return [];
    const raw = computeBacklinks(doc.title, doc.id, effectiveAllDocs);
    const grouped = new Map<string, { docId: string; title: string; snippets: string[] }>();
    raw.forEach((b) => {
      if (!grouped.has(b.sourceDocId)) {
        grouped.set(b.sourceDocId, { docId: b.sourceDocId, title: b.sourceDocTitle, snippets: [] });
      }
      grouped.get(b.sourceDocId)!.snippets.push(b.snippet);
    });
    return Array.from(grouped.values());
  }, [doc, isTreeShare, effectiveAllDocs]);

  const outgoingLinks = useMemo(() => {
    if (!doc || !isTreeShare) return [];
    const lookup = new Map<string, JotDocument>();
    effectiveAllDocs.forEach((candidate) => {
      if (candidate.id === doc.id) return;
      const tKey = normalizeJottingLookupKey(candidate.title || '');
      if (tKey && !lookup.has(tKey)) lookup.set(tKey, candidate);
      if (candidate.shareSlug) {
        const sKey = normalizeJottingLookupKey(candidate.shareSlug);
        if (sKey && !lookup.has(sKey)) lookup.set(sKey, candidate);
      }
    });
    const grouped = new Map<string, { docId: string; title: string; snippets: string[] }>();
    const segments = extractDocumentTextSegments(doc);
    segments.forEach(({ text }) => {
      const links = [...extractWikilinks(text), ...extractMarkdownFileLinks(text)];
      links.forEach((link) => {
        const key = normalizeJottingLookupKey(link.targetTitle);
        const target = key ? lookup.get(key) : undefined;
        if (!target) return;
        const idx = text.toLowerCase().indexOf(link.raw.toLowerCase());
        const start = Math.max(0, idx - 30);
        const end = Math.min(text.length, (idx >= 0 ? idx : 0) + link.raw.length + 40);
        const snippet = `"...${text.substring(start, end).replace(/\s+/g, ' ').trim()}..."`;
        if (!grouped.has(target.id)) {
          grouped.set(target.id, {
            docId: target.id,
            title: (target.title || 'Untitled Note').replace(/\.md$/i, ''),
            snippets: [],
          });
        }
        grouped.get(target.id)!.snippets.push(snippet);
      });
    });
    return Array.from(grouped.values());
  }, [doc, isTreeShare, effectiveAllDocs]);

  const { wordCount, charCount } = useMemo(() => {
    if (!doc) return { wordCount: 0, charCount: 0 };
    const text = (doc.blocks || [])
      .map((b) =>
        [
          b.content,
          b.customSummary,
          ...(b.questionItems || []).map((q) => `${q.question} ${q.answer} ${q.moreDetails || ''}`),
        ]
          .filter(Boolean)
          .join(' ')
      )
      .join(' ')
      .trim();
    const words = text ? text.split(/\s+/).length : 0;
    return { wordCount: words, charCount: text.length };
  }, [doc]);

  const viewerNotepads: WorkspaceNotepad[] = useMemo(() => {
    if (!doc?.notepads) return [];
    return doc.notepads.map((pad) =>
      notepadCollapsedOverrides[pad.id] !== undefined
        ? { ...pad, collapsed: notepadCollapsedOverrides[pad.id] }
        : pad
    );
  }, [doc?.notepads, notepadCollapsedOverrides]);

  const [copiedRawDoc, setCopiedRawDoc] = useState(false);

  if (isLoading) {
    return (
      <JottingLogoLoader
        fullScreen
        size="md"
        variant="liquid"
        label="Opening document in Reading Mode..."
      />
    );
  }

  if (expiredInfo) {
    return (
      <div className="min-h-screen w-full bg-black text-white flex flex-col items-center justify-center p-6 font-sans">
        <div className="max-w-md w-full bg-neutral-950 border border-amber-500/30 rounded-2xl p-6 text-center space-y-4 shadow-2xl">
          <div className="w-11 h-11 rounded-xl bg-amber-950/50 border border-amber-500/40 flex items-center justify-center mx-auto text-amber-400">
            <Clock className="w-5 h-5" />
          </div>
          <div className="space-y-1.5">
            <h1 className="text-lg font-bold text-white">Shared link expired</h1>
            <p className="text-xs text-neutral-300 leading-relaxed">
              This {expiredInfo.scope === 'tree' ? 'file tree' : 'document'} sharing link was active for 1 week (7 days) and has now expired.
            </p>
            {expiredInfo.expiresAt && (
              <p className="text-[11px] font-mono text-amber-300/80">
                Expired on {new Date(expiredInfo.expiresAt).toLocaleString()}
              </p>
            )}
            <p className="text-[11px] text-neutral-400 pt-1">
              The document keeps its permanent assigned link — ask the author to renew sharing from the Share menu to reactivate access for another 7 days.
            </p>
          </div>
          {isLoggedIn && (
            <a
              href={typeof window !== 'undefined' ? window.location.pathname : '/'}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Go to Workspace</span>
            </a>
          )}
        </div>
      </div>
    );
  }

  if (notFound || !doc) {
    return (
      <div className="min-h-screen w-full bg-black text-white flex flex-col items-center justify-center p-6 font-sans">
        <div className="max-w-md w-full bg-neutral-950 border border-neutral-800 rounded-2xl p-6 text-center space-y-4 shadow-2xl">
          <div className="w-11 h-11 rounded-xl bg-neutral-900 border border-neutral-800 flex items-center justify-center mx-auto text-neutral-400">
            <FileText className="w-5 h-5" />
          </div>
          <div className="space-y-1.5">
            <h1 className="text-lg font-bold text-white">Document unavailable</h1>
            <p className="text-xs text-neutral-400 leading-relaxed">
              This shared link could not be loaded or is no longer published.
            </p>
          </div>
          {isLoggedIn && (
            <a
              href={typeof window !== 'undefined' ? window.location.pathname : '/'}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Go to Workspace</span>
            </a>
          )}
        </div>
      </div>
    );
  }

  const tags = (doc.tags || []).filter(Boolean);
  const properties = (doc.properties || []).filter((p) => p.type !== 'tags' && p.key.toLowerCase() !== 'tags');

  const handleCloneClick = async () => {
    if (!doc || isCopying) return;
    if (!isLoggedIn || !onCopyToWorkspace) {
      onRequestSignIn?.(doc);
      return;
    }
    setIsCopying(true);
    try {
      await onCopyToWorkspace(doc);
      setCopySuccess(true);
    } finally {
      setIsCopying(false);
    }
  };

  const getInitials = (name?: string, email?: string) => {
    const src = (name || email || 'Reader').trim();
    const parts = src.split(/\s+/).filter(Boolean);
    if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
    return src.slice(0, 2).toUpperCase();
  };

  const getAvatarTone = (uid: string) => {
    const tones = [
      'bg-indigo-500/20 text-indigo-300 border-indigo-500/40',
      'bg-emerald-500/20 text-emerald-300 border-emerald-500/40',
      'bg-cyan-500/20 text-cyan-300 border-cyan-500/40',
      'bg-amber-500/20 text-amber-300 border-amber-500/40',
      'bg-rose-500/20 text-rose-300 border-rose-500/40',
    ];
    let hash = 0;
    for (let i = 0; i < uid.length; i++) {
      hash = (hash * 31 + uid.charCodeAt(i)) >>> 0;
    }
    return tones[hash % tones.length];
  };

  return (
    <div
      data-document-scroll-area="true"
      className="min-h-screen w-full bg-black text-white py-6 px-3 sm:px-6 overflow-y-auto custom-scrollbar font-sans"
    >
      {/* Reader Mode Top Bar — unified brand logo, browse tree/context, zoom, or Remix */}
      <div className="w-full max-w-[1440px] mx-auto mb-4 px-1 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-3 min-w-0">
          <a
            href="/"
            onClick={(e) => {
              if (onNavigatePortal) {
                e.preventDefault();
                onNavigatePortal('/');
              }
            }}
            className="inline-flex items-center hover:opacity-85 transition-opacity shrink-0"
            aria-label="JottingLabs Home"
          >
            <AppLogo variant="wordmark" size="sm" theme="dark" />
          </a>

          <span aria-hidden="true" className="hidden sm:inline-block h-4 w-px bg-neutral-800 shrink-0" />

          {isTreeShare && !isLeftSidebarOpen && (
            <button
              type="button"
              onClick={() => setIsLeftSidebarOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#12131b] hover:bg-neutral-800 border border-neutral-800 text-neutral-200 font-semibold cursor-pointer transition-colors shrink-0"
              title="Show Vault & Notes Sidebar"
            >
              <PanelLeftOpen className="w-3.5 h-3.5 text-indigo-400" />
              <span>Vault &amp; Notes</span>
            </button>
          )}

          {liveMeta && (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-[10px] font-semibold text-emerald-300 shrink-0">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
              <span>{liveMeta.kind === 'live-workspace' ? 'LIVE WORKSPACE' : 'LIVE JOTTING'}</span>
            </span>
          )}

          {liveMeta?.ownerHandle ? (
            <button
              type="button"
              onClick={() => onNavigatePortal?.(`?profile=${encodeURIComponent(liveMeta.ownerHandle!)}`)}
              className="hidden sm:inline-flex items-center gap-1.5 text-neutral-300 hover:text-white transition-colors truncate cursor-pointer"
            >
              <Radio className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
              <span className="truncate">
                by <strong className="text-white">@{liveMeta.ownerHandle}</strong>
                {liveMeta.title && liveMeta.kind === 'live-workspace' ? ` · ${liveMeta.title}` : ''}
              </span>
            </button>
          ) : isLoggedIn ? (
            <div className="flex items-center gap-2 text-neutral-300 min-w-0">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span className="truncate">
                Viewing as <strong className="text-white">{viewerUser?.name || viewerUser?.email}</strong>
                <span className="text-neutral-500">
                  {' '}
                  · {isTreeShare ? 'Shared file tree' : 'Read-only shared document'}
                </span>
              </span>
            </div>
          ) : (
            <div className="flex items-center gap-2 text-neutral-300 min-w-0">
              <BookOpen className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
              <span className="truncate">
                <strong className="text-white">Shared Document</strong>
                <span className="text-neutral-500">
                  {' '}
                  · {isTreeShare ? 'Read-only tree · Sign in to remix' : 'Read-only · Sign in to remix into your workspace'}
                </span>
              </span>
            </div>
          )}

          {/* Compact Live Active Viewers Stack (logged-in users only) */}
          {isLoggedIn && activeViewers.length > 0 && (
            <div className="hidden sm:flex items-center -space-x-2 pl-1" role="list" aria-label="Active Viewers">
              {activeViewers.slice(0, 5).map((v) => {
                const isSelf = v.id === viewerUser?.id;
                const hasAvatar = Boolean(v.avatarUrl && !failedAvatarIds[v.id]);
                const labelText = isSelf
                  ? `${v.name} (You)`
                  : v.isAuthor
                  ? `${v.name} · Author`
                  : v.name;
                return (
                  <div
                    key={v.id}
                    role="listitem"
                    title={labelText}
                    className={`relative w-7 h-7 rounded-full border-2 overflow-hidden flex items-center justify-center text-[10px] font-bold shadow-md ${
                      isSelf ? 'border-white/80' : 'border-neutral-800'
                    } ${hasAvatar ? 'bg-neutral-900' : getAvatarTone(v.id)}`}
                  >
                    {hasAvatar ? (
                      <img
                        src={v.avatarUrl}
                        alt={v.name}
                        referrerPolicy="no-referrer"
                        onError={() =>
                          setFailedAvatarIds((prev) => ({ ...prev, [v.id]: true }))
                        }
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <span>{getInitials(v.name, v.email)}</span>
                    )}
                    <span
                      aria-hidden="true"
                      className="absolute bottom-0 right-0 w-2 h-2 rounded-full bg-emerald-500 border border-black"
                    />
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {/* Reader Zoom Settings */}
          <div
            className="inline-flex items-center rounded-lg bg-neutral-900 border border-neutral-800 overflow-hidden"
            role="group"
            aria-label="Reading Zoom Settings"
          >
            <button
              type="button"
              onClick={() => setReaderZoom((z) => Math.max(60, z - 10))}
              disabled={readerZoom <= 60}
              className="p-2 text-neutral-300 hover:text-white hover:bg-neutral-800 disabled:opacity-35 cursor-pointer transition-colors"
              title="Zoom Out"
              aria-label="Zoom Out"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <select
              value={readerZoom}
              onChange={(e) => setReaderZoom(Number(e.target.value))}
              aria-label="Reader Zoom Percentage"
              className="bg-transparent text-neutral-100 font-mono font-semibold text-xs px-1.5 py-1.5 focus:outline-none cursor-pointer tabular-nums"
              title="Select zoom level"
            >
              {[60, 75, 85, 90, 100, 110, 115, 125, 140, 150, 175, 180].map((pct) => (
                <option key={pct} value={pct} className="bg-neutral-950 text-white">
                  {pct}%
                </option>
              ))}
              {![60, 75, 85, 90, 100, 110, 115, 125, 140, 150, 175, 180].includes(readerZoom) && (
                <option value={readerZoom} className="bg-neutral-950 text-white">
                  {readerZoom}%
                </option>
              )}
            </select>
            <button
              type="button"
              onClick={() => setReaderZoom((z) => Math.min(180, z + 10))}
              disabled={readerZoom >= 180}
              className="p-2 text-neutral-300 hover:text-white hover:bg-neutral-800 disabled:opacity-35 cursor-pointer transition-colors"
              title="Zoom In"
              aria-label="Zoom In"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
            {readerZoom !== 100 && (
              <button
                type="button"
                onClick={() => setReaderZoom(100)}
                className="px-2 py-2 border-l border-neutral-800 text-neutral-400 hover:text-white hover:bg-neutral-800 cursor-pointer transition-colors"
                title="Reset Zoom to 100%"
                aria-label="Reset Zoom to 100%"
              >
                <RotateCcw className="w-3 h-3" />
              </button>
            )}
          </div>

          <button
            type="button"
            disabled={isCopying}
            onClick={handleCloneClick}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-semibold transition-colors cursor-pointer shadow-sm disabled:opacity-60 whitespace-nowrap shrink-0"
            title={
              isLoggedIn
                ? 'Remix this document and save an editable copy inside your own workspace'
                : 'Sign in to remix and save an editable copy inside your own workspace'
            }
          >
            {copySuccess ? (
              <Check className="w-3.5 h-3.5 text-emerald-300" />
            ) : (
              <CopyPlus className="w-3.5 h-3.5" />
            )}
            <span>
              {isCopying
                ? 'Remixing...'
                : copySuccess
                ? 'Saved! Opening Editor...'
                : isLoggedIn
                ? 'Remix & Edit'
                : 'Remix'}
            </span>
          </button>

          {isLoggedIn ? (
            <>
              <a
                href={typeof window !== 'undefined' ? window.location.pathname : '/'}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-neutral-900 hover:bg-neutral-800 border border-neutral-800 text-neutral-200 font-medium transition-colors whitespace-nowrap shrink-0"
              >
                <ArrowLeft className="w-3 h-3" />
                <span>Workspace</span>
              </a>
              {onSignOut && (
                <button
                  type="button"
                  onClick={onSignOut}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-neutral-900 hover:bg-rose-950/60 border border-neutral-800 hover:border-rose-800 text-neutral-300 hover:text-rose-200 font-medium cursor-pointer transition-colors whitespace-nowrap shrink-0"
                >
                  <LogOut className="w-3 h-3" />
                  <span>Sign Out</span>
                </button>
              )}
            </>
          ) : (
            onRequestSignIn && (
              <button
                type="button"
                onClick={() => onRequestSignIn()}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-neutral-900 hover:bg-neutral-800 border border-neutral-800 text-neutral-200 font-medium cursor-pointer transition-colors whitespace-nowrap shrink-0"
              >
                <LogIn className="w-3 h-3 text-indigo-400" />
                <span>Sign In</span>
              </button>
            )
          )}
        </div>
      </div>

      {/* Main Reader Grid: Left Sidebar (Graph View of All Jottings + Backlinks) + Document Canvas */}
      <div
        className={`w-full mx-auto flex flex-col lg:flex-row items-start gap-5 ${
          isTreeShare ? 'max-w-[1440px]' : 'max-w-4xl'
        }`}
      >
        {/* Left Sidebar: Jottings Graph View + All Jottings + Backlinks (when file tree is shared) */}
        {isTreeShare && isLeftSidebarOpen && (
          <aside
            aria-label="Jottings Graph & File Tree"
            className="w-full lg:w-[320px] lg:sticky lg:top-6 shrink-0 bg-[#0c0d12] border border-neutral-800 rounded-2xl overflow-hidden shadow-xl flex flex-col"
          >
            {/* Left Sidebar Header */}
            <div className="px-3.5 py-2.5 bg-[#111218] border-b border-neutral-800/80 flex items-center justify-between text-xs">
              <span className="font-bold text-neutral-200 flex items-center gap-1.5">
                <GitFork className="w-3.5 h-3.5 text-indigo-400" />
                <span>Vault</span>
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setIsFullGraphOpen(true)}
                  className="p-1 rounded-md text-neutral-400 hover:text-white hover:bg-neutral-800 transition-colors cursor-pointer"
                  title="Expand Full Vault"
                >
                  <Maximize2 className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setIsLeftSidebarOpen(false)}
                  className="p-1 rounded-md text-neutral-400 hover:text-white hover:bg-neutral-800 transition-colors cursor-pointer"
                  title="Collapse Left Sidebar"
                >
                  <PanelLeftClose className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Interactive Graph View: Strictly Jottings & Backlinks Only */}
            <div className="h-[250px] w-full border-b border-neutral-800/80 bg-[#08090d]">
              <FullPageGraphView
                mode="compact"
                readOnly={true}
                hideControls={false}
                document={doc}
                allDocuments={effectiveAllDocs}
                onSelectDocument={handleNavigateGraphDocument}
                onExpand={() => setIsFullGraphOpen(true)}
              />
            </div>

            {/* Left Sidebar Tabs: All Jottings vs Backlinks */}
            <div className="px-3 pt-2.5 pb-2 border-b border-neutral-800/80 bg-[#0f1016] flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setLeftSidebarTab('jottings')}
                className={`flex-1 py-1.5 px-2 rounded-lg text-[11px] font-bold transition-colors cursor-pointer flex items-center justify-center gap-1.5 ${
                  leftSidebarTab === 'jottings'
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'bg-neutral-900/80 text-neutral-400 hover:text-white'
                }`}
              >
                <FileText className="w-3 h-3" />
                <span>All Jottings ({jottingGraphDocs.length})</span>
              </button>
              <button
                type="button"
                onClick={() => setLeftSidebarTab('backlinks')}
                className={`flex-1 py-1.5 px-2 rounded-lg text-[11px] font-bold transition-colors cursor-pointer flex items-center justify-center gap-1.5 ${
                  leftSidebarTab === 'backlinks'
                    ? 'bg-purple-600 text-white shadow-xs'
                    : 'bg-neutral-900/80 text-neutral-400 hover:text-white'
                }`}
              >
                <Link2 className="w-3 h-3" />
                <span>Backlinks ({incomingBacklinks.length + outgoingLinks.length})</span>
              </button>
            </div>

            {/* Tab Content: All Jottings */}
            {leftSidebarTab === 'jottings' && (
              <div className="p-3 space-y-2 max-h-[340px] flex flex-col">
                {jottingGraphDocs.length > 4 && (
                  <div className="flex items-center gap-1.5 bg-neutral-900/90 border border-neutral-800 rounded-lg px-2.5 py-1.5 shrink-0">
                    <Search className="w-3.5 h-3.5 text-neutral-500 shrink-0" />
                    <input
                      type="text"
                      value={jottingSearch}
                      onChange={(e) => setJottingSearch(e.target.value)}
                      placeholder="Filter jottings..."
                      className="w-full bg-transparent text-xs text-white placeholder-neutral-500 focus:outline-none"
                    />
                    {jottingSearch && (
                      <button
                        type="button"
                        onClick={() => setJottingSearch('')}
                        className="text-neutral-500 hover:text-white cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                )}

                <div className="space-y-1 overflow-y-auto custom-scrollbar pr-0.5">
                  {filteredJottingDocs.map((jDoc) => {
                    const isCurrent = jDoc.id === doc.id;
                    const seqIdx = jottingGraphDocs.findIndex((item) => item.id === jDoc.id);
                    const isRoot = Boolean(doc.treeRootDocId && jDoc.id === doc.treeRootDocId);
                    const inCount = jottingsGraphSummary.incomingByDocId[jDoc.id]?.length || 0;
                    const outCount = jottingsGraphSummary.outgoingByDocId[jDoc.id]?.length || 0;
                    const totalLinks = inCount + outCount;

                    return (
                      <button
                        key={jDoc.id}
                        type="button"
                        onClick={() => handleNavigateGraphDocument(jDoc.id)}
                        className={`w-full text-left px-2.5 py-2 rounded-xl border transition-colors cursor-pointer flex items-center justify-between gap-2 ${
                          isCurrent
                            ? 'bg-indigo-600/20 border-indigo-500/60 text-white'
                            : 'bg-[#12131a] hover:bg-[#171822] border-neutral-800/80 hover:border-neutral-700 text-neutral-300'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          {seqIdx >= 0 && (
                            <span
                              className={`text-[10px] font-mono tabular-nums shrink-0 w-5 ${
                                isCurrent ? 'text-indigo-300 font-bold' : 'text-neutral-500'
                              }`}
                            >
                              {String(seqIdx + 1).padStart(2, '0')}
                            </span>
                          )}
                          <FileText
                            className={`w-3.5 h-3.5 shrink-0 ${
                              isCurrent ? 'text-indigo-300' : 'text-neutral-400'
                            }`}
                          />
                          <span className="text-xs font-semibold truncate">
                            {(jDoc.title || 'Untitled Jotting').replace(/\.md$/i, '')}
                          </span>
                          {isRoot && !liveMeta && (
                            <span className="text-[9px] font-mono px-1 py-0.2 rounded bg-indigo-500/20 text-indigo-300 border border-indigo-500/30 shrink-0">
                              Root
                            </span>
                          )}
                        </div>
                        {totalLinks > 0 && (
                          <span
                            className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-neutral-900 border border-neutral-800 text-neutral-400 shrink-0"
                            title={`${inCount} incoming · ${outCount} outgoing`}
                          >
                            {totalLinks}
                          </span>
                        )}
                      </button>
                    );
                  })}
                  {filteredJottingDocs.length === 0 && (
                    <p className="text-[11px] text-neutral-500 text-center py-3">
                      No matching jottings found.
                    </p>
                  )}
                </div>
              </div>
            )}

            {/* Tab Content: Backlinks (Incoming + Outgoing) */}
            {leftSidebarTab === 'backlinks' && (
              <div className="p-3 space-y-3 max-h-[340px] overflow-y-auto custom-scrollbar">
                <div className="space-y-1.5">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-purple-300">
                    Linked Mentions · Incoming ({incomingBacklinks.length})
                  </div>
                  {incomingBacklinks.length > 0 ? (
                    incomingBacklinks.map((group) => (
                      <button
                        key={`in-${group.docId}`}
                        type="button"
                        onClick={() => handleNavigateGraphDocument(group.docId)}
                        className="w-full text-left p-2.5 rounded-xl bg-[#12131a] hover:bg-[#171822] border border-neutral-800/80 hover:border-purple-500/40 transition-colors cursor-pointer space-y-1"
                      >
                        <div className="flex items-center justify-between gap-2 text-xs font-semibold text-purple-300">
                          <span className="truncate">{group.title}</span>
                          <span className="text-[10px] font-mono text-neutral-500 shrink-0">
                            {group.snippets.length}
                          </span>
                        </div>
                        {group.snippets[0] && (
                          <p className="text-[11px] text-neutral-400 line-clamp-2 leading-relaxed">
                            {group.snippets[0]}
                          </p>
                        )}
                      </button>
                    ))
                  ) : (
                    <p className="text-[11px] text-neutral-500 py-1">
                      No incoming backlinks to this jotting.
                    </p>
                  )}
                </div>

                <div className="space-y-1.5 pt-2 border-t border-neutral-800/80">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-indigo-300">
                    Links From This Jotting · Outgoing ({outgoingLinks.length})
                  </div>
                  {outgoingLinks.length > 0 ? (
                    outgoingLinks.map((group) => (
                      <button
                        key={`out-${group.docId}`}
                        type="button"
                        onClick={() => handleNavigateGraphDocument(group.docId)}
                        className="w-full text-left p-2.5 rounded-xl bg-[#12131a] hover:bg-[#171822] border border-neutral-800/80 hover:border-indigo-500/40 transition-colors cursor-pointer space-y-1"
                      >
                        <div className="flex items-center justify-between gap-2 text-xs font-semibold text-indigo-300">
                          <span className="truncate">{group.title}</span>
                          <span className="text-[10px] font-mono text-neutral-500 shrink-0">
                            {group.snippets.length}
                          </span>
                        </div>
                        {group.snippets[0] && (
                          <p className="text-[11px] text-neutral-400 line-clamp-2 leading-relaxed">
                            {group.snippets[0]}
                          </p>
                        )}
                      </button>
                    ))
                  ) : (
                    <p className="text-[11px] text-neutral-500 py-1">
                      No outgoing links to other shared jottings.
                    </p>
                  )}
                </div>
              </div>
            )}
          </aside>
        )}

        {/* Right Column: Strict Read-Only Document Canvas */}
        <div className="flex-1 min-w-0 w-full overflow-x-auto">
        <div
          id="main-document-workspace-canvas"
          onCopy={(e) => handleReadingModeClipboardCopy(e, e.currentTarget)}
          style={{ zoom: readerZoom / 100 } as React.CSSProperties}
          className="relative w-full space-y-4 select-text bg-black p-6 sm:p-8 rounded-3xl border border-neutral-800 shadow-xl text-white transition-[zoom] duration-150"
        >
        {/* Pinned Read-Only Workspace Notepads (expandable/collapsible by viewer) */}
        {viewerNotepads.length > 0 && (
          <WorkspaceNotepadLayer
            notepads={viewerNotepads}
            isPlacing={false}
            readOnly={true}
            zoomScale={readerZoom / 100}
            onCancelPlacing={() => {}}
            onPlaceNotepadAt={() => {}}
            onUpdateNotepad={(id, updates) => {
              if (typeof updates.collapsed === 'boolean') {
                setNotepadCollapsedOverrides((prev) => ({ ...prev, [id]: updates.collapsed! }));
              }
            }}
            onDeleteNotepad={() => {}}
            onBringToFront={() => {}}
          />
        )}

        {/* Document Header */}
        <div className="bg-neutral-950 p-5 rounded-2xl border border-neutral-800 shadow-sm">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
            <div className="space-y-1.5 min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-xs text-emerald-400 font-medium">
                <BookOpen className="w-3.5 h-3.5" />
                <span>Reading View</span>
                {(() => {
                  const exp = isTreeShare
                    ? getEffectiveTreeShareExpiry(doc)
                    : getEffectiveFileShareExpiry(doc);
                  if (!exp) return null;
                  return (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-950/60 border border-emerald-500/30 text-[10px] font-mono text-emerald-300">
                      <Clock className="w-2.5 h-2.5" />
                      <span>{getRemainingShareTimeLabel(exp)}</span>
                    </span>
                  );
                })()}
              </div>
              <h1 className="w-full bg-transparent text-3xl md:text-4xl lg:text-5xl font-black text-white tracking-tight font-sans">
                {doc.title || 'Untitled Jotting Document'}
              </h1>
              <div className="flex flex-wrap items-center gap-2 text-xs text-neutral-400 pt-1 font-sans tabular-nums">
                <span>By {doc.author || 'Author'}</span>
                <span aria-hidden="true">·</span>
                <span>Updated {new Date(doc.updatedAt).toLocaleDateString()}</span>
                <span aria-hidden="true">·</span>
                <span className="font-semibold text-emerald-400">
                  ~{Math.max(1, Math.ceil(wordCount / 200))} min read
                </span>
                <span aria-hidden="true">·</span>
                <span>{wordCount} words</span>
                <span aria-hidden="true">·</span>
                <span>{charCount} chars</span>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0 flex-wrap">
              <button
                type="button"
                disabled={isCopying}
                onClick={handleCloneClick}
                className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-semibold text-xs shadow-sm transition-all cursor-pointer disabled:opacity-60 whitespace-nowrap shrink-0"
                title={
                  isLoggedIn
                    ? 'Make this document your own and edit it in your workspace'
                    : 'Sign in to remix and edit this document in your own workspace'
                }
              >
                {copySuccess ? (
                  <Check className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                ) : (
                  <CopyPlus className="w-3.5 h-3.5 shrink-0" />
                )}
                <span>
                  {isCopying ? 'Remixing...' : copySuccess ? 'Saved! Opening...' : 'Remix'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  const rawText = extractCleanRawDocumentText(doc);
                  navigator.clipboard.writeText(rawText);
                  setCopiedRawDoc(true);
                  window.setTimeout(() => setCopiedRawDoc(false), 2000);
                }}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-neutral-200 font-semibold text-xs border border-neutral-700 transition-all cursor-pointer whitespace-nowrap shrink-0"
                title="Copy clean raw plain text (without HTML or KaTeX markup)"
              >
                {copiedRawDoc ? <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" /> : <Copy className="w-3.5 h-3.5 shrink-0" />}
                <span>{copiedRawDoc ? 'Copied Raw Text!' : 'Copy Raw Text'}</span>
              </button>
            </div>
          </div>
        </div>

        {/* Unboxed Document Metadata (Tags & Custom Properties, if present) */}
        {(tags.length > 0 || properties.length > 0) && (
          <div className="px-1 space-y-1.5 text-xs text-slate-500 dark:text-neutral-400">
            {tags.length > 0 && (
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className="font-semibold text-slate-600 dark:text-neutral-300">Tags:</span>
                {tags.map((t, i) => (
                  <React.Fragment key={t}>
                    {i > 0 && <span aria-hidden="true">·</span>}
                    <span className="text-indigo-600 dark:text-indigo-400">#{t}</span>
                  </React.Fragment>
                ))}
              </div>
            )}
            {properties.length > 0 && (
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                {properties.map((prop) => {
                  const valStr = Array.isArray(prop.value)
                    ? prop.value.join(', ')
                    : typeof prop.value === 'boolean'
                    ? prop.value ? 'Yes' : 'No'
                    : String(prop.value ?? '');
                  if (!valStr) return null;
                  return (
                    <div key={prop.id} className="flex items-center gap-1.5">
                      <span className="font-semibold text-slate-600 dark:text-neutral-300">{prop.key}:</span>
                      <span>{valStr}</span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Document Content Blocks */}
        {(doc.blocks || []).map((block: ContentBlock) => {
          const appearance = getBlockAppearance(block.color, block.backgroundColor);

          const isFloatedLeft = block.type === 'image' && block.imageWrap === 'left';
          const isFloatedRight = block.type === 'image' && block.imageWrap === 'right';
          const isFloatedCenter = block.type === 'image' && block.imageWrap === 'center';

          const effectiveBlock: ContentBlock =
            block.type === 'question' && questionUiOverrides[block.id]
              ? { ...block, ...questionUiOverrides[block.id] }
              : block;

          return (
            <div
              key={block.id}
              id={`block-read-${block.id}`}
              className={`relative transition-all ${
                isFloatedLeft
                  ? 'float-left mr-6 mb-4 z-10 bg-transparent border-0 p-0 shadow-none'
                  : isFloatedRight
                  ? 'float-right ml-6 mb-4 z-10 bg-transparent border-0 p-0 shadow-none'
                  : isFloatedCenter
                  ? 'mx-auto text-center clear-both mb-4 bg-white dark:bg-neutral-950/90 border border-slate-200/90 dark:border-neutral-800 rounded-2xl p-4 shadow-sm'
                  : block.type === 'capsule'
                  ? 'w-full bg-transparent border-0 p-0 shadow-none rounded-[28px]'
                  : ['banner', 'mindmap', 'pagebreak', 'table', 'question', 'interactive'].includes(block.type)
                  ? 'w-full bg-transparent border-0 p-0 shadow-none rounded-2xl'
                  : block.type === 'code'
                  ? 'w-full bg-transparent border-0 p-0 shadow-none rounded-2xl'
                  : block.type === 'heading'
                  ? `w-full rounded-2xl ${appearance.bgTint ? 'p-3' : 'bg-transparent border-0 p-0 shadow-none'}`
                  : block.type === 'paragraph'
                  ? 'w-full bg-white/80 dark:bg-neutral-950/60 border border-slate-200/60 dark:border-neutral-800/80 rounded-2xl p-3 shadow-xs'
                  : 'w-full bg-white dark:bg-neutral-950/90 border border-slate-200/90 dark:border-neutral-800 rounded-2xl p-4 shadow-sm'
              } ${appearance.containerClass}`}
              style={(() => {
                const effectiveLeftMargin = block.blockLeftMarginPx ?? 0;
                const effectiveRightMargin = block.blockRightMarginPx ?? 0;
                const isFloated = isFloatedLeft || isFloatedRight;

                if (isFloated) {
                  return {
                    width: block.imageWidth ? `${block.imageWidth}px` : '360px',
                    maxWidth: '100%',
                    ...appearance.containerStyle,
                  };
                }

                const marginSum = Math.max(0, effectiveLeftMargin) + Math.max(0, effectiveRightMargin);
                return {
                  width: marginSum > 0 ? `calc(100% - ${marginSum}px)` : '100%',
                  marginLeft: effectiveLeftMargin > 0 ? `${effectiveLeftMargin}px` : undefined,
                  marginRight: effectiveRightMargin > 0 ? `${effectiveRightMargin}px` : undefined,
                  ...appearance.containerStyle,
                };
              })()}
            >
              {/* BANNER BLOCK */}
              {block.type === 'banner' && (() => {
                const isLight = typeof document !== 'undefined' && document.documentElement.classList.contains('light');
                const visual = getBannerVisualStyles(
                  {
                    imageUrl: block.imageUrl,
                    bannerBgOverlay: block.bannerBgOverlay,
                    bannerBorderColor: block.bannerBorderColor,
                  },
                  isLight
                );
                return (
                  <div
                    className={`relative w-full overflow-hidden shadow-lg ${
                      block.bannerRadius === 'none' ? 'rounded-none' :
                      block.bannerRadius === 'lg' ? 'rounded-lg' :
                      block.bannerRadius === 'xl' ? 'rounded-xl' :
                      block.bannerRadius === '3xl' ? 'rounded-3xl' :
                      block.bannerRadius === 'full' ? 'rounded-[40px]' : 'rounded-2xl'
                    }`}
                    style={{
                      height: block.bannerHeight === 'compact' ? '160px' : block.bannerHeight === 'tall' ? '320px' : '240px',
                      borderStyle: block.bannerBorderStyle || 'solid',
                      borderColor: (block.bannerBorderStyle || 'solid') !== 'none' ? (block.bannerBorderColor || (visual.isLightSurface ? '#cbd5e1' : '#06b6d4')) : 'transparent',
                      borderWidth: (block.bannerBorderStyle || 'solid') !== 'none' ? (block.bannerBorderWidth || '1px') : '0px',
                    }}
                  >
                    <img
                      src={visual.resolvedImageUrl}
                      alt={block.bannerTitle || 'Banner'}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                    <div
                      data-keep-dark={visual.isLightSurface ? undefined : 'true'}
                      className={`absolute inset-0 p-6 md:p-8 flex flex-col justify-end ${visual.overlayClass}`}
                    >
                      <div className="space-y-1.5 max-w-2xl">
                        {block.bannerBadgeText && (
                          <span
                            className="inline-block text-[10px] font-bold uppercase tracking-widest px-2.5 py-0.5 rounded-md border backdrop-blur-sm"
                            style={visual.badgeStyle}
                          >
                            {block.bannerBadgeText}
                          </span>
                        )}
                        <h2 className={`text-2xl md:text-3xl font-extrabold tracking-tight ${visual.titleClass}`}>
                          {block.bannerTitle || doc.title}
                        </h2>
                        {(block.useCustomSummary ? block.customSummary : block.content) && (
                          <p className={`text-xs md:text-sm max-w-xl leading-relaxed ${visual.summaryClass}`}>
                            {block.useCustomSummary && block.customSummary ? block.customSummary : block.content}
                          </p>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })()}

              {/* HEADING BLOCK */}
              {block.type === 'heading' && (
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
                    allDocs={effectiveAllDocs}
                    onSelectDocument={handleNavigateGraphDocument}
                  />
                </div>
              )}

              {/* PARAGRAPH BLOCK */}
              {block.type === 'paragraph' && (
                <div className="min-h-[1.75rem] text-sm text-slate-800 dark:text-neutral-200 leading-relaxed py-1">
                  <FormattedContent
                    content={block.content || ''}
                    sourceUrl={block.sourceUrl}
                    sourceTitle={block.sourceTitle}
                    allDocs={effectiveAllDocs}
                    onSelectDocument={handleNavigateGraphDocument}
                  />
                </div>
              )}

              {/* IMAGE BLOCK */}
              {block.type === 'image' && (
                <div className="relative py-1">
                  {block.imageUrl ? (
                    <figure
                      className={`relative ${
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
                      <div className="relative rounded-2xl overflow-hidden border border-neutral-800 shadow-lg">
                        <SmartImage
                          src={block.imageUrl}
                          alt={block.caption || 'Document Image'}
                          sourceUrl={block.sourceUrl}
                          sourceTitle={block.sourceTitle}
                          className="w-full h-auto object-cover rounded-2xl"
                        />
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
                    </figure>
                  ) : null}
                </div>
              )}

              {/* MINDMAP BLOCK */}
              {block.type === 'mindmap' && (
                <div className="space-y-2">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-neutral-400 pb-1 border-b border-neutral-900">
                    <GitFork className="w-4 h-4 text-indigo-400" />
                    <span>Interactive Mind Map Canvas</span>
                  </div>
                  <InteractiveMindmap
                    initialData={block.mindmapData}
                    documentTitle={doc.title}
                    notebookId={doc.id}
                    initialFileName={(block as any).fileName || `${doc.title} Mind Map`}
                    height="480px"
                    readOnly={true}
                  />
                </div>
              )}

              {/* CODE BLOCK */}
              {block.type === 'code' && (
                <CodeBlock
                  initialCode={block.content || ''}
                  initialLanguage={(block.language as any) || 'python'}
                  initialExecutionResult={block.executionResult}
                  initialOutput={block.output}
                  blockId={block.id}
                  readOnly={true}
                  hideControls={!isLoggedIn}
                  sharedDocumentSlug={
                    isTreeShare
                      ? doc.treeShareSlug || activeViewParam
                      : doc.shareSlug || doc.id || activeViewParam
                  }
                  sharedNoteId={doc.id}
                />
              )}

              {/* LATEX BLOCK */}
              {block.type === 'latex' && (
                <div className="p-4 bg-neutral-950/90 border border-neutral-800/90 rounded-2xl flex flex-col items-center justify-center shadow-2xl">
                  <LatexObject
                    math={block.content || '\\int_{0}^{\\infty} e^{-x^2} dx = \\frac{\\sqrt{\\pi}}{2}'}
                    displayMode={true}
                    readOnly={true}
                  />
                  {(() => {
                    const safeHref = getSafeExternalHref(block.sourceUrl);
                    if (!safeHref) return null;
                    return (
                      <div className="mt-2 text-center">
                        <a
                          href={safeHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-[11px] text-indigo-400 hover:underline inline-flex items-center gap-1 font-mono"
                        >
                          <span>Source: {block.sourceTitle || block.sourceUrl}</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      </div>
                    );
                  })()}
                </div>
              )}

              {/* CALLOUT BLOCK */}
              {block.type === 'callout' && (() => {
                const cType = block.calloutType || 'note';
                const isTip = cType === 'tip';
                const isWarn = cType === 'warning';
                const isInfo = cType === 'info';

                const containerBg = isTip
                  ? 'bg-emerald-950/20 border-emerald-500/40'
                  : isWarn
                  ? 'bg-amber-950/20 border-amber-500/40'
                  : isInfo
                  ? 'bg-sky-950/20 border-sky-500/40'
                  : 'bg-indigo-950/20 border-indigo-500/40';

                const titleColor = isTip
                  ? 'text-emerald-400'
                  : isWarn
                  ? 'text-amber-400'
                  : isInfo
                  ? 'text-sky-400'
                  : 'text-indigo-400';

                const labelText = isTip
                  ? 'Tip & Best Practice'
                  : isWarn
                  ? 'Warning & Caution'
                  : isInfo
                  ? 'Information'
                  : 'Callout Note';

                const IconComp = isTip ? Lightbulb : isWarn ? AlertTriangle : isInfo ? Info : AlertCircle;

                return (
                  <div className={`p-4 border rounded-xl text-xs md:text-sm text-neutral-200 shadow-sm ${containerBg}`}>
                    <div className={`flex items-center gap-2 font-semibold mb-2 pb-1 border-b border-white/10 ${titleColor}`}>
                      <IconComp className="w-4 h-4" />
                      <span className="text-xs tracking-wide">{labelText}</span>
                    </div>
                    <FormattedContent
                      content={block.content}
                      sourceUrl={block.sourceUrl}
                      sourceTitle={block.sourceTitle}
                      allDocs={effectiveAllDocs}
                      onSelectDocument={handleNavigateGraphDocument}
                    />
                  </div>
                );
              })()}

              {/* QUOTE BLOCK */}
              {block.type === 'quote' && (
                <QuoteBlock
                  block={block}
                  readOnly={true}
                  allDocs={effectiveAllDocs}
                  onSelectDocument={handleNavigateGraphDocument}
                  onUpdateBlock={() => {}}
                />
              )}

              {/* COLLAPSIBLE QUESTION BLOCK */}
              {block.type === 'question' && (
                <QuestionBlock
                  block={effectiveBlock}
                  readOnly={true}
                  allDocs={effectiveAllDocs}
                  onSelectDocument={handleNavigateGraphDocument}
                  onUpdateBlock={(updated) => {
                    setQuestionUiOverrides((prev) => ({
                      ...prev,
                      [block.id]: {
                        ...prev[block.id],
                        ...updated,
                      },
                    }));
                  }}
                />
              )}

              {/* INTERACTIVE HTML/CSS/JS BLOCK */}
              {block.type === 'interactive' && (
                <InteractiveBlock
                  block={effectiveBlock}
                  readOnly={true}
                />
              )}

              {/* TABLE BLOCK */}
              {block.type === 'table' && (
                <TableBlock
                  content={block.content}
                  tableData={block.tableData}
                  isFocused={false}
                  readOnly={true}
                  allDocs={effectiveAllDocs}
                  onSelectDocument={handleNavigateGraphDocument}
                  onChange={() => {}}
                />
              )}

              {/* MERMAID & FREEHAND DIAGRAM BLOCK */}
              {block.type === 'diagram' && (
                <MermaidAndFreehandDiagram
                  diagramCode={block.diagramCode || block.content}
                  diagramType={block.diagramType || 'mermaid'}
                  freehandData={block.freehandData}
                  isReadonly={true}
                  onChange={() => {}}
                />
              )}

              {/* TODO BLOCK */}
              {block.type === 'todo' && (
                <div className="flex items-start gap-2.5 text-sm text-slate-800 dark:text-neutral-200 py-0.5">
                  {block.checked ? (
                    <CheckSquare className="w-4 h-4 text-emerald-500 mt-0.5 shrink-0" />
                  ) : (
                    <Square className="w-4 h-4 text-neutral-500 mt-0.5 shrink-0" />
                  )}
                  <div className={block.checked ? 'line-through text-neutral-500' : ''}>
                    <FormattedContent
                      content={block.content || ''}
                      allDocs={effectiveAllDocs}
                      onSelectDocument={handleNavigateGraphDocument}
                    />
                  </div>
                </div>
              )}

              {/* CAPSULE BLOCK */}
              {block.type === 'capsule' && (
                <div className="bg-[#0e0f14] border border-neutral-800 rounded-2xl p-4 space-y-2.5 shadow-md">
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-white font-mono truncate">
                        {block.capsuleName || 'Linked Notebook'}
                      </div>
                      {block.capsuleNotes && (
                        <p className="text-xs text-neutral-400 mt-0.5 leading-relaxed">{block.capsuleNotes}</p>
                      )}
                    </div>
                    {(() => {
                      const safeCapsuleHref = getSafeExternalHref(block.capsuleUrl);
                      if (!safeCapsuleHref) return null;
                      return (
                        <a
                          href={safeCapsuleHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold flex items-center gap-1.5 shrink-0"
                        >
                          <span>{block.capsuleButtonText || 'Open'}</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      );
                    })()}
                  </div>
                  {(block.capsuleShowProgress ?? true) && typeof block.capsuleProgress === 'number' && (
                    <div className="space-y-1">
                      <div className="flex justify-between text-[11px] text-neutral-400 font-mono">
                        <span>{block.capsuleProgressLabel || 'Progress'}</span>
                        <span>{block.capsuleProgress}%</span>
                      </div>
                      <div className="w-full h-1.5 bg-neutral-900 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-indigo-500 rounded-full"
                          style={{ width: `${Math.max(0, Math.min(100, block.capsuleProgress))}%` }}
                        />
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* PAGEBREAK BLOCK */}
              {block.type === 'pagebreak' && (
                <div className="my-4 py-2 border-b-2 border-dashed border-amber-500/40 text-center text-xs font-mono text-amber-400 print:hidden page-break-after-always">
                  <span className="bg-white dark:bg-black px-3 text-neutral-500">--- Page Break ---</span>
                </div>
              )}
            </div>
          );
        })}

        <div className="clear-both" />

        {isTreeShare && (prevSequenceDoc || nextSequenceDoc) && (
          <div className="pt-6 mt-6 border-t border-neutral-800 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
            {prevSequenceDoc ? (
              <button
                type="button"
                onClick={() => handleNavigateGraphDocument(prevSequenceDoc.id)}
                className="flex-1 flex items-center gap-2.5 p-3.5 rounded-2xl bg-neutral-950 hover:bg-neutral-900 border border-neutral-800 hover:border-indigo-500/40 text-left transition-colors cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4 text-indigo-400 shrink-0" />
                <div className="min-w-0">
                  <div className="text-[10px] font-mono uppercase tracking-wider text-neutral-500">
                    Previous ({String(activeSequenceIndex).padStart(2, '0')} / {String(jottingGraphDocs.length).padStart(2, '0')})
                  </div>
                  <div className="text-xs font-semibold text-white truncate">
                    {(prevSequenceDoc.title || 'Untitled Jotting').replace(/\.md$/i, '')}
                  </div>
                </div>
              </button>
            ) : (
              <div className="hidden sm:block flex-1" />
            )}

            {nextSequenceDoc ? (
              <button
                type="button"
                onClick={() => handleNavigateGraphDocument(nextSequenceDoc.id)}
                className="flex-1 flex items-center justify-end gap-2.5 p-3.5 rounded-2xl bg-neutral-950 hover:bg-neutral-900 border border-neutral-800 hover:border-indigo-500/40 text-right transition-colors cursor-pointer"
              >
                <div className="min-w-0">
                  <div className="text-[10px] font-mono uppercase tracking-wider text-neutral-500">
                    Next ({String(activeSequenceIndex + 2).padStart(2, '0')} / {String(jottingGraphDocs.length).padStart(2, '0')})
                  </div>
                  <div className="text-xs font-semibold text-white truncate">
                    {(nextSequenceDoc.title || 'Untitled Jotting').replace(/\.md$/i, '')}
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-indigo-400 shrink-0" />
              </button>
            ) : (
              <div className="hidden sm:block flex-1" />
            )}
          </div>
        )}
        </div>
        </div>
      </div>

      {/* Full-Screen Expanded Jottings Graph Modal for Reading Users */}
      {isTreeShare && isFullGraphOpen && (
        <div className="fixed inset-0 z-50 bg-[#0b0c10] flex flex-col">
          <FullPageGraphView
            mode="full"
            readOnly={true}
            document={doc}
            allDocuments={effectiveAllDocs}
            onSelectDocument={(targetId) => {
              setIsFullGraphOpen(false);
              handleNavigateGraphDocument(targetId);
            }}
            onCollapse={() => setIsFullGraphOpen(false)}
          />
        </div>
      )}

      {/* BOTTOM-RIGHT FLOATING USER + ZOOM (- / +) CAPSULE */}
      <div ref={userPillRef} className="fixed bottom-5 right-5 z-40 flex flex-col items-end gap-2">
        {isUserMenuOpen && (
          <div className="w-64 rounded-2xl bg-[#13151d]/95 backdrop-blur-2xl border border-white/[0.12] shadow-[0_20px_55px_rgba(0,0,0,0.8)] p-3 text-xs text-white space-y-2.5 animate-in fade-in slide-in-from-bottom-2 duration-150">
            {isLoggedIn ? (
              <>
                <div className="flex items-center gap-2.5 pb-2 border-b border-white/[0.08]">
                  <div className="w-8 h-8 rounded-full bg-indigo-500/20 border border-indigo-400/40 flex items-center justify-center text-indigo-200 font-bold shrink-0 overflow-hidden">
                    {viewerUser?.avatarUrl && !failedAvatarIds[viewerUser.id] ? (
                      <img
                        src={viewerUser.avatarUrl}
                        alt={viewerUser.name || 'User'}
                        referrerPolicy="no-referrer"
                        onError={() =>
                          setFailedAvatarIds((prev) => ({ ...prev, [viewerUser.id]: true }))
                        }
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <span>{getInitials(viewerUser?.name, viewerUser?.email)}</span>
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="font-semibold text-white truncate">
                      {viewerUser?.name || viewerUser?.email?.split('@')[0] || 'Signed In'}
                    </div>
                    {viewerUser?.email && (
                      <div className="text-[11px] text-neutral-400 truncate">{viewerUser.email}</div>
                    )}
                  </div>
                </div>

                <button
                  type="button"
                  disabled={isCopying}
                  onClick={() => {
                    setIsUserMenuOpen(false);
                    void handleCloneClick();
                  }}
                  className="w-full px-3 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60"
                >
                  <CopyPlus className="w-3.5 h-3.5" />
                  <span>{isCopying ? 'Remixing...' : 'Remix & Save to My Space'}</span>
                </button>

                <a
                  href={typeof window !== 'undefined' ? window.location.pathname : '/'}
                  className="w-full px-3 py-2 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] text-neutral-200 font-medium flex items-center justify-center gap-1.5 transition-colors"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Go to My Workspace</span>
                </a>

                {onSignOut && (
                  <button
                    type="button"
                    onClick={() => {
                      setIsUserMenuOpen(false);
                      onSignOut();
                    }}
                    className="w-full px-3 py-1.5 rounded-xl text-rose-300 hover:bg-rose-950/60 border border-transparent hover:border-rose-800/60 font-medium flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>Sign Out</span>
                  </button>
                )}
              </>
            ) : (
              <>
                <div className="space-y-1 pb-2 border-b border-white/[0.08]">
                  <div className="font-semibold text-white flex items-center gap-1.5">
                    <User className="w-3.5 h-3.5 text-indigo-400" />
                    <span>Guest Reader</span>
                  </div>
                  <p className="text-[11px] text-neutral-400 leading-relaxed">
                    Sign in to remix this document and save your own editable copy in your workspace.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setIsUserMenuOpen(false);
                    onRequestSignIn?.(doc);
                  }}
                  className="w-full px-3 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <LogIn className="w-3.5 h-3.5" />
                  <span>Sign In to Remix</span>
                </button>
              </>
            )}
          </div>
        )}

        <div
          className="inline-flex items-center gap-1 rounded-full bg-[#13151d]/92 backdrop-blur-2xl border border-white/[0.13] shadow-[0_14px_38px_rgba(0,0,0,0.78)] p-1.5"
          role="group"
          aria-label="Document Zoom and Reader Account"
        >
          {/* Zoom Out (-) to the left of User icon */}
          <button
            type="button"
            onClick={() => setReaderZoom((z) => Math.max(60, z - 10))}
            disabled={readerZoom <= 60}
            title="Zoom Out Document"
            aria-label="Zoom Out Document"
            className="w-8 h-8 rounded-full flex items-center justify-center text-neutral-200 hover:text-white hover:bg-white/[0.1] disabled:opacity-35 transition-colors cursor-pointer"
          >
            <Minus className="w-3.5 h-3.5" />
          </button>

          {/* Compact Zoom Percentage (click to reset to 100%) */}
          <button
            type="button"
            onClick={() => setReaderZoom(100)}
            title="Click to reset zoom to 100%"
            aria-label={`Current zoom ${readerZoom}%, click to reset`}
            className="px-1.5 h-7 rounded-full text-[11px] font-mono font-semibold text-neutral-200 hover:text-white hover:bg-white/[0.08] tabular-nums transition-colors cursor-pointer"
          >
            {readerZoom}%
          </button>

          {/* Zoom In (+) to the left of User icon */}
          <button
            type="button"
            onClick={() => setReaderZoom((z) => Math.min(180, z + 10))}
            disabled={readerZoom >= 180}
            title="Zoom In Document"
            aria-label="Zoom In Document"
            className="w-8 h-8 rounded-full flex items-center justify-center text-neutral-200 hover:text-white hover:bg-white/[0.1] disabled:opacity-35 transition-colors cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>

          <div aria-hidden="true" className="w-px h-5 bg-white/[0.12] mx-0.5" />

          {/* Circular User Icon on Bottom-Right */}
          <button
            type="button"
            onClick={() => setIsUserMenuOpen((v) => !v)}
            title={
              isLoggedIn
                ? `${viewerUser?.name || viewerUser?.email || 'Account'} — Options & Remix`
                : 'Sign In to Remix & Edit'
            }
            aria-label="Reader Account Menu"
            aria-expanded={isUserMenuOpen}
            className={`relative w-9 h-9 rounded-full border-2 flex items-center justify-center transition-all cursor-pointer overflow-hidden ${
              isLoggedIn
                ? 'border-indigo-500/80 bg-[#1a1d29] text-white hover:border-indigo-400'
                : 'border-white/20 bg-[#1a1d29] text-neutral-200 hover:border-indigo-400/70 hover:text-white'
            }`}
          >
            {isLoggedIn && viewerUser?.avatarUrl && !failedAvatarIds[viewerUser.id] ? (
              <img
                src={viewerUser.avatarUrl}
                alt={viewerUser.name || 'User'}
                referrerPolicy="no-referrer"
                onError={() =>
                  setFailedAvatarIds((prev) => ({ ...prev, [viewerUser.id]: true }))
                }
                className="w-full h-full object-cover"
              />
            ) : isLoggedIn ? (
              <span className="text-[11px] font-bold">
                {getInitials(viewerUser?.name, viewerUser?.email)}
              </span>
            ) : (
              <User className="w-4 h-4" />
            )}
            {isLoggedIn && (
              <span
                aria-hidden="true"
                className="absolute bottom-0.5 right-0.5 w-2 h-2 rounded-full bg-emerald-400 border border-[#13151d]"
              />
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
