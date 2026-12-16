import React, { useState, useEffect, useRef, useMemo } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import rehypeRaw from 'rehype-raw';
import rehypeSanitize, { defaultSchema } from 'rehype-sanitize';
import 'katex/dist/katex.min.css';
import { TableBlock } from './TableBlock';
import { KatexRenderer } from './KatexRenderer';
import { LatexObject } from './LatexObject';
import { WikilinkPill } from './WikilinkPill';
import { TranscludedBlockView } from './TranscludedBlockView';
import { JottingCallout } from './JottingCallout';
import { JotDocument } from '../types';
import { copyContentWithCitationPills } from '../utils/sourceExtractor';
import {
  normalizeLatexDelimiters,
  normalizeCodeFences,
  normalizeMarkdownTables,
  isPureMarkdownTable,
  isMarkdownTableSeparatorLine,
} from '../utils/clipboardParser';
import { isNaturalLanguageText, sanitizeLatexCandidate, requiresDisplayMode } from '../utils/latexRepair';
import { normalizeJottingLookupKey } from '../utils/wikilinkParser';
import { identifyLinkInfo } from '../utils/linkUtils';
import { SmartImage, ImageSourceBadge } from './SmartImage';
import {
  detectCodeLanguage,
  getCodeDisplayLabel,
  getCodeFileExtension,
  highlightCodeTokens,
  isLanguageRunnable,
  isPlainTextContent,
} from '../utils/codeLanguageUtils';
import { useInteractiveCodeRunner } from '../hooks/useInteractiveCodeRunner';
import { VsCodeTerminal } from './VsCodeTerminal';
import {
  ExternalLink,
  BookOpen,
  Quote,
  Copy,
  Check,
  X,
  BookmarkCheck,
  BarChart2,
  TrendingUp,
  PieChart,
  Edit3,
  Plus,
  Trash2,
  Link2,
  Play,
  ArrowDownCircle,
  Square,
  Terminal,
  Code2,
  Globe,
  Image as ImageIcon,
} from 'lucide-react';

interface FormattedContentProps {
  content: string;
  className?: string;
  sourceUrl?: string;
  sourceTitle?: string;
  allDocs?: JotDocument[];
  onSelectDocument?: (docId: string) => void;
  onCleanMarkup?: () => void;
  onUpdateContent?: (newContent: string) => void;
  disableStandaloneCenter?: boolean;
}

interface CitationChipProps {
  title?: string;
  url?: string;
  note?: string;
  children: React.ReactNode;
}

interface ChartDataPoint {
  label: string;
  value: number;
  color?: string;
}

interface ChartConfig {
  type: 'bar' | 'line' | 'pie';
  title?: string;
  data: ChartDataPoint[];
}

