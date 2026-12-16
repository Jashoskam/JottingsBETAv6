import React, { useState, useRef, useEffect, useMemo } from 'react';
import {
  ChevronUp,
  ChevronDown,
  Plus,
  Trash2,
  ArrowUp,
  ArrowDown,
  Code2,
} from 'lucide-react';
import { ContentBlock, QuestionAccordionItem, JotDocument } from '../types';
import { FormattedContent } from './FormattedContent';
import { ControlledContentEditable } from './ControlledContentEditable';
import { LatexEquationDialog, LatexAnchorRect } from './LatexEquationDialog';
import { LatexAutocompleteMenu } from './LatexAutocompleteMenu';
import { WikilinkAutocompleteMenu } from './WikilinkAutocompleteMenu';
import { captureClickCaretHint, placeCaretInContentEditable, ClickCaretHint } from '../utils/caretUtils';
import { isMarkdownTableSeparatorLine } from '../utils/clipboardParser';

interface QuestionBlockProps {
  block: ContentBlock;
  isFocused?: boolean;
  readOnly?: boolean;
  fillHeight?: boolean;
  allDocs?: JotDocument[];
  currentDocId?: string;
  onSelectDocument?: (docId: string) => void;
  onCreateAndLinkDocument?: (title: string) => void;
  onUpdateBlock: (updated: Partial<ContentBlock>) => void;
  onPasteImage?: (dataUrl: string, file?: File | null) => void;
  onFocus?: () => void;
  onBlur?: () => void;
}

export function normalizeQuestionItems(block: ContentBlock): QuestionAccordionItem[] {
  if (block.questionItems && block.questionItems.length > 0) {
    return block.questionItems;
  }
  const fallbackText = (block.content || '').trim();
  return [
    {
      id: `q-${block.id}-0`,
      question: fallbackText || 'What is this concept and how does it work?',
      subtitle: '',
      answer:
        'Click to write your answer here. Supports **Markdown**, inline `code`, fenced ```code blocks```, ==highlights==, bullet points, links, and LaTeX ($E = mc^2$).',
      isExpanded: true,
    },
  ];
}

