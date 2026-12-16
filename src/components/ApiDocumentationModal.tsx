import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Blocks,
  BookOpen,
  Check,
  Code2,
  Copy,
  ExternalLink,
  Image as ImageIcon,
  KeyRound,
  Layers,
  Play,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Terminal,
  X,
} from 'lucide-react';
import type { PublicApiCatalogSnapshot } from '../types';
import type { RealtimeStreamState } from '../hooks/usePublicApiCatalog';
import {
  CANVAS_PLAN_QUOTAS,
  CANVAS_WIDGET_CATALOG,
  type CanvasWidgetType,
} from '../utils/canvasApiConfig';
import {
  mountJottingCanvas,
  type MountedCanvasController,
  type CanvasDocumentPayload,
} from '../sdk/jottingCanvasSdk';
import { UiComponentGallery } from './UiComponentGallery';

export type ApiDocsSectionId =
  | 'canvas-gallery'
  | 'canvas-api'
  | 'canvas-sdk'
  | 'canvas-sandbox'
  | 'overview'
  | 'authentication'
  | 'endpoints'
  | 'quickstart'
  | 'playground'
  | 'errors';

interface ApiDocumentationModalProps {
  isOpen: boolean;
  initialSection?: ApiDocsSectionId;
  initialSandboxWidget?: CanvasWidgetType;
  onClose: () => void;
  catalog?: PublicApiCatalogSnapshot;
  streamState?: RealtimeStreamState;
  onGetStarted?: (mode: 'login' | 'signup') => void;
}

type SnippetLang = 'typescript' | 'nextjs' | 'astro' | 'python' | 'curl';
type CanvasSdkTab = 'react' | 'nextjs-server' | 'vanilla-html';

const CANVAS_NAV_ITEMS: Array<{ id: ApiDocsSectionId; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'canvas-gallery', label: 'UI Component Gallery', icon: ImageIcon },
  { id: 'canvas-api', label: 'Canvas & Widgets API', icon: Blocks },
  { id: 'canvas-sdk', label: 'Canvas SDK & Bridge', icon: Code2 },
  { id: 'canvas-sandbox', label: 'Live Embed Sandbox', icon: Sparkles },
];

const DOC_NAV_ITEMS: Array<{ id: ApiDocsSectionId; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'overview', label: 'CMS API Overview', icon: BookOpen },
  { id: 'authentication', label: 'Authentication & Keys', icon: KeyRound },
  { id: 'endpoints', label: 'CMS Endpoints', icon: Layers },
  { id: 'quickstart', label: 'CMS Framework Guides', icon: Code2 },
  { id: 'playground', label: 'Live API Explorer', icon: Play },
  { id: 'errors', label: 'Status Codes & Security', icon: ShieldCheck },
];

const FALLBACK_CATALOG: PublicApiCatalogSnapshot = {
  apiVersion: '1.0.0',
  status: 'operational',
  publishedCount: 0,
  activeApiKeysCount: 0,
  totalApiRequests: 0,
  rateLimitPerMinute: 120,
  collectionCounts: {
    blog: 0,
    research: 0,
    'case-study': 0,
    changelog: 0,
  },
  latestPosts: [],
  latestKeys: [],
  lastEvent: null,
};

interface EndpointSpec {
  method: 'GET';
  path: string;
  auth: 'Public' | 'API Key Required';
  summary: string;
  params: Array<{ name: string; type: string; desc: string }>;
  sampleResponse: string;
}

