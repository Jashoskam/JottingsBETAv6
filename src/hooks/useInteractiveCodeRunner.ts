import { useState, useRef, useCallback, useEffect } from 'react';
import {
  CompilerDiagnostic,
  ExecutionResult,
  MemoryProfileReport,
} from '../types';
import { getSupabaseAuthHeaders } from '../lib/supabase';

export interface TerminalOutputChunk {
  kind: 'stdout' | 'stderr' | 'stdin' | 'system';
  text: string;
}

export interface TerminalCommandEntry {
  id: string;
  command: string;
  chunks: TerminalOutputChunk[];
  exitCode: number | null;
  executionTime?: string;
  compileTimeMs?: number;
  binarySections?: { text: number; data: number; bss: number; dec: number };
  diagnostics?: CompilerDiagnostic[];
  memoryReport?: MemoryProfileReport;
  isRunning?: boolean;
  pid?: number;
}

export interface CompilerConfig {
  optLevel: '-O0' | '-O2' | '-O3';
  cStandard: '-std=c11' | '-std=c17' | '-std=c23';
  asan: boolean;
  ubsan: boolean;
  warnings: boolean;
}

export const DEFAULT_COMPILER_CONFIG: CompilerConfig = {
  optLevel: '-O0',
  cStandard: '-std=c17',
  asan: false,
  ubsan: false,
  warnings: true,
};

export function buildCompilerFlags(cfg: CompilerConfig, language: string): string[] {
  const isCpp = language === 'cpp' || language === 'c++';
  const flags: string[] = [cfg.optLevel, '-g'];
  if (cfg.warnings) {
    flags.push('-Wall', '-Wextra', '-Wno-unused-result');
  } else {
    flags.push('-Wno-unused-result');
  }
  if (!isCpp) {
    flags.push(cfg.cStandard);
  } else {
    flags.push('-std=c++17');
  }
  if (cfg.asan) flags.push('-fsanitize=address');
  if (cfg.ubsan) flags.push('-fsanitize=undefined');
  return flags;
}

interface UseInteractiveCodeRunnerOptions {
  language: string;
  fileName?: string;
  sharedDocumentSlug?: string;
  sharedNoteId?: string;
  blockId?: string;
  initialExecutionResult?: ExecutionResult;
  initialOutput?: string;
  onExecutionComplete?: (result: ExecutionResult | undefined) => void;
}

