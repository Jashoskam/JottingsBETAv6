import { useEffect } from 'react';

interface HotkeyHandlers {
  onSave?: () => void;
  onUndo?: () => void;
  onRedo?: () => void;
  onAiPrompt?: () => void;
  onAddBlock?: () => void;
  onSearch?: () => void;
  onToggleHotkeysHelp?: () => void;
  onToggleMarkdownManual?: () => void;
  onBold?: () => void;
  onItalic?: () => void;
  onUnderline?: () => void;
  onStrikethrough?: () => void;
  onInlineCode?: () => void;
  onLink?: () => void;
  onLatex?: () => void;
  onDuplicateBlock?: () => void;
  onDeleteBlock?: () => void;
  onToggleReadEditMode?: () => void;
  shouldOverrideInputUndo?: () => boolean;
  shouldOverrideInputRedo?: () => boolean;
}

/**
 * Universal Global Hotkeys Listener for Jottings:
 * - Cmd/Ctrl + S: Save document locally & trigger cloud sync
 * - Cmd/Ctrl + Z: Undo last document action
 * - Cmd/Ctrl + Shift + Z or Cmd/Ctrl + Y: Redo last action
 * - Cmd/Ctrl + B: Bold text formatting (when editing)
 * - Cmd/Ctrl + I: Italic text formatting
 * - Cmd/Ctrl + U: Underline text formatting
 * - Cmd/Ctrl + Shift + X: Strikethrough text formatting
 * - Cmd/Ctrl + E: Inline code formatting
 * - Cmd/Ctrl + K: Insert Link (if text selected) or open AI Studio
 * - Cmd/Ctrl + Shift + M: Insert LaTeX Equation
 * - Cmd/Ctrl + Shift + Enter: Insert new paragraph block
 * - Cmd/Ctrl + D: Duplicate active block
 * - Cmd/Ctrl + Shift + D: Delete active block
 * - Cmd/Ctrl + F: Toggle text search in active document
 * - Cmd/Ctrl + /: Toggle hotkeys cheat sheet modal
 */
