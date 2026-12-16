import React, { useState, useRef, useEffect } from 'react';
import {
  Trash2,
  ChevronUp,
  ChevronDown,
  X,
  AlertCircle,
  AlertTriangle,
  Play,
  Square,
} from 'lucide-react';
import { CompilerDiagnostic, MemoryProfileReport } from '../types';
import {
  CompilerConfig,
  TerminalCommandEntry,
} from '../hooks/useInteractiveCodeRunner';

export type VsCodeTerminalTab =
  | 'problems'
  | 'output'
  | 'debug'
  | 'terminal'
  | 'ports';

interface VsCodeTerminalProps {
  entries: TerminalCommandEntry[];
  isRunning: boolean;
  activePid?: number | null;
  sessionId?: string | null;
  language: string;
  fileName: string;
  promptUser?: string;
  promptHost?: string;
  promptDir?: string;
  compilerConfig: CompilerConfig;
  onChangeCompilerConfig: (next: CompilerConfig) => void;
  commandHistory: string[];
  diagnostics: CompilerDiagnostic[];
  memoryReport?: MemoryProfileReport;
  binarySections?: { text: number; data: number; bss: number; dec: number };
  lastExecutionTime?: string;
  lastExitCode?: number | null;
  preStdin: string;
  onChangePreStdin: (val: string) => void;
  onRunCode: (opts?: { overrideConfig?: CompilerConfig; stdin?: string }) => void;
  onRunShellCommand: (cmd: string) => void;
  onSendStdin: (text: string, appendNewline?: boolean) => void;
  onSendEof: () => void;
  onKillProcess: () => void;
  onClearTerminal: () => void;
  onJumpToLine?: (line: number, column?: number) => void;
  isMaximized?: boolean;
  onToggleMaximize?: () => void;
  onClose?: () => void;
  heightClassName?: string;
  defaultTab?: VsCodeTerminalTab;
}

