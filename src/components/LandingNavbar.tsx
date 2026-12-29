import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowUpRight, Menu, Moon, Sun, X } from 'lucide-react';
import { useAppTheme } from '../context/ThemeContext';
import { AppLogo } from './AppLogo';
import type { ApiDocsSectionId } from './ApiDocumentationModal';
import type { CanvasWidgetType } from '../utils/canvasApiConfig';
import type { LegalDocumentId } from '../data/unisonLegalDocs';
import { LIVE_PUBLISHING_ENABLED } from '../utils/featureFlags';

export type LandingDropdownId = 'products' | 'solutions' | 'resources';

interface LandingNavbarProps {
  isScrolled: boolean;
  reducedMotion: boolean;
  onGetStarted: (mode: 'login' | 'signup', tierHint?: 'free' | 'pro' | 'team') => void;
  onExploreLive?: () => void;
  onOpenApiDocs: (section?: ApiDocsSectionId, sandboxWidget?: CanvasWidgetType) => void;
  onOpenLegalDoc: (docId: LegalDocumentId) => void;
  onNavigatePath?: (path: string) => void;
}

interface DropdownLinkItem {
  label: string;
  href?: string;
  external?: boolean;
  onClick?: () => void;
}

interface DropdownCategoryBand {
  title: string;
  columns: [DropdownLinkItem[], DropdownLinkItem[], DropdownLinkItem[]];
}

const EASE_OUT_EXPO: [number, number, number, number] = [0.16, 1, 0.3, 1];

