import React, { useState, useEffect, useMemo } from 'react';
import {
  X,
  Search,
  Layout,
  FileText,
  Code,
  Plus,
  Trash2,
  Check,
  Layers,
  FolderKanban,
  GraduationCap,
  Terminal,
  Save,
  ArrowRight,
  Eye,
  Maximize2,
  Minimize2,
  ListPlus,
  CheckSquare,
  Square,
  GitBranch,
  AlertTriangle,
  Info,
  Lightbulb,
  StickyNote,
  Quote,
  Image as ImageIcon,
  BarChart3,
  Sliders,
} from 'lucide-react';
import { ContentBlock, JotDocument } from '../types';
import { KatexRenderer } from './KatexRenderer';
import {
  extractTemplateVariables,
  resolveTemplateBlocks,
  resolveTemplateString,
} from '../utils/templateVariables';

export interface DocumentTemplate {
  id: string;
  title: string;
  category: 'academic' | 'engineering' | 'productivity' | 'custom';
  description: string;
  tags: string[];
  isCustom?: boolean;
  blocks: ContentBlock[];
}

export const PREBUILT_TEMPLATES: DocumentTemplate[] = [
  {
    id: 'tmpl-dynamic-sprint-blueprint',
    title: 'Dynamic Project & Sprint Blueprint',
    category: 'productivity',
    description: 'Parameterized living blueprint with live {{prompt}} & {{select}} fields that auto-fill dates, owner, status, and milestones before inserting.',
    tags: ['Dynamic', 'Blueprint', 'Sprint', 'Variables'],
    blocks: [
      {
        id: 'b-tmpl-dyn-1',
        type: 'banner',
        bannerTitle: '{{prompt:Project Name|Nova Launch}} — Sprint Plan',
        bannerBgOverlay: 'auto',
        useCustomSummary: true,
        customSummary: 'Lead: {{prompt:Lead Name|Alex}} · Status: {{select:Status|On Track,At Risk,Launch Ready}} · Generated {{date}}',
        content: 'Lead: {{prompt:Lead Name|Alex}} · Status: {{select:Status|On Track,At Risk,Launch Ready}} · Generated {{date}}',
      },
      {
        id: 'b-tmpl-dyn-2',
        type: 'heading',
        headingLevel: 1,
        content: '1. Sprint Objective & Target ({{date}})',
      },
      {
        id: 'b-tmpl-dyn-3',
        type: 'callout',
        calloutType: 'tip',
        content: 'Primary Outcome for {{prompt:Project Name|Nova Launch}}: Ship milestone {{prompt:Milestone|v1.4}} with status currently marked {{select:Status|On Track,At Risk,Launch Ready}}.',
      },
      {
        id: 'b-tmpl-dyn-4',
        type: 'heading',
        headingLevel: 2,
        content: '2. Deliverables Matrix',
      },
      {
        id: 'b-tmpl-dyn-5',
        type: 'table',
        tableData: {
          headers: ['Workstream', 'Owner', 'Priority', 'Target Date'],
          rows: [
            ['Core Architecture', '{{prompt:Lead Name|Alex}}', '{{select:Priority|High,Medium,Low}}', '{{date}}'],
            ['Design & QA Polish', 'Design Team', 'Medium', '{{date}}'],
            ['Release Notes & Docs', '{{prompt:Lead Name|Alex}}', 'High', '{{date}}'],
          ],
          caption: '{{prompt:Project Name|Nova Launch}} — Active Milestone Tracker',
        },
      },
      {
        id: 'b-tmpl-dyn-6',
        type: 'heading',
        headingLevel: 2,
        content: '3. Launch Checklist',
      },
      {
        id: 'b-tmpl-dyn-7',
        type: 'todo',
        content: '- [ ] Confirm scope & architecture sign-off for {{prompt:Project Name|Nova Launch}}\n- [ ] Complete verification pass on {{prompt:Milestone|v1.4}}\n- [ ] Share status update ({{select:Status|On Track,At Risk,Launch Ready}}) with stakeholders',
      },
    ],
  },
  {
    id: 'tmpl-interactive-tool-note',
    title: 'Interactive Live Calculator & Widget Note',
    category: 'engineering',
    description: 'Embeds a live interactive HTML/CSS/JS micro-tool block right inside your document alongside editable specifications and metrics.',
    tags: ['Interactive', 'Live Tool', 'Minecraft', 'Widget'],
    blocks: [
      {
        id: 'b-tmpl-int-1',
        type: 'banner',
        bannerTitle: '{{prompt:Tool Title|Interactive Scenario Modeler}}',
        bannerBgOverlay: 'auto',
        useCustomSummary: true,
        customSummary: 'Created {{date}} by {{prompt:Author|Builder}} · Live interactive tool embedded directly inside your document.',
        content: 'Live interactive tool embedded directly inside your document.',
      },
      {
        id: 'b-tmpl-int-2',
        type: 'heading',
        headingLevel: 2,
        content: 'Live Interactive Widget',
      },
      {
        id: 'b-tmpl-int-3',
        type: 'interactive',
        interactiveTitle: '{{prompt:Tool Title|Interactive Scenario Modeler}}',
        interactiveMode: 'preview',
        interactiveHtml: `<div style="font-family:system-ui,-apple-system,sans-serif;padding:18px;background:#0f172a;color:#f8fafc;border-radius:14px;">
  <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;">
    <strong style="font-size:15px;">{{prompt:Tool Title|Interactive Scenario Modeler}}</strong>
    <span style="font-size:11px;opacity:.75;">Live Sandboxed Tool</span>
  </div>
  <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;">
    <label style="font-size:12px;">Monthly Users: <strong id="uVal">2500</strong>
      <input id="u" type="range" min="100" max="20000" step="100" value="2500" style="width:100%;margin-top:6px;">
    </label>
    <label style="font-size:12px;">Conversion (%): <strong id="cVal">4.5%</strong>
      <input id="c" type="range" min="0.5" max="25" step="0.5" value="4.5" style="width:100%;margin-top:6px;">
    </label>
  </div>
  <div style="margin-top:16px;padding:12px;border-radius:10px;background:#1e293b;display:flex;justify-content:space-between;align-items:center;">
    <span style="font-size:12px;color:#94a3b8;">Projected Monthly Conversions</span>
    <span id="out" style="font-size:22px;font-weight:800;color:#34d399;">113</span>
  </div>
</div>`,
        interactiveJs: `const u=document.getElementById('u'),c=document.getElementById('c');
const calc=()=>{
  document.getElementById('uVal').textContent=Number(u.value).toLocaleString();
  document.getElementById('cVal').textContent=c.value+'%';
  document.getElementById('out').textContent=Math.round((Number(u.value)*Number(c.value))/100).toLocaleString();
};
u.oninput=calc; c.oninput=calc; calc();`,
        content: 'Interactive live scenario modeler widget.',
      },
      {
        id: 'b-tmpl-int-4',
        type: 'heading',
        headingLevel: 2,
        content: 'Notes & Assumptions',
      },
      {
        id: 'b-tmpl-int-5',
        type: 'paragraph',
        content: 'Edit the code tab on the live widget above to customize inputs, formulas, charts, or UI right inside Jotting.',
      },
    ],
  },
  {
    id: 'tmpl-research-paper',
    title: 'Academic Research Paper',
    category: 'academic',
    description: 'Standard peer-review research paper template with Abstract, Latex equations, and Data tables.',
    tags: ['Research', 'IEEE', 'LaTeX', 'Academic'],
    blocks: [
      {
        id: 'b-tmpl-rp-1',
        type: 'banner',
        bannerTitle: 'A Novel Approach to Neural Circuit Synthesis',
        bannerBgOverlay: 'auto',
        useCustomSummary: true,
        customSummary: 'Abstract: We present an optimized automated synthesis technique for high-performance neural computing circuits, reducing latency by 34%.',
        content: 'Abstract: We present an optimized automated synthesis technique for high-performance neural computing circuits.',
      },
      {
        id: 'b-tmpl-rp-2',
        type: 'heading',
        headingLevel: 1,
        content: '1. Introduction & Related Work',
      },
      {
        id: 'b-tmpl-rp-3',
        type: 'paragraph',
        content: 'Recent developments in high-throughput digital signal processing require low-power architectures capable of processing parallel data streams with deterministic latency constraints.',
      },
      {
        id: 'b-tmpl-rp-4',
        type: 'heading',
        headingLevel: 2,
        content: '2. Mathematical Formulation',
      },
      {
        id: 'b-tmpl-rp-5',
        type: 'latex',
        content: '\\mathcal{L}(\\theta) = \\frac{1}{N} \\sum_{i=1}^{N} \\left( y_i - f_{\\theta}(x_i) \\right)^2 + \\lambda \\|\\theta\\|_2^2',
      },
      {
        id: 'b-tmpl-rp-6',
        type: 'heading',
        headingLevel: 2,
        content: '3. Performance Comparison Table',
      },
      {
        id: 'b-tmpl-rp-7',
        type: 'table',
        tableData: {
          headers: ['Architecture', 'Clock (GHz)', 'Latency (ns)', 'Efficiency (GFLOPS/W)'],
          rows: [
            ['Baseline FPGA', '0.25', '14.2', '42.1'],
            ['Proposed ASIC', '1.20', '3.8', '188.5'],
            ['GPU Tensor Core', '1.50', '8.5', '120.0'],
          ],
          caption: 'Table 1: Hardware Performance Metrics',
        },
      },
      {
        id: 'b-tmpl-rp-8',
        type: 'callout',
        calloutType: 'note',
        content: 'Note: All tests were performed under standard thermal throttling conditions with 1.0V core voltage supply.',
      },
    ],
  },
  {
    id: 'tmpl-code-docs',
    title: 'Software Code & API Documentation',
    category: 'engineering',
    description: 'Clean developer documentation template with code blocks, interactive architecture mindmap, and API endpoint tables.',
    tags: ['Code', 'API', 'Developer', 'Architecture'],
    blocks: [
      {
        id: 'b-tmpl-cd-1',
        type: 'banner',
        bannerTitle: 'Async Queue Processing Service API',
        bannerBgOverlay: 'auto',
        useCustomSummary: true,
        customSummary: 'Developer documentation for the high-concurrency background job processing engine.',
        content: 'Developer documentation for the high-concurrency background job processing engine.',
      },
      {
        id: 'b-tmpl-cd-2',
        type: 'heading',
        headingLevel: 1,
        content: '1. System Architecture Overview',
      },
      {
        id: 'b-tmpl-cd-3',
        type: 'mindmap',
        content: '# Async Queue System\n## API Gateway\n### Authentication Middleware\n### Rate Limiting\n## Worker Pool\n### Task Consumer\n### Retry Manager\n## Storage Layer\n### Redis Cache\n### Postgres DB',
      },
      {
        id: 'b-tmpl-cd-4',
        type: 'heading',
        headingLevel: 2,
        content: '2. Task Dispatcher Code Example',
      },
      {
        id: 'b-tmpl-cd-5',
        type: 'code',
        language: 'python',
        content: `import asyncio
import time

async function enqueue_task(task_id: str, payload: dict) -> bool:
    """Enqueues a high-priority background job into Redis stream."""
    print(f"[Queue] Enqueuing job {task_id} with payload keys: {list(payload.keys())}")
    await asyncio.sleep(0.05)
    return True

# Example invocation
if __name__ == "__main__":
    asyncio.run(enqueue_task("job-9021", {"type": "IMAGE_RESIZE", "quality": 95}))
`,
      },
      {
        id: 'b-tmpl-cd-6',
        type: 'callout',
        calloutType: 'tip',
        content: 'Pro-Tip: Ensure Redis connection pool size is configured to at least 20 connections for peak workload concurrency.',
      },
    ],
  },
  {
    id: 'tmpl-daily-standup',
    title: 'Daily Engineering Standup',
    category: 'productivity',
    description: 'Quick daily tracking template for software and research teams with achievements, current focus, and blockers.',
    tags: ['Standup', 'Agile', 'Productivity', 'Tasks'],
    blocks: [
      {
        id: 'b-tmpl-ds-1',
        type: 'heading',
        headingLevel: 1,
        content: 'Daily Standup Notes',
      },
      {
        id: 'b-tmpl-ds-2',
        type: 'callout',
        calloutType: 'info',
        content: 'Date: ' + new Date().toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' }),
      },
      {
        id: 'b-tmpl-ds-3',
        type: 'heading',
        headingLevel: 2,
        content: 'Yesterday Completed Tasks',
      },
      {
        id: 'b-tmpl-ds-4',
        type: 'todo',
        checked: true,
        content: 'Merged LaTeX export formatting bug fix into main branch',
      },
      {
        id: 'b-tmpl-ds-5',
        type: 'todo',
        checked: true,
        content: 'Refactored navbar layout and removed UI toolbar clutter',
      },
      {
        id: 'b-tmpl-ds-6',
        type: 'heading',
        headingLevel: 2,
        content: 'Today Planned Focus',
      },
      {
        id: 'b-tmpl-ds-7',
        type: 'todo',
        checked: false,
        content: 'Implement AI slash command autocomplete trigger for block creation',
      },
      {
        id: 'b-tmpl-ds-8',
        type: 'todo',
        checked: false,
        content: 'Build template gallery modal for custom user document structures',
      },
      {
        id: 'b-tmpl-ds-9',
        type: 'heading',
        headingLevel: 2,
        content: 'Current Blockers & Risks',
      },
      {
        id: 'b-tmpl-ds-10',
        type: 'callout',
        calloutType: 'warning',
        content: 'No critical blockers. Waiting on staging environment credentials for final E2E test.',
      },
    ],
  },
  {
    id: 'tmpl-engineering-rfc',
    title: 'Engineering RFC (Request for Comments)',
    category: 'engineering',
    description: 'Comprehensive architectural proposal format for technical decision making and system RFCs.',
    tags: ['RFC', 'Architecture', 'Design', 'Engineering'],
    blocks: [
      {
        id: 'b-tmpl-rfc-1',
        type: 'banner',
        bannerTitle: 'RFC-042: Realtime Document Synchronization Queue',
        bannerBgOverlay: 'auto',
        useCustomSummary: true,
        customSummary: 'Proposal to introduce offline local sync queues with optimistic state updates to prevent data loss.',
        content: 'Proposal to introduce offline local sync queues with optimistic state updates.',
      },
      {
        id: 'b-tmpl-rfc-2',
        type: 'heading',
        headingLevel: 1,
        content: '1. Context & Problem Statement',
      },
      {
        id: 'b-tmpl-rfc-3',
        type: 'paragraph',
        content: 'When network connections flicker during active note editing, unsaved memory changes may fail to reach the cloud backend, leading to sync conflicts.',
      },
      {
        id: 'b-tmpl-rfc-4',
        type: 'heading',
        headingLevel: 2,
        content: '2. Proposed Architecture',
      },
      {
        id: 'b-tmpl-rfc-5',
        type: 'mindmap',
        content: '# Offline Sync Architecture\n## Client App\n### Local Storage Buffer\n### Retry Timer Queue\n## Network Layer\n### Ping Probe\n### Background Worker\n## Server Endpoint\n### Upsert Handler\n### Version Conflict Resolution',
      },
      {
        id: 'b-tmpl-rfc-6',
        type: 'heading',
        headingLevel: 2,
        content: '3. Technical Alternatives Comparison',
      },
      {
        id: 'b-tmpl-rfc-7',
        type: 'table',
        tableData: {
          headers: ['Strategy', 'Implementation Effort', 'Data Safety', 'Offline Support'],
          rows: [
            ['Debounced Auto-Save', 'Low', 'Medium', 'No'],
            ['Local Queue + Snapshot', 'Medium', 'Very High', 'Full'],
            ['CRDT WebSocket Peer', 'Very High', 'High', 'Partial'],
          ],
          caption: 'Strategy comparison for document sync',
        },
      },
    ],
  },
  {
    id: 'tmpl-lecture-notes',
    title: 'Lecture & STEM Study Notes',
    category: 'academic',
    description: 'Structured layout for university courses, mathematical derivations, physics theorems, and study flashcards.',
    tags: ['Lecture', 'Math', 'Physics', 'STEM'],
    blocks: [
      {
        id: 'b-tmpl-ln-1',
        type: 'heading',
        headingLevel: 1,
        content: 'Lecture Notes: Electromagnetic Wave Equations',
      },
      {
        id: 'b-tmpl-ln-2',
        type: 'callout',
        calloutType: 'note',
        content: 'Course: PHYS 301 - Electrodynamics | Instructor: Dr. V. Maxwell',
      },
      {
        id: 'b-tmpl-ln-3',
        type: 'heading',
        headingLevel: 2,
        content: 'Maxwell Differential Equations in Vacuum',
      },
      {
        id: 'b-tmpl-ln-4',
        type: 'latex',
        content: '\\nabla \\cdot \\mathbf{E} = \\frac{\\rho}{\\varepsilon_0}, \\quad \\nabla \\cdot \\mathbf{B} = 0',
      },
      {
        id: 'b-tmpl-ln-5',
        type: 'latex',
        content: '\\nabla \\times \\mathbf{E} = -\\frac{\\partial \\mathbf{B}}{\\partial t}, \\quad \\nabla \\times \\mathbf{B} = \\mu_0 \\mathbf{J} + \\mu_0 \\varepsilon_0 \\frac{\\partial \\mathbf{E}}{\\partial t}',
      },
      {
        id: 'b-tmpl-ln-6',
        type: 'heading',
        headingLevel: 2,
        content: 'Key Derivations & Key Takeaways',
      },
      {
        id: 'b-tmpl-ln-7',
        type: 'paragraph',
        content: 'Taking the curl of both sides yields the 3D wave equation for the electric field propagating at the speed of light c.',
      },
    ],
  },
];

