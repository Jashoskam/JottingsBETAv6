import React, { useState, useEffect, useRef, useMemo, Suspense } from 'react';
import { ContentBlock } from '../types';
import { useAppTheme } from '../context/ThemeContext';

const Editor = React.lazy(() => import('@monaco-editor/react'));

export const DEFAULT_INTERACTIVE_TITLE = '';
export const DEFAULT_INTERACTIVE_HTML = '';
export const DEFAULT_INTERACTIVE_CSS = '';
export const DEFAULT_INTERACTIVE_JS = '';

interface InteractiveBlockProps {
  block: ContentBlock;
  readOnly?: boolean;
  isFocused?: boolean;
  fillHeight?: boolean;
  onUpdateBlock?: (updated: Partial<ContentBlock>) => void;
  onFocus?: () => void;
}

function buildHeightObserverScript(channelId: string): string {
  const safeChannelJson = JSON.stringify(channelId);
  return `<script>
  (function () {
    var CHANNEL_ID = ${safeChannelJson};
    var lastPostedHeight = 0;

    function measureHeight() {
      var root = document.getElementById('__jotting_interactive_root');
      if (root) {
        var rectH = Math.ceil(root.getBoundingClientRect().height);
        var scrollH = Math.ceil(root.scrollHeight || 0);
        return Math.max(rectH, scrollH, 32);
      }
      var body = document.body;
      if (!body) return 32;
      var bodyStyle = window.getComputedStyle(body);
      var padTop = parseFloat(bodyStyle.paddingTop) || 0;
      var padBottom = parseFloat(bodyStyle.paddingBottom) || 0;
      var minTop = Infinity;
      var maxBottom = 0;
      var children = body.children;
      for (var i = 0; i < children.length; i++) {
        var el = children[i];
        if (el.tagName === 'SCRIPT' || el.tagName === 'STYLE' || el.tagName === 'LINK') continue;
        var rect = el.getBoundingClientRect();
        if (rect.height <= 0 && el.scrollHeight <= 0) continue;
        var cs = window.getComputedStyle(el);
        var mt = parseFloat(cs.marginTop) || 0;
        var mb = parseFloat(cs.marginBottom) || 0;
        minTop = Math.min(minTop, rect.top - mt);
        maxBottom = Math.max(maxBottom, rect.bottom + mb, rect.top + el.scrollHeight + mb);
      }
      if (minTop === Infinity) {
        return Math.max(Math.ceil(body.scrollHeight || 0), 32);
      }
      var span = Math.ceil((maxBottom - minTop) + padTop + padBottom);
      return Math.max(span, 32);
    }

    function postHeight() {
      var nextHeight = measureHeight();
      if (Math.abs(nextHeight - lastPostedHeight) >= 1) {
        lastPostedHeight = nextHeight;
        try {
          window.parent.postMessage(
            { type: 'jotting-interactive-resize', channelId: CHANNEL_ID, height: nextHeight },
            '*'
          );
        } catch (e) {}
      }
    }

    function schedulePostHeight() {
      window.requestAnimationFrame(postHeight);
    }

    var target = document.getElementById('__jotting_interactive_root') || document.body;
    if (typeof ResizeObserver !== 'undefined' && target) {
      var ro = new ResizeObserver(schedulePostHeight);
      ro.observe(target);
      if (target === document.body) {
        for (var i = 0; i < document.body.children.length; i++) {
          var child = document.body.children[i];
          if (child.tagName !== 'SCRIPT' && child.tagName !== 'STYLE' && child.tagName !== 'LINK') {
            ro.observe(child);
          }
        }
      }
    }
    if (typeof MutationObserver !== 'undefined') {
      if (target) {
        var mo = new MutationObserver(schedulePostHeight);
        mo.observe(target, { childList: true, subtree: true, attributes: true });
      }
      if (document.head) {
        var headMo = new MutationObserver(function () {
          schedulePostHeight();
          setTimeout(postHeight, 40);
        });
        headMo.observe(document.head, { childList: true, subtree: true });
      }
    }
    if (document.readyState === 'complete') {
      postHeight();
      setTimeout(postHeight, 60);
      setTimeout(postHeight, 250);
    } else {
      window.addEventListener('load', function () {
        postHeight();
        setTimeout(postHeight, 60);
        setTimeout(postHeight, 250);
        setTimeout(postHeight, 600);
      });
    }
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(function () {
        schedulePostHeight();
        setTimeout(postHeight, 50);
      });
    }
    window.addEventListener('resize', schedulePostHeight);
    window.__jottingPostHeight = postHeight;
  })();
<\/script>`;
}

