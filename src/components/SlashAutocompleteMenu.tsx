import React, { useState, useEffect, useRef } from 'react';
import { 
  Sparkles, 
  Heading1, 
  Heading2, 
  Heading3,
  AlignLeft,
  Code, 
  Code2,
  Sigma, 
  Table, 
  AlertCircle, 
  CheckSquare, 
  Workflow, 
  Image as ImageIcon, 
  FileText,
  Wand2,
  ListTodo,
  Layers,
  Cpu,
  Box,
  Mic,
  Terminal,
  Highlighter,
  Brain,
  Globe,
  Minus,
  Quote,
  HelpCircle,
  Link2,
} from 'lucide-react';
import { BlockType, ContentBlock } from '../types';

export interface SlashMenuOption {
  id: string;
  label: string;
  description: string;
  category: 'ai' | 'blocks';
  blockType?: BlockType;
  headingLevel?: 1 | 2 | 3;
  icon: React.ComponentType<{ className?: string }>;
  aiAction?: 'summarize' | 'continue' | 'code' | 'math' | 'table' | 'mindmap';
}

const SLASH_MENU_OPTIONS: SlashMenuOption[] = [
  // --- AI Context-Aware Actions ---
  {
    id: 'ai-summarize',
    label: 'AI: Summarize Preceding Content',
    description: 'Analyze previous blocks and generate an executive callout summary',
    category: 'ai',
    blockType: 'callout',
    icon: Wand2,
    aiAction: 'summarize',
  },
  {
    id: 'ai-continue',
    label: 'AI: Draft Next Paragraph',
    description: 'Synthesize context from prior sections and draft continuing text',
    category: 'ai',
    blockType: 'paragraph',
    icon: Sparkles,
    aiAction: 'continue',
  },
  {
    id: 'ai-code',
    label: 'AI: Generate Code Example',
    description: 'Auto-generate executable code snippet matching context of previous blocks',
    category: 'ai',
    blockType: 'code',
    icon: Code,
    aiAction: 'code',
  },
  {
    id: 'ai-math',
    label: 'AI: Formulate Math Equation',
    description: 'Formulate LaTeX equation or proof based on previous section concepts',
    category: 'ai',
    blockType: 'latex',
    icon: Sigma,
    aiAction: 'math',
  },
  {
    id: 'ai-table',
    label: 'AI: Build Summary Table',
    description: 'Generate structured data table comparing topics from previous blocks',
    category: 'ai',
    blockType: 'table',
    icon: Table,
    aiAction: 'table',
  },
  {
    id: 'ai-mindmap',
    label: 'AI: Generate Mind Map Diagram',
    description: 'Map out key concepts from previous blocks into an interactive diagram',
    category: 'ai',
    blockType: 'mindmap',
    icon: Workflow,
    aiAction: 'mindmap',
  },

  // --- Basic Block Conversions ---
  {
    id: 'block-paragraph',
    label: 'Text Paragraph',
    description: 'Plain body text paragraph block',
    category: 'blocks',
    blockType: 'paragraph',
    icon: AlignLeft,
  },
  {
    id: 'block-wikilink',
    label: 'Link to Jotting [[...]]',
    description: 'Insert a bidirectional link to another jotting (/link)',
    category: 'blocks',
    blockType: 'paragraph',
    icon: Link2,
  },
  {
    id: 'block-heading-1',
    label: 'Heading 1',
    description: 'Large section header (# Heading 1)',
    category: 'blocks',
    blockType: 'heading',
    headingLevel: 1,
    icon: Heading1,
  },
  {
    id: 'block-heading-2',
    label: 'Heading 2',
    description: 'Medium section sub-header (## Heading 2)',
    category: 'blocks',
    blockType: 'heading',
    headingLevel: 2,
    icon: Heading2,
  },
  {
    id: 'block-heading-3',
    label: 'Heading 3',
    description: 'Small section sub-header (### Heading 3)',
    category: 'blocks',
    blockType: 'heading',
    headingLevel: 3,
    icon: Heading3,
  },
  {
    id: 'block-code',
    label: 'Code Block',
    description: 'Executable code sandbox with syntax highlighting (Python, JS, C++, Rust)',
    category: 'blocks',
    blockType: 'code',
    icon: Code,
  },
  {
    id: 'block-c-code',
    label: 'C Program Block (GCC 12.3)',
    description: 'Write, compile and run native C programs with GCC compiler',
    category: 'blocks',
    blockType: 'code',
    icon: Code2,
  },
  {
    id: 'block-latex',
    label: 'Math & LaTeX Formula',
    description: 'Interactive KaTeX rendered mathematical equation ($$...$$)',
    category: 'blocks',
    blockType: 'latex',
    icon: Sigma,
  },
  {
    id: 'block-callout',
    label: 'Callout Note',
    description: 'Highlighted box for warnings, tips, and notes',
    category: 'blocks',
    blockType: 'callout',
    icon: AlertCircle,
  },
  {
    id: 'block-quote',
    label: 'Quote Block (Blockquote)',
    description: 'Transform or insert a stylized quote with accent border and author attribution',
    category: 'blocks',
    blockType: 'quote',
    icon: Quote,
  },
  {
    id: 'block-question',
    label: 'Collapsible Question Block (Q&A)',
    description: 'Expandable Q&A accordion with full Markdown, inline code, and LaTeX answers',
    category: 'blocks',
    blockType: 'question',
    icon: HelpCircle,
  },
  {
    id: 'block-todo',
    label: 'Checkbox Todo List',
    description: 'Interactive task item with toggleable status',
    category: 'blocks',
    blockType: 'todo',
    icon: CheckSquare,
  },
  {
    id: 'block-table',
    label: 'Data Table',
    description: 'Structured grid table with customizable headers and rows',
    category: 'blocks',
    blockType: 'table',
    icon: Table,
  },
  {
    id: 'block-mindmap',
    label: 'Interactive Mind Map',
    description: 'Hierarchical node diagram built from Markdown bullets',
    category: 'blocks',
    blockType: 'mindmap',
    icon: Workflow,
  },
  {
    id: 'block-diagram',
    label: 'Architecture & Mermaid Diagram',
    description: 'Sequence diagrams, flowcharts, class diagrams, or freehand vector drawing canvas',
    category: 'blocks',
    blockType: 'diagram',
    icon: Workflow,
  },
  {
    id: 'block-banner',
    label: 'Hero Banner',
    description: 'Full width image banner header with title overlay',
    category: 'blocks',
    blockType: 'banner',
    icon: Layers,
  },
  {
    id: 'block-capsule',
    label: 'Google Colab Capsule',
    description: 'Modern Dark Colab Capsule Component with live Python notebook execution',
    category: 'blocks',
    blockType: 'capsule',
    icon: Code2,
  },
  {
    id: 'block-image',
    label: 'Image / Figure',
    description: 'Embedded image figure with caption text',
    category: 'blocks',
    blockType: 'image',
    icon: ImageIcon,
  },
  {
    id: 'block-embed',
    label: 'Web Page & Link Embed',
    description: 'Embed interactive web preview iframe or external link',
    category: 'blocks',
    blockType: 'embed',
    icon: Globe,
  },
  {
    id: 'block-pagebreak',
    label: 'Page Break / Divider',
    description: 'Horizontal divider line separating document sections',
    category: 'blocks',
    blockType: 'pagebreak',
    icon: Minus,
  },
  {
    id: 'block-circuit',
    label: 'Interactive Circuit Simulator',
    description: 'Logic gate and schematic simulation (AND, OR, NOT, XOR, Half Adder, MUX)',
    category: 'blocks',
    blockType: 'circuit',
    icon: Cpu,
  },
  {
    id: 'block-cad3d',
    label: '3D CAD Model Viewport',
    description: 'Interactive Three.js 3D viewport with Orbit controls (Gears, Brackets, Turbines)',
    category: 'blocks',
    blockType: 'cad3d',
    icon: Box,
  },
  {
    id: 'block-equation-solver',
    label: 'Equation Solver Engine',
    description: 'Gemini AI tool that interprets LaTeX equations with step-by-step resolution',
    category: 'blocks',
    blockType: 'equationSolver',
    icon: Sigma,
  },
  {
    id: 'block-audio-transcriber',
    label: 'Live Voice & Audio Transcriber (/voice)',
    description: 'Toggle live voice dictation or meeting audio and transcribe into structured blocks (/voice, /audio)',
    category: 'blocks',
    blockType: 'audio',
    icon: Mic,
  },
  {
    id: 'block-code-sandbox',
    label: 'Interactive Code Execution Sandbox',
    description: 'Embed live code runner for Python, JS, & LaTeX with instant WASM execution',
    category: 'blocks',
    blockType: 'code',
    icon: Terminal,
  },
  {
    id: 'block-pdf-annotation',
    label: 'PDF & Document Annotation Layer',
    description: 'Embed interactive PDF reader allowing highlighting, text selection, & direct quote extraction with backlinks',
    category: 'blocks',
    blockType: 'pdfAnnotation',
    icon: Highlighter,
  },
  {
    id: 'block-spaced-repetition',
    label: 'Anki Spaced Repetition Flashcards',
    description: 'Auto-extract key concepts, formulas, & definitions into interactive flashcards with SM-2 scheduling algorithms',
    category: 'blocks',
    blockType: 'spacedRepetition',
    icon: Brain,
  },
];