interface MindmapPreviewNode {
  label: string;
  children: MindmapPreviewNode[];
}

function parseMindmapPreviewTree(markdown: string): MindmapPreviewNode {
  const lines = (markdown || '')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  const root: MindmapPreviewNode = { label: 'Mindmap', children: [] };
  let currentL2: MindmapPreviewNode | null = null;

  for (const line of lines) {
    if (line.startsWith('### ')) {
      const node: MindmapPreviewNode = { label: line.slice(4).trim(), children: [] };
      if (currentL2) {
        currentL2.children.push(node);
      } else {
        root.children.push(node);
      }
    } else if (line.startsWith('## ')) {
      currentL2 = { label: line.slice(3).trim(), children: [] };
      root.children.push(currentL2);
    } else if (line.startsWith('# ')) {
      root.label = line.slice(2).trim();
    }
  }
  return root;
}

function stripInlineHtml(raw: string): string {
  return (raw || '')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .trim();
}

function summarizeTemplateBlocks(blocks: ContentBlock[]): Array<{ label: string; count: number }> {
  const counts = new Map<string, number>();
  const labelMap: Record<string, string> = {
    banner: 'Banner',
    heading: 'Heading',
    paragraph: 'Paragraph',
    latex: 'LaTeX',
    equationSolver: 'Solver',
    table: 'Table',
    code: 'Code',
    mindmap: 'Mindmap',
    todo: 'Checklist',
    callout: 'Callout',
    quote: 'Quote',
    image: 'Image',
    diagram: 'Diagram',
    circuit: 'Circuit',
    cad3d: '3D CAD',
    interactive: 'Interactive',
    question: 'Q&A',
    pagebreak: 'Page Break',
    audio: 'Audio',
    pdfAnnotation: 'PDF',
    spacedRepetition: 'Flashcards',
    embed: 'Embed',
    capsule: 'Capsule',
  };
  for (const b of blocks) {
    const label = labelMap[b.type] || b.type;
    counts.set(label, (counts.get(label) || 0) + 1);
  }
  return Array.from(counts.entries()).map(([label, count]) => ({ label, count }));
}

