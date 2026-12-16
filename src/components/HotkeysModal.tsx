import React, { useState, useEffect, useMemo } from 'react';
import {
  Keyboard,
  X,
  Command,
  Save,
  Sparkles,
  Plus,
  Search,
  HelpCircle,
  FileText,
  Layers,
  RotateCcw,
  RotateCw,
  Bold,
  Italic,
  Underline,
  Strikethrough,
  Code,
  Link2,
  Sigma,
  Copy,
  Check,
  Trash2,
  Image as ImageIcon,
  BookOpen,
  Bug,
  Compass,
} from 'lucide-react';

interface HotkeysModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialTab?: 'markdown' | 'shortcuts';
  onStartOnboardingTour?: () => void;
  onOpenFeedback?: () => void;
}

interface ShortcutItem {
  keys: string[];
  title: string;
  description: string;
  icon: any;
  category: 'Clipboard & Images' | 'History & Save' | 'Formatting' | 'Blocks & Navigation';
}

type MarkdownCategory =
  | 'All'
  | 'Text & Headings'
  | 'Lists & Tasks'
  | 'Code & Execution'
  | 'Math & KaTeX'
  | 'Tables & Charts'
  | 'Callouts & Quotes'
  | 'Links & Graph';

interface MarkdownRule {
  title: string;
  syntax: string;
  effect: string;
  category: Exclude<MarkdownCategory, 'All'>;
}

