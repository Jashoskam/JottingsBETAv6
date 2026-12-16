import React, { useState, useMemo, Suspense } from 'react';
const Editor = React.lazy(() => import('@monaco-editor/react'));
import {
  Copy,
  Check,
  Code as CodeIcon,
  Code2,
  ChevronDown,
  Play,
  Square,
  Terminal,
  ArrowDownCircle,
  Sparkles,
  Search,
  CornerDownLeft,
  X,
} from 'lucide-react';
import { ExecutionResult } from '../types';
import {
  detectCodeLanguage,
  isLanguageRunnable,
} from '../utils/codeLanguageUtils';
import {
  registerMonacoIntelliSense,
  registerWorkspaceCodeSymbols,
  unregisterWorkspaceCodeSymbols,
  extractSymbolsFromCode,
  getAllRegisteredCodeSymbols,
  getCatalogForLanguage,
  getActiveCallContext,
  CodeFunctionSymbol,
  LanguageBuiltinItem,
} from '../utils/codeIntelliSense';
import { useInteractiveCodeRunner } from '../hooks/useInteractiveCodeRunner';
import { VsCodeTerminal } from './VsCodeTerminal';
import { useAppTheme } from '../context/ThemeContext';

interface CodeBlockProps {
  initialCode: string;
  initialLanguage?: string;
  initialExecutionResult?: ExecutionResult;
  initialOutput?: string;
  blockId: string;
  readOnly?: boolean;
  hideControls?: boolean;
  sharedDocumentSlug?: string;
  sharedNoteId?: string;
  autoFocus?: boolean;
  fillHeight?: boolean;
  onCodeChange?: (code: string) => void;
  onLanguageChange?: (lang: string) => void;
  onExecutionComplete?: (result: ExecutionResult | undefined) => void;
}

const SUPPORTED_LANGS: { id: string; label: string; monaco: string }[] = [
  { id: 'text', label: 'Plain text', monaco: 'plaintext' },
  { id: 'c', label: 'C (GCC)', monaco: 'c' },
  { id: 'cpp', label: 'C++ (G++)', monaco: 'cpp' },
  { id: 'python', label: 'Python', monaco: 'python' },
  { id: 'javascript', label: 'JavaScript', monaco: 'javascript' },
  { id: 'typescript', label: 'TypeScript', monaco: 'typescript' },
  { id: 'html', label: 'HTML', monaco: 'html' },
  { id: 'css', label: 'CSS', monaco: 'css' },
  { id: 'json', label: 'JSON', monaco: 'json' },
  { id: 'markdown', label: 'Markdown', monaco: 'markdown' },
  { id: 'rust', label: 'Rust', monaco: 'rust' },
  { id: 'go', label: 'Go', monaco: 'go' },
  { id: 'sql', label: 'SQL', monaco: 'sql' },
  { id: 'bash', label: 'Bash / Shell', monaco: 'shell' },
];

const hasSavedResult = (res?: ExecutionResult, fallbackOutput?: string): boolean => {
  if (res) {
    if (res.stdout || res.stderr || res.exitCode !== undefined) return true;
    if (res.status === 'success' || res.status === 'failed' || res.status === 'error') return true;
  }
  return Boolean(fallbackOutput && fallbackOutput.trim().length > 0);
};

const stripSnippetPlaceholders = (snippet: string): string =>
  snippet
    .replace(/\$\{\d+:([^}]*)\}/g, '$1')
    .replace(/\$\{\d+\}/g, '')
    .replace(/\$\d+/g, '');

const normalizeLangProp = (raw?: string): string => {
  const t = (raw || '').trim().toLowerCase();
  if (!t || t === 'auto' || t === 'unknown') return '';
  if (t === 'plaintext' || t === 'plain' || t === 'txt') return 'text';
  const found = SUPPORTED_LANGS.find((l) => l.id === t || l.monaco === t);
  return found ? found.id : t;
};