interface SlashAutocompleteMenuProps {
  isOpen: boolean;
  query: string;
  position: { top: number; left: number };
  onClose: () => void;
  onSelectOption: (option: SlashMenuOption) => void;
}

export const SlashAutocompleteMenu: React.FC<SlashAutocompleteMenuProps> = ({
  isOpen,
  query,
  position,
  onClose,
  onSelectOption,
}) => {
  const [selectedIndex, setSelectedIndex] = useState(0);
  const containerRef = useRef<HTMLDivElement>(null);
  const selectedItemRef = useRef<HTMLButtonElement>(null);

  const filteredOptions = SLASH_MENU_OPTIONS.filter((opt) => {
    if (!query.trim()) return true;
    const q = query.toLowerCase().trim();
    return (
      opt.label.toLowerCase().includes(q) ||
      opt.description.toLowerCase().includes(q) ||
      opt.id.toLowerCase().includes(q)
    );
  });

  useEffect(() => {
    setSelectedIndex(0);
  }, [query]);

  useEffect(() => {
    if (selectedItemRef.current) {
      selectedItemRef.current.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  }, [selectedIndex]);

  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSelectedIndex((prev) => (prev + 1) % Math.max(1, filteredOptions.length));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSelectedIndex((prev) => (prev - 1 + filteredOptions.length) % Math.max(1, filteredOptions.length));
      } else if (e.key === 'Enter') {
        e.preventDefault();
        if (filteredOptions[selectedIndex]) {
          onSelectOption(filteredOptions[selectedIndex]);
        }
      } else if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [isOpen, filteredOptions, selectedIndex, onSelectOption, onClose]);

  if (!isOpen || filteredOptions.length === 0) return null;

  return (
    <div
      ref={containerRef}
      style={{
        top: `${position.top}px`,
        left: `${position.left}px`,
      }}
      className="fixed z-50 bg-white dark:bg-[#16171b] border border-slate-200 dark:border-neutral-700 rounded-2xl shadow-2xl p-2 w-80 max-h-80 overflow-y-auto custom-scrollbar animate-in fade-in zoom-in-95 duration-100 text-slate-900 dark:text-white select-none"
    >
      <div className="px-2.5 py-1 mb-1 border-b border-slate-200 dark:border-neutral-800 flex items-center justify-between text-[10px] font-bold text-slate-500 dark:text-neutral-400 uppercase tracking-wider sticky top-0 bg-white dark:bg-[#16171b] z-10">
        <span className="flex items-center gap-1">
          <Sparkles className="w-3 h-3 text-indigo-500 dark:text-indigo-400" />
          Slash Command Menu
        </span>
        <span className="font-mono text-slate-400 dark:text-neutral-500">↑↓ to navigate</span>
      </div>

      <div className="space-y-1">
        {filteredOptions.map((opt, idx) => {
          const Icon = opt.icon;
          const isSelected = idx === selectedIndex;
          const isAi = opt.category === 'ai';

          return (
            <button
              key={opt.id}
              ref={isSelected ? selectedItemRef : null}
              onClick={() => onSelectOption(opt)}
              onMouseEnter={() => setSelectedIndex(idx)}
              className={`w-full text-left px-2.5 py-2 rounded-xl transition-all flex items-start gap-2.5 cursor-pointer ${
                isSelected
                  ? isAi
                    ? 'bg-indigo-50 dark:bg-gradient-to-r dark:from-indigo-900/90 dark:to-purple-900/90 text-indigo-950 dark:text-white border border-indigo-300 dark:border-indigo-500/60 shadow-sm'
                    : 'bg-slate-100 dark:bg-neutral-800 text-slate-950 dark:text-white border border-slate-200 dark:border-neutral-700'
                  : 'hover:bg-slate-100/80 dark:hover:bg-neutral-800/60 text-slate-700 dark:text-neutral-300 border border-transparent'
              }`}
            >
              <div
                className={`p-1.5 rounded-lg shrink-0 mt-0.5 ${
                  isAi
                    ? 'bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-700/80'
                    : 'bg-slate-100 dark:bg-neutral-900 text-slate-600 dark:text-neutral-400 border border-slate-200 dark:border-neutral-800'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
              </div>

              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-1">
                  <span className={`font-bold text-xs truncate ${isAi ? 'text-indigo-700 dark:text-indigo-200' : 'text-slate-900 dark:text-white'}`}>
                    {opt.label}
                  </span>
                  {isAi && (
                    <span className="text-[9px] bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 font-mono px-1.5 py-0.2 rounded border border-indigo-200 dark:border-indigo-800/80 shrink-0">
                      AI
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-slate-500 dark:text-neutral-400 line-clamp-1 mt-0.5 leading-snug">
                  {opt.description}
                </p>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
};
