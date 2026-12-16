import React, { useState, useEffect, useLayoutEffect, useRef, useMemo, useCallback } from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  CheckCircle2,
  AlertTriangle,
  AlertCircle,
  Sparkles,
  Copy,
  Wrench,
  Loader2,
  Zap,
  LayoutGrid,
  Calculator,
  Wand2,
  ArrowDownToLine,
  RotateCcw,
  Search,
  ChevronRight,
  ChevronLeft,
  Trash2,
  X,
} from 'lucide-react';
import { KatexRenderer, KatexElementClickInfo } from './KatexRenderer';
import { validateAndRepairLatex, fetchAiLatexFix, requiresDisplayMode } from '../utils/latexRepair';
import {
  naturalMathToLatex,
  solveLatexEquation,
  trySolveEquationLocally,
  EquationSolveResult,
} from '../utils/latexSolver';
import { LatexAutocompleteMenu } from './LatexAutocompleteMenu';
import { TEMPLATE_GALLERY_DATA, LatexTemplate } from './LatexTemplateGallery';
import { expandLatexShorthand } from '../utils/latexShorthands';

export interface LatexAnchorRect {
  top: number;
  left: number;
  width: number;
  height: number;
  bottom?: number;
  right?: number;
}

export interface LatexEquationDialogProps {
  isOpen: boolean;
  initialMath?: string;
  initialDisplayMode?: boolean;
  isEditing?: boolean;
  anchorRect?: LatexAnchorRect | null;
  onClose: () => void;
  onInsert: (formula: string, isDisplay: boolean) => void;
  onInsertWithSolution?: (formula: string, isDisplay: boolean, solution: EquationSolveResult) => void;
  onDelete?: () => void;
}

interface DocBlurRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

const QUICK_SNIPPET_ITEMS: { label: string; code: string; desc: string }[] = [
  { label: 'a/b', code: '\\frac{}{}', desc: 'Fraction' },
  { label: '√x', code: '\\sqrt{}', desc: 'Square root' },
  { label: 'xⁿ', code: '^{}', desc: 'Power' },
  { label: 'xᵢ', code: '_{}', desc: 'Subscript' },
  { label: '∫ₐᵇ', code: '\\int_{a}^{b} f(x)\\,dx', desc: 'Integral' },
  { label: '∑', code: '\\sum_{i=1}^{n} ', desc: 'Summation' },
  { label: 'lim', code: '\\lim_{x \\to \\infty} ', desc: 'Limit' },
  { label: '∂/∂x', code: '\\frac{\\partial }{\\partial x}', desc: 'Partial' },
  { label: '[ ]', code: '\\boxed{}', desc: 'Boxed' },
  { label: '2×2', code: '\\begin{pmatrix} a & b \\\\ c & d \\end{pmatrix}', desc: 'Matrix' },
  { label: 'Cases', code: '\\begin{cases} x, & x \\ge 0 \\\\ -x, & x < 0 \\end{cases}', desc: 'Piecewise' },
];

const TEMPLATE_FILTER_CATEGORIES = [
  { id: 'all', label: 'All' },
  { id: 'symbols', label: 'Symbols' },
  { id: 'matrices', label: 'Matrices' },
  { id: 'integrals', label: 'Integrals' },
  { id: 'limits', label: 'Limits' },
  { id: 'summations', label: 'Sums' },
  { id: 'algebra', label: 'Algebra' },
  { id: 'physics', label: 'Physics' },
] as const;

export const validateLatex = (mathStr: string, displayMode: boolean) => {
  return validateAndRepairLatex(mathStr, displayMode);
};

interface AnchoredLayoutState {
  useScrollFallback: boolean;
  previewLeft: number;
  previewTop: number;
  topBarLeft: number;
  topBarTop: number;
  bottomLeft: number;
  bottomTop: number;
  anchorCenterX: number;
}

const clamp = (val: number, min: number, max: number) => Math.max(min, Math.min(max, val));

function measureDocumentViewBlurRect(anchorRect?: LatexAnchorRect | null): DocBlurRect | null {
  if (typeof document === 'undefined') return null;

  const areas = Array.from(
    document.querySelectorAll<HTMLElement>('[data-document-scroll-area="true"]')
  );

  let chosenRect: DOMRect | null = null;
  const anchorCenterX = anchorRect ? anchorRect.left + anchorRect.width / 2 : null;
  const anchorCenterY = anchorRect ? anchorRect.top + anchorRect.height / 2 : null;

  for (const el of areas) {
    const r = el.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) continue;
    if (
      anchorCenterX !== null &&
      anchorCenterY !== null &&
      anchorCenterX >= r.left &&
      anchorCenterX <= r.right &&
      anchorCenterY >= r.top &&
      anchorCenterY <= r.bottom
    ) {
      chosenRect = r;
      break;
    }
    if (!chosenRect) chosenRect = r;
  }

  if (!chosenRect) {
    const fallbackCanvas = document.getElementById('main-document-workspace-canvas');
    if (fallbackCanvas) {
      const parentScroll = fallbackCanvas.parentElement?.getBoundingClientRect();
      const canvasRect = fallbackCanvas.getBoundingClientRect();
      const candidate = parentScroll && parentScroll.width > 0 && parentScroll.height > 0 ? parentScroll : canvasRect;
      if (candidate.width > 0 && candidate.height > 0) {
        chosenRect = candidate;
      }
    }
  }

  if (!chosenRect) return null;

  let top = chosenRect.top;
  const rulerEl = document.querySelector<HTMLElement>('[data-document-ruler-bar="true"]');
  if (rulerEl) {
    const rulerRect = rulerEl.getBoundingClientRect();
    const overlapsHorizontally =
      rulerRect.right > chosenRect.left && rulerRect.left < chosenRect.right;
    if (rulerRect.height > 0 && overlapsHorizontally && rulerRect.bottom > top) {
      top = Math.min(chosenRect.bottom, rulerRect.bottom);
    }
  }

  const height = Math.max(0, chosenRect.bottom - top);
  if (height <= 0) return null;

  return {
    top,
    left: chosenRect.left,
    width: chosenRect.width,
    height,
  };
}

