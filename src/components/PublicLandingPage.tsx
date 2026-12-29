import React, { useEffect, useRef, useState } from 'react';
import {
  AnimatePresence,
  motion,
} from 'motion/react';
import {
  ArrowRight,
  ArrowUpRight,
  Building2,
  Check,
  ChevronRight,
  Cookie,
  FileCode2,
  FolderOpen,
  GitFork,
  Globe,
  HardDrive,
  Link2,
  Mail,
  MapPin,
  Phone,
  Settings,
  Shield,
  ShieldCheck,
  Sparkles,
  Terminal,
} from 'lucide-react';
import { useAppTheme } from '../context/ThemeContext';
import { AppLogo } from './AppLogo';
import { LandingNavbar } from './LandingNavbar';
import { LegalDocumentationPortal } from './LegalDocumentationPortal';
import { LegalDocumentId } from '../data/unisonLegalDocs';
import { LandingApiSection } from './LandingApiSection';
import { RealAppShowcaseSection } from './RealAppShowcaseSection';
import { GraphViewAccordionShowcase } from './GraphViewAccordionShowcase';
import { RoadmapCapabilitiesSection } from './RoadmapCapabilitiesSection';
import { ApiDocumentationModal, ApiDocsSectionId } from './ApiDocumentationModal';
import { type HomeGuideId } from './HomescreenAnnotationGuides';
import {
  ComicHighlightText,
  ComicInlineCallout,
  ComicNotepadCard,
  SketchyCircleHighlight,
} from './ComicGuideAnnotation';
import { CookieConsentBanner } from './CookieConsentBanner';
import { COMPANY_DETAILS } from '../lib/companyInfo';
import {
  DEFAULT_SITE_CONSENT,
  readStoredSiteConsent,
  type SiteConsentState,
} from '../lib/analytics';
import { LIVE_PUBLISHING_ENABLED } from '../utils/featureFlags';
import { usePublicApiCatalog } from '../hooks/usePublicApiCatalog';
import heroDiagonalAuroraBg from '../assets/images/hero_diagonal_aurora_bg_1795024639081.jpg';

interface PublicLandingPageProps {
  onGetStarted: (mode: 'login' | 'signup', tierHint?: 'free' | 'pro' | 'team') => void;
  onGuest: () => void;
  onExploreLive?: () => void;
  onNavigatePath?: (path: string) => void;
}

type ShowcaseStage = 'markdown' | 'graph' | 'publish';

interface GraphNodeItem {
  id: string;
  label: string;
  x: number;
  y: number;
  summary: string;
  connections: string[];
}

const CIRCULAR_WORDS = ['Knowledge', 'Charts', 'MindMap', 'Questions'] as const;

const EASE_OUT_EXPO: [number, number, number, number] = [0.16, 1, 0.3, 1];

const GRAPH_NODES: GraphNodeItem[] = [
  {
    id: 'core',
    label: '[[First Principles]]',
    x: 210,
    y: 112,
    summary: 'Foundational axioms synthesized from AI dialogue into permanent, editable Markdown.',
    connections: ['[[Cognitive Architecture]]', '[[Formal Verification]]', '[[Published Garden]]'],
  },
  {
    id: 'cog',
    label: '[[Cognitive Architecture]]',
    x: 82,
    y: 52,
    summary: 'Linked essays on memory, spatial organization, and persistent note-taking.',
    connections: ['[[First Principles]]', '[[Markdown Vault]]'],
  },
  {
    id: 'math',
    label: '[[Formal Verification]]',
    x: 345,
    y: 56,
    summary: 'KaTeX derivations paired with live Python and C++ verification blocks.',
    connections: ['[[First Principles]]', '[[Published Garden]]'],
  },
  {
    id: 'vault',
    label: '[[Markdown Vault]]',
    x: 92,
    y: 176,
    summary: 'Open-format local-first files synced via Supabase PostgreSQL with Row-Level Security.',
    connections: ['[[Cognitive Architecture]]', '[[First Principles]]'],
  },
  {
    id: 'pub',
    label: '[[Published Garden]]',
    x: 332,
    y: 174,
    summary: 'Instant web publishing with clean typography, custom themes, and zero configuration.',
    connections: ['[[First Principles]]', '[[Formal Verification]]'],
  },
];

const PHILOSOPHY_CARDS = [
  {
    title: 'Zero-Friction Synthesis',
    body: 'Turn raw technical dialogues, papers, and equations into structured Markdown blocks without manual copy-paste reformatting.',
    icon: Sparkles,
    accentClass: 'bg-sky-500/15 border-sky-400/30 text-sky-300',
  },
  {
    title: 'Your Vault, Your Keys',
    body: 'PostgreSQL Row-Level Security keeps every cloud document scoped strictly to your authenticated user ID or Team policy.',
    icon: Shield,
    accentClass: 'bg-emerald-500/15 border-emerald-400/30 text-emerald-300',
  },
  {
    title: 'Local-First Open Files',
    body: 'Sync straight to your own local folder as plain .md files with YAML frontmatter—readable in VS Code, Obsidian, or Git.',
    icon: FolderOpen,
    accentClass: 'bg-amber-500/15 border-amber-400/30 text-amber-300',
  },
  {
    title: 'Living Knowledge Graph',
    body: 'Connect [[wikilinks]], KaTeX proofs, and live Python or C++ code blocks into an interactive, searchable engineering graph.',
    icon: GitFork,
    accentClass: 'bg-violet-500/15 border-violet-400/30 text-violet-300',
  },
] as const;

const VERIFIED_REVIEWS = [
  {
    quote:
      'Before JottingLabs, my damped-control derivations lived across messy Jupyter tabs and static PDFs. Now I keep plain Markdown vaults in Git and verify equations inline with Python + KaTeX.',
    name: 'Dr. Rohan Kulkarni',
    role: 'Controls & Embedded Systems Researcher, Bengaluru',
  },
  {
    quote:
      'Being able to inspect every [[wikilink]] in a clean knowledge graph while exporting lecture handouts as print-ready PDFs saved our department 6+ hours of manual formatting each week.',
    name: 'Meera Krishnan',
    role: 'Curriculum Lead, Applied Mathematics Studio',
  },
  {
    quote:
      'Zero lock-in was non-negotiable for our studio. Local folder sync means we own every .md file on disk, and Team RBAC makes peer documentation reviews fast and auditable.',
    name: 'Siddharth Nair',
    role: 'Principal Systems Architect, FinGrid Labs',
  },
] as const;

const PROVABLE_CLAIMS = [
  { metric: 'Open .md Files', detail: '100% standard Markdown + YAML frontmatter readable in any editor' },
  { metric: '6 Languages', detail: 'Sandboxed server execution for Python, C, C++, Rust, Verilog & SQL' },
  { metric: 'Row-Level Security', detail: 'PostgreSQL RLS scoped strictly per authenticated user ID' },
  { metric: '0 Exit Lock-In', detail: 'Instant ZIP, Markdown, PDF, DOCX & JSON exports anytime' },
] as const;