export const ApiDocumentationModal: React.FC<ApiDocumentationModalProps> = ({
  isOpen,
  initialSection = 'canvas-gallery',
  initialSandboxWidget = 'canvas',
  onClose,
  catalog: rawCatalog,
  streamState = 'live',
  onGetStarted,
}) => {
  const catalog = rawCatalog || FALLBACK_CATALOG;
  const [activeSection, setActiveSection] = useState<ApiDocsSectionId>(initialSection);
  const [snippetLang, setSnippetLang] = useState<SnippetLang>('typescript');
  const [canvasSdkTab, setCanvasSdkTab] = useState<CanvasSdkTab>('react');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Live Embed Sandbox state
  const [sandboxWidget, setSandboxWidget] = useState<CanvasWidgetType>(initialSandboxWidget);
  const [sandboxToolbox, setSandboxToolbox] = useState<boolean>(true);
  const [sandboxReadOnly, setSandboxReadOnly] = useState<boolean>(false);
  const [sandboxTheme, setSandboxTheme] = useState<'dark' | 'light'>('dark');
  const [sandboxAuthMode, setSandboxAuthMode] = useState<'sandbox' | 'session'>('sandbox');
  const [sandboxSessionToken, setSandboxSessionToken] = useState<string>('');
  const [sandboxCodeLang, setSandboxCodeLang] = useState<'react' | 'vanilla' | 'html'>('react');
  const [sandboxEvents, setSandboxEvents] = useState<Array<{ time: string; event: string; detail: string }>>([]);
  const [sandboxSnapshotJson, setSandboxSnapshotJson] = useState<string | null>(null);
  const sandboxContainerRef = useRef<HTMLDivElement | null>(null);
  const sandboxControllerRef = useRef<MountedCanvasController | null>(null);

  // Interactive Live Explorer state
  const [explorerPath, setExplorerPath] = useState<string>('/canvas/widgets');
  const [explorerApiKey, setExplorerApiKey] = useState<string>('');
  const [explorerLoading, setExplorerLoading] = useState(false);
  const [explorerResult, setExplorerResult] = useState<{
    status: number;
    latencyMs: number;
    contentType: string;
    body: string;
  } | null>(null);

  useEffect(() => {
    if (isOpen) {
      setActiveSection(initialSection);
    }
  }, [isOpen, initialSection]);

  useEffect(() => {
    if (isOpen && initialSandboxWidget) {
      setSandboxWidget(initialSandboxWidget);
    }
  }, [isOpen, initialSandboxWidget]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://your-jottinglabs-app.app';
  const apiBaseUrl = `${origin}/api/v1`;
  const featuredPost = catalog.latestPosts[0];
  const sampleSlug = featuredPost?.slug || 'harmonic-systems-analysis';
  const sampleCollection = featuredPost?.collection || 'research';
  const newestKey = catalog.latestKeys[0];

  const appendSandboxEvent = (event: string, detail: string) => {
    const now = new Date();
    const time = now.toLocaleTimeString([], { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' });
    setSandboxEvents((prev) => [{ time, event, detail }, ...prev].slice(0, 14));
  };

  useEffect(() => {
    if (!isOpen || activeSection !== 'canvas-sandbox') {
      sandboxControllerRef.current?.destroy();
      sandboxControllerRef.current = null;
      return;
    }
    const hostEl = sandboxContainerRef.current;
    if (!hostEl) return;

    const trimmedToken = sandboxSessionToken.trim();
    const useLiveSession = sandboxAuthMode === 'session' && trimmedToken.length > 0;

    setSandboxSnapshotJson(null);
    appendSandboxEvent(
      'mount',
      `Mounting "${sandboxWidget}" (${useLiveSession ? 'live sessionToken' : 'sandbox preview'}, toolbox=${
        sandboxToolbox ? 'on' : 'off'
      }, theme=${sandboxTheme})`
    );

    const controller = mountJottingCanvas(hostEl, {
      baseUrl: origin,
      ...(useLiveSession ? { sessionToken: trimmedToken } : { sandbox: true }),
      widget: sandboxWidget,
      toolbox: sandboxToolbox,
      readOnly: sandboxReadOnly,
      theme: sandboxTheme,
      height: 520,
      onReady: (meta) => {
        appendSandboxEvent('ready', `Bridge handshake verified · widget=${meta.widget} v${meta.version}`);
      },
      onChange: (doc: CanvasDocumentPayload) => {
        appendSandboxEvent('change', `"${doc.title}" · ${doc.blocks?.length || 0} blocks`);
      },
      onSave: (doc: CanvasDocumentPayload) => {
        appendSandboxEvent('save', `Saved "${doc.title}" (${doc.blocks?.length || 0} blocks)`);
        setSandboxSnapshotJson(JSON.stringify(doc, null, 2));
      },
      onSelectionChange: (sel) => {
        appendSandboxEvent('selectionChange', sel.blockId ? `Focused block ${sel.blockId}` : 'Selection cleared');
      },
      onError: (err) => {
        appendSandboxEvent('error', `${err.code}: ${err.message}`);
      },
    });

    sandboxControllerRef.current = controller;
    return () => {
      controller.destroy();
      if (sandboxControllerRef.current === controller) {
        sandboxControllerRef.current = null;
      }
    };
  }, [isOpen, activeSection, sandboxWidget, sandboxReadOnly, sandboxAuthMode, sandboxSessionToken, origin]);

  const handleSandboxToggleToolbox = async (next: boolean) => {
    setSandboxToolbox(next);
    if (sandboxControllerRef.current) {
      try {
        await sandboxControllerRef.current.toggleToolbox(next);
        appendSandboxEvent('rpc:toggleToolbox', `Set floating toolbox = ${next ? 'visible' : 'hidden'}`);
      } catch (e: any) {
        appendSandboxEvent('error', e?.message || 'RPC toggleToolbox failed');
      }
    }
  };

  const handleSandboxSetTheme = async (next: 'dark' | 'light') => {
    setSandboxTheme(next);
    if (sandboxControllerRef.current) {
      try {
        await sandboxControllerRef.current.setTheme(next);
        appendSandboxEvent('rpc:setTheme', `Switched embed theme to ${next}`);
      } catch (e: any) {
        appendSandboxEvent('error', e?.message || 'RPC setTheme failed');
      }
    }
  };

  const handleSandboxInsertSample = async (kind: 'latex' | 'code' | 'diagram' | 'table' | 'callout') => {
    if (!sandboxControllerRef.current) return;
    try {
      if (kind === 'latex') {
        await sandboxControllerRef.current.insertBlock({
          type: 'latex',
          content: '\\int_{0}^{\\infty} e^{-x^2}\\,dx = \\frac{\\sqrt{\\pi}}{2}',
        });
        appendSandboxEvent('rpc:insertBlock', 'Inserted KaTeX Gaussian integral block');
      } else if (kind === 'code') {
        await sandboxControllerRef.current.insertBlock({
          type: 'code',
          language: 'javascript',
          content: 'export const computeEnergy = (massKg, c = 299792458) => massKg * c * c;',
        });
        appendSandboxEvent('rpc:insertBlock', 'Inserted JavaScript code block');
      } else if (kind === 'diagram') {
        await sandboxControllerRef.current.insertBlock({
          type: 'diagram',
          content: 'graph LR\n  HostApp[External App] -->|POST /canvas/sessions| API[JottingLabs API]\n  API -->|sessionToken| Bridge[postMessage Bridge]\n  Bridge --> Canvas[Embedded Widget]',
        });
        appendSandboxEvent('rpc:insertBlock', 'Inserted Mermaid architecture diagram block');
      } else if (kind === 'table') {
        await sandboxControllerRef.current.insertBlock({
          type: 'table',
          content: '| Capability | Sandbox | Live Session |\n| --- | --- | --- |\n| Origin Verified | Yes | Yes |\n| Quota Tracked | No | Yes |\n| Custom Widgets | All 7 | Plan Scoped |',
        });
        appendSandboxEvent('rpc:insertBlock', 'Inserted Markdown comparison table block');
      } else {
        await sandboxControllerRef.current.insertBlock({
          type: 'callout',
          content: 'Host RPC Note: Any external app can push structured blocks into the embedded canvas without reloading the iframe.',
        });
        appendSandboxEvent('rpc:insertBlock', 'Inserted callout block');
      }
    } catch (e: any) {
      appendSandboxEvent('error', e?.message || 'RPC insertBlock failed');
    }
  };

  const handleSandboxLoadSpecPreset = async () => {
    if (!sandboxControllerRef.current) return;
    try {
      await sandboxControllerRef.current.setDocument({
        title: 'Embedded Physics & Systems Spec',
        blocks: [
          {
            id: 'preset-h1',
            type: 'heading',
            content: 'Embedded SDK Interactive Specification',
          },
          {
            id: 'preset-p1',
            type: 'paragraph',
            content: 'This document was injected live from the host application via controller.setDocument() over the origin-verified postMessage bridge.',
          },
          {
            id: 'preset-math',
            type: 'latex',
            content: 'i\\hbar \\frac{\\partial}{\\partial t}\\Psi(r,t) = \\hat{H}\\Psi(r,t)',
          },
          {
            id: 'preset-code',
            type: 'code',
            language: 'python',
            content: 'def normalize(vec):\n    norm = sum(x * x for x in vec) ** 0.5\n    return [round(x / norm, 4) for x in vec]\n\nprint(normalize([3, 4]))',
          },
        ],
      });
      appendSandboxEvent('rpc:setDocument', 'Loaded 4-block interactive engineering spec preset');
    } catch (e: any) {
      appendSandboxEvent('error', e?.message || 'RPC setDocument failed');
    }
  };

  const handleSandboxReadDocument = async () => {
    if (!sandboxControllerRef.current) return;
    try {
      const doc = await sandboxControllerRef.current.getDocument();
      setSandboxSnapshotJson(JSON.stringify(doc, null, 2));
      appendSandboxEvent('rpc:getDocument', `Fetched ${doc.blocks?.length || 0} structured blocks`);
    } catch (e: any) {
      appendSandboxEvent('error', e?.message || 'RPC getDocument failed');
    }
  };

  const dynamicSandboxSnippets = useMemo<Record<'react' | 'vanilla' | 'html', string>>(() => {
    const authLine =
      sandboxAuthMode === 'session'
        ? `sessionToken: '<session_token_from_POST_/api/v1/canvas/sessions>',`
        : `sessionToken, // Swap with sandbox: true for local UI previews`;

    return {
      react: `import { useEffect, useRef } from 'react';
import { mountJottingCanvas } from '${origin}/sdk/jottinglabs-canvas.js';

export function JottingWidgetEmbed({ sessionToken }: { sessionToken: string }) {
  const hostRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!hostRef.current) return;
    const controller = mountJottingCanvas(hostRef.current, {
      baseUrl: '${origin}',
      ${authLine}
      widget: '${sandboxWidget}',
      toolbox: ${sandboxToolbox},
      readOnly: ${sandboxReadOnly},
      theme: '${sandboxTheme}',
      height: 520,
      onReady: ({ widget }) => console.log('Ready:', widget),
      onChange: (doc) => console.log('Blocks updated:', doc.blocks.length),
      onSave: (doc) => fetch('/api/notes', { method: 'POST', body: JSON.stringify(doc) }),
    });
    return () => controller.destroy();
  }, [sessionToken]);

  return <div ref={hostRef} className="w-full rounded-xl overflow-hidden" />;
}`,
      vanilla: `import { mountJottingCanvas } from '${origin}/sdk/jottinglabs-canvas.js';

const controller = mountJottingCanvas(document.getElementById('jotting-host'), {
  baseUrl: '${origin}',
  ${sandboxAuthMode === 'session' ? authLine : `sessionToken: '<minted_session_token>',`}
  widget: '${sandboxWidget}',
  toolbox: ${sandboxToolbox},
  readOnly: ${sandboxReadOnly},
  theme: '${sandboxTheme}',
  height: 520,
  onSave: (doc) => console.log('Saved payload:', doc),
});

// Programmatic RPC calls over the origin-verified bridge:
await controller.toggleToolbox(${!sandboxToolbox});
const snapshot = await controller.getDocument();`,
      html: `<div id="jotting-host" style="min-height: 520px; border-radius: 12px; overflow: hidden;"></div>
<script type="module">
  import { mountJottingCanvas } from '${origin}/sdk/jottinglabs-canvas.js';

  mountJottingCanvas(document.getElementById('jotting-host'), {
    baseUrl: '${origin}',
    ${sandboxAuthMode === 'session' ? authLine : `sandbox: true, // Replace with sessionToken in production`}
    widget: '${sandboxWidget}',
    toolbox: ${sandboxToolbox},
    readOnly: ${sandboxReadOnly},
    theme: '${sandboxTheme}',
    height: 520,
  });
</script>`,
    };
  }, [origin, sandboxWidget, sandboxToolbox, sandboxReadOnly, sandboxTheme, sandboxAuthMode, sandboxSessionToken]);

  const canvasSdkSnippets = useMemo<Record<CanvasSdkTab, string>>(
    () => ({
      react: `import { useEffect, useRef } from 'react';
import { mountJottingCanvas } from '@jottinglabs/canvas-sdk';
// Or load the hosted ESM bundle directly:
// import { mountJottingCanvas } from '${origin}/sdk/jottinglabs-canvas.js';

export function EmbeddedDocumentWorkspace({ sessionToken }: { sessionToken: string }) {
  const hostRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!hostRef.current) return;
    const canvas = mountJottingCanvas(hostRef.current, {
      baseUrl: '${origin}',
      sessionToken,
      widget: 'canvas', // 'canvas' | 'latex' | 'code' | 'table' | 'callout' | 'diagram' | 'mindmap'
      toolbox: true,
      theme: 'dark',
      height: 620,
      onReady: ({ widget }) => console.log('JottingLabs mounted:', widget),
      onChange: (doc) => console.log('Live blocks:', doc.blocks.length),
      onSave: async (doc) => {
        await fetch('/api/save-notes', { method: 'POST', body: JSON.stringify(doc) });
      },
    });

    return () => canvas.destroy();
  }, [sessionToken]);

  return <div ref={hostRef} className="w-full rounded-xl overflow-hidden" />;
}`,
      'nextjs-server': `// 1. Server route: app/api/jotting-session/route.ts
// Keep your jl_canvas_ API key strictly on the server (Pro, Team, or Developer plan).
import { NextResponse } from 'next/server';
import { createCanvasClient } from '@jottinglabs/canvas-sdk';

const canvasClient = createCanvasClient({
  baseUrl: '${origin}',
  apiKey: process.env.JOTTINGLABS_CANVAS_KEY!, // Never expose to client bundles
});

export async function POST(req: Request) {
  const { widget = 'canvas', documentId } = await req.json();

  const { data } = await canvasClient.sessions.create({
    widget,
    allowedOrigin: process.env.NEXT_PUBLIC_APP_ORIGIN!,
    documentId,
    toolboxEnabled: true,
    theme: 'dark',
    ttlSeconds: 3600,
  });

  // Return ONLY the short-lived, origin-locked sessionToken to your browser
  return NextResponse.json({ sessionToken: data.sessionToken, expiresAt: data.expiresAt });
}`,
      'vanilla-html': `<!-- Drop JottingLabs widgets into any web app with zero build step -->
<div id="jotting-widget" style="max-width: 960px; margin: 0 auto;"></div>

<script type="module">
  import { mountJottingCanvas } from '${origin}/sdk/jottinglabs-canvas.js';

  // Fetch a short-lived sessionToken from your own backend route
  const { sessionToken } = await fetch('/api/jotting-session', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ widget: 'latex' }),
  }).then((r) => r.json());

  const controller = mountJottingCanvas(document.getElementById('jotting-widget'), {
    baseUrl: '${origin}',
    sessionToken,
    widget: 'latex',
    toolbox: true,
    height: 520,
    onSave: (doc) => console.log('Saved equation payload:', doc),
  });

  // Programmatic RPC control over origin-verified postMessage:
  // await controller.insertBlock({ type: 'math', content: 'E = mc^2' });
  // const snapshot = await controller.getDocument();
