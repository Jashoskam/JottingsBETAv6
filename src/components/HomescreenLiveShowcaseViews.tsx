import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowUpRight,
  BookOpen,
  Check,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  Code2,
  Copy,
  Download,
  Edit3,
  Eye,
  FileCode2,
  FilePlus2,
  FileText,
  Folder,
  FolderOpen,
  HardDrive,
  Layers,
  Lightbulb,
  Play,
  Plus,
  Printer,
  RefreshCw,
  Search,
  Send,
  Sigma,
  Sparkles,
  Square,
  Star,
  Table2,
  Tag,
  Terminal,
  Trash2,
  X,
} from 'lucide-react';
import { LatexObject } from './LatexObject';
import { useAppTheme } from '../context/ThemeContext';
import type { CodeLanguage, JotDocument } from '../types';

export interface DemoChecklistItem {
  id: string;
  text: string;
  checked: boolean;
}

export interface DemoNoteBlock {
  id: string;
  type: 'heading' | 'paragraph' | 'latex' | 'callout' | 'code' | 'table' | 'checklist';
  level?: 1 | 2 | 3;
  title?: string;
  language?: string;
  output?: string;
  content: string;
  tableHeaders?: string[];
  tableRows?: string[][];
  items?: DemoChecklistItem[];
}

export interface DemoNote {
  id: string;
  filename: string;
  title: string;
  subtitle?: string;
  author?: string;
  folder: 'jottings' | 'src';
  starred?: boolean;
  tags: string[];
  blocks: DemoNoteBlock[];
}

export const INITIAL_DEMO_NOTES: DemoNote[] = [
  {
    id: 'rlc-step',
    filename: 'RLC Step Response.md',
    title: 'RLC Step Response & Damping Analysis',
    subtitle: 'Second-order transient modeling, spectral stability bounds, and empirical bench verification.',
    author: 'UNISON Systems Lab',
    folder: 'jottings',
    starred: true,
    tags: ['control-systems', 'laplace', 'python', 'physics'],
    blocks: [
      {
        id: 'b-h1',
        type: 'heading',
        level: 2,
        content: '1. Frequency-Domain Transfer Function',
      },
      {
        id: 'b-p1',
        type: 'paragraph',
        content:
          'In a series RLC network driven by an input step voltage V(s), the voltage across the capacitor defines a canonical second-order low-pass filter. Cross-reference [[Maxwell Wave Equations]] for distributed impedance boundaries and [[PID Loop Tuning]] for closed-loop phase margin alignment.',
      },
      {
        id: 'b-tex1',
        type: 'latex',
        content:
          'H(s) = \\frac{V_C(s)}{V_{in}(s)} = \\frac{\\omega_n^2}{s^2 + 2\\zeta\\omega_n s + \\omega_n^2}, \\quad \\omega_n = \\frac{1}{\\sqrt{LC}}',
      },
      {
        id: 'b-callout1',
        type: 'callout',
        title: 'Design Criterion · Butterworth Optimal Damping',
        content:
          'Selecting ζ = 1/√2 ≈ 0.707 produces a maximally flat passband with 4.3% step overshoot. Underdamped regimes (ζ < 0.5) accelerate rise time but introduce oscillatory ringing documented in [[PID Loop Tuning]].',
      },
      {
        id: 'b-h2',
        type: 'heading',
        level: 2,
        content: '2. Empirical Component Benchmarks',
      },
      {
        id: 'b-p2',
        type: 'paragraph',
        content:
          'Bench measurements were captured across three damping configurations at 25 °C using 1% metal-film resistors and polypropylene film capacitors. Compare FFT noise floors against [[FFT Latency Benchmark]].',
      },
      {
        id: 'b-table1',
        type: 'table',
        title: 'Measured Transient Response Matrix',
        content: 'Measured Transient Response Matrix',
        tableHeaders: ['Regime', 'R (Ω)', 'Damping ζ', 'Overshoot (%)', 'Settling (ms)'],
        tableRows: [
          ['Underdamped', '12.0', '0.398', '25.6%', '33.2'],
          ['Butterworth', '21.3', '0.707', '4.3%', '18.6'],
          ['Critically Damped', '30.1', '1.000', '0.0%', '19.4'],
          ['Overdamped', '48.0', '1.592', '0.0%', '41.8'],
        ],
      },
      {
        id: 'b-h3',
        type: 'heading',
        level: 2,
        content: '3. Numerical Verification & Lab Sign-Off',
      },
      {
        id: 'b-code1',
        type: 'code',
        language: 'python',
        content: `import math

def rlc_metrics(R=12.0, L=0.05, C=2.2e-4):
    wn = 1.0 / math.sqrt(L * C)
    zeta = (R / 2.0) * math.sqrt(C / L)
    overshoot = math.exp(-math.pi * zeta / math.sqrt(1 - zeta**2)) * 100
    ts_ms = (4.0 / (zeta * wn)) * 1000
    return wn, zeta, overshoot, ts_ms

wn, z, mp, ts = rlc_metrics()
print(f"wn={wn:.1f} rad/s | zeta={z:.3f} | Mp={mp:.1f}% | Ts={ts:.1f}ms")`,
        output: 'wn=301.5 rad/s | zeta=0.398 | Mp=25.6% | Ts=33.2ms',
      },
      {
        id: 'b-check1',
        type: 'checklist',
        title: 'Bench Verification Checklist',
        content: 'Bench Verification Checklist',
        items: [
          { id: 'chk-1', text: 'Verify phase margin exceeds 45° across 10 Hz – 50 kHz sweep', checked: true },
          { id: 'chk-2', text: 'Cross-validate damped poles against [[Kalman State Estimator]]', checked: true },
          { id: 'chk-3', text: 'Measure capacitor ESR drift under 60 °C thermal soak', checked: false },
        ],
      },
    ],
  },
  {
    id: 'maxwell-wave',
    filename: 'Maxwell Wave Equations.md',
    title: 'Maxwell Wave Equations',
    subtitle: 'Decoupling Faraday and Ampère-Maxwell curls into hyperbolic wave propagation.',
    author: 'UNISON Physics Vault',
    folder: 'jottings',
    starred: true,
    tags: ['electromagnetism', 'pde', 'physics'],
    blocks: [
      {
        id: 'mw-h1',
        type: 'heading',
        level: 2,
        content: '1. Vacuum Wave Propagation',
      },
      {
        id: 'mw-p1',
        type: 'paragraph',
        content:
          'Taking the curl of Faraday’s law in a source-free medium decouples the electric field into a hyperbolic wave equation. See [[RLC Step Response & Damping Analysis]] for lumped transmission-line analogs and [[FFT Latency Benchmark]] for spectral solvers.',
      },
      {
        id: 'mw-tex1',
        type: 'latex',
        content:
          '\\nabla \\times \\mathbf{E} = -\\frac{\\partial \\mathbf{B}}{\\partial t}, \\quad \\nabla^2 \\mathbf{E} = \\mu_0 \\varepsilon_0 \\frac{\\partial^2 \\mathbf{E}}{\\partial t^2}',
      },
      {
        id: 'mw-callout1',
        type: 'callout',
        title: 'Characteristic Impedance of Free Space',
        content:
          'The ratio of transverse electric to magnetic field magnitudes remains invariant at Z₀ = √(μ₀/ε₀) ≈ 376.73 Ω across all plane-wave frequencies.',
      },
      {
        id: 'mw-table1',
        type: 'table',
        title: 'Electromagnetic Medium Constants',
        content: 'Electromagnetic Medium Constants',
        tableHeaders: ['Medium', 'Relative εr', 'Phase Velocity (m/s)', 'Impedance Z (Ω)'],
        tableRows: [
          ['Vacuum', '1.00', '2.998 × 10⁸', '376.7'],
          ['PTFE Dielectric', '2.10', '2.069 × 10⁸', '260.0'],
          ['FR-4 PCB Core', '4.40', '1.429 × 10⁸', '179.6'],
        ],
      },
      {
        id: 'mw-check1',
        type: 'checklist',
        title: 'Boundary Condition Checks',
        content: 'Boundary Condition Checks',
        items: [
          { id: 'mw-c1', text: 'Confirm tangential E-field continuity at dielectric interface', checked: true },
          { id: 'mw-c2', text: 'Export 2D Poynting flux heatmap to Print-Optimized PDF', checked: false },
        ],
      },
    ],
  },
  {
    id: 'pid-tuning',
    filename: 'PID Loop Tuning.md',
    title: 'PID Loop Tuning',
    subtitle: 'Phase-lead derivative shaping and anti-windup strategies for closed-loop stability.',
    author: 'UNISON Robotics',
    folder: 'jottings',
    starred: false,
    tags: ['control-systems', 'robotics', 'stability'],
    blocks: [
      {
        id: 'pid-h1',
        type: 'heading',
        level: 2,
        content: '1. Closed-Loop Damping Ratio',
      },
      {
        id: 'pid-p1',
        type: 'paragraph',
        content:
          'Derivative gain adds phase lead near crossover frequency while integral action eliminates steady-state offset. Compare damping curves against [[RLC Step Response & Damping Analysis]] and state-feedback gains in [[Kalman State Estimator]].',
      },
      {
        id: 'pid-tex1',
        type: 'latex',
        content:
          'u(t) = K_p e(t) + K_i \\int_0^t e(\\tau)\\,d\\tau + K_d \\frac{de(t)}{dt}',
      },
      {
        id: 'pid-table1',
        type: 'table',
        title: 'Ziegler-Nichols Tuning Gains',
        content: 'Ziegler-Nichols Tuning Gains',
        tableHeaders: ['Controller', 'Kp', 'Ti', 'Td'],
        tableRows: [
          ['P Only', '0.50 Ku', '—', '—'],
          ['PI Loop', '0.45 Ku', '0.83 Tu', '—'],
          ['Classic PID', '0.60 Ku', '0.50 Tu', '0.125 Tu'],
        ],
      },
      {
        id: 'pid-code1',
        type: 'code',
        language: 'python',
        content: `def pid_step(err, prev_err, integral, dt=0.002, kp=1.8, ki=4.2, kd=0.04):
    integral = max(-10.0, min(10.0, integral + err * dt))
    deriv = (err - prev_err) / dt
    return kp * err + ki * integral + kd * deriv, integral`,
        output: 'Control effort u(t)=1.942 N·m | anti-windup clamp active',
      },
    ],
  },
  {
    id: 'kalman-filter',
    filename: 'Kalman State Estimator.md',
    title: 'Kalman State Estimator',
    subtitle: 'Recursive minimum-variance sensor fusion for noisy inertial telemetry.',
    author: 'UNISON Navigation',
    folder: 'jottings',
    starred: false,
    tags: ['estimation', 'linear-algebra', 'bayesian'],
    blocks: [
      {
        id: 'kf-h1',
        type: 'heading',
        level: 2,
        content: '1. Minimum Variance Gain Update',
      },
      {
        id: 'kf-p1',
        type: 'paragraph',
        content:
          'Fuses noisy inertial measurements with dynamic predictions. Feeds clean velocity estimates directly into [[PID Loop Tuning]] and benchmarks matrix updates in [[FFT Latency Benchmark]].',
      },
      {
        id: 'kf-tex1',
        type: 'latex',
        content:
          '\\mathbf{K}_k = \\mathbf{P}_{k|k-1}\\mathbf{H}^T(\\mathbf{H}\\mathbf{P}_{k|k-1}\\mathbf{H}^T + \\mathbf{R})^{-1}',
      },
      {
        id: 'kf-callout1',
        type: 'callout',
        title: 'Joseph Stabilized Covariance Form',
        content:
          'Always compute P_k = (I - KH)P(I - KH)ᵀ + KRKᵀ in floating-point embedded targets to preserve symmetry and positive-definiteness.',
      },
    ],
  },
  {
    id: 'fft-bench',
    filename: 'FFT Latency Benchmark.md',
    title: 'FFT Latency Benchmark',
    subtitle: 'Zero-allocation Radix-2 spectral benchmarks for live hardware telemetry.',
    author: 'UNISON DSP Core',
    folder: 'src',
    starred: false,
    tags: ['dsp', 'benchmarks', 'rust'],
    blocks: [
      {
        id: 'fft-h1',
        type: 'heading',
        level: 2,
        content: '1. Radix-2 Real-Time Spectrum Profile',
      },
      {
        id: 'fft-p1',
        type: 'paragraph',
        content:
          'Evaluates zero-allocation 4096-point FFT sweeps for live Bode plots of [[RLC Step Response & Damping Analysis]] and electromagnetic field slices from [[Maxwell Wave Equations]].',
      },
      {
        id: 'fft-code1',
        type: 'code',
        language: 'typescript',
        content: `const fftMs = 0.42; // 4096-pt SIMD Radix-2
const throughput = (1000 / fftMs).toFixed(0);
console.log(\`Throughput: \${throughput} frames/s | p99 jitter: 0.03ms\`);`,
        output: 'Throughput: 2381 frames/s | p99 jitter: 0.03ms',
      },
      {
        id: 'fft-table1',
        type: 'table',
        title: 'SIMD Window Latency Comparison',
        content: 'SIMD Window Latency Comparison',
        tableHeaders: ['FFT Size', 'Mean (ms)', 'p99 (ms)', 'Memory (KB)'],
        tableRows: [
          ['1024-pt', '0.11', '0.13', '16'],
          ['4096-pt', '0.42', '0.45', '64'],
          ['16384-pt', '1.89', '2.04', '256'],
        ],
      },
    ],
  },
];