const shouldStartInAutoDetect = (rawLang?: string, rawCode?: string): boolean => {
  const norm = normalizeLangProp(rawLang);
  if (!norm) return true;
  // Recover from legacy default bug where C/C++ starter code was tagged 'python'
  const src = rawCode || '';
  if (norm === 'python' && (/#include\s*</.test(src) || /\bint\s+main\s*\(/.test(src))) {
    return true;
  }
  return false;
};

export const CodeBlock: React.FC<CodeBlockProps> = ({
  initialCode,
  initialLanguage = '',
  initialExecutionResult,
  initialOutput,
  blockId,
  readOnly = false,
  hideControls = false,
  sharedDocumentSlug,
  sharedNoteId,
  autoFocus = false,
  fillHeight = false,
  onCodeChange,
  onLanguageChange,
  onExecutionComplete,
}) => {
  const { isLight } = useAppTheme();

  const [code, setCode] = useState(initialCode);
  const [isAutoDetectMode, setIsAutoDetectMode] = useState<boolean>(() =>
    shouldStartInAutoDetect(initialLanguage, initialCode)
  );
  const [language, setLanguage] = useState(() => {
    const autoMode = shouldStartInAutoDetect(initialLanguage, initialCode);
    if (!autoMode) {
      const normalized = normalizeLangProp(initialLanguage);
      if (normalized) return normalized;
    }
    const detected = detectCodeLanguage(initialCode || '');
    return detected && detected !== 'text' ? detected : (initialCode || '').trim() ? 'text' : 'c';
  });
  const [copied, setCopied] = useState(false);
  const [showFunctionsPalette, setShowFunctionsPalette] = useState(false);
  const [functionSearchQuery, setFunctionSearchQuery] = useState('');
  const [activeCallHint, setActiveCallHint] = useState<{
    fnName: string;
    paramIndex: number;
    signature: string;
    params: string[];
    documentation?: string;
  } | null>(null);

  const lastEmittedCodeRef = React.useRef<string>(initialCode);
  const lastEmittedLangRef = React.useRef<string>('');
  const lastBlockIdRef = React.useRef<string>(blockId);
  const editorInstanceRef = React.useRef<any>(null);
  const monacoRef = React.useRef<any>(null);
  const editorContainerRef = React.useRef<HTMLDivElement | null>(null);
  const languageRef = React.useRef<string>(language);
  languageRef.current = language;

  React.useEffect(() => {
    const normalized = normalizeLangProp(initialLanguage);
    if (!normalized) {
      setIsAutoDetectMode(true);
      return;
    }
    if (normalized === lastEmittedLangRef.current) {
      return;
    }
    if (shouldStartInAutoDetect(initialLanguage, initialCode)) {
      setIsAutoDetectMode(true);
      const detected = detectCodeLanguage(initialCode || '');
      if (detected && detected !== languageRef.current) {
        setLanguage(detected);
      }
      return;
    }
    setIsAutoDetectMode(false);
    setLanguage(normalized);
  }, [initialLanguage, initialCode]);

  React.useEffect(() => {
    if (lastBlockIdRef.current !== blockId) {
      lastBlockIdRef.current = blockId;
      lastEmittedCodeRef.current = initialCode;
      setCode(initialCode);
      const auto = shouldStartInAutoDetect(initialLanguage, initialCode);
      setIsAutoDetectMode(auto);
      if (auto && initialCode?.trim()) {
        const detected = detectCodeLanguage(initialCode);
        if (detected) setLanguage(detected);
      }
      return;
    }
    if (initialCode === lastEmittedCodeRef.current) {
      return;
    }
    lastEmittedCodeRef.current = initialCode;
    setCode(initialCode);
    if (!initialCode || !initialCode.trim()) {
      setIsAutoDetectMode(true);
    }
  }, [initialCode, initialLanguage, blockId]);

  // Register local/workspace functions so other blocks & autocomplete discover them immediately
  React.useEffect(() => {
    registerWorkspaceCodeSymbols(blockId, code, language);
    return () => {
      unregisterWorkspaceCodeSymbols(blockId);
    };
  }, [blockId, code, language]);

  const localSymbols = useMemo(
    () => extractSymbolsFromCode(code, language, blockId),
    [code, language, blockId]
  );

  const appSymbols = useMemo(() => {
    const localNames = new Set(localSymbols.map((s) => `${s.name}:${s.line}`));
    return getAllRegisteredCodeSymbols().filter(
      (s) => s.blockId !== blockId && !localNames.has(`${s.name}:${s.line}`)
    );
  }, [blockId, localSymbols, showFunctionsPalette]);

  const languageCatalog = useMemo(() => getCatalogForLanguage(language), [language]);

  const filteredLocalAndAppSymbols = useMemo(() => {
    const q = functionSearchQuery.trim().toLowerCase();
    const combined = [...localSymbols, ...appSymbols];
    if (!q) return combined;
    return combined.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        s.signature.toLowerCase().includes(q) ||
        (s.documentation || '').toLowerCase().includes(q)
    );
  }, [localSymbols, appSymbols, functionSearchQuery]);

  const filteredBuiltins = useMemo(() => {
    const q = functionSearchQuery.trim().toLowerCase();
    if (!q) return languageCatalog;
    return languageCatalog.filter(
      (b) =>
        b.label.toLowerCase().includes(q) ||
        b.signature.toLowerCase().includes(q) ||
        b.documentation.toLowerCase().includes(q)
    );
  }, [languageCatalog, functionSearchQuery]);

  // Interactive Runner & VS Code Terminal state
  const [showConsole, setShowConsole] = useState(() =>
    hasSavedResult(initialExecutionResult, initialOutput)
  );
  const [preStdin, setPreStdin] = useState('');
  const [terminalMaximized, setTerminalMaximized] = useState(false);

  const runner = useInteractiveCodeRunner({
    language,
    sharedDocumentSlug,
    sharedNoteId,
    blockId,
    initialExecutionResult,
    initialOutput,
    onExecutionComplete,
  });

  const activeLangConfig =
    SUPPORTED_LANGS.find((l) => l.id === language) ||
    SUPPORTED_LANGS.find((l) => l.monaco === language) ||
    SUPPORTED_LANGS[1];

  const handleCopy = () => {
    navigator.clipboard.writeText(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const isRunnable = isLanguageRunnable(language);

  const handleRunCode = async () => {
    if (runner.isRunning) return;
    setShowConsole(true);
    await runner.runCode(code, { stdin: preStdin });
  };

  const handleJumpToLine = (line: number, column = 1) => {
    const ed = editorInstanceRef.current;
    if (!ed) return;
    try {
      ed.revealLineInCenter(line);
      ed.setPosition({ lineNumber: line, column });
      ed.focus();
    } catch {}
  };

  const applyAutoDetectionIfEnabled = (updatedCode: string) => {
    if (!isAutoDetectMode) return;
    if (!updatedCode.trim()) return;
    const detected = detectCodeLanguage(updatedCode);
    const matched = SUPPORTED_LANGS.find((l) => l.id === detected || l.monaco === detected);
    if (matched && matched.id !== language) {
      setLanguage(matched.id);
      lastEmittedLangRef.current = matched.id;
      onLanguageChange?.(matched.id);
    }
  };

  const handleSelectLanguage = (selectedValue: string) => {
    if (selectedValue === 'auto') {
      setIsAutoDetectMode(true);
      const detected = detectCodeLanguage(code);
      const matched =
        SUPPORTED_LANGS.find((l) => l.id === detected || l.monaco === detected) ||
        activeLangConfig;
      setLanguage(matched.id);
      lastEmittedLangRef.current = matched.id;
      onLanguageChange?.(matched.id);
      return;
    }
    setIsAutoDetectMode(false);
    setLanguage(selectedValue);
    lastEmittedLangRef.current = selectedValue;
    onLanguageChange?.(selectedValue);
  };

  const insertTextIntoEditor = (snippetText: string) => {
    const ed = editorInstanceRef.current;
    if (!ed) {
      const next = code ? `${code}\n${stripSnippetPlaceholders(snippetText)}` : stripSnippetPlaceholders(snippetText);
      lastEmittedCodeRef.current = next;
      setCode(next);
      onCodeChange?.(next);
      return;
    }

    ed.focus();
    try {
      const snippetController = ed.getContribution('snippetController2');
      if (snippetController && typeof snippetController.insert === 'function') {
        snippetController.insert(snippetText);
        return;
      }
    } catch {}

    const plain = stripSnippetPlaceholders(snippetText);
    const sel = ed.getSelection();
    if (sel) {
      ed.executeEdits('function-palette', [
        {
          range: sel,
          text: plain,
          forceMoveMarkers: true,
        },
      ]);
    }
  };

  const insertSymbolCall = (sym: CodeFunctionSymbol) => {
    const argSnippets =
      sym.params.length > 0
        ? sym.params
            .map((p, idx) => `\${${idx + 1}:${p.split(/\s+/).pop()?.replace(/[=*&[\]]/g, '') || `arg${idx + 1}`}}`)
            .join(', ')
        : '';
    const snippet = sym.kind === 'function' ? `${sym.name}(${argSnippets})` : sym.name;
    insertTextIntoEditor(snippet);
  };

  const insertBuiltinItem = (item: LanguageBuiltinItem) => {
    insertTextIntoEditor(item.insertText);
  };

  const updateActiveCallHintFromEditor = (ed: any, currentCode: string, currentLang: string) => {
    try {
      const pos = ed.getPosition();
      if (!pos) {
        setActiveCallHint(null);
        return;
      }
      const ctx = getActiveCallContext(currentCode, pos.lineNumber, pos.column);
      if (!ctx) {
        setActiveCallHint(null);
        return;
      }
      const allSyms = [
        ...extractSymbolsFromCode(currentCode, currentLang, blockId),
        ...getAllRegisteredCodeSymbols(),
      ];
      const sym = allSyms.find((s) => s.name === ctx.fnName);
      if (sym) {
        setActiveCallHint({
          fnName: sym.name,
          paramIndex: ctx.paramIndex,
          signature: sym.signature,
          params: sym.params,
          documentation: sym.documentation,
        });
        return;
      }
      const builtin = getCatalogForLanguage(currentLang).find(
        (b) => b.label === ctx.fnName || b.label.endsWith(`.${ctx.fnName}`)
      );
      if (builtin) {
        setActiveCallHint({
          fnName: builtin.label,
          paramIndex: ctx.paramIndex,
          signature: builtin.signature,
          params: builtin.params || [],
          documentation: builtin.documentation,
        });
        return;
      }
      setActiveCallHint(null);
    } catch {
      setActiveCallHint(null);
    }
  };

  const actualLineCount = Math.max(1, (code || '').split('\n').length);
  const visibleLineCount = Math.min(28, actualLineCount);
  const editorHeightNum = Math.max(84, visibleLineCount * 20 + 14);
  const editorHeight = `${editorHeightNum}px`;

  React.useEffect(() => {
    const container = editorContainerRef.current;
    if (!container) return;

    const triggerLayout = () => {
      const ed = editorInstanceRef.current;
      if (!ed) return;
      try {
        const rect = container.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
          ed.layout({ width: Math.floor(rect.width), height: Math.floor(rect.height) });
        } else {
          ed.layout();
        }
      } catch {}
    };

    const rafId = window.requestAnimationFrame(triggerLayout);
    const timerId = window.setTimeout(triggerLayout, 180);

    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(() => {
        window.requestAnimationFrame(triggerLayout);
      });
      ro.observe(container);
    }

    return () => {
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(timerId);
      if (ro) ro.disconnect();
    };
  }, [editorHeightNum, fillHeight, blockId]);

  const isPlainTextMode = language === 'text' || language === 'plaintext';

  const handleDownloadPlainText = () => {
    const blob = new Blob([code + '\n'], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'snippet.txt';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  if (isPlainTextMode && !fillHeight) {
    const plainLines = Math.max(1, Math.min(20, (code || '').split('\n').length));
    return (
      <div className="my-2 rounded-2xl overflow-hidden bg-slate-50 dark:bg-[#1e1f22] border border-slate-200 dark:border-white/[0.08] shadow-sm group min-w-0">
        {/* Compact Header Bar */}
        <div className="px-4 pt-2.5 pb-1 flex items-center justify-between text-xs select-none">
          <div className="flex items-center gap-2 text-slate-700 dark:text-neutral-200">
            <Code2 className="w-4 h-4 text-slate-500 dark:text-neutral-400 shrink-0" strokeWidth={1.8} />
            {readOnly ? (
              <span className="text-[13px] font-medium text-slate-800 dark:text-neutral-200 font-sans">Plain text</span>
            ) : (
              <div className="relative inline-block">
                <select
                  value={isAutoDetectMode ? 'auto' : 'text'}
                  onChange={(e) => handleSelectLanguage(e.target.value)}
                  className="bg-transparent hover:bg-slate-200/70 dark:hover:bg-white/[0.06] text-slate-800 dark:text-neutral-200 text-[13px] font-medium font-sans py-0.5 pl-1 pr-5 rounded-lg focus:outline-none cursor-pointer appearance-none"
                >
                  <option value="auto" className="bg-white dark:bg-neutral-900 text-slate-900 dark:text-neutral-200">
                    Auto (Plain text)
                  </option>
                  {SUPPORTED_LANGS.map((lang) => (
                    <option key={lang.id} value={lang.id} className="bg-white dark:bg-neutral-900 text-slate-900 dark:text-neutral-200">
                      {lang.label}
                    </option>
                  ))}
                </select>
                <ChevronDown className="w-3 h-3 text-slate-500 dark:text-neutral-400 absolute right-1 top-1.5 pointer-events-none" />
              </div>
            )}
          </div>

          {!hideControls && (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleDownloadPlainText}
                title="Download snippet.txt"
                className="p-1 rounded-full text-slate-500 dark:text-neutral-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-white/[0.08] transition-colors cursor-pointer"
              >
                <ArrowDownCircle className="w-[15px] h-[15px]" strokeWidth={1.75} />
              </button>
              <button
                type="button"
                onClick={handleCopy}
                title={copied ? 'Copied' : 'Copy text'}
                className="p-1 rounded-full text-slate-500 dark:text-neutral-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-white/[0.08] transition-colors cursor-pointer"
              >
                {copied ? (
                  <Check className="w-[14px] h-[14px] text-emerald-600 dark:text-emerald-400" strokeWidth={2} />
                ) : (
                  <Copy className="w-[14px] h-[14px]" strokeWidth={1.75} />
                )}
              </button>
            </div>
          )}
        </div>

        <div className="px-4 pb-3 pt-1">
          {readOnly ? (
            <pre className="m-0 bg-transparent p-0 font-mono text-[13px] leading-[1.45] whitespace-pre-wrap break-words text-slate-800 dark:text-[#e5e7eb]">
              {code}
            </pre>
          ) : (
            <textarea
              value={code}
              rows={plainLines}
              autoFocus={autoFocus}
              placeholder="Paste or type code here (language auto-detects)..."
              onChange={(e) => {
                const updated = e.target.value;
                lastEmittedCodeRef.current = updated;
                setCode(updated);
                onCodeChange?.(updated);

                if (!updated.trim()) {
                  setIsAutoDetectMode(true);
                  return;
                }
                applyAutoDetectionIfEnabled(updated);
              }}
              className="w-full bg-transparent p-0 m-0 font-mono text-[13px] leading-[1.45] text-slate-900 dark:text-[#e5e7eb] placeholder:text-slate-400 dark:placeholder:text-neutral-500 focus:outline-none resize-none overflow-y-auto"
            />
          )}
        </div>
      </div>
    );
  }

  return (
    <div
      className={`@container ${
        fillHeight ? 'my-0 h-full flex-1 flex flex-col bg-white dark:bg-[#1e1e1e]' : 'my-3 bg-white dark:bg-[#0d0e14]'
      } rounded-2xl overflow-hidden border border-slate-200 dark:border-neutral-800 shadow-sm dark:shadow-xl group min-w-0`}
    >
      {/* Header bar */}
      <div className="bg-slate-50/95 dark:bg-[#13151f] px-3 py-2 border-b border-slate-200 dark:border-neutral-800/80 flex items-center justify-between gap-2 text-xs select-none shrink-0 min-w-0">
        <div className="flex items-center gap-2 min-w-0">
          <CodeIcon className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
          {readOnly ? (
            <span className="font-mono text-[11px] text-slate-700 dark:text-neutral-300 font-semibold truncate">
              {activeLangConfig.label}
            </span>
          ) : (
            <div className="relative inline-flex items-center min-w-0">
              <select
                value={isAutoDetectMode ? 'auto' : language}
                aria-label="Code language"
                onChange={(e) => handleSelectLanguage(e.target.value)}
                className="h-7 bg-white dark:bg-neutral-900/90 hover:bg-slate-100 dark:hover:bg-neutral-800 text-slate-800 dark:text-neutral-200 text-xs font-mono pl-2.5 pr-6 rounded-lg border border-slate-200 dark:border-neutral-700/80 focus:outline-none focus-visible:ring-1 focus-visible:ring-sky-500 cursor-pointer appearance-none max-w-[160px] @[380px]:max-w-none truncate"
              >
                <option value="auto" className="bg-white dark:bg-neutral-900 text-slate-900 dark:text-neutral-200">
                  Auto ({activeLangConfig.label})
                </option>
                {SUPPORTED_LANGS.map((lang) => (
                  <option key={lang.id} value={lang.id} className="bg-white dark:bg-neutral-900 text-slate-900 dark:text-neutral-200">
                    {lang.label}
                  </option>
                ))}
              </select>
              <ChevronDown className="w-3 h-3 text-slate-500 dark:text-neutral-400 absolute right-2 pointer-events-none" />
            </div>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {/* IDE Functions & Snippets Palette Toggle */}
          {!readOnly && !hideControls && (
            <button
              type="button"
              onClick={() => setShowFunctionsPalette((v) => !v)}
              className={`inline-flex items-center justify-center gap-1.5 h-7 px-2 @[460px]:px-2.5 rounded-lg border transition-colors cursor-pointer text-[11px] whitespace-nowrap shrink-0 ${
                showFunctionsPalette
                  ? 'bg-indigo-50 dark:bg-indigo-500/20 text-indigo-700 dark:text-indigo-200 border-indigo-300 dark:border-indigo-500/50'
                  : 'bg-white dark:bg-neutral-900/90 hover:bg-slate-100 dark:hover:bg-neutral-800 text-slate-700 dark:text-neutral-200 border-slate-200 dark:border-neutral-700/80'
              }`}
              title="Browse functions in this file/app and insert code templates"
            >
              <Sparkles className="w-3 h-3 text-indigo-600 dark:text-indigo-400 shrink-0" />
              <span className="hidden @[380px]:inline font-medium">
                Functions ({localSymbols.length + appSymbols.length})
              </span>
            </button>
          )}

          {/* Run / Stop Code Button */}
          {(!hideControls || Boolean(sharedDocumentSlug)) && isRunnable && (
            runner.isRunning ? (
              <button
                type="button"
                onClick={runner.killProcess}
                className="inline-flex items-center justify-center gap-1.5 h-7 px-2.5 rounded-lg text-[11px] font-semibold bg-rose-600 hover:bg-rose-500 text-white transition-colors cursor-pointer whitespace-nowrap shrink-0"
                title="Stop Running Process (Ctrl+C)"
              >
                <Square className="w-3 h-3 fill-white shrink-0" />
                <span>Stop</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={handleRunCode}
                className="inline-flex items-center justify-center gap-1.5 h-7 px-2.5 rounded-lg text-[11px] font-semibold bg-[#0078d4] hover:bg-[#1a8ad4] text-white active:scale-[0.98] transition-all cursor-pointer whitespace-nowrap shrink-0"
                title={language === 'c' ? 'Compile & Run C Code (GCC)' : 'Run Code'}
              >
                <Play className="w-3 h-3 fill-white shrink-0" />
                <span>Run</span>
              </button>
            )
          )}

          {/* Toggle Terminal Drawer */}
          {(!hideControls || Boolean(sharedDocumentSlug)) && isRunnable && (
            <button
              type="button"
              onClick={() => setShowConsole((v) => !v)}
              className={`inline-flex items-center justify-center gap-1.5 h-7 px-2 @[420px]:px-2.5 rounded-lg border transition-colors cursor-pointer text-[11px] whitespace-nowrap shrink-0 ${
                showConsole
                  ? 'bg-slate-900 dark:bg-[#252526] text-white border-slate-900 dark:border-[#3c3c3c]'
                  : 'bg-white dark:bg-neutral-900/90 hover:bg-slate-100 dark:hover:bg-neutral-800 text-slate-700 dark:text-neutral-200 border-slate-200 dark:border-neutral-700/80'
              }`}
              title={showConsole ? 'Hide Terminal' : 'Open Integrated Terminal'}
              aria-label={showConsole ? 'Hide Terminal' : 'Open Integrated Terminal'}
            >
              <Terminal
                className={`w-3.5 h-3.5 shrink-0 ${
                  showConsole ? 'text-sky-300' : 'text-sky-600 dark:text-[#58a6ff]'
                }`}
              />
              <span className="hidden @[420px]:inline font-medium">Terminal</span>
            </button>
          )}

          <span className="hidden @[560px]:inline text-[11px] font-mono text-slate-500 dark:text-neutral-500 tabular-nums whitespace-nowrap px-1">
            {actualLineCount} lines
          </span>

          {!hideControls && (
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center justify-center gap-1.5 h-7 px-2 @[480px]:px-2.5 rounded-lg bg-white dark:bg-neutral-900/90 hover:bg-slate-100 dark:hover:bg-neutral-800 text-slate-700 dark:text-neutral-200 border border-slate-200 dark:border-neutral-700/80 transition-colors cursor-pointer text-[11px] whitespace-nowrap shrink-0"
              title={copied ? 'Copied' : 'Copy code'}
              aria-label={copied ? 'Copied' : 'Copy code'}
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span className="hidden @[480px]:inline text-emerald-600 dark:text-emerald-400 font-semibold">
                    Copied
                  </span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5 shrink-0" />
                  <span className="hidden @[480px]:inline font-medium">Copy</span>
                </>
              )}
            </button>
          )}
        </div>
      </div>

      {/* Collapsible IDE Functions & Code Templates Explorer */}
      {showFunctionsPalette && !readOnly && (
        <div
          onClick={(e) => e.stopPropagation()}
          onMouseDown={(e) => e.stopPropagation()}
          className="bg-slate-50 dark:bg-[#11131a] border-b border-slate-200 dark:border-neutral-800/90 p-2.5 space-y-2.5 text-xs"
        >
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <Search className="w-3.5 h-3.5 text-slate-400 dark:text-neutral-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={functionSearchQuery}
                onChange={(e) => setFunctionSearchQuery(e.target.value)}
                placeholder={`Filter functions, templates & ${activeLangConfig.label} helpers...`}
                className="w-full h-7 pl-8 pr-2.5 rounded-lg bg-white dark:bg-neutral-900 border border-slate-200 dark:border-neutral-700 text-slate-900 dark:text-neutral-100 placeholder:text-slate-400 dark:placeholder:text-neutral-500 text-[11.5px] focus:outline-none focus:border-indigo-500"
              />
            </div>
            <button
              type="button"
              onClick={() => setShowFunctionsPalette(false)}
              className="p-1 rounded-md text-slate-500 dark:text-neutral-400 hover:bg-slate-200/80 dark:hover:bg-neutral-800 cursor-pointer"
              title="Close function browser"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 max-h-[210px] overflow-y-auto custom-scrollbar pr-0.5">
            {/* Functions in Active Block & App */}
            <div className="rounded-xl border border-slate-200 dark:border-neutral-800 bg-white dark:bg-[#161822] p-2 space-y-1">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-neutral-400 px-1 flex items-center justify-between">
                <span>Defined in Block &amp; App</span>
                <span className="font-mono">{filteredLocalAndAppSymbols.length}</span>
              </div>
              {filteredLocalAndAppSymbols.length === 0 ? (
                <div className="text-[11px] text-slate-400 dark:text-neutral-500 px-1 py-2">
                  No functions defined yet. Pick a template on the right to create one.
                </div>
              ) : (
                <div className="space-y-1">
                  {filteredLocalAndAppSymbols.map((sym, idx) => {
                    const isLocal = sym.blockId === blockId;
                    return (
                      <div
                        key={`${sym.blockId}-${sym.name}-${sym.line}-${idx}`}
                        className="flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-neutral-800/80 transition-colors"
                      >
                        <button
                          type="button"
                          onClick={() => (isLocal ? handleJumpToLine(sym.line, 1) : insertSymbolCall(sym))}
                          className="min-w-0 text-left flex-1 cursor-pointer"
                          title={sym.signature}
                        >
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className="font-mono font-semibold text-indigo-700 dark:text-indigo-300 truncate">
                              ƒ {sym.name}
                            </span>
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-neutral-800 text-slate-600 dark:text-neutral-400 font-mono shrink-0">
                              {isLocal ? `Ln ${sym.line}` : 'App'}
                            </span>
                          </div>
                          <div className="text-[10.5px] font-mono text-slate-500 dark:text-neutral-400 truncate">
                            {sym.signature}
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => insertSymbolCall(sym)}
                          className="px-2 py-1 rounded-md bg-indigo-50 dark:bg-indigo-500/20 hover:bg-indigo-100 dark:hover:bg-indigo-500/30 text-indigo-700 dark:text-indigo-200 text-[10.5px] font-medium shrink-0 cursor-pointer inline-flex items-center gap-1"
                          title="Insert call at cursor"
                        >
                          <CornerDownLeft className="w-3 h-3" />
                          Insert
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Built-in Functions & Function Authoring Templates */}
            <div className="rounded-xl border border-slate-200 dark:border-neutral-800 bg-white dark:bg-[#161822] p-2 space-y-1">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-neutral-400 px-1 flex items-center justify-between">
                <span>{activeLangConfig.label} Functions &amp; Snippets</span>
                <span className="font-mono">{filteredBuiltins.length}</span>
              </div>
              <div className="space-y-1">
                {filteredBuiltins.map((item, idx) => (
                  <div
                    key={`${item.label}-${idx}`}
                    className="flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-neutral-800/80 transition-colors"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="font-mono font-semibold text-slate-900 dark:text-neutral-100 truncate">
                          {item.label}
                        </span>
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-neutral-800 text-slate-600 dark:text-neutral-400 uppercase tracking-wide shrink-0">
                          {item.kind}
                        </span>
                      </div>
                      <div className="text-[10.5px] text-slate-500 dark:text-neutral-400 truncate">
                        {item.signature} — {item.documentation}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => insertBuiltinItem(item)}
                      className="px-2 py-1 rounded-md bg-slate-100 dark:bg-neutral-800 hover:bg-slate-200 dark:hover:bg-neutral-700 text-slate-800 dark:text-neutral-200 text-[10.5px] font-medium shrink-0 cursor-pointer inline-flex items-center gap-1"
                      title="Insert at cursor"
                    >
                      <CornerDownLeft className="w-3 h-3" />
                      Use
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Editor body */}
      <div
        ref={editorContainerRef}
        style={{ height: editorHeight, minHeight: editorHeight }}
        className="w-full min-w-0 relative bg-white dark:bg-[#1e1e1e] shrink-0"
      >
        <Suspense
          fallback={
            <div className="w-full h-full flex items-center justify-center bg-white dark:bg-[#1e1e1e] text-xs text-slate-500 dark:text-neutral-400 font-mono">
              Loading code editor...
            </div>
          }
        >
          <Editor
            width="100%"
            height={editorHeight}
            language={activeLangConfig.monaco}
            value={code}
            theme={isLight ? 'vs' : 'vs-dark'}
            beforeMount={(monaco) => {
              monacoRef.current = monaco;
              registerMonacoIntelliSense(monaco);
            }}
            options={{
              readOnly: readOnly,
              minimap: { enabled: false },
              fontSize: 13,
              lineHeight: 20,
              padding: { top: 6, bottom: 6 },
              lineNumbers: 'on',
              scrollBeyondLastLine: false,
              automaticLayout: true,
              tabSize: 2,
              fontFamily: "'JetBrains Mono', 'Fira Code', monospace",
              renderLineHighlight: 'all',
              overviewRulerBorder: false,
              hideCursorInOverviewRuler: true,
              quickSuggestions: { other: true, comments: false, strings: true },
              suggestOnTriggerCharacters: true,
              acceptSuggestionOnEnter: 'on',
              tabCompletion: 'on',
              parameterHints: { enabled: true, cycle: true },
              inlineSuggest: { enabled: true },
              snippetSuggestions: 'top',
              wordBasedSuggestions: 'allDocuments',
              autoClosingBrackets: 'always',
              autoClosingQuotes: 'always',
              scrollbar: {
                vertical: 'auto',
                horizontal: 'auto',
                verticalScrollbarSize: 8,
                horizontalScrollbarSize: 8,
              },
            }}
            onMount={(editor, monaco) => {
              editorInstanceRef.current = editor;
              monacoRef.current = monaco;
              registerMonacoIntelliSense(monaco);

              editor.onDidChangeCursorPosition(() => {
                updateActiveCallHintFromEditor(editor, editor.getValue(), languageRef.current);
              });

              window.requestAnimationFrame(() => {
                const container = editorContainerRef.current;
                if (container) {
                  const rect = container.getBoundingClientRect();
                  if (rect.width > 0 && rect.height > 0) {
                    editor.layout({ width: Math.floor(rect.width), height: Math.floor(rect.height) });
                  } else {
                    editor.layout();
                  }
                } else {
                  editor.layout();
                }
                try {
                  editor.setScrollTop(0);
                  editor.setScrollLeft(0);
                } catch {}
              });
              if (autoFocus) {
                setTimeout(() => editor.focus(), 20);
              }
            }}
            onChange={(val) => {
              const updated = val || '';
              lastEmittedCodeRef.current = updated;
              setCode(updated);
              onCodeChange?.(updated);

              if (!updated.trim()) {
                setIsAutoDetectMode(true);
                setActiveCallHint(null);
                return;
              }

              applyAutoDetectionIfEnabled(updated);
              if (editorInstanceRef.current) {
                updateActiveCallHintFromEditor(editorInstanceRef.current, updated, languageRef.current);
              }
            }}
          />
        </Suspense>
      </div>

      {/* Live Parameter Signature & IntelliSense Helper Strip */}
      {!readOnly && !hideControls && (
        <div className="px-3 py-1 bg-slate-50/80 dark:bg-[#13151f] border-t border-slate-200/80 dark:border-neutral-800/70 flex items-center justify-between gap-2 text-[11px] select-none shrink-0 min-w-0">
          {activeCallHint ? (
            <div className="flex items-center gap-2 min-w-0 truncate">
              <span className="px-1.5 py-0.5 rounded bg-indigo-100 dark:bg-indigo-500/20 text-indigo-700 dark:text-indigo-300 font-mono font-semibold shrink-0">
                ƒ {activeCallHint.fnName}
              </span>
              <span className="font-mono text-slate-800 dark:text-neutral-200 truncate">
                {activeCallHint.signature}
                {activeCallHint.params[activeCallHint.paramIndex]
                  ? ` · active arg: ${activeCallHint.params[activeCallHint.paramIndex]}`
                  : ''}
              </span>
            </div>
          ) : (
            <div className="flex items-center gap-2 text-slate-500 dark:text-neutral-400 min-w-0 truncate">
              <span className="truncate">
                Type to see function predictions · <kbd className="font-mono px-1 py-0.5 rounded bg-slate-200/70 dark:bg-neutral-800 text-slate-700 dark:text-neutral-300 text-[10px]">Ctrl+Space</kbd> all functions · <kbd className="font-mono px-1 py-0.5 rounded bg-slate-200/70 dark:bg-neutral-800 text-slate-700 dark:text-neutral-300 text-[10px]">Tab</kbd> accept
              </span>
            </div>
          )}

          {localSymbols.length > 0 && (
            <div className="hidden @[440px]:flex items-center gap-1 shrink-0 overflow-hidden max-w-[45%]">
              {localSymbols.slice(0, 3).map((sym, i) => (
                <button
                  key={`${sym.name}-${i}`}
                  type="button"
                  onClick={() => handleJumpToLine(sym.line, 1)}
                  className="px-1.5 py-0.5 rounded bg-white dark:bg-neutral-900 border border-slate-200 dark:border-neutral-700 text-slate-700 dark:text-neutral-300 hover:border-indigo-400 font-mono text-[10px] truncate cursor-pointer"
                  title={`${sym.signature} (Ln ${sym.line})`}
                >
                  ƒ {sym.name}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {fillHeight && !showConsole && <div className="flex-1 bg-white dark:bg-[#1e1e1e] min-h-0" />}

      {/* VS Code Integrated Terminal Drawer */}
      {showConsole && (
        <VsCodeTerminal
          entries={runner.entries}
          isRunning={runner.isRunning}
          activePid={runner.activePid}
          sessionId={runner.sessionId}
          language={language}
          fileName={runner.defaultFileName}
          promptUser="developer"
          promptHost="JottingLabs"
          promptDir="Lab"
          compilerConfig={runner.compilerConfig}
          onChangeCompilerConfig={runner.setCompilerConfig}
          commandHistory={runner.commandHistory}
          diagnostics={runner.latestDiagnostics}
          memoryReport={runner.latestMemoryReport}
          binarySections={runner.latestBinarySections}
          lastExecutionTime={runner.lastExecutionTime}
          lastExitCode={runner.lastExitCode}
          preStdin={preStdin}
          onChangePreStdin={setPreStdin}
          onRunCode={(opts) =>
            runner.runCode(code, {
              stdin: opts?.stdin ?? preStdin,
              overrideConfig: opts?.overrideConfig,
            })
          }
          onRunShellCommand={(cmd) => runner.runShellCommand(cmd, code)}
          onSendStdin={runner.sendStdin}
          onSendEof={runner.sendEof}
          onKillProcess={runner.killProcess}
          onClearTerminal={runner.clearTerminal}
          onJumpToLine={handleJumpToLine}
          isMaximized={terminalMaximized}
          onToggleMaximize={() => setTerminalMaximized((v) => !v)}
          onClose={() => setShowConsole(false)}
          heightClassName={terminalMaximized ? 'h-[320px]' : 'min-h-[72px] max-h-[200px]'}
        />
      )}
    </div>
  );
};