const MARKDOWN_RULES: MarkdownRule[] = [
  // Text & Headings
  {
    title: 'Headings H1–H6',
    syntax: '# H1   ## H2   ### H3',
    effect: 'Creates section headings and auto-populates the Table of Contents.',
    category: 'Text & Headings',
  },
  {
    title: 'Bold & Italic',
    syntax: '**bold**   *italic*   ***both***',
    effect: 'Applies bold, italic, or combined emphasis inline.',
    category: 'Text & Headings',
  },
  {
    title: 'Strikethrough',
    syntax: '~~crossed out~~',
    effect: 'Draws a strikethrough line across text.',
    category: 'Text & Headings',
  },
  {
    title: 'Underline',
    syntax: '<u>underlined</u>',
    effect: 'Renders underlined inline text.',
    category: 'Text & Headings',
  },
  {
    title: 'Super & Subscript',
    syntax: 'x<sup>2</sup>   H<sub>2</sub>O',
    effect: 'Formats raised superscript or lowered subscript text.',
    category: 'Text & Headings',
  },
  {
    title: 'Horizontal Divider',
    syntax: '---',
    effect: 'Draws a horizontal rule separating sections.',
    category: 'Text & Headings',
  },

  // Lists & Tasks
  {
    title: 'Bullet List',
    syntax: '- Item\n  - Nested sub-item',
    effect: 'Creates bulleted lists; indent 2 spaces for nested sub-bullets.',
    category: 'Lists & Tasks',
  },
  {
    title: 'Numbered List',
    syntax: '1. First step\n2. Second step',
    effect: 'Creates an ordered numbered list.',
    category: 'Lists & Tasks',
  },
  {
    title: 'Task Checklist',
    syntax: '- [ ] Open task\n- [x] Done task',
    effect: 'Renders unchecked or checked to-do checkboxes.',
    category: 'Lists & Tasks',
  },

  // Code & Execution
  {
    title: 'Inline Code',
    syntax: '`arr[i]`',
    effect: 'Formats inline monospace code badge.',
    category: 'Code & Execution',
  },
  {
    title: 'Runnable Code Block',
    syntax: '```c\nint main() { return 0; }\n```',
    effect: 'Renders dark code card with syntax highlight, Play, Download & Copy.',
    category: 'Code & Execution',
  },
  {
    title: 'Auto-Detect Language',
    syntax: '```\nprint("hello")\n```',
    effect: 'Omitting a language auto-detects C, C++, Python, JS, SQL, HTML, etc.',
    category: 'Code & Execution',
  },

  // Math & KaTeX
  {
    title: 'Inline KaTeX Math',
    syntax: '$E = mc^2$  or  \\(a^2+b^2\\)',
    effect: 'Renders mathematical symbols and equations inline.',
    category: 'Math & KaTeX',
  },
  {
    title: 'Display Equation Block',
    syntax: '$$\n\\int_0^\\infty e^{-x^2}\\,dx = \\frac{\\sqrt{\\pi}}{2}\n$$',
    effect: 'Centers a large block mathematical formula with KaTeX.',
    category: 'Math & KaTeX',
  },
  {
    title: 'Auto Superscript / Subscript',
    syntax: '10^18   x^2   a_i   x_1^2',
    effect: 'Automatically converts bare ^ and _ exponents/indices into KaTeX math.',
    category: 'Math & KaTeX',
  },
  {
    title: 'Styled Math Badge',
    syntax: '$[#38bdf8,#0f172a] O(N \\log N)$',
    effect: 'Applies custom text and background colors using [fg,bg] inside $...$.',
    category: 'Math & KaTeX',
  },

  // Tables & Charts
  {
    title: 'Interactive Table',
    syntax: '| Col A | Col B |\n|---|---|\n| 1 | 2 |',
    effect: 'Creates an editable table with cell styling, border options & CSV export.',
    category: 'Tables & Charts',
  },
  {
    title: 'Data Chart Block',
    syntax: '```chart\n{"type":"bar","title":"Perf","data":[{"label":"A","value":40}]}\n```',
    effect: 'Renders an interactive Bar, Line, or Pie chart with live row editor.',
    category: 'Tables & Charts',
  },

  // Callouts & Quotes
  {
    title: 'Blockquote',
    syntax: '> Quoted note text',
    effect: 'Renders an indented blockquote with a left accent bar.',
    category: 'Callouts & Quotes',
  },
  {
    title: 'Callout / Admonition Box',
    syntax: '> [!note] Title\n> Body text',
    effect: 'Creates styled callouts (note, tip, warning, info, danger, example).',
    category: 'Callouts & Quotes',
  },
  {
    title: 'Collapsible Callout',
    syntax: '> [!tip]- Hidden hint\n> Reveal on click',
    effect: 'Suffix `-` starts folded; `+` starts expanded.',
    category: 'Callouts & Quotes',
  },
  {
    title: 'Citation Chip',
    syntax: '<cite title="Docs" url="https://example.com">Source</cite>',
    effect: 'Renders an interactive source citation pill.',
    category: 'Callouts & Quotes',
  },

  // Links & Graph
  {
    title: 'Hyperlink & Image',
    syntax: '[Label](https://url)   ![Caption](https://img)',
    effect: 'Inserts a clickable link or responsive embedded image.',
    category: 'Links & Graph',
  },
  {
    title: 'Note Wikilink',
    syntax: '[[Target Note Title]]',
    effect: 'Links two jottings bi-directionally in Graph View & Backlinks.',
    category: 'Links & Graph',
  },
  {
    title: 'Transclude Note / Block',
    syntax: '![[Other Note]]   ((blockId))',
    effect: 'Embeds a live preview card of another note or block inline.',
    category: 'Links & Graph',
  },
  {
    title: 'Slash & Link Triggers',
    syntax: '/  (block menu)    [[  (note picker)',
    effect: 'Opens quick insert menu for blocks or searchable note linking.',
    category: 'Links & Graph',
  },
];

