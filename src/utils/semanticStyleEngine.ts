import React from 'react';

// Semantic Class Engine Mapping
export const FONT_SIZE_MAP: Record<string, string> = {
  '12px': 'font-sm',
  '16px': 'font-base',
  '18px': 'font-md',
  '22px': 'font-lg',
  '28px': 'font-xl',
  '36px': 'font-2xl',
};

export const FONT_FAMILY_MAP: Record<string, string> = {
  'sans-serif': 'font-family-sans',
  'serif': 'font-family-serif',
  'monospace': 'font-family-mono',
  "'Inter', sans-serif": 'font-family-inter',
  'Inter': 'font-family-inter',
  "'Playfair Display', serif": 'font-family-playfair',
  'Playfair Display': 'font-family-playfair',
  "'JetBrains Mono', monospace": 'font-family-jetbrains',
  'JetBrains Mono': 'font-family-jetbrains',
  'Georgia, serif': 'font-family-georgia',
  'Georgia': 'font-family-georgia',
  'cursive': 'font-family-cursive',
};

export const TEXT_COLOR_MAP: Record<string, string> = {
  '#ffffff': 'text-white',
  '#ef4444': 'text-red-500',
  '#f97316': 'text-orange-500',
  '#f59e0b': 'text-amber-500',
  '#10b981': 'text-emerald-500',
  '#06b6d4': 'text-cyan-500',
  '#3b82f6': 'text-blue-500',
  '#a855f7': 'text-purple-500',
  '#ec4899': 'text-pink-500',
  '#34d399': 'text-emerald-400',
  '#38bdf8': 'text-sky-400',
  '#c084fc': 'text-purple-400',
};

export const HIGHLIGHT_BG_MAP: Record<string, string> = {
  'rgba(254, 240, 138, 0.4)': 'bg-yellow-200/40 text-neutral-900',
  '#fef08a': 'bg-yellow-200/40 text-neutral-900',
  'rgba(187, 247, 208, 0.4)': 'bg-emerald-200/40 text-neutral-900',
  '#bbf7d0': 'bg-emerald-200/40 text-neutral-900',
  'rgba(165, 243, 252, 0.4)': 'bg-cyan-200/40 text-neutral-900',
  '#a5f3fc': 'bg-cyan-200/40 text-neutral-900',
  'rgba(221, 214, 254, 0.4)': 'bg-indigo-200/40 text-neutral-900',
  '#c7d2fe': 'bg-indigo-200/40 text-neutral-900',
  'rgba(251, 207, 232, 0.4)': 'bg-rose-200/40 text-neutral-900',
  '#fbcfe8': 'bg-rose-200/40 text-neutral-900',
  'rgba(30, 41, 59, 0.9)': 'bg-slate-800 text-slate-100',
};

export function getSemanticClasses(options: {
  fontSize?: string;
  fontFamily?: string;
  textColor?: string;
  highlightBg?: string;
}): string[] {
  const classes: string[] = [];

  if (options.fontSize && FONT_SIZE_MAP[options.fontSize]) {
    classes.push(FONT_SIZE_MAP[options.fontSize]);
  }

  if (options.fontFamily) {
    const key = Object.keys(FONT_FAMILY_MAP).find((k) => options.fontFamily?.includes(k));
    if (key) {
      classes.push(FONT_FAMILY_MAP[key]);
    }
  }

  if (options.textColor && TEXT_COLOR_MAP[options.textColor]) {
    classes.push(TEXT_COLOR_MAP[options.textColor]);
  }

  if (options.highlightBg && HIGHLIGHT_BG_MAP[options.highlightBg]) {
    classes.push(...HIGHLIGHT_BG_MAP[options.highlightBg].split(' '));
  }

  return classes;
}

const ALL_FONT_SIZE_CLASSES = Array.from(new Set(Object.values(FONT_SIZE_MAP)));
const ALL_FONT_FAMILY_CLASSES = Array.from(new Set(Object.values(FONT_FAMILY_MAP)));
const ALL_TEXT_COLOR_CLASSES = Array.from(new Set(Object.values(TEXT_COLOR_MAP)));
const ALL_HIGHLIGHT_CLASSES = Array.from(
  new Set(Object.values(HIGHLIGHT_BG_MAP).flatMap((v) => v.split(' ')))
);

function normalizeFontSizeValue(size?: string): string | undefined {
  if (!size) return undefined;
  const trimmed = size.trim();
  if (!trimmed) return undefined;
  return /^\d+(\.\d+)?$/.test(trimmed) ? `${trimmed}px` : trimmed;
}

/**
 * Applies semantic formatting to a DOM Range without losing selection focus.
 * Strictly styles ONLY the highlighted selection range (never mutating a larger parent span).
 * Supports LaTeX math block customization when formulas are selected.
 */