export const PublicLandingPage: React.FC<PublicLandingPageProps> = ({
  onGuest,
  onGetStarted,
  onExploreLive,
  onNavigatePath,
}) => {
  const { isLight } = useAppTheme();
  const [showcaseStage, setShowcaseStage] = useState<ShowcaseStage>('markdown');
  const [activeCodeLang, setActiveCodeLang] = useState<'python' | 'latex'>('python');
  const [selectedNodeId, setSelectedNodeId] = useState<string>('core');
  const [publishTheme, setPublishTheme] = useState<'obsidian' | 'paper'>('obsidian');
  const [isScrolled, setIsScrolled] = useState(false);
  const [showMobileStickyCta, setShowMobileStickyCta] = useState(false);

  // Legal Documentation & Cookie / Site Settings state
  const [legalDocOpen, setLegalDocOpen] = useState(false);
  const [legalDocId, setLegalDocId] = useState<LegalDocumentId>('privacy-policy');
  const [siteSettingsOpen, setSiteSettingsOpen] = useState(false);
  const [siteSettings, setSiteSettings] = useState<SiteConsentState>(() => ({
    ...DEFAULT_SITE_CONSENT,
    ...readStoredSiteConsent().settings,
  }));
  const [apiDocsOpen, setApiDocsOpen] = useState(false);
  const [apiDocsSection, setApiDocsSection] = useState<ApiDocsSectionId>('canvas-gallery');
  const [apiDocsSandboxWidget, setApiDocsSandboxWidget] = useState<'canvas' | 'latex' | 'code' | 'table' | 'callout' | 'diagram' | 'mindmap'>('canvas');

  const { catalog: apiCatalog, streamState: apiStreamState, eventSeq: apiEventSeq } =
    usePublicApiCatalog();

  const openApiDocs = (
    section: ApiDocsSectionId = 'canvas-gallery',
    sandboxWidget?: 'canvas' | 'latex' | 'code' | 'table' | 'callout' | 'diagram' | 'mindmap'
  ) => {
    if (sandboxWidget) {
      setApiDocsSandboxWidget(sandboxWidget);
    }
    setApiDocsSection(section);
    setApiDocsOpen(true);
  };

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('auth') === 'login') {
      params.delete('auth');
      const next = params.toString();
      window.history.replaceState({}, '', `${window.location.pathname}${next ? `?${next}` : ''}`);
      onGetStarted('login');
    }
  }, [onGetStarted]);

  const heroSectionRef = useRef<HTMLElement | null>(null);
  const heroWordRef = useRef<HTMLSpanElement | null>(null);
  const heroCtaRowRef = useRef<HTMLDivElement | null>(null);
  const heroCtaBtnRef = useRef<HTMLButtonElement | null>(null);
  const heroIntroParaRef = useRef<HTMLParagraphElement | null>(null);
  const showcaseCardRef = useRef<HTMLDivElement | null>(null);
  const liveBadgeRef = useRef<HTMLDivElement | null>(null);
  const graphStageTabRef = useRef<HTMLButtonElement | null>(null);
  const [hoveredHomeGuide, setHoveredHomeGuide] = useState<HomeGuideId | null>(null);

  useEffect(() => {
    const handleScroll = () => {
      setIsScrolled(window.scrollY > 24);
      setShowMobileStickyCta(window.scrollY > 420);
    };
    handleScroll();
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  const openLegalDoc = (docId: LegalDocumentId) => {
    setLegalDocId(docId);
    setLegalDocOpen(true);
  };

  const navigateOrOpenLegal = (path: string, fallbackDocId: LegalDocumentId) => {
    if (onNavigatePath) {
      onNavigatePath(path);
    } else {
      openLegalDoc(fallbackDocId);
    }
  };

  const handleShowcasePointerMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (siteSettings.reducedMotion || !showcaseCardRef.current) return;
    const rect = showcaseCardRef.current.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    showcaseCardRef.current.style.setProperty('--spot-x', `${x}px`);
    showcaseCardRef.current.style.setProperty('--spot-y', `${y}px`);
  };

  const selectedNode = GRAPH_NODES.find((n) => n.id === selectedNodeId) || GRAPH_NODES[0];
  const rm = siteSettings.reducedMotion;

  const handleTriggerHomeGuide = (guideId: HomeGuideId) => {
    if (guideId === 'cta') {
      onGetStarted('signup', 'free');
      return;
    }
    if (guideId === 'hero-word') {
      setShowcaseStage('graph');
      showcaseCardRef.current?.scrollIntoView({
        behavior: rm ? 'auto' : 'smooth',
        block: 'nearest',
      });
      return;
    }
    if (guideId === 'live-canvas' || guideId === 'graph-stage') {
      setShowcaseStage((prev) =>
        prev === 'markdown' ? 'graph' : prev === 'graph' ? 'publish' : 'markdown'
      );
      if (guideId === 'live-canvas') {
        showcaseCardRef.current?.scrollIntoView({
          behavior: rm ? 'auto' : 'smooth',
          block: 'nearest',
        });
      }
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#030714] text-slate-900 dark:text-slate-100 font-sans selection:bg-sky-500/80 selection:text-white relative overflow-x-hidden transition-colors duration-200">
      {/* GPU-Friendly Bluish Atmospheric Backdrop (pure feathered radial gradients — zero heavy blur filter jank) */}
      <div className="hidden md:block fixed inset-0 pointer-events-none z-0 overflow-hidden contain-strict" aria-hidden="true">
        {/* Soft Blue-Tinted Hero Aurora Texture (Dark Mode only so Light Mode remains bright & crisp) */}
        {!isLight && (
          <div className="absolute -inset-x-10 -top-16 h-[860px] transform-gpu">
            <img
              src={heroDiagonalAuroraBg}
              alt=""
              referrerPolicy="no-referrer"
              className={`w-full h-full object-cover object-center blur-xl opacity-40 saturate-125 ${
                rm ? '' : 'aurora-bg-image-drift'
              }`}
            />
          </div>
        )}

        {/* Deep Sapphire Upper-Left Soft Cloud */}
        <div className="absolute -top-56 -left-48 w-[880px] h-[880px] transform-gpu">
          <div
            className={`w-full h-full rounded-full ${rm ? '' : 'glass-orb-a'}`}
            style={{
              background: isLight
                ? 'radial-gradient(circle at 50% 50%, rgba(56, 189, 248, 0.22) 0%, rgba(59, 130, 246, 0.1) 38%, transparent 72%)'
                : 'radial-gradient(circle at 50% 50%, rgba(37, 99, 235, 0.36) 0%, rgba(56, 189, 248, 0.16) 35%, rgba(30, 58, 138, 0.06) 58%, transparent 72%)',
            }}
          />
        </div>

        {/* Glacial Sky Upper-Right Soft Cloud */}
        <div className="absolute top-[8%] -right-52 w-[900px] h-[820px] transform-gpu">
          <div
            className={`w-full h-full rounded-full ${rm ? '' : 'glass-orb-b'}`}
            style={{
              background: isLight
                ? 'radial-gradient(circle at 50% 50%, rgba(14, 165, 233, 0.18) 0%, rgba(99, 102, 241, 0.08) 40%, transparent 74%)'
                : 'radial-gradient(circle at 50% 50%, rgba(14, 165, 233, 0.28) 0%, rgba(59, 130, 246, 0.15) 36%, rgba(29, 78, 216, 0.05) 60%, transparent 74%)',
            }}
          />
        </div>

        {/* Mid-Page Cobalt Ambient Cloud */}
        <div className="absolute top-[46%] left-[8%] w-[960px] h-[700px] transform-gpu">
          <div
            className={`w-full h-full rounded-full ${rm ? '' : 'glass-orb-c'}`}
            style={{
              background: isLight
                ? 'radial-gradient(ellipse 60% 52% at 50% 50%, rgba(59, 130, 246, 0.12) 0%, rgba(99, 102, 241, 0.07) 40%, transparent 76%)'
                : 'radial-gradient(ellipse 60% 52% at 50% 50%, rgba(59, 130, 246, 0.22) 0%, rgba(99, 102, 241, 0.12) 38%, rgba(14, 165, 233, 0.04) 62%, transparent 76%)',
            }}
          />
        </div>

        {/* Lower-Right Deep Ocean Blue Glow */}
        <div className="absolute -bottom-56 right-0 w-[860px] h-[720px] transform-gpu">
          <div
            className={`w-full h-full rounded-full ${rm ? '' : 'glass-orb-d'}`}
            style={{
              background: isLight
                ? 'radial-gradient(circle at 50% 50%, rgba(56, 189, 248, 0.16) 0%, rgba(59, 130, 246, 0.08) 42%, transparent 72%)'
                : 'radial-gradient(circle at 50% 50%, rgba(29, 78, 216, 0.28) 0%, rgba(56, 189, 248, 0.12) 40%, transparent 72%)',
            }}
          />
        </div>

        {/* Atmospheric Depth Veil */}
        <div
          className="absolute inset-0"
          style={{
            background: isLight
              ? 'linear-gradient(180deg, rgba(248, 250, 252, 0.25) 0%, rgba(248, 250, 252, 0.55) 52%, rgba(248, 250, 252, 0.85) 100%)'
              : 'linear-gradient(180deg, rgba(3, 8, 20, 0.24) 0%, rgba(3, 8, 20, 0.45) 48%, rgba(2, 6, 16, 0.72) 100%)',
          }}
        />
      </div>

      {/* Accessibility Skip Link */}
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[120] focus:px-4 focus:py-2 focus:rounded-lg focus:bg-slate-900 focus:text-white focus:text-xs focus:font-semibold"
      >
        Skip to main content
      </a>

      {/* Fixed Editorial Top Navigation Bar with Mega-Menu Dropdowns */}
      <LandingNavbar
        isScrolled={isScrolled}
        reducedMotion={rm}
        onGetStarted={onGetStarted}
        onExploreLive={LIVE_PUBLISHING_ENABLED ? onExploreLive : undefined}
        onOpenApiDocs={openApiDocs}
        onOpenLegalDoc={openLegalDoc}
        onNavigatePath={onNavigatePath}
      />

      <div id="top" className="sr-only" aria-hidden="true" />
      <main id="main-content" tabIndex={-1} className="relative z-10 pt-[calc(60px+env(safe-area-inset-top))]">
        {/* Hero Section */}
        <section
          ref={heroSectionRef}
          className="relative max-w-[1140px] mx-auto px-4 sm:px-10 lg:px-12 pt-6 md:pt-10 pb-10 md:pb-16 lg:pt-14 lg:pb-24"
        >
          <motion.div
            initial={rm ? false : { opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, ease: EASE_OUT_EXPO }}
            className="mb-7"
          >
            <a
              href="#philosophy"
              data-keep-light-pill="true"
              className="inline-flex items-center gap-2 rounded-full bg-white border border-slate-200/90 dark:border-transparent dark:bg-white/95 backdrop-blur-md px-3.5 py-1.5 text-xs font-medium text-slate-950 shadow-[0_6px_22px_rgba(15,23,42,0.08)] dark:shadow-[0_8px_32px_rgba(56,189,248,0.24)] hover:bg-slate-50 dark:hover:bg-white transition-all whitespace-nowrap"
            >
              <span className="font-semibold text-slate-950">UNISON Workspace is live.</span>
              <span className="inline-flex items-center gap-0.5 text-slate-600">
                <span>Explore Architecture</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </span>
            </a>
          </motion.div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start">
            <motion.div
              initial={rm ? false : { opacity: 0, y: 18 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.55, delay: 0.06, ease: EASE_OUT_EXPO }}
              className="min-w-0 lg:col-span-7 space-y-5 md:space-y-7"
            >
              <h1
                className="font-semibold tracking-tight text-slate-950 dark:text-white leading-[1.12]"
                style={{
                  fontSize: 'clamp(min(2.45rem, 10vw), 4.9vw, 4.3rem)',
                  textWrap: 'balance',
                }}
                aria-label="Turn AI Responses into Living Knowledge"
              >
                <span className="block">Turn AI Responses</span>
                <span className="flex flex-wrap items-baseline gap-x-[0.28em]">
                  <span>into Living</span>
                  <span
                    ref={heroWordRef}
                    className={`bg-gradient-to-r bg-clip-text text-transparent ${
                      isLight
                        ? 'from-slate-950 via-sky-700 to-blue-600'
                        : 'from-white via-sky-200 to-blue-300'
                    }`}
                  >
                    Knowledge
                  </span>
                </span>
              </h1>

              <div ref={heroCtaRowRef} className="flex flex-wrap items-center gap-3 max-sm:[&>button]:w-full max-sm:[&>button]:justify-center max-sm:[&>button]:px-2 max-sm:[&>button]:whitespace-normal">
                <motion.button
                  ref={heroCtaBtnRef}
                  type="button"
                  whileHover={rm ? undefined : { y: -2, scale: 1.01 }}
                  whileTap={rm ? undefined : { scale: 0.98 }}
                  onClick={onGuest}
                  data-keep-light-btn="true"
                  className="min-h-[46px] px-6 py-2.5 bg-slate-900 dark:bg-white hover:bg-slate-800 dark:hover:bg-sky-50 text-white dark:text-slate-950 text-sm font-semibold rounded-full inline-flex items-center gap-2 transition-all shadow-[0_12px_30px_rgba(15,23,42,0.18)] dark:shadow-[0_12px_34px_rgba(56,189,248,0.28)] whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <FolderOpen className="w-4 h-4" />
                  <span>Open local workspace · No signup</span>
                  <ArrowRight className="w-4 h-4" />
                </motion.button>
                <button
                  type="button"
                  onClick={() => onGetStarted('login')}
                  className="min-h-[46px] px-5 py-2.5 bg-white dark:bg-sky-400/[0.12] hover:bg-slate-100 dark:hover:bg-sky-400/[0.2] border border-slate-200 dark:border-sky-200/30 hover:border-slate-300 dark:hover:border-sky-200/50 text-slate-800 dark:text-white text-sm font-medium rounded-full inline-flex items-center gap-2 transition-colors backdrop-blur-xl shadow-xs dark:shadow-[inset_0_1px_0_rgba(186,230,253,0.22)] whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <span>Sign In to Workspace</span>
                </button>
                <a href="/labs" className="inline-flex items-center min-h-11 text-sm underline underline-offset-4">Open JottingLabs</a>
                <a href="/tools/markdown" className="inline-flex items-center min-h-11 text-sm underline underline-offset-4">Free tools</a>
                <p className="w-full text-xs opacity-75">Guest notes stay in this browser. Export a backup before clearing site data.</p>
                {/* UNDER PRODUCTION (HIDDEN): Explore Live CTA gated by LIVE_PUBLISHING_ENABLED */}
                {LIVE_PUBLISHING_ENABLED && onExploreLive && (
                  <button
                    type="button"
                    onClick={onExploreLive}
                    className="min-h-[46px] px-4 py-2.5 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/10 rounded-full text-sm font-medium inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Globe className="w-4 h-4" />
                    <span>Explore Live</span>
                  </button>
                )}
              </div>
            </motion.div>

            <motion.div
              initial={rm ? false : { opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6, delay: 0.14, ease: EASE_OUT_EXPO }}
              className="lg:col-span-5 lg:pt-2"
            >
              <p
                ref={heroIntroParaRef}
                className="text-base sm:text-[17px] text-slate-600 dark:text-sky-100/80 leading-relaxed max-w-md lg:ml-auto"
              >
                People admire the clarity of AI synthesis, yet standard chat threads lock ideas behind uneditable walls. JottingLabs by UNISON streams intelligence straight into open Markdown, charts, mind maps, and interactive questions you own.
              </p>
            </motion.div>
          </div>

          {/* Split Showcase Comparison Frame with Subtle Interactive Spotlight */}
          <motion.div
            id="canvas"
            ref={showcaseCardRef}
            onMouseMove={handleShowcasePointerMove}
            initial={rm ? false : { opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.12, ease: EASE_OUT_EXPO }}
            className={`mt-16 lg:mt-20 scroll-mt-24 relative rounded-[28px] bg-white dark:bg-black border transition-shadow duration-200 overflow-hidden group ${
              hoveredHomeGuide === 'live-canvas'
                ? 'border-sky-400/60 dark:border-sky-300/55 shadow-[0_20px_60px_rgba(56,189,248,0.18)] dark:shadow-[0_24px_70px_rgba(56,189,248,0.22)]'
                : 'border-slate-200 dark:border-white/[0.12] shadow-[0_20px_60px_rgba(15,23,42,0.08)] dark:shadow-[0_24px_64px_rgba(0,0,0,0.82)]'
            }`}
          >
            {/* Interactive Pointer-Tracking Specular Highlight */}
            {!rm && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 opacity-0 group-hover:opacity-100 transition-opacity duration-300 z-10"
                style={{
                  background:
                    'radial-gradient(480px circle at var(--spot-x, 50%) var(--spot-y, 35%), rgba(56, 189, 248, 0.08), transparent 60%)',
                }}
              />
            )}

            {/* Top Specular Rim */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-10 top-0 h-px bg-gradient-to-r from-transparent via-sky-400/40 dark:via-sky-300/35 to-transparent z-20"
            />

            <div className="relative z-10 grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-slate-200 dark:divide-white/[0.1]">
              {/* LEFT PANEL: Standard Ephemeral AI Chat */}
              <div className="relative px-6 sm:px-10 pt-0 pb-8 flex flex-col justify-between bg-slate-50/70 dark:bg-black">
                <div className="flex items-center justify-center mb-8">
                  <div className="px-4 py-1.5 rounded-b-xl bg-white dark:bg-[#0b0d12] border-x border-b border-slate-200 dark:border-white/[0.12] text-xs font-medium text-slate-600 dark:text-slate-300 tracking-wide">
                    Standard AI Chat
                  </div>
                </div>

                <div className="space-y-5 flex-1">
                  <h2 className="text-lg sm:text-xl font-semibold text-slate-900 dark:text-white">
                    Harmonic Systems &amp; Research Synthesis
                  </h2>
                  <p className="text-sm text-slate-600 dark:text-slate-300/85 leading-relaxed">
                    Across second-order damped systems, characteristic roots determine transient decay and oscillation frequency. Inside conventional AI chat threads, insights stay trapped in frozen prose:
                  </p>

                  <div className="rounded-xl border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#08090d] p-4 font-mono text-xs text-slate-600 dark:text-slate-400 space-y-1.5">
                    <div>x(t) = A * exp(-zeta * omega_n * t) * cos(omega_d * t)</div>
                    <div># Static output — uneditable, unlinked, no interactive graph</div>
                  </div>

                  <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                    Insights require manual cleanup to rescue, remain isolated from your connected notes, and cannot execute code or publish directly as a living document.
                  </p>
                </div>

                {/* Bottom Interactive Showcase Mode Bar */}
                <div className="mt-7 pt-5 border-t border-slate-200 dark:border-white/[0.09] flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                    JottingLabs workspace preview
                  </span>
                  <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-200/75 dark:bg-[#090b10] border border-slate-200 dark:border-white/[0.12]">
                    {(
                      [
                        { id: 'markdown', label: 'Direct Canvas' },
                        { id: 'graph', label: '[[Links]] & Graph' },
                        { id: 'publish', label: 'Publish' },
                      ] as const
                    ).map((tab) => {
                      const active = showcaseStage === tab.id;
                      const isStageHighlight =
                        hoveredHomeGuide === 'graph-stage' && tab.id === 'graph';
                      return (
                        <button
                          key={tab.id}
                          ref={tab.id === 'graph' ? graphStageTabRef : undefined}
                          type="button"
                          onClick={() => setShowcaseStage(tab.id)}
                          data-keep-light-btn={active ? 'true' : undefined}
                          className={`relative px-2.5 py-1 rounded-lg text-[11px] font-medium transition-all cursor-pointer whitespace-nowrap ${
                            active
                              ? 'text-white dark:text-slate-950 font-semibold'
                              : 'text-slate-600 dark:text-slate-400 hover:text-slate-950 dark:hover:text-white'
                          } ${
                            isStageHighlight
                              ? 'ring-2 ring-sky-500/75 dark:ring-sky-300/80'
                              : ''
                          }`}
                        >
                          {active && (
                            <motion.span
                              layoutId="showcaseStageIndicator"
                              transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                              className="absolute inset-0 rounded-lg bg-slate-900 dark:bg-white"
                            />
                          )}
                          <span className="relative z-10">{tab.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* RIGHT PANEL: JottingLabs by UNISON */}
              <div className="relative px-6 sm:px-10 pt-0 pb-8 flex flex-col justify-between bg-[#050507]">
                <div className="flex items-center justify-center mb-8">
                  <div
                    ref={liveBadgeRef}
                    className={`px-4 py-1.5 rounded-b-xl bg-[#0c1424] border-x border-b text-xs font-medium text-white tracking-wide transition-colors ${
                      hoveredHomeGuide === 'live-canvas'
                        ? 'border-sky-300/80 shadow-[0_6px_20px_rgba(56,189,248,0.28)]'
                        : 'border-sky-400/30'
                    }`}
                  >
                    JottingLabs by UNISON
                  </div>
                </div>

                <div className="space-y-5 flex-1">
                  <div>
                    <h2 className="text-lg sm:text-xl font-semibold text-white">
                      Harmonic Systems &amp; Research Synthesis
                    </h2>
                    <p className="text-xs text-slate-400 mt-1">
                      AI response materialized straight into open-format Markdown ·{' '}
                      <span className="font-mono text-sky-300">[[Control Theory]]</span>
                    </p>
                  </div>

                  {/* 3 Solid Dark Metric/Status Tiles */}
                  <div className="grid grid-cols-3 gap-3">
                    <motion.div
                      whileHover={rm ? undefined : { y: -2 }}
                      transition={{ duration: 0.16 }}
                      className="rounded-xl border border-white/[0.11] bg-[#0a0c10] p-3.5 space-y-2.5"
                    >
                      <div className="w-7 h-7 rounded-lg bg-[#0d192b] border border-sky-400/25 flex items-center justify-center text-sky-300">
                        <ArrowUpRight className="w-3.5 h-3.5" />
                      </div>
                      <div>
                        <div className="text-sm font-semibold text-white">Open .md</div>
                        <div className="text-[11px] text-slate-400">Live editable</div>
                      </div>
                    </motion.div>

                    <motion.div
                      whileHover={rm ? undefined : { y: -2 }}
                      transition={{ duration: 0.16 }}
                      className="rounded-xl border border-white/[0.11] bg-[#0a0c10] p-3.5 space-y-2.5"
                    >
                      <div className="w-7 h-7 rounded-lg bg-[#0d172e] border border-blue-400/25 flex items-center justify-center text-blue-300">
                        <Link2 className="w-3.5 h-3.5" />
                      </div>
                      <div>
                        <div className="text-sm font-semibold text-white font-mono">[[14 Links]]</div>
                        <div className="text-[11px] text-slate-400">Graph synced</div>
                      </div>
                    </motion.div>

                    <motion.div
                      whileHover={rm ? undefined : { y: -2 }}
                      transition={{ duration: 0.16 }}
                      className="rounded-xl border border-white/[0.11] bg-[#0a0c10] p-3.5 space-y-2.5"
                    >
                      <div className="w-7 h-7 rounded-lg bg-[#0b1b26] border border-cyan-400/25 flex items-center justify-center text-cyan-300">
                        <Globe className="w-3.5 h-3.5" />
                      </div>
                      <div>
                        <div className="text-sm font-semibold text-white">1-Click Web</div>
                        <div className="text-[11px] text-slate-400">Instant share</div>
                      </div>
                    </motion.div>
                  </div>

                  <AnimatePresence mode="wait">
                    {showcaseStage === 'markdown' && (
                      <motion.div
                        key="stage-markdown"
                        initial={rm ? false : { opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={rm ? undefined : { opacity: 0, y: -6 }}
                        transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
                        className="rounded-xl border border-white/[0.11] bg-[#0a0c10] p-4 space-y-3"
                      >
                        <div className="flex items-center justify-between gap-2 border-b border-sky-200/[0.1] pb-2.5">
                          <span className="flex items-center gap-1.5 text-xs font-mono text-sky-100/90">
                            <Terminal className="w-3.5 h-3.5 text-sky-400" />
                            <span>
                              {activeCodeLang === 'python' ? 'damped_oscillator.py' : 'harmonic_notes.md'}
                            </span>
                          </span>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setActiveCodeLang('python')}
                              className={`px-2 py-0.5 rounded-md text-[11px] font-medium cursor-pointer transition-colors ${
                                activeCodeLang === 'python'
                                  ? 'bg-sky-500 text-slate-950 font-semibold'
                                  : 'bg-sky-200/[0.06] text-sky-100/70 hover:text-white'
                              }`}
                            >
                              Runnable Code
                            </button>
                            <button
                              type="button"
                              onClick={() => setActiveCodeLang('latex')}
                              className={`px-2 py-0.5 rounded-md text-[11px] font-medium cursor-pointer transition-colors ${
                                activeCodeLang === 'latex'
                                  ? 'bg-sky-500 text-slate-950 font-semibold'
                                  : 'bg-sky-200/[0.06] text-sky-100/70 hover:text-white'
                              }`}
                            >
                              Markdown + LaTeX
                            </button>
                          </div>
                        </div>

                        <AnimatePresence mode="wait">
                          {activeCodeLang === 'python' ? (
                            <motion.div
                              key="code-py"
                              initial={rm ? false : { opacity: 0, y: 6 }}
                              animate={{ opacity: 1, y: 0 }}
                              exit={rm ? undefined : { opacity: 0, y: -6 }}
                              transition={{ duration: 0.18 }}
                              className="font-mono text-xs space-y-2"
                            >
                              <pre className="text-sky-50/90 overflow-x-auto leading-relaxed">
{`import math
omega_n, zeta = 12.5, 0.18
omega_d = omega_n * math.sqrt(1 - zeta**2)
print(f"Damped frequency: {omega_d:.3f} rad/s")`}
                              </pre>
                              <div className="pt-2 border-t border-sky-200/[0.1] flex items-center justify-between text-emerald-300">
                                <span>Damped frequency: 12.296 rad/s</span>
                                <span className="text-[11px] text-emerald-400/80 tabular-nums">Executed · 24ms</span>
                              </div>
                            </motion.div>
                          ) : (
                            <motion.div
                              key="code-latex"
                              initial={rm ? false : { opacity: 0, y: 6 }}
                              animate={{ opacity: 1, y: 0 }}
                              exit={rm ? undefined : { opacity: 0, y: -6 }}
                              transition={{ duration: 0.18 }}
                              className="space-y-2.5 text-xs"
                            >
                              <div className="font-mono text-sky-200/70">## Underdamped Response</div>
                              <div className="p-2.5 rounded-lg bg-sky-400/[0.06] border border-sky-200/[0.14] font-mono text-sky-200">
                                {'$$x(t) = A e^{-\\zeta \\omega_n t} \\cos(\\omega_d t + \\phi)$$'}
                              </div>
                              <div className="text-sky-100/80">
                                Connected to{' '}
                                <span className="text-sky-300 font-mono">[[Laplace Transforms]]</span> and{' '}
                                <span className="text-sky-300 font-mono">[[Signal Stability]]</span>.
                              </div>
                            </motion.div>
                          )}
                        </AnimatePresence>
                      </motion.div>
                    )}

                    {showcaseStage === 'graph' && (
                      <motion.div
                        key="stage-graph"
                        initial={rm ? false : { opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={rm ? undefined : { opacity: 0, y: -6 }}
                        transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
                        className="rounded-xl border border-white/[0.11] bg-[#0a0c10] p-4 space-y-3"
                      >
                        <div className="flex items-center justify-between text-xs text-sky-100/70">
                          <span>Click any node to inspect bidirectional connections</span>
                          <span className="font-mono text-sky-300">{selectedNode.label}</span>
                        </div>
                        <svg viewBox="0 0 430 205" className="w-full h-40">
                          <line x1="210" y1="112" x2="82" y2="52" stroke={isLight ? 'rgba(2,132,199,0.55)' : 'rgba(56,189,248,0.55)'} strokeWidth="1.5" className={rm ? '' : 'graph-link-animated'} />
                          <line x1="210" y1="112" x2="345" y2="56" stroke={isLight ? 'rgba(2,132,199,0.55)' : 'rgba(56,189,248,0.55)'} strokeWidth="1.5" className={rm ? '' : 'graph-link-animated'} />
                          <line x1="210" y1="112" x2="92" y2="176" stroke={isLight ? 'rgba(37,99,235,0.55)' : 'rgba(96,165,250,0.55)'} strokeWidth="1.5" className={rm ? '' : 'graph-link-animated'} />
                          <line x1="210" y1="112" x2="332" y2="174" stroke={isLight ? 'rgba(37,99,235,0.55)' : 'rgba(96,165,250,0.55)'} strokeWidth="1.5" className={rm ? '' : 'graph-link-animated'} />
                          <line x1="82" y1="52" x2="92" y2="176" stroke={isLight ? 'rgba(100,116,139,0.32)' : 'rgba(148,163,184,0.24)'} strokeWidth="1" />
                          <line x1="345" y1="56" x2="332" y2="174" stroke={isLight ? 'rgba(100,116,139,0.32)' : 'rgba(148,163,184,0.24)'} strokeWidth="1" />
                          {GRAPH_NODES.map((node) => {
                            const isSelected = node.id === selectedNodeId;
                            return (
                              <g
                                key={node.id}
                                onClick={() => setSelectedNodeId(node.id)}
                                className="cursor-pointer"
                              >
                                {isSelected && !rm && (
                                  <motion.circle
                                    cx={node.x}
                                    cy={node.y}
                                    r={20}
                                    fill="none"
                                    stroke={isLight ? 'rgba(2,132,199,0.45)' : 'rgba(56,189,248,0.45)'}
                                    strokeWidth="1.5"
                                    initial={{ scale: 0.75, opacity: 0.9 }}
                                    animate={{ scale: [0.85, 1.18, 0.85], opacity: [0.75, 0.15, 0.75] }}
                                    transition={{ duration: 2.2, repeat: Infinity, ease: 'easeInOut' }}
                                  />
                                )}
                                <circle
                                  cx={node.x}
                                  cy={node.y}
                                  r={isSelected ? 14 : 10}
                                  fill={isSelected ? '#0284c7' : isLight ? '#e0f2fe' : '#0f2140'}
                                  stroke={isSelected ? (isLight ? '#0369a1' : '#bae6fd') : isLight ? '#0284c7' : '#38bdf8'}
                                  strokeOpacity={isSelected ? 1 : isLight ? 0.75 : 0.45}
                                  strokeWidth="1.8"
                                />
                                <text
                                  x={node.x}
                                  y={node.y + 24}
                                  textAnchor="middle"
                                  fill={
                                    isLight
                                      ? isSelected
                                        ? '#0f172a'
                                        : '#334155'
                                      : isSelected
                                      ? '#ffffff'
                                      : '#bae6fd'
                                  }
                                  fillOpacity={isSelected ? 1 : isLight ? 0.9 : 0.72}
                                  fontSize="9.5"
                                  fontFamily="JetBrains Mono, monospace"
                                >
                                  {node.label}
                                </text>
                              </g>
                            );
                          })}
                        </svg>
                        <p className="text-xs text-sky-100/80 leading-relaxed border-t border-sky-200/[0.1] pt-2">
                          {selectedNode.summary}
                        </p>
                      </motion.div>
                    )}

                    {showcaseStage === 'publish' && (
                      <motion.div
                        key="stage-publish"
                        initial={rm ? false : { opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={rm ? undefined : { opacity: 0, y: -6 }}
                        transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
                        className="rounded-xl border border-white/[0.11] bg-[#0a0c10] p-4 space-y-3"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-[11px] text-sky-200/70">
                            jottinglabs.app/read/systems-notes
                          </span>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setPublishTheme('obsidian')}
                              className={`px-2 py-0.5 rounded-md text-[11px] font-medium cursor-pointer border transition-colors ${
                                publishTheme === 'obsidian'
                                  ? 'bg-sky-500 border-sky-400 text-slate-950 font-semibold'
                                  : 'bg-sky-200/[0.06] border-sky-200/15 text-sky-100/80'
                              }`}
                            >
                              Dark
                            </button>
                            <button
                              type="button"
                              onClick={() => setPublishTheme('paper')}
                              className={`px-2 py-0.5 rounded-md text-[11px] font-medium cursor-pointer border transition-colors ${
                                publishTheme === 'paper'
                                  ? 'bg-white border-white text-slate-950 font-semibold'
                                  : 'bg-sky-200/[0.06] border-sky-200/15 text-sky-100/80'
                              }`}
                            >
                              Paper
                            </button>
                          </div>
                        </div>
                        <div
                          className={`rounded-lg border p-3.5 space-y-1.5 transition-colors duration-200 ${
                            publishTheme === 'paper'
                              ? 'bg-[#f8fafc] border-slate-200 text-slate-900'
                              : 'bg-[#050608] border-white/[0.1] text-slate-100'
                          }`}
                        >
                          <div className="text-sm font-semibold">Distributed Consensus Notes</div>
                          <p
                            className={`text-xs leading-relaxed ${
                              publishTheme === 'paper' ? 'text-slate-600' : 'text-sky-100/80'
                            }`}
                          >
                            Published directly from editable Markdown with interactive links to{' '}
                            <span className="text-sky-400 font-medium">[[Raft Leader Election]]</span> and fast mobile reading.
                          </p>
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              </div>
            </div>
          </motion.div>
        </section>

        {/* Real High-DPI App Screenshots & Interactive Workspace Tour */}
        <RealAppShowcaseSection
          reducedMotion={rm}
          onGetStarted={(mode) => onGetStarted(mode)}
          onTryWidget={(widget) => openApiDocs('canvas-sandbox', widget)}
        />

        {/* Philosophy & Market Approach Section on Translucent Bluish Glass Layer */}
        <section id="philosophy" className="relative scroll-mt-16 py-16 lg:py-24 border-t border-sky-200/[0.1]">
          <div className="relative z-10 max-w-[1140px] mx-auto px-6 sm:px-10 lg:px-12 space-y-12">
            <motion.div
              initial={rm ? false : { opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.2 }}
              transition={{ duration: 0.55, ease: EASE_OUT_EXPO }}
              className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-end"
            >
              <div className="lg:col-span-7 space-y-3">
                <div className="flex flex-wrap items-center gap-3">
                  <div className="text-xs font-medium text-sky-700 dark:text-sky-300">
                    Built by UNISON · Our Market Philosophy
                  </div>
                  <ComicInlineCallout
                    prefix="Poof!"
                    highlight="Never vanish again!"
                    color="amber"
                    direction="left-down"
                    arrowPosition="before"
                    reducedMotion={rm}
                  />
                </div>
                <h2
                  className="text-2xl sm:text-4xl font-semibold text-slate-950 dark:text-white tracking-tight"
                  style={{ textWrap: 'balance' }}
                >
                  AI insights shouldn&apos;t{' '}
                  <SketchyCircleHighlight
                    color="rose"
                    reducedMotion={rm}
                  >
                    <span>vanish</span>
                  </SketchyCircleHighlight>{' '}
                  when you close a chat tab.
                </h2>
              </div>
              <div className="lg:col-span-5">
                <p className="text-sm sm:text-base text-slate-600 dark:text-sky-100/80 leading-relaxed">
                  People appreciate the depth of AI responses—yet chat interfaces trap those answers in static, uneditable threads. JottingLabs unites effortless AI synthesis with an open, sovereign Markdown vault.
                </p>
              </div>
            </motion.div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
              {PHILOSOPHY_CARDS.map((card, idx) => {
                const Icon = card.icon;
                const cardSticker =
                  idx === 0
                    ? { color: 'sky' as const, highlight: 'Zero copy-paste!' }
                    : idx === 1
                    ? { color: 'emerald' as const, highlight: 'Your keys, your rules!' }
                    : idx === 2
                    ? { color: 'amber' as const, highlight: 'No vendor lock-in!' }
                    : { color: 'violet' as const, highlight: 'Mind-blown graph!' };
                return (
                  <motion.div
                    key={card.title}
                    initial={rm ? false : { opacity: 0, y: 12 }}
                    whileInView={{ opacity: 1, y: 0 }}
                    viewport={{ once: true, amount: 0.08 }}
                    transition={{
                      duration: 0.38,
                      delay: idx * 0.05,
                      ease: EASE_OUT_EXPO,
                    }}
                  >
                    <motion.div
                      tabIndex={0}
                      initial="rest"
                      animate="rest"
                      whileHover={rm ? undefined : 'active'}
                      whileFocus={rm ? undefined : 'active'}
                      variants={
                        rm
                          ? undefined
                          : {
                              rest: { y: 0, scale: 1 },
                              active: {
                                y: -6,
                                scale: 1.018,
                                transition: { type: 'spring', stiffness: 360, damping: 24, mass: 0.8 },
                              },
                            }
                      }
                      className="h-full rounded-2xl bg-black glass-surface-blue p-6 space-y-4 transition-colors duration-200 hover:border-sky-300/45 focus-visible:border-sky-300/75 outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <motion.div
                          variants={
                            rm
                              ? undefined
                              : {
                                  rest: { scale: 1, rotate: 0 },
                                  active: {
                                    scale: 1.12,
                                    rotate: idx % 2 === 0 ? -6 : 6,
                                    transition: { type: 'spring', stiffness: 460, damping: 20 },
                                  },
                                }
                          }
                          className={`w-10 h-10 rounded-xl border flex items-center justify-center ${card.accentClass}`}
                        >
                          <Icon className="w-5 h-5" />
                        </motion.div>
                        <motion.div
                          variants={
                            rm
                              ? undefined
                              : {
                                  rest: { y: 0, scale: 1 },
                                  active: {
                                    y: -2,
                                    scale: 1.05,
                                    transition: { type: 'spring', stiffness: 420, damping: 22 },
                                  },
                                }
                          }
                        >
                          <ComicHighlightText
                            highlight={cardSticker.highlight}
                            color={cardSticker.color}
                            rotateClass={idx % 2 === 0 ? '-rotate-2' : 'rotate-2'}
                            sizeClass="text-sm"
                            reducedMotion={rm}
                          />
                        </motion.div>
                      </div>
                      <motion.div
                        variants={
                          rm
                            ? undefined
                            : {
                                rest: { y: 0 },
                                active: {
                                  y: -2,
                                  transition: { type: 'spring', stiffness: 400, damping: 24, delay: 0.02 },
                                },
                              }
                        }
                        className="space-y-2"
                      >
                        <h3 className="text-base font-semibold text-white">{card.title}</h3>
                        <p className="text-sm text-sky-100/75 leading-relaxed">{card.body}</p>
                      </motion.div>
                    </motion.div>
                  </motion.div>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center justify-center gap-6 pt-2">
              <ComicNotepadCard
                variant="sticky"
                color="amber"
                rotateClass="-rotate-1"
                arrowDirection="left-up"
                arrowPosition="left"
                title="Why local Markdown?"
                lines={[
                  'Open any .md file in VS Code, Obsidian, or Git anytime.',
                  'Zero proprietary lock-in — your brain stays portable.',
                ]}
                reducedMotion={rm}
                className="max-w-sm"
              />
              <ComicNotepadCard
                variant="spiral"
                color="violet"
                rotateClass="rotate-1"
                arrowDirection="right-down"
                arrowPosition="right"
                title="Next up: Live Graph"
                lines={[
                  'Scroll down to drag & inspect your living knowledge graph.',
                  'Every [[wikilink]] wires up automatically.',
                ]}
                reducedMotion={rm}
                className="max-w-sm"
              />
            </div>
          </div>
        </section>

        {/* Interactive Graph View & Contextual Graph Toolbars Showcase */}
        <GraphViewAccordionShowcase
          reducedMotion={rm}
          onActionCta={(mode) => {
            if (mode === 'mindmap') {
              openApiDocs('canvas-sandbox', 'mindmap');
            } else if (mode === 'architecture') {
              openApiDocs('canvas-sandbox', 'diagram');
            } else {
              onGetStarted('signup', 'free');
            }
          }}
        />

        {/* Real-Time Developer Content Delivery API Showcase & Live Docs */}
        <LandingApiSection
          catalog={apiCatalog}
          streamState={apiStreamState}
          eventSeq={apiEventSeq}
          reducedMotion={rm}
          onOpenDocs={openApiDocs}
        />

        {/* AI Capabilities & Next-Focus Roadmap Hairline Grids */}
        <RoadmapCapabilitiesSection
          reducedMotion={rm}
          onGetStarted={(mode) => onGetStarted(mode)}
        />

        {/* Practitioner Reviews & Verifiable Engineering Benchmarks */}
        <section id="reviews" className="scroll-mt-16 border-t border-slate-200 dark:border-sky-200/[0.1] py-16 lg:py-24">
          <div className="max-w-[1140px] mx-auto px-6 sm:px-10 lg:px-12 space-y-12">
            <div className="max-w-2xl space-y-3">
              <div className="text-xs font-semibold uppercase tracking-[0.14em] text-sky-700 dark:text-sky-300">
                Verified Specs &amp; Practitioner Feedback
              </div>
              <h2 className="text-2xl sm:text-4xl font-semibold text-slate-950 dark:text-white tracking-tight">
                Claims you can inspect in the app
              </h2>
              <p className="text-sm sm:text-base text-slate-600 dark:text-sky-100/80 leading-relaxed">
                Every capability on this page runs directly in the workspace—using open Markdown files, verifiable compilers, and documented security policies.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {PROVABLE_CLAIMS.map((claim) => (
                <div
                  key={claim.metric}
                  className="rounded-2xl border border-slate-200 dark:border-white/12 bg-white dark:bg-[#080c17] p-5 space-y-1.5 shadow-xs"
                >
                  <div className="text-base font-bold font-mono text-slate-950 dark:text-sky-300">
                    {claim.metric}
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                    {claim.detail}
                  </p>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {VERIFIED_REVIEWS.map((rev) => (
                <blockquote
                  key={rev.name}
                  className="rounded-2xl border border-slate-200 dark:border-white/12 bg-white dark:bg-[#080c17] p-6 flex flex-col justify-between gap-5 shadow-xs"
                >
                  <p className="text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
                    &ldquo;{rev.quote}&rdquo;
                  </p>
                  <footer className="border-t border-slate-100 dark:border-white/10 pt-3">
                    <div className="text-sm font-semibold text-slate-950 dark:text-white">
                      {rev.name}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      {rev.role}
                    </div>
                  </footer>
                </blockquote>
              ))}
            </div>
          </div>
        </section>

        {/* Transparent 3-Plan Glassy Pricing Section */}
        <section id="pricing" className="scroll-mt-16 border-t border-slate-200 dark:border-sky-200/[0.1] py-16 lg:py-24">
          <div className="max-w-[1140px] mx-auto px-6 sm:px-10 lg:px-12 space-y-12">
            <motion.div
              initial={rm ? false : { opacity: 0, y: 18 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.2 }}
              transition={{ duration: 0.5, ease: EASE_OUT_EXPO }}
              className="text-center space-y-3 max-w-2xl mx-auto"
            >
              <div className="flex justify-center">
                <ComicInlineCallout
                  prefix="Zero surprise bills—"
                  highlight="incl. GST & VAT!"
                  color="amber"
                  direction="right-down"
                  arrowPosition="after"
                  reducedMotion={rm}
                />
              </div>
              <h2 className="text-2xl sm:text-4xl font-semibold text-slate-950 dark:text-white tracking-tight">
                Simple,{' '}
                <SketchyCircleHighlight
                  color="sky"
                  reducedMotion={rm}
                >
                  <span>transparent</span>
                </SketchyCircleHighlight>{' '}
                pricing
              </h2>
              <p className="text-sm sm:text-base text-slate-600 dark:text-sky-100/75">
                Start free with unlimited local folder storage on your Mac or Windows desktop, or choose Pro (₹799/mo incl. VAT/GST) or Team (₹1,599/mo incl. VAT/GST) for Supabase Cloud Database sync across all devices.
              </p>
            </motion.div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 items-stretch">
              {/* Tier 1: Free */}
              <motion.div
                tabIndex={0}
                initial={rm ? false : { opacity: 0, y: 14 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.08 }}
                whileHover={rm ? undefined : { y: -7, scale: 1.015 }}
                whileFocus={rm ? undefined : { y: -7, scale: 1.015 }}
                transition={{ type: 'spring', stiffness: 360, damping: 24, mass: 0.8 }}
                className="rounded-2xl bg-white dark:bg-black glass-surface-blue p-7 flex flex-col justify-between space-y-6 outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/80"
              >
                <div className="space-y-4">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-xs font-medium text-emerald-700 dark:text-emerald-300/90">Local Desktop Folder · Optional Sign-In</div>
                      <h3 className="text-xl font-bold text-slate-950 dark:text-white mt-1">Free</h3>
                    </div>
                    <ComicHighlightText
                      prefix="Whoa,"
                      highlight="free forever?!"
                      color="emerald"
                      rotateClass="rotate-2"
                      sizeClass="text-sm"
                      reducedMotion={rm}
                    />
                  </div>
                  <div className="flex items-baseline gap-2.5">
                    <SketchyCircleHighlight
                      color="emerald"
                      paddingClass="px-2 py-0.5"
                      reducedMotion={rm}
                    >
                      <span className="text-4xl font-bold text-slate-950 dark:text-white font-mono tabular-nums">₹0</span>
                    </SketchyCircleHighlight>
                    <span className="text-sm text-slate-500 dark:text-sky-200/70">/ forever · no card required</span>
                  </div>
                  <p className="text-sm text-slate-600 dark:text-sky-100/75">
                    Store and edit unlimited Markdown (.md) notes directly in a local directory on your computer—100% offline-ready.
                  </p>
                  <ul className="space-y-2.5 pt-2 text-sm text-slate-700 dark:text-sky-50/85">
                    <li className="flex items-center gap-2.5">
                      <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      <span>Unlimited local folder Markdown notes</span>
                    </li>
                    <li className="flex items-center gap-2.5">
                      <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      <span>YAML frontmatter + rich .jottinglabs sidecar</span>
                    </li>
                    <li className="flex items-center gap-2.5">
                      <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      <span>Installable Desktop App (macOS &amp; Windows)</span>
                    </li>
                    <li className="flex items-center gap-2.5">
                      <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      <span>One-click ZIP backup &amp; Pro cloud migration</span>
                    </li>
                  </ul>
                </div>

                <motion.button
                  type="button"
                  whileHover={rm ? undefined : { scale: 1.02 }}
                  whileTap={rm ? undefined : { scale: 0.98 }}
                  transition={{ type: 'spring', stiffness: 450, damping: 24 }}
                  onClick={() => onGetStarted('signup', 'free')}
                  className="w-full min-h-[44px] py-2.5 px-4 rounded-full border border-emerald-600/35 dark:border-emerald-300/30 hover:border-emerald-600/60 dark:hover:border-emerald-300/55 bg-emerald-600/10 dark:bg-emerald-400/[0.1] hover:bg-emerald-600/20 dark:hover:bg-emerald-400/[0.18] text-slate-950 dark:text-white text-sm font-semibold transition-colors cursor-pointer"
                >
                  Start Free Local Vault →
                </motion.button>
              </motion.div>

              {/* Tier 2: Pro */}
              <motion.div
                tabIndex={0}
                initial={rm ? false : { opacity: 0, y: 14 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.08 }}
                whileHover={rm ? undefined : { y: -8, scale: 1.018 }}
                whileFocus={rm ? undefined : { y: -8, scale: 1.018 }}
                transition={{ type: 'spring', stiffness: 360, damping: 24, mass: 0.8 }}
                className="rounded-2xl bg-white dark:bg-black glass-surface-blue-strong p-7 flex flex-col justify-between space-y-6 relative overflow-hidden outline-none focus-visible:ring-2 focus-visible:ring-sky-400/80"
              >
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-8 top-0 h-px bg-gradient-to-r from-transparent via-sky-500/50 dark:via-sky-300/70 to-transparent"
                />
                <div className="space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div className="text-xs font-medium text-sky-700 dark:text-sky-300">For solo makers &amp; researchers</div>
                      <h3 className="text-xl font-bold text-slate-950 dark:text-white mt-1">Pro</h3>
                    </div>
                    <SketchyCircleHighlight
                      color="amber"
                      paddingClass="px-1.5 py-0.5"
                      reducedMotion={rm}
                    >
                      <span className="text-xs font-semibold text-sky-700 dark:text-sky-300">Most Popular</span>
                    </SketchyCircleHighlight>
                  </div>
                  <div className="space-y-1">
                    <div className="flex items-baseline justify-between gap-2">
                      <div className="flex items-baseline gap-1.5">
                        <span className="text-4xl font-bold text-slate-950 dark:text-white font-mono tabular-nums">₹799</span>
                        <span className="text-sm text-slate-500 dark:text-sky-200/70">/ month</span>
                      </div>
                      <ComicInlineCallout
                        prefix="Crowd"
                        highlight="favorite!"
                        color="amber"
                        direction="left"
                        arrowPosition="before"
                        reducedMotion={rm}
                      />
                    </div>
                    <div className="text-xs font-medium text-sky-700 dark:text-sky-300">
                      {COMPANY_DETAILS.vatRateLabel}
                    </div>
                  </div>
                  <p className="text-sm text-slate-600 dark:text-sky-50/85">
                    Unlimited living documents, direct AI synthesis, sandboxed code execution, and instant web publishing.
                  </p>
                  <ul className="space-y-2.5 pt-2 text-sm text-slate-700 dark:text-sky-50/90">
                    <li className="flex items-center gap-2.5">
                      <Check className="w-4 h-4 text-sky-600 dark:text-sky-300 shrink-0" />
                      <span>Unlimited documents &amp; personal vaults</span>
                    </li>
                    <li className="flex items-center gap-2.5">
                      <Check className="w-4 h-4 text-sky-600 dark:text-sky-300 shrink-0" />
                      <span>15 MB dedicated user storage limit</span>
                    </li>
                    <li className="flex items-center gap-2.5">
                      <Check className="w-4 h-4 text-sky-600 dark:text-sky-300 shrink-0" />
                      <span>Sandboxed Python, C, C++, Rust &amp; Verilog</span>
                    </li>
                    <li className="flex items-center gap-2.5">
                      <Check className="w-4 h-4 text-sky-600 dark:text-sky-300 shrink-0" />
                      <span>Full Markdown, PDF &amp; DOCX exports</span>
                    </li>
                  </ul>
                </div>

                <motion.button
                  type="button"
                  whileHover={rm ? undefined : { scale: 1.02 }}
                  whileTap={rm ? undefined : { scale: 0.98 }}
                  transition={{ type: 'spring', stiffness: 450, damping: 24 }}
                  onClick={() => onGetStarted('signup', 'pro')}
                  data-keep-light-btn="true"
                  className="w-full min-h-[44px] py-2.5 px-4 rounded-full bg-slate-900 dark:bg-white hover:bg-slate-800 dark:hover:bg-sky-50 text-white dark:text-slate-950 text-sm font-semibold transition-colors shadow-[0_10px_28px_rgba(15,23,42,0.16)] dark:shadow-[0_10px_28px_rgba(56,189,248,0.28)] cursor-pointer"
                >
                  Upgrade to Pro · ₹799/mo →
                </motion.button>
              </motion.div>

              {/* Tier 3: Team */}
              <motion.div
                tabIndex={0}
                initial={rm ? false : { opacity: 0, y: 14 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.08 }}
                whileHover={rm ? undefined : { y: -7, scale: 1.015 }}
                whileFocus={rm ? undefined : { y: -7, scale: 1.015 }}
                transition={{ type: 'spring', stiffness: 360, damping: 24, mass: 0.8 }}
                className="rounded-2xl bg-white dark:bg-black glass-surface-blue p-7 flex flex-col justify-between space-y-6 outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/80"
              >
                <div className="space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div className="text-xs font-medium text-cyan-700 dark:text-cyan-300">For studios &amp; small teams</div>
                      <h3 className="text-xl font-bold text-slate-950 dark:text-white mt-1">Team</h3>
                    </div>
                    <SketchyCircleHighlight
                      color="violet"
                      paddingClass="px-1.5 py-0.5"
                      reducedMotion={rm}
                    >
                      <span className="text-xs font-semibold text-cyan-700 dark:text-cyan-300">Up to 5 Seats</span>
                    </SketchyCircleHighlight>
                  </div>
                  <div className="space-y-1">
                    <div className="flex items-baseline justify-between gap-2">
                      <div className="flex items-baseline gap-1.5">
                        <span className="text-4xl font-bold text-slate-950 dark:text-white font-mono tabular-nums">₹1,599</span>
                        <span className="text-sm text-slate-500 dark:text-sky-200/70">/ month</span>
                      </div>
                      <ComicHighlightText
                        prefix="Squad"
                        highlight="goals!"
                        color="violet"
                        rotateClass="-rotate-2"
                        sizeClass="text-sm"
                        reducedMotion={rm}
                      />
                    </div>
                    <div className="text-xs font-medium text-cyan-700 dark:text-cyan-300">
                      {COMPANY_DETAILS.vatRateLabel}
                    </div>
                  </div>
                  <p className="text-sm text-slate-600 dark:text-sky-100/80">
                    Shared multi-tenant workspaces, role governance, real-time collaboration, and audit usage reports.
                  </p>
                  <ul className="space-y-2.5 pt-2 text-sm text-slate-700 dark:text-sky-50/85">
                    <li className="flex items-center gap-2.5">
                      <Check className="w-4 h-4 text-cyan-600 dark:text-cyan-300 shrink-0" />
                      <span>Everything in Pro included</span>
                    </li>
                    <li className="flex items-center gap-2.5">
                      <Check className="w-4 h-4 text-cyan-600 dark:text-cyan-300 shrink-0" />
                      <span>30 MB team storage limit + 5 seats</span>
                    </li>
                    <li className="flex items-center gap-2.5">
                      <Check className="w-4 h-4 text-cyan-600 dark:text-cyan-300 shrink-0" />
                      <span>Owner, Admin, Editor &amp; Viewer RBAC</span>
                    </li>
                    <li className="flex items-center gap-2.5">
                      <Check className="w-4 h-4 text-cyan-600 dark:text-cyan-300 shrink-0" />
                      <span>Shared Supabase Realtime collaboration</span>
                    </li>
                  </ul>
                </div>

                <motion.button
                  type="button"
                  whileHover={rm ? undefined : { scale: 1.02 }}
                  whileTap={rm ? undefined : { scale: 0.98 }}
                  transition={{ type: 'spring', stiffness: 450, damping: 24 }}
                  onClick={() => onGetStarted('signup', 'team')}
                  className="w-full min-h-[44px] py-2.5 px-4 rounded-full border border-sky-600/35 dark:border-sky-300/35 hover:border-sky-600/65 dark:hover:border-sky-300/65 bg-sky-600/10 dark:bg-sky-400/15 hover:bg-sky-600/20 dark:hover:bg-sky-400/25 text-slate-950 dark:text-white text-sm font-semibold transition-colors cursor-pointer"
                >
                  Start Team · ₹1,599/mo →
                </motion.button>
              </motion.div>
            </div>

            {/* Cancellation Rights & VAT/GST Transparency Callout */}
            <div className="rounded-2xl border border-slate-200 dark:border-white/12 bg-white dark:bg-[#080c17] p-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <ShieldCheck className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <h3 className="text-sm font-semibold text-slate-950 dark:text-white">
                    Clear Cancellation Rights &amp; 14-Day Refund Guarantee
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed max-w-3xl">
                    {COMPANY_DETAILS.cancellationNotice} All Pro and Team prices include 18% GST / applicable regional VAT with downloadable tax invoices.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => navigateOrOpenLegal('/terms', 'payments-subscriptions')}
                className="shrink-0 min-h-[38px] px-4 py-1.5 rounded-full border border-slate-300 dark:border-white/20 text-xs font-semibold text-slate-900 dark:text-white hover:bg-slate-100 dark:hover:bg-white/10 transition-colors cursor-pointer whitespace-nowrap"
              >
                Read Billing &amp; Cancellation Terms
              </button>
            </div>

            <div className="flex justify-center pt-2">
              <ComicNotepadCard
                variant="sticky"
                color="emerald"
                rotateClass="-rotate-1"
                arrowDirection="left-up"
                arrowPosition="left"
                title="Quick Plan Cheat-Sheet"
                lines={[
                  'Free: Unlimited local folder .md editing & PDF print preview.',
                  'Pro / Team: Instant Supabase Cloud sync, live web publishing & RBAC.',
                ]}
                reducedMotion={rm}
                className="max-w-lg"
              />
            </div>
          </div>
        </section>
      </main>

      {/* Solid Black UNISON Footer */}
      <footer data-keep-dark="true" className="relative z-10 border-t border-white/[0.1] bg-black pt-16 pb-24 md:pb-12 text-white">
        <div className="max-w-[1140px] mx-auto px-6 sm:px-10 lg:px-12 space-y-12">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-8 text-sm">
            <div className="space-y-4">
              <h3 className="text-xs font-semibold text-sky-200/80 uppercase tracking-wider">Product</h3>
              <ul className="space-y-3 text-slate-300">
                <li>
                  <a href="#canvas" className="hover:text-white transition-colors">
                    AI Canvas
                  </a>
                </li>
                <li>
                  <a href="#graph" className="hover:text-white transition-colors">
                    Links &amp; Graph
                  </a>
                </li>
                <li>
                  <a href="#api" className="hover:text-white transition-colors">
                    Developer API
                  </a>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => openApiDocs('canvas-sdk')}
                    className="inline-flex items-center gap-1 hover:text-white transition-colors cursor-pointer text-left"
                  >
                    <span>Developer SDK</span>
                    <ArrowUpRight className="w-3.5 h-3.5 opacity-75" />
                  </button>
                </li>
                <li>
                  <a href="#reviews" className="hover:text-white transition-colors">
                    Reviews &amp; Specs
                  </a>
                </li>
                <li>
                  <a href="#pricing" className="hover:text-white transition-colors">
                    Pricing (incl. VAT/GST)
                  </a>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => onGetStarted('signup', 'free')}
                    className="hover:text-white transition-colors cursor-pointer text-left"
                  >
                    Start Free Workspace
                  </button>
                </li>
              </ul>
            </div>

            <div className="space-y-4">
              <h3 className="text-xs font-semibold text-sky-200/80 uppercase tracking-wider">Company &amp; Support</h3>
              <ul className="space-y-3 text-slate-300">
                <li>
                  <a href="#philosophy" className="hover:text-white transition-colors">
                    Data Ownership
                  </a>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => (onNavigatePath ? onNavigatePath('/contact') : openLegalDoc('privacy-policy'))}
                    className="hover:text-white transition-colors cursor-pointer text-left"
                  >
                    Contact &amp; Support
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => openLegalDoc('data-security')}
                    className="hover:text-white transition-colors cursor-pointer text-left"
                  >
                    11. Data Security
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => onGetStarted('login')}
                    className="hover:text-white transition-colors cursor-pointer text-left"
                  >
                    Workspace Sign In
                  </button>
                </li>
              </ul>
            </div>

            <div className="space-y-4">
              <h3 className="text-xs font-semibold text-sky-200/80 uppercase tracking-wider">Legal Pages</h3>
              <ul className="space-y-3 text-slate-300">
                <li>
                  <a
                    href="/privacy"
                    onClick={(e) => {
                      if (onNavigatePath) {
                        e.preventDefault();
                        onNavigatePath('/privacy');
                      }
                    }}
                    className="hover:text-white transition-colors"
                  >
                    Privacy Policy
                  </a>
                </li>
                <li>
                  <a
                    href="/terms"
                    onClick={(e) => {
                      if (onNavigatePath) {
                        e.preventDefault();
                        onNavigatePath('/terms');
                      }
                    }}
                    className="hover:text-white transition-colors"
                  >
                    Terms &amp; Conditions
                  </a>
                </li>
                <li>
                  <a
                    href="/gdpr"
                    onClick={(e) => {
                      if (onNavigatePath) {
                        e.preventDefault();
                        onNavigatePath('/gdpr');
                      }
                    }}
                    className="hover:text-white transition-colors"
                  >
                    GDPR Rights
                  </a>
                </li>
                <li>
                  <a
                    href="/dpa"
                    onClick={(e) => {
                      if (onNavigatePath) {
                        e.preventDefault();
                        onNavigatePath('/dpa');
                      }
                    }}
                    className="hover:text-white transition-colors"
                  >
                    Data Processing (DPA)
                  </a>
                </li>
              </ul>
            </div>

            <div className="space-y-4">
              <h3 className="text-xs font-semibold text-sky-200/80 uppercase tracking-wider">Compliance &amp; Settings</h3>
              <ul className="space-y-3 text-slate-300">
                <li>
                  <a
                    href="/cookies"
                    onClick={(e) => {
                      if (onNavigatePath) {
                        e.preventDefault();
                        onNavigatePath('/cookies');
                      }
                    }}
                    className="hover:text-white transition-colors inline-flex items-center gap-1.5"
                  >
                    <Cookie className="w-3.5 h-3.5 text-sky-300" />
                    <span>Cookie Policy</span>
                  </a>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => setSiteSettingsOpen(true)}
                    className="hover:text-white transition-colors cursor-pointer text-left inline-flex items-center gap-1.5"
                  >
                    <Settings className="w-3.5 h-3.5 text-sky-300" />
                    <span>Manage Cookie Consent</span>
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => openLegalDoc('data-deletion')}
                    className="hover:text-white transition-colors cursor-pointer text-left inline-flex items-center gap-1.5"
                  >
                    <Shield className="w-3.5 h-3.5 text-sky-300" />
                    <span>Data Deletion &amp; Retention</span>
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => openLegalDoc('payments-subscriptions')}
                    className="hover:text-white transition-colors cursor-pointer text-left"
                  >
                    Cancellation &amp; VAT Policy
                  </button>
                </li>
              </ul>
            </div>
          </div>

          {/* Registered Company Details & Physical Address Block */}
          <div className="rounded-2xl border border-white/[0.12] bg-[#070a14] p-5 sm:p-6 grid grid-cols-1 md:grid-cols-3 gap-5 text-xs text-slate-300">
            <div className="space-y-1.5">
              <div className="flex items-center gap-2 font-semibold text-white">
                <Building2 className="w-4 h-4 text-sky-300 shrink-0" />
                <span>{COMPANY_DETAILS.parentCompany}</span>
              </div>
              <div className="font-mono text-[11px] text-sky-200/80">
                CIN: {COMPANY_DETAILS.cin} · GSTIN: {COMPANY_DETAILS.gstin}
              </div>
              <div className="text-[11px] text-slate-400">
                {COMPANY_DETAILS.dunsOrRegNote}
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center gap-2 font-semibold text-white">
                <MapPin className="w-4 h-4 text-sky-300 shrink-0" />
                <span>Registered Office Address</span>
              </div>
              <p className="text-[11px] text-slate-300 leading-relaxed">
                {COMPANY_DETAILS.registeredAddress}
              </p>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center gap-2 font-semibold text-white">
                <Mail className="w-4 h-4 text-sky-300 shrink-0" />
                <span>Direct Contact</span>
              </div>
              <div className="text-[11px] space-y-1">
                <div>
                  Support:{' '}
                  <a href={`mailto:${COMPANY_DETAILS.supportEmail}`} className="text-sky-300 hover:underline">
                    {COMPANY_DETAILS.supportEmail}
                  </a>
                </div>
                <div>
                  Privacy:{' '}
                  <a href={`mailto:${COMPANY_DETAILS.privacyEmail}`} className="text-sky-300 hover:underline">
                    {COMPANY_DETAILS.privacyEmail}
                  </a>
                </div>
                <div className="inline-flex items-center gap-1.5 text-slate-300">
                  <Phone className="w-3 h-3 text-sky-300" />
                  <span>{COMPANY_DETAILS.supportPhone} ({COMPANY_DETAILS.businessHours})</span>
                </div>
              </div>
            </div>
          </div>

          {/* Brand Signature Strip */}
          <div className="pt-6 border-t border-sky-200/[0.12] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <AppLogo variant="wordmark" size="md" theme="dark" />
            <div className="text-xs sm:text-sm text-sky-100/75">
              Living Knowledge Architecture by {COMPANY_DETAILS.parentCompany}
            </div>
          </div>

          {/* Legal Ownership & Copyright Bar */}
          <div className="pt-4 border-t border-sky-200/[0.08] flex flex-col md:flex-row items-start md:items-center justify-between gap-4 text-xs text-slate-400">
            <div>
              &copy; {new Date().getFullYear()} {COMPANY_DETAILS.parentCompany}. All rights reserved.
            </div>
            <div className="flex flex-wrap items-center gap-5">
              <a
                href="/terms"
                onClick={(e) => {
                  if (onNavigatePath) {
                    e.preventDefault();
                    onNavigatePath('/terms');
                  }
                }}
                className="text-slate-300 hover:text-white transition-colors"
              >
                Terms
              </a>
              <a
                href="/privacy"
                onClick={(e) => {
                  if (onNavigatePath) {
                    e.preventDefault();
                    onNavigatePath('/privacy');
                  }
                }}
                className="text-slate-300 hover:text-white transition-colors"
              >
                Privacy
              </a>
              <a
                href="/cookies"
                onClick={(e) => {
                  if (onNavigatePath) {
                    e.preventDefault();
                    onNavigatePath('/cookies');
                  }
                }}
                className="text-slate-300 hover:text-white transition-colors"
              >
                Cookies
              </a>
              <a
                href="/contact"
                onClick={(e) => {
                  if (onNavigatePath) {
                    e.preventDefault();
                    onNavigatePath('/contact');
                  }
                }}
                className="text-slate-300 hover:text-white transition-colors"
              >
                Contact
              </a>
              <button
                type="button"
                onClick={() => openApiDocs('overview')}
                className="inline-flex items-center gap-1 text-slate-300 hover:text-white transition-colors cursor-pointer"
              >
                <span>Developers</span>
                <ArrowUpRight className="w-3.5 h-3.5 opacity-75" />
              </button>
              <button
                type="button"
                onClick={() => setSiteSettingsOpen(true)}
                className="text-slate-300 hover:text-white transition-colors cursor-pointer"
              >
                Cookies &amp; Site Settings
              </button>
            </div>
          </div>
        </div>
      </footer>

      {/* Compact Sticky Mobile CTA (appears after hero scroll, well under 15% height) */}
      {showMobileStickyCta && (
        <div
          data-keep-dark="true"
          className="md:hidden fixed bottom-0 inset-x-0 z-40 h-14 px-4 bg-[#050814]/95 backdrop-blur-md border-t border-white/15 flex items-center justify-between gap-3 text-white shadow-2xl"
        >
          <div className="min-w-0">
            <div className="text-xs font-semibold truncate">Free local Markdown vault</div>
            <div className="text-[10px] text-sky-200/80 truncate">No credit card · Cancel paid plans anytime</div>
          </div>
          <button
            type="button"
            onClick={() => onGetStarted('signup', 'free')}
            data-keep-light-btn="true"
            className="h-9 px-4 rounded-full bg-white text-slate-950 text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
          >
            <span>Start Free</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Consent-Gated Cookie Banner & Site Settings Modal (Explicit No + Analytics Waits for Yes) */}
      <CookieConsentBanner
        externalSettingsOpen={siteSettingsOpen}
        onCloseExternalSettings={() => setSiteSettingsOpen(false)}
        onOpenLegalDoc={openLegalDoc}
        onNavigatePath={onNavigatePath}
        onConsentChange={setSiteSettings}
        avoidMobileBottomOverlap={showMobileStickyCta}
      />

      {/* Full UNISON 15-Document Legal & Compliance Documentation Portal */}
      {legalDocOpen && (
        <LegalDocumentationPortal
          initialDocId={legalDocId}
          onClose={() => setLegalDocOpen(false)}
          onCookiePrefsChanged={(prefs) =>
            setSiteSettings((prev) => ({
              ...prev,
              preferences: prefs.preferences,
              diagnostics: prefs.diagnostics,
            }))
          }
        />
      )}

      {/* JottingLabs API v1 Interactive Documentation & Live Explorer Modal */}
      <ApiDocumentationModal
        isOpen={apiDocsOpen}
        initialSection={apiDocsSection}
        initialSandboxWidget={apiDocsSandboxWidget}
        onClose={() => setApiDocsOpen(false)}
        catalog={apiCatalog}
        streamState={apiStreamState}
        onGetStarted={(mode) => onGetStarted(mode)}
      />
    </div>
  );
};
