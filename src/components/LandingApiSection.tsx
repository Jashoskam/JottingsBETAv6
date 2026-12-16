import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Check, Copy, ArrowUpRight, Play } from 'lucide-react';
import type { PublicApiCatalogSnapshot } from '../types';
import type { RealtimeStreamState } from '../hooks/usePublicApiCatalog';
import type { ApiDocsSectionId } from './ApiDocumentationModal';
import { CANVAS_PLAN_QUOTAS, type CanvasWidgetType } from '../utils/canvasApiConfig';
import { UiComponentGallery } from './UiComponentGallery';
import {
  ComicHighlightText,
  ComicInlineCallout,
  SketchyCircleHighlight,
  type ComicColorKey,
} from './ComicGuideAnnotation';

interface LandingApiSectionProps {
  catalog: PublicApiCatalogSnapshot;
  streamState: RealtimeStreamState;
  eventSeq: number;
  reducedMotion: boolean;
  onOpenDocs: (section?: ApiDocsSectionId, sandboxWidget?: CanvasWidgetType) => void;
}

type CodeTab = 'canvas-sdk' | 'typescript' | 'nextjs' | 'curl';

const EASE_OUT_EXPO: [number, number, number, number] = [0.16, 1, 0.3, 1];

export const LandingApiSection: React.FC<LandingApiSectionProps> = ({
  catalog,
  streamState,
  eventSeq,
  reducedMotion: rm,
  onOpenDocs,
}) => {
  const [codeTab, setCodeTab] = useState<CodeTab>('canvas-sdk');
  const [copied, setCopied] = useState(false);
  const [recentNotice, setRecentNotice] = useState<string | null>(null);

  useEffect(() => {
    if (eventSeq === 0) return;
    if (catalog.lastEvent && catalog.lastEvent.type !== 'snapshot') {
      setRecentNotice(catalog.lastEvent.label);
      const t = window.setTimeout(() => setRecentNotice(null), 6500);
      return () => window.clearTimeout(t);
    }
  }, [eventSeq, catalog.lastEvent]);

  const origin =
    typeof window !== 'undefined' ? window.location.origin : 'https://jottinglabs.app';
  const apiBase = `${origin}/api/v1`;
  const latestPost = catalog.latestPosts[0];
  const latestKey = catalog.latestKeys[0];

  const activeCollection = latestPost?.collection || 'research';
  const activeSlug = latestPost?.slug || 'harmonic-systems';
  const displayKeyPlaceholder = latestKey ? latestKey.maskedKey : 'YOUR_API_KEY';

  const plainCodeByTab: Record<CodeTab, string> = {
    'canvas-sdk': `import { mountJottingCanvas } from "${origin}/sdk/jottinglabs-canvas.js";

const canvas = mountJottingCanvas(document.getElementById("editor"), {
  baseUrl: "${origin}",
  sessionToken: serverMintedToken, // origin-locked HMAC token
  widget: "canvas", // canvas | latex | code | table | callout | diagram | mindmap
  toolbox: true,
  theme: "dark",
  onSave: (doc) => syncToApp(doc),
});

await canvas.insertBlock({ type: "math", content: "E = mc^2" });`,
    typescript: `import { createJottingLabsClient } from "@jottinglabs/sdk";

const client = createJottingLabsClient({
  baseUrl: "${apiBase}",
  apiKey: "${displayKeyPlaceholder}",
});

await client.posts.list({
  collection: "${activeCollection}",
  format: "markdown",
  includeContent: true,
});`,
    nextjs: `// Next.js App Router — Revalidate published notes every 60s
const res = await fetch("${apiBase}/posts/${activeSlug}", {
  headers: {
    Authorization: "Bearer ${displayKeyPlaceholder}",
  },
  next: { revalidate: 60 },
});

const { data } = await res.json();`,
    curl: `curl -s "${apiBase}/posts?collection=${activeCollection}&limit=10" \\
  -H "Authorization: Bearer ${displayKeyPlaceholder}" \\
  -H "Accept: application/json"`,
  };

  const handleCopy = async () => {
    const text = plainCodeByTab[codeTab];
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  const researchAndCaseCount =
    catalog.collectionCounts.research + catalog.collectionCounts['case-study'];
  const blogAndChangelogCount =
    catalog.collectionCounts.blog + catalog.collectionCounts.changelog;

  const codeTabQuips: Record<
    CodeTab,
    { color: ComicColorKey; prefix: string; highlight: string }
  > = {
    'canvas-sdk': { color: 'sky', prefix: 'Drop-in', highlight: 'rich canvas!' },
    typescript: { color: 'violet', prefix: 'Typed', highlight: 'SDK magic!' },
    nextjs: { color: 'amber', prefix: 'Speedy', highlight: '60s ISR!' },
    curl: { color: 'rose', prefix: 'Terminal', highlight: 'nerd fuel!' },
  };
  const activeTabQuip = codeTabQuips[codeTab];

  return (
    <section
      id="api"
      className="relative scroll-mt-16 border-t border-sky-200/[0.1] py-16 lg:py-24"
    >
      <div className="max-w-[1140px] mx-auto px-6 sm:px-10 lg:px-12">
        {/* Main Architectural Container: fully solid black with crisp hairline dividers */}
        <motion.div
          initial={rm ? false : { opacity: 0, y: 14 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.08 }}
          transition={{ duration: 0.45, ease: EASE_OUT_EXPO }}
          className="rounded-[28px] bg-black border border-white/[0.12] shadow-[0_24px_64px_rgba(0,0,0,0.82)] overflow-hidden relative"
        >
          {/* Subtle top specular rim */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-10 top-0 h-px bg-gradient-to-r from-transparent via-sky-300/35 to-transparent"
          />

          {/* TOP HEADER ROW (Exact structure of reference: Kicker + 2-line Display Headline + Explore docs CTA) */}
          <div className="px-6 sm:px-10 lg:px-12 pt-9 pb-8 sm:pt-11 sm:pb-10 border-b border-white/[0.1] bg-black flex flex-col md:flex-row md:items-end justify-between gap-6">
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2.5 text-sm font-medium text-sky-200/75">
                <span>JottingLabs API</span>
                <span aria-hidden="true" className="text-sky-200/35">·</span>
                <span className="inline-flex items-center gap-1.5 text-xs font-mono text-sky-100/75">
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      streamState === 'live' ? 'bg-emerald-400' : 'bg-amber-300'
                    }`}
                  />
                  <span>
                    {streamState === 'live'
                      ? 'Realtime SSE synced'
                      : streamState === 'reconnecting'
                      ? 'Reconnecting stream'
                      : 'Connecting stream'}
                  </span>
                </span>
              </div>

              <h2
                className="text-3xl sm:text-4xl lg:text-[46px] font-semibold tracking-tight text-white leading-[1.09]"
                style={{ textWrap: 'balance' }}
              >
                <span className="block">
                  Or{' '}
                  <SketchyCircleHighlight
                    color={activeTabQuip.color}
                    surface="dark"
                    reducedMotion={rm}
                    changeKey={`api-h2-${codeTab}`}
                  >
                    <span>build anything</span>
                  </SketchyCircleHighlight>{' '}
                  with
                </span>
                <span className="block">a powerful host of APIs</span>
              </h2>
            </div>

            <div className="flex flex-col items-start md:items-end gap-3 shrink-0">
              <ComicInlineCallout
                prefix="Test 7 widgets"
                highlight="live right here!"
                color="emerald"
                surface="dark"
                direction="right-down"
                arrowPosition="after"
                reducedMotion={rm}
                onClick={() => onOpenDocs('canvas-sandbox', 'canvas')}
              />
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => onOpenDocs('overview')}
                  className="min-h-[44px] px-5 py-2.5 rounded-full border border-sky-400/35 bg-sky-400/10 hover:bg-sky-400/20 text-sky-100 text-sm font-medium inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <span>Developer Portal</span>
                  <ArrowUpRight className="w-3.5 h-3.5 text-sky-300" />
                </button>
                <SketchyCircleHighlight
                  color="emerald"
                  surface="dark"
                  paddingClass="px-0.5 py-0.5"
                  reducedMotion={rm}
                >
                  <button
                    type="button"
                    onClick={() => onOpenDocs('canvas-sandbox', 'canvas')}
                    className="min-h-[44px] px-5 py-2.5 rounded-full border border-white/15 bg-white/[0.06] hover:bg-white/[0.12] text-white text-sm font-medium inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Play className="w-3.5 h-3.5 text-sky-300" />
                    <span>Live Embed Sandbox</span>
                  </button>
                </SketchyCircleHighlight>
                <motion.button
                  type="button"
                  whileHover={rm ? undefined : { y: -1.5 }}
                  whileTap={rm ? undefined : { scale: 0.98 }}
                  onClick={() => onOpenDocs('canvas-gallery')}
                  className="min-h-[44px] px-6 py-2.5 rounded-full bg-white hover:bg-sky-50 text-slate-950 text-sm font-semibold shadow-[0_10px_28px_rgba(56,189,248,0.24)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Explore API &amp; SDK docs
                </motion.button>
              </div>
            </div>
          </div>

          {/* Ephemeral Real-Time Update Banner (fires strictly on real server SSE events) */}
          <AnimatePresence>
            {recentNotice && (
              <motion.div
                key={`sse-notice-${eventSeq}`}
                initial={rm ? false : { opacity: 0, y: -8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={rm ? undefined : { opacity: 0, y: -6 }}
                transition={{ duration: 0.22, ease: EASE_OUT_EXPO }}
                className="px-6 sm:px-10 lg:px-12 py-2.5 border-b border-sky-400/25 bg-[#061224] flex flex-wrap items-center justify-between gap-2 text-xs text-sky-50"
              >
                <span className="font-medium">
                  Real-time update · {recentNotice}
                </span>
                <button
                  type="button"
                  onClick={() => onOpenDocs('authentication')}
                  className="text-sky-200 hover:text-white underline underline-offset-4 cursor-pointer whitespace-nowrap"
                >
                  Inspect live registry
                </button>
              </motion.div>
            )}
          </AnimatePresence>

          {/* ROW 1: Content Delivery API (Left) + Syntax-Highlighted Code Window (Right) */}
          <div className="grid grid-cols-1 lg:grid-cols-12 border-b border-white/[0.1] divide-y lg:divide-y-0 lg:divide-x divide-white/[0.1]">
            {/* Row 1 Left */}
            <div className="lg:col-span-6 px-6 sm:px-10 lg:px-12 py-9 sm:py-11 flex flex-col justify-between gap-8 bg-black">
              <div className="space-y-3.5 max-w-lg">
                <h3 className="text-xl sm:text-2xl font-semibold text-white tracking-tight">
                  Embeddable Canvas SDK &amp; Content API
                </h3>
                <p className="text-sm sm:text-[15px] text-sky-100/75 leading-relaxed">
                  Embed JottingLabs&apos; document canvas, floating formatting toolbox, LaTeX math composer, code blocks, data tables, Mermaid diagrams, and mindmaps directly inside your product—or fetch published Markdown &amp; JSON over our headless CMS API.
                </p>
              </div>

              {/* 2-Column Sub-Feature Specs */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-6 pt-1">
                <div className="space-y-1">
                  <div className="text-sm font-semibold text-white">7 Embeddable Widgets</div>
                  <p className="text-xs sm:text-[13px] text-sky-100/65 leading-relaxed">
                    Canvas + Floating Toolbox, KaTeX Math, Code, Tables, Callouts, Mermaid &amp; Mindmap
                  </p>
                </div>

                <div className="space-y-1">
                  <div className="text-sm font-semibold text-white">Origin-Verified Bridge</div>
                  <p className="text-xs sm:text-[13px] text-sky-100/65 leading-relaxed">
                    HMAC-signed embed sessions · typed <code className="font-mono text-sky-300">postMessage</code> RPC
                  </p>
                </div>

                <div className="space-y-1">
                  <div className="text-sm font-semibold text-white">User Usage Profile</div>
                  <p className="text-xs sm:text-[13px] text-sky-100/65 leading-relaxed tabular-nums">
                    Pro ({CANVAS_PLAN_QUOTAS.pro.monthlyRequests.toLocaleString()}/mo) · Team ({CANVAS_PLAN_QUOTAS.team.monthlyRequests.toLocaleString()}/mo) · Dev ({CANVAS_PLAN_QUOTAS.developer.monthlyRequests.toLocaleString()}/mo)
                  </p>
                </div>

                <div className="space-y-1">
                  <div className="text-sm font-semibold text-white">Content Delivery API</div>
                  <p className="text-xs sm:text-[13px] text-sky-100/65 leading-relaxed tabular-nums">
                    {blogAndChangelogCount + researchAndCaseCount} published docs · {catalog.activeApiKeysCount} active {catalog.activeApiKeysCount === 1 ? 'key' : 'keys'}
                  </p>
                </div>
              </div>
            </div>

            {/* Row 1 Right: Crisp Solid Black Syntax-Highlighted Code Card */}
            <div className="lg:col-span-6 px-6 sm:px-10 lg:px-11 py-8 sm:py-10 flex flex-col justify-center gap-3 bg-[#040406]">
              <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                <ComicInlineCallout
                  prefix={activeTabQuip.prefix}
                  highlight={activeTabQuip.highlight}
                  color={activeTabQuip.color}
                  surface="dark"
                  direction="right-down"
                  arrowPosition="after"
                  changeKey={`code-tab-${codeTab}`}
                  reducedMotion={rm}
                />
                <span className="text-[11px] font-mono text-slate-400 hidden sm:inline">
                  Click tabs below to switch language
                </span>
              </div>
              <div className="w-full rounded-2xl border border-white/[0.12] bg-[#08090c] shadow-[0_14px_38px_rgba(0,0,0,0.7)] overflow-hidden">
                {/* Quiet top bar inside code card */}
                <div className="px-4 sm:px-5 py-2.5 border-b border-white/[0.08] flex items-center justify-between gap-2 bg-[#0c0e13]">
                  <div className="flex items-center gap-1 overflow-x-auto">
                    {(
                      [
                        { id: 'canvas-sdk', label: 'Canvas SDK' },
                        { id: 'typescript', label: 'CMS TypeScript' },
                        { id: 'nextjs', label: 'Next.js' },
                        { id: 'curl', label: 'cURL' },
                      ] as const
                    ).map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setCodeTab(t.id)}
                        className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                          codeTab === t.id
                            ? 'bg-sky-400/20 text-white'
                            : 'text-sky-200/60 hover:text-white'
                        }`}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={handleCopy}
                    className="inline-flex items-center gap-1.5 text-[11px] font-medium text-sky-200/75 hover:text-white transition-colors cursor-pointer whitespace-nowrap"
                  >
                    {copied ? (
                      <Check className="w-3.5 h-3.5 text-emerald-300" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span>{copied ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>

                {/* Syntax-Highlighted Code Body */}
                <div className="p-5 sm:p-6 font-mono text-xs sm:text-[13px] leading-[1.75] overflow-x-auto">
                  {codeTab === 'canvas-sdk' && (
                    <pre className="text-slate-200">
                      <code>
                        <span className="text-rose-400">import</span>{' '}
                        {'{ '}
                        <span className="text-white">mountJottingCanvas</span>
                        {' }'}{' '}
                        <span className="text-rose-400">from</span>{' '}
                        <span className="text-sky-300">&quot;/sdk/jottinglabs-canvas.js&quot;</span>;
                        {'\n\n'}
                        <span className="text-rose-400">const</span>{' '}
                        <span className="text-sky-300">canvas</span> ={' '}
                        <span className="text-white">mountJottingCanvas</span>(containerEl, {'{'}
                        {'\n  '}
                        <span className="text-sky-200">baseUrl</span>:{' '}
                        <span className="text-emerald-300">&quot;{origin}&quot;</span>,
                        {'\n  '}
                        <span className="text-sky-200">sessionToken</span>:{' '}
                        <span className="text-sky-300">serverMintedToken</span>,
                        {'\n  '}
                        <span className="text-sky-200">widget</span>:{' '}
                        <span className="text-emerald-300">&quot;canvas&quot;</span>,{' '}
                        <span className="text-slate-500">{'// or latex, code, table, diagram, mindmap'}</span>
                        {'\n  '}
                        <span className="text-sky-200">toolbox</span>:{' '}
                        <span className="text-amber-300">true</span>,
                        {'\n  '}
                        <span className="text-sky-200">onSave</span>: (doc) =&gt; syncToApp(doc),
                        {'\n}'});
                        {'\n\n'}
                        <span className="text-rose-400">await</span>{' '}
                        <span className="text-sky-300">canvas</span>.
                        <span className="text-white">insertBlock</span>({'{ '}
                        <span className="text-sky-200">type</span>:{' '}
                        <span className="text-emerald-300">&quot;math&quot;</span>,{' '}
                        <span className="text-sky-200">content</span>:{' '}
                        <span className="text-emerald-300">&quot;E = mc^2&quot;</span>
                        {' }'});
                      </code>
                    </pre>
                  )}

                  {codeTab === 'typescript' && (
                    <pre className="text-slate-200">
                      <code>
                        <span className="text-rose-400">import</span>{' '}
                        {'{ '}
                        <span className="text-white">createJottingLabsClient</span>
                        {' }'}{' '}
                        <span className="text-rose-400">from</span>{' '}
                        <span className="text-sky-300">&quot;@jottinglabs/sdk&quot;</span>;
                        {'\n\n'}
                        <span className="text-rose-400">const</span>{' '}
                        <span className="text-sky-300">client</span> ={' '}
                        <span className="text-rose-400">createJottingLabsClient</span>({'{'}
                        {'\n  '}
                        <span className="text-sky-200">baseUrl</span>:{' '}
                        <span className="text-emerald-300">&quot;{apiBase}&quot;</span>,
                        {'\n  '}
                        <span className="text-sky-200">apiKey</span>:{' '}
                        <span className="text-emerald-300">&quot;{displayKeyPlaceholder}&quot;</span>,
                        {'\n}'});
                        {'\n\n'}
                        <span className="text-rose-400">await</span>{' '}
                        <span className="text-white">client.posts.list</span>({'{'}
                        {'\n  '}
                        <span className="text-sky-200">collection</span>:{' '}
                        <span className="text-emerald-300">&quot;{activeCollection}&quot;</span>,
                        {'\n  '}
                        <span className="text-sky-200">format</span>:{' '}
                        <span className="text-emerald-300">&quot;markdown&quot;</span>,
                        {'\n  '}
                        <span className="text-sky-200">includeContent</span>:{' '}
                        <span className="text-amber-300">true</span>,
                        {'\n}'});
                      </code>
                    </pre>
                  )}

                  {codeTab === 'nextjs' && (
                    <pre className="text-slate-200">
                      <code>
                        <span className="text-sky-200/45">{'// Next.js App Router — 60s ISR'}</span>
                        {'\n'}
                        <span className="text-rose-400">const</span>{' '}
                        <span className="text-sky-300">res</span> ={' '}
                        <span className="text-rose-400">await</span>{' '}
                        <span className="text-white">fetch</span>(
                        {'\n  '}
                        <span className="text-emerald-300">&quot;{apiBase}/posts/{activeSlug}&quot;</span>,
                        {'\n  { '}
                        <span className="text-sky-200">headers</span>: {'{ '}
                        <span className="text-sky-200">Authorization</span>:{' '}
                        <span className="text-emerald-300">&quot;Bearer {displayKeyPlaceholder}&quot;</span>
                        {' }'},
                        {'\n    '}
                        <span className="text-sky-200">next</span>: {'{ '}
                        <span className="text-sky-200">revalidate</span>:{' '}
                        <span className="text-amber-300">60</span>
                        {' }'}
                        {'\n  }'}
                        {'\n'});
                        {'\n'}
                        <span className="text-rose-400">const</span> {'{ '}
                        <span className="text-sky-300">data</span>
                        {' }'} = <span className="text-rose-400">await</span> res.json();
                      </code>
                    </pre>
                  )}

                  {codeTab === 'curl' && (
                    <pre className="text-slate-200">
                      <code>
                        <span className="text-rose-400">curl</span> -s{' '}
                        <span className="text-emerald-300">
                          &quot;{apiBase}/posts?collection={activeCollection}&amp;limit=10&quot;
                        </span>{' '}
                        \
                        {'\n  '}-H{' '}
                        <span className="text-sky-300">
                          &quot;Authorization: Bearer {displayKeyPlaceholder}&quot;
                        </span>{' '}
                        \
                        {'\n  '}-H{' '}
                        <span className="text-sky-300">&quot;Accept: application/json&quot;</span>
                      </code>
                    </pre>
                  )}
                </div>

                {/* Quiet Footer inside Code Card */}
                <div className="px-5 py-2.5 border-t border-white/[0.08] bg-[#0c0e13] flex items-center justify-between gap-3 text-[11px] text-slate-400">
                  <span className="truncate font-mono">
                    {codeTab === 'canvas-sdk'
                      ? 'Hosted ESM · /sdk/jottinglabs-canvas.js + .d.ts'
                      : latestPost
                      ? `Live slug: /posts/${latestPost.slug}`
                      : 'OpenAPI 3.1 · JSON, Markdown & RSS'}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      codeTab === 'canvas-sdk'
                        ? onOpenDocs('canvas-sandbox', 'canvas')
                        : onOpenDocs('playground')
                    }
                    className="inline-flex items-center gap-1 text-sky-300 hover:text-white font-medium whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <span>{codeTab === 'canvas-sdk' ? 'Launch sandbox' : 'Test live'}</span>
                    <ArrowUpRight className="w-3 h-3" />
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* ROW 1.5: Visual Showcase of Embeddable UI Components (Canvas, Toolbox, LaTeX, Code/Tables, Diagrams & Usage Profile) */}
          <div className="px-6 sm:px-10 lg:px-12 py-10 sm:py-12 border-b border-white/[0.1] bg-[#040508] space-y-6">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
              <div className="space-y-1.5 max-w-2xl">
                <div className="text-xs font-mono text-sky-300">
                  Visual Component Surface · Ready to Embed
                </div>
                <h3 className="text-xl sm:text-2xl font-semibold text-white tracking-tight">
                  See every UI component your app can{' '}
                  <SketchyCircleHighlight
                    color="amber"
                    surface="dark"
                    reducedMotion={rm}
                  >
                    <span>embed</span>
                  </SketchyCircleHighlight>
                </h3>
                <p className="text-sm text-sky-100/70 leading-relaxed">
                  Click any component card to launch it inside our live iframe sandbox, or inspect the SDK reference and plan-based Developer Usage Profile quotas.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-4 shrink-0">
                <ComicHighlightText
                  prefix="Pick a card,"
                  highlight="break stuff!"
                  color="rose"
                  surface="dark"
                  rotateClass="-rotate-2"
                  reducedMotion={rm}
                />
                <button
                  type="button"
                  onClick={() => onOpenDocs('canvas-sdk')}
                  className="text-xs font-medium text-sky-300 hover:text-white inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <span>Read SDK &amp; Bridge Guide</span>
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <UiComponentGallery
              excludeIds={['usage-profile', 'code', 'diagram']}
              onTryWidget={(widget) => onOpenDocs('canvas-sandbox', widget)}
              onOpenDocs={() => onOpenDocs('canvas-api')}
            />
          </div>

          {/* ROW 2: Research Feeds & Real-time OpenAPI (Left) + Angled Architectural Endpoint Stack (Right) */}
          <div className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-white/[0.1]">
            {/* Row 2 Left */}
            <div className="lg:col-span-6 px-6 sm:px-10 lg:px-12 py-9 sm:py-11 flex flex-col justify-between gap-8 bg-black">
              <div className="space-y-3.5 max-w-lg">
                <h3 className="text-xl sm:text-2xl font-semibold text-white tracking-tight">
                  Research Feeds &amp; OpenAPI
                </h3>
                <p className="text-sm sm:text-[15px] text-sky-100/75 leading-relaxed">
                  Powered by our{' '}
                  <button
                    type="button"
                    onClick={() => onOpenDocs('endpoints')}
                    className="text-sky-100 underline decoration-sky-300/60 underline-offset-4 hover:text-white transition-colors cursor-pointer"
                  >
                    OpenAPI 3.1 specification
                  </button>
                  . Low latency delivery supporting JSON Feed 1.1, RSS 2.0 XML, raw YAML-frontmatter Markdown, and real-time Server-Sent Events.
                </p>
              </div>

              <div className="space-y-4">
                <div className="space-y-1">
                  <div className="text-sm font-semibold text-white">JottingLabs Stream v{catalog.apiVersion}</div>
                  <p className="text-xs sm:text-[13px] text-sky-100/65 tabular-nums">
                    {catalog.publishedCount} published {catalog.publishedCount === 1 ? 'document' : 'documents'} ·{' '}
                    {catalog.activeApiKeysCount} active {catalog.activeApiKeysCount === 1 ? 'key' : 'keys'} ·{' '}
                    {catalog.totalApiRequests} API {catalog.totalApiRequests === 1 ? 'request' : 'requests'} served
                  </p>
                </div>

                {catalog.latestPosts.length > 0 && (
                  <div className="pt-2 border-t border-sky-200/[0.1] flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-sky-200/70">
                    <span className="text-sky-200/50">Latest live:</span>
                    {catalog.latestPosts.slice(0, 2).map((post) => (
                      <button
                        key={post.id}
                        type="button"
                        onClick={() => onOpenDocs('overview')}
                        className="font-mono text-sky-200 hover:text-white transition-colors truncate max-w-[220px] cursor-pointer"
                      >
                        /posts/{post.slug}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Row 2 Right: Solid Black Diagonal Architectural Stack Visual */}
            <div
              className="lg:col-span-6 relative min-h-[270px] sm:min-h-[300px] overflow-hidden bg-[#040406] flex items-center justify-center p-6"
              aria-label="JottingLabs API endpoints visual stack"
            >
              {/* Comical Corner Callout Pointing at the Angled Live Endpoint Stack */}
              <div className="absolute left-5 top-4 z-20 hidden sm:block">
                <ComicInlineCallout
                  prefix="Real live endpoints,"
                  highlight="zero mocks!"
                  color="amber"
                  surface="dark"
                  direction="right-down"
                  arrowPosition="after"
                  rotateClass="-rotate-2"
                  reducedMotion={rm}
                  onClick={() => onOpenDocs('endpoints')}
                />
              </div>

              {/* Subtle Diagonal Architectural Hairlines */}
              <svg
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 w-full h-full opacity-35"
                viewBox="0 0 600 320"
                preserveAspectRatio="none"
              >
                <line x1="170" y1="0" x2="600" y2="250" stroke="rgba(186,230,253,0.14)" strokeWidth="1" />
                <line x1="560" y1="0" x2="60" y2="320" stroke="rgba(186,230,253,0.14)" strokeWidth="1" />
                <line x1="340" y1="0" x2="0" y2="220" stroke="rgba(186,230,253,0.08)" strokeWidth="1" />
              </svg>

              {/* Soft Radial Glow (no expensive CSS blur filter) */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute w-80 h-80 rounded-full"
                style={{
                  background:
                    'radial-gradient(circle, rgba(56,189,248,0.16) 0%, rgba(37,99,235,0.06) 45%, transparent 72%)',
                }}
              />

              {/* Tilted Architectural Layers */}
              <div
                className="relative w-full max-w-[460px] flex flex-col gap-3.5 select-none"
                style={{ transform: 'rotate(-24deg) translateY(14px) translateX(8px)' }}
              >
                {/* Layer 1: Highlighted Top Bar (mirrors reference prominent white bar) */}
                <motion.button
                  type="button"
                  key={`primary-bar-${eventSeq}`}
                  initial={rm ? false : { x: -6, opacity: 0.9 }}
                  animate={{ x: 0, opacity: 1 }}
                  whileHover={rm ? undefined : { x: 8 }}
                  transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
                  onClick={() => onOpenDocs('endpoints')}
                  className="w-full px-5 py-3.5 rounded-xl bg-white hover:bg-sky-50 text-slate-950 shadow-[0_14px_34px_rgba(0,0,0,0.65)] border border-white flex items-center justify-between gap-4 cursor-pointer text-left"
                >
                  <span className="font-mono text-xs text-slate-500 tabular-nums truncate">
                    {latestKey ? latestKey.maskedKey : 'GET /api/v1/posts'}
                  </span>
                  <span className="text-sm font-bold tracking-tight text-slate-950 whitespace-nowrap shrink-0">
                    JottingLabs API
                  </span>
                </motion.button>

                {/* Layer 2 */}
                <motion.button
                  type="button"
                  whileHover={rm ? undefined : { x: 6 }}
                  transition={{ duration: 0.18 }}
                  onClick={() => onOpenDocs('endpoints')}
                  className="w-[88%] px-5 py-3 rounded-xl bg-[#10131a] hover:bg-[#161b26] border border-white/[0.14] flex items-center justify-between gap-3 cursor-pointer text-left transition-colors"
                >
                  <span className="font-mono text-[11px] text-sky-300/80 truncate">
                    ?format=markdown
                  </span>
                  <span className="text-xs font-semibold text-white whitespace-nowrap shrink-0">
                    Markdown + KaTeX
                  </span>
                </motion.button>

                {/* Layer 3 */}
                <motion.button
                  type="button"
                  whileHover={rm ? undefined : { x: 6 }}
                  transition={{ duration: 0.18 }}
                  onClick={() => onOpenDocs('endpoints')}
                  className="w-[74%] px-5 py-2.5 rounded-xl bg-[#0c0e14] hover:bg-[#131722] border border-white/[0.11] flex items-center justify-between gap-3 cursor-pointer text-left transition-colors"
                >
                  <span className="font-mono text-[11px] text-slate-400 truncate">
                    /feed.json · /rss.xml
                  </span>
                  <span className="text-xs font-medium text-slate-200 whitespace-nowrap shrink-0">
                    Syndication Feeds
                  </span>
                </motion.button>

                {/* Layer 4 */}
                <motion.button
                  type="button"
                  whileHover={rm ? undefined : { x: 6 }}
                  transition={{ duration: 0.18 }}
                  onClick={() => onOpenDocs('playground')}
                  className="w-[60%] px-5 py-2.5 rounded-xl bg-[#090b10] hover:bg-[#11151f] border border-white/[0.09] flex items-center justify-between gap-3 cursor-pointer text-left transition-colors"
                >
                  <span className="font-mono text-[11px] text-slate-500 truncate">
                    /api/v1/stream
                  </span>
                  <span className="text-xs font-medium text-slate-300 whitespace-nowrap shrink-0">
                    Realtime SSE
                  </span>
                </motion.button>
              </div>
            </div>
          </div>
        </motion.div>
      </div>
    </section>
  );
};