export const LandingNavbar: React.FC<LandingNavbarProps> = ({
  isScrolled,
  reducedMotion: rm,
  onGetStarted,
  onExploreLive,
  onOpenApiDocs,
  onOpenLegalDoc,
  onNavigatePath,
}) => {
  const { isLight, toggleTheme } = useAppTheme();
  const [openDropdown, setOpenDropdown] = useState<LandingDropdownId | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const closeTimerRef = useRef<number | null>(null);
  const headerRef = useRef<HTMLElement>(null);

  const clearCloseTimer = useCallback(() => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  }, []);

  const scheduleClose = useCallback(() => {
    clearCloseTimer();
    closeTimerRef.current = window.setTimeout(() => {
      setOpenDropdown(null);
    }, 130);
  }, [clearCloseTimer]);

  const openMenu = useCallback(
    (id: LandingDropdownId) => {
      clearCloseTimer();
      setOpenDropdown(id);
    },
    [clearCloseTimer]
  );

  const closeAll = useCallback(() => {
    clearCloseTimer();
    setOpenDropdown(null);
    setMobileMenuOpen(false);
  }, [clearCloseTimer]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeAll();
    };
    const onMouseDown = (e: MouseEvent) => {
      if (headerRef.current && !headerRef.current.contains(e.target as Node)) {
        setOpenDropdown(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    document.addEventListener('mousedown', onMouseDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('mousedown', onMouseDown);
      clearCloseTimer();
    };
  }, [closeAll, clearCloseTimer]);

  const scrollToHash = useCallback(
    (hash: string) => {
      closeAll();
      const id = hash.replace(/^#/, '');
      const el = document.getElementById(id);
      if (el) {
        el.scrollIntoView({ behavior: rm ? 'auto' : 'smooth', block: 'start' });
      }
    },
    [closeAll, rm]
  );

  const runAction = useCallback(
    (fn: () => void) => {
      closeAll();
      fn();
    },
    [closeAll]
  );

  // Mega-menu content structured identically to the reference 2-pane layout
  const productsPrimary: DropdownLinkItem[] = [
    { label: 'JottingCanvas', onClick: () => scrollToHash('#canvas') },
    { label: 'JottingGraph', onClick: () => scrollToHash('#graph') },
    { label: 'JottingAPI', onClick: () => scrollToHash('#api') },
    { label: 'AI & Vault Capabilities', onClick: () => scrollToHash('#next-focus') },
  ];

  const productsSecondary: DropdownLinkItem[] = [
    { label: 'Interactive Workspace', onClick: () => scrollToHash('#inside-app') },
    { label: 'Local Drive Vault', onClick: () => scrollToHash('#philosophy') },
    ...(onExploreLive
      ? [{ label: 'Live Workspaces', onClick: () => runAction(onExploreLive) }]
      : []),
    { label: 'KaTeX Math Engine', onClick: () => scrollToHash('#inside-app') },
    { label: 'Developers Portal', onClick: () => runAction(() => onOpenApiDocs('overview')) },
  ];

  const productsBands: DropdownCategoryBand[] = [
    {
      title: 'JottingCanvas',
      columns: [
        [
          { label: 'Living Workspace', onClick: () => scrollToHash('#inside-app') },
          { label: 'Markdown Editor', onClick: () => scrollToHash('#canvas') },
          { label: 'YAML Frontmatter', onClick: () => scrollToHash('#inside-app') },
          { label: 'Print-Optimized PDF', onClick: () => scrollToHash('#inside-app') },
          { label: 'Markdown Export', onClick: () => scrollToHash('#inside-app') },
        ],
        [
          { label: 'KaTeX Math Composer', onClick: () => runAction(() => onOpenApiDocs('canvas-sandbox', 'latex')) },
          { label: 'Symbolic Solver', onClick: () => scrollToHash('#inside-app') },
          { label: 'Runnable Code Blocks', onClick: () => runAction(() => onOpenApiDocs('canvas-sandbox', 'code')) },
          { label: 'Output Terminal', onClick: () => scrollToHash('#inside-app') },
          { label: 'Mermaid Diagrams', onClick: () => runAction(() => onOpenApiDocs('canvas-sandbox', 'diagram')) },
        ],
        [
          { label: 'Interactive Mind Maps', onClick: () => runAction(() => onOpenApiDocs('canvas-sandbox', 'mindmap')) },
          { label: 'Freehand Sketching', onClick: () => runAction(() => onOpenApiDocs('canvas-sandbox', 'diagram')) },
          { label: 'Formula Tables', onClick: () => runAction(() => onOpenApiDocs('canvas-sandbox', 'table')) },
          { label: 'Callout Blocks', onClick: () => runAction(() => onOpenApiDocs('canvas-sandbox', 'callout')) },
          { label: 'Offline Local Mode', onClick: () => scrollToHash('#philosophy') },
        ],
      ],
    },
    {
      title: 'JottingGraph',
      columns: [
        [
          { label: 'Bidirectional Wikilinks', onClick: () => scrollToHash('#graph') },
          { label: 'Knowledge Graph', onClick: () => scrollToHash('#graph') },
          { label: 'Backlink Discovery', onClick: () => scrollToHash('#graph') },
        ],
        [
          { label: 'Local Folder Vault', onClick: () => scrollToHash('#philosophy') },
          { label: 'Cloud Workspace Sync', onClick: () => scrollToHash('#pricing') },
          { label: 'Personal @Profile', onClick: () => runAction(() => onGetStarted('signup', 'free')) },
        ],
        [
          ...(LIVE_PUBLISHING_ENABLED
            ? [
                {
                  label: 'Live Workspaces',
                  onClick: () =>
                    onExploreLive ? runAction(onExploreLive) : runAction(() => onGetStarted('signup', 'pro')),
                },
                {
                  label: 'Live Jotting Pages',
                  onClick: () =>
                    onExploreLive ? runAction(onExploreLive) : runAction(() => onGetStarted('signup', 'pro')),
                },
              ]
            : []),
          { label: 'Data Ownership', onClick: () => scrollToHash('#philosophy') },
        ],
      ],
    },
    {
      title: 'JottingAPI',
      columns: [
        [
          { label: 'Developers Portal', onClick: () => runAction(() => onOpenApiDocs('overview')) },
          { label: 'API Docs', onClick: () => runAction(() => onOpenApiDocs('overview')) },
          { label: 'API Keys', onClick: () => runAction(() => onOpenApiDocs('authentication')) },
          { label: 'API Reference', onClick: () => runAction(() => onOpenApiDocs('endpoints')) },
          { label: 'API Pricing', onClick: () => scrollToHash('#pricing') },
        ],
        [
          { label: 'Embeddable Canvas SDK', onClick: () => runAction(() => onOpenApiDocs('canvas-sdk')) },
          { label: 'Live Embed Sandbox', onClick: () => runAction(() => onOpenApiDocs('canvas-sandbox', 'canvas')) },
          { label: 'Component Gallery', onClick: () => runAction(() => onOpenApiDocs('canvas-gallery')) },
          { label: 'Interactive Playground', onClick: () => runAction(() => onOpenApiDocs('playground')) },
        ],
        [
          { label: 'Content Delivery API', onClick: () => scrollToHash('#api') },
          { label: 'OpenAPI 3.1 Spec', onClick: () => runAction(() => onOpenApiDocs('endpoints')) },
          { label: 'JSON & RSS Feeds', onClick: () => scrollToHash('#api') },
          { label: 'Realtime SSE Stream', onClick: () => scrollToHash('#api') },
        ],
      ],
    },
  ];

  const solutionsPrimary: DropdownLinkItem[] = [
    { label: 'Engineering & Labs', onClick: () => scrollToHash('#inside-app') },
    { label: 'Academic Research', onClick: () => scrollToHash('#graph') },
    { label: 'Product Teams', onClick: () => scrollToHash('#pricing') },
  ];

  const solutionsSecondary: DropdownLinkItem[] = [
    { label: 'Solo Knowledge Vaults', onClick: () => runAction(() => onGetStarted('signup', 'free')) },
    ...(LIVE_PUBLISHING_ENABLED
      ? [{ label: 'Pro Live Publishing', onClick: () => runAction(() => onGetStarted('signup', 'pro')) }]
      : []),
    { label: 'Team Governance', onClick: () => runAction(() => onGetStarted('signup', 'team')) },
    { label: 'Developers Ecosystem', onClick: () => runAction(() => onOpenApiDocs('canvas-sdk')) },
  ];

  const solutionsBands: DropdownCategoryBand[] = [
    {
      title: 'By Workflow',
      columns: [
        [
          { label: 'Technical Specifications', onClick: () => scrollToHash('#canvas') },
          { label: 'Algorithm Notebooks', onClick: () => scrollToHash('#inside-app') },
          { label: 'System Architecture', onClick: () => scrollToHash('#inside-app') },
        ],
        [
          { label: 'Mathematical Proofs', onClick: () => scrollToHash('#inside-app') },
          { label: 'Research Literature Graph', onClick: () => scrollToHash('#graph') },
          { label: 'Publication-Ready PDFs', onClick: () => scrollToHash('#inside-app') },
        ],
        [
          { label: 'Headless Docs CMS', onClick: () => scrollToHash('#api') },
          { label: 'Embedded Canvas Widgets', onClick: () => runAction(() => onOpenApiDocs('canvas-sdk')) },
          ...(LIVE_PUBLISHING_ENABLED
            ? [{ label: 'Public Living Gardens', onClick: () => (onExploreLive ? runAction(onExploreLive) : scrollToHash('#pricing')) }]
            : []),
        ],
      ],
    },
    {
      title: 'Storage & Privacy',
      columns: [
        [
          { label: 'Local Disk Folders', onClick: () => scrollToHash('#philosophy') },
          { label: 'Zero Lock-In Markdown', onClick: () => scrollToHash('#philosophy') },
        ],
        [
          { label: 'Supabase Row-Level Security', onClick: () => runAction(() => onOpenLegalDoc('data-security')) },
          { label: 'GDPR Compliance', onClick: () => runAction(() => onOpenLegalDoc('gdpr-compliance')) },
        ],
        [
          { label: 'Data Processing Agreements', onClick: () => runAction(() => onOpenLegalDoc('data-processing-agreements')) },
          { label: 'Instant Archive Export', onClick: () => scrollToHash('#philosophy') },
        ],
      ],
    },
  ];

  const resourcesPrimary: DropdownLinkItem[] = [
    { label: 'API Documentation', onClick: () => runAction(() => onOpenApiDocs('overview')) },
    { label: 'Live Embed Sandbox', onClick: () => runAction(() => onOpenApiDocs('canvas-sandbox', 'canvas')) },
    { label: 'Developers Portal', onClick: () => runAction(() => onOpenApiDocs('canvas-sdk')) },
  ];

  const resourcesSecondary: DropdownLinkItem[] = [
    { label: 'Privacy Policy', onClick: () => runAction(() => (onNavigatePath ? onNavigatePath('/privacy') : onOpenLegalDoc('privacy-policy'))) },
    { label: 'Terms & Conditions', onClick: () => runAction(() => (onNavigatePath ? onNavigatePath('/terms') : onOpenLegalDoc('terms-conditions'))) },
    { label: 'Cookie Policy', onClick: () => runAction(() => (onNavigatePath ? onNavigatePath('/cookies') : onOpenLegalDoc('cookie-consent'))) },
    { label: 'Contact & Support', onClick: () => runAction(() => onNavigatePath?.('/contact')) },
  ];

  const resourcesBands: DropdownCategoryBand[] = [
    {
      title: 'Documentation & Tools',
      columns: [
        [
          { label: 'Canvas SDK Guide', onClick: () => runAction(() => onOpenApiDocs('canvas-sdk')) },
          { label: 'REST Endpoints', onClick: () => runAction(() => onOpenApiDocs('endpoints')) },
          { label: 'API Playground', onClick: () => runAction(() => onOpenApiDocs('playground')) },
        ],
        [
          { label: 'LaTeX & Math Sandbox', onClick: () => runAction(() => onOpenApiDocs('canvas-sandbox', 'latex')) },
          { label: 'Code & Terminal Sandbox', onClick: () => runAction(() => onOpenApiDocs('canvas-sandbox', 'code')) },
          { label: 'Mind Map Sandbox', onClick: () => runAction(() => onOpenApiDocs('canvas-sandbox', 'mindmap')) },
        ],
        [
          { label: 'Developers Home', onClick: () => scrollToHash('#api') },
          { label: 'Compare Plans', onClick: () => scrollToHash('#pricing') },
          { label: 'Workspace Sign In', onClick: () => runAction(() => onGetStarted('login')) },
        ],
      ],
    },
    {
      title: 'Trust & Legal',
      columns: [
        [
          { label: '01. Privacy Policy', onClick: () => runAction(() => onOpenLegalDoc('privacy-policy')) },
          { label: '02. Terms & Conditions', onClick: () => runAction(() => onOpenLegalDoc('terms-conditions')) },
        ],
        [
          { label: '03. GDPR Compliance', onClick: () => runAction(() => onOpenLegalDoc('gdpr-compliance')) },
          { label: '09. Data Processing', onClick: () => runAction(() => onOpenLegalDoc('data-processing-agreements')) },
        ],
        [
          { label: '11. Data Security', onClick: () => runAction(() => onOpenLegalDoc('data-security')) },
          { label: '13. Intellectual Property', onClick: () => runAction(() => onOpenLegalDoc('intellectual-property')) },
        ],
      ],
    },
  ];

  const activeConfig =
    openDropdown === 'products'
      ? {
          widthClass: 'w-[800px]',
          leftOffsetClass: 'left-6 sm:left-10 lg:left-[184px]',
          overviewTitle: 'Overview',
          primary: productsPrimary,
          secondary: productsSecondary,
          bands: productsBands,
          promoTitle: LIVE_PUBLISHING_ENABLED ? 'Introducing UNISON Live' : 'Local-First + Cloud Sync',
          promoBody: LIVE_PUBLISHING_ENABLED
            ? 'Publish live workspaces and interactive jottings directly from your vault.'
            : 'Keep private Markdown folders on disk or sync workspaces across devices with Pro Cloud.',
          promoAction: () =>
            LIVE_PUBLISHING_ENABLED && onExploreLive
              ? runAction(onExploreLive)
              : runAction(() => onGetStarted('signup', 'free')),
        }
      : openDropdown === 'solutions'
      ? {
          widthClass: 'w-[740px]',
          leftOffsetClass: 'left-6 sm:left-10 lg:left-[236px]',
          overviewTitle: 'Solutions',
          primary: solutionsPrimary,
          secondary: solutionsSecondary,
          bands: solutionsBands,
          promoTitle: 'Local-First + Pro Cloud',
          promoBody: 'Keep private folders on disk or upgrade to live multi-device sync anytime.',
          promoAction: () => scrollToHash('#pricing'),
        }
      : openDropdown === 'resources'
      ? {
          widthClass: 'w-[720px]',
          leftOffsetClass: 'left-6 sm:left-10 lg:left-[276px]',
          overviewTitle: 'Resources',
          primary: resourcesPrimary,
          secondary: resourcesSecondary,
          bands: resourcesBands,
          promoTitle: 'Developer Portal & SDK',
          promoBody: 'Explore API docs, embeddable canvas widgets, and webhooks in the workspace.',
          promoAction: () => runAction(() => onOpenApiDocs('overview')),
        }
      : null;

  const renderLinkItem = (item: DropdownLinkItem, className: string) => {
    if (item.href) {
      return (
        <a
          key={item.label}
          href={item.href}
          target={item.external ? '_blank' : undefined}
          rel={item.external ? 'noopener noreferrer' : undefined}
          onClick={closeAll}
          className={`${className} inline-flex items-center gap-1`}
        >
          <span>{item.label}</span>
          {item.external && <ArrowUpRight className="w-3 h-3 opacity-55 shrink-0" />}
        </a>
      );
    }
    return (
      <button
        key={item.label}
        type="button"
        onClick={item.onClick}
        className={`${className} text-left cursor-pointer`}
      >
        {item.label}
      </button>
    );
  };

  return (
    <header
      ref={headerRef}
      data-topbar="true"
      data-slate-copy-ignore="true"
      className={`fixed top-0 inset-x-0 z-50 h-[calc(60px+env(safe-area-inset-top))] pt-[env(safe-area-inset-top)] transition-colors duration-200 ${
        isScrolled || openDropdown !== null
          ? isLight
            ? 'bg-white/95 backdrop-blur-md border-b border-slate-200/80'
            : 'bg-[#050814]/95 backdrop-blur-md border-b border-white/[0.08]'
          : isLight
          ? 'bg-slate-50/80 backdrop-blur-md border-b border-transparent'
          : 'bg-[#030714]/75 backdrop-blur-md border-b border-transparent'
      }`}
    >
      <div className="relative max-w-[1140px] mx-auto h-full px-4 sm:px-10 lg:px-12 flex items-center justify-between gap-2 md:gap-6">
        {/* Left Cluster: Compact Wordmark + Nav Links (exact ElevenLabs proportion) */}
        <div className="flex items-center gap-7 min-w-0">
          <a
            href="#top"
            onClick={closeAll}
            aria-label="JottingLabs by UNISON"
            className="flex items-center whitespace-nowrap shrink-0"
          >
            <AppLogo variant="wordmark" size="sm" className="max-sm:max-w-[45vw]" />
          </a>

          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-1 text-[13.5px] font-medium tracking-[-0.01em]"
            onMouseLeave={scheduleClose}
          >
            {(
              [
                { id: 'products', label: 'Products' },
                { id: 'solutions', label: 'Solutions' },
                { id: 'resources', label: 'Resources' },
              ] as const
            ).map((trigger) => {
              const isActive = openDropdown === trigger.id;
              return (
                <button
                  key={trigger.id}
                  type="button"
                  aria-expanded={isActive}
                  aria-haspopup="menu"
                  onMouseEnter={() => openMenu(trigger.id)}
                  onClick={() =>
                    setOpenDropdown((prev) => (prev === trigger.id ? null : trigger.id))
                  }
                  className={`px-3.5 py-[7px] rounded-full transition-colors whitespace-nowrap shrink-0 cursor-pointer leading-none ${
                    isActive
                      ? 'bg-slate-100 dark:bg-white/[0.11] text-slate-950 dark:text-white'
                      : 'text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white hover:bg-slate-100/75 dark:hover:bg-white/[0.06]'
                  }`}
                >
                  {trigger.label}
                </button>
              );
            })}

            <a
              href="#api"
              onMouseEnter={() => setOpenDropdown(null)}
              onClick={(e) => {
                e.preventDefault();
                scrollToHash('#api');
              }}
              className="px-3.5 py-[7px] rounded-full text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white hover:bg-slate-100/75 dark:hover:bg-white/[0.06] transition-colors whitespace-nowrap shrink-0 leading-none"
            >
              Developers
            </a>

            <a
              href="#pricing"
              onMouseEnter={() => setOpenDropdown(null)}
              onClick={(e) => {
                e.preventDefault();
                scrollToHash('#pricing');
              }}
              className="px-3.5 py-[7px] rounded-full text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white hover:bg-slate-100/75 dark:hover:bg-white/[0.06] transition-colors whitespace-nowrap shrink-0 leading-none"
            >
              Pricing
            </a>

            {onExploreLive && (
              <button
                type="button"
                onMouseEnter={() => setOpenDropdown(null)}
                onClick={() => runAction(onExploreLive)}
                className="px-3.5 py-[7px] rounded-full text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white hover:bg-slate-100/75 dark:hover:bg-white/[0.06] transition-colors whitespace-nowrap shrink-0 cursor-pointer leading-none"
              >
                Live
              </button>
            )}
          </nav>
        </div>

        {/* Right Cluster: Theme Toggle + Compact Outlined Pill + Solid Pill (exact 34px height) */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={(e) => toggleTheme(e)}
            aria-label={isLight ? 'Switch to Dark Mode' : 'Switch to Light Mode'}
            title={isLight ? 'Switch to Dark Mode' : 'Switch to Light Mode'}
            className="max-md:w-11 max-md:h-11 w-[34px] h-[34px] rounded-full border border-slate-200 dark:border-white/[0.15] bg-white dark:bg-white/[0.05] hover:bg-slate-100 dark:hover:bg-white/[0.11] text-slate-700 dark:text-slate-200 flex items-center justify-center transition-all active:scale-90 cursor-pointer shrink-0"
          >
            {isLight ? (
              <Moon key="nav-moon" className="w-3.5 h-3.5 text-indigo-600 theme-icon-pop" />
            ) : (
              <Sun key="nav-sun" className="w-3.5 h-3.5 text-amber-300 theme-icon-pop" />
            )}
          </button>

          <button
            type="button"
            onClick={() => runAction(() => onGetStarted('login'))}
            className="hidden sm:inline-flex items-center justify-center h-[34px] px-4 rounded-full border border-slate-200 dark:border-white/[0.16] bg-white dark:bg-transparent hover:bg-slate-50 dark:hover:bg-white/[0.08] text-[13px] font-medium text-slate-900 dark:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer leading-none"
          >
            Sign in
          </button>

          <button
            type="button"
            onClick={() => runAction(() => onGetStarted('signup', 'free'))}
            data-keep-light-btn="true"
            className="hidden sm:inline-flex items-center justify-center h-[34px] px-4 rounded-full bg-slate-950 dark:bg-white hover:bg-slate-800 dark:hover:bg-slate-100 text-[13px] font-medium text-white dark:text-slate-950 transition-colors whitespace-nowrap shrink-0 cursor-pointer leading-none"
          >
            Get started
          </button>

          {/* Mobile Menu Button */}
          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            aria-expanded={mobileMenuOpen}
            aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            className="md:hidden w-11 h-11 rounded-full border border-slate-200 dark:border-white/[0.15] bg-white dark:bg-white/[0.05] text-slate-800 dark:text-white flex items-center justify-center cursor-pointer shrink-0"
          >
            {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
          </button>
        </div>

        {/* Desktop Floating Mega-Menu Dropdown (Exact 2-Pane Reference Design) */}
        <AnimatePresence>
          {openDropdown && activeConfig && (
            <motion.div
              key={openDropdown}
              role="menu"
              onMouseEnter={clearCloseTimer}
              onMouseLeave={scheduleClose}
              initial={rm ? false : { opacity: 0, y: 6, scale: 0.99 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={rm ? undefined : { opacity: 0, y: 4, scale: 0.99 }}
              transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
              className={`hidden md:block absolute top-[calc(100%+4px)] ${activeConfig.leftOffsetClass} ${activeConfig.widthClass} max-w-[calc(100vw-3rem)] rounded-[24px] bg-white dark:bg-[#0B0E17] border border-slate-200/85 dark:border-white/[0.1] shadow-[0_24px_64px_-12px_rgba(15,23,42,0.14),0_4px_16px_-4px_rgba(15,23,42,0.06)] dark:shadow-[0_28px_72px_-12px_rgba(0,0,0,0.82)] overflow-hidden z-50`}
            >
              {/* Invisible top hover bridge so cursor travels seamlessly from nav pill to panel */}
              <div className="absolute -top-3 inset-x-0 h-3" aria-hidden="true" />

              <div className="flex min-h-[340px]">
                {/* Left Sidebar Pane */}
                <div className="w-[232px] shrink-0 p-6 border-r border-slate-100 dark:border-white/[0.07] flex flex-col justify-between gap-6">
                  <div>
                    <div className="text-[12px] font-medium text-slate-400 dark:text-slate-500 mb-3.5">
                      {activeConfig.overviewTitle}
                    </div>

                    <div className="flex flex-col gap-2.5">
                      {activeConfig.primary.map((item) =>
                        renderLinkItem(
                          item,
                          'text-[15px] font-medium text-slate-950 dark:text-white hover:text-sky-600 dark:hover:text-sky-300 transition-colors leading-snug'
                        )
                      )}
                    </div>

                    <div className="my-4 border-t border-slate-100 dark:border-white/[0.07]" />

                    <div className="flex flex-col gap-2.5">
                      {activeConfig.secondary.map((item) =>
                        renderLinkItem(
                          item,
                          'text-[13.5px] font-medium text-slate-800 dark:text-slate-200 hover:text-slate-950 dark:hover:text-white transition-colors leading-snug'
                        )
                      )}
                    </div>
                  </div>

                  {/* Bottom Mini Feature Spotlight (mirrors bottom-left tile in reference) */}
                  <button
                    type="button"
                    onClick={activeConfig.promoAction}
                    className="group text-left pt-2 cursor-pointer"
                  >
                    <div className="w-8 h-8 rounded-[10px] bg-gradient-to-br from-sky-500 via-indigo-500 to-violet-600 flex items-center justify-center mb-2.5 shadow-sm">
                      <span className="text-[11px] font-bold text-white tracking-tight">JL</span>
                    </div>
                    <div className="text-[13px] font-semibold text-slate-950 dark:text-white group-hover:text-sky-600 dark:group-hover:text-sky-300 transition-colors">
                      {activeConfig.promoTitle}
                    </div>
                    <p className="text-[12px] text-slate-500 dark:text-slate-400 leading-[1.45] mt-1">
                      {activeConfig.promoBody}
                    </p>
                  </button>
                </div>

                {/* Right Multi-Column Category Bands */}
                <div className="flex-1 p-6 sm:p-7 space-y-6">
                  {activeConfig.bands.map((band) => (
                    <div key={band.title}>
                      <div className="text-[12px] font-medium text-slate-400 dark:text-slate-500 mb-3">
                        {band.title}
                      </div>
                      <div className="grid grid-cols-3 gap-x-6 gap-y-2">
                        {band.columns.map((col, colIdx) => (
                          <div key={colIdx} className="flex flex-col gap-2.5">
                            {col.map((item) =>
                              renderLinkItem(
                                item,
                                'text-[13.5px] font-medium text-slate-800 dark:text-slate-200 hover:text-slate-950 dark:hover:text-white transition-colors leading-snug'
                              )
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Mobile Navigation Drawer */}
      <AnimatePresence>
        {mobileMenuOpen && (
          <motion.div
            initial={rm ? false : { opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={rm ? undefined : { opacity: 0, y: -6 }}
            transition={{ duration: 0.16, ease: EASE_OUT_EXPO }}
            className="md:hidden max-h-[calc(100dvh-60px-env(safe-area-inset-top))] overflow-y-auto overscroll-contain pb-[max(1.25rem,env(safe-area-inset-bottom))] border-b border-slate-200 dark:border-white/[0.1] bg-white/98 dark:bg-[#080B14]/98 backdrop-blur-xl px-6 pt-5 shadow-xl"
          >
            <div className="flex flex-col gap-1.5 text-sm font-medium">
              <button
                type="button"
                onClick={() => scrollToHash('#canvas')}
                className="px-3 py-2 rounded-xl text-left text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-white/[0.06] cursor-pointer"
              >
                Products &amp; AI Canvas
              </button>
              <button
                type="button"
                onClick={() => scrollToHash('#inside-app')}
                className="px-3 py-2 rounded-xl text-left text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-white/[0.06] cursor-pointer"
              >
                Interactive Workspace
              </button>
              <button
                type="button"
                onClick={() => scrollToHash('#graph')}
                className="px-3 py-2 rounded-xl text-left text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-white/[0.06] cursor-pointer"
              >
                Knowledge Graph &amp; Links
              </button>
              <button
                type="button"
                onClick={() => scrollToHash('#next-focus')}
                className="px-3 py-2 rounded-xl text-left text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-white/[0.06] cursor-pointer"
              >
                AI &amp; Vault Capabilities
              </button>
              <button
                type="button"
                onClick={() => runAction(() => onOpenApiDocs('overview'))}
                className="px-3 py-2 rounded-xl text-left text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-white/[0.06] cursor-pointer"
              >
                API &amp; SDK Docs
              </button>
              <button
                type="button"
                onClick={() => scrollToHash('#api')}
                className="px-3 py-2 rounded-xl text-left text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-white/[0.06] cursor-pointer"
              >
                Developers
              </button>
              <button
                type="button"
                onClick={() => scrollToHash('#pricing')}
                className="px-3 py-2 rounded-xl text-left text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-white/[0.06] cursor-pointer"
              >
                Pricing
              </button>
              <button
                type="button"
                onClick={() => runAction(() => onNavigatePath?.('/contact'))}
                className="px-3 py-2 rounded-xl text-left text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-white/[0.06] cursor-pointer"
              >
                Contact &amp; Support
              </button>
              {onExploreLive && (
                <button
                  type="button"
                  onClick={() => runAction(onExploreLive)}
                  className="px-3 py-2 rounded-xl text-left text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-white/[0.06] cursor-pointer"
                >
                  Live Workspaces
                </button>
              )}
              <div className="pt-3 mt-2 border-t border-slate-200 dark:border-white/[0.08] flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => runAction(() => onGetStarted('login'))}
                  className="flex-1 h-9 rounded-full border border-slate-200 dark:border-white/[0.16] text-[13px] font-medium text-slate-900 dark:text-white cursor-pointer"
                >
                  Sign in
                </button>
                <button
                  type="button"
                  onClick={() => runAction(() => onGetStarted('signup', 'free'))}
                  data-keep-light-btn="true"
                  className="flex-1 h-9 rounded-full bg-slate-950 dark:bg-white text-[13px] font-medium text-white dark:text-slate-950 cursor-pointer"
                >
                  Get started
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  );
};
