import React, { useState } from 'react';
import { AlertCircle, AlertTriangle, Info, Copy, Check, Terminal, Bug } from 'lucide-react';

interface CompilerDiagnosticHighlighterProps {
  rawText: string;
  className?: string;
  showSummaryHeader?: boolean;
}

interface DiagnosticCounts {
  errors: number;
  warnings: number;
  notes: number;
  hasCrash: boolean;
}

export const CompilerDiagnosticHighlighter: React.FC<CompilerDiagnosticHighlighterProps> = ({
  rawText,
  className = '',
  showSummaryHeader = true,
}) => {
  const [copied, setCopied] = useState(false);

  if (!rawText) return null;

  const lines = rawText.split('\n');

  // Compute diagnostics summary counts
  const counts: DiagnosticCounts = {
    errors: 0,
    warnings: 0,
    notes: 0,
    hasCrash: false,
  };

  lines.forEach((line) => {
    const lower = line.toLowerCase();
    if (lower.includes(': error:') || lower.includes('fatal error:') || lower.includes('collect2: error:')) {
      counts.errors++;
    } else if (lower.includes(': warning:')) {
      counts.warnings++;
    } else if (lower.includes(': note:')) {
      counts.notes++;
    } else if (
      lower.includes('segmentation fault') ||
      lower.includes('core dumped') ||
      lower.includes('floating point exception') ||
      lower.includes('aborted') ||
      lower.includes('sigsegv') ||
      lower.includes('sigfpe')
    ) {
      counts.hasCrash = true;
    }
  });

  const handleCopy = () => {
    navigator.clipboard.writeText(rawText);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  // Helper to highlight inline elements like 'quoted_ident', flags `[-W...]`, numbers
  const renderInlineFormattedText = (text: string, severity?: 'error' | 'warning' | 'note' | 'fatal') => {
    // Regex matches:
    // 1. Quoted words: 'foo' or ‘foo’ or "foo"
    // 2. Compiler flags: [-Wunused-variable], [-fPIC], etc.
    // 3. Types/keywords: int, void, char, return, struct
    const tokenRegex = /(['‘"][^'’"]+['’"]|\[-W[a-zA-Z0-9_-]+\]|\[-[a-zA-Z0-9_-]+\])/g;
    const parts: React.ReactNode[] = [];
    let lastIndex = 0;
    let match: RegExpExecArray | null;

    while ((match = tokenRegex.exec(text)) !== null) {
      if (match.index > lastIndex) {
        parts.push(text.slice(lastIndex, match.index));
      }

      const token = match[0];
      if (token.startsWith('[-')) {
        // Compiler flag
        parts.push(
          <span
            key={match.index}
            className="text-purple-300 font-mono text-[10.5px] px-1 py-0.2 rounded bg-purple-950/70 border border-purple-800/60 font-semibold"
          >
            {token}
          </span>
        );
      } else if (token.startsWith("'") || token.startsWith("‘") || token.startsWith('"')) {
        // Quoted code identifier
        parts.push(
          <span
            key={match.index}
            className={`font-mono font-bold px-1 py-0.2 rounded ${
              severity === 'error' || severity === 'fatal'
                ? 'text-amber-200 bg-amber-950/60 border border-amber-800/50'
                : severity === 'warning'
                ? 'text-cyan-200 bg-cyan-950/60 border border-cyan-800/50'
                : 'text-neutral-200 bg-neutral-900 border border-neutral-700/60'
            }`}
          >
            {token}
          </span>
        );
      } else {
        parts.push(token);
      }

      lastIndex = tokenRegex.lastIndex;
    }

    if (lastIndex < text.length) {
      parts.push(text.slice(lastIndex));
    }

    return parts.length > 0 ? parts : text;
  };

  const renderHighlightedLine = (line: string, index: number) => {
    // 1. GCC/Clang Diagnostic line: file:line:col: (fatal error|error|warning|note): message
    const diagMatch = line.match(/^([^:]+):(\d+):(?:(\d+):)?\s*(fatal error|error|warning|note):\s*(.*)$/i);
    if (diagMatch) {
      const [, file, lineNum, colNum, severityRaw, message] = diagMatch;
      const severity = severityRaw.toLowerCase() as 'fatal error' | 'error' | 'warning' | 'note';

      return (
        <div
          key={index}
          className={`py-1 px-1.5 my-0.5 rounded flex flex-wrap items-baseline gap-1 text-[11.5px] leading-relaxed font-mono ${
            severity === 'fatal error' || severity === 'error'
              ? 'bg-rose-950/40 border-l-2 border-rose-500'
              : severity === 'warning'
              ? 'bg-amber-950/40 border-l-2 border-amber-500'
              : 'bg-sky-950/40 border-l-2 border-sky-500'
          }`}
        >
          {/* File location */}
          <span className="font-semibold text-cyan-300">{file}</span>
          <span className="text-neutral-600">:</span>
          <span className="font-bold text-amber-300">{lineNum}</span>
          {colNum && (
            <>
              <span className="text-neutral-600">:</span>
              <span className="font-bold text-amber-300">{colNum}</span>
            </>
          )}
          <span className="text-neutral-600">:</span>

          {/* Severity Badge */}
          {severity === 'fatal error' && (
            <span className="inline-flex items-center gap-1 px-1.5 py-0.2 rounded bg-rose-900 text-rose-100 font-extrabold text-[10.5px] uppercase tracking-wide border border-rose-600 shadow-xs">
              <AlertCircle className="w-3 h-3 text-rose-300" />
              fatal error:
            </span>
          )}
          {severity === 'error' && (
            <span className="inline-flex items-center gap-1 px-1.5 py-0.2 rounded bg-rose-950 text-rose-200 font-bold text-[10.5px] uppercase tracking-wide border border-rose-700/80 shadow-xs">
              <AlertCircle className="w-3 h-3 text-rose-400" />
              error:
            </span>
          )}
          {severity === 'warning' && (
            <span className="inline-flex items-center gap-1 px-1.5 py-0.2 rounded bg-amber-950 text-amber-200 font-bold text-[10.5px] uppercase tracking-wide border border-amber-700/80 shadow-xs">
              <AlertTriangle className="w-3 h-3 text-amber-400" />
              warning:
            </span>
          )}
          {severity === 'note' && (
            <span className="inline-flex items-center gap-1 px-1.5 py-0.2 rounded bg-sky-950 text-sky-200 font-bold text-[10.5px] uppercase tracking-wide border border-sky-700/80 shadow-xs">
              <Info className="w-3 h-3 text-sky-400" />
              note:
            </span>
          )}

          {/* Message body with highlighted identifiers */}
          <span className="text-neutral-200 font-medium">
            {renderInlineFormattedText(
              message,
              severity === 'fatal error' ? 'fatal' : (severity as any)
            )}
          </span>
        </div>
      );
    }

    // 2. Code snippet context line: e.g. "   12 |     printf(count);"
    const snippetMatch = line.match(/^(\s*)(\d+)(\s*\|\s*)(.*)$/);
    if (snippetMatch) {
      const [, preSpaces, lineNum, pipeSep, codeText] = snippetMatch;
      return (
        <div
          key={index}
          className="flex items-center font-mono text-[11.5px] bg-[#0c0d12]/90 border-l border-neutral-800 my-0.5 px-2 py-0.5 rounded-r"
        >
          <span className="w-10 text-right pr-2 text-neutral-500 font-bold select-none border-r border-neutral-800 mr-2 text-[11px]">
            {lineNum}
          </span>
          <span className="text-neutral-100 whitespace-pre">{codeText}</span>
        </div>
      );
    }

    // 3. Caret / Column indicator line: e.g. "      |            ^~~~~"
    const caretMatch = line.match(/^(\s*\|\s*)(.*)$/);
    if (caretMatch && (line.includes('^') || line.includes('~'))) {
      const [, pipePart, pointerPart] = caretMatch;
      return (
        <div
          key={index}
          className="flex items-center font-mono text-[11.5px] my-0.5 px-2 py-0.2"
        >
          <span className="w-10 text-right pr-2 text-neutral-600 font-bold select-none border-r border-neutral-800 mr-2 text-[11px]">
            |
          </span>
          <span className="text-rose-400 font-extrabold whitespace-pre tracking-normal">
            {pointerPart}
          </span>
        </div>
      );
    }

    // 4. Scope header: e.g. "In function 'main':" or "In file included from..."
    if (line.trim().startsWith('In function') || line.trim().startsWith('In file included from')) {
      return (
        <div
          key={index}
          className="text-neutral-400 text-[11px] font-mono font-medium py-0.5 pl-1 flex items-center gap-1 border-b border-neutral-800/40 my-0.5"
        >
          <Terminal className="w-3 h-3 text-cyan-400 inline shrink-0" />
          <span>{renderInlineFormattedText(line)}</span>
        </div>
      );
    }

    // 5. Linker undefined reference: e.g. "/usr/bin/ld: undefined reference to 'foo'"
    if (line.includes('undefined reference to') || line.includes('ld returned 1 exit status') || line.includes('collect2: error:')) {
      return (
        <div
          key={index}
          className="bg-rose-950/40 border-l-2 border-rose-500 text-rose-300 px-2 py-1 my-1 rounded-r text-[11.5px] font-mono leading-relaxed"
        >
          <div className="flex items-center gap-1.5 font-bold text-rose-400 text-[10.5px] uppercase">
            <AlertCircle className="w-3.5 h-3.5" />
            <span>Linker Error (GNU ld)</span>
          </div>
          <div>{renderInlineFormattedText(line, 'error')}</div>
        </div>
      );
    }

    // 6. Runtime Crash / Signal Error: Segmentation fault, core dumped, etc.
    const lowerLine = line.toLowerCase();
    if (
      lowerLine.includes('segmentation fault') ||
      lowerLine.includes('floating point exception') ||
      lowerLine.includes('aborted') ||
      lowerLine.includes('core dumped') ||
      lowerLine.includes('sigsegv') ||
      lowerLine.includes('sigfpe') ||
      lowerLine.includes('bus error')
    ) {
      return (
        <div
          key={index}
          className="bg-rose-900/60 border border-rose-600 text-rose-100 px-2.5 py-1.5 my-1.5 rounded-lg text-[12px] font-mono font-bold flex items-center gap-2 shadow-sm animate-pulse"
        >
          <Bug className="w-4 h-4 text-rose-300 shrink-0" />
          <div>
            <div className="text-[10px] uppercase text-rose-300 font-extrabold tracking-wider">
              Critical Runtime Exception
            </div>
            <div>{line}</div>
          </div>
        </div>
      );
    }

    // 7. General fallback stderr line
    return (
      <div key={index} className="text-neutral-300 text-[11.5px] font-mono whitespace-pre-wrap break-words leading-relaxed pl-1">
        {renderInlineFormattedText(line)}
      </div>
    );
  };

  return (
    <div className={`space-y-1.5 ${className}`}>
      {showSummaryHeader && (
        <div className="flex items-center justify-between bg-neutral-900/90 border border-neutral-800/80 px-2.5 py-1.5 rounded-lg text-xs font-mono select-none">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-neutral-400 font-bold text-[10.5px] uppercase tracking-wider flex items-center gap-1">
              <AlertCircle className="w-3.5 h-3.5 text-rose-400" />
              <span>Diagnostics</span>
            </span>

            {counts.errors > 0 && (
              <span className="px-1.5 py-0.5 rounded bg-rose-950 border border-rose-700/80 text-rose-300 text-[10px] font-bold">
                {counts.errors} {counts.errors === 1 ? 'error' : 'errors'}
              </span>
            )}

            {counts.warnings > 0 && (
              <span className="px-1.5 py-0.5 rounded bg-amber-950 border border-amber-700/80 text-amber-300 text-[10px] font-bold">
                {counts.warnings} {counts.warnings === 1 ? 'warning' : 'warnings'}
              </span>
            )}

            {counts.notes > 0 && (
              <span className="px-1.5 py-0.5 rounded bg-sky-950 border border-sky-700/80 text-sky-300 text-[10px] font-bold">
                {counts.notes} {counts.notes === 1 ? 'note' : 'notes'}
              </span>
            )}

            {counts.hasCrash && (
              <span className="px-1.5 py-0.5 rounded bg-red-900 border border-red-500 text-red-100 text-[10px] font-extrabold uppercase animate-pulse">
                Crash / Signal
              </span>
            )}
          </div>

          <button
            onClick={handleCopy}
            title="Copy Compiler Diagnostics"
            className="flex items-center gap-1 text-[10.5px] font-mono text-neutral-400 hover:text-white px-2 py-0.5 rounded hover:bg-neutral-800 transition-colors cursor-pointer shrink-0"
          >
            {copied ? (
              <>
                <Check className="w-3 h-3 text-emerald-400" />
                <span className="text-emerald-400 font-bold">Copied!</span>
              </>
            ) : (
              <>
                <Copy className="w-3 h-3" />
                <span>Copy Diagnostic</span>
              </>
            )}
          </button>
        </div>
      )}

      {/* Formatted Lines Container */}
      <div className="space-y-0.5 bg-[#08090d]/80 rounded-lg p-2 border border-neutral-800/60 overflow-x-auto custom-scrollbar">
        {lines.map((line, idx) => renderHighlightedLine(line, idx))}
      </div>
    </div>
  );
};