</script>`,
    }),
    [origin]
  );

  const copyText = async (id: string, text: string) => {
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
    setCopiedId(id);
    window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
  };

  const endpointSpecs = useMemo<EndpointSpec[]>(
    () => [
      {
        method: 'GET',
        path: '/api/v1/posts',
        auth: 'API Key Required',
        summary: 'List published blog posts, research findings, case studies, and changelogs with filtering, search, sorting, and pagination.',
        params: [
          { name: 'collection', type: 'string', desc: 'all | blog | research | case-study | changelog' },
          { name: 'tag', type: 'string', desc: 'Filter by exact tag (case-insensitive)' },
          { name: 'featured', type: 'boolean', desc: 'true or false' },
          { name: 'search', type: 'string', desc: 'Search title, excerpt, and tags' },
          { name: 'sort', type: 'string', desc: 'published_desc | published_asc | updated_desc | title_asc' },
          { name: 'limit / offset', type: 'integer', desc: 'Pagination window (default 20, max 100)' },
          { name: 'include_content', type: 'boolean', desc: 'Include full markdown and ContentBlock[] inline (default false)' },
        ],
        sampleResponse: JSON.stringify(
          {
            data: [
              {
                id: featuredPost?.id || 'cms_a1b2c3d4',
                slug: sampleSlug,
                title: featuredPost?.title || 'Harmonic Systems & Research Synthesis',
                collection: sampleCollection,
                excerpt: featuredPost?.excerpt || 'Published directly from JottingLabs workspace blocks.',
                tags: featuredPost?.tags?.length ? featuredPost.tags : ['research', 'systems'],
                readingTimeMinutes: featuredPost?.readingTimeMinutes || 4,
                publishedAt: featuredPost?.publishedAt || new Date().toISOString(),
              },
            ],
            pagination: { total: Math.max(1, catalog.publishedCount), limit: 20, offset: 0, hasMore: false },
            meta: { apiVersion: '1.0', collection: 'all' },
          },
          null,
          2
        ),
      },
      {
        method: 'GET',
        path: '/api/v1/posts/:slugOrId',
        auth: 'API Key Required',
        summary: 'Fetch a single published document by slug, CMS ID, or source document ID. Supports JSON (with TOC, Markdown, and ContentBlock[]) or raw YAML-frontmatter Markdown.',
        params: [
          { name: 'slugOrId', type: 'path', desc: 'Published post slug (e.g., ' + sampleSlug + ') or CMS entry ID' },
          { name: 'format', type: 'query', desc: 'json (default) or markdown (returns text/markdown with YAML frontmatter)' },
        ],
        sampleResponse: `---\ntitle: "${featuredPost?.title || 'Harmonic Systems & Research Synthesis'}"\nslug: "${sampleSlug}"\ncollection: "${sampleCollection}"\nauthor: "${featuredPost?.authorName || 'JottingLabs Author'}"\n---\n\n## Overview\nCompiled Markdown with KaTeX math and fenced code blocks.`,
      },
      {
        method: 'GET',
        path: '/api/v1/collections',
        auth: 'API Key Required',
        summary: 'Returns available CMS collections scoped to your API key along with live published document counts.',
        params: [],
        sampleResponse: JSON.stringify(
          {
            data: [
              { id: 'blog', name: 'Blog Posts', count: catalog.collectionCounts.blog },
              { id: 'research', name: 'Research Findings', count: catalog.collectionCounts.research },
              { id: 'case-study', name: 'Case Studies', count: catalog.collectionCounts['case-study'] },
              { id: 'changelog', name: 'Changelogs', count: catalog.collectionCounts.changelog },
            ],
          },
          null,
          2
        ),
      },
      {
        method: 'GET',
        path: '/api/v1/tags',
        auth: 'API Key Required',
        summary: 'Returns all tags across published posts with slugified keys and frequency counts.',
        params: [],
        sampleResponse: JSON.stringify(
          {
            data: [
              { tag: 'research', slug: 'research', count: Math.max(1, catalog.collectionCounts.research) },
              { tag: 'engineering', slug: 'engineering', count: Math.max(1, catalog.collectionCounts.blog) },
            ],
          },
          null,
          2
        ),
      },
      {
        method: 'GET',
        path: '/api/v1/feed.json',
        auth: 'API Key Required',
        summary: 'Standard JSON Feed 1.1 payload for headless aggregators, mobile readers, and static site rebuilds.',
        params: [],
        sampleResponse: JSON.stringify(
          {
            version: 'https://jsonfeed.org/version/1.1',
            title: 'JottingLabs Publications',
            feed_url: `${apiBaseUrl}/feed.json`,
            items: [{ id: featuredPost?.id || 'cms_1', title: featuredPost?.title || 'Latest Post', url: `${apiBaseUrl}/posts/${sampleSlug}` }],
          },
          null,
          2
        ),
      },
      {
        method: 'GET',
        path: '/api/v1/rss.xml',
        auth: 'API Key Required',
        summary: 'Standard RSS 2.0 XML syndication feed ready for RSS readers, newsletters, and automation triggers.',
        params: [],
        sampleResponse: `<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0">\n  <channel>\n    <title>JottingLabs Publications</title>\n    <link>${origin}</link>\n  </channel>\n</rss>`,
      },
      {
        method: 'GET',
        path: '/api/v1/stream',
        auth: 'Public',
        summary: 'Real-time Server-Sent Events (SSE) stream emitting instant catalog updates whenever the developer provisions/revokes an API key or publishes a CMS document.',
        params: [],
        sampleResponse: `event: catalog\ndata: {"apiVersion":"1.0.0","publishedCount":${catalog.publishedCount},"activeApiKeysCount":${catalog.activeApiKeysCount}}`,
      },
      {
        method: 'GET',
        path: '/api/v1/public-catalog',
        auth: 'Public',
        summary: 'Sanitized live metadata snapshot (published counts, latest published slugs, masked key prefixes). Never returns drafts or raw API secrets.',
        params: [],
        sampleResponse: JSON.stringify(
          {
            apiVersion: catalog.apiVersion,
            status: catalog.status,
            publishedCount: catalog.publishedCount,
            activeApiKeysCount: catalog.activeApiKeysCount,
          },
          null,
          2
        ),
      },
      {
        method: 'GET',
        path: '/api/v1/health & /api/v1/openapi.json',
        auth: 'Public',
        summary: 'Service health check and machine-readable OpenAPI 3.1 schema for typed SDK generation (openapi-typescript, Postman, Swagger).',
        params: [],
        sampleResponse: JSON.stringify(
          {
            status: 'ok',
            service: 'JottingLabs Content Delivery API',
            version: '1.0.0',
            openapi: `${apiBaseUrl}/openapi.json`,
          },
          null,
          2
        ),
      },
    ],
    [apiBaseUrl, catalog, featuredPost, origin, sampleCollection, sampleSlug]
  );

  const snippets = useMemo<Record<SnippetLang, string>>(
    () => ({
      typescript: `// JottingLabs Content Delivery API — TypeScript Client
const BASE_URL = "${apiBaseUrl}";
const API_KEY = process.env.JOTTINGLABS_API_KEY!; // ${newestKey ? `Active channel: ${newestKey.maskedKey}` : 'Mint in Developer CMS Console'}

export async function getPublishedPosts(collection: "all" | "blog" | "research" | "case-study" | "changelog" = "${sampleCollection}") {
  const res = await fetch(\`\${BASE_URL}/posts?collection=\${collection}&limit=12\`, {
    headers: {
      Authorization: \`Bearer \${API_KEY}\`,
      Accept: "application/json",
    },
  });
  if (!res.ok) throw new Error(\`JottingLabs API error: \${res.status}\`);
  return res.json();
}

export async function getPostBySlug(slug = "${sampleSlug}") {
  const res = await fetch(\`\${BASE_URL}/posts/\${encodeURIComponent(slug)}\`, {
    headers: { Authorization: \`Bearer \${API_KEY}\` },
  });
  if (!res.ok) throw new Error(\`Post not found (\${res.status})\`);
  return res.json();
}`,
      nextjs: `// app/research/page.tsx (Next.js App Router with 60s ISR)
export const revalidate = 60;

export default async function ResearchPage() {
  const res = await fetch("${apiBaseUrl}/posts?collection=${sampleCollection}&limit=10", {
    headers: {
      Authorization: \`Bearer \${process.env.JOTTINGLABS_API_KEY}\`,
    },
    next: { revalidate: 60 },
  });

  const { data: posts } = await res.json();

  return (
    <main className="max-w-3xl mx-auto py-12 space-y-8">
      {posts.map((post: any) => (
        <article key={post.id}>
          <h2>{post.title}</h2>
          <p>{post.excerpt}</p>
        </article>
      ))}
    </main>
  );
}`,
      astro: `// Fetch raw Markdown with YAML frontmatter for Astro / MDX pipelines
const response = await fetch(
  "${apiBaseUrl}/posts/${sampleSlug}?format=markdown",
  {
    headers: {
      "X-API-Key": import.meta.env.JOTTINGLABS_API_KEY,
    },
  }
);

const markdownWithFrontmatter = await response.text();
console.log(markdownWithFrontmatter);`,
      python: `import os
import requests

BASE_URL = "${apiBaseUrl}"
HEADERS = {"Authorization": f"Bearer {os.environ['JOTTINGLABS_API_KEY']}"}

# 1. Fetch published research findings
resp = requests.get(f"{BASE_URL}/posts", params={"collection": "${sampleCollection}", "limit": 10}, headers=HEADERS, timeout=15)
resp.raise_for_status()
posts = resp.json()["data"]

# 2. Fetch raw Markdown for a single slug
md = requests.get(f"{BASE_URL}/posts/${sampleSlug}", params={"format": "markdown"}, headers=HEADERS, timeout=15).text
print(f"Loaded {len(posts)} posts; sample length = {len(md)} chars")`,
      curl: `# 1. Public health check (no key required)
curl -s "${apiBaseUrl}/health"

# 2. List published blog posts & research findings
curl -s "${apiBaseUrl}/posts?collection=${sampleCollection}&limit=10" \\
  -H "Authorization: Bearer YOUR_JL_LIVE_KEY"

# 3. Fetch single document as raw YAML-frontmatter Markdown
curl -s "${apiBaseUrl}/posts/${sampleSlug}?format=markdown" \\
  -H "X-API-Key: YOUR_JL_LIVE_KEY"`,
    }),
    [apiBaseUrl, newestKey, sampleCollection, sampleSlug]
  );

  const runExplorerRequest = async (overridePath?: string) => {
    const targetPath = overridePath ?? explorerPath;
    if (overridePath) setExplorerPath(overridePath);
    setExplorerLoading(true);
    const start = performance.now();
    try {
      const headers: Record<string, string> = { Accept: 'application/json, text/markdown, application/xml' };
      if (explorerApiKey.trim()) {
        headers.Authorization = `Bearer ${explorerApiKey.trim()}`;
      }
      const res = await fetch(`/api/v1${targetPath}`, { headers });
      const latencyMs = Math.max(1, Math.round(performance.now() - start));
      const contentType = res.headers.get('content-type') || 'text/plain';
      const raw = await res.text();
      let formatted = raw;
      if (contentType.includes('json')) {
        try {
          formatted = JSON.stringify(JSON.parse(raw), null, 2);
        } catch {
          formatted = raw;
        }
      }
      setExplorerResult({
        status: res.status,
        latencyMs,
        contentType,
        body: formatted,
      });
    } catch (err: any) {
      setExplorerResult({
        status: 0,
        latencyMs: Math.max(1, Math.round(performance.now() - start)),
        contentType: 'text/plain',
        body: err?.message || 'Network request failed.',
      });
    } finally {
      setExplorerLoading(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[130] bg-black/80 backdrop-blur-md flex items-center justify-center p-3 sm:p-6"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="JottingLabs API Documentation"
    >
      <div
        className="w-full max-w-6xl h-[88vh] rounded-2xl border border-white/[0.08] bg-[#06070a] text-neutral-100 shadow-[0_32px_96px_rgba(0,0,0,0.9)] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Header */}
        <div className="px-5 sm:px-7 py-4 border-b border-white/[0.07] flex items-center justify-between gap-4 shrink-0 bg-[#0a0b0f]">
          <div className="min-w-0">
            <div className="flex items-center gap-2.5 text-[11px] text-neutral-400 font-medium">
              <span>JottingLabs API</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono text-neutral-300">v{catalog.apiVersion}</span>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1.5 text-emerald-400">
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    streamState === 'live' ? 'bg-emerald-400' : 'bg-amber-400'
                  }`}
                />
                <span>{streamState === 'live' ? 'Live' : 'Syncing'}</span>
              </span>
            </div>
            <h2 className="text-base sm:text-lg font-semibold text-white tracking-tight mt-0.5 truncate">
              Canvas &amp; Widgets SDK + Content Delivery API
            </h2>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <a
              href="/api/v1/canvas/openapi.json"
              target="_blank"
              rel="noreferrer"
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/[0.09] hover:bg-white/[0.05] text-xs font-medium text-neutral-200 transition-colors whitespace-nowrap"
            >
              <span>OpenAPI 3.1</span>
              <ExternalLink className="w-3.5 h-3.5 text-neutral-400" />
            </a>
            <a
              href="/sdk/jottinglabs-canvas.d.ts"
              target="_blank"
              rel="noreferrer"
              className="hidden lg:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/[0.09] hover:bg-white/[0.05] text-xs font-medium text-neutral-200 transition-colors whitespace-nowrap"
            >
              <span>SDK Types (.d.ts)</span>
              <ExternalLink className="w-3.5 h-3.5 text-neutral-400" />
            </a>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close API Documentation"
              className="p-2 rounded-lg text-neutral-500 hover:text-white hover:bg-white/[0.06] transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body Layout */}
        <div className="flex-1 min-h-0 flex flex-col md:flex-row">
          {/* Left Navigation Rail */}
          <aside className="md:w-60 shrink-0 border-b md:border-b-0 md:border-r border-white/[0.07] bg-[#0a0b0f] p-3 sm:p-4 flex md:flex-col gap-1 overflow-x-auto md:overflow-y-auto">
            <div className="hidden md:block px-3 pb-1 text-[10px] font-medium uppercase tracking-[0.12em] text-neutral-500">
              Embeddable SDK
            </div>
            {CANVAS_NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = activeSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveSection(item.id)}
                  className={`flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap text-left ${
                    isActive
                      ? 'bg-white/[0.08] text-white'
                      : 'text-neutral-400 hover:text-neutral-100 hover:bg-white/[0.03]'
                  }`}
                >
                  <Icon className={`w-3.5 h-3.5 shrink-0 ${isActive ? 'text-white' : 'text-neutral-500'}`} />
                  <span>{item.label}</span>
                </button>
              );
            })}

            <div className="hidden md:block px-3 pt-4 pb-1 text-[10px] font-medium uppercase tracking-[0.12em] text-neutral-500">
              Content Delivery API
            </div>
            {DOC_NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = activeSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveSection(item.id)}
                  className={`flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap text-left ${
                    isActive
                      ? 'bg-white/[0.08] text-white'
                      : 'text-neutral-400 hover:text-neutral-100 hover:bg-white/[0.03]'
                  }`}
                >
                  <Icon className={`w-3.5 h-3.5 shrink-0 ${isActive ? 'text-white' : 'text-neutral-500'}`} />
                  <span>{item.label}</span>
                </button>
              );
            })}

            <div className="hidden md:block mt-auto pt-4 border-t border-white/[0.07] space-y-2.5 text-xs">
              <div className="text-neutral-500 font-medium">Live Registry</div>
              <div className="space-y-1.5 font-mono tabular-nums text-[11px] text-neutral-400">
                <div className="flex items-center justify-between">
                  <span className="text-sky-200/60">Published docs</span>
                  <span className="text-white font-semibold">{catalog.publishedCount}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-sky-200/60">Active API keys</span>
                  <span className="text-white font-semibold">{catalog.activeApiKeysCount}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-sky-200/60">Rate limit</span>
                  <span className="text-white font-semibold">{catalog.rateLimitPerMinute}/min</span>
                </div>
              </div>
              {onGetStarted && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onGetStarted('login');
                  }}
                  className="w-full mt-2 px-3 py-2 rounded-lg bg-white hover:bg-sky-50 text-slate-950 font-semibold text-xs transition-colors cursor-pointer"
                >
                  Developer Sign In
                </button>
              )}
            </div>
          </aside>

          {/* Main Content Scrollable Pane */}
          <div className="flex-1 min-w-0 overflow-y-auto p-5 sm:p-8 space-y-8 custom-scrollbar">
            {activeSection === 'canvas-gallery' && (
              <div className="space-y-6 max-w-5xl">
                <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                  <div className="space-y-2 max-w-2xl">
                    <div className="text-xs font-mono text-sky-300">
                      Embeddable UI Surface · 7 Production Widgets
                    </div>
                    <h3 className="text-2xl font-semibold text-white tracking-tight">
                      Embeddable Canvas, Floating Toolbox &amp; Widget Visuals
                    </h3>
                    <p className="text-sm text-sky-100/75 leading-relaxed">
                      Drop JottingLabs&apos; block editor, floating formatting toolbox, KaTeX math composer, code &amp; table widgets, and Mermaid/Mindmap canvases straight into your own web application via our iframe SDK and origin-verified bridge.
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setActiveSection('canvas-sandbox')}
                      className="px-3.5 py-2 rounded-lg bg-white hover:bg-sky-50 text-slate-950 font-semibold text-xs inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <Play className="w-3.5 h-3.5" />
                      <span>Open Live Sandbox</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveSection('canvas-sdk')}
                      className="px-3.5 py-2 rounded-lg border border-white/15 bg-white/[0.04] hover:bg-white/[0.1] text-white font-medium text-xs transition-colors cursor-pointer"
                    >
                      SDK Quickstart
                    </button>
                  </div>
                </div>

                <UiComponentGallery
                  compact
                  onTryWidget={(widget) => {
                    setSandboxWidget(widget);
                    setActiveSection('canvas-sandbox');
                  }}
                />
              </div>
            )}

            {activeSection === 'canvas-api' && (
              <div className="space-y-7 max-w-4xl">
                <div className="space-y-2">
                  <div className="text-xs font-mono text-sky-300">
                    REST API v1 · Origin-Locked Embed Sessions &amp; Usage Quotas
                  </div>
                  <h3 className="text-2xl font-semibold text-white tracking-tight">
                    Canvas &amp; Widgets REST API Reference
                  </h3>
                  <p className="text-sm text-sky-100/75 leading-relaxed">
                    Use server-side <code className="font-mono text-sky-300">jl_canvas_</code> API keys to mint short-lived HMAC-SHA256 embed session tokens, persist structured <code className="font-mono text-sky-300">ContentBlock[]</code> documents, and inspect live quota telemetry. Never embed raw API keys in client-side code.
                  </p>
                </div>

                {/* Plan Quota Matrix */}
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-sm font-semibold text-white">Plan-Based API &amp; Embed Quotas</h4>
                    <span className="text-xs text-slate-400">Available on Pro, Team &amp; Developer plans</span>
                  </div>
                  <div className="rounded-xl border border-white/10 bg-[#0A0B0F] overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-white/10 text-slate-400 bg-white/[0.02]">
                        <tr>
                          <th className="px-4 py-2.5 font-medium">Plan</th>
                          <th className="px-4 py-2.5 font-medium text-right">Monthly Requests</th>
                          <th className="px-4 py-2.5 font-medium text-right">Embed Sessions / mo</th>
                          <th className="px-4 py-2.5 font-medium text-right">Rate Limit</th>
                          <th className="px-4 py-2.5 font-medium text-right">Max Keys</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/[0.06] font-mono tabular-nums">
                        {(['free', 'pro', 'team', 'developer'] as const).map((tier) => {
                          const q = CANVAS_PLAN_QUOTAS[tier];
                          return (
                            <tr key={tier} className={q.eligible ? 'text-slate-200' : 'text-slate-500'}>
                              <td className="px-4 py-2.5 font-sans font-semibold text-white">{q.label}</td>
                              <td className="px-4 py-2.5 text-right">
                                {q.eligible ? q.monthlyRequests.toLocaleString() : 'Upgrade required'}
                              </td>
                              <td className="px-4 py-2.5 text-right">
                                {q.eligible ? q.monthlyEmbedSessions.toLocaleString() : '—'}
                              </td>
                              <td className="px-4 py-2.5 text-right">
                                {q.eligible ? `${q.rateLimitPerMinute} req/min` : '—'}
                              </td>
                              <td className="px-4 py-2.5 text-right">{q.eligible ? q.maxActiveKeys : '0'}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Canvas API Endpoints */}
                <div className="space-y-4">
                  {[
                    {
                      method: 'GET',
                      path: '/api/v1/canvas/widgets',
                      auth: 'Public',
                      summary: 'Returns the machine-readable catalog of all 7 embeddable widgets (canvas, latex, code, table, callout, diagram, mindmap), supported postMessage RPC methods, and SDK bundle URLs.',
                      sample: JSON.stringify(
                        {
                          sdkUrl: `${origin}/sdk/jottinglabs-canvas.js`,
                          typesUrl: `${origin}/sdk/jottinglabs-canvas.d.ts`,
                          widgets: CANVAS_WIDGET_CATALOG.slice(0, 3).map((w) => ({
                            id: w.id,
                            name: w.name,
                            defaultHeightPx: w.defaultHeightPx,
                          })),
                        },
                        null,
                        2
                      ),
                    },
                    {
                      method: 'POST',
                      path: '/api/v1/canvas/sessions',
                      auth: 'Canvas API Key (Server-side)',
                      summary: 'Mints a short-lived HMAC-SHA256 embed session token locked to a single allowedOrigin and widget type. Counts toward your plan monthly embed session quota.',
                      sample: JSON.stringify(
                        {
                          request: {
                            widget: 'canvas',
                            allowedOrigin: 'https://your-app.example.com',
                            toolboxEnabled: true,
                            theme: 'dark',
                            ttlSeconds: 3600,
                          },
                          response: {
                            data: {
                              sessionId: 'csess_9a4f8c12',
                              sessionToken: 'eyJ...signed-hmac-token...',
                              embedUrl: `${origin}/?embed=canvas&widget=canvas&session=eyJ...`,
                              expiresAt: new Date(Date.now() + 3600_000).toISOString(),
                            },
                          },
                        },
                        null,
                        2
                      ),
                    },
                    {
                      method: 'GET / POST / PUT',
                      path: '/api/v1/canvas/documents & /api/v1/canvas/documents/:docId',
                      auth: 'Canvas API Key (canvas:read / canvas:write)',
                      summary: 'Create, fetch, list, and update structured JottingLabs documents (title + ContentBlock[]) programmatically from your backend.',
                      sample: JSON.stringify(
                        {
                          title: 'Distributed Consensus Spec',
                          blocks: [
                            { id: 'b1', type: 'heading', headingLevel: 1, content: 'Raft Safety Proof' },
                            { id: 'b2', type: 'math', content: 'Q_1 \\cap Q_2 \\neq \\emptyset' },
                          ],
                        },
                        null,
                        2
                      ),
                    },
                    {
                      method: 'GET / POST / DELETE',
                      path: '/api/v1/canvas/webhooks & /api/v1/canvas/webhooks/:webhookId',
                      auth: 'Canvas API Key (canvas:write)',
                      summary: 'Subscribe external HTTPS endpoints to real-time document.created, document.updated, document.deleted, and session.created events. Every delivery is signed with HMAC-SHA256 in the X-JottingLabs-Signature header (t=<unix>,v1=<hex>).',
                      sample: JSON.stringify(
                        {
                          request: {
                            name: 'Production Sync Listener',
                            url: 'https://api.yourapp.com/webhooks/jottinglabs',
                            events: ['document.updated', 'document.created'],
                            documentIdFilter: null,
                          },
                          webhookHeaders: {
                            'X-JottingLabs-Event': 'document.updated',
                            'X-JottingLabs-Delivery': 'whd_7c9a12b4',
                            'X-JottingLabs-Signature': 't=1760000000,v1=<hmac_sha256_hex>',
                          },
                        },
                        null,
                        2
                      ),
                    },
                    {
                      method: 'GET / POST / DELETE',
                      path: '/api/developer/usage & /api/developer/keys',
                      auth: 'Authenticated User (Pro / Team / Developer)',
                      summary: 'Powers the User Usage Profile dashboard in Settings → Canvas API & Usage: returns 14-day request analytics, widget breakdown, monthly quota utilization, scoped key management, and live webhook delivery logs.',
                      sample: JSON.stringify(
                        {
                          plan: 'pro',
                          monthlyRequestsUsed: 1840,
                          monthlyRequestsLimit: 25000,
                          monthlyEmbedSessionsUsed: 42,
                          monthlyEmbedSessionsLimit: 500,
                        },
                        null,
                        2
                      ),
                    },
                  ].map((ep) => (
                    <div key={ep.path} className="rounded-xl border border-white/10 bg-[#0A0B0F] overflow-hidden">
                      <div className="px-4 py-3 border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-2 bg-[#0E1118]">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="font-mono text-xs font-bold text-sky-300">{ep.method}</span>
                          <code className="font-mono text-xs sm:text-sm text-white break-all">{ep.path}</code>
                        </div>
                        <span className="text-xs text-slate-400">{ep.auth}</span>
                      </div>
                      <div className="p-4 space-y-3">
                        <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">{ep.summary}</p>
                        <pre className="p-3 rounded-lg bg-[#05060A] border border-white/[0.08] font-mono text-[11px] text-sky-100/90 overflow-x-auto leading-relaxed">
                          {ep.sample}
                        </pre>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {activeSection === 'canvas-sdk' && (
              <div className="space-y-7 max-w-4xl">
                <div className="space-y-2">
                  <div className="text-xs font-mono text-sky-300">
                    @jottinglabs/canvas-sdk · Hosted ESM + TypeScript Definitions
                  </div>
                  <h3 className="text-2xl font-semibold text-white tracking-tight">
                    Canvas SDK &amp; Bidirectional postMessage Bridge
                  </h3>
                  <p className="text-sm text-sky-100/75 leading-relaxed">
                    Import directly from <code className="font-mono text-sky-300">{origin}/sdk/jottinglabs-canvas.js</code> (with full typings at <code className="font-mono text-sky-300">/sdk/jottinglabs-canvas.d.ts</code>) to mount any JottingLabs widget inside a sandboxed iframe and control it with typed async RPC methods.
                  </p>
                </div>

                {/* SDK Tabs */}
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#0A0B0F] border border-white/10">
                    {(
                      [
                        { id: 'react', label: 'React / TypeScript' },
                        { id: 'nextjs-server', label: 'Next.js Session Route' },
                        { id: 'vanilla-html', label: 'Vanilla HTML (ESM)' },
                      ] as const
                    ).map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setCanvasSdkTab(t.id)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                          canvasSdkTab === t.id
                            ? 'bg-white text-slate-950 font-semibold'
                            : 'text-slate-300 hover:text-white'
                        }`}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => copyText(`canvas-sdk-${canvasSdkTab}`, canvasSdkSnippets[canvasSdkTab])}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/15 bg-white/[0.05] hover:bg-white/[0.1] text-xs font-medium text-white cursor-pointer"
                  >
                    {copiedId === `canvas-sdk-${canvasSdkTab}` ? (
                      <Check className="w-3.5 h-3.5 text-emerald-300" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span>{copiedId === `canvas-sdk-${canvasSdkTab}` ? 'Copied' : 'Copy SDK code'}</span>
                  </button>
                </div>

                <div className="rounded-xl border border-white/10 bg-[#07090F] p-4 sm:p-5 overflow-x-auto">
                  <pre className="font-mono text-xs text-sky-50/90 leading-relaxed">
                    {canvasSdkSnippets[canvasSdkTab]}
                  </pre>
                </div>

                {/* Controller RPC & Events Reference */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="rounded-xl border border-white/10 bg-[#0A0B0F] p-4 space-y-3">
                    <div className="text-sm font-semibold text-white">Controller RPC Methods</div>
                    <div className="divide-y divide-white/[0.07] text-xs">
                      {[
                        ['getDocument()', 'Returns Promise<CanvasDocumentPayload> with current title & blocks.'],
                        ['setDocument(doc)', 'Replaces the embedded canvas state cleanly without reloading the iframe.'],
                        ['insertBlock(block)', 'Appends a paragraph, heading, math, code, table, callout, or diagram block.'],
                        ['toggleToolbox(bool)', 'Shows or hides the floating formatting toolbox on demand.'],
                        ['setTheme(theme)', 'Switches between dark and light canvas surfaces live.'],
                        ['destroy()', 'Detaches postMessage listeners and removes the iframe cleanly.'],
                      ].map(([method, desc]) => (
                        <div key={method} className="py-2.5 space-y-0.5">
                          <code className="font-mono text-sky-300">{method}</code>
                          <p className="text-slate-400 leading-relaxed">{desc}</p>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="rounded-xl border border-white/10 bg-[#0A0B0F] p-4 space-y-3">
                    <div className="text-sm font-semibold text-white">Bridge Lifecycle Callbacks</div>
                    <div className="divide-y divide-white/[0.07] text-xs">
                      {[
                        ['onReady({ widget, version })', 'Fires once the iframe verifies origin & session token handshake.'],
                        ['onChange(doc)', 'Streams debounced structured document updates as users edit blocks.'],
                        ['onSave(doc)', 'Triggered on Cmd/Ctrl+S or clicking the canvas Save action.'],
                        ['onSelectionChange(sel)', 'Reports focused blockId and text excerpt for host-app sidebars.'],
                        ['onError({ code, message })', 'Surfaces expired session tokens or invalid origin rejections.'],
                      ].map(([evt, desc]) => (
                        <div key={evt} className="py-2.5 space-y-0.5">
                          <code className="font-mono text-emerald-300">{evt}</code>
                          <p className="text-slate-400 leading-relaxed">{desc}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {activeSection === 'canvas-sandbox' && (
              <div className="space-y-5 max-w-5xl">
                <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
                  <div className="space-y-1">
                    <div className="text-[11px] font-mono text-neutral-400">
                      Interactive External App SDK Playground · Origin-Verified postMessage Bridge
                    </div>
                    <h3 className="text-xl font-semibold text-white tracking-tight">
                      Live Embed Sandbox
                    </h3>
                    <p className="text-xs text-neutral-400 max-w-2xl leading-relaxed">
                      Runs the real <code className="font-mono text-neutral-200">mountJottingCanvas()</code> SDK inside an isolated iframe. Toggle widgets, fire RPC commands, test a live minted <code className="font-mono text-neutral-200">sessionToken</code>, and copy the live-synced integration code below.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleSandboxToggleToolbox(!sandboxToolbox)}
                      className={`px-3 py-1.5 rounded-lg border text-xs font-medium cursor-pointer transition-colors whitespace-nowrap ${
                        sandboxToolbox
                          ? 'border-white/25 bg-white/[0.08] text-white'
                          : 'border-white/[0.08] bg-transparent text-neutral-400 hover:text-white'
                      }`}
                    >
                      Toolbox: {sandboxToolbox ? 'On' : 'Off'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSandboxSetTheme(sandboxTheme === 'dark' ? 'light' : 'dark')}
                      className="px-3 py-1.5 rounded-lg border border-white/[0.09] hover:bg-white/[0.05] text-xs font-medium text-neutral-200 cursor-pointer whitespace-nowrap"
                    >
                      Theme: {sandboxTheme}
                    </button>
                    <button
                      type="button"
                      onClick={() => setSandboxReadOnly((prev) => !prev)}
                      className={`px-3 py-1.5 rounded-lg border text-xs font-medium cursor-pointer transition-colors whitespace-nowrap ${
                        sandboxReadOnly
                          ? 'border-amber-400/35 bg-amber-500/10 text-amber-200'
                          : 'border-white/[0.09] text-neutral-300 hover:text-white'
                      }`}
                    >
                      {sandboxReadOnly ? 'Read-only' : 'Editable'}
                    </button>
                  </div>
                </div>

                {/* Auth Mode Switcher (Sandbox Preview vs Real Minted Session Token) */}
                <div className="rounded-xl border border-white/[0.07] bg-[#0a0b0f] p-3 flex flex-col md:flex-row md:items-center justify-between gap-3">
                  <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-[#06070a] border border-white/[0.07] w-fit shrink-0">
                    <button
                      type="button"
                      onClick={() => setSandboxAuthMode('sandbox')}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-medium cursor-pointer transition-colors whitespace-nowrap ${
                        sandboxAuthMode === 'sandbox'
                          ? 'bg-white text-neutral-950'
                          : 'text-neutral-400 hover:text-white'
                      }`}
                    >
                      Instant Sandbox
                    </button>
                    <button
                      type="button"
                      onClick={() => setSandboxAuthMode('session')}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-medium cursor-pointer transition-colors whitespace-nowrap ${
                        sandboxAuthMode === 'session'
                          ? 'bg-white text-neutral-950'
                          : 'text-neutral-400 hover:text-white'
                      }`}
                    >
                      Live sessionToken
                    </button>
                  </div>

                  {sandboxAuthMode === 'session' ? (
                    <div className="flex-1 flex items-center gap-2 min-w-0">
                      <input
                        type="password"
                        value={sandboxSessionToken}
                        onChange={(e) => setSandboxSessionToken(e.target.value)}
                        placeholder="Paste sessionToken from Settings → Canvas API or POST /api/v1/canvas/sessions..."
                        className="flex-1 min-w-0 px-3 py-1.5 rounded-lg bg-[#06070a] border border-white/[0.1] font-mono text-xs text-white placeholder-neutral-600 focus:outline-none focus:border-white/30"
                      />
                      <span className="text-[11px] font-mono text-neutral-500 shrink-0 hidden sm:inline">
                        {sandboxSessionToken.trim() ? 'Live auth active' : 'Falling back to sandbox'}
                      </span>
                    </div>
                  ) : (
                    <span className="text-[11px] text-neutral-500">
                      Previewing with <code className="font-mono text-neutral-300">sandbox: true</code>. Switch to Live sessionToken to verify real quota-tracked sessions.
                    </span>
                  )}
                </div>

                {/* Widget Selector Bar */}
                <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-[#0a0b0f] border border-white/[0.07]">
                  {CANVAS_WIDGET_CATALOG.map((w) => (
                    <button
                      key={w.id}
                      type="button"
                      onClick={() => setSandboxWidget(w.id)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                        sandboxWidget === w.id
                          ? 'bg-white text-neutral-950'
                          : 'text-neutral-400 hover:text-white hover:bg-white/[0.04]'
                      }`}
                    >
                      {w.name}
                    </button>
                  ))}
                </div>

                {/* Host-to-Iframe RPC Action Bar */}
                <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-[#0a0b0f] border border-white/[0.07] text-xs">
                  <span className="text-neutral-500 font-mono text-[11px]">Host RPC Actions</span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {sandboxWidget === 'canvas' && (
                      <>
                        <button
                          type="button"
                          onClick={() => handleSandboxInsertSample('latex')}
                          className="px-2.5 py-1 rounded-md border border-white/[0.09] hover:bg-white/[0.06] text-neutral-200 cursor-pointer whitespace-nowrap"
                        >
                          + LaTeX
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSandboxInsertSample('code')}
                          className="px-2.5 py-1 rounded-md border border-white/[0.09] hover:bg-white/[0.06] text-neutral-200 cursor-pointer whitespace-nowrap"
                        >
                          + Code
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSandboxInsertSample('diagram')}
                          className="px-2.5 py-1 rounded-md border border-white/[0.09] hover:bg-white/[0.06] text-neutral-200 cursor-pointer whitespace-nowrap"
                        >
                          + Mermaid
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSandboxInsertSample('table')}
                          className="px-2.5 py-1 rounded-md border border-white/[0.09] hover:bg-white/[0.06] text-neutral-200 cursor-pointer whitespace-nowrap"
                        >
                          + Table
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSandboxInsertSample('callout')}
                          className="px-2.5 py-1 rounded-md border border-white/[0.09] hover:bg-white/[0.06] text-neutral-200 cursor-pointer whitespace-nowrap"
                        >
                          + Callout
                        </button>
                        <button
                          type="button"
                          onClick={handleSandboxLoadSpecPreset}
                          className="px-2.5 py-1 rounded-md border border-white/[0.14] bg-white/[0.05] hover:bg-white/[0.1] text-white cursor-pointer whitespace-nowrap"
                        >
                          setDocument(Spec)
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={handleSandboxReadDocument}
                      className="px-2.5 py-1 rounded-md bg-white hover:bg-neutral-200 text-neutral-950 font-medium cursor-pointer whitespace-nowrap"
                    >
                      getDocument() JSON
                    </button>
                  </div>
                </div>

                {/* Live Embedded Iframe Host */}
                <div
                  ref={sandboxContainerRef}
                  className="w-full min-h-[520px] rounded-xl border border-white/[0.1] bg-[#050608] overflow-hidden shadow-2xl"
                />

                {/* Dynamic Live-Synced Integration Code Generator */}
                <div className="rounded-xl border border-white/[0.07] bg-[#0a0b0f] overflow-hidden">
                  <div className="px-4 py-2.5 border-b border-white/[0.06] flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-medium text-neutral-200">
                        Live Integration Code
                      </span>
                      <span className="text-[11px] font-mono text-neutral-500 hidden sm:inline">
                        widget=&quot;{sandboxWidget}&quot; · theme=&quot;{sandboxTheme}&quot;
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <div className="inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-[#06070a] border border-white/[0.07]">
                        {(
                          [
                            { id: 'react', label: 'React' },
                            { id: 'vanilla', label: 'Vanilla ESM' },
                            { id: 'html', label: 'HTML' },
                          ] as const
                        ).map((tab) => (
                          <button
                            key={tab.id}
                            type="button"
                            onClick={() => setSandboxCodeLang(tab.id)}
                            className={`px-2.5 py-1 rounded-md text-[11px] font-medium cursor-pointer transition-colors ${
                              sandboxCodeLang === tab.id
                                ? 'bg-white text-neutral-950'
                                : 'text-neutral-400 hover:text-white'
                            }`}
                          >
                            {tab.label}
                          </button>
                        ))}
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          copyText(`sandbox-code-${sandboxCodeLang}`, dynamicSandboxSnippets[sandboxCodeLang])
                        }
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-white/[0.09] hover:bg-white/[0.06] text-[11px] font-medium text-neutral-200 cursor-pointer whitespace-nowrap"
                      >
                        {copiedId === `sandbox-code-${sandboxCodeLang}` ? (
                          <Check className="w-3 h-3 text-emerald-400" />
                        ) : (
                          <Copy className="w-3 h-3 text-neutral-400" />
                        )}
                        <span>{copiedId === `sandbox-code-${sandboxCodeLang}` ? 'Copied' : 'Copy'}</span>
                      </button>
                    </div>
                  </div>
                  <pre className="p-4 overflow-x-auto font-mono text-[11px] text-neutral-300 leading-relaxed bg-[#06070a]">
                    {dynamicSandboxSnippets[sandboxCodeLang]}
                  </pre>
                </div>

                {/* Bridge Event Log + JSON Snapshot */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  <div className="rounded-xl border border-white/[0.07] bg-[#0a0b0f] overflow-hidden">
                    <div className="px-3.5 py-2 border-b border-white/[0.06] flex items-center justify-between text-[11px] font-mono text-neutral-400">
                      <span>postMessage Bridge Events</span>
                      <button
                        type="button"
                        onClick={() => setSandboxEvents([])}
                        className="text-neutral-400 hover:text-white cursor-pointer"
                      >
                        Clear
                      </button>
                    </div>
                    <div className="p-3 max-h-48 overflow-y-auto space-y-1.5 font-mono text-[11px] custom-scrollbar">
                      {sandboxEvents.length === 0 ? (
                        <div className="text-neutral-500">Waiting for iframe handshake...</div>
                      ) : (
                        sandboxEvents.map((ev, i) => (
                          <div key={`${ev.time}-${i}`} className="flex items-start gap-2">
                            <span className="text-neutral-500 shrink-0 tabular-nums">{ev.time}</span>
                            <span className="text-white shrink-0">{ev.event}</span>
                            <span className="text-neutral-400 truncate">{ev.detail}</span>
                          </div>
                        ))
                      )}
                    </div>
                  </div>

                  <div className="rounded-xl border border-white/[0.07] bg-[#0a0b0f] overflow-hidden">
                    <div className="px-3.5 py-2 border-b border-white/[0.06] flex items-center justify-between text-[11px] font-mono text-neutral-400">
                      <span>Structured Document Payload</span>
                      {sandboxSnapshotJson && (
                        <button
                          type="button"
                          onClick={() => copyText('sandbox-json', sandboxSnapshotJson)}
                          className="text-neutral-300 hover:text-white cursor-pointer"
                        >
                          {copiedId === 'sandbox-json' ? 'Copied' : 'Copy JSON'}
                        </button>
                      )}
                    </div>
                    <pre className="p-3 max-h-48 overflow-auto font-mono text-[11px] text-emerald-300/90 leading-relaxed custom-scrollbar bg-[#06070a]">
                      {sandboxSnapshotJson || 'Click "getDocument() JSON" or press Save inside the embedded canvas to inspect the structured payload.'}
                    </pre>
                  </div>
                </div>
              </div>
            )}

            {activeSection === 'overview' && (
              <div className="space-y-6 max-w-3xl">
                <div className="space-y-2">
                  <h3 className="text-2xl font-semibold text-white tracking-tight">
                    JottingLabs Content Delivery API v1
                  </h3>
                  <p className="text-sm text-sky-100/75 leading-relaxed">
                    Publish project notes, technical essays, and research findings directly from your JottingLabs workspace and consume them from any external website, Next.js blog, Astro documentation portal, or mobile app. Every published document is compiled into clean Markdown, KaTeX-ready equations, extracted Table of Contents, SEO metadata, and structured JSON.
                  </p>
                </div>

                {/* Base URL Card */}
                <div className="rounded-xl border border-sky-200/[0.14] bg-[#040a1a]/80 p-4 space-y-2">
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-xs font-medium text-sky-200/70">Base Endpoint URL</span>
                    <button
                      type="button"
                      onClick={() => copyText('base-url', apiBaseUrl)}
                      className="inline-flex items-center gap-1.5 text-xs text-sky-300 hover:text-white cursor-pointer"
                    >
                      {copiedId === 'base-url' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedId === 'base-url' ? 'Copied' : 'Copy URL'}</span>
                    </button>
                  </div>
                  <code className="block font-mono text-xs sm:text-sm text-sky-100 break-all">
                    {apiBaseUrl}
                  </code>
                </div>

                {/* Key Capabilities */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
                  <div className="rounded-xl border border-sky-200/[0.12] bg-[#08152e]/50 p-4 space-y-1.5">
                    <div className="text-sm font-semibold text-white">Real-time SSE Updates</div>
                    <p className="text-xs text-sky-100/70 leading-relaxed">
                      Connect to <code className="font-mono text-sky-300">/api/v1/stream</code> via <code className="font-mono text-sky-300">EventSource</code> to receive immediate notifications when API keys are provisioned or documents are published.
                    </p>
                  </div>
                  <div className="rounded-xl border border-sky-200/[0.12] bg-[#08152e]/50 p-4 space-y-1.5">
                    <div className="text-sm font-semibold text-white">Cross-Origin CORS &amp; Caching</div>
                    <p className="text-xs text-sky-100/70 leading-relaxed">
                      External browser origins are supported out of the box with optional per-key <code className="font-mono text-sky-300">allowedOrigins</code> restrictions and <code className="font-mono text-sky-300">stale-while-revalidate</code> caching.
                    </p>
                  </div>
                  <div className="rounded-xl border border-sky-200/[0.12] bg-[#08152e]/50 p-4 space-y-1.5">
                    <div className="text-sm font-semibold text-white">JSON + Frontmatter Markdown</div>
                    <p className="text-xs text-sky-100/70 leading-relaxed">
                      Request structured JSON with <code className="font-mono text-sky-300">toc</code>, <code className="font-mono text-sky-300">readingTimeMinutes</code>, and <code className="font-mono text-sky-300">blocks</code>, or append <code className="font-mono text-sky-300">?format=markdown</code> for ready-to-render YAML frontmatter.
                    </p>
                  </div>
                  <div className="rounded-xl border border-sky-200/[0.12] bg-[#08152e]/50 p-4 space-y-1.5">
                    <div className="text-sm font-semibold text-white">JSON Feed 1.1 &amp; RSS 2.0</div>
                    <p className="text-xs text-sky-100/70 leading-relaxed">
                      Built-in syndication endpoints (<code className="font-mono text-sky-300">/feed.json</code> and <code className="font-mono text-sky-300">/rss.xml</code>) scoped to your key permissions.
                    </p>
                  </div>
                </div>

                {/* Live Published Catalog Preview */}
                <div className="space-y-3 pt-2">
                  <div className="flex items-center justify-between">
                    <h4 className="text-sm font-semibold text-white">Live Published Documents</h4>
                    <span className="text-xs font-mono text-sky-200/70 tabular-nums">
                      {catalog.publishedCount} published
                    </span>
                  </div>
                  {catalog.latestPosts.length === 0 ? (
                    <div className="rounded-xl border border-sky-200/[0.12] bg-[#040a1a]/60 p-4 text-xs text-sky-100/70 leading-relaxed">
                      No documents are currently published in the CMS. Once the developer publishes a workspace document from the CMS &amp; API Console, it appears here automatically in real time.
                    </div>
                  ) : (
                    <div className="divide-y divide-sky-200/[0.1] rounded-xl border border-sky-200/[0.12] bg-[#040a1a]/60 overflow-hidden">
                      {catalog.latestPosts.map((post) => (
                        <div key={post.id} className="px-4 py-3 flex items-center justify-between gap-4">
                          <div className="min-w-0">
                            <div className="text-sm font-medium text-white truncate">{post.title}</div>
                            <div className="text-xs text-sky-200/65 font-mono truncate">
                              /api/v1/posts/{post.slug} · {post.collection} · {post.readingTimeMinutes} min read
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              setExplorerPath(`/posts/${post.slug}`);
                              setActiveSection('playground');
                            }}
                            className="text-xs font-medium text-sky-300 hover:text-white whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            Test endpoint →
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {activeSection === 'authentication' && (
              <div className="space-y-6 max-w-3xl">
                <div className="space-y-2">
                  <h3 className="text-2xl font-semibold text-white tracking-tight">
                    Authentication &amp; Scoped API Keys
                  </h3>
                  <p className="text-sm text-sky-100/75 leading-relaxed">
                    Content delivery endpoints authenticate requests using developer-issued keys prefixed with <code className="font-mono text-sky-300">jl_live_</code>. Keys are stored as SHA-256 hashes on the server; raw secrets are revealed once upon creation inside the Developer CMS Console and never exposed publicly.
                  </p>
                </div>

                <div className="rounded-xl border border-sky-200/[0.14] bg-[#040a1a]/80 p-4 space-y-3">
                  <div className="text-xs font-semibold text-white">Accepted Authentication Headers</div>
                  <pre className="font-mono text-xs text-sky-100/90 overflow-x-auto leading-relaxed">
{`# Recommended: HTTP Bearer Token
Authorization: Bearer jl_live_your_secret_key

# Alternative: Custom Header
X-API-Key: jl_live_your_secret_key`}
                  </pre>
                </div>

                <div className="space-y-2.5">
                  <h4 className="text-sm font-semibold text-white">Permission Scopes</h4>
                  <div className="rounded-xl border border-sky-200/[0.12] divide-y divide-sky-200/[0.1] bg-[#040a1a]/60 text-xs">
                    <div className="px-4 py-3 grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <code className="font-mono text-sky-300">content:read</code>
                      <span className="sm:col-span-2 text-sky-100/75">
                        Full read access across all published collections (Blog Posts, Research Findings, Case Studies, Changelogs).
                      </span>
                    </div>
                    <div className="px-4 py-3 grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <code className="font-mono text-sky-300">blog:read</code>
                      <span className="sm:col-span-2 text-sky-100/75">
                        Restricted to published Blog Posts and Changelogs only.
                      </span>
                    </div>
                    <div className="px-4 py-3 grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <code className="font-mono text-sky-300">research:read</code>
                      <span className="sm:col-span-2 text-sky-100/75">
                        Restricted to published Research Findings and Case Studies only.
                      </span>
                    </div>
                  </div>
                </div>

                {/* Live Real-Time Active API Key Channels */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h4 className="text-sm font-semibold text-white">
                      Active API Key Channels (Real-time)
                    </h4>
                    <span className="text-xs font-mono text-sky-200/70 tabular-nums">
                      {catalog.activeApiKeysCount} active
                    </span>
                  </div>
                  <p className="text-xs text-sky-100/65">
                    Updates immediately via Server-Sent Events when the developer mints or revokes a key. Only safe masked prefixes are displayed here.
                  </p>
                  {catalog.latestKeys.length === 0 ? (
                    <div className="rounded-xl border border-sky-200/[0.12] bg-[#040a1a]/60 p-4 text-xs text-sky-100/70">
                      No active API keys have been minted yet. Sign in with the developer account and open <strong className="text-white">CMS &amp; API Console → API Keys</strong> to provision your first key.
                    </div>
                  ) : (
                    <div className="rounded-xl border border-sky-200/[0.12] bg-[#040a1a]/60 overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="border-b border-sky-200/[0.1] text-sky-200/65">
                          <tr>
                            <th className="px-4 py-2.5 font-medium">Channel Name</th>
                            <th className="px-4 py-2.5 font-medium">Masked Prefix</th>
                            <th className="px-4 py-2.5 font-medium">Scopes</th>
                            <th className="px-4 py-2.5 font-medium text-right">Requests</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-sky-200/[0.08]">
                          {catalog.latestKeys.map((k) => (
                            <tr key={k.id} className="text-sky-100/90">
                              <td className="px-4 py-2.5 font-medium text-white">{k.name}</td>
                              <td className="px-4 py-2.5 font-mono text-sky-300">{k.maskedKey}</td>
                              <td className="px-4 py-2.5 font-mono text-sky-200/75">{k.scopes.join(', ')}</td>
                              <td className="px-4 py-2.5 font-mono tabular-nums text-right">{k.requestCount}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            )}

            {activeSection === 'endpoints' && (
              <div className="space-y-6 max-w-4xl">
                <div className="space-y-2">
                  <h3 className="text-2xl font-semibold text-white tracking-tight">
                    Endpoints Reference
                  </h3>
                  <p className="text-sm text-sky-100/75 leading-relaxed">
                    Every endpoint is served over HTTPS under <code className="font-mono text-sky-300">{apiBaseUrl}</code>.
                  </p>
                </div>

                <div className="space-y-5">
                  {endpointSpecs.map((ep) => (
                    <div
                      key={ep.path}
                      className="rounded-xl border border-sky-200/[0.14] bg-[#040a1a]/70 overflow-hidden"
                    >
                      <div className="px-4 py-3 border-b border-sky-200/[0.1] flex flex-wrap items-center justify-between gap-2 bg-[#07122b]/70">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="font-mono text-xs font-bold text-emerald-300">{ep.method}</span>
                          <code className="font-mono text-xs sm:text-sm text-white break-all">{ep.path}</code>
                        </div>
                        <span className="text-xs font-medium text-sky-200/70">{ep.auth}</span>
                      </div>

                      <div className="p-4 space-y-4">
                        <p className="text-xs sm:text-sm text-sky-100/80 leading-relaxed">{ep.summary}</p>

                        {ep.params.length > 0 && (
                          <div className="space-y-1.5">
                            <div className="text-xs font-semibold text-sky-200/80">Parameters</div>
                            <div className="divide-y divide-sky-200/[0.08] rounded-lg border border-sky-200/[0.1] bg-[#030816]/60 text-xs">
                              {ep.params.map((p) => (
                                <div key={p.name} className="px-3 py-2 grid grid-cols-1 sm:grid-cols-12 gap-1.5">
                                  <code className="sm:col-span-3 font-mono text-sky-300">{p.name}</code>
                                  <span className="sm:col-span-2 font-mono text-sky-200/55">{p.type}</span>
                                  <span className="sm:col-span-7 text-sky-100/75">{p.desc}</span>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}

                        <div className="space-y-1.5">
                          <div className="text-xs font-semibold text-sky-200/80">Example Response</div>
                          <pre className="p-3 rounded-lg bg-[#030714] border border-sky-200/[0.1] font-mono text-[11px] text-sky-100/90 overflow-x-auto leading-relaxed">
                            {ep.sampleResponse}
                          </pre>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {activeSection === 'quickstart' && (
              <div className="space-y-6 max-w-4xl">
                <div className="space-y-2">
                  <h3 className="text-2xl font-semibold text-white tracking-tight">
                    SDK &amp; Framework Quickstart
                  </h3>
                  <p className="text-sm text-sky-100/75 leading-relaxed">
                    Drop-in examples pre-configured with your live JottingLabs API URL and latest published content slug.
                  </p>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#040a1a] border border-sky-200/[0.14]">
                    {(
                      [
                        { id: 'typescript', label: 'TypeScript' },
                        { id: 'nextjs', label: 'Next.js' },
                        { id: 'astro', label: 'Astro / MD' },
                        { id: 'python', label: 'Python' },
                        { id: 'curl', label: 'cURL' },
                      ] as const
                    ).map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setSnippetLang(tab.id)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                          snippetLang === tab.id
                            ? 'bg-white text-slate-950 font-semibold'
                            : 'text-sky-100/70 hover:text-white'
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={() => copyText(`snippet-${snippetLang}`, snippets[snippetLang])}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-sky-200/[0.16] bg-sky-400/[0.08] hover:bg-sky-400/[0.16] text-xs font-medium text-sky-100 cursor-pointer"
                  >
                    {copiedId === `snippet-${snippetLang}` ? (
                      <Check className="w-3.5 h-3.5 text-emerald-300" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span>{copiedId === `snippet-${snippetLang}` ? 'Copied' : 'Copy snippet'}</span>
                  </button>
                </div>

                <div className="rounded-xl border border-sky-200/[0.14] bg-[#030816] p-4 sm:p-5 overflow-x-auto">
                  <pre className="font-mono text-xs text-sky-50/90 leading-relaxed">
                    {snippets[snippetLang]}
                  </pre>
                </div>
              </div>
            )}

            {activeSection === 'playground' && (
              <div className="space-y-6 max-w-4xl">
                <div className="space-y-2">
                  <h3 className="text-2xl font-semibold text-white tracking-tight">
                    Live API Explorer
                  </h3>
                  <p className="text-sm text-sky-100/75 leading-relaxed">
                    Send live HTTP requests directly to your JottingLabs API v1 endpoints. Public discovery routes work immediately; paste a developer-issued <code className="font-mono text-sky-300">jl_live_...</code> key to inspect authenticated collection payloads.
                  </p>
                </div>

                <div className="rounded-xl border border-sky-200/[0.14] bg-[#040a1a]/80 p-4 space-y-4">
                  <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
                    <div className="md:col-span-6 space-y-1.5">
                      <label className="text-xs font-medium text-sky-200/75">Endpoint Path</label>
                      <div className="flex items-center rounded-lg border border-sky-200/[0.16] bg-[#030714] px-3 py-2 text-xs font-mono">
                        <span className="text-sky-300 shrink-0">/api/v1</span>
                        <input
                          type="text"
                          value={explorerPath}
                          onChange={(e) => setExplorerPath(e.target.value)}
                          className="flex-1 min-w-0 bg-transparent text-white focus:outline-none ml-0.5"
                          placeholder="/posts?collection=research"
                        />
                      </div>
                    </div>

                    <div className="md:col-span-4 space-y-1.5">
                      <label className="text-xs font-medium text-sky-200/75">Bearer API Key (Optional for public routes)</label>
                      <input
                        type="password"
                        value={explorerApiKey}
                        onChange={(e) => setExplorerApiKey(e.target.value)}
                        className="w-full rounded-lg border border-sky-200/[0.16] bg-[#030714] px-3 py-2 text-xs font-mono text-white placeholder-sky-200/35 focus:outline-none focus:border-sky-400"
                        placeholder="jl_live_..."
                      />
                    </div>

                    <div className="md:col-span-2 flex items-end">
                      <button
                        type="button"
                        disabled={explorerLoading}
                        onClick={() => runExplorerRequest()}
                        className="w-full min-h-[34px] px-4 py-2 rounded-lg bg-white hover:bg-sky-50 text-slate-950 font-semibold text-xs inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60"
                      >
                        {explorerLoading ? (
                          <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Play className="w-3.5 h-3.5" />
                        )}
                        <span>Send</span>
                      </button>
                    </div>
                  </div>

                  {/* Quick Presets */}
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <span className="text-[11px] text-sky-200/60">Quick presets:</span>
                    {[
                      '/canvas/widgets',
                      '/canvas/openapi.json',
                      '/health',
                      '/public-catalog',
                      '/openapi.json',
                      '/posts',
                      `/posts/${sampleSlug}?format=markdown`,
                      '/collections',
                      '/feed.json',
                    ].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => runExplorerRequest(preset)}
                        className="px-2.5 py-1 rounded-md border border-sky-200/[0.14] bg-sky-400/[0.06] hover:bg-sky-400/[0.15] font-mono text-[11px] text-sky-100 transition-colors cursor-pointer"
                      >
                        {preset}
                      </button>
                    ))}
                  </div>
                </div>

                {explorerResult && (
                  <div className="rounded-xl border border-sky-200/[0.14] bg-[#030816] overflow-hidden">
                    <div className="px-4 py-2.5 border-b border-sky-200/[0.1] flex flex-wrap items-center justify-between gap-2 text-xs font-mono">
                      <div className="flex items-center gap-3">
                        <span
                          className={
                            explorerResult.status >= 200 && explorerResult.status < 300
                              ? 'text-emerald-300 font-semibold'
                              : 'text-rose-300 font-semibold'
                          }
                        >
                          HTTP {explorerResult.status}
                        </span>
                        <span className="text-sky-200/65 tabular-nums">{explorerResult.latencyMs} ms</span>
                        <span className="text-sky-200/50 truncate max-w-[240px]">{explorerResult.contentType}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => copyText('explorer-body', explorerResult.body)}
                        className="text-sky-300 hover:text-white inline-flex items-center gap-1 cursor-pointer"
                      >
                        {copiedId === 'explorer-body' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                        <span>{copiedId === 'explorer-body' ? 'Copied' : 'Copy'}</span>
                      </button>
                    </div>
                    <pre className="p-4 font-mono text-xs text-sky-100/90 overflow-x-auto max-h-96 leading-relaxed custom-scrollbar">
                      {explorerResult.body}
                    </pre>
                  </div>
                )}
              </div>
            )}

            {activeSection === 'errors' && (
              <div className="space-y-6 max-w-3xl">
                <div className="space-y-2">
                  <h3 className="text-2xl font-semibold text-white tracking-tight">
                    Status Codes, Rate Limits &amp; Security
                  </h3>
                  <p className="text-sm text-sky-100/75 leading-relaxed">
                    JottingLabs API v1 uses standard HTTP response codes and JSON error envelopes (<code className="font-mono text-sky-300">{'{ "error": "..." }'}</code>).
                  </p>
                </div>

                <div className="rounded-xl border border-sky-200/[0.12] divide-y divide-sky-200/[0.1] bg-[#040a1a]/60 text-xs">
                  {[
                    ['200 OK', 'Request succeeded and returned the requested JSON, Markdown, or XML payload.'],
                    ['401 Unauthorized', 'Missing, invalid, or revoked jl_live_ API key.'],
                    ['403 Forbidden', 'Request Origin header is not permitted by the API key allowedOrigins policy.'],
                    ['404 Not Found', 'Requested slug or document ID does not exist, is unpublished, or is outside your key scopes.'],
                    ['429 Too Many Requests', 'Rate limit of 120 requests per minute exceeded. Inspect RateLimit-Reset header and back off.'],
                  ].map(([code, desc]) => (
                    <div key={code} className="px-4 py-3 grid grid-cols-1 sm:grid-cols-12 gap-2">
                      <code className="sm:col-span-4 font-mono font-semibold text-sky-300">{code}</code>
                      <span className="sm:col-span-8 text-sky-100/80">{desc}</span>
                    </div>
                  ))}
                </div>

                <div className="rounded-xl border border-sky-200/[0.14] bg-[#08152e]/60 p-4 space-y-2 text-xs text-sky-100/80 leading-relaxed">
                  <div className="font-semibold text-white flex items-center gap-2">
                    <Terminal className="w-4 h-4 text-sky-300" />
                    <span>Production Integration Best Practices</span>
                  </div>
                  <p>
                    1. Prefer server-side fetches (Next.js Server Components, Astro build-time loaders, or backend proxies) so your <code className="font-mono text-sky-300">jl_live_</code> key stays in environment variables.
                  </p>
                  <p>
                    2. If fetching directly from a browser SPA, configure <code className="font-mono text-sky-300">allowedOrigins</code> on the key and restrict its scope to <code className="font-mono text-sky-300">blog:read</code> or <code className="font-mono text-sky-300">research:read</code>.
                  </p>
                  <p>
                    3. Respect <code className="font-mono text-sky-300">Cache-Control: public, max-age=30, stale-while-revalidate=60</code> or subscribe to <code className="font-mono text-sky-300">/api/v1/stream</code> to trigger instant ISR revalidations on publish.
                  </p>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
