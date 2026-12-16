import React, { useState, useRef, useEffect } from 'react';
import {
  Quote,
  Copy,
  Check,
  Sparkles,
  ArrowRightLeft,
  ChevronDown,
  Type,
  Heading1,
  Heading2,
  Heading3,
  Code2,
  AlertCircle,
  CheckSquare,
  Sigma,
  FileText,
} from 'lucide-react';
import { ContentBlock, BlockType, JotDocument } from '../types';
import { FormattedContent } from './FormattedContent';
import { captureClickCaretHint, placeCaretInTextarea, ClickCaretHint } from '../utils/caretUtils';

interface QuoteBlockProps {
  block: ContentBlock;
  isFocused?: boolean;
  onUpdateBlock: (updated: Partial<ContentBlock>) => void;
  onFocus?: () => void;
  onBlur?: () => void;
  onTransformType?: (newType: BlockType, extra?: Partial<ContentBlock>) => void;
  readOnly?: boolean;
  fillHeight?: boolean;
  allDocs?: JotDocument[];
  onSelectDocument?: (docId: string) => void;
}

export const QuoteBlock: React.FC<QuoteBlockProps> = ({
  block,
  isFocused = false,
  onUpdateBlock,
  onFocus,
  onBlur,
  onTransformType,
  readOnly = false,
  fillHeight = false,
  allDocs,
  onSelectDocument,
}) => {
  const [isEditing, setIsEditing] = useState(false);
  const [copied, setCopied] = useState(false);
  const [showTransformMenu, setShowTransformMenu] = useState(false);
  const [isAuthorEditing, setIsAuthorEditing] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const authorInputRef = useRef<HTMLInputElement>(null);
  const pendingCaretHintRef = useRef<ClickCaretHint | null>(null);

  const style = block.quoteStyle || 'bordered';
  const author = block.quoteAuthor || '';

  // Auto-resize textarea and apply pending click caret placement on edit entry
  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
      textareaRef.current.style.height = `${Math.max(48, textareaRef.current.scrollHeight)}px`;
    }
  }, [block.content, isEditing]);

  useEffect(() => {
    if ((isFocused || isEditing) && textareaRef.current && pendingCaretHintRef.current) {
      const hint = pendingCaretHintRef.current;
      pendingCaretHintRef.current = null;
      requestAnimationFrame(() => {
        if (textareaRef.current) {
          placeCaretInTextarea(textareaRef.current, hint);
        }
      });
    }
  }, [isFocused, isEditing]);

  const handleCopyQuote = (e: React.MouseEvent) => {
    e.stopPropagation();
    const content = block.content || '';
    const formattedMarkdown = content
      .split('\n')
      .map((line) => `> ${line}`)
      .join('\n') + (author ? `\n> — ${author}` : '');

    navigator.clipboard.writeText(formattedMarkdown);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const transformOptions: { type: BlockType; label: string; icon: React.ComponentType<{ className?: string }>; extra?: Partial<ContentBlock> }[] = [
    { type: 'paragraph', label: 'Paragraph (Text)', icon: FileText },
    { type: 'heading', label: 'Heading 1', icon: Heading1, extra: { headingLevel: 1 } },
    { type: 'heading', label: 'Heading 2', icon: Heading2, extra: { headingLevel: 2 } },
    { type: 'heading', label: 'Heading 3', icon: Heading3, extra: { headingLevel: 3 } },
    { type: 'callout', label: 'Callout Box (Note)', icon: AlertCircle, extra: { calloutType: 'note' } },
    { type: 'code', label: 'Code Block', icon: Code2, extra: { language: 'python' } },
    { type: 'todo', label: 'To-Do Task', icon: CheckSquare, extra: { checked: false } },
    { type: 'latex', label: 'LaTeX Equation', icon: Sigma },
  ];

  // Visual container styles based on quoteStyle
  const getContainerStyle = () => {
    if (style === 'card') {
      return 'bg-gradient-to-br from-indigo-950/25 via-slate-900/30 to-purple-950/20 border border-indigo-500/30 dark:border-indigo-500/20 rounded-2xl p-5 shadow-lg backdrop-blur-xs';
    }
    if (style === 'editorial') {
      return 'bg-slate-50/50 dark:bg-neutral-900/40 border-y-2 border-indigo-500/40 dark:border-indigo-400/30 py-6 px-4 md:px-8 shadow-sm';
    }
    // Default: 'bordered'
    return 'border-l-4 border-indigo-500/80 dark:border-indigo-400 pl-4 md:pl-5 py-2.5 my-1 bg-indigo-50/15 dark:bg-indigo-950/10 rounded-r-xl';
  };

  if (readOnly) {
    return (
      <div className={`relative group ${fillHeight ? 'my-0 h-full flex-1 flex flex-col justify-between' : 'my-2'} ${getContainerStyle()}`}>
        {style === 'card' && (
          <div className="absolute top-3 right-3 text-indigo-400/30 pointer-events-none">
            <Quote className="w-8 h-8" />
          </div>
        )}
        <div className={`${fillHeight ? 'flex-1 ' : ''}${style === 'editorial' ? 'font-serif text-lg md:text-xl text-center italic text-slate-800 dark:text-neutral-100 leading-relaxed' : 'text-slate-800 dark:text-neutral-200 text-base md:text-lg italic font-normal leading-relaxed'}`}>
          <FormattedContent
            content={block.content || ''}
            allDocs={allDocs}
            onSelectDocument={onSelectDocument}
          />
        </div>
        {author && (
          <div className={`mt-2 text-xs md:text-sm font-medium text-slate-500 dark:text-neutral-400 flex items-center gap-1.5 ${style === 'editorial' ? 'justify-center font-sans tracking-wide uppercase text-[11px]' : ''}`}>
            <span>—</span>
            <span className="font-semibold text-slate-700 dark:text-neutral-300">{author}</span>
          </div>
        )}
      </div>
    );
  }

  return (
    <div
      className={`relative group transition-all duration-200 ${getContainerStyle()} ${
        fillHeight ? '!my-0 h-full flex-1 flex flex-col justify-between' : ''
      } ${
        isFocused ? 'ring-1 ring-indigo-500/50 shadow-md' : ''
      }`}
      onClick={(e) => {
        if (!isEditing) {
          pendingCaretHintRef.current = captureClickCaretHint(e.currentTarget as HTMLElement, e.clientX, e.clientY);
          setIsEditing(true);
          onFocus?.();
        }
      }}
    >
      {/* Top action bar when hovered or focused */}
      <div className="opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-between gap-1 mb-2 pb-1.5 border-b border-white/5">
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-indigo-400">
            <Quote className="w-3.5 h-3.5" />
            <span>Quote Block</span>
          </div>

          {/* Quote Style Selector Pills */}
          <div className="flex items-center gap-0.5 bg-black/40 p-0.5 rounded-lg border border-white/10 text-[10px]">
            {(['bordered', 'card', 'editorial'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onUpdateBlock({ quoteStyle: st });
                }}
                className={`px-2 py-0.5 rounded capitalize font-medium transition-colors cursor-pointer ${
                  style === st
                    ? 'bg-indigo-600 text-white font-bold shadow-xs'
                    : 'text-neutral-400 hover:text-white'
                }`}
                title={`Switch to ${st} quote presentation`}
              >
                {st}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-1">
          {/* Quick Copy Markdown Quote */}
          <button
            type="button"
            onClick={handleCopyQuote}
            className="p-1 hover:bg-neutral-800 text-neutral-400 hover:text-white rounded cursor-pointer flex items-center gap-1 text-[10px]"
            title="Copy as Markdown Quote (> ...)"
          >
            {copied ? (
              <>
                <Check className="w-3 h-3 text-emerald-400" />
                <span className="text-emerald-400 font-bold">Copied</span>
              </>
            ) : (
              <>
                <Copy className="w-3 h-3" />
                <span>Copy</span>
              </>
            )}
          </button>

          {/* Transform Back / Change Type Dropdown */}
          {onTransformType && (
            <div className="relative">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setShowTransformMenu((prev) => !prev);
                }}
                className="px-2 py-0.5 bg-neutral-800 hover:bg-neutral-700 text-neutral-300 hover:text-white rounded-md text-[10px] font-semibold flex items-center gap-1 cursor-pointer transition-colors border border-neutral-700"
                title="Transform this Quote Block into another block type"
              >
                <ArrowRightLeft className="w-3 h-3 text-indigo-400" />
                <span>Transform</span>
                <ChevronDown className="w-2.5 h-2.5 text-neutral-400" />
              </button>

              {showTransformMenu && (
                <div
                  className="absolute right-0 top-6 z-50 bg-[#16171b] border border-neutral-700 rounded-xl p-1.5 shadow-2xl w-48 space-y-0.5 text-xs animate-in fade-in zoom-in-95 duration-100"
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="px-2 py-1 text-[10px] font-bold text-neutral-400 uppercase tracking-wider border-b border-neutral-800">
                    Transform Quote To:
                  </div>
                  {transformOptions.map((opt) => {
                    const Icon = opt.icon;
                    return (
                      <button
                        key={opt.label}
                        type="button"
                        onClick={() => {
                          onTransformType(opt.type, opt.extra);
                          setShowTransformMenu(false);
                        }}
                        className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-neutral-800 text-neutral-200 hover:text-white flex items-center gap-2 cursor-pointer transition-colors text-xs"
                      >
                        <Icon className="w-3.5 h-3.5 text-indigo-400" />
                        <span>{opt.label}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Decorative Quote Icon in Card Mode */}
      {style === 'card' && (
        <div className="absolute top-4 right-4 text-indigo-500/20 pointer-events-none">
          <Quote className="w-10 h-10" />
        </div>
      )}

      {/* Main Quote Content */}
      <div className="w-full relative flex-1">
        {isFocused || isEditing ? (
          <textarea
            ref={textareaRef}
            id={`block-input-${block.id}`}
            value={block.content || ''}
            onChange={(e) => {
              onUpdateBlock({ content: e.target.value });
            }}
            onKeyDown={(e) => {
              // Pressing Escape exits edit mode
              if (e.key === 'Escape') {
                setIsEditing(false);
              }
              // Backspace on completely empty quote content transforms back to paragraph
              if (e.key === 'Backspace' && (!block.content || block.content.trim() === '')) {
                if (onTransformType) {
                  e.preventDefault();
                  onTransformType('paragraph', { content: '' });
                }
              }
            }}
            onFocus={() => {
              setIsEditing(true);
              onFocus?.();
            }}
            onBlur={(e) => {
              const related = e.relatedTarget as HTMLElement | null;
              if (
                window.document.querySelector('[data-ruler-dragging="true"]') ||
                related?.closest('[data-preserve-editor-focus="true"]')
              ) {
                return;
              }
              onBlur?.();
            }}
            placeholder="Type or paste your quote here... (e.g. “The only way to do great work is to love what you do.”)"
            className={`w-full bg-transparent resize-none focus:outline-none leading-relaxed transition-all placeholder:text-neutral-500 dark:placeholder:text-neutral-600 ${
              style === 'editorial'
                ? 'font-serif text-lg md:text-xl text-center italic text-slate-800 dark:text-neutral-100'
                : 'font-normal italic text-base md:text-lg text-slate-800 dark:text-neutral-200'
            }`}
            rows={Math.max(2, (block.content || '').split('\n').length)}
          />
        ) : (
          <div
            className={`cursor-text select-text ${
              style === 'editorial'
                ? 'font-serif text-lg md:text-xl text-center italic text-slate-800 dark:text-neutral-100 leading-relaxed'
                : 'font-normal italic text-base md:text-lg text-slate-800 dark:text-neutral-200 leading-relaxed'
            }`}
          >
            {block.content && block.content.trim().length > 0 ? (
              <FormattedContent
                content={block.content}
                allDocs={allDocs}
                onSelectDocument={onSelectDocument}
                onUpdateContent={(newVal) => onUpdateBlock({ content: newVal })}
              />
            ) : (
              <span className="text-slate-400 dark:text-neutral-500 italic select-none">
                Empty quote block. Click to type quotation...
              </span>
            )}
          </div>
        )}
      </div>

      {/* Attribution / Author Section */}
      <div className={`mt-2.5 pt-1.5 border-t border-white/5 flex items-center gap-2 ${
        style === 'editorial' ? 'justify-center' : 'justify-start'
      }`}>
        <span className="text-slate-400 dark:text-neutral-500 text-xs font-semibold select-none">—</span>
        {isAuthorEditing || author ? (
          <input
            ref={authorInputRef}
            type="text"
            value={author}
            onChange={(e) => onUpdateBlock({ quoteAuthor: e.target.value })}
            onFocus={() => setIsAuthorEditing(true)}
            onBlur={() => {
              if (!author.trim()) setIsAuthorEditing(false);
            }}
            placeholder="Author, Speaker, or Source (optional)..."
            className={`bg-transparent text-xs md:text-sm text-slate-600 dark:text-neutral-300 placeholder:text-neutral-500 focus:outline-none transition-all ${
              style === 'editorial' ? 'text-center font-sans uppercase tracking-wider text-[11px] font-bold text-indigo-400' : 'w-72'
            }`}
          />
        ) : (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setIsAuthorEditing(true);
              setTimeout(() => authorInputRef.current?.focus(), 50);
            }}
            className="text-[11px] text-slate-400 dark:text-neutral-500 hover:text-indigo-400 transition-colors cursor-pointer italic"
          >
            + Add author or citation source
          </button>
        )}
      </div>
    </div>
  );
};
