import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Check,
  CheckSquare,
  Code2,
  Compass,
  Copy,
  Crown,
  Eye,
  FileText,
  Globe,
  Layers,
  LogIn,
  MapPin,
  Menu,
  Moon,
  Radio,
  RefreshCw,
  Search,
  Square,
  Sun,
  Tag,
  X,
} from 'lucide-react';
import { useAppTheme } from '../context/ThemeContext';
import { AppLogo } from './AppLogo';
import { KatexRenderer } from './KatexRenderer';
import { getAccentBgClass } from './UserProfileModal';
import {
  fetchLiveJottingApi,
  fetchLiveWorkspaceApi,
  fetchPublicLiveFeedApi,
  fetchPublicProfileApi,
  LiveBlockSnapshot,
  LiveFeedBundle,
  LiveJottingFull,
  LiveWorkspaceFull,
  PublicProfileBundle,
} from '../lib/profileLiveApi';
import { LIVE_PUBLISHING_ENABLED } from '../utils/featureFlags';

export type PublicViewerRoute =
  | { kind: 'profile'; handle: string }
  | { kind: 'live-workspace'; slug: string }
  | { kind: 'live-jotting'; slug: string }
  | { kind: 'explore' };

interface LivePublicViewerProps {
  route: PublicViewerRoute;
  onNavigate: (searchQuery: string) => void;
  onSignIn: () => void;
  onReturnHome: () => void;
}

