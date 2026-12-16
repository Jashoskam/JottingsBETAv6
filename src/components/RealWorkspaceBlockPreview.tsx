import React, { useState } from 'react';
import { Calculator, FileText, Lightbulb, Wand2 } from 'lucide-react';
import { CodeBlock } from './CodeBlock';
import { TableBlock, tableDataToMarkdown } from './TableBlock';
import { LatexObject } from './LatexObject';
import { MermaidAndFreehandDiagram } from './MermaidAndFreehandDiagram';
import { naturalMathToLatex, trySolveEquationLocally } from '../utils/latexSolver';
import { useAppTheme } from '../context/ThemeContext';
import type { TableDataStructure } from '../types';

export type RealBlockPreviewKind =
  | 'canvas'
  | 'latex'
  | 'diagram'
  | 'code'
  | 'table';

interface RealWorkspaceBlockPreviewProps {
  kind: RealBlockPreviewKind;
  compact?: boolean;
}

const SAMPLE_DIAGRAM_CODE = `graph LR
    A[Local Vault .md] --> B{Storage Mode}
    B -- Free Local --> C[Desktop Folder + Sidecar]
    B -- Pro Cloud --> D[Supabase Realtime DB]
    D --> E[Print-Optimized PDF]
    C --> E`;

const SAMPLE_CODE_SNIPPET = `import numpy as np

def rlc_step_response(R=12.0, L=0.05, C=2.2e-4):
    wn = 1.0 / np.sqrt(L * C)
    zeta = (R / 2.0) * np.sqrt(C / L)
    return wn, zeta

wn, zeta = rlc_step_response()
print(f"Natural freq: {wn:.1f} rad/s | Damping: {zeta:.3f}")`;

const INITIAL_TABLE_DATA: TableDataStructure = {
  headers: ['Subsystem', 'p95 Latency (ms)', 'Throughput (req/s)', 'Status'],
  rows: [
    ['KaTeX Math Engine', '4.2', '4800', 'Nominal'],
    ['Local Markdown Sync', '6.8', '3200', 'Nominal'],
    ['Canvas Delta Bridge', '14.5', '1950', 'Nominal'],
    ['Average / Total', '=AVERAGE(B1:B3)', '=SUM(C1:C3)', 'Verified'],
  ],
  headerTheme: 'cyan',
  zebraStripes: true,
  borderStyle: 'grid',
};