export function useGlobalHotkeys({
  onSave,
  onUndo,
  onRedo,
  onAiPrompt,
  onAddBlock,
  onSearch,
  onToggleHotkeysHelp,
  onToggleMarkdownManual,
  onBold,
  onItalic,
  onUnderline,
  onStrikethrough,
  onInlineCode,
  onLink,
  onLatex,
  onDuplicateBlock,
  onDeleteBlock,
  onToggleReadEditMode,
  shouldOverrideInputUndo,
  shouldOverrideInputRedo,
}: HotkeyHandlers) {
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const isCmdOrCtrl = e.metaKey || e.ctrlKey;
      if (!isCmdOrCtrl) return;

      const key = e.key.toLowerCase();
      const code = e.code;
      const isShift = e.shiftKey;
      const isAlt = e.altKey;

      const target = e.target as HTMLElement | null;
      const isInputOrTextarea = target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA');
      const isContentEditable = target && target.isContentEditable;

      // 1. SAVE: Cmd/Ctrl + S
      if (key === 's' && !isShift && !isAlt) {
        e.preventDefault();
        e.stopPropagation();
        if (onSave) onSave();
        return;
      }

      // 2. UNDO & REDO:
      // Redo: Cmd/Ctrl + Shift + Z OR Cmd/Ctrl + Y
      if ((key === 'z' && isShift) || (key === 'y' && !isShift)) {
        if (!isInputOrTextarea || shouldOverrideInputRedo?.()) {
          e.preventDefault();
          e.stopPropagation();
          if (onRedo) onRedo();
          return;
        }
      }

      // Undo: Cmd/Ctrl + Z (without Shift)
      if (key === 'z' && !isShift) {
        if (!isInputOrTextarea || shouldOverrideInputUndo?.()) {
          e.preventDefault();
          e.stopPropagation();
          if (onUndo) onUndo();
          return;
        }
      }

      // 3. TEXT FORMATTING SHORTCUTS:
      // Bold: Cmd/Ctrl + B
      if (key === 'b' && !isShift && !isAlt) {
        if (isContentEditable || window.getSelection()?.toString()) {
          // Allow contenteditable or active selection to handle bolding
          if (onBold) {
            e.preventDefault();
            e.stopPropagation();
            onBold();
          }
          return;
        }
      }

      // Italic: Cmd/Ctrl + I
      if (key === 'i' && !isShift && !isAlt) {
        if (isContentEditable || window.getSelection()?.toString()) {
          if (onItalic) {
            e.preventDefault();
            e.stopPropagation();
            onItalic();
          }
          return;
        }
      }

      // Underline: Cmd/Ctrl + U
      if (key === 'u' && !isShift && !isAlt) {
        if (isContentEditable || window.getSelection()?.toString()) {
          if (onUnderline) {
            e.preventDefault();
            e.stopPropagation();
            onUnderline();
          }
          return;
        }
      }

      // Strikethrough: Cmd/Ctrl + Shift + X or Cmd/Ctrl + Shift + S
      if ((key === 'x' && isShift) || (key === 's' && isShift)) {
        if (isContentEditable || window.getSelection()?.toString()) {
          e.preventDefault();
          e.stopPropagation();
          if (onStrikethrough) onStrikethrough();
          return;
        }
      }

      // Inline Code or Read/Edit Toggle: Cmd/Ctrl + E
      if (key === 'e' && !isShift && !isAlt) {
        const hasSelection = window.getSelection()?.toString();
        if ((isContentEditable || hasSelection) && onInlineCode && hasSelection) {
          e.preventDefault();
          e.stopPropagation();
          onInlineCode();
          return;
        } else if (onToggleReadEditMode) {
          e.preventDefault();
          e.stopPropagation();
          onToggleReadEditMode();
          return;
        }
      }

      // Link or AI Prompt: Cmd/Ctrl + K
      if (key === 'k' && !isShift && !isAlt) {
        e.preventDefault();
        e.stopPropagation();
        const sel = window.getSelection()?.toString();
        if (sel && sel.length > 0 && onLink) {
          onLink();
        } else if (onAiPrompt) {
          onAiPrompt();
        }
        return;
      }

      // LaTeX Equation: Cmd/Ctrl + Shift + M
      if (key === 'm' && isShift) {
        e.preventDefault();
        e.stopPropagation();
        if (onLatex) onLatex();
        return;
      }

      // Duplicate Block: Cmd/Ctrl + D (without Shift)
      if (key === 'd' && !isShift && !isAlt && !isInputOrTextarea) {
        e.preventDefault();
        e.stopPropagation();
        if (onDuplicateBlock) onDuplicateBlock();
        return;
      }

      // Delete Block: Cmd/Ctrl + Shift + D
      if (key === 'd' && isShift && !isInputOrTextarea) {
        e.preventDefault();
        e.stopPropagation();
        if (onDeleteBlock) onDeleteBlock();
        return;
      }

      // Add New Block: Cmd/Ctrl + Shift + Enter or Cmd/Ctrl + Enter
      if ((code === 'Enter' || key === 'enter') && (isShift || !isContentEditable)) {
        e.preventDefault();
        e.stopPropagation();
        if (onAddBlock) onAddBlock();
        return;
      }

      // Search: Cmd/Ctrl + F
      if (key === 'f' && !isShift && !isAlt) {
        e.preventDefault();
        e.stopPropagation();
        if (onSearch) onSearch();
        return;
      }

      // Hotkeys Cheat Sheet: Cmd/Ctrl + /
      if (key === '/' || code === 'Slash') {
        e.preventDefault();
        e.stopPropagation();
        if (onToggleHotkeysHelp) onToggleHotkeysHelp();
        return;
      }

      // Markdown Rules Manual: Cmd/Ctrl + H
      if (key === 'h' && !isShift && !isAlt) {
        e.preventDefault();
        e.stopPropagation();
        if (onToggleMarkdownManual) {
          onToggleMarkdownManual();
        } else if (onToggleHotkeysHelp) {
          onToggleHotkeysHelp();
        }
        return;
      }
    };

    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [
    onSave,
    onUndo,
    onRedo,
    onAiPrompt,
    onAddBlock,
    onSearch,
    onToggleHotkeysHelp,
    onToggleMarkdownManual,
    onBold,
    onItalic,
    onUnderline,
    onStrikethrough,
    onInlineCode,
    onLink,
    onLatex,
    onDuplicateBlock,
    onDeleteBlock,
    onToggleReadEditMode,
    shouldOverrideInputUndo,
    shouldOverrideInputRedo,
  ]);
}