function renderInlineFormattedText(
  text: string,
  onWikilinkClick?: (targetTitle: string) => void
): React.ReactNode {
  if (!text) return null;
  const parts = text.split(/(\[\[[^\]]+\]\]|`[^`]+`|\*\*[^*]+\*\*|\$[^$\n]+\$)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('[[') && part.endsWith(']]')) {
      const target = part.slice(2, -2).trim();
      if (onWikilinkClick) {
        return (
          <button
            key={idx}
            type="button"
            onClick={() => onWikilinkClick(target)}
            className="inline-flex items-center px-1.5 py-0.5 mx-0.5 rounded-md bg-indigo-500/12 dark:bg-indigo-500/20 text-indigo-700 dark:text-indigo-300 border border-indigo-500/25 text-[0.92em] font-medium hover:bg-indigo-500/25 transition-colors cursor-pointer"
          >
            {target}
          </button>
        );
      }
      return (
        <span
          key={idx}
          className="inline-flex items-center px-1.5 py-0.5 mx-0.5 rounded-md bg-indigo-500/12 text-indigo-700 dark:text-indigo-300 text-[0.92em] font-medium"
        >
          {target}
        </span>
      );
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code
          key={idx}
          className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-white/[0.08] text-indigo-700 dark:text-sky-300 font-mono text-[0.88em]"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-slate-900 dark:text-white">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith('$') && part.endsWith('$') && part.length > 2) {
      return (
        <span key={idx} className="inline-block align-middle mx-0.5">
          <KatexRenderer math={part.slice(1, -1)} displayMode={false} />
        </span>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

const LiveBlockRenderer: React.FC<{
  block: LiveBlockSnapshot;
  onWikilinkClick?: (targetTitle: string) => void;
}> = ({ block, onWikilinkClick }) => {
  const [copied, setCopied] = useState(false);

  const handleCopyCode = () => {
    try {
      navigator.clipboard?.writeText(block.content || '');
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // ignore
    }
  };

  switch (block.type) {
    case 'heading': {
      const level = block.level || 2;
      const cls =
        level === 1
          ? 'text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white pt-4'
          : level === 2
          ? 'text-xl sm:text-2xl font-semibold tracking-tight text-slate-900 dark:text-white pt-3'
          : 'text-base sm:text-lg font-semibold text-slate-800 dark:text-neutral-100 pt-2';
      return <div className={cls}>{renderInlineFormattedText(block.content, onWikilinkClick)}</div>;
    }

    case 'latex':
    case 'equationSolver': {
      return (
        <div className="my-3 px-4 py-4 rounded-xl bg-slate-50 dark:bg-white/[0.03] border border-slate-200 dark:border-white/[0.08] overflow-x-auto text-slate-900 dark:text-white">
          <KatexRenderer math={block.content || ''} displayMode />
        </div>
      );
    }

    case 'code': {
      return (
        <div className="my-3 rounded-xl overflow-hidden border border-slate-200 dark:border-white/[0.1] bg-slate-950 text-slate-100">
          <div className="flex items-center justify-between px-3.5 py-2 bg-slate-900 border-b border-white/[0.08] text-[11px] font-mono text-slate-300">
            <span className="inline-flex items-center gap-1.5">
              <Code2 className="w-3.5 h-3.5 text-sky-400" />
              {block.language || 'code'}
            </span>
            <button
              type="button"
              onClick={handleCopyCode}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white/10 hover:bg-white/20 text-white cursor-pointer"
            >
              {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
              <span>{copied ? 'Copied' : 'Copy'}</span>
            </button>
          </div>
          <pre className="p-4 text-xs sm:text-[13px] leading-relaxed font-mono overflow-x-auto">
            <code>{block.content}</code>
          </pre>
        </div>
      );
    }

    case 'callout': {
      const tone =
        block.calloutType === 'warning' || block.calloutType === 'danger'
          ? 'bg-amber-50 dark:bg-amber-950/30 border-amber-300 dark:border-amber-500/35 text-amber-950 dark:text-amber-100'
          : block.calloutType === 'success' || block.calloutType === 'tip'
          ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-300 dark:border-emerald-500/35 text-emerald-950 dark:text-emerald-100'
          : 'bg-indigo-50/80 dark:bg-indigo-950/30 border-indigo-200 dark:border-indigo-500/35 text-slate-800 dark:text-indigo-100';
      return (
        <div className={`my-3 p-4 rounded-xl border ${tone} space-y-1`}>
          {block.title && <div className="text-xs font-semibold uppercase tracking-wide">{block.title}</div>}
          <div className="text-sm leading-relaxed whitespace-pre-wrap">
            {renderInlineFormattedText(block.content, onWikilinkClick)}
          </div>
        </div>
      );
    }

    case 'quote': {
      return (
        <blockquote className="my-3 pl-4 border-l-2 border-indigo-500 text-sm sm:text-[15px] italic text-slate-600 dark:text-neutral-300 leading-relaxed whitespace-pre-wrap">
          {renderInlineFormattedText(block.content, onWikilinkClick)}
        </blockquote>
      );
    }

    case 'todo': {
      return (
        <div className="flex items-start gap-2.5 py-1 text-sm text-slate-700 dark:text-neutral-200">
          {block.checked ? (
            <CheckSquare className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
          ) : (
            <Square className="w-4 h-4 text-slate-400 dark:text-neutral-500 shrink-0 mt-0.5" />
          )}
          <span className={block.checked ? 'line-through opacity-65' : ''}>
            {renderInlineFormattedText(block.content, onWikilinkClick)}
          </span>
        </div>
      );
    }

    case 'table': {
      const tableData = block.tableData;
      if (!tableData || !Array.isArray(tableData.headers)) return null;
      return (
        <div className="my-4 overflow-x-auto rounded-xl border border-slate-200 dark:border-white/[0.1]">
          <table className="w-full text-left border-collapse text-xs sm:text-sm">
            <thead>
              <tr className="bg-slate-100/80 dark:bg-white/[0.04] border-b border-slate-200 dark:border-white/[0.08]">
                {tableData.headers.map((h: string, i: number) => (
                  <th key={i} className="px-3.5 py-2.5 font-semibold text-slate-800 dark:text-white">
                    {renderInlineFormattedText(String(h || ''), onWikilinkClick)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {(tableData.rows || []).map((row: string[], rIdx: number) => (
                <tr
                  key={rIdx}
                  className="border-b last:border-b-0 border-slate-200/70 dark:border-white/[0.06] bg-white dark:bg-transparent"
                >
                  {row.map((cell: string, cIdx: number) => (
                    <td key={cIdx} className="px-3.5 py-2.5 text-slate-700 dark:text-neutral-200">
                      {renderInlineFormattedText(String(cell || ''), onWikilinkClick)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    }

    case 'image': {
      if (!block.imageUrl) return null;
      return (
        <figure className="my-4 space-y-2">
          <img
            src={block.imageUrl}
            alt={block.imageCaption || 'Embedded image'}
            referrerPolicy="no-referrer"
            className="max-w-full rounded-xl border border-slate-200 dark:border-white/[0.1]"
          />
          {block.imageCaption && (
            <figcaption className="text-xs text-slate-500 dark:text-neutral-400">
              {block.imageCaption}
            </figcaption>
          )}
        </figure>
      );
    }

    case 'audio': {
      return (
        <div className="my-3 rounded-xl border border-amber-300/60 dark:border-amber-500/30 bg-amber-50/60 dark:bg-amber-950/20 p-4 space-y-1.5">
          <div className="text-xs font-semibold uppercase tracking-wide text-amber-700 dark:text-amber-300">
            Voice Transcript
          </div>
          <p className="text-sm text-slate-700 dark:text-neutral-200 leading-relaxed whitespace-pre-wrap">
            {block.content || 'Audio recording'}
          </p>
        </div>
      );
    }

    case 'pdfAnnotation': {
      return (
        <blockquote className="my-3 p-4 rounded-xl border border-amber-300 dark:border-amber-500/35 bg-amber-50/70 dark:bg-amber-950/20 text-sm text-slate-800 dark:text-neutral-100">
          {block.content}
        </blockquote>
      );
    }

    case 'circuit':
    case 'cad3d':
    case 'spacedRepetition': {
      return (
        <div className="my-3 p-3.5 rounded-xl border border-slate-200 dark:border-white/[0.1] bg-slate-50 dark:bg-white/[0.03] text-xs font-mono text-slate-600 dark:text-neutral-300">
          Interactive {block.type === 'circuit' ? 'Digital Circuit Schematic' : block.type === 'cad3d' ? '3D CAD Assembly' : 'SM-2 Spaced Repetition Deck'}
          {block.content ? ` — ${block.content}` : ''}
        </div>
      );
    }

    case 'pagebreak':
      return <hr className="my-6 border-slate-200 dark:border-white/[0.08]" />;

    default: {
      if (!block.content?.trim()) return null;
      return (
        <p className="text-sm sm:text-[15px] leading-7 text-slate-700 dark:text-neutral-200 whitespace-pre-wrap">
          {renderInlineFormattedText(block.content, onWikilinkClick)}
        </p>
      );
    }
  }
};

export const LivePublicViewer: React.FC<LivePublicViewerProps> = ({
  route,
  onNavigate,
  onSignIn,
  onReturnHome,
}) => {
  const { isLight, toggleTheme } = useAppTheme();
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);

  const [profileBundle, setProfileBundle] = useState<PublicProfileBundle | null>(null);
  const [liveWorkspace, setLiveWorkspace] = useState<LiveWorkspaceFull | null>(null);
  const [selectedDocId, setSelectedDocId] = useState<string>('');
  const [docSearch, setDocSearch] = useState('');
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);

  const [liveJotting, setLiveJotting] = useState<LiveJottingFull | null>(null);
  const [exploreFeed, setExploreFeed] = useState<LiveFeedBundle | null>(null);

  const [lastRefreshedAt, setLastRefreshedAt] = useState<Date | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);

  const loadRouteData = async (silent = false) => {
    if (!silent) {
      setLoading(true);
      setNotFound(false);
    } else {
      setIsRefreshing(true);
    }

    try {
      if (route.kind === 'profile') {
        const res = await fetchPublicProfileApi(route.handle);
        if (!res) {
          setNotFound(true);
        } else {
          setProfileBundle(res);
        }
      } else if (route.kind === 'live-workspace') {
        const res = await fetchLiveWorkspaceApi(route.slug, silent);
        if (!res) {
          setNotFound(true);
        } else {
          setLiveWorkspace(res);
          setSelectedDocId((prev) =>
            prev && res.documents.some((d) => d.id === prev)
              ? prev
              : res.documents[0]?.id || ''
          );
        }
      } else if (route.kind === 'live-jotting') {
        const res = await fetchLiveJottingApi(route.slug, silent);
        if (!res) {
          setNotFound(true);
        } else {
          setLiveJotting(res);
        }
      } else if (route.kind === 'explore') {
        const res = await fetchPublicLiveFeedApi();
        setExploreFeed(res);
      }
      setLastRefreshedAt(new Date());
    } finally {
      setLoading(false);
      setIsRefreshing(false);
    }
  };

  useEffect(() => {
    loadRouteData(false);
    // Live polling every 15s for live workspaces and live jottings
    if (route.kind === 'live-workspace' || route.kind === 'live-jotting') {
      const interval = window.setInterval(() => {
        loadRouteData(true);
      }, 15_000);
      return () => window.clearInterval(interval);
    }
  }, [route.kind, route.kind === 'profile' ? route.handle : route.kind === 'explore' ? 'explore' : route.slug]);

  const filteredWorkspaceDocs = useMemo(() => {
    if (!liveWorkspace) return [];
    const q = docSearch.trim().toLowerCase();
    if (!q) return liveWorkspace.documents;
    return liveWorkspace.documents.filter(
      (d) =>
        d.title.toLowerCase().includes(q) ||
        d.tags.some((t) => t.toLowerCase().includes(q))
    );
  }, [liveWorkspace, docSearch]);

  const activeWorkspaceDoc = useMemo(() => {
    if (!liveWorkspace) return null;
    return (
      liveWorkspace.documents.find((d) => d.id === selectedDocId) ||
      liveWorkspace.documents[0] ||
      null
    );
  }, [liveWorkspace, selectedDocId]);

  const handleWikilinkNavigate = (targetTitle: string) => {
    if (!liveWorkspace) return;
    const lower = targetTitle.trim().toLowerCase();
    const match = liveWorkspace.documents.find(
      (d) => d.title.trim().toLowerCase() === lower
    );
    if (match) {
      setSelectedDocId(match.id);
    }
  };

  const handleCopyCurrentUrl = () => {
    try {
      navigator.clipboard?.writeText(window.location.href);
      setCopiedUrl(true);
      window.setTimeout(() => setCopiedUrl(false), 1800);
    } catch {
      // ignore
    }
  };

  return (
    <div className="min-h-screen pt-[60px] bg-[#f8f9fc] dark:bg-[#06070a] text-slate-900 dark:text-neutral-100 flex flex-col font-sans">
      {/* Shared Fixed Top Bar */}
      <header className="fixed top-0 inset-x-0 z-40 h-[60px] border-b border-slate-200 dark:border-white/[0.08] bg-white/95 dark:bg-[#0a0b10]/95 backdrop-blur-md">
        <div className="max-w-[1140px] mx-auto h-full px-6 sm:px-10 lg:px-12 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          {route.kind === 'live-workspace' && (
            <button
              type="button"
              onClick={() => setMobileSidebarOpen((v) => !v)}
              className="lg:hidden p-1.5 rounded-lg border border-slate-200 dark:border-white/[0.1] text-slate-700 dark:text-neutral-300 cursor-pointer"
              aria-label="Toggle workspace notes"
            >
              <Menu className="w-4 h-4" />
            </button>
          )}
          <button
            type="button"
            onClick={onReturnHome}
            className="inline-flex items-center hover:opacity-85 transition-opacity cursor-pointer shrink-0"
            aria-label="JottingLabs home"
          >
            <AppLogo variant="wordmark" size="sm" theme={isLight ? 'light' : 'dark'} />
          </button>

          <span className="hidden sm:inline-block h-4 w-px bg-slate-200 dark:bg-white/[0.12]" />

          {route.kind === 'live-workspace' && (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 whitespace-nowrap">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
              LIVE WORKSPACE
            </span>
          )}
          {route.kind === 'live-jotting' && (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border border-indigo-500/30 whitespace-nowrap">
              <Radio className="w-3 h-3" />
              LIVE JOTTING
            </span>
          )}
          {route.kind === 'explore' && (
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-neutral-200 whitespace-nowrap">
              <Compass className="w-3.5 h-3.5 text-indigo-500" />
              Explore Live Community
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {LIVE_PUBLISHING_ENABLED && route.kind !== 'explore' && (
            <button
              type="button"
              onClick={() => onNavigate('?explore=live')}
              className="hidden md:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-600 dark:text-neutral-300 hover:bg-slate-100 dark:hover:bg-white/[0.06] transition-colors cursor-pointer"
            >
              <Compass className="w-3.5 h-3.5" />
              <span>Explore Live</span>
            </button>
          )}
          {(route.kind === 'live-workspace' || route.kind === 'live-jotting') && (
            <button
              type="button"
              onClick={() => loadRouteData(true)}
              title={
                lastRefreshedAt
                  ? `Last synced ${lastRefreshedAt.toLocaleTimeString()} · Click to refresh`
                  : 'Refresh live content'
              }
              className="p-1.5 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-white/[0.04] hover:bg-slate-100 dark:hover:bg-white/[0.08] text-slate-600 dark:text-neutral-300 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
            </button>
          )}
          <button
            type="button"
            onClick={handleCopyCurrentUrl}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-white/[0.04] hover:bg-slate-100 dark:hover:bg-white/[0.08] text-xs font-medium text-slate-700 dark:text-neutral-200 cursor-pointer"
          >
            {copiedUrl ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
            <span className="hidden sm:inline">{copiedUrl ? 'Copied' : 'Share'}</span>
          </button>
          <button
            type="button"
            onClick={(e) => toggleTheme(e)}
            aria-label={isLight ? 'Switch to Dark Mode' : 'Switch to Light Mode'}
            className="p-1.5 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-white/[0.04] hover:bg-slate-100 dark:hover:bg-white/[0.08] text-slate-700 dark:text-neutral-300 transition-all active:scale-90 cursor-pointer"
          >
            {isLight ? (
              <Moon key="live-moon" className="w-3.5 h-3.5 text-indigo-600 theme-icon-pop" />
            ) : (
              <Sun key="live-sun" className="w-3.5 h-3.5 text-amber-400 theme-icon-pop" />
            )}
          </button>
          <button
            type="button"
            onClick={onSignIn}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-white hover:bg-slate-800 dark:hover:bg-neutral-200 text-white dark:text-neutral-950 text-xs font-semibold transition-colors cursor-pointer"
          >
            <LogIn className="w-3.5 h-3.5" />
            <span>Sign In</span>
          </button>
        </div>
        </div>
      </header>

      {/* Main Content */}
      {loading ? (
        <div className="flex-1 flex items-center justify-center p-10 text-sm text-slate-500 dark:text-neutral-400">
          Loading live view...
        </div>
      ) : notFound ? (
        <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-slate-200/80 dark:bg-white/[0.06] flex items-center justify-center text-slate-500 dark:text-neutral-400">
            <Globe className="w-6 h-6" />
          </div>
          <div className="space-y-1">
            <h1 className="text-lg font-semibold text-slate-900 dark:text-white">
              This live link is unavailable
            </h1>
            <p className="text-sm text-slate-600 dark:text-neutral-400 max-w-md">
              The author may have taken this workspace or jotting offline, or the handle does not exist.
            </p>
          </div>
          <div className="flex items-center gap-3">
            {LIVE_PUBLISHING_ENABLED && (
              <button
                type="button"
                onClick={() => onNavigate('?explore=live')}
                className="px-4 py-2 rounded-xl border border-slate-300 dark:border-white/[0.12] text-xs font-semibold text-slate-800 dark:text-white hover:bg-slate-100 dark:hover:bg-white/[0.06] cursor-pointer"
              >
                Browse Live Workspaces
              </button>
            )}
            <button
              type="button"
              onClick={onReturnHome}
              className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold cursor-pointer"
            >
              Go Home
            </button>
          </div>
        </div>
      ) : route.kind === 'live-workspace' && liveWorkspace ? (
        /* LIVE WORKSPACE VIEWER */
        <div className="flex-1 flex min-h-0 relative">
          {/* Sidebar */}
          <aside
            className={`${
              mobileSidebarOpen ? 'fixed inset-y-14 left-0 z-20 w-72 shadow-2xl' : 'hidden'
            } lg:static lg:flex lg:w-72 shrink-0 flex-col border-r border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#0a0b10]`}
          >
            <div className="p-4 border-b border-slate-200 dark:border-white/[0.08] space-y-3">
              <div className="flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => onNavigate(`?profile=${encodeURIComponent(liveWorkspace.ownerHandle)}`)}
                  className="inline-flex items-center gap-2 group cursor-pointer min-w-0"
                >
                  {liveWorkspace.ownerAvatarUrl ? (
                    <img
                      src={liveWorkspace.ownerAvatarUrl}
                      alt={liveWorkspace.ownerDisplayName}
                      referrerPolicy="no-referrer"
                      className="w-7 h-7 rounded-full object-cover border border-slate-200 dark:border-white/15 shrink-0"
                    />
                  ) : (
                    <div
                      className={`w-7 h-7 rounded-full ${getAccentBgClass(
                        liveWorkspace.ownerAccentColor
                      )} text-white text-[11px] font-bold flex items-center justify-center shrink-0`}
                    >
                      {liveWorkspace.ownerDisplayName.slice(0, 2).toUpperCase()}
                    </div>
                  )}
                  <div className="min-w-0 text-left">
                    <div className="text-xs font-semibold text-slate-900 dark:text-white group-hover:text-indigo-600 dark:group-hover:text-indigo-400 truncate">
                      {liveWorkspace.ownerDisplayName}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-neutral-400 truncate">
                      @{liveWorkspace.ownerHandle} · PRO
                    </div>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => setMobileSidebarOpen(false)}
                  className="lg:hidden p-1 text-slate-500 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div>
                <div className="flex items-center justify-between gap-2">
                  <h1 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                    {liveWorkspace.title}
                  </h1>
                  <span className="shrink-0 inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-semibold bg-indigo-500/12 text-indigo-700 dark:text-indigo-300 border border-indigo-500/25">
                    {liveWorkspace.contextMode === 'context'
                      ? 'Workspace Context'
                      : liveWorkspace.contextMode === 'custom'
                      ? 'Custom Selection'
                      : 'Full Workspace'}
                  </span>
                </div>
                {liveWorkspace.description && (
                  <p className="text-xs text-slate-500 dark:text-neutral-400 mt-1 leading-relaxed">
                    {liveWorkspace.description}
                  </p>
                )}
              </div>

              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  value={docSearch}
                  onChange={(e) => setDocSearch(e.target.value)}
                  placeholder="Filter notes..."
                  className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-slate-50 dark:bg-black/40 border border-slate-200 dark:border-white/[0.1] text-xs text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-indigo-500"
                />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-2 space-y-1">
              {filteredWorkspaceDocs.map((doc) => {
                const isSelected = activeWorkspaceDoc?.id === doc.id;
                return (
                  <button
                    key={doc.id}
                    type="button"
                    onClick={() => {
                      setSelectedDocId(doc.id);
                      setMobileSidebarOpen(false);
                    }}
                    className={`w-full text-left px-3 py-2 rounded-xl text-xs transition-colors flex items-center gap-2 cursor-pointer ${
                      isSelected
                        ? 'bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-200 font-semibold border border-indigo-200/80 dark:border-indigo-500/30'
                        : 'text-slate-700 dark:text-neutral-300 hover:bg-slate-100 dark:hover:bg-white/[0.05] border border-transparent'
                    }`}
                  >
                    <FileText className="w-3.5 h-3.5 shrink-0 opacity-70" />
                    <span className="truncate">{doc.title}</span>
                  </button>
                );
              })}
            </div>

            <div className="p-3 border-t border-slate-200 dark:border-white/[0.08] text-[11px] text-slate-500 dark:text-neutral-400 flex items-center justify-between">
              <span>{liveWorkspace.docCount} notes live</span>
              <span className="inline-flex items-center gap-1">
                <Eye className="w-3 h-3" />
                {liveWorkspace.views}
              </span>
            </div>
          </aside>

          {/* Document Reading Surface */}
          <main className="flex-1 overflow-y-auto px-5 sm:px-10 py-8">
            {activeWorkspaceDoc ? (
              <article className="max-w-3xl mx-auto space-y-5">
                <div className="space-y-3 pb-4 border-b border-slate-200 dark:border-white/[0.08]">
                  <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
                    {activeWorkspaceDoc.title}
                  </h2>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-neutral-400">
                    <span>
                      Live synced · Updated {new Date(activeWorkspaceDoc.updatedAt).toLocaleString()}
                    </span>
                    {activeWorkspaceDoc.tags.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        {activeWorkspaceDoc.tags.map((t) => (
                          <span
                            key={t}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-200/70 dark:bg-white/[0.07] text-slate-700 dark:text-neutral-300 text-[11px]"
                          >
                            <Tag className="w-2.5 h-2.5" />
                            {t}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                <div className="space-y-3">
                  {activeWorkspaceDoc.blocks.length === 0 ? (
                    <p className="text-sm text-slate-500 dark:text-neutral-400 italic">
                      This note has no blocks yet.
                    </p>
                  ) : (
                    activeWorkspaceDoc.blocks.map((block) => (
                      <LiveBlockRenderer
                        key={block.id}
                        block={block}
                        onWikilinkClick={handleWikilinkNavigate}
                      />
                    ))
                  )}
                </div>
              </article>
            ) : (
              <div className="max-w-xl mx-auto text-center py-16 text-sm text-slate-500 dark:text-neutral-400">
                This live workspace currently has no notes.
              </div>
            )}
          </main>
        </div>
      ) : route.kind === 'live-jotting' && liveJotting ? (
        /* LIVE SINGLE JOTTING VIEWER */
        <main className="flex-1 overflow-y-auto px-5 sm:px-8 py-8">
          <article className="max-w-3xl mx-auto space-y-6">
            {/* Author Strip */}
            <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#0d0e13]">
              <button
                type="button"
                onClick={() => onNavigate(`?profile=${encodeURIComponent(liveJotting.ownerHandle)}`)}
                className="flex items-center gap-3 text-left group cursor-pointer"
              >
                {liveJotting.ownerAvatarUrl ? (
                  <img
                    src={liveJotting.ownerAvatarUrl}
                    alt={liveJotting.ownerDisplayName}
                    referrerPolicy="no-referrer"
                    className="w-10 h-10 rounded-full object-cover border border-slate-200 dark:border-white/15"
                  />
                ) : (
                  <div
                    className={`w-10 h-10 rounded-full ${getAccentBgClass(
                      liveJotting.ownerAccentColor
                    )} text-white text-xs font-bold flex items-center justify-center`}
                  >
                    {liveJotting.ownerDisplayName.slice(0, 2).toUpperCase()}
                  </div>
                )}
                <div>
                  <div className="flex items-center gap-1.5">
                    <span className="text-sm font-semibold text-slate-900 dark:text-white group-hover:text-indigo-600 dark:group-hover:text-indigo-400">
                      {liveJotting.ownerDisplayName}
                    </span>
                    <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[9px] font-semibold bg-indigo-500/15 text-indigo-700 dark:text-indigo-300">
                      <Crown className="w-2.5 h-2.5" />
                      PRO
                    </span>
                  </div>
                  <div className="text-xs text-slate-500 dark:text-neutral-400">
                    @{liveJotting.ownerHandle} · Posted from {liveJotting.workspaceName}
                  </div>
                </div>
              </button>

              <div className="flex items-center gap-3 text-xs text-slate-500 dark:text-neutral-400">
                <span className="inline-flex items-center gap-1">
                  <Eye className="w-3.5 h-3.5" />
                  {liveJotting.views} views
                </span>
                <button
                  type="button"
                  onClick={() => onNavigate(`?profile=${encodeURIComponent(liveJotting.ownerHandle)}`)}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.1] text-xs font-semibold text-slate-700 dark:text-neutral-200 hover:bg-slate-100 dark:hover:bg-white/[0.06] cursor-pointer"
                >
                  View Profile
                </button>
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#0d0e13] p-6 sm:p-10 space-y-6 shadow-sm">
              <div className="space-y-3 pb-4 border-b border-slate-200 dark:border-white/[0.08]">
                <h1 className="text-2xl sm:text-4xl font-bold tracking-tight text-slate-900 dark:text-white">
                  {liveJotting.title}
                </h1>
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-neutral-400">
                  <span>Updated {new Date(liveJotting.updatedAt).toLocaleString()}</span>
                  {liveJotting.tags.map((t) => (
                    <span
                      key={t}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-100 dark:bg-white/[0.07] text-slate-700 dark:text-neutral-300 text-[11px]"
                    >
                      <Tag className="w-2.5 h-2.5" />
                      {t}
                    </span>
                  ))}
                </div>
              </div>

              <div className="space-y-3">
                {liveJotting.blocks.map((block) => (
                  <LiveBlockRenderer key={block.id} block={block} />
                ))}
              </div>
            </div>
          </article>
        </main>
      ) : route.kind === 'profile' && profileBundle ? (
        /* PUBLIC USER PROFILE PAGE */
        <main className="flex-1 overflow-y-auto px-5 sm:px-8 py-8">
          <div className="max-w-4xl mx-auto space-y-6">
            <div className="rounded-3xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#0d0e13] p-6 sm:p-8 shadow-sm">
              <div className="flex flex-col sm:flex-row items-start gap-5">
                {profileBundle.profile.avatarUrl ? (
                  <img
                    src={profileBundle.profile.avatarUrl}
                    alt={profileBundle.profile.displayName}
                    referrerPolicy="no-referrer"
                    className="w-20 h-20 rounded-2xl object-cover border border-slate-200 dark:border-white/15 shrink-0"
                  />
                ) : (
                  <div
                    className={`w-20 h-20 rounded-2xl ${getAccentBgClass(
                      profileBundle.profile.accentColor
                    )} text-white font-bold text-2xl flex items-center justify-center shrink-0`}
                  >
                    {profileBundle.profile.displayName.slice(0, 2).toUpperCase()}
                  </div>
                )}

                <div className="space-y-2 flex-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
                      {profileBundle.profile.displayName}
                    </h1>
                    {profileBundle.profile.isPro ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border border-indigo-500/30">
                        <Crown className="w-3 h-3" />
                        PRO PROFILE
                      </span>
                    ) : (
                      <span className="px-2.5 py-0.5 rounded-full text-xs font-medium bg-slate-100 dark:bg-white/[0.08] text-slate-600 dark:text-neutral-300">
                        MEMBER
                      </span>
                    )}
                  </div>
                  <div className="text-sm font-mono text-slate-500 dark:text-neutral-400">
                    @{profileBundle.profile.handle}
                  </div>
                  {profileBundle.profile.headline && (
                    <p className="text-sm font-medium text-indigo-700 dark:text-indigo-300">
                      {profileBundle.profile.headline}
                    </p>
                  )}
                  {profileBundle.profile.bio && (
                    <p className="text-sm text-slate-600 dark:text-neutral-300 leading-relaxed max-w-2xl">
                      {profileBundle.profile.bio}
                    </p>
                  )}
                  <div className="flex flex-wrap items-center gap-4 pt-1 text-xs text-slate-500 dark:text-neutral-400">
                    {profileBundle.profile.location && (
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="w-3.5 h-3.5" />
                        {profileBundle.profile.location}
                      </span>
                    )}
                    {profileBundle.profile.website && (
                      <a
                        href={profileBundle.profile.website}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-indigo-600 dark:text-indigo-400 hover:underline"
                      >
                        <Globe className="w-3.5 h-3.5" />
                        {profileBundle.profile.website.replace(/^https?:\/\//, '')}
                      </a>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* Live Workspaces */}
            <section className="space-y-3">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                <Layers className="w-4 h-4 text-emerald-500" />
                <span>Live Workspaces ({profileBundle.liveWorkspaces.length})</span>
              </h2>
              {profileBundle.liveWorkspaces.length === 0 ? (
                <div className="p-6 rounded-2xl border border-dashed border-slate-300 dark:border-white/[0.12] text-sm text-slate-500 dark:text-neutral-400">
                  {profileBundle.profile.displayName} hasn’t posted any live workspaces yet.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {profileBundle.liveWorkspaces.map((ws) => (
                    <button
                      key={ws.slug}
                      type="button"
                      onClick={() => onNavigate(`?live-workspace=${encodeURIComponent(ws.slug)}`)}
                      className="text-left p-5 rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#0d0e13] hover:border-indigo-400 dark:hover:border-indigo-500/50 transition-all cursor-pointer space-y-3 shadow-sm"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-base font-semibold text-slate-900 dark:text-white truncate">
                          {ws.title}
                        </span>
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 shrink-0">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                          LIVE
                        </span>
                      </div>
                      {ws.description && (
                        <p className="text-xs text-slate-600 dark:text-neutral-400 line-clamp-2">
                          {ws.description}
                        </p>
                      )}
                      {ws.docTitles.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {ws.docTitles.slice(0, 3).map((title, i) => (
                            <span
                              key={i}
                              className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-white/[0.06] text-[11px] text-slate-600 dark:text-neutral-300 truncate max-w-[160px]"
                            >
                              {title}
                            </span>
                          ))}
                        </div>
                      )}
                      <div className="text-xs text-slate-500 dark:text-neutral-400 flex items-center justify-between pt-1 border-t border-slate-100 dark:border-white/[0.06]">
                        <span>{ws.docCount} live notes</span>
                        <span className="inline-flex items-center gap-1">
                          <Eye className="w-3.5 h-3.5" />
                          {ws.views} views
                        </span>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </section>

            {/* Live Jottings */}
            <section className="space-y-3">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                <FileText className="w-4 h-4 text-indigo-500" />
                <span>Posted Jottings ({profileBundle.liveJottings.length})</span>
              </h2>
              {profileBundle.liveJottings.length === 0 ? (
                <div className="p-6 rounded-2xl border border-dashed border-slate-300 dark:border-white/[0.12] text-sm text-slate-500 dark:text-neutral-400">
                  No individual jottings posted yet.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {profileBundle.liveJottings.map((jot) => (
                    <button
                      key={jot.slug}
                      type="button"
                      onClick={() => onNavigate(`?live-jotting=${encodeURIComponent(jot.slug)}`)}
                      className="text-left p-5 rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#0d0e13] hover:border-indigo-400 dark:hover:border-indigo-500/50 transition-all cursor-pointer space-y-2.5 shadow-sm"
                    >
                      <div className="text-base font-semibold text-slate-900 dark:text-white truncate">
                        {jot.title}
                      </div>
                      {jot.summary && (
                        <p className="text-xs text-slate-600 dark:text-neutral-400 line-clamp-2 leading-relaxed">
                          {jot.summary}
                        </p>
                      )}
                      <div className="text-xs text-slate-500 dark:text-neutral-400 flex items-center justify-between pt-2 border-t border-slate-100 dark:border-white/[0.06]">
                        <span>{jot.workspaceName}</span>
                        <span>{jot.views} views</span>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </section>
          </div>
        </main>
      ) : (
        /* EXPLORE LIVE COMMUNITY DIRECTORY */
        <main className="flex-1 overflow-y-auto px-5 sm:px-8 py-8">
          <div className="max-w-5xl mx-auto space-y-8">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
              <div className="space-y-1.5">
                <button
                  type="button"
                  onClick={onReturnHome}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-neutral-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Back to JottingLabs</span>
                </button>
                <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
                  Live Workspaces &amp; Posted Jottings
                </h1>
                <p className="text-sm text-slate-600 dark:text-neutral-400">
                  Browse real-time workspaces and technical notes published by Pro members.
                </p>
              </div>
              <button
                type="button"
                onClick={onSignIn}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold transition-colors cursor-pointer self-start sm:self-auto"
              >
                <Crown className="w-3.5 h-3.5" />
                <span>Sign In to Publish Yours</span>
              </button>
            </div>

            <section className="space-y-3">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-neutral-400">
                Live Workspaces ({exploreFeed?.liveWorkspaces.length || 0})
              </h2>
              {!exploreFeed || exploreFeed.liveWorkspaces.length === 0 ? (
                <div className="p-8 rounded-2xl border border-dashed border-slate-300 dark:border-white/[0.12] text-center space-y-2">
                  <p className="text-sm font-medium text-slate-700 dark:text-neutral-200">
                    No live workspaces published yet
                  </p>
                  <p className="text-xs text-slate-500 dark:text-neutral-400">
                    Sign in with a Pro profile and click “Post Workspace Live” to share your workspace live here.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {exploreFeed.liveWorkspaces.map((ws) => (
                    <button
                      key={ws.slug}
                      type="button"
                      onClick={() => onNavigate(`?live-workspace=${encodeURIComponent(ws.slug)}`)}
                      className="text-left p-5 rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#0d0e13] hover:border-indigo-400 dark:hover:border-indigo-500/50 transition-all cursor-pointer space-y-3 shadow-sm"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                          {ws.title}
                        </span>
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 shrink-0">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                          LIVE
                        </span>
                      </div>
                      {ws.description && (
                        <p className="text-xs text-slate-600 dark:text-neutral-400 line-clamp-2">
                          {ws.description}
                        </p>
                      )}
                      <div className="text-xs text-slate-500 dark:text-neutral-400 flex items-center justify-between pt-2 border-t border-slate-100 dark:border-white/[0.06]">
                        <span>@{ws.ownerHandle}</span>
                        <span>{ws.docCount} notes · {ws.views} views</span>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </section>

            <section className="space-y-3">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-neutral-400">
                Posted Jottings ({exploreFeed?.liveJottings.length || 0})
              </h2>
              {!exploreFeed || exploreFeed.liveJottings.length === 0 ? (
                <div className="p-6 rounded-2xl border border-dashed border-slate-300 dark:border-white/[0.12] text-center text-xs text-slate-500 dark:text-neutral-400">
                  No individual jottings posted live yet.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {exploreFeed.liveJottings.map((jot) => (
                    <button
                      key={jot.slug}
                      type="button"
                      onClick={() => onNavigate(`?live-jotting=${encodeURIComponent(jot.slug)}`)}
                      className="text-left p-5 rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#0d0e13] hover:border-indigo-400 dark:hover:border-indigo-500/50 transition-all cursor-pointer space-y-2.5 shadow-sm"
                    >
                      <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                        {jot.title}
                      </div>
                      {jot.summary && (
                        <p className="text-xs text-slate-600 dark:text-neutral-400 line-clamp-2">
                          {jot.summary}
                        </p>
                      )}
                      <div className="text-xs text-slate-500 dark:text-neutral-400 flex items-center justify-between pt-2 border-t border-slate-100 dark:border-white/[0.06]">
                        <span>@{jot.ownerHandle}</span>
                        <span>{jot.views} views</span>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </section>
          </div>
        </main>
      )}
    </div>
  );
};