const RenderVisualChart: React.FC<{
  chartJson: string;
  onUpdateChartJson?: (newJson: string) => void;
}> = ({ chartJson, onUpdateChartJson }) => {
  const [isEditing, setIsEditing] = useState(false);
  let initialConfig: ChartConfig | null = null;

  try {
    initialConfig = JSON.parse(chartJson);
  } catch (e) {
    const match = chartJson.match(/\{[\s\S]*\}/);
    if (match) {
      try {
        initialConfig = JSON.parse(match[0]);
      } catch (err) {}
    }
  }

  if (!initialConfig) {
    initialConfig = {
      type: 'bar',
      title: 'Interactive Data Chart',
      data: [
        { label: 'Metric A', value: 45 },
        { label: 'Metric B', value: 80 },
        { label: 'Metric C', value: 65 },
      ],
    };
  }

  const [config, setConfig] = useState<ChartConfig>(initialConfig);

  useEffect(() => {
    if (initialConfig) setConfig(initialConfig);
  }, [chartJson]);

  const handleUpdateConfig = (newConfig: ChartConfig) => {
    setConfig(newConfig);
    if (onUpdateChartJson) {
      onUpdateChartJson(JSON.stringify(newConfig, null, 2));
    }
  };

  const updateTitle = (title: string) => {
    handleUpdateConfig({ ...config, title });
  };

  const updateType = (type: 'bar' | 'line' | 'pie') => {
    handleUpdateConfig({ ...config, type });
  };

  const updateDataPoint = (idx: number, field: 'label' | 'value', val: any) => {
    const updatedData = [...config.data];
    updatedData[idx] = { ...updatedData[idx], [field]: val };
    handleUpdateConfig({ ...config, data: updatedData });
  };

  const addDataPoint = () => {
    const updatedData = [
      ...config.data,
      { label: `Item ${config.data.length + 1}`, value: 50 },
    ];
    handleUpdateConfig({ ...config, data: updatedData });
  };

  const removeDataPoint = (idx: number) => {
    if (config.data.length <= 1) return;
    const updatedData = config.data.filter((_, i) => i !== idx);
    handleUpdateConfig({ ...config, data: updatedData });
  };

  const maxValue = Math.max(...config.data.map((d) => d.value), 1);
  const colors = ['#10b981', '#3b82f6', '#6366f1', '#a855f7', '#ec4899', '#f59e0b'];

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
      className="my-3 p-4 bg-neutral-950 border border-neutral-800 rounded-2xl shadow-xl space-y-3 font-sans select-text"
    >
      <div className="flex items-center justify-between border-b border-neutral-800/80 pb-2">
        <div className="flex items-center gap-2 text-emerald-400 font-bold text-xs">
          {config.type === 'bar' ? (
            <BarChart2 className="w-4 h-4" />
          ) : config.type === 'line' ? (
            <TrendingUp className="w-4 h-4" />
          ) : (
            <PieChart className="w-4 h-4" />
          )}
          <span className="uppercase tracking-wider">{config.title || 'Interactive Data Chart'}</span>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-[10px] font-mono text-neutral-500 uppercase bg-neutral-900 px-2 py-0.5 rounded border border-neutral-800">
            {config.type} CHART
          </span>
          <button
            type="button"
            onClick={() => setIsEditing(!isEditing)}
            className={`flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-lg border transition-colors cursor-pointer ${
              isEditing
                ? 'bg-emerald-500 text-black border-emerald-400'
                : 'bg-neutral-900 hover:bg-neutral-800 text-neutral-300 border-neutral-800'
            }`}
          >
            <Edit3 className="w-3 h-3" />
            <span>{isEditing ? 'Done' : 'Edit Chart'}</span>
          </button>
        </div>
      </div>

      {/* INLINE VISUAL DATA EDITOR */}
      {isEditing && (
        <div className="p-3 bg-neutral-900/90 border border-neutral-800 rounded-xl space-y-3 my-2 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <div>
              <label className="text-[10px] font-bold uppercase text-neutral-400 block mb-1">Chart Title</label>
              <input
                type="text"
                value={config.title || ''}
                onChange={(e) => updateTitle(e.target.value)}
                className="w-full bg-black border border-neutral-800 rounded-lg px-2.5 py-1 text-xs text-white focus:outline-none focus:border-emerald-500 font-sans"
                placeholder="Enter chart title..."
              />
            </div>
            <div>
              <label className="text-[10px] font-bold uppercase text-neutral-400 block mb-1">Chart Type</label>
              <div className="flex gap-1 bg-black p-0.5 rounded-lg border border-neutral-800">
                {(['bar', 'line', 'pie'] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => updateType(t)}
                    className={`flex-1 py-1 text-[10px] font-bold uppercase rounded cursor-pointer transition-colors ${
                      config.type === t ? 'bg-emerald-500 text-black' : 'text-neutral-400 hover:text-white'
                    }`}
                  >
                    {t}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="space-y-1.5 pt-1 border-t border-neutral-800">
            <div className="flex items-center justify-between text-[10px] font-bold uppercase text-neutral-400">
              <span>Data Items</span>
              <button
                type="button"
                onClick={addDataPoint}
                className="flex items-center gap-1 text-emerald-400 hover:text-emerald-300 font-bold cursor-pointer"
              >
                <Plus className="w-3 h-3" /> Add Row
              </button>
            </div>
            {config.data.map((item, idx) => (
              <div key={idx} className="flex items-center gap-2">
                <input
                  type="text"
                  value={item.label}
                  onChange={(e) => updateDataPoint(idx, 'label', e.target.value)}
                  placeholder="Label"
                  className="flex-1 bg-black border border-neutral-800 rounded px-2 py-1 text-xs text-white focus:outline-none"
                />
                <input
                  type="number"
                  value={item.value}
                  onChange={(e) => updateDataPoint(idx, 'value', Number(e.target.value))}
                  placeholder="Value"
                  className="w-20 bg-black border border-neutral-800 rounded px-2 py-1 text-xs text-emerald-400 font-mono focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => removeDataPoint(idx)}
                  className="p-1 hover:bg-neutral-800 text-neutral-400 hover:text-rose-400 rounded cursor-pointer"
                  title="Remove data row"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {config.type === 'bar' && (
        <div className="space-y-2 pt-2">
          {config.data.map((item, idx) => {
            const pct = Math.round((item.value / maxValue) * 100);
            const barColor = item.color || colors[idx % colors.length];
            return (
              <div key={idx} className="space-y-1">
                <div className="flex justify-between text-xs font-semibold">
                  <span className="text-neutral-300">{item.label}</span>
                  <span className="font-mono text-emerald-400 font-bold">{item.value}</span>
                </div>
                <div className="w-full bg-neutral-900 h-3 rounded-full overflow-hidden p-0.5 border border-neutral-800">
                  <div
                    className="h-full rounded-full transition-all duration-500"
                    style={{ width: `${pct}%`, backgroundColor: barColor }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}

      {config.type === 'line' && (
        <div className="pt-2">
          <div className="flex items-end justify-between h-32 gap-2 pt-4 px-2 border-b border-l border-neutral-800">
            {config.data.map((item, idx) => {
              const heightPct = Math.round((item.value / maxValue) * 100);
              return (
                <div key={idx} className="flex-1 flex flex-col items-center gap-1 group">
                  <span className="text-[10px] font-mono text-emerald-400 font-bold opacity-0 group-hover:opacity-100 transition-opacity">
                    {item.value}
                  </span>
                  <div
                    className="w-2.5 bg-emerald-500 rounded-t-full transition-all duration-300 group-hover:bg-emerald-400"
                    style={{ height: `${Math.max(10, heightPct)}%` }}
                  />
                  <span className="text-[10px] text-neutral-400 font-mono truncate max-w-[60px] text-center">
                    {item.label}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {config.type === 'pie' && (
        <div className="grid grid-cols-2 gap-3 pt-2 items-center">
          <div className="space-y-1.5">
            {config.data.map((item, idx) => {
              const color = item.color || colors[idx % colors.length];
              return (
                <div key={idx} className="flex items-center justify-between text-xs">
                  <div className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: color }} />
                    <span className="text-neutral-300 font-medium truncate max-w-[100px]">{item.label}</span>
                  </div>
                  <span className="font-mono text-neutral-200 font-bold">{item.value}</span>
                </div>
              );
            })}
          </div>
          <div className="p-3 bg-neutral-900/60 rounded-xl border border-neutral-800 text-center flex items-center justify-center">
            <PieChart className="w-12 h-12 text-emerald-400 animate-pulse" />
          </div>
        </div>
      )}
    </div>
  );
};

export const CitationChip: React.FC<CitationChipProps> = ({ title, url, note, children }) => {
  const [isOpen, setIsOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  return (
    <span className="relative inline-block mx-1 my-0.5">
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setIsOpen(!isOpen);
        }}
        className="inline-flex items-center gap-1.5 px-2.5 py-0.5 bg-indigo-950/80 hover:bg-indigo-900/90 text-indigo-300 hover:text-white border border-indigo-700/60 hover:border-indigo-500 rounded-full text-xs font-semibold shadow-sm transition-all cursor-pointer select-none"
        title="Click to view Expanded Source Citation"
      >
        <BookmarkCheck className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
        <span className="font-sans underline decoration-indigo-500/40 underline-offset-2">{children}</span>
        <span className="text-[10px] bg-indigo-900/60 px-1.5 py-0.2 rounded-full text-indigo-200 font-mono">
          Ref
        </span>
      </button>

      {/* EXPANDED SOURCE PREVIEW POPOVER */}
      {isOpen && (
        <div 
          className="absolute bottom-full left-0 mb-2 w-72 bg-neutral-950 border border-neutral-700 text-white rounded-2xl p-3.5 shadow-2xl z-50 animate-in fade-in zoom-in-95 font-sans leading-normal text-left"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-center justify-between border-b border-neutral-800 pb-2 mb-2">
            <div className="flex items-center gap-1.5 text-indigo-400 font-bold text-xs">
              <BookOpen className="w-3.5 h-3.5" />
              <span className="uppercase text-[10px] tracking-wider">Citation Source Preview</span>
            </div>
            <button
              onClick={() => setIsOpen(false)}
              className="p-1 text-neutral-400 hover:text-white rounded-lg hover:bg-neutral-800 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="space-y-2 text-xs">
            {title && (
              <div className="font-bold text-white text-xs leading-snug">
                {title}
              </div>
            )}

            {note && (
              <div className="p-2 bg-neutral-900/80 border border-neutral-800 rounded-xl text-[11px] text-neutral-300 italic flex gap-1.5">
                <Quote className="w-3 h-3 text-indigo-400 shrink-0 mt-0.5" />
                <span>{note}</span>
              </div>
            )}

            {url ? (
              <a
                href={url}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-1.5 text-xs text-indigo-400 hover:text-indigo-300 font-mono truncate hover:underline bg-indigo-950/40 p-1.5 rounded-lg border border-indigo-900/50"
              >
                <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{url}</span>
              </a>
            ) : (
              <div className="text-[10px] text-neutral-500 font-mono">
                Source: In-text reference
              </div>
            )}

            <div className="pt-2 border-t border-neutral-900 flex items-center justify-between text-[10px]">
              <span className="text-neutral-500">Jotting Source Chip</span>
              <button
                onClick={async () => {
                  const textToCopy = `<cite title="${title || children}"${url ? ` url="${url}"` : ''}${note ? ` note="${note}"` : ''}>${children}</cite>`;
                  await copyContentWithCitationPills(textToCopy, title as string);
                  setCopied(true);
                  setTimeout(() => setCopied(false), 2000);
                }}
                className="text-indigo-400 hover:text-indigo-300 font-bold flex items-center gap-1 cursor-pointer"
              >
                {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                <span>{copied ? 'Copied' : 'Copy Citation'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </span>
  );
};

export const CrossRefPill: React.FC<{ blockId: string; label?: string }> = ({ blockId, label }) => {
  const handleClick = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();

    const cleanId = blockId.replace(/^block-/, '');
    const targetEl = document.getElementById(`block-${cleanId}`) || document.getElementById(cleanId) || document.getElementById(blockId);
    if (targetEl) {
      targetEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
      targetEl.classList.add('ring-4', 'ring-cyan-400', 'ring-offset-2', 'ring-offset-black', 'bg-cyan-950/40', 'transition-all', 'duration-300');
      setTimeout(() => {
        targetEl.classList.remove('ring-4', 'ring-cyan-400', 'ring-offset-2', 'ring-offset-black', 'bg-cyan-950/40');
      }, 2500);
    } else {
      console.warn(`Referenced block #${blockId} not found in document`);
    }
  };

  return (
    <button
      type="button"
      onClick={handleClick}
      className="inline-flex items-center gap-1.5 px-2.5 py-0.5 bg-gradient-to-r from-cyan-950 via-indigo-950 to-purple-950 hover:from-cyan-900 hover:to-indigo-900 text-cyan-300 hover:text-cyan-100 border border-cyan-500/50 hover:border-cyan-400 rounded-full text-[11px] font-semibold shadow-sm transition-all cursor-pointer select-none mx-1 my-0.5 active:scale-95"
      title={`Click to jump to block #${blockId}`}
    >
      <Link2 className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
      <span className="font-mono">{label || `Ref #${blockId.slice(0, 8)}`}</span>
    </button>
  );
};

// Converts CSS string properties from HTML / rehype into valid React.CSSProperties
export function parseCssStyle(styleInput: any): React.CSSProperties {
  if (!styleInput) return {};
  if (typeof styleInput === 'object' && !Array.isArray(styleInput)) {
    return styleInput;
  }
  if (typeof styleInput !== 'string') return {};

  const styleObj: Record<string, string> = {};
  const rules = styleInput.split(';');
  for (const rule of rules) {
    const colonIdx = rule.indexOf(':');
    if (colonIdx === -1) continue;
    const rawKey = rule.slice(0, colonIdx).trim().toLowerCase();
    const rawVal = rule.slice(colonIdx + 1).trim();
    if (!rawKey || !rawVal) continue;

    const camelKey = rawKey.replace(/-([a-z])/g, (_, char) => char.toUpperCase());
    styleObj[camelKey] = rawVal;
  }
  return styleObj as React.CSSProperties;
}

// Clean empty tags while keeping inline style spans, cite and citation tags
export function cleanRawMarkup(rawText: string): string {
  if (!rawText) return '';
  
  let cleaned = normalizeCodeFences(rawText);

  // Mask fenced and inline code blocks before cleaning markdown/HTML prose tokens
  const preservedCode: string[] = [];
  cleaned = cleaned.replace(/(````[\s\S]*?````|```[\s\S]*?```|'''[\s\S]*?'''|`[^`\n]+?`)/g, (match) => {
    const token = `CLEANMARKUPCODE${preservedCode.length}ENDTOKEN`;
    preservedCode.push(match);
    return token;
  });

  // Mask math blocks ($$...$$ and $...$) before prose highlight/comment replacements so math with == or %% isn't corrupted
  const preservedMath: string[] = [];
  cleaned = cleaned.replace(
    /(\$\$[\s\S]*?\$\$|(?<!\\)\$(?!\s)(?:\\\$|[^$\n])+?(?<!\s|\\|\$)\$|(?<!\\)\$(?!\$)(?:\\\$|[^$\n])*?(?:\\[a-zA-Z]+|[\^_{}=<>±×÷≈≤≥∞∂∇∫∑∏√α-ωΑ-Ω])(?:\\\$|[^$\n])*?(?<!\\|\$)\$)/g,
    (match) => {
      const token = `CLEANMARKUPMATH${preservedMath.length}ENDTOKEN`;
      preservedMath.push(match);
      return token;
    }
  );

  // 1. Remove Jotting hidden comments %%comment%%
  cleaned = cleaned.replace(/%%[\s\S]*?%%/g, '');

  // 2. Convert Jotting highlights ==text== into styled mark tags
  cleaned = cleaned.replace(/==([^\n=]+)==/g, '<mark class="bg-amber-400/30 dark:bg-amber-500/35 text-amber-950 dark:text-amber-100 px-1 py-0.5 rounded font-medium border-b border-amber-500/50">$1</mark>');
  
  // Transform [[ref:blockId|label]] and [[ref:blockId]] into markdown links
  cleaned = cleaned.replace(/\[\[ref:([a-zA-Z0-9\-_]+)(?:\|([^\]]+))?\]\]/g, (_, id, lbl) => {
    const labelText = lbl ? lbl.trim() : `Block #${id.slice(0, 8)}`;
    return `[🔗 ${labelText}](#ref-${id})`;
  });

  // Restore masked math before line-break & delimiter normalization
  cleaned = cleaned.replace(/CLEANMARKUPMATH(\d+)ENDTOKEN/g, (_, idx) => preservedMath[parseInt(idx, 10)] || '');

  // Clean empty tags
  cleaned = cleaned.replace(/<span[^>]*>\s*<\/span>/gi, '');
  cleaned = cleaned.replace(/<font[^>]*>\s*<\/font>/gi, '');
  cleaned = cleaned.replace(/<u>\s*<\/u>/gi, '');
  cleaned = cleaned.replace(/<b>\s*<\/b>/gi, '');
  cleaned = cleaned.replace(/<strong>\s*<\/strong>/gi, '');
  cleaned = cleaned.replace(/<i>\s*<\/i>/gi, '');
  cleaned = cleaned.replace(/\*{4,}/g, '**');

  // Unwrap bold syntax around markdown headings (e.g. **### Heading** -> ### Heading)
  cleaned = cleaned.replace(/(?:^|\n)\s*\*\*([ \t]*#{1,6}\s+[^\n*]+?)\*\*\s*(?=\n|$)/g, '\n\n$1\n\n');

  // Ensure markdown headings (# to ######) start on clean line breaks
  cleaned = cleaned.replace(/<br\s*\/?>\s*(#{1,6}\s+)/gi, '\n\n$1');
  cleaned = cleaned.replace(/([^\n])\s{1,}(#{1,6}\s+[^\n]+)/g, '$1\n\n$2');

  // Convert Unicode bullet characters (both line-start and flattened inline "• item") to proper Markdown lists
  cleaned = cleaned.replace(/(?:^|\n)[ \t]*•[ \t]+/g, '\n- ');
  cleaned = cleaned.replace(/([^\n])\s+•\s+/g, '$1\n- ');

  // Collapse accidental blank lines inside Markdown tables outside code blocks before prose hard-break pass
  cleaned = normalizeMarkdownTables(cleaned);

  // Preserve single newlines as Markdown hard line breaks inside regular prose (skipping headings, lists, blockquotes, tables, math)
  const isStandaloneMathLine = (s: string) =>
    /^(\$\$[\s\S]+\$\$|\$(?!\s)[^$\n]+(?<!\s)\$|\\\[[\s\S]+\\\]|\\\([\s\S]+\\\))$/.test(s);

  cleaned = cleaned
    .split('\n')
    .map((line, idx, arr) => {
      if (idx === arr.length - 1) return line;
      const t = line.trim();
      const nextT = (arr[idx + 1] || '').trim();
      if (!t || !nextT) return line;
      const isTablePair =
        t.startsWith('|') ||
        nextT.startsWith('|') ||
        isMarkdownTableSeparatorLine(t) ||
        isMarkdownTableSeparatorLine(nextT) ||
        (t.includes('|') && nextT.includes('|'));
      if (
        /^#{1,6}\s/.test(t) ||
        /^[-*+]\s/.test(t) ||
        /^\d+\.\s/.test(t) ||
        t.startsWith('>') ||
        isTablePair ||
        t.startsWith('$$') ||
        isStandaloneMathLine(t) ||
        t.startsWith('CLEANMARKUPCODE') ||
        /^#{1,6}\s/.test(nextT) ||
        /^[-*+]\s/.test(nextT) ||
        /^\d+\.\s/.test(nextT) ||
        nextT.startsWith('>') ||
        nextT.startsWith('$$') ||
        isStandaloneMathLine(nextT) ||
        nextT.startsWith('CLEANMARKUPCODE')
      ) {
        return line;
      }
      return line.endsWith('  ') ? line : `${line}  `;
    })
    .join('\n');

  // Restore masked code blocks before LaTeX normalization
  cleaned = cleaned.replace(/CLEANMARKUPCODE(\d+)ENDTOKEN/g, (_, idx) => preservedCode[parseInt(idx, 10)] || '');

  // Auto-heal ChatGPT backslash math (\S_1\, \phi\, \phi+d\phi\, circled icons ⓘ)
  cleaned = normalizeLatexDelimiters(cleaned);

  return cleaned;
}

// Helper to escape regex special characters
function escapeRegExp(string: string): string {
  return string.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

interface MathItem {
  token: string;
  raw: string;
  math: string;
  isDisplay: boolean;
  isStandaloneLine?: boolean;
  textColor?: string;
  bgColor?: string;
}

// Helper to auto convert ^x and _x expressions to inline LaTeX math
export function convertSuperscriptsAndSubscriptsToMath(text: string): string {
  if (!text || (!text.includes('^') && !text.includes('_'))) return text;

  // Preserve code blocks, existing math ($$...$$, tight $...$, or space-padded math $...$), and raw LaTeX structural lines
  const preserved: string[] = [];
  let masked = text.replace(
    /(```[\s\S]*?```|`[^`\n]+?`|'''[\s\S]*?'''|\$\$[\s\S]*?\$\$|(?<!\\)\$(?!\s)(?:\\\$|[^$\n])+?(?<!\s|\$|\\)\$|(?<!\\)\$(?!\$)(?:\\\$|[^$\n])*?(?:\\[a-zA-Z]+|[\^_{}=<>±×÷≈≤≥∞∂∇∫∑∏√α-ωΑ-Ω])(?:\\\$|[^$\n])*?(?<!\\|\$)\$)/g,
    (match) => {
      const token = `PRESERVEDTOKEN${preserved.length}ENDTOKEN`;
      preserved.push(match);
      return token;
    }
  );

  // Skip wrapping raw ^/_ sub-pieces on lines that still contain unwrapped LaTeX structural commands (e.g. \frac, \sqrt)
  const linePreserved: string[] = [];
  masked = masked
    .split('\n')
    .map((line) => {
      if (/\\(?:frac|dfrac|tfrac|cfrac|sqrt|boxed|begin|end)\b/.test(line)) {
        const token = `RAWLATEXLINE${linePreserved.length}ENDLINE`;
        linePreserved.push(line);
        return token;
      }
      return line;
    })
    .join('\n');

  const cleanScript = (val: string) => {
    if (val.startsWith('{') && val.endsWith('}')) {
      return val.slice(1, -1);
    }
    return val;
  };

  // Supports up to 2 levels of nested braces so e^{h\nu/k_{BT}} is never split at the inner '}'
  const balancedBraces = '\\{(?:[^{}\\n]|\\{(?:[^{}\\n]|\\{[^{}\\n]*\\})*\\})+\\}';

  // 1. Combined Subscript & Superscript on a variable (e.g., x_1^2, x_{i}^{n})
  masked = masked.replace(
    new RegExp(
      `(?<![\\$\\w\\\\])([a-zA-Z])(?:_(${balancedBraces}|[a-zA-Z0-9]+))(?:(?:\\^|\\\\\\^)(${balancedBraces}|[a-zA-Z0-9\\+\\-]+))`,
      'g'
    ),
    (_, base, sub, sup) => `$${base}_{${cleanScript(sub)}}^{${cleanScript(sup)}}$`
  );

  // 2. Combined Superscript & Subscript on a variable (e.g., x^2_1, x^{2}_{1})
  masked = masked.replace(
    new RegExp(
      `(?<![\\$\\w\\\\])([a-zA-Z])(?:(?:\\^|\\\\\\^)(${balancedBraces}|[a-zA-Z0-9\\+\\-]+))(?:_(${balancedBraces}|[a-zA-Z0-9]+))`,
      'g'
    ),
    (_, base, sup, sub) => `$${base}_{${cleanScript(sub)}}^{${cleanScript(sup)}}$`
  );

  // 3. Base + Superscript (e.g., x^2, r^3, 10^19, 10^-3, (a+b)^2, e^{a/b_{c}})
  masked = masked.replace(
    new RegExp(
      `(?<![\\$\\w\\\\])([a-zA-Z0-9]+|\\([^)\\n]+\\))(?:\\^|\\\\\\^)(${balancedBraces}|[a-zA-Z0-9\\+\\-]+)`,
      'g'
    ),
    (_, base, sup) => `$${base}^{${cleanScript(sup)}}$`
  );

  // 4. Base + Subscript (e.g., x_1, S_1, x_i, a_n, v_0, k_{BT})
  masked = masked.replace(
    new RegExp(`(?<![\\$\\w\\\\])([a-zA-Z])_(${balancedBraces}|[a-zA-Z0-9]+)(?![\\w])`, 'g'),
    (_, base, sub) => `$${base}_{${cleanScript(sub)}}$`
  );

  // Restore raw LaTeX lines & preserved tokens
  masked = masked.replace(/RAWLATEXLINE(\d+)ENDLINE/g, (_, idx) => linePreserved[parseInt(idx, 10)] || '');
  masked = masked.replace(/PRESERVEDTOKEN(\d+)ENDTOKEN/g, (_, idx) => {
    return preserved[parseInt(idx, 10)] || '';
  });

  return masked;
}

// Extract LaTeX formulas ($...$ or $$...$$) and replace with tokens before markdown parsing
function extractMathAndReplaceWithTokens(content: string, disableStandaloneCenter: boolean = false) {
  const mathStore: MathItem[] = [];
  if (!content) {
    return { maskedContent: '', mathStore };
  }

  // Normalize ChatGPT backslash notation and standard LaTeX bracket delimiters \[...\] and \(...\)
  const normalizedContent = normalizeLatexDelimiters(content || '');

  // Auto-convert ^x and _x expressions to inline LaTeX math
  const processedContent = convertSuperscriptsAndSubscriptsToMath(normalizedContent);

  if (!processedContent.includes('$')) {
    return { maskedContent: processedContent, mathStore };
  }

  // Mask code blocks so math delimiters inside code are preserved
  const codeBlocks: string[] = [];
  let masked = processedContent.replace(/(````[\s\S]*?````|```[\s\S]*?```|'''[\s\S]*?'''|`[^`\n]+?`)/g, (match) => {
    const codeToken = `CODEBLOCKTOKEN${codeBlocks.length}ENDTOKEN`;
    codeBlocks.push(match);
    return codeToken;
  });

  // Regex for LaTeX formulas: Display math $$ ... $$ or Inline math $ ... $ (tight or space-padded containing LaTeX/math syntax)
  // Note: Display math must not span across markdown headings (#), and inline math must not span newlines
  const latexRegex =
    /(\$\$(?:(?!\n\s*#{1,6}\s)[\s\S])+?\$\$|(?<!\\)\$(?!\s)(?:\\\$|[^\$\n\r])+?(?<!\s|\$|\\)\$|(?<!\\)\$(?!\$)(?:\\\$|[^\$\n\r])*?(?:\\[a-zA-Z]+|[\^_{}=<>~±×÷≈≤≥∞∂∇∫∑∏√α-ωΑ-Ω])(?:\\\$|[^\$\n\r])*?(?<!\\|\$)\$)/g;

  let tokenIndex = 0;
  masked = masked.replace(latexRegex, (match) => {
    const isDisplay = match.startsWith('$$') && match.endsWith('$$');
    let math = isDisplay ? match.slice(2, -2).trim() : match.slice(1, -1).trim();

    if (!math) return '';

    let textColor: string | undefined = undefined;
    let bgColor: string | undefined = undefined;

    // Optional style bracket syntax: $[color1,color2] math$
    const styleMatch = math.match(/^\[(.*?)\]/);
    if (styleMatch) {
      const styleStr = styleMatch[1];
      math = math.slice(styleMatch[0].length).trim();
      const colors = styleStr.split(',');
      if (colors[0]) textColor = colors[0].trim();
      if (colors[1]) bgColor = colors[1].trim();
    }

    const cleanExtractedMath = sanitizeLatexCandidate(math);
    if (!cleanExtractedMath) {
      return '';
    }

    // If text contains natural language words or markdown headings, do not tokenize as math
    if (isNaturalLanguageText(cleanExtractedMath)) {
      return math;
    }

    const token = `LATEXOBJTOKEN${tokenIndex++}ENDTOKEN`;
    const effectiveIsDisplay = isDisplay || requiresDisplayMode(cleanExtractedMath);
    mathStore.push({
      token,
      raw: match,
      math: cleanExtractedMath,
      isDisplay: effectiveIsDisplay,
      textColor,
      bgColor,
    });

    return token;
  });

  // Restore code blocks
  masked = masked.replace(/CODEBLOCKTOKEN(\d+)ENDTOKEN/g, (_, idx) => {
    return codeBlocks[parseInt(idx, 10)] || '';
  });

  // Mark formulas that are the sole element on their entire line so they pull to the center of the page (unless suppressed in headings)
  if (!disableStandaloneCenter) {
    const standaloneTokens = new Set<string>();
    masked.split(/\r?\n/).forEach((line) => {
      const lineMatch = line.trim().match(/^(LATEXOBJTOKEN\d+ENDTOKEN)$/);
      if (lineMatch) {
        standaloneTokens.add(lineMatch[1]);
      }
    });
    mathStore.forEach((item) => {
      if (standaloneTokens.has(item.token)) {
        item.isStandaloneLine = true;
      }
    });
  }

  return { maskedContent: masked, mathStore };
}

const processWikilinksAndTransclusionsInString = (
  partStr: string,
  allDocs?: JotDocument[],
  onSelectDocument?: (docId: string) => void
): React.ReactNode => {
  if (typeof partStr !== 'string') return partStr;

  // Check if string contains [[Wikilink]], ![[Note Transclusion]], or ((Block Transclusion))
  if (!partStr.includes('[[') && !partStr.includes('((')) {
    return partStr;
  }

  // Regex to match ![[Note Title]], [[Title]], or ((blockId))
  const regex = /(\!\[\[.*?\]\]|\[\[.*?\]\]|\(\(.*?\)\))/g;
  const tokens = partStr.split(regex);
  if (tokens.length <= 1) return partStr;

  return tokens.map((token, idx) => {
    if (token.startsWith('![[') && token.endsWith(']]')) {
      // Jotting Transclusion of Note (![[Note Title]])
      const rawInner = token.slice(3, -2).trim();
      const targetTitle = rawInner.split('|')[0].split('#')[0].trim();
      const lookupKey = normalizeJottingLookupKey(rawInner);
      const targetDoc = allDocs?.find((d) => {
        if (d.id === targetTitle) return true;
        if (lookupKey && normalizeJottingLookupKey(d.title || '') === lookupKey) return true;
        if (lookupKey && d.shareSlug && normalizeJottingLookupKey(d.shareSlug) === lookupKey) return true;
        return false;
      });

      return (
        <div
          key={`embed-${idx}`}
          className="my-3 p-3.5 bg-slate-100/90 dark:bg-neutral-900/90 border border-slate-300 dark:border-neutral-800 rounded-2xl shadow-xs font-sans text-left"
        >
          <div className="flex items-center justify-between pb-2 mb-2 border-b border-slate-200 dark:border-neutral-800 text-xs font-bold">
            <span className="flex items-center gap-1.5 text-indigo-600 dark:text-indigo-400">
              <BookOpen className="w-3.5 h-3.5" />
              <span>Transcluded Note: {targetTitle}</span>
            </span>
            {targetDoc && (
              <button
                type="button"
                onClick={() => onSelectDocument && onSelectDocument(targetDoc.id)}
                className="text-[10px] bg-indigo-600 hover:bg-indigo-500 text-white px-2.5 py-0.5 rounded-lg font-bold cursor-pointer transition-colors"
              >
                Open Note →
              </button>
            )}
          </div>
          {targetDoc ? (
            <div className="text-xs text-slate-700 dark:text-neutral-300 space-y-1 max-h-36 overflow-y-auto pr-1">
              {targetDoc.blocks.slice(0, 4).map((b) => (
                <p key={b.id} className="truncate text-slate-600 dark:text-neutral-400">
                  {b.content || 'Untitled block'}
                </p>
              ))}
            </div>
          ) : (
            <div className="text-xs text-amber-600 dark:text-amber-400 italic font-mono">
              Note "{targetTitle}" not found in vault.
            </div>
          )}
        </div>
      );
    } else if (token.startsWith('[[') && token.endsWith(']]')) {
      const targetTitle = token.slice(2, -2).trim();
      if (targetTitle) {
        return (
          <WikilinkPill
            key={`wiki-${idx}`}
            targetTitle={targetTitle}
            allDocs={allDocs || []}
            onSelectDocument={onSelectDocument || (() => {})}
          />
        );
      }
    } else if (token.startsWith('((') && token.endsWith('))')) {
      const blockId = token.slice(2, -2).trim();
      if (blockId) {
        return (
          <TranscludedBlockView
            key={`trans-${idx}`}
            sourceBlockId={blockId}
            allDocs={allDocs || []}
            onSelectDocument={onSelectDocument || (() => {})}
          />
        );
      }
    }
    return token;
  });
};

const renderTextWithMathStore = (
  text: string,
  mathStore: MathItem[],
  fullContent?: string,
  onUpdateContent?: (newVal: string) => void,
  allDocs?: JotDocument[],
  onSelectDocument?: (docId: string) => void
) => {
  if (typeof text !== 'string') return text;

  if (mathStore.length === 0 || !text.includes('LATEXOBJTOKEN')) {
    return processWikilinksAndTransclusionsInString(text, allDocs, onSelectDocument);
  }

  const parts = text.split(/(LATEXOBJTOKEN\d+ENDTOKEN)/g);
  if (parts.length <= 1) {
    return processWikilinksAndTransclusionsInString(text, allDocs, onSelectDocument);
  }

  return parts.map((part, index) => {
    const item = mathStore.find((m) => m.token === part);
    if (item) {
      return (
        <LatexObject
          key={`${item.token}-${index}`}
          math={item.math}
          displayMode={item.isDisplay}
          centered={Boolean(item.isDisplay || item.isStandaloneLine)}
          textColor={item.textColor}
          bgColor={item.bgColor}
          readOnly={!onUpdateContent}
          onUpdateFormula={(newMath, isDisp) => {
            if (onUpdateContent) {
              const baseContent = fullContent ?? '';
              const oldRaw = item.raw;
              const newRaw = (isDisp ?? item.isDisplay) ? `$$${newMath}$$` : `$${newMath}$`;
              if (baseContent.includes(oldRaw)) {
                onUpdateContent(baseContent.replace(oldRaw, () => newRaw));
              } else {
                const normalizedBase = convertSuperscriptsAndSubscriptsToMath(normalizeLatexDelimiters(baseContent));
                if (normalizedBase.includes(oldRaw)) {
                  onUpdateContent(normalizedBase.replace(oldRaw, () => newRaw));
                }
              }
            }
          }}
        />
      );
    }
    return processWikilinksAndTransclusionsInString(part, allDocs, onSelectDocument);
  });
};

const processChildrenWithLatex = (
  children: React.ReactNode,
  mathStore: MathItem[],
  fullContent?: string,
  onUpdateContent?: (newVal: string) => void,
  allDocs?: JotDocument[],
  onSelectDocument?: (docId: string) => void
): React.ReactNode => {
  if (typeof children === 'string') {
    return renderTextWithMathStore(children, mathStore, fullContent, onUpdateContent, allDocs, onSelectDocument);
  }
  if (Array.isArray(children)) {
    return children.map((child, idx) => {
      if (typeof child === 'string') {
        return (
          <React.Fragment key={idx}>
            {renderTextWithMathStore(child, mathStore, fullContent, onUpdateContent, allDocs, onSelectDocument)}
          </React.Fragment>
        );
      }
      if (React.isValidElement(child)) {
        const childProps = child.props as any;
        if (childProps && childProps.children) {
          return React.cloneElement(
            child,
            { key: child.key ?? idx },
            processChildrenWithLatex(childProps.children, mathStore, fullContent, onUpdateContent, allDocs, onSelectDocument)
          );
        }
      }
      return child;
    });
  }
  if (React.isValidElement(children)) {
    const childProps = children.props as any;
    if (childProps && childProps.children) {
      return React.cloneElement(
        children,
        {},
        processChildrenWithLatex(childProps.children, mathStore, fullContent, onUpdateContent, allDocs, onSelectDocument)
      );
    }
  }
  return children;
};

const InteractiveTableWrapper: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [isFocused, setIsFocused] = useState(false);
  const [copiedTsv, setCopiedTsv] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsFocused(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, []);

  const handleCopyTsv = () => {
    const tableEl = containerRef.current?.querySelector('table');
    if (!tableEl) return;
    const tsvLines: string[] = [];
    tableEl.querySelectorAll('tr').forEach((tr) => {
      const row: string[] = [];
      tr.querySelectorAll('th, td').forEach((cell) => {
        row.push((cell.textContent || '').replace(/\s+/g, ' ').trim());
      });
      if (row.length > 0) tsvLines.push(row.join('\t'));
    });
    if (tsvLines.length > 0) {
      navigator.clipboard?.writeText(tsvLines.join('\n')).catch(() => {});
      setCopiedTsv(true);
      setTimeout(() => setCopiedTsv(false), 1800);
    }
  };

  const handleExportCsv = () => {
    const tableEl = containerRef.current?.querySelector('table');
    if (!tableEl) return;
    const csvLines: string[] = [];
    tableEl.querySelectorAll('tr').forEach((tr) => {
      const row: string[] = [];
      tr.querySelectorAll('th, td').forEach((cell) => {
        row.push(`"${(cell.textContent || '').replace(/"/g, '""')}"`);
      });
      if (row.length > 0) csvLines.push(row.join(','));
    });
    const csvString = csvLines.join('\r\n');
    const blob = new Blob([csvString], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', 'table_data_export.csv');
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div
      ref={containerRef}
      onClick={(e) => {
        e.stopPropagation();
        setIsFocused(true);
      }}
      className="my-3 font-sans relative group/table"
    >
      <div
        className={`flex items-center justify-end gap-1.5 mb-1.5 transition-opacity ${
          isFocused ? 'opacity-100' : 'opacity-0 group-hover/table:opacity-100'
        }`}
      >
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            handleCopyTsv();
          }}
          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium bg-slate-100 hover:bg-slate-200 text-slate-700 dark:bg-neutral-900 dark:hover:bg-neutral-800 dark:text-neutral-300 border border-slate-200 dark:border-neutral-800 transition-colors cursor-pointer"
        >
          {copiedTsv ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
          <span>{copiedTsv ? 'Copied' : 'Copy'}</span>
        </button>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            handleExportCsv();
          }}
          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium bg-slate-100 hover:bg-slate-200 text-slate-700 dark:bg-neutral-900 dark:hover:bg-neutral-800 dark:text-neutral-300 border border-slate-200 dark:border-neutral-800 transition-colors cursor-pointer"
        >
          <ArrowDownCircle className="w-3 h-3" />
          <span>CSV</span>
        </button>
      </div>
      <div className="overflow-x-auto rounded-xl border border-slate-200/85 dark:border-white/[0.1] bg-slate-50/50 dark:bg-white/[0.02] select-text interactive-table-target">
        <table className="w-full text-left text-[13px] text-slate-800 dark:text-neutral-200 border-collapse [&_tbody_tr:last-child_td]:border-b-0">
          {children}
        </table>
      </div>
    </div>
  );
};

const PureTableEditor: React.FC<{ safeContent: string; className: string; onUpdateContent?: (newMd: string) => void }> = ({
  safeContent,
  className,
  onUpdateContent,
}) => {
  const [isFocused, setIsFocused] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsFocused(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, []);

  return (
    <div
      ref={containerRef}
      onClick={() => setIsFocused(true)}
      className={`formatted-content-root leading-relaxed text-inherit ${className}`}
    >
      <TableBlock
        content={safeContent}
        isFocused={isFocused}
        onChange={({ content: newMd }) => {
          if (onUpdateContent) {
            onUpdateContent(newMd);
          }
        }}
      />
    </div>
  );
};

const PreCodeBlock: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [copied, setCopied] = useState(false);
  const [showConsole, setShowConsole] = useState(false);
  const [preStdin, setPreStdin] = useState('');
  const [terminalMaximized, setTerminalMaximized] = useState(false);

  let explicitLang = '';
  let rawCode = '';

  const extractRawText = (node: any): string => {
    if (typeof node === 'string') return node;
    if (typeof node === 'number') return String(node);
    if (Array.isArray(node)) return node.map(extractRawText).join('');
    if (React.isValidElement(node) && (node.props as any)?.children !== undefined) {
      return extractRawText((node.props as any).children);
    }
    return '';
  };

  if (React.isValidElement(children)) {
    const props = children.props as any;
    if (props) {
      rawCode = extractRawText(props.children);
      const className = props.className || '';
      const match = className.match(/language-([^\s]+)/);
      if (match) explicitLang = match[1];
    }
  } else {
    rawCode = extractRawText(children);
  }

  const trimmedCode = rawCode.replace(/\n$/, '');
  const isPlainText = isPlainTextContent(trimmedCode, explicitLang);
  const detectedLang = isPlainText ? 'text' : detectCodeLanguage(trimmedCode, explicitLang);
  const displayLabel = getCodeDisplayLabel(detectedLang);
  const runnable = !isPlainText && isLanguageRunnable(detectedLang);
  const highlightedLines = React.useMemo(
    () => (isPlainText ? [] : highlightCodeTokens(trimmedCode, detectedLang)),
    [trimmedCode, detectedLang, isPlainText]
  );

  const runner = useInteractiveCodeRunner({
    language: detectedLang === 'text' ? 'python' : detectedLang,
  });

  const handleCopy = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    navigator.clipboard.writeText(trimmedCode);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleDownload = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const ext = getCodeFileExtension(detectedLang);
    const blob = new Blob([trimmedCode + '\n'], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `snippet.${ext}`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleRunCode = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (runner.isRunning || !trimmedCode.trim()) return;
    setShowConsole(true);
    await runner.runCode(trimmedCode, { stdin: preStdin });
  };

  return (
    <div
      data-keep-dark={!isPlainText ? 'true' : undefined}
      className={`my-2 rounded-2xl overflow-hidden shadow-sm group/code text-left formatted-code-card border ${
        isPlainText
          ? 'bg-slate-50 dark:bg-[#1e1f22] border-slate-200 dark:border-white/[0.08]'
          : 'bg-[#1e1f22] border-white/[0.08]'
      }`}
    >
      {/* Compact Header Bar */}
      <div
        onClick={(e) => e.stopPropagation()}
        onMouseDown={(e) => e.stopPropagation()}
        className="flex items-center justify-between px-4 pt-2.5 pb-1 select-none"
      >
        <div
          className={`flex items-center gap-2 ${
            isPlainText ? 'text-slate-700 dark:text-neutral-200' : 'text-neutral-200'
          }`}
        >
          <Code2
            className={`w-4 h-4 shrink-0 ${
              isPlainText ? 'text-slate-500 dark:text-neutral-400' : 'text-neutral-400'
            }`}
            strokeWidth={1.8}
          />
          <span
            className={`text-[13px] font-medium font-sans tracking-normal ${
              isPlainText ? 'text-slate-800 dark:text-neutral-200' : 'text-neutral-200'
            }`}
          >
            {displayLabel}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          {runnable && (
            runner.isRunning ? (
              <button
                type="button"
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  runner.killProcess();
                }}
                onMouseDown={(e) => e.stopPropagation()}
                title="Stop running process (Ctrl+C)"
                className="p-1 rounded-full text-rose-400 hover:bg-white/[0.08] transition-colors cursor-pointer"
              >
                <Square className="w-[13px] h-[13px] fill-current" />
              </button>
            ) : (
              <button
                type="button"
                onClick={handleRunCode}
                onMouseDown={(e) => e.stopPropagation()}
                title={`Run ${displayLabel} code`}
                className="p-1 rounded-full text-neutral-300 hover:text-[#58a6ff] hover:bg-white/[0.08] transition-colors cursor-pointer"
              >
                <Play className="w-[14px] h-[14px]" strokeWidth={1.9} />
              </button>
            )
          )}

          {runnable && (
            <button
              type="button"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setShowConsole((v) => !v);
              }}
              onMouseDown={(e) => e.stopPropagation()}
              title={showConsole ? 'Hide Terminal' : 'Open Terminal'}
              className={`p-1 rounded-full transition-colors cursor-pointer ${
                showConsole
                  ? 'text-[#58a6ff] bg-white/[0.08]'
                  : 'text-neutral-300 hover:text-white hover:bg-white/[0.08]'
              }`}
            >
              <Terminal className="w-[14px] h-[14px]" strokeWidth={1.8} />
            </button>
          )}

          <button
            type="button"
            onClick={handleDownload}
            onMouseDown={(e) => e.stopPropagation()}
            title={`Download snippet.${getCodeFileExtension(detectedLang)}`}
            className={`p-1 rounded-full transition-colors cursor-pointer ${
              isPlainText
                ? 'text-slate-500 hover:text-slate-900 hover:bg-slate-200/70 dark:text-neutral-300 dark:hover:text-white dark:hover:bg-white/[0.08]'
                : 'text-neutral-300 hover:text-white hover:bg-white/[0.08]'
            }`}
          >
            <ArrowDownCircle className="w-[15px] h-[15px]" strokeWidth={1.75} />
          </button>

          <button
            type="button"
            onClick={handleCopy}
            onMouseDown={(e) => e.stopPropagation()}
            title={copied ? 'Copied' : isPlainText ? 'Copy text' : 'Copy code'}
            className={`p-1 rounded-full transition-colors cursor-pointer ${
              isPlainText
                ? 'text-slate-500 hover:text-slate-900 hover:bg-slate-200/70 dark:text-neutral-300 dark:hover:text-white dark:hover:bg-white/[0.08]'
                : 'text-neutral-300 hover:text-white hover:bg-white/[0.08]'
            }`}
          >
            {copied ? (
              <Check className="w-[14px] h-[14px] text-emerald-500 dark:text-emerald-400" strokeWidth={2} />
            ) : (
              <Copy className="w-[14px] h-[14px]" strokeWidth={1.75} />
            )}
          </button>
        </div>
      </div>

      {/* Body */}
      <div className="px-4 pb-3 pt-1 overflow-x-auto">
        {isPlainText ? (
          <pre className="m-0 bg-transparent p-0 font-mono text-[13px] leading-[1.45] whitespace-pre-wrap break-words text-slate-900 dark:text-[#e5e7eb]">
            {trimmedCode || children}
          </pre>
        ) : trimmedCode ? (
          <pre className="m-0 bg-transparent p-0 font-mono text-[12.5px] leading-[1.45] whitespace-pre text-[#e5e7eb]">
            {highlightedLines.map((lineTokens, lineIdx) => (
              <React.Fragment key={lineIdx}>
                {lineTokens.length > 0 ? (
                  lineTokens.map((tok, tokIdx) => (
                    <span key={tokIdx} className={tok.className}>
                      {tok.text}
                    </span>
                  ))
                ) : (
                  '\u200B'
                )}
                {lineIdx < highlightedLines.length - 1 ? '\n' : ''}
              </React.Fragment>
            ))}
          </pre>
        ) : (
          <pre className="m-0 bg-transparent p-0 font-mono text-[12.5px] leading-[1.45] whitespace-pre text-[#e5e7eb]">
            {children}
          </pre>
        )}
      </div>

      {/* Inline VS Code Integrated Terminal */}
      {showConsole && (
        <VsCodeTerminal
          entries={runner.entries}
          isRunning={runner.isRunning}
          activePid={runner.activePid}
          sessionId={runner.sessionId}
          language={detectedLang === 'text' ? 'python' : detectedLang}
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
            runner.runCode(trimmedCode, {
              stdin: opts?.stdin ?? preStdin,
              overrideConfig: opts?.overrideConfig,
            })
          }
          onRunShellCommand={(cmd) => runner.runShellCommand(cmd, trimmedCode)}
          onSendStdin={runner.sendStdin}
          onSendEof={runner.sendEof}
          onKillProcess={runner.killProcess}
          onClearTerminal={runner.clearTerminal}
          isMaximized={terminalMaximized}
          onToggleMaximize={() => setTerminalMaximized((v) => !v)}
          onClose={() => setShowConsole(false)}
          heightClassName={terminalMaximized ? 'h-[300px]' : 'min-h-[72px] max-h-[200px]'}
        />
      )}
    </div>
  );
};

const FormattedContentBase: React.FC<FormattedContentProps> = ({
  content,
  className = '',
  sourceUrl,
  sourceTitle,
  allDocs,
  onSelectDocument,
  onUpdateContent,
  disableStandaloneCenter = false,
}) => {
  const safeContent = useMemo(() => cleanRawMarkup(content), [content]);
  const { maskedContent, mathStore } = useMemo(
    () => extractMathAndReplaceWithTokens(safeContent, disableStandaloneCenter),
    [safeContent, disableStandaloneCenter]
  );

  const isPureTable = useMemo(() => isPureMarkdownTable(safeContent), [safeContent]);

  if (isPureTable) {
    return <PureTableEditor safeContent={safeContent} className={className} onUpdateContent={onUpdateContent} />;
  }

  return (
    <div className={`formatted-content-root leading-relaxed text-inherit ${className}`}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        rehypePlugins={[
          rehypeRaw,
          [
            rehypeSanitize,
            {
              ...defaultSchema,
              tagNames: [
                ...(defaultSchema.tagNames || []),
                'span',
                'mark',
                'u',
                's',
                'sub',
                'sup',
                'ins',
                'del',
              ],
              attributes: {
                ...(defaultSchema.attributes || {}),
                '*': [...((defaultSchema.attributes && defaultSchema.attributes['*']) || []), 'className', 'style'],
                a: ['href', 'title', 'target', 'rel'],
                img: ['src', 'alt', 'title', 'width', 'height'],
              },
              protocols: {
                href: ['http', 'https', 'mailto', 'tel'],
                src: ['http', 'https', 'data'],
              },
            },
          ],
        ]}
        components={{
          img: ({ src, alt, title }: any) => {
            return (
              <span className="block my-4 text-center select-none group/img">
                <SmartImage
                  src={src}
                  alt={alt || 'Document Image'}
                  sourceUrl={src}
                  sourceTitle={title || alt}
                  className="max-w-full max-h-[520px] mx-auto rounded-2xl border border-neutral-700/80 shadow-2xl object-contain bg-white transition-transform hover:scale-[1.01]"
                />
                {alt && alt !== 'image' && alt !== 'img' && (
                  <span className="block text-center text-xs text-neutral-400 mt-2 font-sans italic">
                    {alt}
                  </span>
                )}
                {src && /^https?:\/\//i.test(src) && (
                  <ImageSourceBadge imageUrl={src} sourceTitle={title || alt} />
                )}
              </span>
            );
          },
          span: ({ children, style, className, ...props }: any) => {
            const parsedStyle = parseCssStyle(style);
            return (
              <span style={parsedStyle} className={className} {...props}>
                {processChildrenWithLatex(children, mathStore, content, onUpdateContent, allDocs, onSelectDocument)}
              </span>
            );
          },
          p: ({ children, style, ...props }: any) => {
            const parsedStyle = parseCssStyle(style);
            return (
              <span style={parsedStyle} className="block mb-2.5 leading-relaxed" {...props}>
                {processChildrenWithLatex(children, mathStore, content, onUpdateContent, allDocs, onSelectDocument)}
              </span>
            );
          },
          ul: ({ children }: any) => {
            return <ul className="list-disc pl-5 my-2 space-y-1 text-inherit [&_ul]:list-[circle] [&_ul]:my-1 [&_ul_ul]:list-[square]">{children}</ul>;
          },
          ol: ({ children }: any) => {
            return <ol className="list-decimal pl-5 my-2 space-y-1 text-inherit [&_ol]:my-1">{children}</ol>;
          },
          li: ({ children }: any) => {
            return <li className="my-1 leading-relaxed pl-1">{processChildrenWithLatex(children, mathStore, content, onUpdateContent, allDocs, onSelectDocument)}</li>;
          },
          strong: ({ children }: any) => {
            return <strong className="font-semibold text-slate-900 dark:text-white">{processChildrenWithLatex(children, mathStore, content, onUpdateContent, allDocs, onSelectDocument)}</strong>;
          },
          em: ({ children }: any) => {
            return <em className="italic">{processChildrenWithLatex(children, mathStore, content, onUpdateContent, allDocs, onSelectDocument)}</em>;
          },
          h1: ({ children }: any) => {
            return <h1 className="text-2xl font-bold text-slate-900 dark:text-white my-3">{processChildrenWithLatex(children, mathStore, content, onUpdateContent, allDocs, onSelectDocument)}</h1>;
          },
          h2: ({ children }: any) => {
            return <h2 className="text-xl font-bold text-slate-900 dark:text-white my-2.5">{processChildrenWithLatex(children, mathStore, content, onUpdateContent, allDocs, onSelectDocument)}</h2>;
          },
          h3: ({ children }: any) => {
            return <h3 className="text-[17px] font-semibold text-slate-900 dark:text-white mt-4 mb-2">{processChildrenWithLatex(children, mathStore, content, onUpdateContent, allDocs, onSelectDocument)}</h3>;
          },
          h4: ({ children }: any) => {
            return <h4 className="text-base font-semibold text-slate-900 dark:text-neutral-100 my-2">{processChildrenWithLatex(children, mathStore, content, onUpdateContent, allDocs, onSelectDocument)}</h4>;
          },
          h5: ({ children }: any) => {
            return <h5 className="text-sm font-semibold text-slate-800 dark:text-neutral-200 my-1.5">{processChildrenWithLatex(children, mathStore, content, onUpdateContent, allDocs, onSelectDocument)}</h5>;
          },
          h6: ({ children }: any) => {
            return <h6 className="text-xs font-semibold text-slate-600 dark:text-neutral-400 tracking-wide my-1">{processChildrenWithLatex(children, mathStore, content, onUpdateContent, allDocs, onSelectDocument)}</h6>;
          },
          blockquote: ({ children }: any) => {
            const extractStringContent = (node: any): string => {
              if (!node) return '';
              if (typeof node === 'string') return node;
              if (Array.isArray(node)) return node.map(extractStringContent).join('');
              if (React.isValidElement(node)) {
                const props = node.props as any;
                if (props && props.children) return extractStringContent(props.children);
              }
              return '';
            };

            const rawText = extractStringContent(children).trim();
            const calloutMatch = rawText.match(/^\[!([a-zA-Z0-9_\-]+)\]([+\-])?(?:[ \t]+([^\n]*))?/);

            if (calloutMatch) {
              const calloutType = calloutMatch[1];
              const foldState = calloutMatch[2];
              const customTitle = calloutMatch[3] || undefined;

              const bodyText = rawText.replace(/^\[![a-zA-Z0-9_\-]+\][+\-]?(?:[ \t]+[^\n]*)?\n?/, '').trim();

              return (
                <JottingCallout
                  typeStr={calloutType}
                  customTitle={customTitle}
                  isFoldable={foldState === '-' || foldState === '+'}
                  defaultFolded={foldState === '-'}
                >
                  {bodyText
                    ? processChildrenWithLatex(bodyText, mathStore, content, onUpdateContent, allDocs, onSelectDocument)
                    : processChildrenWithLatex(children, mathStore, content, onUpdateContent, allDocs, onSelectDocument)}
                </JottingCallout>
              );
            }

            return (
              <blockquote className="border-l-4 border-indigo-500/60 pl-3 italic my-2 text-slate-700 dark:text-neutral-300">
                {processChildrenWithLatex(children, mathStore, content, onUpdateContent, allDocs, onSelectDocument)}
              </blockquote>
            );
          },
          sup: ({ children }: any) => (
            <sup className="text-[0.75em] font-medium align-super ml-0.5 inline-block">
              {processChildrenWithLatex(children, mathStore, content, onUpdateContent, allDocs, onSelectDocument)}
            </sup>
          ),
          sub: ({ children }: any) => (
            <sub className="text-[0.75em] font-medium align-sub ml-0.5 inline-block">
              {processChildrenWithLatex(children, mathStore, content, onUpdateContent, allDocs, onSelectDocument)}
            </sub>
          ),
          cite: ({ title, url, note, children, ...props }: any) => (
            <CitationChip title={title} url={url} note={note}>
              {children}
            </CitationChip>
          ),
          table: ({ children }: any) => <InteractiveTableWrapper>{children}</InteractiveTableWrapper>,
          thead: ({ children }: any) => (
            <thead className="bg-slate-100/80 dark:bg-white/[0.04] text-slate-900 dark:text-neutral-100 border-b border-slate-200 dark:border-white/[0.12]">
              {children}
            </thead>
          ),
          th: ({ children }: any) => (
            <th
              contentEditable
              suppressContentEditableWarning
              onClick={(e) => e.stopPropagation()}
              onMouseDown={(e) => e.stopPropagation()}
              className="px-4 py-3 font-medium text-[13px] text-slate-800 dark:text-neutral-200 text-left align-top whitespace-nowrap focus:outline-none focus:bg-white/[0.04]"
            >
              {processChildrenWithLatex(children, mathStore, content, onUpdateContent, allDocs, onSelectDocument)}
            </th>
          ),
          td: ({ children }: any) => (
            <td
              contentEditable
              suppressContentEditableWarning
              onClick={(e) => e.stopPropagation()}
              onMouseDown={(e) => e.stopPropagation()}
              className="px-4 py-3 text-[13px] leading-relaxed text-slate-700 dark:text-neutral-200 border-b border-slate-200/70 dark:border-white/[0.08] align-top hover:bg-slate-100/40 dark:hover:bg-white/[0.02] focus:outline-none focus:bg-white/[0.04]"
            >
              {processChildrenWithLatex(children, mathStore, content, onUpdateContent, allDocs, onSelectDocument)}
            </td>
          ),
          a: ({ href, children }: any) => {
            if (href && (href.startsWith('#ref-') || href.startsWith('#block-'))) {
              const targetId = href.replace(/^#(ref|block)-/, '');
              const labelText = typeof children === 'string' ? children.replace(/^🔗\s*/, '') : undefined;
              return <CrossRefPill blockId={targetId} label={labelText} />;
            }
            const rawHref = typeof href === 'string' ? href.trim() : '';
            if (
              rawHref &&
              allDocs &&
              onSelectDocument &&
              !/^(https?:|mailto:|tel:|data:|javascript:|#)/i.test(rawHref)
            ) {
              const lookupKey = normalizeJottingLookupKey(rawHref);
              const matchedDoc = lookupKey
                ? allDocs.find(
                    (d) =>
                      normalizeJottingLookupKey(d.title || '') === lookupKey ||
                      (d.shareSlug && normalizeJottingLookupKey(d.shareSlug) === lookupKey) ||
                      d.id === rawHref
                  )
                : undefined;
              if (matchedDoc) {
                return (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelectDocument(matchedDoc.id);
                    }}
                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 text-indigo-700 dark:bg-indigo-950/70 dark:hover:bg-indigo-900 dark:border-indigo-700/70 dark:text-indigo-200 text-[12px] font-semibold cursor-pointer transition-colors align-baseline"
                    title={`Open linked jotting: ${matchedDoc.title}`}
                  >
                    <Link2 className="w-3 h-3 inline-block shrink-0 text-indigo-600 dark:text-indigo-300" />
                    <span>{children}</span>
                  </button>
                );
              }
            }
            const safeExternalHref = (() => {
              if (!rawHref) return null;
              if (rawHref.startsWith('#')) return rawHref;
              try {
                const parsed = new URL(
                  rawHref,
                  typeof window !== 'undefined' ? window.location.origin : 'https://localhost'
                );
                if (
                  parsed.protocol === 'http:' ||
                  parsed.protocol === 'https:' ||
                  parsed.protocol === 'mailto:'
                ) {
                  return parsed.toString();
                }
              } catch {
                return null;
              }
              return null;
            })();
            if (!safeExternalHref) {
              return <span className="text-slate-600 dark:text-neutral-300 underline decoration-dotted">{children}</span>;
            }
            if (safeExternalHref.startsWith('#')) {
              return (
                <a
                  href={safeExternalHref}
                  className="text-indigo-600 hover:text-indigo-500 dark:text-indigo-400 dark:hover:text-indigo-300 underline underline-offset-2 inline-flex items-center gap-1 font-medium"
                >
                  <span>{children}</span>
                </a>
              );
            }
            const flattenChildText = (node: any): string => {
              if (!node) return '';
              if (typeof node === 'string' || typeof node === 'number') return String(node);
              if (Array.isArray(node)) return node.map(flattenChildText).join('');
              if (React.isValidElement(node)) return flattenChildText((node.props as any)?.children);
              return '';
            };
            const rawLabelText = flattenChildText(children).trim();
            const linkInfo = identifyLinkInfo(safeExternalHref, rawLabelText);
            const CategoryIcon =
              linkInfo.category === 'image'
                ? ImageIcon
                : linkInfo.category === 'code'
                ? Code2
                : linkInfo.category === 'paper' || linkInfo.category === 'docs'
                ? BookOpen
                : Globe;
            const showDomainChip =
              linkInfo.hostname &&
              !linkInfo.displayLabel.toLowerCase().includes(linkInfo.hostname.toLowerCase());

            return (
              <a
                href={linkInfo.url || safeExternalHref}
                target="_blank"
                rel="noopener noreferrer"
                title={safeExternalHref}
                className="inline-flex items-center gap-1.5 px-1.5 py-0.5 mx-0.5 rounded-md bg-indigo-500/10 hover:bg-indigo-500/20 border border-indigo-500/25 text-indigo-600 dark:text-indigo-300 hover:text-indigo-500 dark:hover:text-indigo-200 font-medium text-[12px] transition-colors align-baseline"
              >
                <CategoryIcon className="w-3 h-3 shrink-0 opacity-85" />
                {showDomainChip && (
                  <span className="px-1 py-0 rounded bg-indigo-500/15 text-[10px] font-semibold opacity-90 shrink-0">
                    {linkInfo.hostname}
                  </span>
                )}
                <span className="underline decoration-indigo-400/50 underline-offset-2">
                  {linkInfo.isGenericLabel ? linkInfo.displayLabel : children}
                </span>
                <ExternalLink className="w-2.5 h-2.5 shrink-0 opacity-75" />
              </a>
            );
          },
          code: ({ className, children, ...props }: any) => {
            const rawStr = String(children);
            const isInline = !className && !rawStr.includes('\n');
            const codeString = rawStr.trim();

            if (
              className === 'language-chart' ||
              codeString.startsWith('{\n  "type":') ||
              codeString.startsWith('{"type":') ||
              codeString.includes('"type": "bar"') ||
              codeString.includes('"type": "line"') ||
              codeString.includes('"type": "pie"')
            ) {
              return (
                <RenderVisualChart
                  chartJson={codeString}
                  onUpdateChartJson={(newJson) => {
                    if (onUpdateContent && content) {
                      const updated = content.replace(codeString, newJson);
                      onUpdateContent(updated);
                    }
                  }}
                />
              );
            }

            if (isInline) {
              return (
                <code className="bg-slate-100 border border-slate-200 text-slate-800 dark:bg-neutral-800/85 dark:border-neutral-700/60 dark:text-neutral-200 px-1.5 py-0.5 rounded-md font-mono text-[12px]">
                  {children}
                </code>
              );
            }
            return (
              <code className={className} {...props}>
                {children}
              </code>
            );
          },
          pre: PreCodeBlock,
        } as any}
      >
        {maskedContent}
      </ReactMarkdown>

      {/* Anchored Web / PDF Source Badge */}
      {sourceUrl && /^https?:\/\//i.test(sourceUrl.trim()) && (
        <div className="mt-2 pt-1 flex items-center gap-1.5 text-xs text-slate-500 dark:text-neutral-400">
          <span className="text-[10px] uppercase font-bold text-slate-600 dark:text-neutral-500 bg-slate-100 dark:bg-neutral-900 px-1.5 py-0.5 rounded border border-slate-200 dark:border-neutral-800">
            Source Anchor
          </span>
          <a
            href={sourceUrl.trim()}
            target="_blank"
            rel="noopener noreferrer"
            className="text-indigo-600 dark:text-indigo-400 hover:underline flex items-center gap-1 font-mono text-[11px]"
          >
            <span>{sourceTitle || sourceUrl}</span>
            <ExternalLink className="w-3 h-3" />
          </a>
        </div>
      )}
    </div>
  );
};

export const FormattedContent = React.memo(FormattedContentBase, (prev, next) => {
  return (
    prev.content === next.content &&
    prev.className === next.className &&
    prev.sourceUrl === next.sourceUrl &&
    prev.sourceTitle === next.sourceTitle &&
    Boolean(prev.disableStandaloneCenter) === Boolean(next.disableStandaloneCenter) &&
    (prev.allDocs?.length || 0) === (next.allDocs?.length || 0)
  );
});