function buildInteractiveSrcDoc(singleCode: string, channelId: string): string {
  const code = singleCode || '';
  const observerScript = buildHeightObserverScript(channelId);
  const baseResetStyle = `<style id="__jotting_base_reset">
  *, *::before, *::after { box-sizing: border-box; }
  html, body {
    margin: 0;
    padding: 0;
    width: 100%;
    background: transparent;
    overflow-x: hidden;
    overflow-y: hidden;
  }
</style>`;

  const isFullHtmlDoc = /<!doctype\s+html|<html[\s>]/i.test(code);

  if (isFullHtmlDoc) {
    let doc = code;

    if (/<head[\s>]/i.test(doc)) {
      doc = doc.replace(/<head([^>]*)>/i, `<head$1>\n${baseResetStyle}`);
    } else if (/<html[\s>]/i.test(doc)) {
      doc = doc.replace(/<html([^>]*)>/i, `<html$1>\n<head>${baseResetStyle}</head>`);
    } else {
      doc = `${baseResetStyle}\n${doc}`;
    }

    if (/<\/body>/i.test(doc)) {
      doc = doc.replace(/<\/body>/i, `${observerScript}\n</body>`);
    } else {
      doc = `${doc}\n${observerScript}`;
    }

    return doc;
  }

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <link rel="preconnect" href="https://fonts.googleapis.com" />
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
    <link href="https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;500;600;700&family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap" rel="stylesheet" />
    ${baseResetStyle}
    <style>
      #__jotting_interactive_root {
        width: 100%;
        margin: 0;
        padding: 0;
        display: flow-root;
      }
    </style>
  </head>
  <body>
    <div id="__jotting_interactive_root">${code}</div>
    ${observerScript}
  </body>