const VALID_CODE_LANGUAGES: readonly CodeLanguage[] = [
  'python',
  'cpp',
  'verilog',
  'rust',
  'cuda',
  'javascript',
  'c',
  'go',
  'text',
];

function toCodeLanguage(lang?: string): CodeLanguage {
  if (!lang) return 'python';
  if (lang === 'typescript' || lang === 'ts' || lang === 'js') return 'javascript';
  return (VALID_CODE_LANGUAGES as readonly string[]).includes(lang)
    ? (lang as CodeLanguage)
    : 'text';
}

export function demoNotesToJotDocuments(notes: DemoNote[]): JotDocument[] {
  const now = new Date().toISOString();
  return notes.map((note) => ({
    id: note.id,
    title: note.title,
    author: note.author || 'UNISON Demo',
    createdAt: now,
    updatedAt: now,
    tags: note.tags,
    blocks: note.blocks.map((b) => ({
      id: b.id,
      type:
        b.type === 'code'
          ? 'code'
          : b.type === 'latex'
          ? 'latex'
          : b.type === 'heading'
          ? 'heading'
          : b.type === 'callout'
          ? 'callout'
          : 'paragraph',
      content: b.content,
      level: b.level,
      language: b.type === 'code' ? toCodeLanguage(b.language) : undefined,
    })),
  }));
}

interface LiveWorkspaceStageProps {
  notes: DemoNote[];
  activeNoteId: string;
  onSelectNote: (id: string) => void;
  onChangeNotes: React.Dispatch<React.SetStateAction<DemoNote[]>>;
  onOpenPdfExport?: () => void;
}