export const LatexEquationDialog: React.FC<LatexEquationDialogProps> = ({
  isOpen,
  initialMath = '',
  initialDisplayMode = true,
  isEditing = false,
  anchorRect = null,
  onClose,
  onInsert,
  onInsertWithSolution,
  onDelete,
}) => {
  const [math, setMath] = useState(initialMath);
  const [isDisplay, setIsDisplay] = useState(initialDisplayMode);
  const [copied, setCopied] = useState(false);
  const [checkStatusMessage, setCheckStatusMessage] = useState<string | null>(null);
  const [isAiFixing, setIsAiFixing] = useState(false);
  const [isTemplatesOpen, setIsTemplatesOpen] = useState(false);
  const [templateCategory, setTemplateCategory] = useState<string>('all');
  const [templateSearch, setTemplateSearch] = useState<string>('');
  const [selectedTemplateId, setSelectedTemplateId] = useState<string | null>(null);
  const [shorthandToast, setShorthandToast] = useState<string | null>(null);
  const [activeRange, setActiveRange] = useState<{ start: number; end: number } | null>(null);
  const [isSolverOpen, setIsSolverOpen] = useState(false);
  const [solvePrompt, setSolvePrompt] = useState('');
  const [isSolving, setIsSolving] = useState(false);
  const [solveResult, setSolveResult] = useState<EquationSolveResult | null>(null);
  const [solveError, setSolveError] = useState<string | null>(null);
  const [docBlurRect, setDocBlurRect] = useState<DocBlurRect | null>(() =>
    isOpen ? measureDocumentViewBlurRect(anchorRect) : null
  );

  const [autocomplete, setAutocomplete] = useState<{
    isOpen: boolean;
    query: string;
    position?: { top: number; left: number };
  }>({
    isOpen: false,
    query: '',
  });

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const templatesScrollRef = useRef<HTMLDivElement>(null);
  const topBarRef = useRef<HTMLDivElement>(null);
  const previewRef = useRef<HTMLDivElement>(null);
  const bottomSheetRef = useRef<HTMLDivElement>(null);

  const [layoutCoords, setLayoutCoords] = useState<AnchoredLayoutState | null>(null);

  useEffect(() => {
    if (isOpen) {
      setMath(initialMath);
      setIsDisplay(initialDisplayMode);
      setCheckStatusMessage(null);
      setSolveResult(null);
      setSolveError(null);
      setSolvePrompt('');
      setIsSolverOpen(false);
      setIsTemplatesOpen(false);
      setSelectedTemplateId(null);
      setActiveRange(null);
      setAutocomplete({ isOpen: false, query: '' });
      setTimeout(() => {
        if (textareaRef.current) {
          textareaRef.current.focus();
          if (!isEditing) {
            textareaRef.current.select();
          } else {
            const len = initialMath.length;
            textareaRef.current.setSelectionRange(len, len);
          }
        }
      }, 45);
    } else {
      setLayoutCoords(null);
      setDocBlurRect(null);
    }
  }, [isOpen, initialMath, initialDisplayMode, isEditing]);

  useEffect(() => {
    if (!isOpen) return;
    const onWindowKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !autocomplete.isOpen) {
        e.preventDefault();
        if (isTemplatesOpen) {
          setIsTemplatesOpen(false);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onWindowKeyDown);
    return () => window.removeEventListener('keydown', onWindowKeyDown);
  }, [isOpen, isTemplatesOpen, autocomplete.isOpen, onClose]);

  const filteredTemplates = useMemo(() => {
    const q = templateSearch.trim().toLowerCase();
    return TEMPLATE_GALLERY_DATA.filter((tmpl) => {
      const catMatch = templateCategory === 'all' || tmpl.category === templateCategory;
      const queryMatch =
        !q ||
        tmpl.title.toLowerCase().includes(q) ||
        tmpl.description.toLowerCase().includes(q) ||
        tmpl.latex.toLowerCase().includes(q);
      return catMatch && queryMatch;
    });
  }, [templateCategory, templateSearch]);

  const effectiveDisplay = isDisplay || requiresDisplayMode(math);
  const validation = validateAndRepairLatex(math, effectiveDisplay);
  const hasUnsavedChanges =
    math.trim() !== (initialMath || '').trim() || isDisplay !== initialDisplayMode;
  const instantLocalSolve = trySolveEquationLocally(math);

  const recomputeAnchoredLayout = useCallback(() => {
    if (!isOpen || typeof window === 'undefined') {
      return;
    }

    const measuredBlur = measureDocumentViewBlurRect(anchorRect);
    setDocBlurRect((prev) => {
      if (
        prev &&
        measuredBlur &&
        Math.abs(prev.top - measuredBlur.top) < 0.5 &&
        Math.abs(prev.left - measuredBlur.left) < 0.5 &&
        Math.abs(prev.width - measuredBlur.width) < 0.5 &&
        Math.abs(prev.height - measuredBlur.height) < 0.5
      ) {
        return prev;
      }
      return measuredBlur;
    });

    if (!anchorRect) {
      return;
    }

    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const pad = 10;
    const gap = 8;

    const boundsLeft = measuredBlur ? Math.max(pad, measuredBlur.left + 8) : pad;
    const boundsRight = measuredBlur ? Math.min(vw - pad, measuredBlur.left + measuredBlur.width - 8) : vw - pad;
    const boundsTop = measuredBlur ? Math.max(pad, measuredBlur.top + 8) : pad;
    const boundsBottom = measuredBlur ? Math.min(vh - pad, measuredBlur.top + measuredBlur.height - 8) : vh - pad;

    const topW =
      topBarRef.current?.offsetWidth ||
      Math.min(isTemplatesOpen ? 430 : 340, Math.max(220, boundsRight - boundsLeft));
    const topH = topBarRef.current?.offsetHeight || (isTemplatesOpen ? 196 : 38);
    const prevW = previewRef.current?.offsetWidth || Math.max(100, anchorRect.width + 24);
    const prevH = previewRef.current?.offsetHeight || Math.max(36, anchorRect.height + 14);
    const botW = bottomSheetRef.current?.offsetWidth || Math.min(286, Math.max(220, boundsRight - boundsLeft));
    const botH = bottomSheetRef.current?.offsetHeight || 34;

    const totalNeededHeight = topH + gap + prevH + gap + botH + pad * 2;
    const anchorCenterX = anchorRect.left + anchorRect.width / 2;

    if (totalNeededHeight > vh) {
      setLayoutCoords((prev) => {
        if (prev && prev.useScrollFallback && Math.abs(prev.anchorCenterX - anchorCenterX) < 1) {
          return prev;
        }
        return {
          useScrollFallback: true,
          previewLeft: clamp(anchorCenterX - prevW / 2, boundsLeft, Math.max(boundsLeft, boundsRight - prevW)),
          previewTop: boundsTop,
          topBarLeft: clamp(anchorCenterX - topW / 2, boundsLeft, Math.max(boundsLeft, boundsRight - topW)),
          topBarTop: boundsTop,
          bottomLeft: clamp(anchorCenterX - botW / 2, boundsLeft, Math.max(boundsLeft, boundsRight - botW)),
          bottomTop: boundsTop,
          anchorCenterX,
        };
      });
      return;
    }

    // Keep the focused LaTeX preview pinned RIGHT in the exact spot where the formula lives in the document
    const idealPreviewTop = anchorRect.top - Math.max(0, (prevH - anchorRect.height) / 2);
    const previewTop = clamp(idealPreviewTop, boundsTop, Math.max(boundsTop, boundsBottom - prevH));
    const previewLeft = clamp(
      anchorCenterX - prevW / 2,
      boundsLeft,
      Math.max(boundsLeft, boundsRight - prevW)
    );

    const topBarLeft = clamp(
      anchorCenterX - topW / 2,
      boundsLeft,
      Math.max(boundsLeft, boundsRight - topW)
    );
    const bottomLeft = clamp(
      anchorCenterX - botW / 2,
      boundsLeft,
      Math.max(boundsLeft, boundsRight - botW)
    );

    // Prefer topBar directly above focused formula & bottomDock directly below focused formula.
    // If near top/bottom edge of document pane, flip the colliding bar without moving the formula!
    let topBarTop = previewTop - gap - topH;
    let bottomTop = previewTop + prevH + gap;

    const topFitsAbove = topBarTop >= boundsTop;
    const bottomFitsBelow = bottomTop + botH <= boundsBottom;

    if (!topFitsAbove && previewTop + prevH + gap + topH + gap + botH <= boundsBottom) {
      topBarTop = previewTop + prevH + gap;
      bottomTop = topBarTop + topH + gap;
    } else if (!bottomFitsBelow && previewTop - gap - botH - gap - topH >= boundsTop) {
      bottomTop = previewTop - gap - botH;
      topBarTop = bottomTop - gap - topH;
    } else {
      topBarTop = clamp(topBarTop, pad, Math.max(pad, vh - topH - pad));
      bottomTop = clamp(bottomTop, pad, Math.max(pad, vh - botH - pad));
    }

    setLayoutCoords((prev) => {
      if (
        prev &&
        !prev.useScrollFallback &&
        Math.abs(prev.previewLeft - previewLeft) < 0.5 &&
        Math.abs(prev.previewTop - previewTop) < 0.5 &&
        Math.abs(prev.topBarLeft - topBarLeft) < 0.5 &&
        Math.abs(prev.topBarTop - topBarTop) < 0.5 &&
        Math.abs(prev.bottomLeft - bottomLeft) < 0.5 &&
        Math.abs(prev.bottomTop - bottomTop) < 0.5
      ) {
        return prev;
      }
      return {
        useScrollFallback: false,
        previewLeft,
        previewTop,
        topBarLeft,
        topBarTop,
        bottomLeft,
        bottomTop,
        anchorCenterX,
      };
    });
  }, [isOpen, anchorRect, isTemplatesOpen]);

  useLayoutEffect(() => {
    if (!isOpen) return;
    // Measure synchronously before paint so docBlurRect never flashes full-screen blur
    recomputeAnchoredLayout();
    const raf = requestAnimationFrame(() => {
      recomputeAnchoredLayout();
    });
    return () => cancelAnimationFrame(raf);
  }, [
    isOpen,
    anchorRect,
    math,
    isDisplay,
    isTemplatesOpen,
    isSolverOpen,
    validation.isValid,
    checkStatusMessage,
    solveResult,
    solveError,
    instantLocalSolve?.solution,
    recomputeAnchoredLayout,
  ]);

  useEffect(() => {
    if (!isOpen) return;
    const onViewportChange = () => recomputeAnchoredLayout();
    window.addEventListener('resize', onViewportChange);
    window.addEventListener('scroll', onViewportChange, true);
    return () => {
      window.removeEventListener('resize', onViewportChange);
      window.removeEventListener('scroll', onViewportChange, true);
    };
  }, [isOpen, recomputeAnchoredLayout]);

  if (!isOpen || typeof document === 'undefined') return null;

  const handleKaTeXElementClick = (info: KatexElementClickInfo) => {
    setActiveRange({ start: info.start, end: info.end });
    if (textareaRef.current) {
      textareaRef.current.focus();
      textareaRef.current.setSelectionRange(info.caret, info.caret);
    }
  };

  const updateActiveRangeFromCaret = (caretPos: number, mathStr: string) => {
    if (!mathStr) {
      setActiveRange(null);
      return;
    }
    const lastSub = mathStr.slice(0, caretPos).lastIndexOf('_{');
    const lastSup = mathStr.slice(0, caretPos).lastIndexOf('^{');

    let activeIdx = -1;
    const prefixLen = 2;
    if (lastSub !== -1 && (lastSup === -1 || lastSub > lastSup)) {
      const endBrace = mathStr.indexOf('}', lastSub);
      if (endBrace >= caretPos - 1) activeIdx = lastSub;
    } else if (lastSup !== -1) {
      const endBrace = mathStr.indexOf('}', lastSup);
      if (endBrace >= caretPos - 1) activeIdx = lastSup;
    }

    if (activeIdx !== -1) {
      const endBrace = mathStr.indexOf('}', activeIdx);
      if (endBrace !== -1) {
        setActiveRange({ start: activeIdx + prefixLen, end: endBrace });
        return;
      }
    }
    setActiveRange(null);
  };

  const handleScriptKeyboardNav = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
      e.preventDefault();
      handleSubmit();
      return;
    }

    if (!textareaRef.current) return;
    const textarea = textareaRef.current;
    const caret = textarea.selectionStart;
    const val = math;

    if (e.key === 'ArrowRight' || e.key === 'Tab') {
      const charAtCaret = val[caret];
      const charBeforeCaret = val[caret - 1];

      if (
        charAtCaret === '}' ||
        (charBeforeCaret !== undefined &&
          val.slice(0, caret).lastIndexOf('{') > val.slice(0, caret).lastIndexOf('}'))
      ) {
        const nextBrace = val.indexOf('}', caret);
        if (nextBrace !== -1) {
          e.preventDefault();
          const newCaret = nextBrace + 1;
          textarea.setSelectionRange(newCaret, newCaret);
          updateActiveRangeFromCaret(newCaret, val);
          return;
        }
      }
    } else if (e.key === 'ArrowLeft') {
      if (
        caret > 1 &&
        val[caret - 1] === '{' &&
        (val[caret - 2] === '_' || val[caret - 2] === '^')
      ) {
        e.preventDefault();
        const newCaret = Math.max(0, caret - 2);
        textarea.setSelectionRange(newCaret, newCaret);
        updateActiveRangeFromCaret(newCaret, val);
        return;
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      const supMatch = val.match(/\^\{([^}]*)\}/);
      if (supMatch && supMatch.index !== undefined) {
        const targetCaret = supMatch.index + 2 + supMatch[1].length;
        textarea.setSelectionRange(targetCaret, targetCaret);
        updateActiveRangeFromCaret(targetCaret, val);
      } else {
        const before = val.slice(0, caret);
        const after = val.slice(caret);
        const newMath = `${before}^{}${after}`;
        setMath(newMath);
        setTimeout(() => {
          if (textareaRef.current) {
            const newCaret = caret + 2;
            textareaRef.current.setSelectionRange(newCaret, newCaret);
            updateActiveRangeFromCaret(newCaret, newMath);
          }
        }, 20);
      }
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      const subMatch = val.match(/_\{([^}]*)\}/);
      if (subMatch && subMatch.index !== undefined) {
        const targetCaret = subMatch.index + 2 + subMatch[1].length;
        textarea.setSelectionRange(targetCaret, targetCaret);
        updateActiveRangeFromCaret(targetCaret, val);
      } else {
        const before = val.slice(0, caret);
        const after = val.slice(caret);
        const newMath = `${before}_{}${after}`;
        setMath(newMath);
        setTimeout(() => {
          if (textareaRef.current) {
            const newCaret = caret + 2;
            textareaRef.current.setSelectionRange(newCaret, newCaret);
            updateActiveRangeFromCaret(newCaret, newMath);
          }
        }, 20);
      }
    }
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const rawVal = e.target.value;
    const nativeEvent = e.nativeEvent as InputEvent;
    const lastChar = typeof nativeEvent?.data === 'string' ? nativeEvent.data : '';

    const expansion = expandLatexShorthand(rawVal, lastChar);
    let val = rawVal;
    if (expansion.expanded) {
      val = expansion.text;
      setShorthandToast(`Expanded ${expansion.trigger} → ${expansion.description}`);
      setTimeout(() => setShorthandToast(null), 2600);
    }

    setMath(val);

    const caretPos = e.target.selectionStart || val.length;
    const textBeforeCaret = val.slice(0, caretPos);
    const slashMatch = textBeforeCaret.match(/\\([a-zA-Z0-9]*)$/);

    if (slashMatch && textareaRef.current) {
      const query = slashMatch[1];
      const rect = textareaRef.current.getBoundingClientRect();
      setAutocomplete({
        isOpen: true,
        query: `\\${query}`,
        position: {
          top: Math.min(rect.bottom + 6, window.innerHeight - 280),
          left: Math.max(rect.left, 16),
        },
      });
    } else {
      setAutocomplete((prev) => ({ ...prev, isOpen: false }));
    }
  };

  const handleSelectAutocomplete = (command: string) => {
    if (!textareaRef.current) return;
    const caretPos = textareaRef.current.selectionStart || math.length;
    const textBefore = math.slice(0, caretPos);
    const textAfter = math.slice(caretPos);

    const updatedBefore = textBefore.replace(/\\([a-zA-Z0-9]*)$/, command);
    setMath(updatedBefore + textAfter);
    setAutocomplete({ isOpen: false, query: '' });
  };

  const handleCheckSyntax = () => {
    const res = validateAndRepairLatex(math, effectiveDisplay);
    if (res.isValid) {
      setCheckStatusMessage('Syntax valid');
    } else {
      setCheckStatusMessage(`Error: ${res.error}`);
    }
    setTimeout(() => {
      setCheckStatusMessage(null);
    }, 3000);
  };

  const handleApplyRecommendedFix = () => {
    if (validation.recommendedFix) {
      setMath(validation.recommendedFix);
      setCheckStatusMessage('Applied LaTeX repair');
      setTimeout(() => setCheckStatusMessage(null), 2200);
    }
  };

  const handleTriggerAiFix = async () => {
    if (!validation.error) return;
    setIsAiFixing(true);
    try {
      const result = await fetchAiLatexFix(math, validation.error, effectiveDisplay);
      if (result.recommendedFix) {
        setMath(result.recommendedFix);
        setCheckStatusMessage(result.explanation || 'AI repair applied');
        setTimeout(() => setCheckStatusMessage(null), 2800);
      }
    } catch {
      setCheckStatusMessage('Applied local repair');
      if (validation.recommendedFix) {
        setMath(validation.recommendedFix);
      }
    } finally {
      setIsAiFixing(false);
    }
  };

  const handleInsertSnippet = (presetCode: string) => {
    const el = textareaRef.current;
    if (el && typeof el.selectionStart === 'number') {
      const start = el.selectionStart ?? math.length;
      const end = el.selectionEnd ?? start;
      const selected = math.slice(start, end);
      let codeToInsert = presetCode;
      if (selected && presetCode.includes('{}')) {
        codeToInsert = presetCode.replace('{}', `{${selected}}`);
      }
      const next = math.slice(0, start) + codeToInsert + math.slice(end);
      setMath(next);
      const emptyBraceOffset = codeToInsert.indexOf('{}');
      const nextCaret =
        emptyBraceOffset !== -1 ? start + emptyBraceOffset + 1 : start + codeToInsert.length;
      setTimeout(() => {
        if (textareaRef.current) {
          textareaRef.current.focus();
          textareaRef.current.setSelectionRange(nextCaret, nextCaret);
          updateActiveRangeFromCaret(nextCaret, next);
        }
      }, 10);
      return;
    }
    setMath((prev) => (prev ? `${prev} ${presetCode}` : presetCode));
  };

  const handleApplyTemplate = (tmpl: LatexTemplate) => {
    setSelectedTemplateId(tmpl.id);
    setMath(tmpl.latex);
    if (typeof tmpl.isDisplay === 'boolean') {
      setIsDisplay(tmpl.isDisplay);
    }
    setTimeout(() => {
      if (textareaRef.current) {
        textareaRef.current.focus();
        const len = tmpl.latex.length;
        textareaRef.current.setSelectionRange(len, len);
      }
    }, 20);
  };

  const handleAutoFormatMath = () => {
    const formatted = naturalMathToLatex(math);
    if (formatted && formatted !== math) {
      setMath(formatted);
      setCheckStatusMessage('Formatted LaTeX');
      setTimeout(() => setCheckStatusMessage(null), 2000);
    } else if (validation.recommendedFix) {
      setMath(validation.recommendedFix);
      setCheckStatusMessage('Normalized LaTeX');
      setTimeout(() => setCheckStatusMessage(null), 2000);
    }
  };

  const handleResetEdits = () => {
    setMath(initialMath);
    setIsDisplay(initialDisplayMode);
    setCheckStatusMessage('Restored original');
    setTimeout(() => setCheckStatusMessage(null), 1800);
  };

  const handleSolveEquation = async () => {
    const expr = math.trim();
    if (!expr) return;
    setIsSolving(true);
    setSolveError(null);
    try {
      const res = await solveLatexEquation(expr, solvePrompt);
      setSolveResult(res);
    } catch (err: any) {
      setSolveError(err?.message || 'Unable to solve right now.');
    } finally {
      setIsSolving(false);
    }
  };

  const handleSubmit = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!validation.isValid && validation.recommendedFix) {
      setMath(validation.recommendedFix);
      onInsert(validation.recommendedFix, isDisplay);
      onClose();
      return;
    }
    if (!validation.isValid) {
      handleCheckSyntax();
      return;
    }
    const finalMath = validation.recommendedFix || math.trim() || '\\text{Formula}';
    onInsert(finalMath, isDisplay);
    onClose();
  };

  const handleCopyCode = () => {
    const formatted = effectiveDisplay ? `$$${math}$$` : `$${math}$`;
    navigator.clipboard.writeText(formatted);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };

  const scrollTemplatesBy = (dx: number) => {
    templatesScrollRef.current?.scrollBy({ left: dx, behavior: 'smooth' });
  };

  const isAnchoredExact = Boolean(anchorRect && layoutCoords && !layoutCoords.useScrollFallback);
  const topBarWidth = isTemplatesOpen
    ? 'min(430px, calc(100vw - 24px))'
    : 'min(340px, calc(100vw - 24px))';
  const hasBottomSubCards = Boolean(
    checkStatusMessage ||
      instantLocalSolve ||
      !validation.isValid ||
      isSolverOpen ||
      solveResult ||
      solveError
  );
  const bottomDockMaxWidth = hasBottomSubCards
    ? 'min(340px, calc(100vw - 24px))'
    : 'max-content';

  // Sleek Compact Top Pill: [Templates icon] [LaTeX source] [Icon-only Save & Cancel]
  const topSourceCluster = (
    <div
      ref={topBarRef}
      onClick={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
      style={
        isAnchoredExact && layoutCoords
          ? {
              position: 'fixed',
              left: `${layoutCoords.topBarLeft}px`,
              top: `${layoutCoords.topBarTop}px`,
              width: topBarWidth,
              zIndex: 220,
            }
          : {
              width: topBarWidth,
            }
      }
      className="flex flex-col gap-1.5 latex-imessage-menu-in"
    >
      {/* EXPANDABLE COMPACT FORMULAS STRIP */}
      {isTemplatesOpen && (
        <div className="rounded-xl bg-[#0d0f17]/96 backdrop-blur-xl border border-[#7C78F3]/25 shadow-[0_14px_38px_rgba(0,0,0,0.82)] p-2 space-y-1.5 latex-templates-strip-enter">
          <div className="flex items-center justify-between gap-1.5">
            <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
              {TEMPLATE_FILTER_CATEGORIES.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setTemplateCategory(cat.id)}
                  className={`px-2 py-0.5 rounded-md text-[10px] font-medium transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                    templateCategory === cat.id
                      ? 'bg-active-gradient text-white shadow-[0_2px_10px_rgba(88,85,229,0.4)]'
                      : 'bg-white/[0.05] text-neutral-300 hover:bg-white/[0.1] hover:text-white'
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <div className="relative">
                <Search className="w-2.5 h-2.5 text-neutral-400 absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={templateSearch}
                  onChange={(e) => setTemplateSearch(e.target.value)}
                  placeholder="Filter..."
                  className="w-20 sm:w-24 pl-5.5 pr-1.5 py-0.5 rounded-md bg-[#07080e] border border-white/[0.09] focus:border-[#7C78F3]/75 text-[10px] text-neutral-100 placeholder:text-neutral-500 focus:outline-none"
                />
              </div>
              <button
                type="button"
                onClick={() => scrollTemplatesBy(-200)}
                aria-label="Scroll formulas left"
                className="p-1 rounded-md bg-white/[0.05] hover:bg-white/[0.12] text-neutral-300 hover:text-white transition-colors cursor-pointer"
              >
                <ChevronLeft className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={() => scrollTemplatesBy(200)}
                aria-label="Scroll formulas right"
                className="p-1 rounded-md bg-white/[0.05] hover:bg-white/[0.12] text-neutral-300 hover:text-white transition-colors cursor-pointer"
              >
                <ChevronRight className="w-3 h-3" />
              </button>
            </div>
          </div>

          <div
            ref={templatesScrollRef}
            className="flex items-stretch gap-1.5 overflow-x-auto pb-0.5 snap-x snap-mandatory custom-scrollbar"
          >
            {filteredTemplates.length === 0 ? (
              <div className="w-full py-2 text-center text-[11px] text-neutral-400">
                No formulas matching &ldquo;{templateSearch}&rdquo;
              </div>
            ) : (
              filteredTemplates.map((tmpl) => {
                const isPicked = selectedTemplateId === tmpl.id || math.trim() === tmpl.latex.trim();
                return (
                  <button
                    key={tmpl.id}
                    type="button"
                    onClick={() => handleApplyTemplate(tmpl)}
                    title={`${tmpl.title} — ${tmpl.description}`}
                    className={`snap-start shrink-0 w-32 sm:w-36 text-left rounded-lg p-1.5 border transition-all duration-150 cursor-pointer flex flex-col justify-between gap-1 active:scale-[0.98] ${
                      isPicked
                        ? 'bg-[#5855E5]/20 border-[#7C78F3]/80 shadow-[0_0_16px_rgba(88,85,229,0.28)]'
                        : 'bg-[#08090f]/95 hover:bg-[#121524] border-white/[0.07] hover:border-[#7C78F3]/45'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-[10px] font-medium text-neutral-200 truncate">
                        {tmpl.title}
                      </span>
                      <span className="text-[8px] uppercase tracking-wider font-mono text-[#AFA9FF]/85 shrink-0">
                        {tmpl.category}
                      </span>
                    </div>
                    <div className="min-h-[28px] px-1.5 py-0.5 rounded-md bg-black/55 border border-white/[0.05] flex items-center justify-center overflow-x-auto no-scrollbar text-white">
                      <div className="scale-[0.7] origin-center pointer-events-none">
                        <KatexRenderer
                          math={tmpl.latex}
                          displayMode={false}
                          enableInteractiveEditing={false}
                        />
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>

          <div className="flex items-center gap-1 overflow-x-auto no-scrollbar pt-1 border-t border-white/[0.06]">
            {QUICK_SNIPPET_ITEMS.map((snip) => (
              <button
                key={snip.label}
                type="button"
                onClick={() => handleInsertSnippet(snip.code)}
                title={`${snip.desc}: ${snip.code}`}
                className="px-1.5 py-0.5 rounded-md bg-white/[0.05] hover:bg-[#5855E5]/25 border border-white/[0.07] hover:border-[#7C78F3]/55 text-[10px] font-mono text-neutral-300 hover:text-[#AFA9FF] transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                {snip.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* ULTRA-SLIM TOP SOURCE BAR */}
      <div className="rounded-xl bg-[#0e1018]/96 backdrop-blur-xl border border-[#7C78F3]/25 shadow-[0_12px_32px_rgba(0,0,0,0.78)] p-1 flex items-center gap-1">
        {/* Icon-only Templates Toggle */}
        <button
          type="button"
          onClick={() => setIsTemplatesOpen((v) => !v)}
          aria-expanded={isTemplatesOpen}
          aria-label="Formula templates"
          title="Formula templates"
          className={`w-7 h-7 rounded-lg border flex items-center justify-center transition-all duration-150 active:scale-95 cursor-pointer shrink-0 ${
            isTemplatesOpen
              ? 'bg-active-gradient text-white border-[#AFA9FF]/60 shadow-[0_2px_12px_rgba(88,85,229,0.45)]'
              : 'bg-white/[0.05] hover:bg-white/[0.11] text-[#AFA9FF] hover:text-white border-white/[0.08]'
          }`}
        >
          <LayoutGrid className="w-3.5 h-3.5" />
        </button>

        {/* Compact Equation Source Raw Input */}
        <div className="flex-1 min-w-0 relative flex items-center">
          <textarea
            ref={textareaRef}
            value={math}
            onChange={handleInputChange}
            onKeyDown={handleScriptKeyboardNav}
            onKeyUp={(e) =>
              updateActiveRangeFromCaret((e.target as HTMLTextAreaElement).selectionStart, math)
            }
            onClick={(e) =>
              updateActiveRangeFromCaret((e.target as HTMLTextAreaElement).selectionStart, math)
            }
            onSelect={(e) =>
              updateActiveRangeFromCaret((e.target as HTMLTextAreaElement).selectionStart, math)
            }
            rows={1}
            placeholder="LaTeX source..."
            className={`w-full rounded-lg px-2.5 py-1 text-[11.5px] font-mono leading-snug bg-[#07080e]/95 placeholder:text-neutral-500 focus:outline-none transition-colors duration-150 resize-y min-h-[28px] max-h-[68px] ${
              validation.isValid
                ? 'text-indigo-100 border border-white/[0.08] focus:border-[#7C78F3]/80'
                : 'text-rose-100 border border-rose-500/75 bg-rose-950/25 focus:border-rose-400'
            }`}
          />

          <LatexAutocompleteMenu
            isOpen={autocomplete.isOpen}
            searchQuery={autocomplete.query}
            position={autocomplete.position}
            onSelect={(cmd) => handleSelectAutocomplete(cmd)}
            onClose={() => setAutocomplete((prev) => ({ ...prev, isOpen: false }))}
          />
        </div>

        {/* Icon-Only Save & Cancel Buttons */}
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="submit"
            disabled={!validation.isValid && !validation.recommendedFix}
            aria-label={isEditing ? 'Save formula' : 'Insert formula'}
            title={isEditing ? 'Save (Ctrl+Enter)' : 'Insert (Ctrl+Enter)'}
            className={`w-7 h-7 rounded-lg transition-all duration-150 active:scale-95 flex items-center justify-center cursor-pointer ${
              validation.isValid || validation.recommendedFix
                ? 'bg-active-gradient hover:brightness-110 text-white shadow-[0_2px_12px_rgba(88,85,229,0.48)]'
                : 'bg-white/[0.05] text-neutral-500 cursor-not-allowed'
            }`}
          >
            <Check className="w-3.5 h-3.5 stroke-[2.5]" />
          </button>

          <button
            type="button"
            onClick={onClose}
            aria-label="Cancel"
            title="Cancel (Esc)"
            className="w-7 h-7 rounded-lg bg-white/[0.05] hover:bg-white/[0.12] text-neutral-300 hover:text-white border border-white/[0.08] transition-all duration-150 active:scale-95 flex items-center justify-center cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );

  // Focused In-Place Live LaTeX Preview pinned right where the formula lives in the document
  const elevatedLatexPreview = (
    <div
      ref={previewRef}
      onClick={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
      style={
        isAnchoredExact && layoutCoords
          ? {
              position: 'fixed',
              left: `${layoutCoords.previewLeft}px`,
              top: `${layoutCoords.previewTop}px`,
              minWidth: `${Math.max(96, Math.min((anchorRect?.width || 96) + 20, 320))}px`,
              maxWidth: 'min(720px, calc(100vw - 24px))',
              zIndex: 215,
            }
          : {
              minWidth: '120px',
              maxWidth: 'min(720px, calc(100vw - 24px))',
            }
      }
      className="relative rounded-xl bg-[#0b0d15]/95 backdrop-blur-xl border border-[#7C78F3]/45 ring-1 ring-[#5855E5]/25 shadow-[0_16px_42px_rgba(0,0,0,0.85),0_0_24px_rgba(88,85,229,0.22)] px-3.5 py-2 flex items-center justify-center overflow-x-auto custom-scrollbar text-white latex-imessage-bubble-pop"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 rounded-xl bg-[radial-gradient(circle_at_50%_45%,rgba(88,85,229,0.14),transparent_72%)]"
      />
      <div
        key={`${math}-${effectiveDisplay}`}
        className="relative z-10 latex-preview-settle max-w-full origin-center"
      >
        <KatexRenderer
          math={math || '\\text{Formula}'}
          displayMode={effectiveDisplay}
          onElementClick={handleKaTeXElementClick}
          activeRange={activeRange}
        />
      </div>
    </div>
  );

  // Sleek Single-Row Action Dock directly below the focused formula
  const bottomCompactDock = (
    <div
      ref={bottomSheetRef}
      onClick={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
      style={
        isAnchoredExact && layoutCoords
          ? {
              position: 'fixed',
              left: `${layoutCoords.bottomLeft}px`,
              top: `${layoutCoords.bottomTop}px`,
              maxWidth: bottomDockMaxWidth,
              zIndex: 220,
            }
          : {
              maxWidth: bottomDockMaxWidth,
            }
      }
      className="flex flex-col items-center gap-1.5 latex-imessage-menu-in"
    >
      {/* Compact Single-Row Control Pill */}
      <div className="h-8 px-1.5 rounded-xl bg-[#0f111a]/96 backdrop-blur-xl border border-white/[0.1] shadow-[0_12px_34px_rgba(0,0,0,0.82)] flex items-center gap-1">
        {/* Compact Segmented Mode Switch */}
        <div className="inline-flex p-0.5 rounded-lg bg-[#07080e] border border-white/[0.08] shrink-0">
          <button
            type="button"
            onClick={() => setIsDisplay(false)}
            title="Inline mode ($...$)"
            className={`px-1.5 py-0.5 rounded-md text-[10px] font-semibold transition-all cursor-pointer whitespace-nowrap ${
              !isDisplay
                ? 'bg-active-gradient text-white shadow-[0_1px_8px_rgba(88,85,229,0.45)]'
                : 'text-neutral-400 hover:text-white'
            }`}
          >
            $
          </button>
          <button
            type="button"
            onClick={() => setIsDisplay(true)}
            title="Display mode ($$...$$)"
            className={`px-1.5 py-0.5 rounded-md text-[10px] font-semibold transition-all cursor-pointer whitespace-nowrap ${
              isDisplay
                ? 'bg-active-gradient text-white shadow-[0_1px_8px_rgba(88,85,229,0.45)]'
                : 'text-neutral-400 hover:text-white'
            }`}
          >
            $$
          </button>
        </div>

        <span className="w-px h-4 bg-white/[0.1] mx-0.5 shrink-0" />

        {/* Auto-Format */}
        <button
          type="button"
          onClick={handleAutoFormatMath}
          aria-label="Auto-Format LaTeX"
          title="Auto-Format LaTeX"
          className="w-6 h-6 rounded-lg flex items-center justify-center text-[#AFA9FF] hover:text-white hover:bg-[#5855E5]/20 transition-colors cursor-pointer shrink-0"
        >
          <Wand2 className="w-3.5 h-3.5" />
        </button>

        {/* Check Syntax */}
        <button
          type="button"
          onClick={handleCheckSyntax}
          aria-label="Check Syntax"
          title={validation.isValid ? 'Syntax valid — click to verify' : `Syntax error: ${validation.error}`}
          className="w-6 h-6 rounded-lg flex items-center justify-center hover:bg-white/[0.08] transition-colors cursor-pointer shrink-0"
        >
          {validation.isValid ? (
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
          ) : (
            <AlertCircle className="w-3.5 h-3.5 text-rose-400" />
          )}
        </button>

        {/* Copy LaTeX */}
        <button
          type="button"
          onClick={handleCopyCode}
          aria-label={copied ? 'Copied' : 'Copy LaTeX'}
          title={copied ? 'Copied!' : 'Copy LaTeX'}
          className="w-6 h-6 rounded-lg flex items-center justify-center text-neutral-300 hover:text-white hover:bg-white/[0.08] transition-colors cursor-pointer shrink-0"
        >
          {copied ? (
            <Check className="w-3.5 h-3.5 text-emerald-400" />
          ) : (
            <Copy className="w-3.5 h-3.5" />
          )}
        </button>

        {/* Solve */}
        <button
          type="button"
          onClick={() => setIsSolverOpen((v) => !v)}
          aria-label="Solve Step-by-Step"
          title={instantLocalSolve ? `Solve (= ${instantLocalSolve.solution})` : 'Solve Step-by-Step'}
          className={`h-6 px-1.5 rounded-lg flex items-center justify-center gap-1 transition-colors cursor-pointer shrink-0 ${
            isSolverOpen || solveResult
              ? 'bg-emerald-500/20 text-emerald-300'
              : 'text-emerald-400 hover:bg-emerald-500/15'
          }`}
        >
          <Calculator className="w-3.5 h-3.5" />
        </button>

        {/* Reset (only when modified) */}
        {isEditing && hasUnsavedChanges && (
          <button
            type="button"
            onClick={handleResetEdits}
            aria-label="Reset changes"
            title="Reset to original"
            className="w-6 h-6 rounded-lg flex items-center justify-center text-neutral-300 hover:text-white hover:bg-white/[0.08] transition-colors cursor-pointer shrink-0"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        )}

        {/* Delete */}
        {onDelete && (
          <button
            type="button"
            onClick={() => {
              onDelete();
              onClose();
            }}
            aria-label="Delete formula"
            title="Delete formula"
            className="w-6 h-6 rounded-lg flex items-center justify-center text-rose-400 hover:text-rose-200 hover:bg-rose-500/20 transition-colors cursor-pointer shrink-0"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {/* Conditional Compact Sub-Cards Below Dock */}
      {checkStatusMessage && (
        <div
          className={`w-full px-2.5 py-1 rounded-lg text-[10.5px] font-medium border backdrop-blur-xl flex items-center gap-1.5 latex-panel-reveal ${
            validation.isValid
              ? 'bg-emerald-950/85 border-emerald-500/40 text-emerald-200'
              : 'bg-rose-950/85 border-rose-500/40 text-rose-200'
          }`}
        >
          {validation.isValid ? (
            <CheckCircle2 className="w-3 h-3 text-emerald-400 shrink-0" />
          ) : (
            <AlertTriangle className="w-3 h-3 text-rose-400 shrink-0" />
          )}
          <span className="truncate">{checkStatusMessage}</span>
        </div>
      )}

      {instantLocalSolve && (
        <div className="w-full flex items-center justify-between gap-2 px-2.5 py-1 rounded-lg bg-[#0d1915]/94 backdrop-blur-xl border border-emerald-500/35 text-[10.5px] text-emerald-200 shadow-lg latex-panel-reveal">
          <span className="flex items-center gap-1.5 truncate">
            <Calculator className="w-3 h-3 text-emerald-400 shrink-0" />
            <span className="font-mono tabular-nums truncate">= {instantLocalSolve.solution}</span>
          </span>
          <button
            type="button"
            onClick={() => setMath(`${math.replace(/\s*=\s*$/, '')} = ${instantLocalSolve.solution}`)}
            className="text-[10px] font-semibold text-emerald-200 hover:text-white px-1.5 py-0.5 rounded-md bg-emerald-500/25 hover:bg-emerald-500/40 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            Append
          </button>
        </div>
      )}

      {!validation.isValid && (
        <div className="w-full p-2 rounded-xl bg-[#180d13]/92 backdrop-blur-xl border border-rose-500/45 text-[10.5px] space-y-1.5 shadow-xl latex-panel-reveal">
          <div className="flex items-start gap-1.5 text-rose-200">
            <AlertCircle className="w-3.5 h-3.5 text-rose-400 shrink-0 mt-0.5" />
            <div className="min-w-0">
              <p className="font-semibold text-rose-200">KaTeX Syntax Error</p>
              <p className="font-mono text-[10px] text-rose-300/90 mt-0.5 break-words">
                {validation.error}
              </p>
            </div>
          </div>

          {validation.recommendedFix && (
            <div className="pt-1.5 border-t border-rose-500/20 space-y-1.5">
              <div className="flex items-center justify-between gap-1.5">
                <span className="text-[#AFA9FF] font-medium flex items-center gap-1 text-[10px]">
                  <Wrench className="w-3 h-3" />
                  Suggested repair
                </span>
                {validation.fixExplanation && (
                  <span className="text-[9.5px] text-neutral-300 truncate">
                    {validation.fixExplanation}
                  </span>
                )}
              </div>

              <div className="px-2 py-1 rounded-md bg-black/55 border border-white/[0.08] font-mono text-indigo-200 text-[10px] break-all">
                {validation.recommendedFix}
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleApplyRecommendedFix}
                  className="flex-1 py-1 px-2 bg-active-gradient hover:brightness-110 text-white font-semibold text-[10.5px] rounded-md transition-all flex items-center justify-center gap-1 cursor-pointer"
                >
                  <Zap className="w-3 h-3 fill-white" />
                  <span>Apply Fix</span>
                </button>

                <button
                  type="button"
                  onClick={handleTriggerAiFix}
                  disabled={isAiFixing}
                  className="py-1 px-2 bg-white/[0.08] hover:bg-white/[0.14] text-[#AFA9FF] font-semibold text-[10.5px] rounded-md transition-all flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50"
                >
                  {isAiFixing ? (
                    <>
                      <Loader2 className="w-3 h-3 animate-spin" />
                      <span>Fixing...</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-3 h-3 text-[#7C78F3]" />
                      <span>AI Fix</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {(isSolverOpen || solveResult || solveError) && (
        <div className="w-full p-2 rounded-xl bg-[#0e111a]/96 backdrop-blur-xl border border-[#7C78F3]/25 space-y-1.5 shadow-xl latex-panel-reveal">
          <div className="flex items-center gap-1.5">
            <input
              type="text"
              value={solvePrompt}
              onChange={(e) => setSolvePrompt(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void handleSolveEquation();
                }
              }}
              placeholder="Goal: solve for x, integrate..."
              className="flex-1 min-w-0 bg-black/50 border border-white/[0.1] focus:border-[#7C78F3]/65 rounded-md px-2 py-1 text-[10.5px] text-neutral-200 placeholder:text-neutral-500 focus:outline-none"
            />
            <button
              type="button"
              onClick={() => void handleSolveEquation()}
              disabled={isSolving || !math.trim()}
              className="px-2 py-1 bg-active-gradient hover:brightness-110 disabled:opacity-45 text-white text-[10.5px] font-semibold rounded-md flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
            >
              {isSolving ? (
                <Loader2 className="w-3 h-3 animate-spin" />
              ) : (
                <Calculator className="w-3 h-3" />
              )}
              <span>{isSolving ? '...' : 'Solve'}</span>
            </button>
          </div>

          {solveError && (
            <div className="px-2 py-1 rounded-md bg-rose-500/15 border border-rose-500/30 text-[10.5px] text-rose-200">
              {solveError}
            </div>
          )}

          {solveResult && (
            <div className="rounded-lg border border-emerald-500/30 bg-[#08110c]/90 p-1.5 space-y-1.5 max-h-36 overflow-y-auto custom-scrollbar">
              <div className="flex items-center justify-between gap-1.5 flex-wrap">
                <span className="text-[10.5px] font-semibold text-emerald-300 flex items-center gap-1">
                  <Sparkles className="w-3 h-3" />
                  <span>Solution</span>
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setMath(solveResult.solution)}
                    className="px-1.5 py-0.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-[10px] font-medium cursor-pointer"
                  >
                    Use
                  </button>
                  {onInsertWithSolution && (
                    <button
                      type="button"
                      onClick={() => {
                        onInsertWithSolution(
                          math.trim() || solveResult.originalLatex,
                          isDisplay,
                          solveResult
                        );
                        onClose();
                      }}
                      className="px-1.5 py-0.5 rounded bg-active-gradient hover:brightness-110 text-white text-[10px] font-medium flex items-center gap-1 cursor-pointer"
                    >
                      <ArrowDownToLine className="w-2.5 h-2.5" />
                      <span>Save Steps</span>
                    </button>
                  )}
                </div>
              </div>

              <div className="bg-black/50 border border-emerald-500/20 rounded-md px-2 py-1 overflow-x-auto text-emerald-200 text-xs">
                <KatexRenderer math={solveResult.solution} displayMode={false} />
              </div>

              {solveResult.steps.length > 0 && (
                <div className="space-y-1">
                  {solveResult.steps.map((step) => (
                    <div
                      key={step.stepNumber}
                      className="p-1.5 rounded-md bg-black/40 border border-white/[0.06] space-y-0.5"
                    >
                      <div className="text-[10.5px] font-medium text-neutral-200 tabular-nums">
                        {step.stepNumber}. {step.title}
                      </div>
                      <div className="overflow-x-auto text-indigo-200 text-[10.5px]">
                        <KatexRenderer math={step.latex} displayMode={false} />
                      </div>
                      <p className="text-[10px] text-neutral-400">{step.explanation}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );

  const modalContent = (
    <form
      onSubmit={handleSubmit}
      role="dialog"
      aria-modal="true"
      aria-label={isEditing ? 'Edit LaTeX Equation' : 'LaTeX Equation Spotlight'}
      className={`fixed inset-0 z-[200] bg-transparent ${
        isAnchoredExact ? '' : 'flex items-center justify-center p-3 sm:p-6 overflow-y-auto custom-scrollbar'
      }`}
      onClick={onClose}
    >
      {/* Document-View-Only Blur Backdrop: blurs strictly the document page area while keeping Tab Bar, Sidebars & Ruler completely sharp */}
      {docBlurRect && (
        <div
          aria-hidden="true"
          style={{
            position: 'fixed',
            top: `${docBlurRect.top}px`,
            left: `${docBlurRect.left}px`,
            width: `${docBlurRect.width}px`,
            height: `${docBlurRect.height}px`,
            zIndex: 201,
          }}
          className="pointer-events-none bg-[#06070d]/42 backdrop-blur-[8px] latex-backdrop-enter overflow-hidden"
        >
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_45%,rgba(88,85,229,0.12),transparent_70%)]" />
        </div>
      )}

      {isAnchoredExact ? (
        <>
          {topSourceCluster}
          {elevatedLatexPreview}
          {bottomCompactDock}
        </>
      ) : (
        <div
          onClick={(e) => e.stopPropagation()}
          className="relative z-[215] w-full max-w-md my-auto flex flex-col items-center gap-2 py-2"
        >
          {topSourceCluster}
          {elevatedLatexPreview}
          {bottomCompactDock}
        </div>
      )}

      {shorthandToast && (
        <div className="fixed bottom-8 right-6 z-[300] bg-[#0e1018] border border-[#7C78F3]/60 text-[#AFA9FF] text-xs font-medium px-3 py-1.5 rounded-xl shadow-2xl flex items-center gap-1.5 latex-panel-reveal">
          <Zap className="w-3.5 h-3.5 text-[#7C78F3] fill-[#7C78F3] shrink-0" />
          <span>{shorthandToast}</span>
        </div>
      )}
    </form>
  );

  return createPortal(modalContent, document.body);
};
