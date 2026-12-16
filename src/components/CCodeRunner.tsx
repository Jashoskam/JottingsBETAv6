import React, { useState, useRef, Suspense } from 'react';
const Editor = React.lazy(() => import('@monaco-editor/react'));
import {
  Play,
  Terminal,
  Square,
  Copy,
  Check,
  Plus,
} from 'lucide-react';
import { ExecutionResult } from '../types';
import { useInteractiveCodeRunner } from '../hooks/useInteractiveCodeRunner';
import { VsCodeTerminal } from './VsCodeTerminal';
import { useAppTheme } from '../context/ThemeContext';
import {
  registerMonacoIntelliSense,
  registerWorkspaceCodeSymbols,
  unregisterWorkspaceCodeSymbols,
} from '../utils/codeIntelliSense';

interface CCodeRunnerProps {
  onInsertCodeToDoc?: (
    code: string,
    language: string,
    executionResult?: ExecutionResult
  ) => void;
  initialCode?: string;
  promptUser?: string;
  isMaximized?: boolean;
  onToggleMaximize?: () => void;
}

const C_TEMPLATES: {
  id: string;
  label: string;
  fileName: string;
  code: string;
  defaultStdin?: string;
}[] = [
  {
    id: 'scanf',
    label: 'Interactive Input (scanf)',
    fileName: 'rotate.c',
    code: `#include <stdio.h>
#include <stdlib.h>

int main() {
    int n;
    printf("Enter array size: ");
    if (scanf("%d", &n) != 1 || n <= 0) {
        fprintf(stderr, "Invalid size\\n");
        return 1;
    }

    int *arr = (int *)malloc((size_t)n * sizeof(int));
    if (!arr) return 1;

    printf("Enter %d integers: ", n);
    for (int i = 0; i < n; i++) {
        scanf("%d", &arr[i]);
    }

    int largest = arr[0], second = arr[0];
    for (int i = 1; i < n; i++) {
        if (arr[i] > largest) {
            second = largest;
            largest = arr[i];
        } else if (arr[i] > second && arr[i] != largest) {
            second = arr[i];
        }
    }

    printf("Largest: %d\\n", largest);
    printf("Second Largest: %d\\n", second);

    free(arr);
    return 0;
}
`,
    defaultStdin: '',
  },
  {
    id: 'hello',
    label: 'Hello World (C)',
    fileName: 'main.c',
    code: `#include <stdio.h>

int main() {
    printf("======================================\\n");
    printf(" Welcome to Native C Code Runner!\\n");
    printf(" Compiler: GCC 12.2 (Linux x86_64)\\n");
    printf("======================================\\n");
    return 0;
}
`,
    defaultStdin: '',
  },
  {
    id: 'pointers',
    label: 'Pointers & Heap Memory',
    fileName: 'heap_alloc.c',
    code: `#include <stdio.h>
#include <stdlib.h>

int main() {
    int n = 5;
    int *arr = (int *)malloc((size_t)n * sizeof(int));
    int *zeros = (int *)calloc(4, sizeof(int));
    if (!arr || !zeros) {
        fprintf(stderr, "Memory allocation failed!\\n");
        return 1;
    }

    for (int i = 0; i < n; i++) {
        arr[i] = (i + 1) * 10;
        printf("arr[%d] = %d (addr=%p)\\n", i, arr[i], (void *)&arr[i]);
    }

    arr = (int *)realloc(arr, 10 * sizeof(int));
    printf("Reallocated arr to %p\\n", (void *)arr);

    free(arr);
    free(zeros);
    printf("All heap blocks cleanly freed.\\n");
    return 0;
}
`,
    defaultStdin: '',
  },
  {
    id: 'math',
    label: 'Math Library (-lm)',
    fileName: 'trig.c',
    code: `#include <stdio.h>
#include <math.h>

int main() {
    double x = 45.0;
    double radians = x * (M_PI / 180.0);
    double s = sin(radians);
    double c = cos(radians);

    printf("Trigonometry Evaluation for %.1f degrees:\\n", x);
    printf("  sin(%.1f) = %.6f\\n", x, s);
    printf("  cos(%.1f) = %.6f\\n", x, c);
    printf("  sin^2 + cos^2 = %.6f\\n", (s * s) + (c * c));
    return 0;
}
`,
    defaultStdin: '',
  },
  {
    id: 'fibonacci',
    label: 'Algorithms & DP',
    fileName: 'fib.c',
    code: `#include <stdio.h>

long long fibonacci(int n) {
    if (n <= 1) return n;
    long long a = 0, b = 1, c;
    for (int i = 2; i <= n; i++) {
        c = a + b;
        a = b;
        b = c;
    }
    return b;
}

int main() {
    printf("Computing Fibonacci sequence:\\n");
    for (int i = 0; i <= 15; i++) {
        printf("F(%2d) = %lld\\n", i, fibonacci(i));
    }
    return 0;
}
`,
    defaultStdin: '',
  },
];