</html>`;
}

export const InteractiveBlock: React.FC<InteractiveBlockProps> = ({
  block,
  readOnly = false,
  fillHeight = false,
  onUpdateBlock,
  onFocus,
}) => {
  const { isLight } = useAppTheme();
  const title =
    block.interactiveTitle !== undefined
      ? block.interactiveTitle
      : block.content || '';

  const singleCode = useMemo(() => {
    const html = block.interactiveHtml ?? '';
    const css = block.interactiveCss?.trim() || '';
    const js = block.interactiveJs?.trim() || '';
    if (!css && !js) return html;
    const parts: string[] = [];
    if (css) parts.push(`<style>\n${css}\n</style>`);
    if (html) parts.push(html);
    if (js) parts.push(`<script>\n${js}\n</script>`);
    return parts.join('\n\n');
  }, [block.interactiveHtml, block.interactiveCss, block.interactiveJs]);

  const hasCode = singleCode.trim().length > 0;

  const [mode, setMode] = useState<'code' | 'preview'>(
    readOnly ? 'preview' : block.interactiveMode || (hasCode ? 'preview' : 'code')
  );
  const [iframeHeight, setIframeHeight] = useState<number>(180);
  const [codeEditorHeight, setCodeEditorHeight] = useState<number>(300);

  const iframeRef = useRef<HTMLIFrameElement>(null);
  const instanceIdRef = useRef<string>(Math.random().toString(36).slice(2, 9));
  const channelId = `${block.id}-${instanceIdRef.current}`;

  useEffect(() => {
    if (readOnly) {
      setMode('preview');
    } else if (block.interactiveMode) {
      setMode(block.interactiveMode);
    }
  }, [readOnly, block.interactiveMode]);

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      const data = event.data;
      if (
        !data ||
        data.type !== 'jotting-interactive-resize' ||
        data.channelId !== channelId
      ) {
        return;
      }
      if (
        iframeRef.current &&
        event.source &&
        event.source !== iframeRef.current.contentWindow
      ) {
        return;
      }
      const nextH = Number(data.height);
      if (Number.isFinite(nextH) && nextH > 0) {
        const clampedH = Math.min(Math.max(Math.ceil(nextH), 32), 12000);
        setIframeHeight((prev) => (Math.abs(prev - clampedH) >= 1 ? clampedH : prev));
      }
    };

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [channelId]);

  const srcDoc = useMemo(
    () => (hasCode ? buildInteractiveSrcDoc(singleCode, channelId) : ''),
    [singleCode, hasCode, channelId]
  );

  const handleModeChange = (nextMode: 'code' | 'preview') => {
    setMode(nextMode);
    onUpdateBlock?.({ interactiveMode: nextMode });
    onFocus?.();
  };

  const handleCodeChange = (val: string | undefined) => {
    const nextVal = val ?? '';
    onUpdateBlock?.({
      interactiveHtml: nextVal,
      interactiveCss: undefined,
      interactiveJs: undefined,
    });
  };

  const startCodeResize = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const startY = e.clientY;
    const startHeight = codeEditorHeight;
    const onMove = (ev: MouseEvent) => {
      const next = Math.max(180, Math.min(720, startHeight + (ev.clientY - startY)));
      setCodeEditorHeight(next);
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  // Reading mode & public view: zero chrome, zero padding, full-area seamless embed
  if (readOnly) {
    if (!hasCode) return null;
    return (
      <div className={`w-full p-0 m-0 border-0 bg-transparent ${fillHeight ? 'h-full flex-1' : ''}`}>
        <iframe
          ref={iframeRef}
          title={title || 'Preview Block'}
          srcDoc={srcDoc}
          sandbox="allow-scripts"
          scrolling="no"
          style={{
            width: '100%',
            height: `${iframeHeight}px`,
            border: 'none',
            display: 'block',
            margin: 0,
            padding: 0,
            background: 'transparent',
            overflow: 'hidden',
          }}
        />
      </div>
    );
  }

  return (
    <div
      onClick={() => onFocus?.()}
      className={`w-full rounded-xl overflow-hidden border border-neutral-800/90 bg-transparent ${
        fillHeight ? 'h-full flex-1 flex flex-col' : ''
      }`}
    >
      {/* Minimal Header: Title + Code/Preview Toggle ONLY */}
      <div className="flex items-center justify-between gap-3 px-3 py-2 bg-[#12131a] border-b border-neutral-800/80 select-none">
        <input
          type="text"
          value={title}
          onChange={(e) =>
            onUpdateBlock?.({
              interactiveTitle: e.target.value,
              content: e.target.value,
            })
          }
          onFocus={() => onFocus?.()}
          placeholder="Preview Block Title"
          className="min-w-0 flex-1 bg-transparent text-xs font-semibold text-neutral-100 placeholder:text-neutral-500 focus:outline-none truncate"
        />

        <div
          className="flex items-center p-0.5 rounded-lg bg-neutral-900 border border-neutral-800 shrink-0"
          role="tablist"
          aria-label="Preview block mode"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'code'}
            onClick={(e) => {
              e.stopPropagation();
              handleModeChange('code');
            }}
            className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              mode === 'code'
                ? 'bg-neutral-800 text-white shadow-xs'
                : 'text-neutral-400 hover:text-neutral-200'
            }`}
          >
            Code
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'preview'}
            onClick={(e) => {
              e.stopPropagation();
              handleModeChange('preview');
            }}
            className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              mode === 'preview'
                ? 'bg-neutral-800 text-white shadow-xs'
                : 'text-neutral-400 hover:text-neutral-200'
            }`}
          >
            Preview
          </button>
        </div>
      </div>

      {mode === 'code' ? (
        <div className="w-full bg-[#1e1e1e] flex flex-col">
          <div style={{ height: `${codeEditorHeight}px` }} className="w-full min-w-0 relative">
            {!hasCode && (
              <div className="pointer-events-none absolute left-14 top-2.5 z-10 text-xs font-mono text-neutral-500/80 select-none">
                Paste HTML, &lt;style&gt;, and &lt;script&gt; code here...
              </div>
            )}
            <Suspense
              fallback={
                <div className="w-full h-full flex items-center justify-center bg-white dark:bg-[#1e1e1e] text-xs text-slate-500 dark:text-neutral-400 font-mono">
                  Loading editor...
                </div>
              }
            >
              <Editor
                key={block.id}
                width="100%"
                height={`${codeEditorHeight}px`}
                language="html"
                value={singleCode}
                theme={isLight ? 'vs' : 'vs-dark'}
                onChange={handleCodeChange}
                options={{
                  minimap: { enabled: false },
                  fontSize: 13,
                  lineNumbers: 'on',
                  scrollBeyondLastLine: false,
                  automaticLayout: true,
                  tabSize: 2,
                  wordWrap: 'on',
                  fontFamily: "'JetBrains Mono', 'Fira Code', monospace",
                  overviewRulerBorder: false,
                  hideCursorInOverviewRuler: true,
                  padding: { top: 10, bottom: 10 },
                }}
              />
            </Suspense>
          </div>

          {/* Subtle bottom resize bar */}
          <div
            onMouseDown={startCodeResize}
            className="h-2 bg-[#14151c] hover:bg-indigo-500/30 border-t border-neutral-800/80 cursor-ns-resize flex items-center justify-center transition-colors"
            title="Drag to resize code editor"
          >
            <div className="w-8 h-0.5 rounded-full bg-neutral-700" />
          </div>
        </div>
      ) : hasCode ? (
        <div className="w-full p-0 m-0 bg-transparent">
          <iframe
            ref={iframeRef}
            title={title || 'Preview Block'}
            srcDoc={srcDoc}
            sandbox="allow-scripts"
            scrolling="no"
            style={{
              width: '100%',
              height: `${iframeHeight}px`,
              border: 'none',
              display: 'block',
              margin: 0,
              padding: 0,
              background: 'transparent',
              overflow: 'hidden',
            }}
          />
        </div>
      ) : (
        <div className="w-full py-8 px-4 flex flex-col items-center justify-center gap-2 bg-[#141519]/60 text-center">
          <p className="text-xs text-neutral-400">
            Empty preview block. Paste your HTML, CSS, and JS in Code view.
          </p>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              handleModeChange('code');
            }}
            className="px-3 py-1 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-xs font-medium text-neutral-100 transition-colors cursor-pointer"
          >
            Open Code
          </button>
        </div>
      )}
    </div>
  );
};