export const RealWorkspaceBlockPreview: React.FC<RealWorkspaceBlockPreviewProps> = ({
  kind,
  compact = false,
}) => {
  const { isLight } = useAppTheme();
  const [latexValue, setLatexValue] = useState(
    '\\nabla \\times \\mathbf{E} = -\\frac{\\partial \\mathbf{B}}{\\partial t}, \\quad \\int_{-\\infty}^{\\infty} e^{-x^2}\\,dx = \\sqrt{\\pi}'
  );
  const [solvedPreview, setSolvedPreview] = useState<string | null>(null);
  const [canvasMath, setCanvasMath] = useState(
    'H(s) = \\frac{\\omega_n^2}{s^2 + 2\\zeta\\omega_n s + \\omega_n^2}'
  );
  const [headingLevel, setHeadingLevel] = useState<1 | 2 | 3>(2);
  const [diagramCode, setDiagramCode] = useState(SAMPLE_DIAGRAM_CODE);
  const [tableState, setTableState] = useState<{
    content: string;
    tableData: TableDataStructure;
  }>(() => ({
    content: tableDataToMarkdown(INITIAL_TABLE_DATA.headers, INITIAL_TABLE_DATA.rows),
    tableData: INITIAL_TABLE_DATA,
  }));

  if (kind === 'code') {
    return (
      <div className="w-full bg-slate-50 dark:bg-[#090b10] p-3 sm:p-4">
        <CodeBlock
          blockId="showcase-real-code-block"
          initialCode={SAMPLE_CODE_SNIPPET}
          initialLanguage="python"
          initialExecutionResult={{
            status: 'success',
            exitCode: 0,
            stdout: 'Natural freq: 301.5 rad/s | Damping: 0.398\n',
            stderr: '',
            executionTime: '42ms',
          }}
          readOnly={false}
        />
      </div>
    );
  }

  if (kind === 'table') {
    return (
      <div className="w-full bg-slate-50 dark:bg-[#090b10] p-3 sm:p-4 overflow-x-auto">
        <TableBlock
          content={tableState.content}
          tableData={tableState.tableData}
          isFocused={!compact}
          readOnly={false}
          onChange={({ content, tableData }) => setTableState({ content, tableData })}
        />
      </div>
    );
  }

  if (kind === 'diagram') {
    return (
      <div className="w-full bg-slate-50 dark:bg-[#090b10] p-3 sm:p-4">
        <MermaidAndFreehandDiagram
          diagramCode={diagramCode}
          diagramType="mermaid"
          isReadonly={false}
          onChange={(upd) => {
            if (typeof upd.diagramCode === 'string') {
              setDiagramCode(upd.diagramCode);
            }
          }}
        />
      </div>
    );
  }

  if (kind === 'latex') {
    const handleSolve = () => {
      const local = trySolveEquationLocally(latexValue);
      if (local && (local.solution || local.summary)) {
        setSolvedPreview(local.summary || local.solution);
      } else {
        setSolvedPreview(
          "Faraday's Law of Induction (curl form) paired with the Gaussian integral √π ≈ 1.77245"
        );
      }
    };

    const PRESETS = [
      {
        label: "Maxwell + Gaussian",
        tex: '\\nabla \\times \\mathbf{E} = -\\frac{\\partial \\mathbf{B}}{\\partial t}, \\quad \\int_{-\\infty}^{\\infty} e^{-x^2}\\,dx = \\sqrt{\\pi}',
      },
      {
        label: "RLC Transfer Function",
        tex: 'H(s) = \\frac{\\omega_n^2}{s^2 + 2\\zeta\\omega_n s + \\omega_n^2}',
      },
      {
        label: "Quadratic Solve",
        tex: 'x^2 - 5x + 6 = 0',
      },
      {
        label: "Euler Identity",
        tex: 'e^{i\\pi} + 1 = 0',
      },
    ];

    return (
      <div className="w-full bg-slate-50 dark:bg-[#090b10] p-4 sm:p-6">
        <div className="max-w-3xl mx-auto space-y-3">
          {/* Quick Formula Presets */}
          <div className="flex flex-wrap items-center gap-1.5 justify-center">
            {PRESETS.map((preset) => (
              <button
                key={preset.label}
                type="button"
                onClick={() => {
                  setLatexValue(preset.tex);
                  setSolvedPreview(null);
                }}
                className="px-2.5 py-1 rounded-full text-[11px] font-medium border border-slate-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 text-slate-700 dark:text-neutral-300 hover:border-sky-400 dark:hover:border-indigo-500/60 hover:text-sky-700 dark:hover:text-white transition-colors cursor-pointer"
              >
                {preset.label}
              </button>
            ))}
          </div>

          {/* Exact CenterPanel LaTeX Block Surface */}
          <div className="w-full p-5 sm:p-6 bg-white dark:bg-neutral-950/90 border border-slate-200 dark:border-neutral-800/90 rounded-2xl flex flex-col items-center justify-center gap-4 shadow-sm dark:shadow-xl">
            <LatexObject
              math={latexValue}
              displayMode={true}
              onUpdateFormula={(nextMath) => {
                setLatexValue(nextMath);
                setSolvedPreview(null);
              }}
            />

            <div className="w-full flex flex-wrap items-center gap-2 pt-3 border-t border-slate-200 dark:border-neutral-800/80">
              <input
                type="text"
                aria-label="LaTeX equation source"
                value={latexValue}
                onChange={(e) => {
                  setLatexValue(e.target.value);
                  setSolvedPreview(null);
                }}
                placeholder="Type natural math (e.g. x^2 - 5x + 6 = 0) or LaTeX..."
                className="flex-1 min-w-[200px] bg-slate-50 dark:bg-neutral-900 border border-slate-200 dark:border-neutral-800 rounded-lg px-3 py-1.5 text-xs font-mono text-indigo-700 dark:text-indigo-300 focus:outline-none focus:border-indigo-500"
              />
              <button
                type="button"
                onClick={() => setLatexValue(naturalMathToLatex(latexValue))}
                className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-neutral-800 dark:hover:bg-neutral-700 text-slate-800 dark:text-neutral-200 text-[11px] font-semibold cursor-pointer inline-flex items-center gap-1 border border-slate-200 dark:border-neutral-700 whitespace-nowrap shrink-0"
              >
                <Wand2 className="w-3 h-3 text-indigo-600 dark:text-indigo-400" />
                <span>Auto-Format</span>
              </button>
              <button
                type="button"
                onClick={handleSolve}
                data-keep-light-btn="true"
                className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-semibold cursor-pointer inline-flex items-center gap-1 whitespace-nowrap shrink-0"
              >
                <Calculator className="w-3 h-3" />
                <span>Solve</span>
              </button>
            </div>

            {solvedPreview && (
              <div className="w-full px-3.5 py-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/35 border border-emerald-200 dark:border-emerald-500/35 text-xs text-emerald-900 dark:text-emerald-200">
                <span className="font-semibold text-emerald-700 dark:text-emerald-300">Symbolic Result: </span>
                {solvedPreview}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // kind === 'canvas' — Authentic CenterPanel document canvas blocks (Heading + Wikilink Paragraph + LaTeX Block + Callout)
  return (
    <div className="w-full bg-slate-50 dark:bg-[#090b10] p-4 sm:p-5">
      <div className="rounded-xl bg-white dark:bg-[#0e1017] border border-slate-200 dark:border-neutral-800/90 p-4 sm:p-5 space-y-4">
        {/* Real Heading Block Chrome */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-bold tracking-wider uppercase text-indigo-600 dark:text-indigo-400">
              HEADING (H{headingLevel})
            </span>
            <div className="inline-flex items-center gap-1 rounded-lg bg-slate-100 dark:bg-neutral-900 border border-slate-200 dark:border-neutral-800 p-0.5 text-[10px] font-bold">
              {([1, 2, 3] as const).map((lvl) => (
                <button
                  key={lvl}
                  type="button"
                  onClick={() => setHeadingLevel(lvl)}
                  data-keep-light-btn={headingLevel === lvl ? 'true' : undefined}
                  className={`px-1.5 py-0.5 rounded transition-colors cursor-pointer ${
                    headingLevel === lvl
                      ? 'bg-indigo-600 text-white'
                      : 'text-slate-500 dark:text-neutral-500 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  H{lvl}
                </button>
              ))}
            </div>
          </div>
          <div
            className={`font-bold text-slate-900 dark:text-white tracking-tight ${
              headingLevel === 1
                ? 'text-xl sm:text-2xl'
                : headingLevel === 2
                ? 'text-lg sm:text-xl'
                : 'text-base sm:text-lg'
            }`}
          >
            1. Frequency-Domain Transfer Function
          </div>
        </div>

        {/* Real Paragraph Block with [[Wikilink]] Chips */}
        <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-neutral-950/70 border border-slate-200 dark:border-neutral-800/80 text-xs sm:text-sm text-slate-700 dark:text-neutral-200 leading-relaxed">
          In a series RLC network, the capacitor defines a canonical second-order low-pass filter.
          Cross-reference{' '}
          <span
            data-keep-light-btn="true"
            className="inline-flex items-center gap-1 px-2 py-0.5 mx-0.5 rounded-md bg-indigo-600 text-white text-[11px] font-medium align-baseline"
          >
            <FileText className="w-3 h-3 shrink-0" />
            [[Maxwell Wave Equations]]
          </span>{' '}
          and{' '}
          <span
            data-keep-light-btn="true"
            className="inline-flex items-center gap-1 px-2 py-0.5 mx-0.5 rounded-md bg-indigo-600 text-white text-[11px] font-medium align-baseline"
          >
            <FileText className="w-3 h-3 shrink-0" />
            [[PID Loop Tuning]]
          </span>{' '}
          for closed-loop phase margin.
        </div>

        {/* Real CenterPanel LaTeX Block */}
        <div className="w-full p-4 bg-slate-50 dark:bg-neutral-950/90 border border-slate-200 dark:border-neutral-800/90 rounded-2xl flex flex-col items-center justify-center gap-2 shadow-sm">
          <LatexObject
            math={canvasMath}
            displayMode={true}
            onUpdateFormula={(nextMath) => setCanvasMath(nextMath)}
          />
        </div>

        {/* Real CenterPanel Callout Block */}
        {!compact && (
          <div
            className={`p-3.5 border-l-4 rounded-xl text-xs shadow-sm ${
              isLight
                ? 'bg-emerald-50 border-emerald-500 text-slate-800'
                : 'bg-emerald-950/20 border-emerald-500/60 text-neutral-200'
            }`}
          >
            <div className="flex items-center gap-2 font-extrabold mb-1.5 pb-1 border-b border-emerald-200 dark:border-white/10 text-emerald-700 dark:text-emerald-400">
              <Lightbulb className="w-3.5 h-3.5" />
              <span className="uppercase text-[10px] tracking-wider">TIP &amp; BEST PRACTICE</span>
            </div>
            <p className="text-slate-700 dark:text-neutral-300 leading-relaxed">
              Click the equation above to open the in-place LaTeX Spotlight Editor, or press{' '}
              <code className="px-1.5 py-0.5 rounded bg-white dark:bg-neutral-900 border border-slate-200 dark:border-neutral-700 font-mono text-[11px] text-indigo-700 dark:text-indigo-300">
                /
              </code>{' '}
              inside any note to insert runnable code, formula tables, diagrams, or mindmaps.
            </p>
          </div>
        )}
      </div>
    </div>
  );
};