const CALLOUT_STYLES: Record<
  string,
  { border: string; bg: string; text: string; icon: React.ComponentType<{ className?: string }> }
> = {
  warning: {
    border: 'border-amber-400/70 dark:border-amber-500/50',
    bg: 'bg-amber-50/90 dark:bg-amber-950/35',
    text: 'text-amber-900 dark:text-amber-200',
    icon: AlertTriangle,
  },
  tip: {
    border: 'border-emerald-400/70 dark:border-emerald-500/50',
    bg: 'bg-emerald-50/90 dark:bg-emerald-950/35',
    text: 'text-emerald-900 dark:text-emerald-200',
    icon: Lightbulb,
  },
  info: {
    border: 'border-sky-400/70 dark:border-sky-500/50',
    bg: 'bg-sky-50/90 dark:bg-sky-950/35',
    text: 'text-sky-900 dark:text-sky-200',
    icon: Info,
  },
  note: {
    border: 'border-indigo-400/70 dark:border-indigo-500/50',
    bg: 'bg-indigo-50/90 dark:bg-indigo-950/35',
    text: 'text-indigo-900 dark:text-indigo-200',
    icon: StickyNote,
  },
};

const TemplateDocumentPreview: React.FC<{
  blocks: ContentBlock[];
  mode: 'thumbnail' | 'full';
}> = React.memo(({ blocks, mode }) => {
  const isThumb = mode === 'thumbnail';
  const visibleBlocks = isThumb ? blocks.slice(0, 6) : blocks;

  if (!blocks || blocks.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-8 text-slate-400 dark:text-neutral-500 text-xs">
        <FileText className="w-5 h-5 mb-1 opacity-60" />
        <span>Empty template</span>
      </div>
    );
  }

  return (
    <div className={isThumb ? 'space-y-1.5 select-none pointer-events-none' : 'space-y-3.5'}>
      {visibleBlocks.map((block, idx) => {
        const key = block.id || `preview-block-${idx}`;
        const plainContent = stripInlineHtml(block.content || '');

        switch (block.type) {
          case 'banner': {
            const title = stripInlineHtml(block.bannerTitle || plainContent || 'Document Banner');
            const summary = stripInlineHtml(block.customSummary || '');
            return (
              <div
                key={key}
                className={
                  isThumb
                    ? 'rounded-md px-2 py-1.5 bg-gradient-to-r from-indigo-600/18 via-indigo-500/10 to-sky-500/12 dark:from-indigo-500/25 dark:via-indigo-500/12 dark:to-sky-500/15 border border-indigo-400/30'
                    : 'rounded-xl px-4 py-3.5 bg-gradient-to-r from-indigo-600/15 via-indigo-500/8 to-sky-500/10 dark:from-indigo-500/25 dark:via-indigo-500/12 dark:to-sky-500/15 border border-indigo-400/35'
                }
              >
                <div
                  className={
                    isThumb
                      ? 'text-[9px] font-bold text-slate-900 dark:text-white leading-tight truncate'
                      : 'text-base font-bold text-slate-900 dark:text-white leading-snug'
                  }
                >
                  {title}
                </div>
                {summary && (
                  <p
                    className={
                      isThumb
                        ? 'text-[7px] text-slate-600 dark:text-neutral-300 line-clamp-1 mt-0.5 leading-tight'
                        : 'text-xs text-slate-600 dark:text-neutral-300 mt-1.5 leading-relaxed'
                    }
                  >
                    {summary}
                  </p>
                )}
              </div>
            );
          }

          case 'heading': {
            const level = block.headingLevel || 1;
            if (isThumb) {
              return (
                <div
                  key={key}
                  className={`font-bold text-slate-800 dark:text-neutral-100 truncate leading-tight ${
                    level === 1 ? 'text-[8.5px] pt-0.5' : 'text-[7.5px] text-slate-700 dark:text-neutral-200'
                  }`}
                >
                  {plainContent || 'Section Heading'}
                </div>
              );
            }
            return (
              <div
                key={key}
                className={`font-bold text-slate-900 dark:text-white tracking-tight ${
                  level === 1
                    ? 'text-base pt-1 border-b border-slate-200/80 dark:border-neutral-800 pb-1'
                    : level === 2
                    ? 'text-sm pt-0.5 text-slate-800 dark:text-neutral-100'
                    : 'text-xs uppercase tracking-wide text-slate-700 dark:text-neutral-200'
                }`}
              >
                {plainContent || 'Section Heading'}
              </div>
            );
          }

          case 'paragraph':
            return (
              <p
                key={key}
                className={
                  isThumb
                    ? 'text-[7px] text-slate-600 dark:text-neutral-400 line-clamp-2 leading-[1.3]'
                    : 'text-xs text-slate-700 dark:text-neutral-300 leading-relaxed'
                }
              >
                {plainContent || 'Body text content...'}
              </p>
            );

          case 'latex':
            return (
              <div
                key={key}
                className={
                  isThumb
                    ? 'rounded bg-slate-50 dark:bg-[#0b0c10] border border-slate-200/90 dark:border-neutral-800 px-1.5 py-1 flex items-center justify-center overflow-hidden max-h-9'
                    : 'rounded-xl bg-slate-50 dark:bg-[#0b0c10] border border-slate-200 dark:border-neutral-800 px-4 py-3 flex items-center justify-center overflow-x-auto'
                }
              >
                <div className={isThumb ? 'scale-[0.58] origin-center whitespace-nowrap' : 'text-sm'}>
                  <KatexRenderer math={block.content || 'E = mc^2'} displayMode={true} />
                </div>
              </div>
            );

          case 'table': {
            const headers = block.tableData?.headers || [];
            const rows = block.tableData?.rows || [];
            const visibleRows = isThumb ? rows.slice(0, 2) : rows;
            return (
              <div
                key={key}
                className={
                  isThumb
                    ? 'rounded border border-slate-200 dark:border-neutral-800 overflow-hidden'
                    : 'rounded-xl border border-slate-200 dark:border-neutral-800 overflow-x-auto'
                }
              >
                <table className="w-full border-collapse text-left">
                  {headers.length > 0 && (
                    <thead>
                      <tr className="bg-slate-100/90 dark:bg-neutral-900 border-b border-slate-200 dark:border-neutral-800">
                        {headers.slice(0, isThumb ? 4 : headers.length).map((h, hIdx) => (
                          <th
                            key={hIdx}
                            className={
                              isThumb
                                ? 'px-1 py-0.5 text-[6px] font-bold text-slate-700 dark:text-neutral-200 truncate max-w-[60px]'
                                : 'px-3 py-1.5 text-[11px] font-semibold text-slate-800 dark:text-neutral-100 whitespace-nowrap'
                            }
                          >
                            {h}
                          </th>
                        ))}
                      </tr>
                    </thead>
                  )}
                  <tbody>
                    {visibleRows.map((row, rIdx) => (
                      <tr
                        key={rIdx}
                        className="border-b last:border-b-0 border-slate-100 dark:border-neutral-800/70 bg-white dark:bg-[#0f1014]"
                      >
                        {row.slice(0, isThumb ? 4 : row.length).map((cell, cIdx) => (
                          <td
                            key={cIdx}
                            className={
                              isThumb
                                ? 'px-1 py-0.5 text-[6px] text-slate-600 dark:text-neutral-400 truncate max-w-[60px]'
                                : 'px-3 py-1.5 text-[11px] text-slate-700 dark:text-neutral-300 font-mono'
                            }
                          >
                            {cell}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
                {!isThumb && block.tableData?.caption && (
                  <div className="px-3 py-1 bg-slate-50 dark:bg-neutral-900/70 border-t border-slate-200/80 dark:border-neutral-800 text-[10px] text-slate-500 dark:text-neutral-400 italic">
                    {block.tableData.caption}
                  </div>
                )}
              </div>
            );
          }

          case 'code': {
            const codeLines = (block.content || '').split('\n');
            const displayCode = isThumb ? codeLines.slice(0, 4).join('\n') : block.content || '';
            return (
              <div
                key={key}
                className={
                  isThumb
                    ? 'rounded bg-[#0d1017] border border-neutral-800 overflow-hidden'
                    : 'rounded-xl bg-[#0d1017] border border-neutral-800 overflow-hidden'
                }
                data-keep-dark="true"
              >
                <div
                  className={`flex items-center justify-between border-b border-white/[0.06] bg-white/[0.03] ${
                    isThumb ? 'px-1.5 py-0.5' : 'px-3 py-1.5'
                  }`}
                >
                  <span
                    className={`font-mono uppercase tracking-wider text-indigo-300 flex items-center gap-1 ${
                      isThumb ? 'text-[5.5px]' : 'text-[10px] font-semibold'
                    }`}
                  >
                    <Code className={isThumb ? 'w-2 h-2' : 'w-3 h-3'} />
                    {block.language || 'code'}
                  </span>
                  <div className="flex items-center gap-1">
                    <span className={`${isThumb ? 'w-1 h-1' : 'w-2 h-2'} rounded-full bg-rose-500/70`} />
                    <span className={`${isThumb ? 'w-1 h-1' : 'w-2 h-2'} rounded-full bg-amber-400/70`} />
                    <span className={`${isThumb ? 'w-1 h-1' : 'w-2 h-2'} rounded-full bg-emerald-400/70`} />
                  </div>
                </div>
                <pre
                  className={`font-mono text-slate-200 overflow-hidden whitespace-pre-wrap ${
                    isThumb ? 'px-1.5 py-1 text-[5.5px] leading-[1.3]' : 'px-3.5 py-2.5 text-[11px] leading-relaxed overflow-x-auto'
                  }`}
                >
                  {displayCode}
                </pre>
              </div>
            );
          }

          case 'mindmap': {
            const tree = parseMindmapPreviewTree(block.content || '');
            const branches = isThumb ? tree.children.slice(0, 3) : tree.children;
            return (
              <div
                key={key}
                className={
                  isThumb
                    ? 'rounded bg-slate-50 dark:bg-[#0c0e14] border border-slate-200/90 dark:border-neutral-800 p-1.5'
                    : 'rounded-xl bg-slate-50 dark:bg-[#0c0e14] border border-slate-200 dark:border-neutral-800 p-3.5'
                }
              >
                <div className="flex items-center gap-2">
                  <div
                    className={`shrink-0 rounded-md bg-indigo-600 text-white font-semibold flex items-center gap-1 ${
                      isThumb ? 'px-1.5 py-0.5 text-[6px]' : 'px-2.5 py-1 text-[11px] shadow-xs'
                    }`}
                  >
                    <GitBranch className={isThumb ? 'w-2 h-2' : 'w-3 h-3'} />
                    <span className="truncate max-w-[90px] sm:max-w-[140px]">{tree.label}</span>
                  </div>
                  <div className={`flex-1 min-w-0 border-l-2 border-indigo-400/40 ${isThumb ? 'pl-1.5 space-y-0.5' : 'pl-3 space-y-2'}`}>
                    {branches.map((branch, bIdx) => (
                      <div key={bIdx} className="flex flex-wrap items-center gap-1">
                        <span
                          className={`rounded font-medium bg-indigo-500/15 text-indigo-700 dark:text-indigo-200 border border-indigo-400/30 ${
                            isThumb ? 'px-1 py-0 text-[5.5px]' : 'px-2 py-0.5 text-[10.5px]'
                          }`}
                        >
                          {branch.label}
                        </span>
                        {!isThumb &&
                          branch.children.map((leaf, lIdx) => (
                            <span
                              key={lIdx}
                              className="px-1.5 py-0.5 rounded text-[10px] bg-white dark:bg-neutral-900 text-slate-600 dark:text-neutral-300 border border-slate-200 dark:border-neutral-800"
                            >
                              {leaf.label}
                            </span>
                          ))}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            );
          }

          case 'todo':
            return (
              <div
                key={key}
                className={`flex items-start ${isThumb ? 'gap-1 text-[6.5px] leading-tight' : 'gap-2 text-xs leading-relaxed'}`}
              >
                {block.checked ? (
                  <CheckSquare
                    className={`${isThumb ? 'w-2.5 h-2.5 mt-0' : 'w-3.5 h-3.5 mt-0.5'} text-emerald-500 shrink-0`}
                  />
                ) : (
                  <Square
                    className={`${isThumb ? 'w-2.5 h-2.5 mt-0' : 'w-3.5 h-3.5 mt-0.5'} text-slate-400 dark:text-neutral-500 shrink-0`}
                  />
                )}
                <span
                  className={
                    block.checked
                      ? 'line-through text-slate-400 dark:text-neutral-500 truncate'
                      : 'text-slate-700 dark:text-neutral-200 truncate'
                  }
                >
                  {plainContent || 'Checklist item'}
                </span>
              </div>
            );

          case 'callout': {
            const style = CALLOUT_STYLES[block.calloutType || 'note'] || CALLOUT_STYLES.note;
            const CalloutIcon = style.icon;
            return (
              <div
                key={key}
                className={`flex items-start border-l-2 ${style.border} ${style.bg} ${style.text} ${
                  isThumb
                    ? 'gap-1 px-1.5 py-1 rounded-r text-[6.5px] leading-tight'
                    : 'gap-2 px-3 py-2 rounded-r-lg text-xs leading-relaxed'
                }`}
              >
                <CalloutIcon className={`${isThumb ? 'w-2.5 h-2.5 mt-0' : 'w-3.5 h-3.5 mt-0.5'} shrink-0`} />
                <span className={isThumb ? 'line-clamp-2' : ''}>{plainContent || 'Callout note'}</span>
              </div>
            );
          }

          case 'quote':
            return (
              <div
                key={key}
                className={`border-l-2 border-slate-300 dark:border-neutral-700 italic text-slate-600 dark:text-neutral-400 flex items-start gap-1.5 ${
                  isThumb ? 'pl-1.5 text-[6.5px] line-clamp-1' : 'pl-3 py-0.5 text-xs'
                }`}
              >
                <Quote className={isThumb ? 'w-2 h-2 shrink-0 mt-0.5' : 'w-3.5 h-3.5 shrink-0 mt-0.5'} />
                <span>{plainContent}</span>
              </div>
            );

          case 'pagebreak':
            return <hr key={key} className="border-dashed border-slate-300 dark:border-neutral-700 my-1" />;

          case 'image':
            return (
              <div
                key={key}
                className={`rounded-lg border border-dashed border-slate-300 dark:border-neutral-700 bg-slate-50 dark:bg-neutral-900/60 flex items-center justify-center gap-1.5 text-slate-400 ${
                  isThumb ? 'h-8 text-[6.5px]' : 'h-24 text-xs'
                }`}
              >
                <ImageIcon className={isThumb ? 'w-3 h-3' : 'w-4 h-4'} />
                <span>Embedded Image</span>
              </div>
            );

          case 'diagram':
          case 'circuit':
          case 'cad3d':
          case 'interactive':
          case 'equationSolver':
            return (
              <div
                key={key}
                className={`rounded-lg border border-slate-200 dark:border-neutral-800 bg-slate-50 dark:bg-neutral-900/60 flex items-center justify-center gap-1.5 text-indigo-500 ${
                  isThumb ? 'h-8 text-[6.5px]' : 'h-20 text-xs'
                }`}
              >
                <BarChart3 className={isThumb ? 'w-3 h-3' : 'w-4 h-4'} />
                <span className="capitalize">{block.type} Block</span>
              </div>
            );

          default:
            return (
              <div
                key={key}
                className={
                  isThumb
                    ? 'text-[6.5px] text-slate-500 dark:text-neutral-400 truncate'
                    : 'text-xs text-slate-700 dark:text-neutral-300'
                }
              >
                {plainContent || `${block.type} block`}
              </div>
            );
        }
      })}
      {isThumb && blocks.length > visibleBlocks.length && (
        <div className="text-[6px] font-mono text-slate-400 dark:text-neutral-500 text-right pt-0.5">
          +{blocks.length - visibleBlocks.length} more block{blocks.length - visibleBlocks.length === 1 ? '' : 's'}
        </div>
      )}
    </div>
  );
});

TemplateDocumentPreview.displayName = 'TemplateDocumentPreview';

interface TemplateGalleryModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentDoc?: JotDocument;
  currentDocument?: JotDocument;
  onApplyTemplate: (blocks: ContentBlock[], title: string, mode: 'new' | 'replace' | 'append') => void;
  customTemplates?: DocumentTemplate[];
  onCustomTemplatesChange?: (templates: DocumentTemplate[]) => void;
}

export const TemplateGalleryModal: React.FC<TemplateGalleryModalProps> = ({
  isOpen,
  onClose,
  currentDoc,
  currentDocument: currentDocumentProp,
  onApplyTemplate,
  customTemplates: controlledCustomTemplates,
  onCustomTemplatesChange,
}) => {
  const currentDocument = currentDoc || currentDocumentProp;
  const [activeTab, setActiveTab] = useState<'all' | 'academic' | 'engineering' | 'productivity' | 'custom'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [localCustomTemplates, setLocalCustomTemplates] = useState<DocumentTemplate[]>([]);
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>(PREBUILT_TEMPLATES[0]?.id || '');
  const [isExpandedPreview, setIsExpandedPreview] = useState(false);
  const [showSaveCustomModal, setShowSaveCustomModal] = useState(false);
  const [customTitle, setCustomTitle] = useState('');
  const [customCategory, setCustomCategory] = useState<'academic' | 'engineering' | 'productivity'>('engineering');
  const [customDescription, setCustomDescription] = useState('');
  const [customTags, setCustomTags] = useState('Custom, Template');

  const customTemplates = controlledCustomTemplates ?? localCustomTemplates;

  // Load user custom templates from localStorage
  useEffect(() => {
    if (controlledCustomTemplates !== undefined) return;
    try {
      const stored = localStorage.getItem('jotting_custom_templates');
      if (stored) {
        setLocalCustomTemplates(JSON.parse(stored));
      }
    } catch {
      // Ignore parse error
    }
  }, [isOpen, controlledCustomTemplates]);

  const allTemplates = useMemo(
    () => [...PREBUILT_TEMPLATES, ...customTemplates],
    [customTemplates]
  );

  const filteredTemplates = useMemo(
    () =>
      allTemplates.filter((t) => {
        const matchesCategory =
          activeTab === 'all' || (activeTab === 'custom' ? t.isCustom : t.category === activeTab);
        const matchesQuery =
          !searchQuery.trim() ||
          t.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
          t.description.toLowerCase().includes(searchQuery.toLowerCase()) ||
          t.tags.some((tag) => tag.toLowerCase().includes(searchQuery.toLowerCase()));
        return matchesCategory && matchesQuery;
      }),
    [allTemplates, activeTab, searchQuery]
  );

  // Keep selected preview synced when filtering
  const activePreviewTemplate = useMemo(() => {
    return (
      filteredTemplates.find((t) => t.id === selectedTemplateId) ||
      filteredTemplates[0] ||
      allTemplates[0] ||
      null
    );
  }, [filteredTemplates, selectedTemplateId, allTemplates]);

  const activeBlockSummary = useMemo(
    () => (activePreviewTemplate ? summarizeTemplateBlocks(activePreviewTemplate.blocks) : []),
    [activePreviewTemplate]
  );

  const [variableValues, setVariableValues] = useState<Record<string, string>>({});

  const activeTemplateVariables = useMemo(
    () =>
      activePreviewTemplate
        ? extractTemplateVariables(activePreviewTemplate.blocks, activePreviewTemplate.title)
        : [],
    [activePreviewTemplate]
  );

  useEffect(() => {
    if (!activePreviewTemplate) return;
    setVariableValues((prev) => {
      const next = { ...prev };
      for (const field of activeTemplateVariables) {
        if (next[field.key] === undefined) {
          next[field.key] = field.defaultValue;
        }
      }
      return next;
    });
  }, [activePreviewTemplate?.id, activeTemplateVariables]);

  const templateMeta = useMemo(
    () => ({
      author: currentDocument?.author || 'Author',
      docTitle: currentDocument?.title || 'Untitled Jotting',
    }),
    [currentDocument?.author, currentDocument?.title]
  );

  const resolvedPreviewBlocks = useMemo(() => {
    if (!activePreviewTemplate) return [];
    return resolveTemplateBlocks(activePreviewTemplate.blocks, variableValues, templateMeta);
  }, [activePreviewTemplate, variableValues, templateMeta]);

  const resolvedPreviewTitle = useMemo(() => {
    if (!activePreviewTemplate) return '';
    return resolveTemplateString(activePreviewTemplate.title, variableValues, templateMeta);
  }, [activePreviewTemplate, variableValues, templateMeta]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (showSaveCustomModal) {
          setShowSaveCustomModal(false);
        } else if (isExpandedPreview) {
          setIsExpandedPreview(false);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, showSaveCustomModal, isExpandedPreview, onClose]);

  if (!isOpen) return null;

  const handleSaveCurrentAsTemplate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentDocument || !customTitle.trim()) return;

    const newCustomTmpl: DocumentTemplate = {
      id: `tmpl-custom-${Date.now()}`,
      title: customTitle.trim(),
      category: customCategory,
      description:
        customDescription.trim() || 'Custom user template generated from ' + currentDocument.title,
      tags: customTags
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean),
      isCustom: true,
      blocks: JSON.parse(JSON.stringify(currentDocument.blocks)),
    };

    const updated = [newCustomTmpl, ...customTemplates];
    setLocalCustomTemplates(updated);
    onCustomTemplatesChange?.(updated);
    try {
      localStorage.setItem('jotting_custom_templates', JSON.stringify(updated));
    } catch {
      // localStorage error
    }

    setShowSaveCustomModal(false);
    setCustomTitle('');
    setCustomDescription('');
    setActiveTab('custom');
    setSelectedTemplateId(newCustomTmpl.id);
  };

  const handleDeleteCustomTemplate = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const updated = customTemplates.filter((t) => t.id !== id);
    setLocalCustomTemplates(updated);
    onCustomTemplatesChange?.(updated);
    try {
      localStorage.setItem('jotting_custom_templates', JSON.stringify(updated));
    } catch {
      // localStorage error
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-md p-3 sm:p-5 animate-in fade-in duration-200"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-white dark:bg-[#111216] border border-slate-200 dark:border-neutral-800 rounded-2xl w-full max-w-6xl h-[min(88vh,820px)] flex flex-col shadow-2xl overflow-hidden text-slate-900 dark:text-white">
        {/* Header Bar */}
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-neutral-800 flex items-center justify-between gap-4 bg-slate-50/90 dark:bg-neutral-900/50 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="p-2 rounded-xl bg-indigo-50 dark:bg-indigo-950/80 border border-indigo-200 dark:border-indigo-700/60 text-indigo-600 dark:text-indigo-400 shrink-0">
              <Layout className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2 truncate">
                <span>Document Template Gallery</span>
                <span className="text-[11px] font-mono font-semibold bg-slate-200/80 dark:bg-neutral-800 text-slate-700 dark:text-neutral-300 px-2 py-0.5 rounded-md border border-slate-300/70 dark:border-neutral-700">
                  {allTemplates.length} Templates
                </span>
              </h2>
              <p className="text-xs text-slate-500 dark:text-neutral-400 truncate">
                Inspect live document previews before creating, appending, or replacing — or save your current note as a reusable template.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {currentDocument && (
              <button
                type="button"
                onClick={() => setShowSaveCustomModal(true)}
                className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold rounded-xl border border-indigo-500/80 flex items-center gap-1.5 transition-all cursor-pointer shadow-xs"
              >
                <Save className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Save Active Note</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-slate-500 dark:text-neutral-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-neutral-800 rounded-xl transition-colors cursor-pointer"
              aria-label="Close Template Gallery"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Toolbar: Category Tabs + Search Input */}
        <div className="px-5 py-2.5 border-b border-slate-200/90 dark:border-neutral-800/80 bg-slate-50/50 dark:bg-neutral-900/20 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-1.5 overflow-x-auto custom-scrollbar pb-0.5 sm:pb-0">
            {[
              { id: 'all', label: 'All', icon: Layers },
              { id: 'academic', label: 'Academic', icon: GraduationCap },
              { id: 'engineering', label: 'Engineering', icon: Terminal },
              { id: 'productivity', label: 'Productivity', icon: FolderKanban },
              { id: 'custom', label: `My Templates (${customTemplates.length})`, icon: Save },
            ].map((tab) => {
              const Icon = tab.icon;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id as any)}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer whitespace-nowrap ${
                    activeTab === tab.id
                      ? 'bg-indigo-600 text-white shadow-xs'
                      : 'bg-white dark:bg-neutral-900 text-slate-600 dark:text-neutral-400 hover:text-slate-950 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-neutral-800 border border-slate-200 dark:border-neutral-800'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-slate-400 dark:text-neutral-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search templates..."
              className="w-full bg-white dark:bg-neutral-900 border border-slate-200 dark:border-neutral-800 rounded-lg pl-8 pr-3 py-1.5 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-neutral-500 focus:outline-none focus:border-indigo-500"
            />
          </div>
        </div>

        {/* Main Split Body: Left Template Thumbnail Catalog + Right Live Full Preview */}
        <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
          {/* Left Pane: Template Cards with Live Visual Mini-Page Thumbnails */}
          {!isExpandedPreview && (
            <div className="lg:w-[54%] xl:w-[56%] p-4 overflow-y-auto custom-scrollbar border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-neutral-800 bg-slate-50/40 dark:bg-[#0d0e12]">
              {filteredTemplates.length > 0 ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  {filteredTemplates.map((tmpl) => {
                    const isSelected = activePreviewTemplate?.id === tmpl.id;
                    return (
                      <div
                        key={tmpl.id}
                        role="button"
                        tabIndex={0}
                        onClick={() => setSelectedTemplateId(tmpl.id)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setSelectedTemplateId(tmpl.id);
                          }
                        }}
                        className={`rounded-xl border flex flex-col overflow-hidden transition-all cursor-pointer group ${
                          isSelected
                            ? 'bg-white dark:bg-[#15171f] border-indigo-500 ring-2 ring-indigo-500/25 shadow-lg'
                            : 'bg-white dark:bg-[#14151b] border-slate-200 dark:border-neutral-800 hover:border-indigo-400/70 dark:hover:border-indigo-500/60 hover:shadow-md'
                        }`}
                      >
                        {/* Live Miniature Page Preview Thumbnail */}
                        <div className="relative h-36 bg-slate-100/90 dark:bg-[#090a0e] border-b border-slate-200/80 dark:border-neutral-800 p-2.5 overflow-hidden">
                          <div className="w-full h-full rounded-lg bg-white dark:bg-[#121319] border border-slate-200/90 dark:border-neutral-800/90 p-2.5 shadow-xs overflow-hidden relative">
                            <TemplateDocumentPreview blocks={tmpl.blocks} mode="thumbnail" />
                            {/* Bottom subtle fade for clean thumbnail framing */}
                            <div className="pointer-events-none absolute inset-x-0 bottom-0 h-6 bg-gradient-to-t from-white dark:from-[#121319] to-transparent" />
                          </div>

                          {/* Floating Category + Preview Indicator */}
                          <div className="absolute top-1.5 right-1.5 flex items-center gap-1">
                            <span
                              className={`text-[9px] font-mono font-bold uppercase tracking-wider px-1.5 py-0.5 rounded border shadow-xs ${
                                isSelected
                                  ? 'bg-indigo-600 text-white border-indigo-500'
                                  : 'bg-white/95 dark:bg-neutral-900/95 text-indigo-600 dark:text-indigo-300 border-slate-200 dark:border-neutral-700'
                              }`}
                            >
                              {isSelected ? 'Previewing' : tmpl.category}
                            </span>
                          </div>
                        </div>

                        {/* Card Metadata & Quick Actions */}
                        <div className="p-3 flex flex-col flex-1 justify-between gap-2.5">
                          <div className="space-y-1">
                            <div className="flex items-center justify-between gap-2">
                              <h3 className="font-bold text-xs text-slate-900 dark:text-white group-hover:text-indigo-600 dark:group-hover:text-indigo-300 transition-colors truncate">
                                {tmpl.title}
                              </h3>
                              <span className="text-[10px] text-slate-400 dark:text-neutral-500 font-mono shrink-0">
                                {tmpl.blocks.length} blks
                              </span>
                            </div>
                            <p className="text-[11px] text-slate-500 dark:text-neutral-400 line-clamp-2 leading-snug">
                              {tmpl.description}
                            </p>
                          </div>

                          <div className="flex items-center justify-between gap-1.5 pt-2 border-t border-slate-100 dark:border-neutral-800/80">
                            <div className="flex items-center gap-1 min-w-0 overflow-hidden">
                              {tmpl.isCustom && (
                                <button
                                  type="button"
                                  onClick={(e) => handleDeleteCustomTemplate(tmpl.id, e)}
                                  className="p-1 text-slate-400 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-md transition-colors cursor-pointer shrink-0"
                                  title="Delete Custom Template"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                              {tmpl.tags.slice(0, 2).map((tag) => (
                                <span
                                  key={tag}
                                  className="text-[9.5px] text-slate-500 dark:text-neutral-400 bg-slate-100 dark:bg-neutral-900 px-1.5 py-0.5 rounded border border-slate-200/80 dark:border-neutral-800 truncate"
                                >
                                  #{tag}
                                </span>
                              ))}
                            </div>

                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setSelectedTemplateId(tmpl.id);
                                  setIsExpandedPreview(true);
                                }}
                                className="px-2 py-1 rounded-lg bg-slate-100 dark:bg-neutral-800 hover:bg-slate-200 dark:hover:bg-neutral-700 text-slate-700 dark:text-neutral-200 text-[10.5px] font-semibold flex items-center gap-1 transition-colors cursor-pointer"
                                title="Open Full Live Preview"
                              >
                                <Eye className="w-3 h-3" />
                                <span>Preview</span>
                              </button>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  const resolved = resolveTemplateBlocks(tmpl.blocks, variableValues, templateMeta);
                                  const resolvedTitle = resolveTemplateString(tmpl.title, variableValues, templateMeta);
                                  onApplyTemplate(resolved, resolvedTitle, 'new');
                                  onClose();
                                }}
                                className="px-2 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-[10.5px] font-semibold flex items-center gap-1 transition-colors cursor-pointer"
                                title="Create New Document from Template"
                              >
                                <Plus className="w-3 h-3" />
                                <span>Use</span>
                              </button>
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="py-16 text-center space-y-2">
                  <Layout className="w-9 h-9 text-slate-400 dark:text-neutral-600 mx-auto" />
                  <p className="text-sm font-semibold text-slate-500 dark:text-neutral-400">
                    No matching templates found for &ldquo;{searchQuery}&rdquo;
                  </p>
                </div>
              )}
            </div>
          )}

          {/* Right Pane: Full-Fidelity Live Interactive Template Preview */}
          <div
            className={`${
              isExpandedPreview ? 'w-full' : 'lg:w-[46%] xl:w-[44%]'
            } flex-1 min-h-0 flex flex-col bg-slate-100/70 dark:bg-[#090a0d] overflow-hidden`}
          >
            {activePreviewTemplate ? (
              <>
                {/* Preview Sub-Header */}
                <div className="px-4 py-2.5 border-b border-slate-200 dark:border-neutral-800 bg-white/90 dark:bg-[#111218] flex items-center justify-between gap-2 shrink-0">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <Eye className="w-3.5 h-3.5 text-indigo-500 dark:text-indigo-400 shrink-0" />
                      <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                        {activePreviewTemplate.title}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1 mt-1">
                      {activeBlockSummary.map((item) => (
                        <span
                          key={item.label}
                          className="text-[9.5px] font-mono px-1.5 py-0.5 rounded bg-slate-100 dark:bg-neutral-800/90 text-slate-600 dark:text-neutral-300 border border-slate-200/80 dark:border-neutral-700/80"
                        >
                          {item.count} {item.label}
                        </span>
                      ))}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => setIsExpandedPreview((prev) => !prev)}
                    className="px-2 py-1 rounded-lg bg-slate-100 dark:bg-neutral-800 hover:bg-slate-200 dark:hover:bg-neutral-700 text-slate-700 dark:text-neutral-200 text-[11px] font-semibold flex items-center gap-1 transition-colors cursor-pointer shrink-0"
                    title={isExpandedPreview ? 'Back to Split Gallery' : 'Expand Full Preview'}
                  >
                    {isExpandedPreview ? (
                      <>
                        <Minimize2 className="w-3.5 h-3.5" />
                        <span>Split View</span>
                      </>
                    ) : (
                      <>
                        <Maximize2 className="w-3.5 h-3.5" />
                        <span>Expand</span>
                      </>
                    )}
                  </button>
                </div>

                {/* Dynamic Blueprint Variables Bar (live-updates preview & final inserted document) */}
                {activeTemplateVariables.length > 0 && (
                  <div className="px-4 py-2.5 border-b border-slate-200 dark:border-neutral-800 bg-indigo-50/70 dark:bg-indigo-950/25 shrink-0 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10.5px] font-bold uppercase tracking-wider text-indigo-700 dark:text-indigo-300 flex items-center gap-1.5">
                        <Sliders className="w-3 h-3" />
                        Dynamic Blueprint Variables
                      </span>
                      <span className="text-[10px] text-slate-500 dark:text-neutral-400">
                        Live preview updates as you type
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {activeTemplateVariables.map((field) => (
                        <label key={field.key} className="block space-y-0.5">
                          <span className="text-[10px] font-semibold text-slate-600 dark:text-neutral-300">
                            {field.label}
                          </span>
                          {field.kind === 'select' && field.options ? (
                            <select
                              value={variableValues[field.key] ?? field.defaultValue}
                              onChange={(e) =>
                                setVariableValues((prev) => ({ ...prev, [field.key]: e.target.value }))
                              }
                              className="w-full px-2 py-1 rounded-lg bg-white dark:bg-neutral-900 border border-slate-200 dark:border-neutral-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500"
                            >
                              {field.options.map((opt) => (
                                <option key={opt} value={opt}>
                                  {opt}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <input
                              type="text"
                              value={variableValues[field.key] ?? field.defaultValue}
                              onChange={(e) =>
                                setVariableValues((prev) => ({ ...prev, [field.key]: e.target.value }))
                              }
                              placeholder={field.defaultValue || field.label}
                              className="w-full px-2 py-1 rounded-lg bg-white dark:bg-neutral-900 border border-slate-200 dark:border-neutral-700 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500"
                            />
                          )}
                        </label>
                      ))}
                    </div>
                  </div>
                )}

                {/* Live Rendered Document Page Sheet */}
                <div className="flex-1 overflow-y-auto custom-scrollbar p-4 sm:p-5">
                  <div
                    className={`mx-auto rounded-2xl bg-white dark:bg-[#121318] border border-slate-200/90 dark:border-neutral-800 shadow-sm p-5 sm:p-6 ${
                      isExpandedPreview ? 'max-w-3xl' : 'max-w-full'
                    }`}
                  >
                    <TemplateDocumentPreview blocks={resolvedPreviewBlocks} mode="full" />
                  </div>
                </div>

                {/* Preview Action Footer */}
                <div className="px-4 py-3 border-t border-slate-200 dark:border-neutral-800 bg-white/95 dark:bg-[#111218] flex flex-wrap items-center justify-between gap-2 shrink-0">
                  <div className="text-[11px] text-slate-500 dark:text-neutral-400">
                    <span className="font-semibold text-slate-700 dark:text-neutral-200">
                      {resolvedPreviewBlocks.length} blocks
                    </span>{' '}
                    ready to insert
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        onApplyTemplate(resolvedPreviewBlocks, resolvedPreviewTitle, 'new');
                        onClose();
                      }}
                      className="px-2.5 py-1.5 bg-slate-100 dark:bg-neutral-800 hover:bg-slate-200 dark:hover:bg-neutral-700 text-slate-800 dark:text-neutral-100 text-xs font-semibold rounded-xl border border-slate-200 dark:border-neutral-700 transition-colors cursor-pointer flex items-center gap-1"
                    >
                      <Plus className="w-3.5 h-3.5 text-indigo-500 dark:text-indigo-400" />
                      <span>New Document</span>
                    </button>

                    {currentDocument && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            onApplyTemplate(
                              resolvedPreviewBlocks,
                              resolvedPreviewTitle,
                              'append'
                            );
                            onClose();
                          }}
                          className="px-2.5 py-1.5 bg-slate-100 dark:bg-neutral-800 hover:bg-slate-200 dark:hover:bg-neutral-700 text-slate-800 dark:text-neutral-100 text-xs font-semibold rounded-xl border border-slate-200 dark:border-neutral-700 transition-colors cursor-pointer flex items-center gap-1"
                          title="Append template blocks to the bottom of the current note"
                        >
                          <ListPlus className="w-3.5 h-3.5 text-emerald-500 dark:text-emerald-400" />
                          <span>Append</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            onApplyTemplate(
                              resolvedPreviewBlocks,
                              resolvedPreviewTitle,
                              'replace'
                            );
                            onClose();
                          }}
                          className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold rounded-xl transition-all cursor-pointer flex items-center gap-1 shadow-xs"
                          title="Replace current document content with this template"
                        >
                          <span>Apply</span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </>
            ) : (
              <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-slate-400 dark:text-neutral-500">
                <Eye className="w-8 h-8 mb-2 opacity-60" />
                <p className="text-xs font-medium">Select a template to see its live preview</p>
              </div>
            )}
          </div>
        </div>

        {/* Save Current Note Modal Overlay (with live thumbnail preview of active note) */}
        {showSaveCustomModal && currentDocument && (
          <div className="fixed inset-0 z-60 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
            <form
              onSubmit={handleSaveCurrentAsTemplate}
              className="bg-white dark:bg-[#18191d] border border-slate-200 dark:border-neutral-700 rounded-2xl p-5 w-full max-w-md space-y-4 shadow-2xl animate-in zoom-in-95 text-slate-900 dark:text-white"
            >
              <div className="flex items-center justify-between border-b border-slate-200 dark:border-neutral-800 pb-3">
                <h3 className="font-bold text-sm flex items-center gap-2">
                  <Save className="w-4 h-4 text-indigo-500 dark:text-indigo-400" />
                  Save Note Structure as Template
                </h3>
                <button
                  type="button"
                  onClick={() => setShowSaveCustomModal(false)}
                  className="text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Live Preview Thumbnail of Active Document Being Saved */}
              <div className="rounded-xl bg-slate-100/90 dark:bg-[#0b0c10] border border-slate-200 dark:border-neutral-800 p-2.5">
                <div className="flex items-center justify-between text-[10px] font-mono text-slate-500 dark:text-neutral-400 mb-1.5">
                  <span>Template Thumbnail Preview</span>
                  <span>{currentDocument.blocks.length} blocks</span>
                </div>
                <div className="h-28 rounded-lg bg-white dark:bg-[#121319] border border-slate-200/80 dark:border-neutral-800 p-2 overflow-hidden relative">
                  <TemplateDocumentPreview blocks={currentDocument.blocks} mode="thumbnail" />
                  <div className="pointer-events-none absolute inset-x-0 bottom-0 h-6 bg-gradient-to-t from-white dark:from-[#121319] to-transparent" />
                </div>
              </div>

              <div className="space-y-3 text-xs">
                <div>
                  <label className="block text-slate-600 dark:text-neutral-400 font-medium mb-1">
                    Template Title
                  </label>
                  <input
                    type="text"
                    required
                    value={customTitle}
                    onChange={(e) => setCustomTitle(e.target.value)}
                    placeholder="e.g. My Custom Research Paper Template"
                    className="w-full bg-slate-50 dark:bg-neutral-900 border border-slate-200 dark:border-neutral-800 rounded-xl px-3 py-2 text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500"
                  />
                </div>

                <div>
                  <label className="block text-slate-600 dark:text-neutral-400 font-medium mb-1">
                    Category
                  </label>
                  <select
                    value={customCategory}
                    onChange={(e) => setCustomCategory(e.target.value as any)}
                    className="w-full bg-slate-50 dark:bg-neutral-900 border border-slate-200 dark:border-neutral-800 rounded-xl px-3 py-2 text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500"
                  >
                    <option value="engineering">Engineering &amp; Code</option>
                    <option value="academic">Academic &amp; Research</option>
                    <option value="productivity">Productivity &amp; Ops</option>
                  </select>
                </div>

                <div>
                  <label className="block text-slate-600 dark:text-neutral-400 font-medium mb-1">
                    Description
                  </label>
                  <textarea
                    rows={2}
                    value={customDescription}
                    onChange={(e) => setCustomDescription(e.target.value)}
                    placeholder="Brief summary of what this document template contains..."
                    className="w-full bg-slate-50 dark:bg-neutral-900 border border-slate-200 dark:border-neutral-800 rounded-xl px-3 py-2 text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500"
                  />
                </div>

                <div>
                  <label className="block text-slate-600 dark:text-neutral-400 font-medium mb-1">
                    Tags (Comma-separated)
                  </label>
                  <input
                    type="text"
                    value={customTags}
                    onChange={(e) => setCustomTags(e.target.value)}
                    placeholder="Custom, Research, Template"
                    className="w-full bg-slate-50 dark:bg-neutral-900 border border-slate-200 dark:border-neutral-800 rounded-xl px-3 py-2 text-slate-900 dark:text-white focus:outline-none focus:border-indigo-500 font-mono"
                  />
                </div>
                <div className="rounded-xl border border-indigo-200/80 dark:border-indigo-500/30 bg-indigo-50/70 dark:bg-indigo-950/30 p-2.5 text-[11px] text-slate-700 dark:text-neutral-300">
                  <div className="font-semibold text-indigo-700 dark:text-indigo-300 mb-0.5">
                    Tip: Dynamic Blueprint Tokens
                  </div>
                  Use <code className="font-mono text-[10px] px-1 rounded bg-white/80 dark:bg-black/40">{'{{date}}'}</code>,{' '}
                  <code className="font-mono text-[10px] px-1 rounded bg-white/80 dark:bg-black/40">{'{{prompt:Field|Default}}'}</code>, or{' '}
                  <code className="font-mono text-[10px] px-1 rounded bg-white/80 dark:bg-black/40">{'{{select:Status|Draft,Final}}'}</code>{' '}
                  in your note to turn it into an interactive blueprint.
                </div>
              </div>

              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowSaveCustomModal(false)}
                  className="px-3 py-1.5 bg-slate-100 dark:bg-neutral-800 hover:bg-slate-200 dark:hover:bg-neutral-700 text-slate-700 dark:text-neutral-300 font-medium text-xs rounded-xl cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs rounded-xl shadow-md cursor-pointer flex items-center gap-1"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>Save Template</span>
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    </div>
  );
};