const SHORTCUTS: ShortcutItem[] = [
  {
    keys: ['Ctrl / ⌘', 'H'],
    title: 'Markdown Rules Manual',
    description: 'Opens the concise manual for all Markdown, LaTeX, Table, Code & Wikilink rules.',
    icon: BookOpen,
    category: 'Blocks & Navigation',
  },
  {
    keys: ['Ctrl / ⌘', 'V'],
    title: 'Paste with Smart Image Options',
    description: 'Pastes formatted text, tables, code, or opens smart options for clipboard images.',
    icon: ImageIcon,
    category: 'Clipboard & Images',
  },
  {
    keys: ['Ctrl / ⌘', 'Z'],
    title: 'Undo Last Action',
    description: 'Reverts the previous document edit, block creation, deletion, or transform.',
    icon: RotateCcw,
    category: 'History & Save',
  },
  {
    keys: ['Ctrl / ⌘', 'Shift', 'Z'],
    title: 'Redo Action',
    description: 'Re-applies the previously undone action (also Ctrl + Y).',
    icon: RotateCw,
    category: 'History & Save',
  },
  {
    keys: ['Ctrl / ⌘', 'S'],
    title: 'Save & Cloud Sync',
    description: 'Saves active document locally & triggers real-time Supabase sync.',
    icon: Save,
    category: 'History & Save',
  },
  {
    keys: ['Ctrl / ⌘', 'B'],
    title: 'Bold Text',
    description: 'Toggles bold styling on active selection (**bold**).',
    icon: Bold,
    category: 'Formatting',
  },
  {
    keys: ['Ctrl / ⌘', 'I'],
    title: 'Italic Text',
    description: 'Toggles italic styling on active selection (*italic*).',
    icon: Italic,
    category: 'Formatting',
  },
  {
    keys: ['Ctrl / ⌘', 'U'],
    title: 'Underline Text',
    description: 'Toggles underline styling on active selection (<u>underline</u>).',
    icon: Underline,
    category: 'Formatting',
  },
  {
    keys: ['Ctrl / ⌘', 'Shift', 'X'],
    title: 'Strikethrough',
    description: 'Toggles strikethrough text styling (~~strikethrough~~).',
    icon: Strikethrough,
    category: 'Formatting',
  },
  {
    keys: ['Ctrl / ⌘', 'E'],
    title: 'Inline Code / Edit Toggle',
    description: 'Wraps selected text in `code`, or toggles Edit/Reading mode when nothing is selected.',
    icon: Code,
    category: 'Formatting',
  },
  {
    keys: ['Ctrl / ⌘', 'K'],
    title: 'Hyperlink / AI Assistant Panel',
    description: 'Attaches a link when text is selected; otherwise opens the AI Assistant panel (Ollama / API).',
    icon: Link2,
    category: 'Formatting',
  },
  {
    keys: ['Ctrl / ⌘', 'Shift', 'M'],
    title: 'Insert LaTeX Block',
    description: 'Inserts a KaTeX display math equation block.',
    icon: Sigma,
    category: 'Formatting',
  },
  {
    keys: ['Ctrl / ⌘', 'Shift', 'Enter'],
    title: 'Add New Paragraph Block',
    description: 'Inserts a new paragraph content block right below.',
    icon: Plus,
    category: 'Blocks & Navigation',
  },
  {
    keys: ['Ctrl / ⌘', 'D'],
    title: 'Duplicate Block',
    description: 'Clones the active focused block with all content and styles.',
    icon: Copy,
    category: 'Blocks & Navigation',
  },
  {
    keys: ['Ctrl / ⌘', 'Shift', 'D'],
    title: 'Delete Block',
    description: 'Removes the active block from the document.',
    icon: Trash2,
    category: 'Blocks & Navigation',
  },
  {
    keys: ['Ctrl / ⌘', 'F'],
    title: 'Find in Document',
    description: 'Opens live text search across all content blocks in the active note.',
    icon: Search,
    category: 'Blocks & Navigation',
  },
  {
    keys: ['Ctrl / ⌘', '/'],
    title: 'Keyboard Shortcuts',
    description: 'Toggles this reference modal on the Keyboard Shortcuts tab.',
    icon: Command,
    category: 'Blocks & Navigation',
  },
  {
    keys: ['/'],
    title: 'Slash Command Menu',
    description: 'Type / at the start of a block to insert Code, Tables, Diagrams, or Math.',
    icon: FileText,
    category: 'Blocks & Navigation',
  },
  {
    keys: ['[', '['],
    title: 'Bi-directional Wikilink',
    description: 'Type [[ to link any notebook into your Knowledge Graph.',
    icon: Layers,
    category: 'Blocks & Navigation',
  },
  {
    keys: ['Ctrl / ⌘', 'Shift', 'Alt', 'R'],
    title: 'Report Bug / Send Screenshot Feedback',
    description: 'Captures an automatic screenshot and opens the instant bug & feedback reporter.',
    icon: Bug,
    category: 'Blocks & Navigation',
  },
];