export function useInteractiveCodeRunner({
  language,
  fileName,
  sharedDocumentSlug,
  sharedNoteId,
  blockId,
  initialExecutionResult,
  initialOutput,
  onExecutionComplete,
}: UseInteractiveCodeRunnerOptions) {
  const defaultFileName =
    fileName ||
    (language === 'cpp' || language === 'c++'
      ? 'main.cpp'
      : language === 'python' || language === 'py'
      ? 'main.py'
      : language === 'javascript' || language === 'js'
      ? 'main.js'
      : 'main.c');

  const [entries, setEntries] = useState<TerminalCommandEntry[]>(() => {
    const stdout =
      initialExecutionResult?.stdout ??
      (!initialExecutionResult && initialOutput ? initialOutput : '');
    const stderr = initialExecutionResult?.stderr ?? '';
    const exitCode =
      initialExecutionResult?.exitCode !== undefined
        ? initialExecutionResult.exitCode
        : initialExecutionResult?.status === 'success'
        ? 0
        : initialExecutionResult?.status === 'failed' ||
          initialExecutionResult?.status === 'error'
        ? 1
        : null;

    if (stdout || stderr || exitCode !== null) {
      const chunks: TerminalOutputChunk[] = [];
      if (stdout) chunks.push({ kind: 'stdout', text: stdout });
      if (stderr) chunks.push({ kind: 'stderr', text: stderr });
      return [
        {
          id: `init-${Date.now()}`,
          command:
            initialExecutionResult?.commandLine ||
            (language === 'python'
              ? `python3 ${defaultFileName}`
              : language === 'javascript'
              ? `node ${defaultFileName}`
              : `gcc ${defaultFileName} && ./a.out`),
          chunks,
          exitCode,
          executionTime:
            initialExecutionResult?.executionTime ||
            initialExecutionResult?.duration,
          diagnostics: initialExecutionResult?.diagnostics,
          memoryReport: initialExecutionResult?.memoryReport,
          binarySections: initialExecutionResult?.memoryReport?.binarySections,
          isRunning: false,
        },
      ];
    }
    return [];
  });

  const [isRunning, setIsRunning] = useState(false);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [activePid, setActivePid] = useState<number | null>(null);
  const [compilerConfig, setCompilerConfig] = useState<CompilerConfig>(
    DEFAULT_COMPILER_CONFIG
  );
  const [commandHistory, setCommandHistory] = useState<string[]>([]);
  const [latestDiagnostics, setLatestDiagnostics] = useState<CompilerDiagnostic[]>(
    initialExecutionResult?.diagnostics || []
  );
  const [latestMemoryReport, setLatestMemoryReport] = useState<
    MemoryProfileReport | undefined
  >(initialExecutionResult?.memoryReport);
  const [latestBinarySections, setLatestBinarySections] = useState<
    { text: number; data: number; bss: number; dec: number } | undefined
  >(initialExecutionResult?.memoryReport?.binarySections);
  const [lastExecutionTime, setLastExecutionTime] = useState<string>(
    initialExecutionResult?.executionTime || initialExecutionResult?.duration || ''
  );
  const [lastExitCode, setLastExitCode] = useState<number | null>(
    initialExecutionResult?.exitCode ?? null
  );

  const abortControllerRef = useRef<AbortController | null>(null);
  const sessionIdRef = useRef<string | null>(null);
  const syncedKeyRef = useRef<string>('');

  // Sync if parent document block swaps or resets externally
  useEffect(() => {
    const nextStdout =
      initialExecutionResult?.stdout ??
      (!initialExecutionResult && initialOutput ? initialOutput : '');
    const nextStderr = initialExecutionResult?.stderr ?? '';
    const nextExit =
      initialExecutionResult?.exitCode !== undefined
        ? initialExecutionResult.exitCode
        : null;
    const nextKey = `${blockId || 'runner'}::${nextStdout}::${nextStderr}::${nextExit}`;
    if (syncedKeyRef.current && syncedKeyRef.current === nextKey) return;
    if (!syncedKeyRef.current) {
      syncedKeyRef.current = nextKey;
      return;
    }
    syncedKeyRef.current = nextKey;
    if (!nextStdout && !nextStderr && nextExit === null) {
      setEntries([]);
      setLatestDiagnostics([]);
      setLatestMemoryReport(undefined);
      setLatestBinarySections(undefined);
      setLastExecutionTime('');
      setLastExitCode(null);
    }
  }, [blockId, initialExecutionResult, initialOutput]);

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
    };
  }, []);

  const appendChunkToEntry = useCallback(
    (entryId: string, chunk: TerminalOutputChunk) => {
      setEntries((prev) =>
        prev.map((e) => {
          if (e.id !== entryId) return e;
          const last = e.chunks[e.chunks.length - 1];
          if (last && last.kind === chunk.kind) {
            const updated = [...e.chunks];
            updated[updated.length - 1] = {
              kind: last.kind,
              text: last.text + chunk.text,
            };
            return { ...e, chunks: updated };
          }
          return { ...e, chunks: [...e.chunks, chunk] };
        })
      );
    },
    []
  );

  const runCode = useCallback(
    async (
      code: string,
      options?: {
        stdin?: string;
        commandLabel?: string;
        overrideConfig?: CompilerConfig;
        overrideFileName?: string;
        timeoutMs?: number;
      }
    ) => {
      if (isRunning) return;
      const effectiveCfg = options?.overrideConfig || compilerConfig;
      const effectiveFile = options?.overrideFileName || defaultFileName;
      const flags = buildCompilerFlags(effectiveCfg, language);

      const flagStr =
        effectiveCfg.asan || effectiveCfg.ubsan || effectiveCfg.optLevel !== '-O0'
          ? `${effectiveCfg.optLevel}${effectiveCfg.asan ? ' -fsanitize=address' : ''}${
              effectiveCfg.ubsan ? ' -fsanitize=undefined' : ''
            } `
          : '';

      const defaultCmd =
        language === 'c'
          ? `gcc ${flagStr}${effectiveFile} && ./a.out`
          : language === 'cpp' || language === 'c++'
          ? `g++ ${flagStr}${effectiveFile} && ./a.out`
          : language === 'python' || language === 'py'
          ? `python3 ${effectiveFile}`
          : language === 'javascript' || language === 'js'
          ? `node ${effectiveFile}`
          : `${language} run`;

      const commandText = options?.commandLabel || defaultCmd;
      setCommandHistory((prev) =>
        prev[prev.length - 1] === commandText ? prev : [...prev.slice(-49), commandText]
      );

      const entryId = `cmd-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setEntries([
        {
          id: entryId,
          command: commandText,
          chunks: [],
          exitCode: null,
          isRunning: true,
        },
      ]);

      setIsRunning(true);
      setLatestDiagnostics([]);
      setSessionId(null);
      sessionIdRef.current = null;
      setActivePid(null);

      const startTime = Date.now();
      let accumStdout = '';
      let accumStderr = '';
      let finalExitCode = 1; // A disconnected or incomplete stream must not look successful.
      let finalDiagnostics: CompilerDiagnostic[] = [];
      let finalMemoryReport: MemoryProfileReport | undefined;
      let finalSections:
        | { text: number; data: number; bss: number; dec: number }
        | undefined;
      let finalTime = '';

      try {
        const authHeaders = await getSupabaseAuthHeaders();
        const useSharedBlockEndpoint = Boolean(
          sharedDocumentSlug && !authHeaders.Authorization
        );

        // Shared unauthenticated viewer fallback (batch endpoint)
        if (useSharedBlockEndpoint) {
          const res = await fetch(
            `/api/public/jotting/${encodeURIComponent(sharedDocumentSlug!)}/execute-block`,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', ...authHeaders },
              body: JSON.stringify({
                blockId,
                stdin: options?.stdin || '',
                ...(sharedNoteId ? { noteId: sharedNoteId } : {}),
              }),
            }
          );
          const data = await res.json().catch(() => ({}));
          const elapsed = `${((Date.now() - startTime) / 1000).toFixed(2)}s`;
          accumStdout = data.stdout || '';
          accumStderr =
            data.stderr ||
            (!res.ok ? data.error || `Execution failed (HTTP ${res.status})` : '');
          finalExitCode = data.exitCode ?? (!res.ok ? 1 : accumStderr ? 1 : 0);
          finalDiagnostics = data.diagnostics || [];
          finalMemoryReport = data.memoryReport;
          finalSections = data.memoryReport?.binarySections;
          finalTime = elapsed;

          if (accumStdout) appendChunkToEntry(entryId, { kind: 'stdout', text: accumStdout });
          if (accumStderr) appendChunkToEntry(entryId, { kind: 'stderr', text: accumStderr });
        } else {
          // Authenticated interactive SSE stream
          const controller = new AbortController();
          abortControllerRef.current = controller;

          const response = await fetch('/api/code/interactive/start', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', ...authHeaders },
            body: JSON.stringify({
              code,
              language,
              fileName: effectiveFile,
              compilerFlags: flags,
              initialStdin: options?.stdin || '',
              timeout: options?.timeoutMs || 60000,
            }),
            signal: controller.signal,
          });

          if (!response.ok || !response.body) {
            const errJson = await response.json().catch(() => ({}));
            const errMsg =
              errJson.error ||
              errJson.stderr ||
              `Execution request failed (HTTP ${response.status})`;
            accumStderr = errMsg;
            finalExitCode = 1;
            finalTime = `${((Date.now() - startTime) / 1000).toFixed(2)}s`;
            appendChunkToEntry(entryId, { kind: 'stderr', text: errMsg + '\n' });
          } else {
            const reader = response.body.getReader();
            const decoder = new TextDecoder();
            let buffer = '';
            let receivedExit = false;

            while (true) {
              const { value, done } = await reader.read();
              if (done) break;
              buffer += decoder.decode(value, { stream: true });

              let boundary = buffer.indexOf('\n\n');
              while (boundary !== -1) {
                const rawMsg = buffer.slice(0, boundary).trim();
                buffer = buffer.slice(boundary + 2);

                for (const line of rawMsg.split('\n')) {
                  if (!line.startsWith('data:')) continue;
                  const jsonStr = line.slice(5).trim();
                  if (!jsonStr) continue;
                  let evt: any;
                  try {
                    evt = JSON.parse(jsonStr);
                  } catch {
                    continue;
                  }

                  if (evt.type === 'session') {
                    setSessionId(evt.sessionId);
                    sessionIdRef.current = evt.sessionId;
                  } else if (evt.type === 'started') {
                    setActivePid(evt.pid || null);
                  } else if (evt.type === 'compile') {
                    if (Array.isArray(evt.diagnostics)) {
                      finalDiagnostics = evt.diagnostics;
                      setLatestDiagnostics(evt.diagnostics);
                    }
                    if (evt.binarySections) {
                      finalSections = evt.binarySections;
                      setLatestBinarySections(evt.binarySections);
                    }
                    setEntries((prev) =>
                      prev.map((e) =>
                        e.id === entryId
                          ? {
                              ...e,
                              compileTimeMs: evt.compileTimeMs,
                              binarySections: evt.binarySections,
                              diagnostics: evt.diagnostics,
                            }
                          : e
                      )
                    );
                  } else if (evt.type === 'stdout' && typeof evt.data === 'string') {
                    accumStdout += evt.data;
                    appendChunkToEntry(entryId, { kind: 'stdout', text: evt.data });
                  } else if (evt.type === 'stderr' && typeof evt.data === 'string') {
                    accumStderr += evt.data;
                    appendChunkToEntry(entryId, { kind: 'stderr', text: evt.data });
                  } else if (evt.type === 'memory' && evt.memoryReport) {
                    finalMemoryReport = evt.memoryReport;
                    setLatestMemoryReport(evt.memoryReport);
                    setEntries((prev) =>
                      prev.map((e) =>
                        e.id === entryId ? { ...e, memoryReport: evt.memoryReport } : e
                      )
                    );
                  } else if (evt.type === 'exit') {
                    receivedExit = true;
                    finalExitCode = Number.isInteger(evt.exitCode) ? evt.exitCode : 1;
                    finalTime =
                      evt.executionTime ||
                      `${((Date.now() - startTime) / 1000).toFixed(2)}s`;
                    if (Array.isArray(evt.diagnostics)) {
                      finalDiagnostics = evt.diagnostics;
                      setLatestDiagnostics(evt.diagnostics);
                    }
                    if (evt.memoryReport) {
                      finalMemoryReport = evt.memoryReport;
                      setLatestMemoryReport(evt.memoryReport);
                    }
                  }
                }

                boundary = buffer.indexOf('\n\n');
              }
            }
            if (!receivedExit) {
              accumStderr += '\nExecution stream closed before a result was received.';
              appendChunkToEntry(entryId, { kind: 'stderr', text: '\nExecution stream closed before a result was received.' });
            }
          }
        }
      } catch (err: any) {
        if (err?.name !== 'AbortError') {
          const msg = `Execution error: ${err?.message || 'Failed to connect to compiler backend'}`;
          accumStderr += (accumStderr ? '\n' : '') + msg;
          finalExitCode = 1;
          appendChunkToEntry(entryId, { kind: 'stderr', text: msg + '\n' });
        } else {
          finalExitCode = 130;
        }
      } finally {
        const elapsed =
          finalTime || `${((Date.now() - startTime) / 1000).toFixed(2)}s`;
        setIsRunning(false);
        setSessionId(null);
        sessionIdRef.current = null;
        setActivePid(null);
        abortControllerRef.current = null;
        setLastExecutionTime(elapsed);
        setLastExitCode(finalExitCode);

        setEntries((prev) =>
          prev.map((e) =>
            e.id === entryId
              ? {
                  ...e,
                  isRunning: false,
                  exitCode: finalExitCode,
                  executionTime: elapsed,
                  diagnostics: finalDiagnostics,
                  memoryReport: finalMemoryReport,
                  binarySections: finalSections || e.binarySections,
                }
              : e
          )
        );

        const resultObj: ExecutionResult = {
          stdout: accumStdout,
          stderr: accumStderr,
          exitCode: finalExitCode,
          executionTime: elapsed,
          status: finalExitCode === 0 ? 'success' : 'failed',
          commandLine: commandText,
          diagnostics: finalDiagnostics,
          memoryReport: finalMemoryReport,
        };
        syncedKeyRef.current = `${blockId || 'runner'}::${accumStdout}::${accumStderr}::${finalExitCode}`;
        onExecutionComplete?.(resultObj);
      }
    },
    [
      isRunning,
      compilerConfig,
      defaultFileName,
      language,
      sharedDocumentSlug,
      sharedNoteId,
      blockId,
      appendChunkToEntry,
      onExecutionComplete,
    ]
  );

  const sendStdin = useCallback(
    async (text: string, appendNewline = true) => {
      const sid = sessionIdRef.current;
      if (!sid) return false;
      const payloadText =
        appendNewline && !text.endsWith('\n') ? `${text}\n` : text;

      // Echo typed stdin inline in the active running terminal entry
      setEntries((prev) => {
        const idx = [...prev].reverse().findIndex((e) => e.isRunning);
        if (idx === -1) return prev;
        const targetIdx = prev.length - 1 - idx;
        return prev.map((e, i) =>
          i === targetIdx
            ? {
                ...e,
                chunks: [...e.chunks, { kind: 'stdin', text: payloadText }],
              }
            : e
        );
      });

      try {
        const authHeaders = await getSupabaseAuthHeaders();
        const res = await fetch('/api/code/interactive/input', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...authHeaders },
          body: JSON.stringify({ sessionId: sid, input: payloadText }),
        });
        return res.ok;
      } catch {
        return false;
      }
    },
    []
  );

  const sendEof = useCallback(async () => {
    const sid = sessionIdRef.current;
    if (!sid) return;
    setEntries((prev) => {
      const idx = [...prev].reverse().findIndex((e) => e.isRunning);
      if (idx === -1) return prev;
      const targetIdx = prev.length - 1 - idx;
      return prev.map((e, i) =>
        i === targetIdx
          ? { ...e, chunks: [...e.chunks, { kind: 'system', text: '^D\n' }] }
          : e
      );
    });
    try {
      const authHeaders = await getSupabaseAuthHeaders();
      await fetch('/api/code/interactive/input', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        body: JSON.stringify({ sessionId: sid, eof: true }),
      });
    } catch {}
  }, []);

  const killProcess = useCallback(async () => {
    const sid = sessionIdRef.current;
    if (sid) {
      setEntries((prev) => {
        const idx = [...prev].reverse().findIndex((e) => e.isRunning);
        if (idx === -1) return prev;
        const targetIdx = prev.length - 1 - idx;
        return prev.map((e, i) =>
          i === targetIdx
            ? { ...e, chunks: [...e.chunks, { kind: 'system', text: '^C\n' }] }
            : e
        );
      });
      try {
        const authHeaders = await getSupabaseAuthHeaders();
        await fetch('/api/code/interactive/kill', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...authHeaders },
          body: JSON.stringify({ sessionId: sid, signal: 'SIGINT' }),
        });
      } catch {}
    } else {
      abortControllerRef.current?.abort();
    }
  }, []);

  const clearTerminal = useCallback(() => {
    setEntries([]);
    setLatestDiagnostics([]);
    setLatestMemoryReport(undefined);
    setLatestBinarySections(undefined);
    setLastExecutionTime('');
    setLastExitCode(null);
    syncedKeyRef.current = `${blockId || 'runner'}::::::null`;
    onExecutionComplete?.(undefined);
  }, [blockId, onExecutionComplete]);

  const appendShellEntry = useCallback(
    (command: string, outputText: string, exitCode = 0) => {
      setCommandHistory((prev) =>
        prev[prev.length - 1] === command ? prev : [...prev.slice(-49), command]
      );
      setEntries([
        {
          id: `sh-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          command,
          chunks: outputText ? [{ kind: 'stdout', text: outputText }] : [],
          exitCode,
          isRunning: false,
        },
      ]);
    },
    []
  );

  const runShellCommand = useCallback(
    async (rawCmd: string, currentCode: string) => {
      const cmd = rawCmd.trim();
      if (!cmd) {
        appendShellEntry('', '', 0);
        return;
      }

      if (cmd === 'clear' || cmd === 'cls') {
        setEntries([]);
        return;
      }

      if (cmd === 'pwd') {
        appendShellEntry(cmd, '/workspace/Lab\n', 0);
        return;
      }

      if (cmd === 'ls' || cmd === 'ls -la' || cmd === 'll') {
        const hasBin = entries.some((e) => e.binarySections);
        const files = hasBin ? `${defaultFileName}  a.out\n` : `${defaultFileName}\n`;
        appendShellEntry(cmd, files, 0);
        return;
      }

      if (cmd === 'size' || cmd === 'size a.out') {
        if (latestBinarySections) {
          const { text, data, bss, dec } = latestBinarySections;
          const hex = dec.toString(16);
          appendShellEntry(
            cmd,
            `   text    data     bss     dec     hex filename\n${String(text).padStart(7)} ${String(
              data
            ).padStart(7)} ${String(bss).padStart(7)} ${String(dec).padStart(7)} ${hex.padStart(
              7
            )} a.out\n`,
            0
          );
        } else {
          appendShellEntry(cmd, `size: 'a.out': No such binary yet. Run gcc first.\n`, 1);
        }
        return;
      }

      if (cmd === 'mem' || cmd === 'allocs' || cmd === 'leaks') {
        if (latestMemoryReport) {
          const r = latestMemoryReport;
          const lines = [
            `Heap Summary:`,
            `  Allocations : ${r.totalAllocations} calls (${r.totalBytesAllocated} B total)`,
            `  Frees       : ${r.totalFrees} calls`,
            `  Peak Heap   : ${r.peakHeapBytes} B`,
            `  Leaked      : ${r.leakedBytes} B (${r.leakedBlockCount} block${
              r.leakedBlockCount === 1 ? '' : 's'
            })`,
            ...(r.maxRssKb ? [`  Peak RSS    : ${(r.maxRssKb / 1024).toFixed(2)} MB`] : []),
          ];
          appendShellEntry(cmd, lines.join('\n') + '\n', r.leakedBytes > 0 ? 1 : 0);
        } else {
          appendShellEntry(cmd, 'No memory profile recorded yet. Run your C/C++ program first.\n', 0);
        }
        return;
      }

      if (cmd === 'gcc --version' || cmd === 'g++ --version') {
        appendShellEntry(
          cmd,
          `gcc (Debian 12.2.0-14+deb12u1) 12.2.0\nTarget: x86_64-linux-gnu\n`,
          0
        );
        return;
      }

      if (cmd === 'help') {
        appendShellEntry(
          cmd,
          [
            'Interactive Terminal Commands:',
            '  gcc main.c && ./a.out   Compile & run active C source (supports live scanf)',
            '  gcc -fsanitize=address  Run with AddressSanitizer + LeakSanitizer',
            '  ./a.out                 Re-run active code',
            '  size a.out              Inspect ELF .text / .data / .bss sections',
            '  mem                     Print heap allocation & leak summary',
            '  ls | pwd | clear        Sandbox workspace utilities',
            '  Ctrl+C / Ctrl+D         Interrupt process / Send EOF to scanf()',
          ].join('\n') + '\n',
          0
        );
        return;
      }

      // Compiler / run commands
      if (
        /^(gcc|g\+\+|clang|cc|make|run|\.\/a\.out|python3?|node)\b/.test(cmd)
      ) {
        const nextCfg: CompilerConfig = { ...compilerConfig };
        if (cmd.includes('-O2')) nextCfg.optLevel = '-O2';
        else if (cmd.includes('-O3')) nextCfg.optLevel = '-O3';
        else if (cmd.includes('-O0')) nextCfg.optLevel = '-O0';
        if (cmd.includes('-fsanitize=address')) nextCfg.asan = true;
        if (cmd.includes('-fsanitize=undefined')) nextCfg.ubsan = true;

        await runCode(currentCode, {
          commandLabel: cmd,
          overrideConfig: nextCfg,
        });
        return;
      }

      appendShellEntry(cmd, `zsh: command not found: ${cmd.split(/\s+/)[0]} (type 'help')\n`, 127);
    },
    [
      appendShellEntry,
      compilerConfig,
      defaultFileName,
      entries,
      latestBinarySections,
      latestMemoryReport,
      runCode,
    ]
  );

  return {
    entries,
    isRunning,
    sessionId,
    activePid,
    compilerConfig,
    setCompilerConfig,
    commandHistory,
    latestDiagnostics,
    latestMemoryReport,
    latestBinarySections,
    lastExecutionTime,
    lastExitCode,
    defaultFileName,
    runCode,
    runShellCommand,
    sendStdin,
    sendEof,
    killProcess,
    clearTerminal,
  };
}
