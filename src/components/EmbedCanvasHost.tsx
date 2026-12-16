import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Bold,
  Calculator,
  Check,
  Code2,
  GitFork,
  Heading1,
  Heading2,
  Info,
  Italic,
  Lightbulb,
  Save,
  Sigma,
  Table as TableIcon,
  Trash2,
  Type,
  Wand2,
} from 'lucide-react';
import type { ContentBlock, MindMapNode } from '../types';
import {
  CANVAS_WIDGET_CATALOG,
  CanvasWidgetType,
  normalizeOrigin,
  VALID_CANVAS_WIDGETS,
} from '../utils/canvasApiConfig';
import { CanvasDocumentPayload, JOTTING_BRIDGE_CHANNEL } from '../sdk/jottingCanvasSdk';
import { CodeBlock } from './CodeBlock';
import { TableBlock, tableDataToMarkdown } from './TableBlock';
import { LatexObject } from './LatexObject';
import { MermaidAndFreehandDiagram } from './MermaidAndFreehandDiagram';
import { naturalMathToLatex, trySolveEquationLocally } from '../utils/latexSolver';

const InteractiveMindmap = React.lazy(() =>
  import('./InteractiveMindmap').then((m) => ({ default: m.InteractiveMindmap }))
);

interface EmbedCanvasHostProps {
  embedMode: 'canvas' | 'widget';
  initialWidget?: CanvasWidgetType;
  sessionToken?: string | null;
  sandbox?: boolean;
  initialToolbox?: boolean;
  initialReadOnly?: boolean;
  initialTheme?: 'dark' | 'light';
  parentOriginParam?: string | null;
}

const BRANCH_COLORS = [
  'bg-cyan-950/80',
  'bg-emerald-950/80',
  'bg-amber-950/80',
  'bg-rose-950/80',
];