const MARKDOWN_CATEGORIES: MarkdownCategory[] = [
  'All',
  'Text & Headings',
  'Lists & Tasks',
  'Code & Execution',
  'Math & KaTeX',
  'Tables & Charts',
  'Callouts & Quotes',
  'Links & Graph',
];

export const HotkeysModal: React.FC<HotkeysModalProps> = ({
  isOpen,
  onClose,
  initialTab = 'markdown',
  onStartOnboardingTour,
  onOpenFeedback,
}) => {
  const [activeTab, setActiveTab] = useState<'markdown' | 'shortcuts'>(initialTab);
  const [activeCategory, setActiveCategory] = useState<string>('All');
  const [activeMdCategory, setActiveMdCategory] = useState<MarkdownCategory>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [copiedSyntaxIdx, setCopiedSyntaxIdx] = useState<number | null>(null);

  useEffect(() => {
    if (isOpen) {
      setActiveTab(initialTab);
      setSearchQuery('');
    }
  }, [isOpen, initialTab]);

  useEffect(() => {
    if (!isOpen) return;
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onEsc);
    return () => window.removeEventListener('keydown', onEsc);
  }, [isOpen, onClose]);

  const filteredRules = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return MARKDOWN_RULES.filter((rule) => {
      const catOk = activeMdCategory === 'All' || rule.category === activeMdCategory;
      if (!catOk) return false;
      if (!q) return true;
      return (
        rule.title.toLowerCase().includes(q) ||
        rule.syntax.toLowerCase().includes(q) ||
        rule.effect.toLowerCase().includes(q) ||
        rule.category.toLowerCase().includes(q)
      );
    });
  }, [activeMdCategory, searchQuery]);

  const filteredShortcuts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return SHORTCUTS.filter((s) => {
      const catOk = activeCategory === 'All' || s.category === activeCategory;
      if (!catOk) return false;
      if (!q) return true;
      return (
        s.title.toLowerCase().includes(q) ||
        s.description.toLowerCase().includes(q) ||
        s.keys.join(' ').toLowerCase().includes(q)
      );
    });
  }, [activeCategory, searchQuery]);

  if (!isOpen) return null;

  const shortcutCategories = ['All', 'Clipboard & Images', 'History & Save', 'Formatting', 'Blocks & Navigation'];

  const handleCopySyntax = (syntax: string, idx: number) => {
    navigator.clipboard?.writeText(syntax);
    setCopiedSyntaxIdx(idx);
    setTimeout(() => setCopiedSyntaxIdx(null), 1600);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 animate-in fade-in duration-150"
      onClick={onClose}
    >
      <div
        className="bg-[#121318] border border-neutral-800 text-white w-full max-w-3xl rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[88vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-neutral-800 flex items-center justify-between bg-[#16171d] gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="p-2 bg-indigo-600/20 text-indigo-400 rounded-xl border border-indigo-500/30 shrink-0">
              {activeTab === 'markdown' ? <BookOpen className="w-4 h-4" /> : <Keyboard className="w-4 h-4" />}
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-bold text-white tracking-tight truncate">
                {activeTab === 'markdown' ? 'Markdown Rules Manual' : 'Keyboard Shortcuts & Hotkeys'}
              </h2>
              <p className="text-[11px] text-neutral-400 truncate">
                {activeTab === 'markdown'
                  ? 'Concise reference of all Markdown, KaTeX, Code, Table & Wikilink syntax'
                  : 'Quick actions for editing, formatting, blocks, and navigation'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="flex items-center bg-neutral-900 p-0.5 rounded-lg border border-neutral-800 text-[11px]">
              <button
                type="button"
                onClick={() => setActiveTab('markdown')}
                className={`px-2.5 py-1 rounded-md font-semibold cursor-pointer transition-colors flex items-center gap-1.5 ${
                  activeTab === 'markdown'
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'text-neutral-400 hover:text-white'
                }`}
              >
                <BookOpen className="w-3 h-3" />
                <span>Markdown</span>
                <kbd className="text-[9px] font-mono opacity-80 bg-black/30 px-1 rounded">⌘H</kbd>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('shortcuts')}
                className={`px-2.5 py-1 rounded-md font-semibold cursor-pointer transition-colors flex items-center gap-1.5 ${
                  activeTab === 'shortcuts'
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'text-neutral-400 hover:text-white'
                }`}
              >
                <Keyboard className="w-3 h-3" />
                <span>Hotkeys</span>
                <kbd className="text-[9px] font-mono opacity-80 bg-black/30 px-1 rounded">⌘/</kbd>
              </button>
            </div>

            <button
              onClick={onClose}
              className="p-1.5 text-neutral-400 hover:text-white bg-neutral-900 hover:bg-neutral-800 border border-neutral-800 rounded-lg transition-colors cursor-pointer"
              title="Close (Esc)"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Search & Category Bar */}
        <div className="px-5 py-2.5 border-b border-neutral-800/80 bg-[#0e0f14] space-y-2 shrink-0">
          <div className="relative flex items-center">
            <Search className="w-3.5 h-3.5 text-neutral-500 absolute left-3" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={
                activeTab === 'markdown'
                  ? 'Filter markdown rules (e.g. table, latex, callout, code, wikilink)...'
                  : 'Filter keyboard shortcuts...'
              }
              className="w-full bg-neutral-900 border border-neutral-800 rounded-lg pl-8 pr-8 py-1.5 text-xs text-white placeholder-neutral-500 focus:outline-none focus:border-indigo-500"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 text-neutral-500 hover:text-white text-xs cursor-pointer"
              >
                ✕
              </button>
            )}
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto custom-scrollbar text-[11px] pb-0.5">
            {(activeTab === 'markdown' ? MARKDOWN_CATEGORIES : shortcutCategories).map((cat) => {
              const isSelected =
                activeTab === 'markdown' ? activeMdCategory === cat : activeCategory === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() =>
                    activeTab === 'markdown'
                      ? setActiveMdCategory(cat as MarkdownCategory)
                      : setActiveCategory(cat)
                  }
                  className={`px-2.5 py-1 rounded-md font-medium transition-colors cursor-pointer shrink-0 border ${
                    isSelected
                      ? 'bg-indigo-600/90 text-white border-indigo-500'
                      : 'bg-neutral-900 text-neutral-400 border-neutral-800 hover:text-white hover:bg-neutral-800'
                  }`}
                >
                  {cat}
                </button>
              );
            })}
          </div>
        </div>

        {/* Body Content */}
        <div className="p-4 sm:p-5 overflow-y-auto custom-scrollbar flex-1 min-h-0">
          {activeTab === 'markdown' ? (
            filteredRules.length > 0 ? (
              <div className="border border-neutral-800 rounded-xl overflow-hidden divide-y divide-neutral-800/80 bg-[#0c0d11]">
                <div className="grid grid-cols-12 gap-3 px-3.5 py-2 bg-neutral-900/90 text-[10px] font-mono uppercase tracking-wider text-neutral-400">
                  <div className="col-span-3">Rule</div>
                  <div className="col-span-4">Syntax</div>
                  <div className="col-span-4">What it does</div>
                  <div className="col-span-1 text-right">Copy</div>
                </div>
                {filteredRules.map((rule, idx) => (
                  <div
                    key={`${rule.title}-${idx}`}
                    className="grid grid-cols-12 gap-3 px-3.5 py-2.5 items-center hover:bg-neutral-900/60 transition-colors text-xs"
                  >
                    <div className="col-span-12 sm:col-span-3">
                      <div className="font-semibold text-white leading-tight">{rule.title}</div>
                      <div className="text-[10px] text-neutral-500 font-mono mt-0.5">{rule.category}</div>
                    </div>
                    <div className="col-span-11 sm:col-span-4">
                      <pre className="m-0 font-mono text-[11px] leading-snug text-indigo-300 bg-neutral-950 border border-neutral-800/90 rounded-md px-2 py-1 whitespace-pre-wrap break-all select-all">
                        {rule.syntax}
                      </pre>
                    </div>
                    <div className="col-span-11 sm:col-span-4 text-[11px] text-neutral-300 leading-snug">
                      {rule.effect}
                    </div>
                    <div className="col-span-1 flex justify-end">
                      <button
                        type="button"
                        onClick={() => handleCopySyntax(rule.syntax, idx)}
                        title="Copy syntax snippet"
                        className="p-1.5 rounded-md bg-neutral-900 hover:bg-neutral-800 border border-neutral-800 text-neutral-400 hover:text-white cursor-pointer transition-colors"
                      >
                        {copiedSyntaxIdx === idx ? (
                          <Check className="w-3.5 h-3.5 text-emerald-400" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="py-10 text-center text-xs text-neutral-500">
                No markdown rules matched "{searchQuery}".
              </div>
            )
          ) : (
            <div className="space-y-2">
              {filteredShortcuts.map((sc, idx) => {
                const Icon = sc.icon;
                return (
                  <div
                    key={idx}
                    className="flex items-center justify-between p-3 bg-neutral-900/60 hover:bg-neutral-900 border border-neutral-800/80 rounded-xl transition-all"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="p-2 bg-neutral-800 text-neutral-300 rounded-lg shrink-0">
                        <Icon className="w-4 h-4 text-indigo-400" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-white flex items-center gap-2 flex-wrap">
                          <span>{sc.title}</span>
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-neutral-800 text-neutral-400 border border-neutral-700 font-mono">
                            {sc.category}
                          </span>
                        </div>
                        <p className="text-[11px] text-neutral-400 mt-0.5 leading-snug">{sc.description}</p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0 ml-4">
                      {sc.keys.map((k, kIdx) => (
                        <kbd
                          key={kIdx}
                          className="px-2 py-1 min-w-[26px] text-center text-[11px] font-mono font-bold bg-neutral-800 text-neutral-200 border border-neutral-700 rounded-md shadow-inner"
                        >
                          {k}
                        </kbd>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-2.5 border-t border-neutral-800 bg-[#16171d] flex flex-wrap items-center justify-between gap-2 text-[11px] text-neutral-400 shrink-0">
          <div className="flex items-center gap-2 flex-wrap">
            {onStartOnboardingTour && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onStartOnboardingTour();
                }}
                className="px-2.5 py-1 rounded-lg bg-indigo-600/20 hover:bg-indigo-600/30 text-indigo-300 border border-indigo-500/30 font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <Compass className="w-3.5 h-3.5" />
                <span>Replay Tour</span>
              </button>
            )}
            {onOpenFeedback && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenFeedback();
                }}
                className="px-2.5 py-1 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border border-rose-500/30 font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <Bug className="w-3.5 h-3.5" />
                <span>Report Bug (Ctrl+Shift+Alt+R)</span>
              </button>
            )}
            <span className="hidden sm:inline-flex items-center gap-1.5 text-neutral-500">
              <HelpCircle className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
              <kbd className="px-1.5 py-0.5 bg-neutral-800 border border-neutral-700 rounded text-[10px] font-mono text-white">⌘H</kbd>
              <span>·</span>
              <kbd className="px-1.5 py-0.5 bg-neutral-800 border border-neutral-700 rounded text-[10px] font-mono text-white">⌘/</kbd>
            </span>
          </div>
          <button
            onClick={onClose}
            className="px-3.5 py-1 bg-neutral-800 hover:bg-neutral-700 text-white rounded-lg font-semibold transition-colors cursor-pointer text-xs"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