export const LiveWorkspaceStage: React.FC<LiveWorkspaceStageProps> = ({
  notes,
  activeNoteId,
  onSelectNote,
  onChangeNotes,
  onOpenPdfExport,
}) => {
  const { isLight } = useAppTheme();
  const [searchQuery, setSearchQuery] = useState('');
  const [onlyStarred, setOnlyStarred] = useState(false);
  const [jottingsExpanded, setJottingsExpanded] = useState(true);
  const [srcExpanded, setSrcExpanded] = useState(true);
  const [viewMode, setViewMode] = useState<'edit' | 'read'>('edit');
  const [editingBlockId, setEditingBlockId] = useState<string | null>(null);
  const [runningCodeId, setRunningCodeId] = useState<string | null>(null);
  const [copiedCodeId, setCopiedCodeId] = useState<string | null>(null);
  const [newTagInput, setNewTagInput] = useState('');
  const [addingTag, setAddingTag] = useState(false);
  const [copilotInput, setCopilotInput] = useState('');
  const [bcReady, setBcReady] = useState(false);
  const [syncedNotice, setSyncedNotice] = useState<string | null>(null);
  const bcRef = useRef<BroadcastChannel | null>(null);
  const suppressBroadcastRef = useRef(false);
  const [copilotMessages, setCopilotMessages] = useState<
    Array<{
      id: string;
      role: 'assistant' | 'user';
      text: string;
      insertBlock?: DemoNoteBlock;
      inserted?: boolean;
    }>
  >([
    {
      id: 'welcome-msg',
      role: 'assistant',
      text: 'Connected to your living vault. Click any block to edit in place, toggle checklist items, or insert generated blocks — then switch to Print-Optimized PDF to see every element transform.',
    },
  ]);

  useEffect(() => {
    if (typeof BroadcastChannel !== 'undefined') {
      const bc = new BroadcastChannel('jl-showcase-live-sync');
      bc.onmessage = (ev) => {
        if (ev?.data?.type === 'showcase:sync' && Array.isArray(ev.data.notes)) {
          suppressBroadcastRef.current = true;
          onChangeNotes(ev.data.notes);
          window.setTimeout(() => {
            suppressBroadcastRef.current = false;
          }, 0);
        }
      };
      bcRef.current = bc;
      setBcReady(true);
    }

    return () => {
      setBcReady(false);
      bcRef.current?.close();
      bcRef.current = null;
    };
  }, [onChangeNotes]);

  const activeNote = useMemo(
    () => notes.find((n) => n.id === activeNoteId) || notes[0],
    [notes, activeNoteId]
  );

  const wordCount = useMemo(() => {
    const raw = [
      activeNote.title,
      activeNote.subtitle || '',
      ...activeNote.blocks.map((b) =>
        b.type === 'checklist'
          ? (b.items || []).map((i) => i.text).join(' ')
          : b.type === 'table'
          ? [...(b.tableHeaders || []), ...(b.tableRows || []).flat()].join(' ')
          : b.content
      ),
    ].join(' ');
    return raw.trim().split(/\s+/).filter(Boolean).length;
  }, [activeNote]);

  const filteredNotes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return notes.filter((n) => {
      if (onlyStarred && !n.starred) return false;
      if (!q) return true;
      return (
        n.title.toLowerCase().includes(q) ||
        n.filename.toLowerCase().includes(q) ||
        n.tags.some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [notes, searchQuery, onlyStarred]);

  const updateActiveNote = (updater: (note: DemoNote) => DemoNote) => {
    onChangeNotes((prev) => {
      const next = prev.map((n) => (n.id === activeNote.id ? updater(n) : n));
      if (!suppressBroadcastRef.current) {
        try {
          bcRef.current?.postMessage({ type: 'showcase:sync', notes: next });
        } catch {}
      }
      return next;
    });
  };

  const handleCreateNote = () => {
    const num = notes.length + 1;
    const id = `note-${Date.now()}`;
    const newNote: DemoNote = {
      id,
      filename: `Research Note ${num}.md`,
      title: `Research Note ${num}`,
      subtitle: 'Fresh local-first Markdown canvas ready for KaTeX, tables, code, and PDF export.',
      author: 'UNISON Workspace',
      folder: 'jottings',
      starred: false,
      tags: ['draft', 'markdown'],
      blocks: [
        {
          id: `${id}-h1`,
          type: 'heading',
          level: 2,
          content: '1. Key Observations',
        },
        {
          id: `${id}-p1`,
          type: 'paragraph',
          content:
            'Linked directly to [[RLC Step Response & Damping Analysis]] and [[Maxwell Wave Equations]]. Click any block to edit live.',
        },
        {
          id: `${id}-tex1`,
          type: 'latex',
          content: '\\int_0^\\infty e^{-st} f(t)\\,dt = F(s)',
        },
      ],
    };
    onChangeNotes((prev) => [newNote, ...prev]);
    onSelectNote(id);
    setViewMode('edit');
    setEditingBlockId(null);
  };

  const handleAddTag = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = newTagInput.trim().toLowerCase().replace(/\s+/g, '-');
    if (!cleaned) {
      setAddingTag(false);
      return;
    }
    if (!activeNote.tags.includes(cleaned)) {
      updateActiveNote((n) => ({ ...n, tags: [...n.tags, cleaned] }));
    }
    setNewTagInput('');
    setAddingTag(false);
  };

  const handleRemoveTag = (tag: string) => {
    updateActiveNote((n) => ({ ...n, tags: n.tags.filter((t) => t !== tag) }));
  };

  const handleAddBlock = (type: DemoNoteBlock['type']) => {
    const id = `blk-${Date.now()}`;
    const newBlock: DemoNoteBlock =
      type === 'heading'
        ? { id, type: 'heading', level: 2, content: '4. Additional Experimental Notes' }
        : type === 'latex'
        ? { id, type: 'latex', content: '\\mathcal{L}\\{f(t)\\} = \\int_0^\\infty e^{-st} f(t)\\,dt' }
        : type === 'callout'
        ? {
            id,
            type: 'callout',
            title: 'Engineering Note',
            content: 'Every block stays in open Markdown and transforms automatically in Print-Optimized PDF.',
          }
        : type === 'code'
        ? {
            id,
            type: 'code',
            language: 'python',
            content: 'def settling_time(zeta=0.707, wn=301.5):\n    return (4.0 / (zeta * wn)) * 1000\nprint(f"Settling time = {settling_time():.2f} ms")',
            output: 'Settling time = 18.76 ms',
          }
        : type === 'table'
        ? {
            id,
            type: 'table',
            title: 'Quick Parameter Comparison',
            content: 'Quick Parameter Comparison',
            tableHeaders: ['Trial', 'Gain Kp', 'Phase Margin', 'Status'],
            tableRows: [
              ['Run A', '1.40', '52.4°', 'Pass'],
              ['Run B', '2.10', '46.1°', 'Pass'],
            ],
          }
        : type === 'checklist'
        ? {
            id,
            type: 'checklist',
            title: 'Review Milestones',
            content: 'Review Milestones',
            items: [
              { id: `${id}-i1`, text: 'Verify equation numbering in PDF Preview', checked: true },
              { id: `${id}-i2`, text: 'Attach updated bench plot before publication', checked: false },
            ],
          }
        : {
            id,
            type: 'paragraph',
            content: 'New living paragraph block. Reference [[PID Loop Tuning]] or click to customize.',
          };
    updateActiveNote((n) => ({ ...n, blocks: [...n.blocks, newBlock] }));
    if (type !== 'table' && type !== 'checklist') {
      setEditingBlockId(id);
    }
  };

  const handleUpdateBlock = (blockId: string, patch: Partial<DemoNoteBlock>) => {
    updateActiveNote((n) => ({
      ...n,
      blocks: n.blocks.map((b) => (b.id === blockId ? { ...b, ...patch } : b)),
    }));
  };

  const handleToggleChecklistItem = (blockId: string, itemId: string) => {
    updateActiveNote((n) => ({
      ...n,
      blocks: n.blocks.map((b) =>
        b.id === blockId && b.items
          ? {
              ...b,
              items: b.items.map((it) => (it.id === itemId ? { ...it, checked: !it.checked } : it)),
            }
          : b
      ),
    }));
  };

  const handleUpdateTableCell = (blockId: string, rowIdx: number, colIdx: number, value: string) => {
    updateActiveNote((n) => ({
      ...n,
      blocks: n.blocks.map((b) => {
        if (b.id !== blockId || !b.tableRows) return b;
        const nextRows = b.tableRows.map((row, r) =>
          r === rowIdx ? row.map((cell, c) => (c === colIdx ? value : cell)) : row
        );
        return { ...b, tableRows: nextRows };
      }),
    }));
  };

  const handleDeleteBlock = (blockId: string) => {
    if (activeNote.blocks.length <= 1) return;
    if (editingBlockId === blockId) setEditingBlockId(null);
    updateActiveNote((n) => ({
      ...n,
      blocks: n.blocks.filter((b) => b.id !== blockId),
    }));
  };

  const handleRunCodeBlock = async (block: DemoNoteBlock) => {
    setRunningCodeId(block.id);
    try {
      const res = await fetch('/api/showcase/execute', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code: block.content,
          language: block.language || 'python',
        }),
      });
      const json: any = await res.json().catch(() => ({}));
      const out = String(json?.stdout || '').trim();
      const err = String(json?.stderr || '').trim();
      const timing = json?.executionTime ? ` (${json.executionTime})` : '';
      const combined = out || err || (res.ok ? `Exit ${json?.exitCode ?? 0}` : `HTTP ${res.status}`);
      handleUpdateBlock(block.id, {
        output: `${combined}${timing}`,
      });
    } catch (err: any) {
      handleUpdateBlock(block.id, {
        output: `Execution request failed: ${err?.message || 'network error'}`,
      });
    } finally {
      setRunningCodeId(null);
    }
  };

  const handleBroadcastNoteSync = () => {
    try {
      bcRef.current?.postMessage({ type: 'showcase:sync', notes });
      setSyncedNotice('Synced across tabs');
      window.setTimeout(() => setSyncedNotice(null), 1800);
    } catch {
      setSyncedNotice('Local Sync Ready');
    }
  };

  const handleCopyCodeBlock = (block: DemoNoteBlock) => {
    navigator.clipboard?.writeText(block.content).catch(() => {});
    setCopiedCodeId(block.id);
    window.setTimeout(() => setCopiedCodeId(null), 1500);
  };

  const triggerCopilotAction = (promptText: string, mode: 'synthesis' | 'code' | 'summary' | 'custom') => {
    const userMsg = {
      id: `u-${Date.now()}`,
      role: 'user' as const,
      text: promptText,
    };

    let replyText = '';
    let insertBlock: DemoNoteBlock | undefined;

    if (mode === 'synthesis') {
      replyText = `Synthesized connections across "${activeNote.title}" and ${notes.length - 1} other notes. Found shared poles between [[RLC Step Response & Damping Analysis]] and [[PID Loop Tuning]].`;
      insertBlock = {
        id: `ai-syn-${Date.now()}`,
        type: 'callout',
        title: 'Workspace Synthesis',
        content: `Cross-note finding (${activeNote.title}): Shares second-order transient poles with [[RLC Step Response & Damping Analysis]] and closed-loop phase margin constraints with [[PID Loop Tuning]].`,
      };
    } else if (mode === 'code') {
      replyText = `Generated a runnable Python damping verification script tailored to "${activeNote.title}".`;
      insertBlock = {
        id: `ai-code-${Date.now()}`,
        type: 'code',
        language: 'python',
        content: `# Damped natural frequency verification\nimport math\nwn, zeta = 301.5, 0.398\nwd = wn * math.sqrt(1 - zeta**2)\nprint(f"Damped freq wd = {wd:.2f} rad/s")`,
        output: 'Damped freq wd = 276.62 rad/s',
      };
    } else if (mode === 'summary') {
      replyText = `Summary of "${activeNote.title}": ${activeNote.blocks.length} living blocks (~${wordCount} words) tagged [${activeNote.tags.join(', ')}] ready for Print-Optimized PDF export.`;
      insertBlock = {
        id: `ai-sum-${Date.now()}`,
        type: 'paragraph',
        content: `Executive Summary: ${activeNote.title} combines analytical Laplace derivations, benchmark tables, and verified code linked to [[Maxwell Wave Equations]] and [[FFT Latency Benchmark]].`,
      };
    } else {
      replyText = `Analyzed "${promptText}" in context of "${activeNote.title}". Ready to append a structured callout directly into your canvas.`;
      insertBlock = {
        id: `ai-cus-${Date.now()}`,
        type: 'callout',
        title: 'Copilot Insight',
        content: `${promptText} — cross-checked against "${activeNote.title}" and linked to [[Kalman State Estimator]].`,
      };
    }

    setCopilotMessages((prev) => [
      ...prev,
      userMsg,
      {
        id: `a-${Date.now() + 1}`,
        role: 'assistant',
        text: replyText,
        insertBlock,
        inserted: false,
      },
    ]);
  };

  const handleCopilotSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const q = copilotInput.trim();
    if (!q) return;
    setCopilotInput('');
    triggerCopilotAction(q, 'custom');
  };

  const handleInsertCopilotBlock = (msgId: string, block: DemoNoteBlock) => {
    updateActiveNote((n) => ({ ...n, blocks: [...n.blocks, { ...block, id: `ins-${Date.now()}` }] }));
    setCopilotMessages((prev) =>
      prev.map((m) => (m.id === msgId ? { ...m, inserted: true } : m))
    );
  };

  const handleJumpWikilink = (targetTitle: string) => {
    const cleanTarget = targetTitle.trim().toLowerCase();
    const match = notes.find(
      (n) =>
        n.title.toLowerCase() === cleanTarget ||
        n.title.toLowerCase().includes(cleanTarget) ||
        cleanTarget.includes(n.title.toLowerCase())
    );
    if (match) {
      onSelectNote(match.id);
      setEditingBlockId(null);
    }
  };

  const renderParagraphWithWikilinks = (text: string) => {
    const parts = text.split(/(\[\[[^\]]+\]\])/g);
    return parts.map((part, idx) => {
      const m = part.match(/^\[\[([^\]]+)\]\]$/);
      if (m) {
        const target = m[1];
        return (
          <button
            key={idx}
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              handleJumpWikilink(target);
            }}
            className="inline-flex items-center gap-1 px-2 py-0.5 mx-0.5 rounded-md bg-indigo-50 dark:bg-indigo-500/20 hover:bg-indigo-100 dark:hover:bg-indigo-500/30 border border-indigo-200/90 dark:border-indigo-400/35 text-indigo-700 dark:text-indigo-200 text-[12px] font-medium align-baseline transition-colors cursor-pointer"
            title={`Jump to ${target}`}
          >
            <FileText className="w-3 h-3 shrink-0 opacity-80" />
            <span>{target}</span>
          </button>
        );
      }
      return <React.Fragment key={idx}>{part}</React.Fragment>;
    });
  };

  const jottingNotes = filteredNotes.filter((n) => n.folder === 'jottings');
  const srcNotes = filteredNotes.filter((n) => n.folder === 'src');

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 lg:h-[680px] lg:overflow-hidden bg-slate-50/80 dark:bg-[#070a12] text-slate-900 dark:text-slate-100">
      {/* LEFT PANE: Refined Markdown Vault Explorer */}
      <aside className="lg:col-span-3 border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#0a0c13] flex flex-col min-h-0 lg:h-full max-h-[340px] lg:max-h-none overflow-hidden">
        <div className="p-3.5 border-b border-slate-200/80 dark:border-white/[0.08] space-y-2.5 shrink-0">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-white">
              <div className="w-6 h-6 rounded-lg bg-slate-100 dark:bg-white/[0.07] border border-slate-200 dark:border-white/[0.1] flex items-center justify-center">
                <Layers className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
              </div>
              <span>My Workspace</span>
            </div>
            <button
              type="button"
              onClick={handleCreateNote}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-950 hover:bg-slate-800 dark:hover:bg-slate-100 text-[11px] font-semibold cursor-pointer transition-colors"
              data-keep-light-btn="true"
              title="Create a new live Markdown note"
            >
              <FilePlus2 className="w-3 h-3" />
              <span>New</span>
            </button>
          </div>

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter notes or tags..."
              className="w-full pl-8 pr-2.5 py-1.5 rounded-lg text-xs bg-slate-50 dark:bg-[#111521] border border-slate-200 dark:border-white/[0.08] text-slate-800 dark:text-slate-200 placeholder:text-slate-400 focus:outline-none focus:border-sky-500"
            />
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setOnlyStarred((v) => !v)}
              className={`flex-1 inline-flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-[11px] font-medium border transition-colors cursor-pointer ${
                onlyStarred
                  ? 'bg-amber-50 dark:bg-amber-500/15 border-amber-300 dark:border-amber-400/35 text-amber-700 dark:text-amber-300'
                  : 'bg-slate-50 dark:bg-white/[0.03] border-slate-200 dark:border-white/[0.08] text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Star className="w-3 h-3" />
              <span>Starred</span>
            </button>
            <div className="flex-1 inline-flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-[11px] font-medium border border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-white/[0.03] text-slate-600 dark:text-slate-300 tabular-nums">
              <HardDrive className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
              <span>{notes.length} Local .md</span>
            </div>
          </div>
        </div>

        <div className="p-3 flex-1 min-h-0 overflow-y-auto space-y-3 text-xs">
          {/* jottings folder */}
          <div>
            <button
              type="button"
              onClick={() => setJottingsExpanded((v) => !v)}
              className="w-full flex items-center gap-1.5 px-2 py-1 rounded-md text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-white/[0.04] font-medium cursor-pointer"
            >
              {jottingsExpanded ? (
                <ChevronDown className="w-3.5 h-3.5" />
              ) : (
                <ChevronRight className="w-3.5 h-3.5" />
              )}
              {jottingsExpanded ? (
                <FolderOpen className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
              ) : (
                <Folder className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
              )}
              <span>jottings</span>
              <span className="ml-auto text-[10px] text-slate-400 tabular-nums">{jottingNotes.length}</span>
            </button>

            {jottingsExpanded && (
              <div className="mt-1 pl-2.5 space-y-1">
                {jottingNotes.map((note) => {
                  const isActive = note.id === activeNote.id;
                  return (
                    <button
                      key={note.id}
                      type="button"
                      onClick={() => {
                        onSelectNote(note.id);
                        setEditingBlockId(null);
                      }}
                      className={`w-full flex items-center gap-2 px-2.5 py-2 rounded-xl text-left transition-all cursor-pointer ${
                        isActive
                          ? 'bg-slate-900 dark:bg-indigo-500/20 text-white border border-slate-900 dark:border-indigo-400/40 font-semibold shadow-xs'
                          : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.04] border border-transparent'
                      }`}
                    >
                      <FileText
                        className={`w-3.5 h-3.5 shrink-0 ${
                          isActive ? 'text-sky-300' : 'text-indigo-600 dark:text-indigo-400'
                        }`}
                      />
                      <span className="truncate flex-1">{note.title}</span>
                      {note.starred && (
                        <Star
                          className={`w-3 h-3 shrink-0 ${
                            isActive ? 'text-amber-300 fill-amber-300' : 'text-amber-400 fill-amber-400'
                          }`}
                        />
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* src folder */}
          <div>
            <button
              type="button"
              onClick={() => setSrcExpanded((v) => !v)}
              className="w-full flex items-center gap-1.5 px-2 py-1 rounded-md text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-white/[0.04] font-medium cursor-pointer"
            >
              {srcExpanded ? (
                <ChevronDown className="w-3.5 h-3.5" />
              ) : (
                <ChevronRight className="w-3.5 h-3.5" />
              )}
              <Folder className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>src</span>
              <span className="ml-auto text-[10px] text-slate-400 tabular-nums">{srcNotes.length}</span>
            </button>

            {srcExpanded && (
              <div className="mt-1 pl-2.5 space-y-1">
                {srcNotes.map((note) => {
                  const isActive = note.id === activeNote.id;
                  return (
                    <button
                      key={note.id}
                      type="button"
                      onClick={() => {
                        onSelectNote(note.id);
                        setEditingBlockId(null);
                      }}
                      className={`w-full flex items-center gap-2 px-2.5 py-2 rounded-xl text-left transition-all cursor-pointer ${
                        isActive
                          ? 'bg-slate-900 dark:bg-indigo-500/20 text-white border border-slate-900 dark:border-indigo-400/40 font-semibold shadow-xs'
                          : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.04] border border-transparent'
                      }`}
                    >
                      <FileCode2
                        className={`w-3.5 h-3.5 shrink-0 ${
                          isActive ? 'text-emerald-300' : 'text-emerald-600 dark:text-emerald-400'
                        }`}
                      />
                      <span className="truncate flex-1">{note.title}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Active Document Outline */}
          <div className="pt-3 border-t border-slate-200/80 dark:border-white/[0.08] space-y-2">
            <div className="px-2 text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
              Document Outline
            </div>
            <div className="space-y-1">
              {activeNote.blocks
                .filter((b) => b.type === 'heading')
                .map((h) => (
                  <div
                    key={h.id}
                    className="px-2 py-1 text-[11px] text-slate-600 dark:text-slate-400 truncate"
                  >
                    {h.content}
                  </div>
                ))}
            </div>
            <div className="px-2 pt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
              <span>{activeNote.blocks.length} blocks</span>
              <span aria-hidden="true">·</span>
              <span>{wordCount} words</span>
            </div>
          </div>
        </div>
      </aside>

      {/* CENTER PANE: Elevated Living Document Canvas */}
      <div className="lg:col-span-6 flex flex-col min-h-0 h-[560px] lg:h-full overflow-hidden bg-slate-50/75 dark:bg-[#060911]">
        {/* Crisp Editor Toolbar */}
        <div
          data-topbar="true"
          data-slate-copy-ignore="true"
          className="px-4 py-2.5 border-b border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#0b0e17] flex flex-wrap items-center justify-between gap-2 shrink-0"
        >
          <div className="flex items-center gap-2 min-w-0">
            <BookOpen className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400 shrink-0" />
            <span className="text-xs font-mono font-medium text-slate-800 dark:text-slate-200 truncate">
              {activeNote.folder}/{activeNote.filename}
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleBroadcastNoteSync}
              title="Broadcast live Markdown edits to open showcase tabs"
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[11px] font-medium transition-colors cursor-pointer ${
                bcReady
                  ? 'border-emerald-500/30 bg-emerald-50 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-500/20'
                  : 'border-slate-200 dark:border-white/[0.1] bg-slate-50 dark:bg-white/[0.04] text-slate-600 dark:text-slate-300'
              }`}
            >
              <span className={`w-1.5 h-1.5 rounded-full ${bcReady ? 'bg-emerald-500' : 'bg-amber-400'}`} />
              <span>{syncedNotice || 'Live Tab Sync'}</span>
            </button>

            <div className="inline-flex rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-100 dark:bg-[#090b12] p-0.5 text-[11px]">
              <button
                type="button"
                onClick={() => setViewMode('edit')}
                data-keep-light-btn={viewMode === 'edit' ? 'true' : undefined}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md font-semibold transition-colors cursor-pointer ${
                  viewMode === 'edit'
                    ? 'bg-slate-900 dark:bg-indigo-600 text-white'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Edit3 className="w-3 h-3" />
                <span>Edit</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setViewMode('read');
                  setEditingBlockId(null);
                }}
                data-keep-light-btn={viewMode === 'read' ? 'true' : undefined}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md font-semibold transition-colors cursor-pointer ${
                  viewMode === 'read'
                    ? 'bg-slate-900 dark:bg-indigo-600 text-white'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Eye className="w-3 h-3" />
                <span>Read</span>
              </button>
            </div>

            {onOpenPdfExport && (
              <button
                type="button"
                onClick={onOpenPdfExport}
                data-keep-light-btn="true"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-[11px] font-semibold cursor-pointer transition-colors"
              >
                <Printer className="w-3 h-3" />
                <span>Print Preview</span>
              </button>
            )}
          </div>
        </div>

        {/* Scrollable Document Surface */}
        <div className="p-5 sm:p-7 flex-1 min-h-0 overflow-y-auto space-y-5">
          {/* Editorial Document Masthead Card */}
          <div className="rounded-2xl bg-white dark:bg-[#0d111b] border border-slate-200 dark:border-white/[0.09] overflow-hidden shadow-xs">
            {/* Subtle Architectural Top Accent Ribbon */}
            <div
              className="h-1.5 w-full"
              style={{
                background: isLight
                  ? 'linear-gradient(90deg, #0ea5e9 0%, #6366f1 55%, #0f172a 100%)'
                  : 'linear-gradient(90deg, #38bdf8 0%, #818cf8 55%, #c084fc 100%)',
              }}
            />

            <div className="p-5 sm:p-6 space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                <div className="flex items-center gap-2">
                  <span className="font-medium text-slate-700 dark:text-slate-300">
                    {activeNote.author || 'UNISON Workspace'}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">{Math.max(1, Math.ceil(wordCount / 160))} min read</span>
                </div>
                <span className="text-[11px] text-sky-700 dark:text-sky-300 font-medium">
                  {viewMode === 'edit' ? 'Click any block below to edit in place' : 'Reading view'}
                </span>
              </div>

              {viewMode === 'edit' ? (
                <input
                  type="text"
                  aria-label="Document title"
                  value={activeNote.title}
                  onChange={(e) =>
                    updateActiveNote((n) => ({
                      ...n,
                      title: e.target.value,
                      filename: `${e.target.value || 'Untitled'}.md`,
                    }))
                  }
                  className="w-full bg-transparent text-2xl sm:text-[28px] font-bold tracking-tight text-slate-950 dark:text-white leading-tight focus:outline-none"
                />
              ) : (
                <h3 className="text-2xl sm:text-[28px] font-bold tracking-tight text-slate-950 dark:text-white leading-tight">
                  {activeNote.title}
                </h3>
              )}

              {activeNote.subtitle && (
                <p className="text-xs sm:text-[13.5px] text-slate-600 dark:text-slate-400 leading-relaxed">
                  {activeNote.subtitle}
                </p>
              )}

              {/* YAML Frontmatter Properties */}
              <div className="pt-3 border-t border-slate-100 dark:border-white/[0.07] flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 dark:text-slate-400 mr-1">
                    <Tag className="w-3 h-3 text-sky-600 dark:text-sky-400" />
                    <span>Tags:</span>
                  </span>
                  {activeNote.tags.map((tag) => (
                    <span
                      key={tag}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium bg-slate-100 dark:bg-white/[0.06] text-slate-700 dark:text-slate-200 border border-slate-200/80 dark:border-white/[0.09]"
                    >
                      <span>#{tag}</span>
                      {viewMode === 'edit' && (
                        <button
                          type="button"
                          onClick={() => handleRemoveTag(tag)}
                          aria-label={`Remove ${tag}`}
                          className="text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                        >
                          <X className="w-2.5 h-2.5" />
                        </button>
                      )}
                    </span>
                  ))}

                  {viewMode === 'edit' &&
                    (addingTag ? (
                      <form onSubmit={handleAddTag} className="inline-flex items-center">
                        <input
                          type="text"
                          autoFocus
                          value={newTagInput}
                          onChange={(e) => setNewTagInput(e.target.value)}
                          onBlur={handleAddTag}
                          placeholder="new-tag"
                          className="w-24 px-2 py-0.5 rounded-md text-[11px] bg-slate-50 dark:bg-neutral-900 border border-sky-400 text-slate-800 dark:text-white focus:outline-none"
                        />
                      </form>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setAddingTag(true)}
                        className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-md text-[11px] font-medium text-slate-500 dark:text-slate-400 hover:text-sky-700 dark:hover:text-sky-300 border border-dashed border-slate-300 dark:border-white/[0.15] cursor-pointer"
                      >
                        <Plus className="w-3 h-3" />
                        <span>tag</span>
                      </button>
                    ))}
                </div>
                <span className="text-[10px] font-mono text-slate-400 dark:text-slate-500">
                  YAML Frontmatter
                </span>
              </div>
            </div>
          </div>

          {/* Clean, Click-to-Edit Living Document Body */}
          <div className="rounded-2xl bg-white dark:bg-[#0d111b] border border-slate-200 dark:border-white/[0.09] p-5 sm:p-6 space-y-5 shadow-xs">
            {activeNote.blocks.map((block) => {
              const isEditing = viewMode === 'edit' && editingBlockId === block.id;

              return (
                <div
                  key={block.id}
                  onClick={() => {
                    if (viewMode === 'edit' && block.type !== 'table' && block.type !== 'checklist') {
                      setEditingBlockId(block.id);
                    }
                  }}
                  className={`group relative rounded-xl transition-all ${
                    isEditing
                      ? 'ring-1 ring-sky-400/70 bg-sky-50/35 dark:bg-sky-500/[0.05] p-3 -mx-3'
                      : viewMode === 'edit'
                      ? 'hover:bg-slate-50/90 dark:hover:bg-white/[0.025] px-2.5 py-1.5 -mx-2.5'
                      : ''
                  }`}
                >
                  {/* Hover Action Controls */}
                  {viewMode === 'edit' && (
                    <div className="opacity-0 group-hover:opacity-100 absolute top-1.5 right-1.5 z-10 flex items-center gap-1 transition-opacity">
                      {isEditing && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setEditingBlockId(null);
                          }}
                          className="px-2 py-0.5 rounded-md bg-slate-900 dark:bg-white text-white dark:text-slate-950 text-[10px] font-semibold cursor-pointer"
                        >
                          Done
                        </button>
                      )}
                      {activeNote.blocks.length > 1 && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDeleteBlock(block.id);
                          }}
                          aria-label="Delete block"
                          className="p-1 rounded-md text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  )}

                  {/* HEADING BLOCK */}
                  {block.type === 'heading' && (
                    <div className="space-y-1">
                      {isEditing ? (
                        <div className="space-y-2 pr-14">
                          <div className="inline-flex items-center gap-1 rounded-md bg-slate-100 dark:bg-neutral-900 border border-slate-200 dark:border-neutral-800 p-0.5 text-[10px] font-bold">
                            {([1, 2, 3] as const).map((lvl) => (
                              <button
                                key={lvl}
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleUpdateBlock(block.id, { level: lvl });
                                }}
                                data-keep-light-btn={(block.level || 2) === lvl ? 'true' : undefined}
                                className={`px-1.5 py-0.5 rounded cursor-pointer ${
                                  (block.level || 2) === lvl
                                    ? 'bg-slate-900 dark:bg-indigo-600 text-white'
                                    : 'text-slate-500 dark:text-slate-400'
                                }`}
                              >
                                H{lvl}
                              </button>
                            ))}
                          </div>
                          <input
                            type="text"
                            autoFocus
                            value={block.content}
                            onChange={(e) => handleUpdateBlock(block.id, { content: e.target.value })}
                            className={`w-full bg-transparent font-bold text-slate-950 dark:text-white focus:outline-none ${
                              block.level === 1 ? 'text-xl' : block.level === 3 ? 'text-base' : 'text-lg'
                            }`}
                          />
                        </div>
                      ) : (
                        <h4
                          className={`font-bold tracking-tight text-slate-950 dark:text-white pt-1 border-b border-slate-100 dark:border-white/[0.06] pb-1.5 ${
                            block.level === 1 ? 'text-xl' : block.level === 3 ? 'text-base' : 'text-[17px]'
                          }`}
                        >
                          {block.content}
                        </h4>
                      )}
                    </div>
                  )}

                  {/* PARAGRAPH WITH WIKILINKS */}
                  {block.type === 'paragraph' && (
                    <div>
                      {isEditing ? (
                        <textarea
                          rows={3}
                          autoFocus
                          aria-label="Edit paragraph Markdown"
                          value={block.content}
                          onChange={(e) => handleUpdateBlock(block.id, { content: e.target.value })}
                          className="w-full rounded-lg bg-white dark:bg-[#090c14] border border-slate-200 dark:border-white/[0.1] px-3 py-2 text-xs sm:text-[13px] font-mono text-slate-800 dark:text-slate-200 focus:outline-none focus:border-sky-500 resize-none leading-relaxed"
                        />
                      ) : (
                        <p className="text-[13.5px] sm:text-[14px] text-slate-700 dark:text-slate-300 leading-[1.72]">
                          {renderParagraphWithWikilinks(block.content)}
                        </p>
                      )}
                    </div>
                  )}

                  {/* LATEX MATH BLOCK */}
                  {block.type === 'latex' && (
                    <div className="rounded-xl bg-slate-50/90 dark:bg-[#080b13] border border-slate-200/80 dark:border-white/[0.08] px-4 py-4 flex flex-col items-center gap-2.5">
                      <LatexObject
                        math={block.content}
                        displayMode={true}
                        onUpdateFormula={(nextMath) =>
                          handleUpdateBlock(block.id, { content: nextMath })
                        }
                      />
                      {isEditing && (
                        <input
                          type="text"
                          autoFocus
                          aria-label="Edit LaTeX source"
                          value={block.content}
                          onChange={(e) => handleUpdateBlock(block.id, { content: e.target.value })}
                          className="w-full rounded-lg bg-white dark:bg-[#0b0f1a] border border-slate-200 dark:border-white/[0.1] px-3 py-1.5 text-[11px] font-mono text-indigo-700 dark:text-indigo-300 focus:outline-none focus:border-indigo-500"
                        />
                      )}
                    </div>
                  )}

                  {/* CALLOUT BLOCK (Clean hairline editorial card, zero heavy left stripe) */}
                  {block.type === 'callout' && (
                    <div className="rounded-xl border border-sky-200/90 dark:border-sky-400/25 bg-sky-50/60 dark:bg-sky-500/[0.08] p-4 space-y-1.5">
                      <div className="flex items-center gap-1.5 text-[11px] font-semibold text-sky-800 dark:text-sky-300">
                        <Lightbulb className="w-3.5 h-3.5 shrink-0" />
                        <span>{block.title || 'Synthesized Insight'}</span>
                      </div>
                      {isEditing ? (
                        <textarea
                          rows={2}
                          autoFocus
                          value={block.content}
                          onChange={(e) => handleUpdateBlock(block.id, { content: e.target.value })}
                          className="w-full rounded-lg bg-white dark:bg-[#080b13] border border-sky-200 dark:border-white/[0.1] p-2 text-xs text-slate-800 dark:text-slate-200 focus:outline-none resize-none"
                        />
                      ) : (
                        <div className="text-xs sm:text-[13px] text-slate-700 dark:text-slate-200 leading-relaxed">
                          {renderParagraphWithWikilinks(block.content)}
                        </div>
                      )}
                    </div>
                  )}

                  {/* EDITABLE DATA TABLE BLOCK */}
                  {block.type === 'table' && block.tableHeaders && block.tableRows && (
                    <div className="rounded-xl border border-slate-200 dark:border-white/[0.09] overflow-hidden bg-white dark:bg-[#090c14]">
                      <div className="px-3.5 py-2 border-b border-slate-200/80 dark:border-white/[0.07] bg-slate-50 dark:bg-white/[0.03] flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                          <Table2 className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                          <span>{block.title || 'Data Table'}</span>
                        </span>
                        <span className="text-[10px] text-slate-400 dark:text-slate-500">
                          {viewMode === 'edit' ? 'Click any cell to edit' : 'Tabular data'}
                        </span>
                      </div>
                      <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse text-xs tabular-nums">
                          <thead>
                            <tr className="border-b border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-white/[0.02]">
                              {block.tableHeaders.map((hdr, idx) => (
                                <th
                                  key={idx}
                                  className={`px-3 py-2 font-semibold text-slate-700 dark:text-slate-300 ${
                                    idx > 0 ? 'text-right' : 'text-left'
                                  }`}
                                >
                                  {hdr}
                                </th>
                              ))}
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 dark:divide-white/[0.06]">
                            {block.tableRows.map((row, rIdx) => (
                              <tr
                                key={rIdx}
                                className="hover:bg-slate-50/80 dark:hover:bg-white/[0.025] transition-colors"
                              >
                                {row.map((cell, cIdx) => (
                                  <td
                                    key={cIdx}
                                    className={`px-3 py-1.5 ${
                                      cIdx === 0
                                        ? 'font-medium text-slate-900 dark:text-white'
                                        : 'text-right text-slate-600 dark:text-slate-300 font-mono text-[11.5px]'
                                    }`}
                                  >
                                    {viewMode === 'edit' ? (
                                      <input
                                        type="text"
                                        aria-label={`${block.tableHeaders?.[cIdx] || 'Cell'} row ${rIdx + 1}`}
                                        value={cell}
                                        onChange={(e) =>
                                          handleUpdateTableCell(block.id, rIdx, cIdx, e.target.value)
                                        }
                                        className={`w-full bg-transparent focus:outline-none focus:text-sky-700 dark:focus:text-sky-300 ${
                                          cIdx > 0 ? 'text-right' : 'text-left'
                                        }`}
                                      />
                                    ) : (
                                      cell
                                    )}
                                  </td>
                                ))}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}

                  {/* RUNNABLE CODE + STDOUT BLOCK */}
                  {block.type === 'code' && (
                    <div
                      data-keep-dark="true"
                      className="rounded-xl border border-slate-800/90 bg-[#0b0e17] text-slate-100 overflow-hidden shadow-sm"
                    >
                      <div className="px-3.5 py-2 border-b border-white/[0.08] bg-[#101420] flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-[11px] font-mono text-slate-300">
                          <Code2 className="w-3.5 h-3.5 text-emerald-400" />
                          <span>{block.language || 'python'}</span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleCopyCodeBlock(block);
                            }}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white/[0.06] hover:bg-white/[0.12] text-[10px] font-medium text-slate-300 cursor-pointer transition-colors"
                          >
                            {copiedCodeId === block.id ? (
                              <Check className="w-3 h-3 text-emerald-400" />
                            ) : (
                              <Copy className="w-3 h-3" />
                            )}
                            <span>{copiedCodeId === block.id ? 'Copied' : 'Copy'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleRunCodeBlock(block);
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-emerald-600 hover:bg-emerald-500 text-[10px] font-semibold text-white cursor-pointer transition-colors"
                          >
                            <Play className="w-2.5 h-2.5 fill-current" />
                            <span>{runningCodeId === block.id ? 'Running...' : 'Run'}</span>
                          </button>
                        </div>
                      </div>

                      {isEditing ? (
                        <textarea
                          rows={Math.max(4, block.content.split('\n').length)}
                          autoFocus
                          value={block.content}
                          onChange={(e) => handleUpdateBlock(block.id, { content: e.target.value })}
                          className="w-full bg-[#0b0e17] p-3.5 text-xs font-mono text-sky-100 leading-relaxed focus:outline-none resize-none"
                        />
                      ) : (
                        <pre className="p-3.5 text-xs font-mono text-slate-200 leading-relaxed overflow-x-auto">
                          <code>{block.content}</code>
                        </pre>
                      )}

                      {block.output && (
                        <div className="px-3.5 py-2 border-t border-white/[0.08] bg-[#06080f] flex items-center gap-2 text-[11px] font-mono text-emerald-300">
                          <Terminal className="w-3 h-3 shrink-0 text-emerald-400" />
                          <span className="truncate">{block.output}</span>
                        </div>
                      )}
                    </div>
                  )}

                  {/* INTERACTIVE CHECKLIST BLOCK */}
                  {block.type === 'checklist' && block.items && (
                    <div className="rounded-xl border border-slate-200 dark:border-white/[0.09] bg-slate-50/70 dark:bg-[#090c14] p-4 space-y-2.5">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-slate-900 dark:text-white">
                          {block.title || 'Verification Checklist'}
                        </span>
                        <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                          {block.items.filter((i) => i.checked).length} / {block.items.length} done
                        </span>
                      </div>
                      <div className="space-y-1.5">
                        {block.items.map((item) => (
                          <div
                            key={item.id}
                            className="w-full flex items-start gap-2.5 text-left py-1 rounded-lg hover:bg-white/80 dark:hover:bg-white/[0.03] px-1.5 -mx-1.5 transition-colors"
                          >
                            <button
                              type="button"
                              role="checkbox"
                              aria-checked={item.checked}
                              aria-label={`Toggle "${item.text.replace(/\[\[|\]\]/g, '')}"`}
                              onClick={(e) => {
                                e.stopPropagation();
                                handleToggleChecklistItem(block.id, item.id);
                              }}
                              className="shrink-0 mt-0.5 rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 cursor-pointer"
                            >
                              {item.checked ? (
                                <CheckSquare className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                              ) : (
                                <Square className="w-4 h-4 text-slate-400 dark:text-slate-500" />
                              )}
                            </button>
                            <span
                              onClick={(e) => {
                                e.stopPropagation();
                                handleToggleChecklistItem(block.id, item.id);
                              }}
                              className={`flex-1 text-xs sm:text-[13px] leading-relaxed cursor-pointer ${
                                item.checked
                                  ? 'line-through text-slate-400 dark:text-slate-500'
                                  : 'text-slate-700 dark:text-slate-200'
                              }`}
                            >
                              {renderParagraphWithWikilinks(item.text)}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}

            {/* Add Living Block Toolbar */}
            {viewMode === 'edit' && (
              <div className="pt-4 border-t border-slate-100 dark:border-white/[0.07] flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-medium text-slate-400 dark:text-slate-500 mr-1">
                  Insert block:
                </span>
                {(
                  [
                    { type: 'heading', label: 'Heading' },
                    { type: 'paragraph', label: 'Paragraph' },
                    { type: 'latex', label: 'KaTeX' },
                    { type: 'table', label: 'Table' },
                    { type: 'code', label: 'Code' },
                    { type: 'callout', label: 'Callout' },
                    { type: 'checklist', label: 'Checklist' },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.type}
                    type="button"
                    onClick={() => handleAddBlock(item.type)}
                    className="px-2.5 py-1 rounded-lg text-[11px] font-medium border border-slate-200 dark:border-white/[0.1] bg-slate-50 dark:bg-white/[0.04] text-slate-700 dark:text-slate-300 hover:border-sky-400 hover:text-sky-700 dark:hover:text-white transition-colors cursor-pointer"
                  >
                    + {item.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* RIGHT PANE: Interactive Workspace Copilot */}
      <aside className="lg:col-span-3 border-t lg:border-t-0 lg:border-l border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#0a0c13] flex flex-col min-h-0 max-h-[380px] lg:max-h-none lg:h-full overflow-hidden">
        <div className="p-3.5 border-b border-slate-200/80 dark:border-white/[0.08] space-y-3 shrink-0">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <div className="w-6 h-6 rounded-lg bg-indigo-50 dark:bg-indigo-500/15 border border-indigo-200 dark:border-indigo-400/30 flex items-center justify-center text-indigo-600 dark:text-indigo-300">
                <Sparkles className="w-3.5 h-3.5" />
              </div>
              <div>
                <div className="text-xs font-semibold text-slate-900 dark:text-white">
                  Workspace Copilot
                </div>
                <div className="text-[10px] text-slate-500 dark:text-slate-400 tabular-nums">
                  {notes.length} notes indexed
                </div>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => triggerCopilotAction('Run Workspace Synthesis', 'synthesis')}
              className="px-2.5 py-1 rounded-lg text-[10.5px] font-medium bg-slate-50 hover:bg-sky-50 dark:bg-white/[0.05] dark:hover:bg-sky-500/15 border border-slate-200 dark:border-white/[0.08] text-slate-700 dark:text-slate-200 cursor-pointer transition-colors"
            >
              Synthesize
            </button>
            <button
              type="button"
              onClick={() => triggerCopilotAction('Generate Python Verification', 'code')}
              className="px-2.5 py-1 rounded-lg text-[10.5px] font-medium bg-slate-50 hover:bg-sky-50 dark:bg-white/[0.05] dark:hover:bg-sky-500/15 border border-slate-200 dark:border-white/[0.08] text-slate-700 dark:text-slate-200 cursor-pointer transition-colors"
            >
              Code Block
            </button>
            <button
              type="button"
              onClick={() => triggerCopilotAction('Summarize Active Note', 'summary')}
              className="px-2.5 py-1 rounded-lg text-[10.5px] font-medium bg-slate-50 hover:bg-sky-50 dark:bg-white/[0.05] dark:hover:bg-sky-500/15 border border-slate-200 dark:border-white/[0.08] text-slate-700 dark:text-slate-200 cursor-pointer transition-colors"
            >
              Summary
            </button>
          </div>
        </div>

        <div className="p-3.5 flex-1 min-h-0 overflow-y-auto space-y-3">
          {copilotMessages.map((msg) => (
            <div
              key={msg.id}
              className={`rounded-xl p-3 text-xs leading-relaxed border ${
                msg.role === 'user'
                  ? 'bg-sky-50 dark:bg-sky-500/15 border-sky-200 dark:border-sky-400/30 text-slate-800 dark:text-sky-100 ml-3'
                  : 'bg-slate-50 dark:bg-[#111522] border-slate-200/80 dark:border-white/[0.08] text-slate-700 dark:text-slate-200'
              }`}
            >
              <div className="text-[10px] font-semibold uppercase tracking-wider mb-1 text-slate-500 dark:text-slate-400">
                {msg.role === 'user' ? 'You' : 'Copilot'}
              </div>
              <div>{renderParagraphWithWikilinks(msg.text)}</div>
              {msg.insertBlock && (
                <button
                  type="button"
                  disabled={msg.inserted}
                  onClick={() => handleInsertCopilotBlock(msg.id, msg.insertBlock!)}
                  data-keep-light-btn={!msg.inserted ? 'true' : undefined}
                  className={`mt-2.5 w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
                    msg.inserted
                      ? 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30 cursor-default'
                      : 'bg-slate-900 dark:bg-indigo-600 hover:bg-slate-800 dark:hover:bg-indigo-500 text-white'
                  }`}
                >
                  {msg.inserted ? (
                    <>
                      <Check className="w-3 h-3" />
                      <span>Inserted into note</span>
                    </>
                  ) : (
                    <>
                      <Plus className="w-3 h-3" />
                      <span>Insert into document</span>
                    </>
                  )}
                </button>
              )}
            </div>
          ))}
        </div>

        <form
          onSubmit={handleCopilotSubmit}
          className="p-3 border-t border-slate-200/80 dark:border-white/[0.08] flex items-center gap-1.5 shrink-0"
        >
          <input
            type="text"
            value={copilotInput}
            onChange={(e) => setCopilotInput(e.target.value)}
            placeholder="Ask Copilot to draft a block..."
            className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg text-xs bg-slate-50 dark:bg-[#111521] border border-slate-200 dark:border-white/[0.08] text-slate-800 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-sky-500"
          />
          <button
            type="submit"
            aria-label="Send to Copilot"
            data-keep-light-btn="true"
            className="p-1.5 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-950 hover:bg-slate-800 dark:hover:bg-sky-50 cursor-pointer shrink-0 transition-colors"
          >
            <Send className="w-3.5 h-3.5" />
          </button>
        </form>
      </aside>
    </div>
  );
};

/* ============================================================================
   TAB 2: MULTI-PAGE PRINT-OPTIMIZED PDF STUDIO (LIVE ELEMENT TRANSFORMATION)
   ============================================================================ */
interface LivePdfExportStageProps {
  activeNote: DemoNote;
  onBackToWorkspace?: () => void;
}

function renderPrintTextWithCitations(text: string, isPaperLight: boolean) {
  const parts = text.split(/(\[\[[^\]]+\]\])/g);
  return parts.map((part, idx) => {
    const m = part.match(/^\[\[([^\]]+)\]\]$/);
    if (m) {
      return (
        <span
          key={idx}
          className={`inline-flex items-baseline gap-0.5 font-medium underline underline-offset-2 decoration-dotted ${
            isPaperLight
              ? 'text-slate-900 decoration-slate-400'
              : 'text-sky-200 decoration-sky-400/60'
          }`}
        >
          <span>{m[1]}</span>
          <ArrowUpRight className="w-2.5 h-2.5 inline self-center opacity-70" />
        </span>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

export const LivePdfExportStage: React.FC<LivePdfExportStageProps> = ({
  activeNote,
  onBackToWorkspace,
}) => {
  const [pdfTheme, setPdfTheme] = useState<'print-light' | 'dark-canvas'>('print-light');
  const [paperSize, setPaperSize] = useState<'A4' | 'Letter' | 'Legal'>('A4');
  const [orientation, setOrientation] = useState<'Portrait' | 'Landscape'>('Portrait');
  const [smartBreaks, setSmartBreaks] = useState(true);
  const [showHeader, setShowHeader] = useState(true);
  const [showPageNumbers, setShowPageNumbers] = useState(true);
  const [showTags, setShowTags] = useState(true);
  const [exportedToast, setExportedToast] = useState(false);

  const isPaperLight = pdfTheme === 'print-light';

  // Compute sequential equation numbers across the whole document
  const equationIndexMap = useMemo(() => {
    const map = new Map<string, number>();
    let count = 0;
    for (const blk of activeNote.blocks) {
      if (blk.type === 'latex') {
        count += 1;
        map.set(blk.id, count);
      }
    }
    return map;
  }, [activeNote.blocks]);

  // Split blocks cleanly into realistic Page 1 and Page 2 sheets (avoiding orphaned headings when smartBreaks is active)
  const pages = useMemo(() => {
    const all = activeNote.blocks;
    if (all.length <= 4) return [all];

    let splitIdx = Math.ceil(all.length * 0.45);
    if (smartBreaks) {
      // Keep headings attached to the block immediately following them
      if (all[splitIdx - 1]?.type === 'heading') {
        splitIdx -= 1;
      }
      // Prefer breaking right before a major section heading if one is nearby
      const nearbyHeadingIdx = all.findIndex(
        (b, i) => i >= 3 && i <= Math.min(all.length - 2, splitIdx + 2) && b.type === 'heading'
      );
      if (nearbyHeadingIdx !== -1) {
        splitIdx = nearbyHeadingIdx;
      }
    }
    const page1 = all.slice(0, splitIdx);
    const page2 = all.slice(splitIdx);
    return page2.length > 0 ? [page1, page2] : [page1];
  }, [activeNote.blocks, smartBreaks]);

  const transformationLegend = useMemo(() => {
    const types = new Set(activeNote.blocks.map((b) => b.type));
    const items: Array<{ from: string; to: string }> = [
      { from: '[[Wikilinks]]', to: 'Underlined print citations ↗' },
    ];
    if (types.has('latex')) items.push({ from: 'KaTeX Block', to: 'Centered vector eq. (1)' });
    if (types.has('callout')) items.push({ from: 'Callout Card', to: 'Ink-safe editorial box' });
    if (types.has('table')) items.push({ from: 'Editable Table', to: 'Academic booktabs grid' });
    if (types.has('code')) items.push({ from: 'Code + Terminal', to: 'Numbered print listing' });
    if (types.has('checklist')) items.push({ from: 'Live Checklist', to: 'Vector ☑ / ☐ marks' });
    return items;
  }, [activeNote.blocks]);

  const handleDownloadMarkdown = () => {
    const md = [
      '---',
      `title: "${activeNote.title}"`,
      `tags: [${activeNote.tags.join(', ')}]`,
      `paper: ${paperSize} ${orientation}`,
      '---',
      '',
      `# ${activeNote.title}`,
      '',
      ...activeNote.blocks.map((b) => {
        if (b.type === 'heading') return `${'#'.repeat(b.level || 2)} ${b.content}`;
        if (b.type === 'latex') return `$$\n${b.content}\n$$`;
        if (b.type === 'code') return `\`\`\`${b.language || 'python'}\n${b.content}\n\`\`\``;
        if (b.type === 'callout') return `> **${b.title || 'Note'}**: ${b.content}`;
        if (b.type === 'table' && b.tableHeaders && b.tableRows) {
          return [
            `| ${b.tableHeaders.join(' | ')} |`,
            `| ${b.tableHeaders.map(() => '---').join(' | ')} |`,
            ...b.tableRows.map((r) => `| ${r.join(' | ')} |`),
          ].join('\n');
        }
        if (b.type === 'checklist' && b.items) {
          return b.items.map((it) => `- [${it.checked ? 'x' : ' '}] ${it.text}`).join('\n');
        }
        return b.content;
      }),
    ].join('\n\n');

    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = activeNote.filename;
    a.click();
    URL.revokeObjectURL(url);
    setExportedToast(true);
    window.setTimeout(() => setExportedToast(false), 2600);
  };

  const renderPrintBlock = (blk: DemoNoteBlock) => {
    if (blk.type === 'heading') {
      return (
        <h4
          key={blk.id}
          className={`font-bold tracking-tight pt-2 pb-1 border-b ${
            blk.level === 1 ? 'text-base sm:text-lg' : blk.level === 3 ? 'text-xs sm:text-sm' : 'text-sm sm:text-[15px]'
          } ${
            isPaperLight
              ? 'text-slate-950 border-slate-200'
              : 'text-white border-white/[0.12]'
          }`}
        >
          {blk.content}
        </h4>
      );
    }

    if (blk.type === 'paragraph') {
      return (
        <p
          key={blk.id}
          className={`text-[12px] leading-[1.7] ${
            isPaperLight ? 'text-slate-700' : 'text-slate-300'
          }`}
        >
          {renderPrintTextWithCitations(blk.content, isPaperLight)}
        </p>
      );
    }

    if (blk.type === 'latex') {
      const eqNum = equationIndexMap.get(blk.id) || 1;
      return (
        <div
          key={blk.id}
          className={`relative px-4 py-3.5 rounded-lg border flex items-center justify-center ${
            isPaperLight
              ? 'bg-slate-50/70 border-slate-200/90 text-slate-950'
              : 'bg-black/40 border-white/[0.1] text-white'
          }`}
        >
          <div className="overflow-x-auto max-w-full pr-6">
            <LatexObject math={blk.content} displayMode={true} />
          </div>
          <span
            className={`absolute right-3.5 text-[11px] font-mono tabular-nums ${
              isPaperLight ? 'text-slate-500' : 'text-slate-400'
            }`}
          >
            ({eqNum})
          </span>
        </div>
      );
    }

    if (blk.type === 'callout') {
      return (
        <div
          key={blk.id}
          className={`rounded-lg border px-3.5 py-3 space-y-1 ${
            isPaperLight
              ? 'bg-slate-50 border-slate-300 text-slate-800'
              : 'bg-white/[0.04] border-white/[0.14] text-slate-200'
          }`}
        >
          <div
            className={`text-[10px] font-bold uppercase tracking-wider ${
              isPaperLight ? 'text-slate-600' : 'text-sky-300'
            }`}
          >
            {blk.title || 'Editorial Note'}
          </div>
          <p className="text-[11.5px] leading-relaxed">
            {renderPrintTextWithCitations(blk.content, isPaperLight)}
          </p>
        </div>
      );
    }

    if (blk.type === 'table' && blk.tableHeaders && blk.tableRows) {
      return (
        <div key={blk.id} className="space-y-1.5">
          {blk.title && (
            <div
              className={`text-[10.5px] font-semibold ${
                isPaperLight ? 'text-slate-600' : 'text-slate-300'
              }`}
            >
              Table 1 — {blk.title}
            </div>
          )}
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-[11px] tabular-nums">
              <thead>
                <tr
                  className={`border-t-2 border-b ${
                    isPaperLight
                      ? 'border-slate-900 text-slate-950'
                      : 'border-slate-300 text-white'
                  }`}
                >
                  {blk.tableHeaders.map((hdr, idx) => (
                    <th
                      key={idx}
                      className={`py-1.5 px-2 font-semibold ${
                        idx > 0 ? 'text-right' : 'text-left'
                      }`}
                    >
                      {hdr}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody
                className={`border-b-2 ${
                  isPaperLight ? 'border-slate-900' : 'border-slate-300'
                }`}
              >
                {blk.tableRows.map((row, rIdx) => (
                  <tr
                    key={rIdx}
                    className={
                      rIdx > 0
                        ? isPaperLight
                          ? 'border-t border-slate-200/80'
                          : 'border-t border-white/[0.08]'
                        : ''
                    }
                  >
                    {row.map((cell, cIdx) => (
                      <td
                        key={cIdx}
                        className={`py-1.5 px-2 ${
                          cIdx === 0
                            ? isPaperLight
                              ? 'font-medium text-slate-900'
                              : 'font-medium text-slate-100'
                            : isPaperLight
                            ? 'text-right font-mono text-slate-700'
                            : 'text-right font-mono text-slate-300'
                        }`}
                      >
                        {cell}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      );
    }

    if (blk.type === 'code') {
      const lines = blk.content.split('\n');
      return (
        <div
          key={blk.id}
          className={`rounded-lg border overflow-hidden ${
            isPaperLight
              ? 'bg-slate-50 border-slate-300 text-slate-900'
              : 'bg-[#060912] border-white/[0.12] text-slate-100'
          }`}
        >
          <div
            className={`px-3 py-1.5 border-b flex items-center justify-between text-[10px] font-mono ${
              isPaperLight
                ? 'bg-slate-100 border-slate-200 text-slate-600'
                : 'bg-white/[0.04] border-white/[0.08] text-slate-400'
            }`}
          >
            <span>Listing · {blk.language || 'python'}</span>
            <span>Print-Safe Monospace</span>
          </div>
          <div className="p-3 font-mono text-[10.5px] leading-[1.6] overflow-x-auto">
            {lines.map((line, i) => (
              <div key={i} className="flex gap-3">
                <span
                  className={`select-none w-4 text-right tabular-nums shrink-0 ${
                    isPaperLight ? 'text-slate-400' : 'text-slate-600'
                  }`}
                >
                  {i + 1}
                </span>
                <span className="whitespace-pre">{line || ' '}</span>
              </div>
            ))}
          </div>
          {blk.output && (
            <div
              className={`px-3 py-1.5 border-t font-mono text-[10px] ${
                isPaperLight
                  ? 'bg-white border-slate-200 text-slate-700'
                  : 'bg-black/40 border-white/[0.08] text-emerald-300'
              }`}
            >
              <span className="font-semibold mr-1.5">stdout:</span>
              {blk.output}
            </div>
          )}
        </div>
      );
    }

    if (blk.type === 'checklist' && blk.items) {
      return (
        <div key={blk.id} className="space-y-1.5">
          {blk.title && (
            <div
              className={`text-[11px] font-semibold ${
                isPaperLight ? 'text-slate-900' : 'text-white'
              }`}
            >
              {blk.title}
            </div>
          )}
          <div className="space-y-1">
            {blk.items.map((item) => (
              <div
                key={item.id}
                className={`flex items-start gap-2 text-[11.5px] leading-relaxed ${
                  isPaperLight ? 'text-slate-700' : 'text-slate-300'
                }`}
              >
                <span
                  className={`font-mono text-xs leading-tight shrink-0 ${
                    item.checked
                      ? isPaperLight
                        ? 'text-slate-900'
                        : 'text-emerald-300'
                      : isPaperLight
                      ? 'text-slate-400'
                      : 'text-slate-500'
                  }`}
                >
                  {item.checked ? '☑' : '☐'}
                </span>
                <span className={item.checked ? 'opacity-80' : ''}>
                  {renderPrintTextWithCitations(item.text, isPaperLight)}
                </span>
              </div>
            ))}
          </div>
        </div>
      );
    }

    return null;
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 lg:h-[680px] lg:overflow-hidden bg-slate-50 dark:bg-[#070a12]">
      {/* Controls & Element Transformation Legend Column */}
      <div className="lg:col-span-4 border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#0a0d16] p-5 flex flex-col justify-between gap-5 min-h-0 lg:h-full lg:overflow-y-auto">
        <div className="space-y-5">
          <div>
            <div className="text-xs font-semibold uppercase tracking-wider text-sky-700 dark:text-sky-400">
              Print-Optimized PDF Studio
            </div>
            <h4 className="text-base font-bold text-slate-900 dark:text-white mt-1">
              Live Pagination &amp; Transformation
            </h4>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">
              Every block from <span className="font-mono">{activeNote.filename}</span> is live-typeset across {pages.length} {pages.length === 1 ? 'page' : 'pages'}.
            </p>
          </div>

          {/* Paper Theme */}
          <div className="space-y-1.5">
            <label className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">
              Document Polarity
            </label>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  { id: 'print-light', label: 'Print Light' },
                  { id: 'dark-canvas', label: 'Dark Canvas' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setPdfTheme(opt.id)}
                  data-keep-light-btn={pdfTheme === opt.id ? 'true' : undefined}
                  className={`py-2 px-3 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                    pdfTheme === opt.id
                      ? 'bg-slate-900 dark:bg-sky-500 text-white dark:text-slate-950 border-slate-900 dark:border-sky-400'
                      : 'bg-slate-50 dark:bg-white/[0.04] text-slate-700 dark:text-slate-300 border-slate-200 dark:border-white/[0.1]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Paper Size & Orientation */}
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                Paper Format
              </label>
              <div className="flex gap-1">
                {(['A4', 'Letter', 'Legal'] as const).map((sz) => (
                  <button
                    key={sz}
                    type="button"
                    onClick={() => setPaperSize(sz)}
                    data-keep-light-btn={paperSize === sz ? 'true' : undefined}
                    className={`flex-1 py-1.5 rounded-lg text-[11px] font-semibold border cursor-pointer transition-colors ${
                      paperSize === sz
                        ? 'bg-indigo-600 text-white border-indigo-600'
                        : 'bg-slate-50 dark:bg-white/[0.04] text-slate-700 dark:text-slate-300 border-slate-200 dark:border-white/[0.1]'
                    }`}
                  >
                    {sz}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                Orientation
              </label>
              <div className="flex gap-1">
                {(['Portrait', 'Landscape'] as const).map((ori) => (
                  <button
                    key={ori}
                    type="button"
                    onClick={() => setOrientation(ori)}
                    data-keep-light-btn={orientation === ori ? 'true' : undefined}
                    className={`flex-1 py-1.5 rounded-lg text-[11px] font-semibold border cursor-pointer transition-colors ${
                      orientation === ori
                        ? 'bg-indigo-600 text-white border-indigo-600'
                        : 'bg-slate-50 dark:bg-white/[0.04] text-slate-700 dark:text-slate-300 border-slate-200 dark:border-white/[0.1]'
                    }`}
                  >
                    {ori}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Toggle Switches */}
          <div className="space-y-2 pt-1">
            {[
              { label: 'Smart Block-Break Protection', checked: smartBreaks, onChange: setSmartBreaks },
              { label: 'Running Document Header', checked: showHeader, onChange: setShowHeader },
              { label: 'Footer Page Numbers', checked: showPageNumbers, onChange: setShowPageNumbers },
              { label: 'Include YAML Frontmatter Tags', checked: showTags, onChange: setShowTags },
            ].map((item) => (
              <label
                key={item.label}
                className="flex items-center justify-between gap-3 px-3 py-2 rounded-xl bg-slate-50 dark:bg-white/[0.03] border border-slate-200 dark:border-white/[0.08] cursor-pointer"
              >
                <span className="text-xs font-medium text-slate-700 dark:text-slate-200">
                  {item.label}
                </span>
                <input
                  type="checkbox"
                  checked={item.checked}
                  onChange={(e) => item.onChange(e.target.checked)}
                  className="h-4 w-4 accent-sky-600 cursor-pointer"
                />
              </label>
            ))}
          </div>

          {/* Live Element Transformation Reference */}
          <div className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-slate-50/80 dark:bg-white/[0.025] p-3.5 space-y-2">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-800 dark:text-white">
              <Sigma className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
              <span>Active Element Transformations</span>
            </div>
            <div className="space-y-1.5">
              {transformationLegend.map((entry) => (
                <div
                  key={entry.from}
                  className="flex items-center justify-between gap-2 text-[11px]"
                >
                  <span className="font-mono text-slate-500 dark:text-slate-400">{entry.from}</span>
                  <span className="text-slate-800 dark:text-slate-200 font-medium text-right">
                    → {entry.to}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="space-y-2 pt-3 border-t border-slate-200 dark:border-white/[0.08]">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              data-keep-light-btn="true"
              className="flex-1 inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-950 hover:bg-slate-800 dark:hover:bg-sky-50 text-xs font-semibold cursor-pointer transition-colors"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print / Save PDF</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadMarkdown}
              className="inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-white/[0.05] hover:bg-slate-100 dark:hover:bg-white/[0.1] text-slate-700 dark:text-slate-200 text-xs font-semibold cursor-pointer transition-colors"
            >
              {exportedToast ? (
                <Check className="w-3.5 h-3.5 text-emerald-500" />
              ) : (
                <Download className="w-3.5 h-3.5" />
              )}
              <span>{exportedToast ? 'Saved .md' : 'Export .md'}</span>
            </button>
          </div>
          {onBackToWorkspace && (
            <button
              type="button"
              onClick={onBackToWorkspace}
              className="w-full inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/[0.05] cursor-pointer transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Edit document in Living Workspace</span>
            </button>
          )}
        </div>
      </div>

      {/* Multi-Page Live Print Sheets Preview */}
      <div className="lg:col-span-8 p-5 sm:p-8 bg-slate-100/90 dark:bg-[#05070d] flex flex-col items-center gap-6 h-[560px] lg:h-full min-h-0 overflow-y-auto">
        {pages.map((pageBlocks, pageIndex) => (
          <React.Fragment key={pageIndex}>
            {pageIndex > 0 && (
              <div className="w-full max-w-2xl flex items-center gap-3">
                <div className="flex-1 border-t border-dashed border-sky-400/70" />
                <span className="text-[10.5px] font-mono uppercase tracking-wider text-sky-700 dark:text-sky-300">
                  {smartBreaks
                    ? 'Smart Block-Break Guard · Kept section & table intact on Page 2'
                    : 'Page Break · Standard Flow'}
                </span>
                <div className="flex-1 border-t border-dashed border-sky-400/70" />
              </div>
            )}

            <div
              data-keep-dark={!isPaperLight ? 'true' : undefined}
              className={`w-full transition-all duration-300 rounded-xl border shadow-xl p-6 sm:p-8 flex flex-col justify-between ${
                orientation === 'Landscape' ? 'max-w-2xl' : 'max-w-[560px]'
              } ${
                isPaperLight
                  ? 'bg-white border-slate-200 text-slate-900'
                  : 'bg-[#0b0e17] border-white/[0.14] text-slate-100'
              }`}
            >
              <div className="space-y-4">
                {showHeader && (
                  <div
                    className={`flex items-center justify-between text-[10px] font-mono pb-2.5 border-b ${
                      isPaperLight
                        ? 'border-slate-200 text-slate-500'
                        : 'border-white/[0.1] text-slate-400'
                    }`}
                  >
                    <span className="truncate">
                      JottingLabs by UNISON · {activeNote.filename}
                    </span>
                    <span className="shrink-0">
                      {paperSize} · {orientation}
                    </span>
                  </div>
                )}

                {/* Document Masthead on Page 1 */}
                {pageIndex === 0 && (
                  <div
                    className={`pb-3.5 border-b space-y-2 ${
                      isPaperLight ? 'border-slate-200' : 'border-white/[0.1]'
                    }`}
                  >
                    <h3
                      className={`text-xl sm:text-2xl font-bold tracking-tight leading-snug ${
                        isPaperLight ? 'text-slate-950' : 'text-white'
                      }`}
                    >
                      {activeNote.title}
                    </h3>
                    {activeNote.subtitle && (
                      <p
                        className={`text-[12px] leading-relaxed ${
                          isPaperLight ? 'text-slate-600' : 'text-slate-400'
                        }`}
                      >
                        {activeNote.subtitle}
                      </p>
                    )}
                    <div
                      className={`flex flex-wrap items-center gap-x-3 gap-y-1 text-[10.5px] ${
                        isPaperLight ? 'text-slate-500' : 'text-slate-400'
                      }`}
                    >
                      <span>{activeNote.author || 'UNISON Workspace'}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono">{activeNote.folder}/{activeNote.filename}</span>
                      {showTags && activeNote.tags.length > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono">
                            {activeNote.tags.map((t) => `#${t}`).join('  ')}
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                )}

                {/* Render every transformed block on this page */}
                <div className="space-y-4">
                  {pageBlocks.map((blk) => renderPrintBlock(blk))}
                </div>
              </div>

              {showPageNumbers && (
                <div
                  className={`mt-7 pt-3 border-t flex items-center justify-between text-[10px] font-mono tabular-nums ${
                    isPaperLight
                      ? 'border-slate-200 text-slate-500'
                      : 'border-white/[0.1] text-slate-400'
                  }`}
                >
                  <span>Vector KaTeX · 300 DPI Print Ready</span>
                  <span>
                    Page {pageIndex + 1} of {pages.length}
                  </span>
                </div>
              )}
            </div>
          </React.Fragment>
        ))}
      </div>
    </div>
  );
};
