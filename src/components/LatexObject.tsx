import React, { useState, useRef, useEffect, useCallback } from 'react';
import { KatexRenderer, KatexElementClickInfo } from './KatexRenderer';
import { validateAndRepairLatex, sanitizeLatexCandidate, isNaturalLanguageText, requiresDisplayMode } from '../utils/latexRepair';
import { EquationSolveResult } from '../utils/latexSolver';
import { useLatexNavigation, LATEX_COMMAND_DICTIONARY } from '../hooks/useLatexNavigation';
import { LaTeXAutocomplete } from './LaTeXAutocomplete';
import { LatexEquationDialog, LatexAnchorRect } from './LatexEquationDialog';
import {
  AlertTriangle,
  Wrench,
  Zap,
  Info,
  X,
} from 'lucide-react';

export interface LatexObjectProps {
  math: string;
  displayMode?: boolean;
  centered?: boolean;
  textColor?: string;
  bgColor?: string;
  readOnly?: boolean;
  onUpdateFormula?: (newMath: string, isDisplayMode?: boolean) => void;
  onInsertSolutionBelow?: (result: EquationSolveResult) => void;
  onDelete?: () => void;
  className?: string;
  autoOpenToolbox?: boolean;
}

export const LatexObject: React.FC<LatexObjectProps> = ({
  math,
  displayMode = false,
  centered = false,
  textColor,
  bgColor,
  readOnly = false,
  onUpdateFormula,
  onInsertSolutionBelow,
  onDelete,
  className = '',
  autoOpenToolbox = false,
}) => {
  const [isOpen, setIsOpen] = useState(autoOpenToolbox);
  const [spotlightRect, setSpotlightRect] = useState<LatexAnchorRect | null>(null);
  const [currentMath, setCurrentMath] = useState(() => sanitizeLatexCandidate(math || ''));
  const [isDisplay, setIsDisplay] = useState(displayMode);
  const [showErrorTooltip, setShowErrorTooltip] = useState(false);

  const containerRef = useRef<HTMLDivElement>(null);
  const formulaBoxRef = useRef<HTMLSpanElement>(null);

  const handleMathChange = useCallback(
    (newVal: string) => {
      setCurrentMath(newVal);
      if (onUpdateFormula) {
        onUpdateFormula(newVal, isDisplay);
      }
    },
    [onUpdateFormula, isDisplay]
  );

  const [isSelected, setIsSelected] = useState(false);
  const [isEditingVisual, setIsEditingVisual] = useState(false);
  const [caretIndex, setCaretIndex] = useState<number | null>(null);

  const [autocompleteOpen, setAutocompleteOpen] = useState(false);
  const [autocompleteQuery, setAutocompleteQuery] = useState('');
  const [autocompleteIndex, setAutocompleteIndex] = useState(0);

  const hiddenInputRef = useRef<HTMLInputElement>(null);
  const { navigate } = useLatexNavigation();

  const captureAndOpenSpotlight = useCallback(() => {
    if (readOnly) return;
    const rect = (formulaBoxRef.current || containerRef.current)?.getBoundingClientRect();
    if (rect) {
      setSpotlightRect({
        top: rect.top,
        left: rect.left,
        width: rect.width,
        height: rect.height,
        bottom: rect.bottom,
        right: rect.right,
      });
    }
    setIsSelected(true);
    setIsEditingVisual(false);
    setIsOpen(true);
  }, [readOnly]);

  useEffect(() => {
    if (autoOpenToolbox && !readOnly) {
      captureAndOpenSpotlight();
    }
  }, [autoOpenToolbox, readOnly, captureAndOpenSpotlight]);

  // Handle backslash autocomplete detection
  useEffect(() => {
    if (!isEditingVisual || caretIndex === null) {
      setAutocompleteOpen(false);
      return;
    }

    const textBeforeCaret = currentMath.slice(0, caretIndex);
    const lastBackslashIndex = textBeforeCaret.lastIndexOf('\\');

    if (lastBackslashIndex !== -1) {
      const candidate = textBeforeCaret.slice(lastBackslashIndex);
      if (/^\\[a-zA-Z]*$/.test(candidate)) {
        setAutocompleteQuery(candidate);
        setAutocompleteOpen(true);
        return;
      }
    }
    setAutocompleteOpen(false);
  }, [currentMath, caretIndex, isEditingVisual]);

  const handleSelectAutocompleteCmd = useCallback(
    (cmdObj: (typeof LATEX_COMMAND_DICTIONARY)[0]) => {
      if (caretIndex === null) return;
      const textBeforeCaret = currentMath.slice(0, caretIndex);
      const lastBackslashIndex = textBeforeCaret.lastIndexOf('\\');
      if (lastBackslashIndex === -1) return;

      const prefix = currentMath.slice(0, lastBackslashIndex);
      const suffix = currentMath.slice(caretIndex);

      const newVal = prefix + cmdObj.snippet + suffix;
      const newCaret = lastBackslashIndex + cmdObj.cursorOffset;

      handleMathChange(newVal);
      setCaretIndex(newCaret);
      setAutocompleteOpen(false);
    },
    [currentMath, caretIndex, handleMathChange]
  );

  // Direct click on rendered math term opens the in-place iMessage spotlight right where the formula sits
  const handleKaTeXElementClick = (_info: KatexElementClickInfo) => {
    captureAndOpenSpotlight();
  };

  // Keyboard navigation & character insertion for visual inline typing
  const handleDesmosInputKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    const idx = caretIndex ?? currentMath.length;
    const key = e.key;
    const val = currentMath;

    if (autocompleteOpen) {
      const filtered = LATEX_COMMAND_DICTIONARY.filter((item) => {
        const query = (
          autocompleteQuery.startsWith('\\') ? autocompleteQuery : '\\' + autocompleteQuery
        ).toLowerCase();
        return (
          item.command.toLowerCase().includes(query) ||
          item.desc.toLowerCase().includes(query.replace('\\', ''))
        );
      });

      if (key === 'ArrowDown') {
        e.preventDefault();
        setAutocompleteIndex((prev) => (prev + 1) % Math.max(1, filtered.length));
        return;
      }
      if (key === 'ArrowUp') {
        e.preventDefault();
        setAutocompleteIndex((prev) => (prev - 1 + filtered.length) % Math.max(1, filtered.length));
        return;
      }
      if (key === 'Enter' || key === 'Tab') {
        e.preventDefault();
        if (filtered.length > 0) {
          handleSelectAutocompleteCmd(filtered[autocompleteIndex % filtered.length]);
        }
        return;
      }
      if (key === 'Escape') {
        e.preventDefault();
        setAutocompleteOpen(false);
        return;
      }
    }

    if (key === 'ArrowRight') {
      e.preventDefault();
      setCaretIndex(navigate(val, idx, 'right'));
      return;
    }

    if (key === 'ArrowLeft') {
      e.preventDefault();
      setCaretIndex(navigate(val, idx, 'left'));
      return;
    }

    if (key === 'ArrowUp') {
      e.preventDefault();
      setCaretIndex(navigate(val, idx, 'up'));
      return;
    }

    if (key === 'ArrowDown') {
      e.preventDefault();
      setCaretIndex(navigate(val, idx, 'down'));
      return;
    }

    if (key === 'Backspace') {
      e.preventDefault();
      if (idx > 0) {
        if (idx > 1 && val[idx - 1] === '{' && (val[idx - 2] === '_' || val[idx - 2] === '^')) {
          const afterBrace = val[idx] === '}' ? idx + 1 : idx;
          const newVal = val.slice(0, idx - 2) + val.slice(afterBrace);
          handleMathChange(newVal);
          setCaretIndex(Math.max(0, idx - 2));
        } else {
          const newVal = val.slice(0, idx - 1) + val.slice(idx);
          handleMathChange(newVal);
          setCaretIndex(Math.max(0, idx - 1));
        }
      }
      return;
    }

    if (key === 'Escape' || key === 'Enter') {
      e.preventDefault();
      setIsEditingVisual(false);
      setCaretIndex(null);
      setAutocompleteOpen(false);
      return;
    }

    if (key === '_') {
      e.preventDefault();
      const newVal = val.slice(0, idx) + '_{}' + val.slice(idx);
      handleMathChange(newVal);
      setCaretIndex(idx + 2);
      return;
    }

    if (key === '^') {
      e.preventDefault();
      const newVal = val.slice(0, idx) + '^{}' + val.slice(idx);
      handleMathChange(newVal);
      setCaretIndex(idx + 2);
      return;
    }

    if (key === '/') {
      e.preventDefault();
      const newVal = val.slice(0, idx) + '\\frac{}{}' + val.slice(idx);
      handleMathChange(newVal);
      setCaretIndex(idx + 6);
      return;
    }

    if (key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      const newVal = val.slice(0, idx) + key + val.slice(idx);
      handleMathChange(newVal);
      setCaretIndex(idx + 1);
    }
  };

  // Sync state if props change externally
  useEffect(() => {
    setCurrentMath(sanitizeLatexCandidate(math || ''));
  }, [math]);

  useEffect(() => {
    setIsDisplay(displayMode);
  }, [displayMode]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsSelected(false);
        setIsEditingVisual(false);
        setCaretIndex(null);
        setShowErrorTooltip(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, []);

  const initialDisplay = isDisplay || requiresDisplayMode(currentMath);
  const validation = validateAndRepairLatex(currentMath, initialDisplay);
  const resolvedMath =
    validation.recommendedFix && validation.fixType === 'rule'
      ? validation.recommendedFix
      : currentMath;
  const effectiveDisplay = isDisplay || requiresDisplayMode(resolvedMath);
  const resolvedValidation =
    resolvedMath !== currentMath ? validateAndRepairLatex(resolvedMath, effectiveDisplay) : validation;

  const handleApplyRecommendedFix = () => {
    if (resolvedValidation.recommendedFix) {
      handleMathChange(resolvedValidation.recommendedFix);
    }
  };

  const isNatural = isNaturalLanguageText(resolvedMath);
  const isEmptyFormula = !resolvedMath.trim();
  const isInvalid = !resolvedValidation.isValid && !isEmptyFormula && !isNatural;
  const rawFormulaClipboard = effectiveDisplay ? `$$${resolvedMath}$$` : `$${resolvedMath}$`;
  const isCentered = Boolean(centered || effectiveDisplay);

  if (isEmptyFormula && !isOpen && !autoOpenToolbox) {
    return null;
  }

  return (
    <span
      ref={containerRef}
      contentEditable={false}
      tabIndex={0}
      data-raw-latex={rawFormulaClipboard}
      className={`relative ${
        isCentered
          ? `flex w-full justify-center my-2.5 clear-both ${readOnly ? '' : 'pointer-events-none'}`
          : 'inline-block align-middle my-1'
      } ${readOnly ? 'select-text' : 'select-none'} group/latex focus:outline-none ${className}`}
      onClick={(e) => {
        if (readOnly) return;
        e.stopPropagation();
        setIsSelected(true);
      }}
      onFocus={() => {
        if (!readOnly) setIsSelected(true);
      }}
      onCopy={(e) => {
        const sel = window.getSelection();
        if (sel && sel.rangeCount > 0 && !sel.isCollapsed && containerRef.current) {
          const range = sel.getRangeAt(0);
          if (!containerRef.current.contains(range.commonAncestorContainer)) {
            return;
          }
        }
        e.clipboardData.setData('text/plain', rawFormulaClipboard);
        e.preventDefault();
      }}
    >
      {/* HIDDEN INPUT CAPTURING VISUAL TYPING */}
      {!readOnly && (
        <input
          ref={hiddenInputRef}
          type="text"
          value=""
          onKeyDown={handleDesmosInputKey}
          onChange={(e) => {
            const inserted = e.target.value;
            if (!inserted) return;
            const idx = caretIndex ?? currentMath.length;
            const newVal = currentMath.slice(0, idx) + inserted + currentMath.slice(idx);
            handleMathChange(newVal);
            setCaretIndex(idx + inserted.length);
          }}
          onBlur={() => {
            setTimeout(() => {
              if (!containerRef.current?.contains(document.activeElement)) {
                setIsEditingVisual(false);
                setCaretIndex(null);
              }
            }, 150);
          }}
          className="opacity-0 absolute pointer-events-none w-0 h-0 top-0 left-0"
        />
      )}

      {/* RENDERED INLINE / DISPLAY MATH */}
      <span
        ref={formulaBoxRef}
        onClick={(e) => {
          if (readOnly) return;
          e.stopPropagation();
          captureAndOpenSpotlight();
        }}
        title={
          readOnly
            ? 'Double-click or select to copy raw LaTeX'
            : isInvalid
            ? `Invalid LaTeX Syntax: ${resolvedValidation.error}`
            : 'Click to edit LaTeX formula'
        }
        className={`katex-object-formula pointer-events-auto inline-flex items-center justify-center max-w-full rounded transition-all ${
          readOnly ? 'select-text cursor-text' : 'cursor-pointer'
        } relative text-slate-900 dark:text-white ${
          isInvalid
            ? 'text-rose-600 dark:text-rose-400 underline decoration-rose-500 decoration-wavy'
            : !readOnly && (isEditingVisual || isSelected || isOpen)
            ? 'bg-indigo-500/15 ring-1 ring-indigo-500/60 dark:ring-indigo-400/75 text-slate-950 dark:text-white px-1.5 py-0.5'
            : 'hover:bg-indigo-500/10 text-slate-900 dark:text-white hover:text-slate-950 dark:hover:text-neutral-100 px-1.5 py-0.5'
        } ${isCentered ? 'my-0.5 py-1' : ''}`}
        style={{
          color: textColor || undefined,
          backgroundColor: bgColor || undefined,
        }}
      >
        <span className="overflow-x-auto max-w-full inline-block align-middle relative text-current [&_.katex]:text-current [&_.katex-html]:text-current [&_.mord]:text-current [&_.mbin]:text-current [&_.mrel]:text-current [&_.mop]:text-current [&_.base]:text-current">
          {isNatural ? (
            <span className="text-slate-800 dark:text-neutral-200 select-text leading-relaxed whitespace-pre-wrap">
              {resolvedMath}
            </span>
          ) : (
            <KatexRenderer
              math={resolvedMath || '\\text{Formula}'}
              displayMode={effectiveDisplay}
              onElementClick={readOnly ? undefined : handleKaTeXElementClick}
              caretIndex={!readOnly && isEditingVisual ? caretIndex ?? resolvedMath.length : null}
              onEdit={readOnly ? undefined : captureAndOpenSpotlight}
            />
          )}
          {!readOnly && (
            <LaTeXAutocomplete
              query={autocompleteQuery}
              isOpen={autocompleteOpen}
              selectedIndex={autocompleteIndex}
              onSelect={handleSelectAutocompleteCmd}
            />
          )}
        </span>

        {/* SMALL 'i' TOOLTIP ICON BADGE FOR INVALID LATEX */}
        {isInvalid && (
          <div className="relative inline-block ml-1">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setShowErrorTooltip(!showErrorTooltip);
              }}
              onMouseEnter={() => setShowErrorTooltip(true)}
              className="p-1 rounded-full bg-rose-500/30 hover:bg-rose-500/50 border border-rose-400/80 text-rose-200 hover:text-white transition-all animate-bounce cursor-pointer"
              title="Click or hover to view syntax error fix"
            >
              <Info className="w-3.5 h-3.5" />
            </button>

            {showErrorTooltip && (
              <div
                onClick={(e) => e.stopPropagation()}
                className="absolute left-1/2 -translate-x-1/2 bottom-full mb-2 w-72 p-3 bg-[#181014] border-2 border-rose-500/90 rounded-2xl shadow-[0_10px_30px_rgba(0,0,0,0.8)] z-[250] text-xs text-rose-100 font-sans animate-in fade-in zoom-in-95 duration-150"
              >
                <div className="flex items-center justify-between border-b border-rose-900/60 pb-1.5 mb-2">
                  <span className="font-bold text-rose-300 flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 text-rose-400" /> Syntax Fix Suggestion
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowErrorTooltip(false)}
                    className="text-neutral-400 hover:text-white p-0.5 cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>

                <p className="text-[11px] font-mono text-rose-200 mb-2 leading-tight">
                  <strong className="block text-rose-400 mb-0.5">KaTeX Error:</strong>
                  {resolvedValidation.error}
                </p>

                {resolvedValidation.recommendedFix && (
                  <div className="bg-neutral-900/90 border border-indigo-500/45 rounded-xl p-2 space-y-2">
                    <div className="text-[10px] text-indigo-300 font-bold flex items-center justify-between">
                      <span className="flex items-center gap-1">
                        <Wrench className="w-3 h-3" /> Recommended Fix
                      </span>
                      {resolvedValidation.fixExplanation && (
                        <span className="text-[9px] text-neutral-400 italic">
                          {resolvedValidation.fixExplanation}
                        </span>
                      )}
                    </div>

                    <div className="p-1.5 bg-black rounded border border-neutral-800 font-mono text-indigo-200 text-[11px] break-all">
                      {resolvedValidation.recommendedFix}
                    </div>

                    <button
                      type="button"
                      onClick={handleApplyRecommendedFix}
                      className="w-full py-1 px-2 bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs rounded-lg shadow transition-all flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Zap className="w-3.5 h-3.5 fill-white" />
                      <span>Apply Fix Now</span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </span>

      {/* IN-PLACE iMESSAGE SPOTLIGHT EDITOR PORTAL */}
      {!readOnly && isOpen && (
        <LatexEquationDialog
          isOpen={true}
          anchorRect={spotlightRect}
          initialMath={resolvedMath}
          initialDisplayMode={effectiveDisplay}
          isEditing={true}
          onClose={() => {
            setIsOpen(false);
            setIsSelected(false);
          }}
          onInsert={(newMath, nextDisplay) => {
            setCurrentMath(newMath);
            setIsDisplay(nextDisplay);
            if (onUpdateFormula) {
              onUpdateFormula(newMath, nextDisplay);
            }
          }}
          onInsertWithSolution={
            onInsertSolutionBelow
              ? (_formula, _disp, sol) => {
                  onInsertSolutionBelow(sol);
                }
              : undefined
          }
          onDelete={onDelete}
        />
      )}
    </span>
  );
};