export const VsCodeTerminal: React.FC<VsCodeTerminalProps> = ({
  entries,
  isRunning,
  diagnostics,
  lastExecutionTime,
  lastExitCode,
  onRunCode,
  onSendStdin,
  onSendEof,
  onKillProcess,
  onClearTerminal,
  onJumpToLine,
  isMaximized = false,
  onToggleMaximize,
  onClose,
  heightClassName = 'min-h-[72px] max-h-[200px]',
}) => {
  const [runningInput, setRunningInput] = useState('');
  const [isInputFocused, setIsInputFocused] = useState(false);

  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const runningInputRef = useRef<HTMLInputElement | null>(null);

  const latestEntry = entries.length > 0 ? entries[entries.length - 1] : null;

  useEffect(() => {
    const el = scrollContainerRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, [latestEntry, isRunning, runningInput]);

  useEffect(() => {
    if (isRunning) {
      const t = window.setTimeout(() => runningInputRef.current?.focus(), 20);
      return () => window.clearTimeout(t);
    }
    setRunningInput('');
  }, [isRunning]);

  const handleSurfaceClick = () => {
    const sel = window.getSelection();
    if (sel && sel.toString().length > 0) return;
    if (isRunning) {
      runningInputRef.current?.focus();
    }
  };

  const handleRunningInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      const line = runningInput;
      setRunningInput('');
      onSendStdin(line, true);
    } else if (e.ctrlKey && e.key.toLowerCase() === 'c') {
      e.preventDefault();
      setRunningInput('');
      onKillProcess();
    } else if (e.ctrlKey && e.key.toLowerCase() === 'd') {
      e.preventDefault();
      if (runningInput) {
        onSendStdin(runningInput, false);
        setRunningInput('');
      }
      onSendEof();
    }
  };

  const handleRunningPaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    const pasted = e.clipboardData.getData('text');
    if (pasted && pasted.includes('\n')) {
      e.preventDefault();
      const combined = runningInput + pasted;
      setRunningInput('');
      onSendStdin(combined, true);
    }
  };

  const effectiveExitCode =
    latestEntry && latestEntry.exitCode !== null && latestEntry.exitCode !== undefined
      ? latestEntry.exitCode
      : lastExitCode;
  const effectiveTime = latestEntry?.executionTime || lastExecutionTime;
  const hasChunks = Boolean(latestEntry && latestEntry.chunks.length > 0);
  const hasDiagnosticsOnly = !hasChunks && diagnostics.length > 0;

  return (
    <div
      data-no-selection-toolbar="true"
      data-terminal-output="true"
      data-is-output="true"
      onClick={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
      className={`terminal-drawer terminal-output flex flex-col bg-slate-50 dark:bg-[#16171d] text-slate-900 dark:text-[#d4d4d8] border-t border-slate-200 dark:border-neutral-800/90 select-text min-w-0 ${heightClassName}`}
    >
      {/* Single Clean Output Header */}
      <div className="h-[32px] bg-slate-100/90 dark:bg-[#13151f] border-b border-slate-200 dark:border-neutral-800/80 px-3 flex items-center justify-between gap-2 shrink-0 select-none">
        <div className="flex items-center gap-2 min-w-0 text-[11px]">
          <span className="font-semibold text-slate-800 dark:text-neutral-200 whitespace-nowrap">Output</span>
          {isRunning ? (
            <span className="font-mono text-sky-600 dark:text-sky-400 whitespace-nowrap">Running...</span>
          ) : effectiveExitCode !== null && effectiveExitCode !== undefined ? (
            <span
              className={`font-mono tabular-nums whitespace-nowrap ${
                effectiveExitCode === 0
                  ? 'text-slate-600 dark:text-neutral-400'
                  : 'text-rose-600 dark:text-rose-400'
              }`}
            >
              Exit {effectiveExitCode}
              {effectiveTime ? ` · ${effectiveTime}` : ''}
            </span>
          ) : null}
        </div>

        <div className="flex items-center gap-1 text-slate-500 dark:text-neutral-400 shrink-0">
          {isRunning ? (
            <button
              type="button"
              onClick={onKillProcess}
              title="Stop process (Ctrl+C)"
              aria-label="Stop process"
              className="p-1 rounded hover:bg-rose-50 dark:hover:bg-white/[0.08] text-rose-600 dark:text-rose-400 cursor-pointer transition-colors"
            >
              <Square className="w-3 h-3 fill-current" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onRunCode()}
              title="Run code"
              aria-label="Run code"
              className="p-1 rounded hover:bg-slate-200/80 dark:hover:bg-white/[0.08] hover:text-slate-900 dark:hover:text-white cursor-pointer transition-colors"
            >
              <Play className="w-3 h-3 fill-current" />
            </button>
          )}

          <button
            type="button"
            onClick={onClearTerminal}
            title="Clear output"
            aria-label="Clear output"
            className="p-1 rounded hover:bg-slate-200/80 dark:hover:bg-white/[0.08] hover:text-slate-900 dark:hover:text-white cursor-pointer transition-colors"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>

          {onToggleMaximize && (
            <button
              type="button"
              onClick={onToggleMaximize}
              title={isMaximized ? 'Restore output height' : 'Expand output height'}
              aria-label={isMaximized ? 'Restore output height' : 'Expand output height'}
              className="p-1 rounded hover:bg-slate-200/80 dark:hover:bg-white/[0.08] hover:text-slate-900 dark:hover:text-white cursor-pointer transition-colors"
            >
              {isMaximized ? (
                <ChevronDown className="w-3.5 h-3.5" />
              ) : (
                <ChevronUp className="w-3.5 h-3.5" />
              )}
            </button>
          )}

          {onClose && (
            <button
              type="button"
              onClick={onClose}
              title="Close output"
              aria-label="Close output"
              className="p-1 rounded hover:bg-slate-200/80 dark:hover:bg-white/[0.08] hover:text-slate-900 dark:hover:text-white cursor-pointer transition-colors"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Single Output Space */}
      <div
        ref={scrollContainerRef}
        onClick={handleSurfaceClick}
        className="flex-1 overflow-y-auto overflow-x-auto px-3.5 py-2.5 font-mono text-[12.5px] leading-[1.45] custom-scrollbar min-h-0 bg-slate-50 dark:bg-[#16171d]"
      >
        {!latestEntry && !isRunning && !hasDiagnosticsOnly ? (
          <div className="text-slate-500 dark:text-neutral-500 font-sans text-xs">
            Run code to view output.
          </div>
        ) : hasDiagnosticsOnly ? (
          <div className="space-y-1 font-sans text-xs">
            {diagnostics.map((diag, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => onJumpToLine?.(diag.line, diag.column)}
                className="w-full text-left px-2 py-1 rounded hover:bg-slate-200/70 dark:hover:bg-white/[0.06] flex items-start gap-2 cursor-pointer transition-colors"
              >
                {diag.severity === 'error' ? (
                  <AlertCircle className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                ) : (
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                )}
                <span className="text-slate-800 dark:text-neutral-200 break-words">
                  <span className="font-mono text-slate-500 dark:text-neutral-400 mr-1.5">
                    Ln {diag.line}:{diag.column}
                  </span>
                  {diag.message}
                </span>
              </button>
            ))}
          </div>
        ) : (
          <div className="whitespace-pre-wrap break-words text-slate-900 dark:text-[#e4e4e7]">
            {latestEntry?.chunks.map((chunk, idx) => (
              <span
                key={idx}
                className={
                  chunk.kind === 'stderr'
                    ? 'text-rose-600 dark:text-[#f48771]'
                    : chunk.kind === 'system'
                    ? 'text-slate-500 dark:text-neutral-400'
                    : chunk.kind === 'stdin'
                    ? 'text-sky-700 dark:text-sky-300'
                    : 'text-slate-900 dark:text-[#e4e4e7]'
                }
              >
                {chunk.text}
              </span>
            ))}

            {!isRunning &&
              latestEntry &&
              latestEntry.chunks.length === 0 &&
              latestEntry.exitCode === 0 && (
                <span className="text-slate-500 dark:text-neutral-500 font-sans text-xs">
                  Program finished with no output.
                </span>
              )}

            {/* Inline live STDIN cursor while process is waiting for input */}
            {isRunning && (
              <span className="inline-flex items-center align-baseline">
                <input
                  ref={runningInputRef}
                  type="text"
                  value={runningInput}
                  onChange={(e) => setRunningInput(e.target.value)}
                  onKeyDown={handleRunningInputKeyDown}
                  onPaste={handleRunningPaste}
                  onFocus={() => setIsInputFocused(true)}
                  onBlur={() => setIsInputFocused(false)}
                  aria-label="Standard input"
                  style={{ width: `${Math.max(1, runningInput.length)}ch` }}
                  className="bg-transparent border-0 outline-none p-0 m-0 text-slate-900 dark:text-white font-mono text-[12.5px] leading-[1.45] caret-transparent min-w-[2px]"
                  autoComplete="off"
                  spellCheck={false}
                />
                <span
                  className={`inline-block w-[7px] h-[14px] align-text-bottom ml-[1px] ${
                    isInputFocused
                      ? 'bg-slate-800 dark:bg-neutral-300'
                      : 'border border-slate-500 dark:border-neutral-400'
                  }`}
                />
              </span>
            )}

            {isRunning && (
              <div className="mt-2 flex items-center gap-3 text-[11px] font-sans text-slate-600 dark:text-neutral-400 select-none">
                <span>Type input above and press Enter</span>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onSendEof();
                  }}
                  className="text-slate-700 dark:text-neutral-300 hover:text-slate-950 dark:hover:text-white underline cursor-pointer"
                >
                  Send EOF
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onKillProcess();
                  }}
                  className="text-rose-600 dark:text-rose-400 hover:underline cursor-pointer"
                >
                  Stop
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