export const QuestionBlock: React.FC<QuestionBlockProps> = ({
  block,
  isFocused = false,
  readOnly = false,
  fillHeight = false,
  allDocs,
  currentDocId,
  onSelectDocument,
  onCreateAndLinkDocument,
  onUpdateBlock,
  onPasteImage,
  onFocus,
  onBlur,
}) => {
  const normalizedItems = useMemo(
    () => normalizeQuestionItems(block),
    [block.questionItems, block.content, block.id]
  );
  const [localItems, setLocalItems] = useState<QuestionAccordionItem[]>(normalizedItems);
  const lastEmittedItemsJsonRef = useRef<string>(JSON.stringify(normalizedItems));
  const lastBlockIdRef = useRef<string>(block.id);

  // Keep synced with external/document updates without overwriting in-flight local edits
  useEffect(() => {
    const incomingJson = JSON.stringify(normalizedItems);
    if (lastBlockIdRef.current !== block.id) {
      lastBlockIdRef.current = block.id;
      lastEmittedItemsJsonRef.current = incomingJson;
      setLocalItems(normalizedItems);
      return;
    }
    if (incomingJson === lastEmittedItemsJsonRef.current) {
      return;
    }
    lastEmittedItemsJsonRef.current = incomingJson;
    setLocalItems(normalizedItems);
  }, [normalizedItems, block.id]);

  // Active editing state: { itemId, field: 'question' | 'subtitle' | 'answer', rawSourceOverride?: boolean }
  const [editingTarget, setEditingTarget] = useState<{
    itemId: string;
    field: 'question' | 'subtitle' | 'answer';
    rawSourceOverride?: boolean;
  } | null>(null);

  // LaTeX equation modal state for answer paragraph chips & $$ trigger
  const [latexModalState, setLatexModalState] = useState<{
    isOpen: boolean;
    itemId: string | null;
    initialMath: string;
    originalMath: string | null;
    initialDisplayMode: boolean;
    anchorRect?: LatexAnchorRect | null;
  }>({
    isOpen: false,
    itemId: null,
    initialMath: '',
    originalMath: null,
    initialDisplayMode: false,
    anchorRect: null,
  });

  const [latexAutocompleteState, setLatexAutocompleteState] = useState<{
    isOpen: boolean;
    itemId: string | null;
    searchQuery: string;
    position: { top: number; left: number };
  }>({
    isOpen: false,
    itemId: null,
    searchQuery: '',
    position: { top: 300, left: 300 },
  });

  const [wikilinkAutocompleteState, setWikilinkAutocompleteState] = useState<{
    isOpen: boolean;
    itemId: string | null;
    query: string;
    position: { top: number; left: number };
  }>({
    isOpen: false,
    itemId: null,
    query: '',
    position: { top: 300, left: 300 },
  });

  const inputRef = useRef<HTMLInputElement>(null);
  const pendingCaretHintRef = useRef<ClickCaretHint | null>(null);

  useEffect(() => {
    if (!editingTarget) return;
    if (editingTarget.field === 'answer') {
      const hint = pendingCaretHintRef.current;
      pendingCaretHintRef.current = null;
      const targetId = `q-answer-input-${block.id}-${editingTarget.itemId}`;
      requestAnimationFrame(() => {
        const el = window.document.getElementById(targetId) as HTMLElement | null;
        if (!el) return;
        if (hint) {
          placeCaretInContentEditable(el, hint);
        } else {
          el.focus({ preventScroll: true });
        }
      });
    } else if (
      (editingTarget.field === 'question' || editingTarget.field === 'subtitle') &&
      inputRef.current
    ) {
      inputRef.current.focus();
    }
  }, [editingTarget?.itemId, editingTarget?.field, block.id]);

  const commitItems = (nextItems: QuestionAccordionItem[]) => {
    lastEmittedItemsJsonRef.current = JSON.stringify(nextItems);
    setLocalItems(nextItems);
    const primaryQuestion = nextItems[0]?.question || '';
    onUpdateBlock({
      questionItems: nextItems,
      content: primaryQuestion,
    });
  };

  const updateItem = (itemId: string, patch: Partial<QuestionAccordionItem>) => {
    const nextItems = localItems.map((it) => (it.id === itemId ? { ...it, ...patch } : it));
    commitItems(nextItems);
  };

  const toggleExpand = (itemId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const target = localItems.find((it) => it.id === itemId);
    if (!target) return;
    updateItem(itemId, { isExpanded: !target.isExpanded });
  };

  const handleAddItem = (e: React.MouseEvent) => {
    e.stopPropagation();
    const newId = `q-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const nextItem: QuestionAccordionItem = {
      id: newId,
      question: 'Add follow-up question...',
      subtitle: '',
      answer: 'Write explanation using **Markdown**, `inline code`, fenced ```code blocks```, and $LaTeX$.',
      isExpanded: true,
    };
    const nextItems = [...localItems, nextItem];
    commitItems(nextItems);
    setEditingTarget({ itemId: newId, field: 'question' });
    onFocus?.();
  };

  const handleRemoveItem = (itemId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (localItems.length <= 1) return;
    const nextItems = localItems.filter((it) => it.id !== itemId);
    commitItems(nextItems);
  };

  const handleMoveItem = (index: number, direction: 'up' | 'down', e: React.MouseEvent) => {
    e.stopPropagation();
    const swapIdx = direction === 'up' ? index - 1 : index + 1;
    if (swapIdx < 0 || swapIdx >= localItems.length) return;
    const nextItems = [...localItems];
    [nextItems[index], nextItems[swapIdx]] = [nextItems[swapIdx], nextItems[index]];
    commitItems(nextItems);
  };

  const handleStartEditAnswer = (
    itemId: string,
    e: React.MouseEvent<HTMLElement>,
    rawSourceOverride = false
  ) => {
    if (readOnly) return;
    const targetEl = e.target as HTMLElement;
    if (
      !rawSourceOverride &&
      (targetEl.tagName === 'A' ||
        targetEl.tagName === 'BUTTON' ||
        targetEl.closest('a') ||
        targetEl.closest('button') ||
        targetEl.closest('.group\\/latex') ||
        targetEl.closest('.latex-floating-toolbox') ||
        targetEl.closest('.katex') ||
        targetEl.closest('table') ||
        targetEl.closest('.interactive-table-target'))
    ) {
      return;
    }
    e.stopPropagation();
    pendingCaretHintRef.current = captureClickCaretHint(e.currentTarget, e.clientX, e.clientY);
    setEditingTarget({ itemId, field: 'answer', rawSourceOverride });
    onFocus?.();
  };

  const handleAnswerContentChange = (itemId: string, val: string) => {
    updateItem(itemId, { answer: val });

    // Trigger [[ Wikilink autocomplete for linking to another jotting
    const wikilinkMatch = val.match(/\[\[([^\[\]\n]*)$/);
    if (wikilinkMatch) {
      const targetEl = window.document.getElementById(`q-answer-input-${block.id}-${itemId}`);
      let pos = { top: 300, left: 300 };
      if (targetEl) {
        const rect = targetEl.getBoundingClientRect();
        pos = {
          top: Math.min(rect.bottom + 8, window.innerHeight - 320),
          left: Math.max(rect.left + 16, 80),
        };
      }
      setLatexAutocompleteState((prev) => ({ ...prev, isOpen: false }));
      setWikilinkAutocompleteState({
        isOpen: true,
        itemId,
        query: wikilinkMatch[1],
        position: pos,
      });
      return;
    } else if (wikilinkAutocompleteState.isOpen) {
      setWikilinkAutocompleteState((prev) => ({ ...prev, isOpen: false }));
    }

    // Mirror Paragraph block $$ display-math dialog trigger
    if (val.trim() === '$$' || val.endsWith('$$') || val.endsWith('$$ ')) {
      setLatexAutocompleteState((prev) => ({ ...prev, isOpen: false }));
      let caretRect: LatexAnchorRect | null = null;
      try {
        const targetEl = window.document.getElementById(`q-answer-input-${block.id}-${itemId}`);
        if (targetEl) {
          const br = targetEl.getBoundingClientRect();
          caretRect = { top: br.top, left: br.left, width: br.width, height: br.height, bottom: br.bottom, right: br.right };
        }
      } catch {}
      setLatexModalState({
        isOpen: true,
        itemId,
        initialMath: '\\int_{0}^{\\infty} e^{-x^2} dx = \\frac{\\sqrt{\\pi}}{2}',
        originalMath: null,
        initialDisplayMode: true,
        anchorRect: caretRect,
      });
      return;
    }

    // Mirror Paragraph block $ LaTeX autocomplete trigger
    const match = val.match(/\$([a-zA-Z0-9\\]*)$/);
    if (match && !val.endsWith('$$')) {
      const targetEl = window.document.getElementById(`q-answer-input-${block.id}-${itemId}`);
      let pos = { top: 300, left: 300 };
      if (targetEl) {
        const rect = targetEl.getBoundingClientRect();
        pos = {
          top: Math.min(rect.bottom + 8, window.innerHeight - 300),
          left: Math.max(rect.left + 16, 80),
        };
      }
      setLatexAutocompleteState({
        isOpen: true,
        itemId,
        searchQuery: match[1],
        position: pos,
      });
    } else {
      setLatexAutocompleteState((prev) => ({ ...prev, isOpen: false }));
    }
  };

  const handleSelectAutocompleteSuggestion = (command: string, isDisplay?: boolean) => {
    const targetId = latexAutocompleteState.itemId;
    if (targetId) {
      const item = localItems.find((it) => it.id === targetId);
      if (item) {
        const curContent = item.answer || '';
        const formatted = isDisplay ? `$$${command}$$` : `$${command}$`;
        const updated = curContent.replace(/\$([a-zA-Z0-9\\]*)$/, formatted);
        updateItem(targetId, { answer: updated });
      }
    }
    setLatexAutocompleteState((prev) => ({ ...prev, isOpen: false }));
  };

  const handleInsertLatexFromModal = (math: string, isDisplay: boolean) => {
    const targetId = latexModalState.itemId;
    if (!targetId) return;
    const targetItem = localItems.find((it) => it.id === targetId);
    if (!targetItem) return;

    const formatted = isDisplay ? `$$${math}$$` : `$${math}$`;
    const curAnswer = targetItem.answer || '';

    let nextAnswer = curAnswer;
    if (latexModalState.originalMath) {
      const escaped = latexModalState.originalMath.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const flexEscaped = latexModalState.originalMath
        .trim()
        .split(/\s+/)
        .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
        .join('\\s*');
      const displayRegex = new RegExp(`\\$\\$\\s*${escaped}\\s*\\$\\$`);
      const inlineRegex = new RegExp(`\\$\\s*${escaped}\\s*\\$`);
      const flexDisplayRegex = new RegExp(`\\$\\$\\s*${flexEscaped}\\s*\\$\\$`);
      const flexInlineRegex = new RegExp(`\\$\\s*${flexEscaped}\\s*\\$`);
      if (displayRegex.test(curAnswer)) {
        nextAnswer = curAnswer.replace(displayRegex, formatted);
      } else if (inlineRegex.test(curAnswer)) {
        nextAnswer = curAnswer.replace(inlineRegex, formatted);
      } else if (flexDisplayRegex.test(curAnswer)) {
        nextAnswer = curAnswer.replace(flexDisplayRegex, formatted);
      } else if (flexInlineRegex.test(curAnswer)) {
        nextAnswer = curAnswer.replace(flexInlineRegex, formatted);
      } else if (curAnswer.includes(latexModalState.originalMath)) {
        nextAnswer = curAnswer.replace(latexModalState.originalMath, formatted);
      } else {
        nextAnswer = curAnswer ? `${curAnswer} ${formatted}` : formatted;
      }
    } else if (curAnswer.trim() === '$$') {
      nextAnswer = formatted;
    } else if (curAnswer.endsWith('$$')) {
      nextAnswer = `${curAnswer.slice(0, -2)}${formatted}`;
    } else if (curAnswer.endsWith('$$ ')) {
      nextAnswer = `${curAnswer.slice(0, -3)} ${formatted}`;
    } else {
      nextAnswer = curAnswer ? `${curAnswer} ${formatted}` : formatted;
    }

    updateItem(targetId, { answer: nextAnswer });
    setLatexModalState({
      isOpen: false,
      itemId: null,
      initialMath: '',
      originalMath: null,
      initialDisplayMode: false,
    });
  };

  const handleInputBlur = (e?: any) => {
    const active = window.document.activeElement;
    const related = e?.relatedTarget as HTMLElement | null;
    if (
      window.document.querySelector('[data-ruler-dragging="true"]') ||
      active?.closest('#selection-floating-toolbar') ||
      related?.closest('#selection-floating-toolbar') ||
      active?.closest('[data-preserve-editor-focus="true"]') ||
      related?.closest('[data-preserve-editor-focus="true"]')
    ) {
      return;
    }
    setTimeout(() => {
      const curActive = window.document.activeElement;
      if (
        window.document.querySelector('[data-ruler-dragging="true"]') ||
        curActive?.closest(`#question-block-${block.id}`) ||
        curActive?.closest('#selection-floating-toolbar') ||
        curActive?.closest('[data-preserve-editor-focus="true"]')
      ) {
        return;
      }
      setEditingTarget(null);
      onBlur?.();
    }, 220);
  };

  return (
    <div
      id={`question-block-${block.id}`}
      onClick={() => {
        if (!readOnly) onFocus?.();
      }}
      className={`w-full rounded-2xl border transition-all overflow-hidden ${
        fillHeight ? 'h-full flex-1 flex flex-col justify-between' : ''
      } ${
        isFocused && !readOnly
          ? 'border-indigo-500/60 ring-1 ring-indigo-500/40 shadow-lg'
          : 'border-slate-200/90 dark:border-[#3C4043]/80 shadow-sm'
      } bg-white dark:bg-[#1f2023] text-slate-900 dark:text-[#E8EAED]`}
    >
      <div className={`divide-y divide-slate-200/80 dark:divide-[#3C4043]/80 ${fillHeight ? 'flex-1' : ''}`}>
        {localItems.map((item, idx) => {
          const isExpanded = Boolean(item.isExpanded);
          const isEditingQuestion =
            !readOnly && editingTarget?.itemId === item.id && editingTarget.field === 'question';
          const isEditingSubtitle =
            !readOnly && editingTarget?.itemId === item.id && editingTarget.field === 'subtitle';
          const isEditingAnswer =
            !readOnly && editingTarget?.itemId === item.id && editingTarget.field === 'answer';

          const answerText = item.answer || '';
          const hasRichWidgetPreview =
            (answerText.includes('|') && answerText.split(/\r?\n/).some((l) => isMarkdownTableSeparatorLine(l))) ||
            answerText.includes('"type":') ||
            answerText.includes('```chart') ||
            answerText.includes("'''chart");

          const showRichEditable =
            isEditingAnswer && (!hasRichWidgetPreview || Boolean(editingTarget?.rawSourceOverride));

          const customSubtitle = (item.subtitle || '').trim();
          const visibleSubtitle =
            customSubtitle && customSubtitle.toLowerCase() !== 'overview' ? customSubtitle : '';

          return (
            <div key={item.id} className="group/qitem transition-colors">
              {/* Question Header Row */}
              <div
                onClick={(e) => {
                  if (readOnly) {
                    toggleExpand(item.id, e);
                  } else if (!isExpanded && !isEditingQuestion) {
                    toggleExpand(item.id, e);
                  }
                }}
                className={`px-5 py-4 flex items-center justify-between gap-4 ${
                  readOnly || !isExpanded ? 'cursor-pointer hover:bg-slate-50/70 dark:hover:bg-white/[0.02]' : ''
                } transition-colors`}
              >
                <div className="flex-1 min-w-0">
                  {isEditingQuestion ? (
                    <input
                      ref={inputRef}
                      type="text"
                      value={item.question}
                      onChange={(e) => updateItem(item.id, { question: e.target.value })}
                      onBlur={handleInputBlur}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          setEditingTarget(null);
                          if (!isExpanded) {
                            updateItem(item.id, { isExpanded: true });
                          }
                        } else if (e.key === 'Escape') {
                          setEditingTarget(null);
                        }
                      }}
                      onClick={(e) => e.stopPropagation()}
                      placeholder="Enter question title..."
                      className="w-full bg-slate-100/80 dark:bg-black/40 border border-indigo-500/60 rounded-lg px-2.5 py-1 text-[16px] md:text-[17px] leading-snug font-medium text-slate-900 dark:text-[#E8EAED] focus:outline-none"
                    />
                  ) : (
                    <div
                      onClick={(e) => {
                        if (!readOnly) {
                          e.stopPropagation();
                          setEditingTarget({ itemId: item.id, field: 'question' });
                          onFocus?.();
                        }
                      }}
                      title={readOnly ? (isExpanded ? 'Collapse answer' : 'Expand answer') : 'Click to edit question'}
                      className={`text-[16px] md:text-[17px] leading-snug font-normal text-slate-900 dark:text-[#E8EAED] ${
                        !readOnly ? 'hover:text-indigo-600 dark:hover:text-[#8AB4F8] cursor-text' : ''
                      }`}
                    >
                      {item.question || 'Untitled Question'}
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {/* Edit-mode per-item quick controls */}
                  {!readOnly && (
                    <div className="flex items-center gap-0.5 opacity-0 group-hover/qitem:opacity-100 transition-opacity">
                      {idx > 0 && (
                        <button
                          type="button"
                          onClick={(e) => handleMoveItem(idx, 'up', e)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-slate-800 dark:text-neutral-500 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
                          title="Move question up"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                      )}
                      {idx < localItems.length - 1 && (
                        <button
                          type="button"
                          onClick={(e) => handleMoveItem(idx, 'down', e)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-slate-800 dark:text-neutral-500 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
                          title="Move question down"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                      )}
                      {localItems.length > 1 && (
                        <button
                          type="button"
                          onClick={(e) => handleRemoveItem(item.id, e)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 dark:text-neutral-500 dark:hover:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                          title="Remove question row"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  )}

                  {/* Circular Chevron Toggle Button */}
                  <button
                    type="button"
                    onClick={(e) => toggleExpand(item.id, e)}
                    aria-expanded={isExpanded}
                    aria-label={isExpanded ? 'Collapse question' : 'Expand question'}
                    className="w-8 h-8 rounded-full flex items-center justify-center bg-slate-100 hover:bg-slate-200 text-slate-600 dark:bg-[#303134] dark:hover:bg-[#3C4043] dark:text-[#BDC1C6] transition-colors cursor-pointer shrink-0"
                  >
                    {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {/* Expanded Answer Body */}
              {isExpanded && (
                <div className="px-5 pb-5 pt-0.5 space-y-3 animate-in fade-in duration-150">
                  {/* Optional Custom Subtitle / Source Edit Toggle */}
                  {(visibleSubtitle || (!readOnly && hasRichWidgetPreview)) && (
                    <div className="flex items-center justify-between gap-2">
                      {isEditingSubtitle ? (
                        <div className="flex items-center gap-2 flex-1 max-w-xs">
                          <input
                            ref={inputRef}
                            type="text"
                            value={visibleSubtitle}
                            onChange={(e) => updateItem(item.id, { subtitle: e.target.value })}
                            onBlur={handleInputBlur}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === 'Escape') {
                                setEditingTarget(null);
                              }
                            }}
                            onClick={(e) => e.stopPropagation()}
                            placeholder="Label (optional)..."
                            className="w-full bg-slate-100 dark:bg-black/40 border border-indigo-500/50 rounded-md px-2 py-0.5 text-xs font-medium text-slate-800 dark:text-[#E8EAED] focus:outline-none"
                          />
                        </div>
                      ) : visibleSubtitle ? (
                        <div
                          onClick={(e) => {
                            if (!readOnly) {
                              e.stopPropagation();
                              setEditingTarget({ itemId: item.id, field: 'subtitle' });
                              onFocus?.();
                            }
                          }}
                          className={`inline-flex items-center text-[13px] font-semibold text-slate-800 dark:text-[#E8EAED] ${
                            !readOnly ? 'cursor-text hover:text-indigo-500 dark:hover:text-[#8AB4F8]' : ''
                          }`}
                        >
                          <span>{visibleSubtitle}</span>
                        </div>
                      ) : (
                        <div />
                      )}

                      {!readOnly && hasRichWidgetPreview && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            if (showRichEditable) {
                              setEditingTarget(null);
                            } else {
                              setEditingTarget({ itemId: item.id, field: 'answer', rawSourceOverride: true });
                            }
                          }}
                          className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 hover:text-indigo-600 dark:text-neutral-400 dark:hover:text-[#8AB4F8] cursor-pointer opacity-0 group-hover/qitem:opacity-100 transition-opacity"
                          title={showRichEditable ? 'Preview rendered table/chart' : 'Edit Markdown source'}
                        >
                          <Code2 className="w-3 h-3" />
                          <span>{showRichEditable ? 'Preview' : 'Edit Markdown'}</span>
                        </button>
                      )}
                    </div>
                  )}

                  {/* Full Paragraph-Parity Answer Editor & Renderer */}
                  {showRichEditable ? (
                    <div
                      onClick={(e) => e.stopPropagation()}
                      onKeyDown={(e) => {
                        if (e.key === 'Escape') {
                          e.stopPropagation();
                          setEditingTarget(null);
                        }
                      }}
                      className="rounded-xl border border-indigo-500/40 bg-slate-50/70 dark:bg-black/30 px-3 py-2 transition-colors"
                    >
                      <ControlledContentEditable
                        id={`q-answer-input-${block.id}-${item.id}`}
                        tagName="div"
                        value={answerText}
                        fontSize={block.fontSize || block.styleMetadata?.fontSize}
                        fontFamily={block.fontFamily || block.styleMetadata?.fontFamily}
                        onChange={(val) => handleAnswerContentChange(item.id, val)}
                        onPasteImage={(dataUrl, file) => onPasteImage?.(dataUrl, file)}
                        onChipClick={(math, isDisplay, rect) => {
                          setLatexModalState({
                            isOpen: true,
                            itemId: item.id,
                            initialMath: math,
                            originalMath: math,
                            initialDisplayMode: isDisplay,
                            anchorRect: rect || null,
                          });
                        }}
                        onBlur={handleInputBlur}
                        placeholder="Type Markdown (# headings, **bold**, `inline code`, ```fenced code```, ==highlight==, $LaTeX$, - lists, tables, or paste formatted notes)..."
                        className="w-full bg-transparent text-sm text-slate-800 dark:text-neutral-200 focus:outline-none font-sans leading-relaxed min-h-[2.75rem] select-text [&_h1]:text-2xl [&_h1]:font-bold [&_h1]:text-slate-900 dark:[&_h1]:text-white [&_h1]:my-3 [&_h2]:text-xl [&_h2]:font-bold [&_h2]:text-slate-900 dark:[&_h2]:text-white [&_h2]:my-2.5 [&_h3]:text-lg [&_h3]:font-bold [&_h3]:text-slate-900 dark:[&_h3]:text-white [&_h3]:my-2 [&_h4]:text-base [&_h4]:font-bold [&_h4]:text-indigo-700 dark:[&_h4]:text-indigo-300 [&_h4]:my-2 [&_h5]:text-sm [&_h5]:font-bold [&_h5]:text-indigo-600 dark:[&_h5]:text-indigo-200 [&_h5]:my-1.5 [&_h6]:text-xs [&_h6]:font-bold [&_h6]:text-slate-500 dark:[&_h6]:text-neutral-400 [&_h6]:uppercase [&_h6]:my-1"
                        autoFocus
                      />
                      <div className="mt-1.5 pt-1 border-t border-slate-200/70 dark:border-neutral-800/80 flex items-center justify-between gap-2 text-[10px] text-slate-500 dark:text-neutral-400">
                        <span className="truncate">
                          Markdown, `inline code` (Ctrl+E), ```code blocks```, $LaTeX$, ==highlight==, or select text for formatting toolbar
                        </span>
                        <button
                          type="button"
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={(e) => {
                            e.stopPropagation();
                            setEditingTarget(null);
                          }}
                          className="text-indigo-600 dark:text-[#8AB4F8] font-semibold hover:underline cursor-pointer shrink-0"
                        >
                          Done
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div
                      onClick={(e) => handleStartEditAnswer(item.id, e)}
                      style={{
                        fontSize: block.fontSize || block.styleMetadata?.fontSize,
                        fontFamily: block.fontFamily || block.styleMetadata?.fontFamily,
                      }}
                      className={`text-[14px] md:text-[15px] leading-relaxed text-slate-700 dark:text-[#E8EAED] select-text [&_strong]:text-slate-900 dark:[&_strong]:text-white [&_h1]:text-slate-900 dark:[&_h1]:text-white [&_h2]:text-slate-900 dark:[&_h2]:text-white [&_h3]:text-slate-900 dark:[&_h3]:text-white [&_:not(pre)>code]:bg-slate-100 [&_:not(pre)>code]:border [&_:not(pre)>code]:border-slate-200 [&_:not(pre)>code]:text-slate-800 dark:[&_:not(pre)>code]:bg-neutral-900 dark:[&_:not(pre)>code]:border-neutral-800 dark:[&_:not(pre)>code]:text-indigo-300 [&_:not(pre)>code]:px-1.5 [&_:not(pre)>code]:py-0.5 [&_:not(pre)>code]:rounded [&_mark]:bg-blue-600 [&_mark]:text-white [&_mark]:px-1.5 [&_mark]:py-0.5 [&_mark]:rounded [&_mark]:border-0 [&_a]:text-blue-600 dark:[&_a]:text-[#8AB4F8] ${
                        !readOnly
                          ? 'cursor-text rounded-xl hover:bg-slate-50/70 dark:hover:bg-white/[0.02] p-1 -m-1 transition-colors'
                          : ''
                      }`}
                    >
                      {answerText.trim().length > 0 ? (
                        <FormattedContent
                          content={answerText}
                          allDocs={allDocs}
                          onSelectDocument={onSelectDocument}
                          onUpdateContent={
                            readOnly ? undefined : (newVal) => updateItem(item.id, { answer: newVal })
                          }
                        />
                      ) : (
                        <span className="text-slate-400 dark:text-neutral-500 italic text-sm select-none">
                          Click to write notes, `inline code`, ```code blocks```, equations ($E=mc^2$), tables, or Markdown...
                        </span>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Edit-mode Footer: Add stacked follow-up question */}
      {!readOnly && (
        <div className="px-5 py-2.5 bg-slate-50/70 dark:bg-black/20 border-t border-slate-200/80 dark:border-[#3C4043]/70 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={handleAddItem}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-indigo-600 dark:text-[#BDC1C6] dark:hover:text-[#8AB4F8] px-2.5 py-1 rounded-lg hover:bg-slate-200/60 dark:hover:bg-white/[0.06] transition-colors cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add follow-up question</span>
          </button>
          <span className="text-[11px] text-slate-400 dark:text-neutral-500 hidden sm:inline">
            {localItems.length} {localItems.length === 1 ? 'question' : 'questions'}
          </span>
        </div>
      )}

      {/* LaTeX Equation Editor Modal & $ Autocomplete for Question Answer Chips */}
      {!readOnly && (
        <>
          <LatexEquationDialog
            isOpen={latexModalState.isOpen}
            anchorRect={latexModalState.anchorRect}
            initialMath={latexModalState.initialMath}
            initialDisplayMode={latexModalState.initialDisplayMode}
            isEditing={Boolean(latexModalState.originalMath)}
            onClose={() =>
              setLatexModalState({
                isOpen: false,
                itemId: null,
                initialMath: '',
                originalMath: null,
                initialDisplayMode: false,
                anchorRect: null,
              })
            }
            onInsert={handleInsertLatexFromModal}
          />
          <LatexAutocompleteMenu
            isOpen={latexAutocompleteState.isOpen}
            searchQuery={latexAutocompleteState.searchQuery}
            position={latexAutocompleteState.position}
            onSelect={handleSelectAutocompleteSuggestion}
            onClose={() => setLatexAutocompleteState((prev) => ({ ...prev, isOpen: false }))}
          />
          <WikilinkAutocompleteMenu
            isOpen={wikilinkAutocompleteState.isOpen}
            query={wikilinkAutocompleteState.query}
            position={wikilinkAutocompleteState.position}
            documents={allDocs || []}
            currentDocId={currentDocId}
            onClose={() => setWikilinkAutocompleteState((prev) => ({ ...prev, isOpen: false }))}
            onSelectDocument={(targetDoc) => {
              const targetId = wikilinkAutocompleteState.itemId;
              if (targetId) {
                const item = localItems.find((it) => it.id === targetId);
                if (item) {
                  const cur = item.answer || '';
                  const updated = cur.replace(/\[\[([^\[\]\n]*)$/, `[[${targetDoc.title}]] `);
                  updateItem(targetId, { answer: updated });
                }
              }
              setWikilinkAutocompleteState((prev) => ({ ...prev, isOpen: false }));
            }}
            onCreateAndSelect={
              onCreateAndLinkDocument
                ? (newTitle) => {
                    const targetId = wikilinkAutocompleteState.itemId;
                    if (targetId) {
                      const item = localItems.find((it) => it.id === targetId);
                      if (item) {
                        const cur = item.answer || '';
                        const updated = cur.replace(/\[\[([^\[\]\n]*)$/, `[[${newTitle}]] `);
                        updateItem(targetId, { answer: updated });
                      }
                    }
                    onCreateAndLinkDocument(newTitle);
                    setWikilinkAutocompleteState((prev) => ({ ...prev, isOpen: false }));
                  }
                : undefined
            }
          />
        </>
      )}
    </div>
  );
};