function parseOutlineToMindMapNode(markdown: string): MindMapNode {
  const lines = (markdown || '')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  const root: MindMapNode & { _level?: number } = {
    id: 'root',
    text: 'Concept Map',
    bgColor: 'bg-indigo-950/80',
    children: [],
    _level: 0,
  };
  const stack: Array<MindMapNode & { _level?: number }> = [root];
  let topBranchIdx = 0;

  lines.forEach((line, idx) => {
    const match = line.match(/^(#{1,4})\s+(.*)$/);
    const level = match ? match[1].length : 2;
    const text = match ? match[2].trim() : line.replace(/^[-*]\s+/, '').trim();
    if (!text) return;
    if (level === 1 && (!root.children || root.children.length === 0) && root.text === 'Concept Map') {
      root.text = text;
      return;
    }
    const bgColor =
      level === 2
        ? BRANCH_COLORS[topBranchIdx++ % BRANCH_COLORS.length]
        : 'bg-[#25272c]';
    const node: MindMapNode & { _level?: number } = {
      id: `node_${idx}`,
      text,
      bgColor,
      children: [],
      _level: level,
    };
    while (stack.length > 1 && (stack[stack.length - 1]._level ?? 0) >= level) {
      stack.pop();
    }
    const parent = stack[stack.length - 1];
    parent.children = [...(parent.children || []), node];
    stack.push(node);
  });

  const stripLevel = (n: MindMapNode & { _level?: number }): MindMapNode => ({
    id: n.id,
    text: n.text,
    bgColor: n.bgColor,
    children: (n.children || []).map((c) => stripLevel(c as MindMapNode & { _level?: number })),
  });
  return stripLevel(root);
}

const LATEX_SNIPPETS: Array<{ label: string; tex: string }> = [
  { label: 'Fraction', tex: '\\frac{a}{b}' },
  { label: 'Integral', tex: '\\int_{0}^{\\infty} e^{-x}\\,dx' },
  { label: 'Summation', tex: '\\sum_{n=1}^{\\infty} \\frac{1}{n^2}' },
  { label: 'Matrix', tex: '\\begin{bmatrix} a & b \\\\ c & d \\end{bmatrix}' },
  { label: 'Nabla', tex: '\\nabla \\cdot \\mathbf{E} = \\frac{\\rho}{\\varepsilon_0}' },
];

export const EmbedCanvasHost: React.FC<EmbedCanvasHostProps> = ({
  embedMode,
  initialWidget = 'canvas',
  sessionToken,
  sandbox = false,
  initialToolbox = true,
  initialReadOnly = false,
  initialTheme = 'dark',
  parentOriginParam,
}) => {
  const resolvedWidget: CanvasWidgetType =
    embedMode === 'canvas'
      ? 'canvas'
      : VALID_CANVAS_WIDGETS.includes(initialWidget)
      ? initialWidget
      : 'latex';

  const defaultCatalog = useMemo(
    () => CANVAS_WIDGET_CATALOG.find((c) => c.id === resolvedWidget) || CANVAS_WIDGET_CATALOG[0],
    [resolvedWidget]
  );

  const [widget, setWidget] = useState<CanvasWidgetType>(resolvedWidget);
  const [title, setTitle] = useState<string>(defaultCatalog.name);
  const [blocks, setBlocks] = useState<Partial<ContentBlock>[]>(() =>
    defaultCatalog.sampleBlocks.map((b, i) => ({
      ...b,
      id: b.id || `blk_${i + 1}`,
    }))
  );
  const [toolboxVisible, setToolboxVisible] = useState<boolean>(initialToolbox);
  const [readOnly, setReadOnly] = useState<boolean>(initialReadOnly);
  const [theme, setTheme] = useState<'dark' | 'light'>(initialTheme);
  const [activeBlockId, setActiveBlockId] = useState<string | null>(
    defaultCatalog.sampleBlocks[0]?.id || null
  );
  const [authState, setAuthState] = useState<'verifying' | 'ready' | 'error'>(
    sessionToken ? 'verifying' : 'ready'
  );
  const [authError, setAuthError] = useState<string | null>(null);
  const [savedPulse, setSavedPulse] = useState<boolean>(false);
  const [latexSolvedMsg, setLatexSolvedMsg] = useState<string | null>(null);

  const allowedOriginRef = useRef<string>(
    normalizeOrigin(parentOriginParam) ||
      (typeof window !== 'undefined' ? window.location.origin : '')
  );
  const stateRef = useRef<{ title: string; blocks: Partial<ContentBlock>[] }>({
    title,
    blocks,
  });
  stateRef.current = { title, blocks };

  const emitToParent = useCallback((event: string, payload: unknown) => {
    if (typeof window === 'undefined' || window.parent === window) return;
    const targetOrigin = allowedOriginRef.current || window.location.origin;
    if (!targetOrigin) return;
    try {
      window.parent.postMessage(
        {
          channel: JOTTING_BRIDGE_CHANNEL,
          kind: 'event',
          event,
          payload,
        },
        targetOrigin
      );
    } catch {}
  }, []);

  // Verify signed session token on mount (when not running in local sandbox mode)
  useEffect(() => {
    if (!sessionToken) {
      setAuthState('ready');
      return;
    }
    let cancelled = false;
    setAuthState('verifying');
    void (async () => {
      try {
        const res = await fetch('/api/v1/canvas/sessions/verify', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ token: sessionToken }),
        });
        const body = await res.json().catch(() => ({}));
        if (cancelled) return;
        if (!res.ok || !body?.data) {
          throw new Error(body?.error || 'Invalid or expired embed session token.');
        }
        const session = body.data;
        if (session.allowedOrigin) {
          allowedOriginRef.current = normalizeOrigin(session.allowedOrigin);
        }
        if (VALID_CANVAS_WIDGETS.includes(session.widget)) {
          setWidget(session.widget);
        }
        setToolboxVisible(session.toolboxEnabled !== false);
        setReadOnly(Boolean(session.readOnly));
        setTheme(session.theme === 'light' ? 'light' : 'dark');
        if (session.document) {
          setTitle(session.document.title || 'Embedded Canvas Document');
          if (Array.isArray(session.document.blocks) && session.document.blocks.length > 0) {
            setBlocks(session.document.blocks);
            setActiveBlockId(session.document.blocks[0]?.id || null);
          }
        }
        setAuthState('ready');
      } catch (err: any) {
        if (cancelled) return;
        setAuthError(err?.message || 'Unable to verify embed session.');
        setAuthState('error');
        emitToParent('error', { code: 'SESSION_INVALID', message: err?.message || 'Invalid session' });
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [sessionToken, emitToParent]);

  // Emit ready event once verified
  useEffect(() => {
    if (authState !== 'ready') return;
    emitToParent('ready', { widget, version: '1.0.0', sandbox });
  }, [authState, widget, sandbox, emitToParent]);

  // Origin-verified bidirectional postMessage RPC handler
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      const expectedOrigin = allowedOriginRef.current;
      if (!expectedOrigin || event.origin !== expectedOrigin) return;
      const data = event.data;
      if (!data || data.channel !== JOTTING_BRIDGE_CHANNEL || data.kind !== 'rpc_request') return;

      const reply = (result?: unknown, error?: string) => {
        try {
          (event.source as WindowProxy | null)?.postMessage(
            {
              channel: JOTTING_BRIDGE_CHANNEL,
              kind: 'rpc_response',
              requestId: data.requestId,
              result,
              error,
            },
            expectedOrigin
          );
        } catch {}
      };

      switch (data.method) {
        case 'getDocument':
          reply({
            title: stateRef.current.title,
            blocks: stateRef.current.blocks,
            updatedAt: new Date().toISOString(),
          });
          break;
        case 'setDocument': {
          const payload = data.payload as CanvasDocumentPayload | undefined;
          if (!payload || !Array.isArray(payload.blocks)) {
            reply(undefined, 'Invalid document payload');
            return;
          }
          setTitle(String(payload.title || 'Embedded Canvas Document'));
          setBlocks(payload.blocks);
          setActiveBlockId(payload.blocks[0]?.id || null);
          reply({ ok: true });
          break;
        }
        case 'insertBlock': {
          const incoming = data.payload as Partial<ContentBlock> | undefined;
          if (!incoming || !incoming.type) {
            reply(undefined, 'Invalid block payload');
            return;
          }
          const newBlock: Partial<ContentBlock> = {
            id: incoming.id || `blk_${Date.now()}`,
            type: incoming.type,
            content: incoming.content || '',
            language: incoming.language,
            calloutType: incoming.calloutType,
            tableData: incoming.tableData,
          };
          setBlocks((prev) => {
            const next = [...prev, newBlock];
            emitToParent('change', {
              title: stateRef.current.title,
              blocks: next,
              updatedAt: new Date().toISOString(),
            });
            return next;
          });
          setActiveBlockId(newBlock.id || null);
          reply({ ok: true, id: newBlock.id });
          break;
        }
        case 'toggleToolbox':
          setToolboxVisible(Boolean(data.payload?.visible));
          reply({ ok: true });
          break;
        case 'setTheme':
          setTheme(data.payload?.theme === 'light' ? 'light' : 'dark');
          reply({ ok: true });
          break;
        default:
          reply(undefined, `Unsupported RPC method: ${String(data.method)}`);
      }
    };

    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [emitToParent]);

  const notifyChange = useCallback(
    (nextTitle: string, nextBlocks: Partial<ContentBlock>[]) => {
      emitToParent('change', {
        title: nextTitle,
        blocks: nextBlocks,
        updatedAt: new Date().toISOString(),
      });
    },
    [emitToParent]
  );

  const updateBlock = (blockId: string, updates: Partial<ContentBlock>) => {
    if (readOnly) return;
    setBlocks((prev) => {
      const next = prev.map((b) => (b.id === blockId ? { ...b, ...updates } : b));
      notifyChange(title, next);
      return next;
    });
  };

  const insertCanvasBlock = (type: ContentBlock['type'], headingLevel?: 1 | 2 | 3) => {
    if (readOnly) return;
    const id = `blk_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const newBlock: Partial<ContentBlock> = { id, type, content: '' };
    if (type === 'heading') {
      newBlock.headingLevel = headingLevel || 1;
      newBlock.content = headingLevel === 2 ? 'Subsection' : 'Section Heading';
    }
    if (type === 'paragraph') newBlock.content = 'Write technical notes here...';
    if (type === 'latex') newBlock.content = 'E = mc^2';
    if (type === 'code') {
      newBlock.language = 'javascript';
      newBlock.content = 'console.log("Hello from JottingLabs Canvas SDK");';
    }
    if (type === 'callout') {
      newBlock.calloutType = 'info';
      newBlock.content = 'Key technical insight or architectural note.';
    }
    if (type === 'table') {
      newBlock.tableData = {
        headers: ['Metric', 'Value', 'Notes'],
        rows: [
          ['Throughput', '1,200 req/s', 'Verified'],
          ['Latency', '14 ms', 'p95'],
        ],
      };
    }
    if (type === 'diagram') {
      newBlock.content = 'graph LR\n  A[Client] --> B[API Gateway]\n  B --> C[Canvas Engine]';
    }

    setBlocks((prev) => {
      const next = [...prev, newBlock];
      notifyChange(title, next);
      return next;
    });
    setActiveBlockId(id);
  };

  const applyInlineFormat = (wrapLeft: string, wrapRight = wrapLeft) => {
    if (readOnly || !activeBlockId) return;
    const target = blocks.find((b) => b.id === activeBlockId);
    if (!target) return;
    const current = target.content || '';
    updateBlock(activeBlockId, { content: `${current} ${wrapLeft}formatted${wrapRight}`.trim() });
  };

  const deleteBlock = (blockId: string) => {
    if (readOnly || blocks.length <= 1) return;
    setBlocks((prev) => {
      const next = prev.filter((b) => b.id !== blockId);
      notifyChange(title, next);
      return next;
    });
  };

  const handleEmitSave = () => {
    emitToParent('save', {
      title,
      blocks,
      updatedAt: new Date().toISOString(),
    });
    setSavedPulse(true);
    window.setTimeout(() => setSavedPulse(false), 1400);
  };

  const isLight = theme === 'light';
  const surfaceBg = isLight ? 'bg-white text-slate-900' : 'bg-[#0A0B0F] text-slate-100';
  const cardBg = isLight
    ? 'bg-slate-50 border-slate-200'
    : 'bg-[#0D1017] border-white/10';
  const mutedText = isLight ? 'text-slate-500' : 'text-slate-400';

  if (authState === 'verifying') {
    return (
      <div className={`min-h-screen ${surfaceBg} flex items-center justify-center p-6`}>
        <div className="text-xs font-mono text-slate-400">Verifying signed embed session...</div>
      </div>
    );
  }

  if (authState === 'error') {
    return (
      <div className={`min-h-screen ${surfaceBg} flex items-center justify-center p-6`}>
        <div className="max-w-md rounded-xl border border-rose-500/30 bg-rose-500/10 p-5 space-y-2">
          <div className="text-sm font-semibold text-rose-200">Embed Session Unauthorized</div>
          <p className="text-xs text-rose-200/80">{authError}</p>
        </div>
      </div>
    );
  }

  const primaryBlock = blocks[0] || { id: 'blk_1', type: 'paragraph', content: '' };

  return (
    <div className={`${isLight ? '' : 'dark'} min-h-screen ${surfaceBg} flex flex-col`}>
      {/* Compact Embed Header */}
      <div
        className={`px-4 py-2.5 border-b ${
          isLight ? 'border-slate-200 bg-slate-50/90' : 'border-white/10 bg-[#0D1017]'
        } flex items-center justify-between gap-3 sticky top-0 z-20`}
      >
        <div className="flex items-center gap-2 min-w-0 text-xs">
          <span className="font-semibold tracking-tight whitespace-nowrap">JottingLabs</span>
          <span className={mutedText}>·</span>
          <span className={`font-mono truncate ${mutedText}`}>{widget}</span>
          {readOnly && (
            <>
              <span className={mutedText}>·</span>
              <span className="text-amber-400">Read-only</span>
            </>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {!readOnly && (
            <button
              type="button"
              onClick={handleEmitSave}
              className={`px-3 py-1 rounded-md text-xs font-medium flex items-center gap-1.5 cursor-pointer transition-colors ${
                isLight
                  ? 'bg-slate-900 text-white hover:bg-slate-800'
                  : 'bg-sky-500 hover:bg-sky-400 text-slate-950 font-semibold'
              }`}
            >
              {savedPulse ? <Check className="w-3.5 h-3.5" /> : <Save className="w-3.5 h-3.5" />}
              <span>{savedPulse ? 'Emitted' : 'Emit Save'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Floating Formatting Toolbox (for Full Canvas & LaTeX) */}
      {toolboxVisible && widget === 'canvas' && !readOnly && (
        <div
          className={`px-4 py-2 border-b ${
            isLight ? 'border-slate-200 bg-white' : 'border-white/10 bg-[#080A0F]'
          } flex flex-wrap items-center gap-1.5`}
          aria-label="Floating Formatting Toolbox"
        >
          <button
            type="button"
            onClick={() => applyInlineFormat('**')}
            className="p-1.5 rounded-md hover:bg-white/10 text-xs flex items-center gap-1 cursor-pointer"
            title="Bold"
          >
            <Bold className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => applyInlineFormat('*')}
            className="p-1.5 rounded-md hover:bg-white/10 text-xs flex items-center gap-1 cursor-pointer"
            title="Italic"
          >
            <Italic className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => applyInlineFormat('`')}
            className="p-1.5 rounded-md hover:bg-white/10 text-xs flex items-center gap-1 cursor-pointer"
            title="Inline code"
          >
            <Code2 className="w-3.5 h-3.5" />
          </button>
          <span className={`mx-1 h-4 w-px ${isLight ? 'bg-slate-200' : 'bg-white/10'}`} />
          <button
            type="button"
            onClick={() => insertCanvasBlock('heading', 1)}
            className="px-2 py-1 rounded-md hover:bg-white/10 text-xs flex items-center gap-1 cursor-pointer"
          >
            <Heading1 className="w-3.5 h-3.5 text-sky-400" />
            <span>H1</span>
          </button>
          <button
            type="button"
            onClick={() => insertCanvasBlock('heading', 2)}
            className="px-2 py-1 rounded-md hover:bg-white/10 text-xs flex items-center gap-1 cursor-pointer"
          >
            <Heading2 className="w-3.5 h-3.5 text-sky-400" />
            <span>H2</span>
          </button>
          <button
            type="button"
            onClick={() => insertCanvasBlock('paragraph')}
            className="px-2 py-1 rounded-md hover:bg-white/10 text-xs flex items-center gap-1 cursor-pointer"
          >
            <Type className="w-3.5 h-3.5 text-slate-400" />
            <span>Text</span>
          </button>
          <button
            type="button"
            onClick={() => insertCanvasBlock('latex')}
            className="px-2 py-1 rounded-md hover:bg-white/10 text-xs flex items-center gap-1 cursor-pointer"
          >
            <Sigma className="w-3.5 h-3.5 text-sky-400" />
            <span>LaTeX</span>
          </button>
          <button
            type="button"
            onClick={() => insertCanvasBlock('code')}
            className="px-2 py-1 rounded-md hover:bg-white/10 text-xs flex items-center gap-1 cursor-pointer"
          >
            <Code2 className="w-3.5 h-3.5 text-emerald-400" />
            <span>Code</span>
          </button>
          <button
            type="button"
            onClick={() => insertCanvasBlock('table')}
            className="px-2 py-1 rounded-md hover:bg-white/10 text-xs flex items-center gap-1 cursor-pointer"
          >
            <TableIcon className="w-3.5 h-3.5 text-amber-400" />
            <span>Table</span>
          </button>
          <button
            type="button"
            onClick={() => insertCanvasBlock('callout')}
            className="px-2 py-1 rounded-md hover:bg-white/10 text-xs flex items-center gap-1 cursor-pointer"
          >
            <Info className="w-3.5 h-3.5 text-sky-300" />
            <span>Callout</span>
          </button>
          <button
            type="button"
            onClick={() => insertCanvasBlock('diagram')}
            className="px-2 py-1 rounded-md hover:bg-white/10 text-xs flex items-center gap-1 cursor-pointer"
          >
            <GitFork className="w-3.5 h-3.5 text-indigo-400" />
            <span>Mermaid</span>
          </button>
        </div>
      )}

      {/* Main Embedded Widget Viewport */}
      <div className="flex-1 p-5 sm:p-6 overflow-y-auto">
        {widget === 'canvas' && (
          <div className="max-w-3xl mx-auto space-y-4">
            <input
              type="text"
              value={title}
              readOnly={readOnly}
              onChange={(e) => {
                setTitle(e.target.value);
                notifyChange(e.target.value, blocks);
              }}
              className="w-full bg-transparent text-2xl font-semibold tracking-tight focus:outline-none"
              placeholder="Untitled Document"
            />
            <div className="space-y-3">
              {blocks.map((block) => {
                const bid = block.id || 'blk';
                const isSelected = activeBlockId === bid;
                return (
                  <div
                    key={bid}
                    onClick={() => {
                      setActiveBlockId(bid);
                      emitToParent('selectionChange', { blockId: bid, text: block.content || '' });
                    }}
                    className={`group relative rounded-xl border p-3.5 transition-colors ${
                      isSelected
                        ? 'border-sky-400/50 bg-sky-500/[0.04]'
                        : isLight
                        ? 'border-slate-200 hover:border-slate-300'
                        : 'border-white/[0.08] hover:border-white/15'
                    }`}
                  >
                    {!readOnly && blocks.length > 1 && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          deleteBlock(bid);
                        }}
                        className="absolute right-2.5 top-2.5 p-1 rounded-md opacity-0 group-hover:opacity-100 text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 cursor-pointer transition-opacity"
                        title="Remove block"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}

                    {block.type === 'latex' ? (
                      <div className="w-full p-4 bg-neutral-950/90 border border-neutral-800/90 rounded-2xl flex flex-col items-center justify-center gap-3 shadow-sm">
                        <LatexObject
                          math={block.content || 'x^2 + y^2 = r^2'}
                          displayMode={true}
                          readOnly={readOnly}
                          onUpdateFormula={(newMath) => updateBlock(bid, { content: newMath })}
                        />
                        {!readOnly && (
                          <div className="w-full flex flex-wrap items-center gap-2">
                            <input
                              type="text"
                              value={block.content || ''}
                              onChange={(e) => updateBlock(bid, { content: e.target.value })}
                              className="flex-1 min-w-[180px] bg-neutral-900 border border-neutral-800 rounded-lg px-3 py-1.5 text-xs font-mono text-indigo-300 focus:outline-none focus:border-indigo-500"
                              placeholder="Enter natural math or LaTeX equation..."
                            />
                            <button
                              type="button"
                              onClick={() => updateBlock(bid, { content: naturalMathToLatex(block.content || '') })}
                              className="px-2.5 py-1.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-neutral-200 text-[11px] font-semibold cursor-pointer inline-flex items-center gap-1 border border-neutral-700 whitespace-nowrap shrink-0"
                            >
                              <Wand2 className="w-3 h-3 text-indigo-400" />
                              <span>Auto-Format</span>
                            </button>
                          </div>
                        )}
                      </div>
                    ) : block.type === 'code' ? (
                      <CodeBlock
                        blockId={bid}
                        initialCode={block.content || ''}
                        initialLanguage={block.language || 'javascript'}
                        readOnly={readOnly}
                        onCodeChange={(nextCode) => updateBlock(bid, { content: nextCode })}
                        onLanguageChange={(nextLang) =>
                          updateBlock(bid, { language: nextLang as ContentBlock['language'] })
                        }
                      />
                    ) : block.type === 'diagram' ? (
                      <MermaidAndFreehandDiagram
                        diagramCode={block.content || ''}
                        diagramType="mermaid"
                        isReadonly={readOnly}
                        onChange={(upd) => {
                          if (typeof upd.diagramCode === 'string') {
                            updateBlock(bid, { content: upd.diagramCode });
                          }
                        }}
                      />
                    ) : block.type === 'table' && block.tableData ? (
                      <TableBlock
                        content={
                          block.content ||
                          tableDataToMarkdown(block.tableData.headers, block.tableData.rows)
                        }
                        tableData={block.tableData}
                        isFocused={isSelected}
                        readOnly={readOnly}
                        onChange={({ content, tableData }) =>
                          updateBlock(bid, { content, tableData })
                        }
                      />
                    ) : block.type === 'callout' ? (
                      (() => {
                        const cType = block.calloutType || 'info';
                        const isTip = cType === 'tip';
                        const isWarn = cType === 'warning';
                        const isInfo = cType === 'info';
                        const containerBg = isTip
                          ? 'bg-emerald-950/20 border-emerald-500/60'
                          : isWarn
                          ? 'bg-amber-950/20 border-amber-500/60'
                          : isInfo
                          ? 'bg-sky-950/20 border-sky-500/60'
                          : 'bg-indigo-950/20 border-indigo-500/60';
                        const titleColor = isTip
                          ? 'text-emerald-400'
                          : isWarn
                          ? 'text-amber-400'
                          : isInfo
                          ? 'text-sky-400'
                          : 'text-indigo-400';
                        const labelText = isTip
                          ? 'TIP & BEST PRACTICE'
                          : isWarn
                          ? 'WARNING & CAUTION'
                          : isInfo
                          ? 'INFORMATION'
                          : 'CALLOUT NOTE';
                        const IconComp = isTip
                          ? Lightbulb
                          : isWarn
                          ? AlertTriangle
                          : isInfo
                          ? Info
                          : AlertCircle;
                        return (
                          <div className={`p-4 border-l-4 rounded-xl text-xs md:text-sm text-neutral-200 shadow-xl ${containerBg}`}>
                            <div className={`flex items-center gap-2 font-extrabold mb-2 pb-1 border-b border-white/10 ${titleColor}`}>
                              <IconComp className="w-4 h-4" />
                              <span className="uppercase text-[10px] tracking-wider">{labelText}</span>
                            </div>
                            <textarea
                              value={block.content || ''}
                              readOnly={readOnly}
                              onChange={(e) => updateBlock(bid, { content: e.target.value })}
                              rows={2}
                              className="w-full bg-transparent text-sm focus:outline-none resize-none"
                            />
                          </div>
                        );
                      })()
                    ) : (
                      <textarea
                        value={block.content || ''}
                        readOnly={readOnly}
                        onChange={(e) => updateBlock(bid, { content: e.target.value })}
                        rows={block.type === 'heading' ? 1 : 2}
                        className={`w-full bg-transparent focus:outline-none resize-none ${
                          block.type === 'heading' && (block.headingLevel || 1) === 1
                            ? 'text-xl font-semibold tracking-tight'
                            : block.type === 'heading'
                            ? 'text-base font-semibold'
                            : 'text-sm leading-relaxed'
                        }`}
                      />
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Standalone LaTeX Math & Equation Editor Widget (Real Workspace LatexObject Block) */}
        {widget === 'latex' && (
          <div className="max-w-3xl mx-auto space-y-4">
            <div className="w-full p-6 bg-neutral-950/90 border border-neutral-800/90 rounded-2xl flex flex-col items-center justify-center gap-4 shadow-xl">
              <LatexObject
                math={primaryBlock.content || 'E = mc^2'}
                displayMode={true}
                readOnly={readOnly}
                onUpdateFormula={(newMath) => {
                  updateBlock(primaryBlock.id || 'blk_1', { content: newMath });
                  setLatexSolvedMsg(null);
                }}
              />

              {!readOnly && (
                <div className="w-full space-y-2.5 pt-2 border-t border-neutral-800/80">
                  <div className="w-full flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      value={primaryBlock.content || ''}
                      onChange={(e) => {
                        updateBlock(primaryBlock.id || 'blk_1', { content: e.target.value });
                        setLatexSolvedMsg(null);
                      }}
                      placeholder="Type natural math (e.g. x^2 - 5x + 6 = 0, sqrt(16)) or LaTeX..."
                      className="flex-1 min-w-[200px] bg-neutral-900 border border-neutral-800 rounded-lg px-3 py-1.5 text-xs font-mono text-indigo-300 focus:outline-none focus:border-indigo-500"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        updateBlock(primaryBlock.id || 'blk_1', {
                          content: naturalMathToLatex(primaryBlock.content || ''),
                        })
                      }
                      className="px-2.5 py-1.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-neutral-200 text-[11px] font-semibold cursor-pointer inline-flex items-center gap-1 border border-neutral-700 whitespace-nowrap shrink-0"
                    >
                      <Wand2 className="w-3 h-3 text-indigo-400" />
                      <span>Auto-Format</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const res = trySolveEquationLocally(primaryBlock.content || '');
                        setLatexSolvedMsg(
                          res?.summary || res?.solution || 'Symbolic expression verified via KaTeX.'
                        );
                      }}
                      className="px-2.5 py-1.5 rounded-lg bg-emerald-600/90 hover:bg-emerald-500 text-white text-[11px] font-semibold cursor-pointer inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                    >
                      <Calculator className="w-3 h-3" />
                      <span>Solve</span>
                    </button>
                  </div>

                  {toolboxVisible && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      {LATEX_SNIPPETS.map((item) => (
                        <button
                          key={item.label}
                          type="button"
                          onClick={() =>
                            updateBlock(primaryBlock.id || 'blk_1', {
                              content: `${primaryBlock.content || ''} + ${item.tex}`,
                            })
                          }
                          className="px-2.5 py-1 rounded-md border border-neutral-800 bg-neutral-900 hover:border-indigo-500/60 text-xs text-neutral-200 cursor-pointer"
                        >
                          + {item.label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {latexSolvedMsg && (
                <div className="w-full px-3.5 py-2.5 rounded-xl bg-emerald-950/35 border border-emerald-500/35 text-xs text-emerald-200">
                  <span className="font-semibold text-emerald-300">Result: </span>
                  {latexSolvedMsg}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Standalone Interactive Code Block Widget (Real Workspace CodeBlock) */}
        {widget === 'code' && (
          <div className="max-w-4xl mx-auto">
            <CodeBlock
              blockId={primaryBlock.id || 'embed-code-block'}
              initialCode={primaryBlock.content || ''}
              initialLanguage={primaryBlock.language || 'javascript'}
              readOnly={readOnly}
              onCodeChange={(nextCode) =>
                updateBlock(primaryBlock.id || 'blk_1', { content: nextCode })
              }
              onLanguageChange={(nextLang) =>
                updateBlock(primaryBlock.id || 'blk_1', {
                  language: nextLang as ContentBlock['language'],
                })
              }
            />
          </div>
        )}

        {/* Standalone Structured Data Table Widget (Real Workspace TableBlock) */}
        {widget === 'table' && (
          <div className="max-w-4xl mx-auto">
            {(() => {
              const tableData = primaryBlock.tableData || {
                headers: ['Service', 'Latency (p95)', 'Throughput', 'Status'],
                rows: [
                  ['Canvas Embed API', '18 ms', '1,420 req/s', 'Nominal'],
                  ['LaTeX Renderer', '4 ms', '4,800 ops/s', 'Nominal'],
                  ['Delta Sync Engine', '24 ms', '980 req/s', 'Nominal'],
                ],
                headerTheme: 'cyan' as const,
                zebraStripes: true,
              };
              return (
                <TableBlock
                  content={
                    primaryBlock.content ||
                    tableDataToMarkdown(tableData.headers, tableData.rows)
                  }
                  tableData={tableData}
                  isFocused={!readOnly}
                  readOnly={readOnly}
                  onChange={({ content, tableData: nextTableData }) =>
                    updateBlock(primaryBlock.id || 'blk_1', {
                      content,
                      tableData: nextTableData,
                    })
                  }
                />
              );
            })()}
          </div>
        )}

        {/* Standalone Editorial Callout Widget (Real Workspace Callout Chrome) */}
        {widget === 'callout' && (() => {
          const cType = primaryBlock.calloutType || 'info';
          const isTip = cType === 'tip';
          const isWarn = cType === 'warning';
          const isInfo = cType === 'info';
          const containerBg = isTip
            ? 'bg-emerald-950/20 border-emerald-500/60'
            : isWarn
            ? 'bg-amber-950/20 border-amber-500/60'
            : isInfo
            ? 'bg-sky-950/20 border-sky-500/60'
            : 'bg-indigo-950/20 border-indigo-500/60';
          const titleColor = isTip
            ? 'text-emerald-400'
            : isWarn
            ? 'text-amber-400'
            : isInfo
            ? 'text-sky-400'
            : 'text-indigo-400';
          const labelText = isTip
            ? 'TIP & BEST PRACTICE'
            : isWarn
            ? 'WARNING & CAUTION'
            : isInfo
            ? 'INFORMATION'
            : 'CALLOUT NOTE';
          const IconComp = isTip
            ? Lightbulb
            : isWarn
            ? AlertTriangle
            : isInfo
            ? Info
            : AlertCircle;

          return (
            <div className="max-w-2xl mx-auto space-y-3">
              {!readOnly && (
                <div className="flex items-center gap-1.5">
                  {(['info', 'tip', 'warning', 'note'] as const).map((variant) => (
                    <button
                      key={variant}
                      type="button"
                      onClick={() => updateBlock(primaryBlock.id || 'blk_1', { calloutType: variant })}
                      className={`px-3 py-1 rounded-md border text-xs capitalize cursor-pointer ${
                        cType === variant
                          ? 'border-indigo-400/60 bg-indigo-500/15 text-white'
                          : 'border-white/10 bg-[#0D1017] text-slate-400 hover:text-white'
                      }`}
                    >
                      {variant}
                    </button>
                  ))}
                </div>
              )}
              <div className={`p-4 border-l-4 rounded-xl text-xs md:text-sm text-neutral-200 shadow-xl ${containerBg}`}>
                <div className={`flex items-center gap-2 font-extrabold mb-2 pb-1 border-b border-white/10 ${titleColor}`}>
                  <IconComp className="w-4 h-4" />
                  <span className="uppercase text-[10px] tracking-wider">{labelText}</span>
                </div>
                <textarea
                  value={primaryBlock.content || ''}
                  readOnly={readOnly}
                  onChange={(e) => updateBlock(primaryBlock.id || 'blk_1', { content: e.target.value })}
                  rows={3}
                  className="w-full bg-transparent text-sm leading-relaxed focus:outline-none resize-none"
                />
              </div>
            </div>
          );
        })()}

        {/* Standalone Mermaid Diagram Widget */}
        {widget === 'diagram' && (
          <div className="max-w-4xl mx-auto">
            <MermaidAndFreehandDiagram
              diagramCode={primaryBlock.content || ''}
              diagramType="mermaid"
              isReadonly={readOnly}
              onChange={(upd) => {
                if (typeof upd.diagramCode === 'string') {
                  updateBlock(primaryBlock.id || 'blk_1', { content: upd.diagramCode });
                }
              }}
            />
          </div>
        )}

        {/* Standalone Interactive Mindmap Widget (Real Workspace InteractiveMindmap) */}
        {widget === 'mindmap' && (
          <div className="max-w-5xl mx-auto">
            <Suspense
              fallback={
                <div className="h-[460px] flex items-center justify-center text-xs text-neutral-400">
                  Loading interactive mindmap...
                </div>
              }
            >
              <InteractiveMindmap
                initialData={
                  primaryBlock.mindmapData ||
                  parseOutlineToMindMapNode(primaryBlock.content || '')
                }
                documentTitle={title || 'JottingLabs Mind Map'}
                initialFileName={title || 'JottingLabs Mind Map'}
                height="480px"
                readOnly={readOnly}
                disableRemoteSync={true}
                onSave={(nextTree) =>
                  updateBlock(primaryBlock.id || 'blk_1', { mindmapData: nextTree })
                }
              />
            </Suspense>
          </div>
        )}
      </div>
    </div>
  );
};