export const CCodeRunner: React.FC<CCodeRunnerProps> = ({
  onInsertCodeToDoc,
  initialCode,
  promptUser = 'developer',
  isMaximized = false,
  onToggleMaximize,
}) => {
  const { isLight } = useAppTheme();
  const [selectedTemplate, setSelectedTemplate] = useState('scanf');
  const [code, setCode] = useState(initialCode || C_TEMPLATES[0].code);
  const [language, setLanguage] = useState<'c' | 'cpp' | 'python' | 'javascript'>('c');
  const [fileName, setFileName] = useState(C_TEMPLATES[0].fileName);
  const [preStdin, setPreStdin] = useState('');
  const [copied, setCopied] = useState(false);
  const [inserted, setInserted] = useState(false);
  const [terminalExpanded, setTerminalExpanded] = useState(false);

  const editorRef = useRef<any>(null);

  const runner = useInteractiveCodeRunner({
    language,
    fileName,
  });

  React.useEffect(() => {
    registerWorkspaceCodeSymbols('c-runner-ide', code, language);
    return () => {
      unregisterWorkspaceCodeSymbols('c-runner-ide');
    };
  }, [code, language]);

  const handleLanguageChange = (nextLang: 'c' | 'cpp' | 'python' | 'javascript') => {
    setLanguage(nextLang);
    const ext =
      nextLang === 'cpp'
        ? 'cpp'
        : nextLang === 'python'
        ? 'py'
        : nextLang === 'javascript'
        ? 'js'
        : 'c';
    const base = fileName.replace(/\.[^.]+$/, '') || 'main';
    setFileName(`${base}.${ext}`);
  };

  const handleTemplateChange = (tmplId: string) => {
    setSelectedTemplate(tmplId);
    const tmpl = C_TEMPLATES.find((t) => t.id === tmplId);
    if (tmpl) {
      setCode(tmpl.code);
      setFileName(tmpl.fileName);
      if (tmpl.defaultStdin !== undefined) {
        setPreStdin(tmpl.defaultStdin);
      }
      setLanguage('c');
    }
  };

  const handleCopyCode = () => {
    navigator.clipboard.writeText(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleJumpToLine = (line: number, column = 1) => {
    const ed = editorRef.current;
    if (!ed) return;
    try {
      ed.revealLineInCenter(line);
      ed.setPosition({ lineNumber: line, column });
      ed.focus();
    } catch {}
  };

  const handleInsertIntoNote = () => {
    if (!onInsertCodeToDoc) return;
    const latestEntry = runner.entries[runner.entries.length - 1];
    const stdoutText = latestEntry
      ? latestEntry.chunks
          .filter((c) => c.kind === 'stdout' || c.kind === 'stdin')
          .map((c) => c.text)
          .join('')
      : '';
    const stderrText = latestEntry
      ? latestEntry.chunks
          .filter((c) => c.kind === 'stderr')
          .map((c) => c.text)
          .join('')
      : '';
    const hasResult = Boolean(
      stdoutText || stderrText || runner.lastExitCode !== null
    );
    const savedResult: ExecutionResult | undefined = hasResult
      ? {
          stdout: stdoutText,
          stderr: stderrText,
          exitCode: runner.lastExitCode ?? (stderrText ? 1 : 0),
          executionTime: runner.lastExecutionTime || undefined,
          status:
            runner.lastExitCode === 0
              ? 'success'
              : runner.lastExitCode !== null
              ? 'failed'
              : stderrText
              ? 'error'
              : 'success',
          diagnostics: runner.latestDiagnostics,
          memoryReport: runner.latestMemoryReport,
        }
      : undefined;
    onInsertCodeToDoc(code, language, savedResult);
    setInserted(true);
    setTimeout(() => setInserted(false), 2500);
  };

  return (
    <div className="flex flex-col h-full bg-white dark:bg-[#181818] text-slate-800 dark:text-[#cccccc] select-none overflow-hidden">
      {/* Top Header Bar */}
      <div className="bg-slate-50 dark:bg-[#181818] border-b border-slate-200 dark:border-[#2b2b2b] px-3 py-2 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <div className="p-1.5 rounded bg-slate-100 dark:bg-[#252526] border border-slate-200 dark:border-[#3c3c3c] text-sky-600 dark:text-[#58a6ff] shrink-0">
            <Terminal className="w-3.5 h-3.5" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-slate-900 dark:text-[#ffffff] whitespace-nowrap">
                C Compiler &amp; Terminal
              </span>
              <span className="text-[11px] font-mono text-slate-500 dark:text-[#8b8b8b] whitespace-nowrap">
                GCC 12.2 · Live STDIN &amp; Heap
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={handleCopyCode}
            className="p-1.5 text-slate-500 dark:text-[#8b8b8b] hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-[#2a2d2e] rounded transition-colors cursor-pointer"
            title="Copy Code"
          >
            {copied ? (
              <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-[#89d185]" />
            ) : (
              <Copy className="w-3.5 h-3.5" />
            )}
          </button>
        </div>
      </div>

      {/* Control Bar: Language, Template, Filename, Run / Stop */}
      <div className="px-3 py-1.5 bg-slate-100/70 dark:bg-[#1e1e1e] border-b border-slate-200 dark:border-[#2b2b2b] flex items-center justify-between gap-2 shrink-0 text-xs">
        <div className="flex items-center gap-1.5 min-w-0">
          <select
            value={language}
            onChange={(e) => handleLanguageChange(e.target.value as any)}
            className="bg-white dark:bg-[#252526] border border-slate-200 dark:border-[#3c3c3c] hover:border-slate-300 dark:hover:border-[#525252] text-slate-800 dark:text-[#cccccc] text-[11px] rounded px-2 py-1 focus:outline-none cursor-pointer font-mono"
          >
            <option value="c">C (GCC)</option>
            <option value="cpp">C++ (G++)</option>
            <option value="python">Python 3</option>
            <option value="javascript">Node.js</option>
          </select>

          {language === 'c' && (
            <select
              value={selectedTemplate}
              onChange={(e) => handleTemplateChange(e.target.value)}
              className="bg-white dark:bg-[#252526] border border-slate-200 dark:border-[#3c3c3c] hover:border-slate-300 dark:hover:border-[#525252] text-slate-800 dark:text-[#cccccc] text-[11px] rounded px-2 py-1 focus:outline-none cursor-pointer font-mono max-w-[140px]"
            >
              {C_TEMPLATES.map((tmpl) => (
                <option key={tmpl.id} value={tmpl.id}>
                  {tmpl.label}
                </option>
              ))}
            </select>
          )}

          <input
            type="text"
            value={fileName}
            onChange={(e) => setFileName(e.target.value)}
            aria-label="Source file name"
            className="w-24 bg-white dark:bg-[#181818] border border-slate-200 dark:border-[#3c3c3c] rounded px-2 py-1 text-[11px] font-mono text-slate-800 dark:text-[#cccccc] focus:outline-none focus:border-[#0078d4] hidden sm:block"
          />
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {runner.isRunning ? (
            <button
              type="button"
              onClick={runner.killProcess}
              className="px-3 py-1 rounded text-xs font-semibold flex items-center gap-1.5 bg-[#b91c1c] hover:bg-[#dc2626] text-white cursor-pointer whitespace-nowrap"
            >
              <Square className="w-3 h-3 fill-white" />
              <span>Stop</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => runner.runCode(code, { stdin: preStdin, overrideFileName: fileName })}
              className="px-3 py-1 rounded text-xs font-semibold flex items-center gap-1.5 bg-[#0078d4] hover:bg-[#1a8ad4] text-white cursor-pointer whitespace-nowrap"
            >
              <Play className="w-3 h-3 fill-white" />
              <span>Run</span>
            </button>
          )}
        </div>
      </div>

      {/* Code Editor Container */}
      <div
        className={`${
          terminalExpanded ? 'h-[140px]' : 'h-[230px]'
        } w-full shrink-0 border-b border-slate-200 dark:border-[#2b2b2b] relative bg-white dark:bg-[#1e1e1e] transition-all duration-150`}
      >
        <Suspense
          fallback={
            <div className="w-full h-full flex items-center justify-center bg-white dark:bg-[#1e1e1e] text-xs text-slate-500 dark:text-neutral-400 font-mono">
              Loading IDE editor...
            </div>
          }
        >
          <Editor
            height="100%"
            language={language === 'cpp' ? 'cpp' : language === 'c' ? 'c' : language}
            value={code}
            theme={isLight ? 'vs' : 'vs-dark'}
            beforeMount={(monaco) => {
              registerMonacoIntelliSense(monaco);
            }}
            onMount={(editor, monaco) => {
              editorRef.current = editor;
              registerMonacoIntelliSense(monaco);
            }}
            options={{
              minimap: { enabled: false },
              fontSize: 12.5,
              lineNumbers: 'on',
              scrollBeyondLastLine: false,
              automaticLayout: true,
              tabSize: 4,
              fontFamily: "'JetBrains Mono', 'Fira Code', monospace",
              renderLineHighlight: 'all',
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
                verticalScrollbarSize: 6,
                horizontalScrollbarSize: 6,
              },
            }}
            onChange={(val) => setCode(val || '')}
          />
        </Suspense>
      </div>

      {/* VS Code Integrated Terminal & Developer Inspector */}
      <VsCodeTerminal
        entries={runner.entries}
        isRunning={runner.isRunning}
        activePid={runner.activePid}
        sessionId={runner.sessionId}
        language={language}
        fileName={fileName}
        promptUser={promptUser}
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
            overrideFileName: fileName,
          })
        }
        onRunShellCommand={(cmd) => runner.runShellCommand(cmd, code)}
        onSendStdin={runner.sendStdin}
        onSendEof={runner.sendEof}
        onKillProcess={runner.killProcess}
        onClearTerminal={runner.clearTerminal}
        onJumpToLine={handleJumpToLine}
        isMaximized={isMaximized || terminalExpanded}
        onToggleMaximize={() => {
          if (onToggleMaximize) {
            onToggleMaximize();
          } else {
            setTerminalExpanded((v) => !v);
          }
        }}
        heightClassName="flex-1 min-h-[220px]"
      />

      {/* Footer: Insert Code into Current Note */}
      {onInsertCodeToDoc && (
        <div className="px-3 py-2 bg-slate-50 dark:bg-[#181818] border-t border-slate-200 dark:border-[#2b2b2b] shrink-0 flex items-center justify-between gap-2">
          <span className="text-[11px] text-slate-500 dark:text-[#8b8b8b] font-sans truncate">
            Insert source &amp; terminal output into active document
          </span>
          <button
            type="button"
            onClick={handleInsertIntoNote}
            className={`px-2.5 py-1 rounded text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 whitespace-nowrap ${
              inserted
                ? 'bg-emerald-50 dark:bg-[#1e3a28] text-emerald-700 dark:text-[#89d185] border border-emerald-200 dark:border-[#2e5c3d]'
                : 'bg-white dark:bg-[#252526] hover:bg-slate-100 dark:hover:bg-[#2a2d2e] border border-slate-200 dark:border-[#3c3c3c] text-slate-800 dark:text-[#cccccc] hover:text-slate-950 dark:hover:text-white'
            }`}
          >
            {inserted ? (
              <>
                <Check className="w-3 h-3 text-emerald-600 dark:text-[#89d185]" />
                <span>Inserted</span>
              </>
            ) : (
              <>
                <Plus className="w-3 h-3 text-sky-600 dark:text-[#58a6ff]" />
                <span>Insert to Note</span>
              </>
            )}
          </button>
        </div>
      )}
    </div>
  );
};