export function applySemanticFormattingToRange(
  savedRange: Range | null,
  options: {
    fontSize?: string;
    fontFamily?: string;
    textColor?: string;
    highlightBg?: string;
    isCode?: boolean;
    isLatex?: boolean;
  }
): Range | null {
  const selection = window.getSelection();
  if (!selection) return null;

  if (savedRange && savedRange.commonAncestorContainer?.isConnected) {
    try {
      selection.removeAllRanges();
      selection.addRange(savedRange);
    } catch {
      // Fall back to current active selection if savedRange cannot be restored
    }
  }

  if (selection.rangeCount === 0 || selection.isCollapsed) return null;

  const range = selection.getRangeAt(0);
  const rawSelectedText = range.toString();
  const selectedText = rawSelectedText.trim();
  if (!selectedText) return null;

  const normalizedFontSize = normalizeFontSizeValue(options.fontSize);
  const normalizedOptions = {
    ...options,
    fontSize: normalizedFontSize,
  };

  // Check if selected text is a LaTeX formula or contains LaTeX ($...$)
  if (normalizedOptions.isLatex || (selectedText.startsWith('$') && selectedText.endsWith('$'))) {
    const textColor = normalizedOptions.textColor || '';
    const bgColor = normalizedOptions.highlightBg || '';

    const mathContent = selectedText.startsWith('$') && selectedText.endsWith('$')
      ? selectedText.slice(1, -1)
      : selectedText;

    let formattedLatex = `$${mathContent}$`;
    if (textColor || bgColor) {
      formattedLatex = `$[${textColor || ''},${bgColor || ''}]${mathContent}$`;
    }

    const span = document.createElement('span');
    span.className = 'katex-custom-styled-wrapper inline-block';
    if (textColor) span.style.color = textColor;
    if (bgColor) {
      span.style.backgroundColor = bgColor;
      span.style.padding = '2px 6px';
      span.style.borderRadius = '4px';
    }
    span.textContent = formattedLatex;

    range.deleteContents();
    range.insertNode(span);

    const newRange = document.createRange();
    newRange.selectNodeContents(span);
    selection.removeAllRanges();
    selection.addRange(newRange);

    const editableContainer = span.closest('[contenteditable="true"]') as HTMLElement | null;
    if (editableContainer) {
      editableContainer.dispatchEvent(new Event('input', { bubbles: true }));
    } else {
      const activeEl = document.activeElement as HTMLElement | null;
      if (activeEl) {
        activeEl.dispatchEvent(new Event('input', { bubbles: true }));
      }
    }

    return newRange.cloneRange();
  }

  // Handle standard semantic text selection
  const semanticClasses = getSemanticClasses(normalizedOptions);

  let targetSpan: HTMLElement;

  let parent = range.commonAncestorContainer as HTMLElement;
  if (parent.nodeType === Node.TEXT_NODE && parent.parentElement) {
    parent = parent.parentElement;
  }

  // ONLY reuse an existing parent <span> if the selection covers 100% of that span's text
  // (never mutate a larger styled span when only a single word inside it is selected!)
  const parentText = (parent?.textContent || '').trim();
  const isEditableSpan =
    Boolean(parent) &&
    parent.tagName === 'SPAN' &&
    Boolean(parent.closest('[contenteditable="true"]')) &&
    !parent.hasAttribute('data-latex-math') &&
    (parent.classList.length > 0 || parent.hasAttribute('style'));
  const coversEntireParent =
    isEditableSpan &&
    parentText.length > 0 &&
    parentText === selectedText &&
    !parent.querySelector('img, svg, table');

  const applyStylesToSpan = (spanEl: HTMLElement) => {
    if (normalizedOptions.fontSize) {
      ALL_FONT_SIZE_CLASSES.forEach((cls) => spanEl.classList.remove(cls));
      spanEl.style.fontSize = normalizedOptions.fontSize;
    }
    if (normalizedOptions.fontFamily) {
      ALL_FONT_FAMILY_CLASSES.forEach((cls) => spanEl.classList.remove(cls));
      spanEl.style.fontFamily = normalizedOptions.fontFamily;
    }
    if (normalizedOptions.textColor) {
      ALL_TEXT_COLOR_CLASSES.forEach((cls) => spanEl.classList.remove(cls));
      spanEl.style.color = normalizedOptions.textColor;
    }
    if (normalizedOptions.highlightBg) {
      ALL_HIGHLIGHT_CLASSES.forEach((cls) => spanEl.classList.remove(cls));
      spanEl.style.backgroundColor = normalizedOptions.highlightBg;
      spanEl.style.borderRadius = '4px';
      spanEl.style.padding = '1px 3px';
    }
    semanticClasses.forEach((cls) => spanEl.classList.add(cls));

    // Clear conflicting nested inline styles on descendant spans so the newly chosen size/font/color always wins
    spanEl.querySelectorAll('span').forEach((childSpan) => {
      const el = childSpan as HTMLElement;
      if (normalizedOptions.fontSize) {
        ALL_FONT_SIZE_CLASSES.forEach((cls) => el.classList.remove(cls));
        el.style.removeProperty('font-size');
      }
      if (normalizedOptions.fontFamily) {
        ALL_FONT_FAMILY_CLASSES.forEach((cls) => el.classList.remove(cls));
        el.style.removeProperty('font-family');
      }
      if (normalizedOptions.textColor) {
        ALL_TEXT_COLOR_CLASSES.forEach((cls) => el.classList.remove(cls));
        el.style.removeProperty('color');
      }
      if (normalizedOptions.highlightBg) {
        ALL_HIGHLIGHT_CLASSES.forEach((cls) => el.classList.remove(cls));
        el.style.removeProperty('background-color');
      }
    });
  };

  if (coversEntireParent) {
    targetSpan = parent;
    applyStylesToSpan(targetSpan);
  } else {
    targetSpan = document.createElement('span');

    try {
      range.surroundContents(targetSpan);
    } catch {
      const fragment = range.extractContents();
      targetSpan.appendChild(fragment);
      range.insertNode(targetSpan);
    }

    applyStylesToSpan(targetSpan);
  }

  const newRange = document.createRange();
  newRange.selectNodeContents(targetSpan);
  selection.removeAllRanges();
  selection.addRange(newRange);

  const editableContainer = targetSpan.closest('[contenteditable="true"]') as HTMLElement | null;
  if (editableContainer) {
    editableContainer.dispatchEvent(new Event('input', { bubbles: true }));
  } else {
    const activeEl = document.activeElement as HTMLElement | null;
    if (activeEl) {
      activeEl.dispatchEvent(new Event('input', { bubbles: true }));
    }
  }

  return newRange.cloneRange();
}
