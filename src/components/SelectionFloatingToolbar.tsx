import React, { useEffect, useState, useRef } from 'react';
import { applySemanticFormattingToRange } from '../utils/semanticStyleEngine';
import {
  Bold,
  Italic,
  Underline,
  Strikethrough,
  Code,
  Sigma,
  Palette,
  Highlighter,
  Type,
  Eraser,
  ChevronDown,
  Table as TableIcon,
  Plus,
  Grid,
  Check,
  AlignLeft,
  Link as LinkIcon,
  BookOpen,
  MessageSquare,
  X,
  Search,
  Send,
  Wand2,
  Loader2,
} from 'lucide-react';
import { getSupabaseAuthHeaders } from '../lib/supabase';

interface SelectionFloatingToolbarProps {
  onAddComment?: (content: string, blockId?: string, selectedText?: string, tag?: string) => void;
  onUpdateBlock?: (blockId: string, updates: any) => void;
  focusedBlockId?: string | null;
  onVisibilityChange?: (visible: boolean) => void;
}
import { FONT_LIBRARY, ensureFontLoaded } from '../lib/fonts';
import { FontSizeEditor } from './FontSizeEditor';

interface Position {
  top: number;
  left: number;
}

const FONT_FAMILIES = [
  { label: 'Sans-Serif', value: 'sans-serif' },
  { label: 'Serif', value: 'serif' },
  { label: 'Monospace', value: 'monospace' },
  { label: 'Inter', value: "'Inter', sans-serif" },
  { label: 'Playfair Display', value: "'Playfair Display', serif" },
  { label: 'JetBrains Mono', value: "'JetBrains Mono', monospace" },
  { label: 'Georgia', value: 'Georgia, serif' },
  { label: 'Cursive', value: 'cursive' },
];

const FONT_SIZES = [
  { label: 'Small', size: '12px' },
  { label: 'Normal', size: '16px' },
  { label: 'Medium', size: '18px' },
  { label: 'Large', size: '22px' },
  { label: 'X-Large', size: '28px' },
  { label: 'Title', size: '36px' },
];

const TEXT_COLORS = [
  { name: 'Default', value: '' },
  { name: 'White', value: '#ffffff' },
  { name: 'Red', value: '#ef4444' },
  { name: 'Orange', value: '#f97316' },
  { name: 'Amber', value: '#f59e0b' },
  { name: 'Emerald', value: '#10b981' },
  { name: 'Cyan', value: '#06b6d4' },
  { name: 'Blue', value: '#3b82f6' },
  { name: 'Purple', value: '#a855f7' },
  { name: 'Pink', value: '#ec4899' },
];

const HIGHLIGHT_COLORS = [
  { name: 'None', value: '' },
  { name: 'Yellow Highlight', value: 'rgba(254, 240, 138, 0.4)' },
  { name: 'Emerald Highlight', value: 'rgba(187, 247, 208, 0.4)' },
  { name: 'Cyan Highlight', value: 'rgba(165, 243, 252, 0.4)' },
  { name: 'Purple Highlight', value: 'rgba(221, 214, 254, 0.4)' },
  { name: 'Pink Highlight', value: 'rgba(251, 207, 232, 0.4)' },
  { name: 'Dark Slate', value: 'rgba(30, 41, 59, 0.9)' },
];

export const SelectionFloatingToolbar: React.FC<SelectionFloatingToolbarProps> = ({
  onAddComment,
  onUpdateBlock,
  focusedBlockId,
  onVisibilityChange,
}) => {
  const [position, setPosition] = useState<Position | null>(null);
  const [selectedText, setSelectedText] = useState('');
  
  // Status states
  const [activeFontFamily, setActiveFontFamily] = useState('Default');
  const [activeFontSize, setActiveFontSize] = useState('16px');
  const [isBold, setIsBold] = useState(false);
  const [isItalic, setIsItalic] = useState(false);
  const [isUnderline, setIsUnderline] = useState(false);
  const [isStrikethrough, setIsStrikethrough] = useState(false);
  const [activeTextColor, setActiveTextColor] = useState('');
  const [activeHighlight, setActiveHighlight] = useState('');

  // Dropdown menus
  const [showFontFamilyMenu, setShowFontFamilyMenu] = useState(false);
  const [fontSearch, setFontSearch] = useState('');
  const [fontCategoryFilter, setFontCategoryFilter] = useState('All');
  const [showFontSizeMenu, setShowFontSizeMenu] = useState(false);
  const [showColorMenu, setShowColorMenu] = useState(false);
  const [showHighlightMenu, setShowHighlightMenu] = useState(false);
  const [showTableMenu, setShowTableMenu] = useState(false);
  const [showLinkMenu, setShowLinkMenu] = useState(false);
  const [showCitationMenu, setShowCitationMenu] = useState(false);
  const [showCommentMenu, setShowCommentMenu] = useState(false);
  const [showPolishMenu, setShowPolishMenu] = useState(false);
  const [isPolishing, setIsPolishing] = useState(false);
  const [polishError, setPolishError] = useState<string | null>(null);

  const [linkUrlInput, setLinkUrlInput] = useState('');
  const [citeTitleInput, setCiteTitleInput] = useState('');
  const [citeUrlInput, setCiteUrlInput] = useState('');
  const [commentInputText, setCommentInputText] = useState('');

  const savedRangeRef = useRef<Range | null>(null);
  const savedBlockElementRef = useRef<HTMLElement | null>(null);
  const toolbarRef = useRef<HTMLDivElement>(null);

  const closeAllMenus = () => {
    setShowFontFamilyMenu(false);
    setShowFontSizeMenu(false);
    setShowColorMenu(false);
    setShowHighlightMenu(false);
    setShowTableMenu(false);
    setShowLinkMenu(false);
    setShowCitationMenu(false);
    setShowPolishMenu(false);
    setPolishError(null);
  };

  const updateSelectionState = () => {
    // If user is interacting with an input in the toolbar (e.g. typing citation or link URL), don't dismiss!
    if (
      showCitationMenu ||
      showLinkMenu ||
      showFontFamilyMenu ||
      showFontSizeMenu ||
      (toolbarRef.current && toolbarRef.current.contains(document.activeElement))
    ) {
      return;
    }

    const selection = window.getSelection();
    if (!selection || selection.isCollapsed || !selection.toString().trim()) {
      setPosition(null);
      setSelectedText('');
      savedRangeRef.current = null;
      closeAllMenus();
      return;
    }

    const text = selection.toString().trim();
    if (!text) {
      setPosition(null);
      setSelectedText('');
      savedRangeRef.current = null;
      closeAllMenus();
      return;
    }

    // Save active DOM selection range so toolbar interactions never lose focus
    const range = selection.getRangeAt(0);
    savedRangeRef.current = range.cloneRange();
    setSelectedText(text);

    let targetEl: HTMLElement | null = range.commonAncestorContainer as HTMLElement;
    if (targetEl.nodeType === Node.TEXT_NODE && targetEl.parentElement) {
      targetEl = targetEl.parentElement;
    }

    const startEl = range.startContainer.nodeType === Node.TEXT_NODE ? range.startContainer.parentElement : (range.startContainer as HTMLElement | null);
    const endEl = range.endContainer.nodeType === Node.TEXT_NODE ? range.endContainer.parentElement : (range.endContainer as HTMLElement | null);

    // Comprehensive output selector to guarantee toolbar never appears on output/terminal/code text
    const outputSelector =
      '[data-no-selection-toolbar="true"], [data-terminal-output="true"], [data-is-output="true"], .terminal-drawer, .terminal-output, .dockable-repl, .dataviz-output, .monaco-editor, pre, code, textarea, input, select, button, [contenteditable="false"]';

    const isInsideOutput =
      Boolean(targetEl?.closest(outputSelector)) ||
      Boolean(startEl?.closest(outputSelector)) ||
      Boolean(endEl?.closest(outputSelector));

    const blockEditable = targetEl?.closest('[contenteditable="true"]') as HTMLElement | null;

    // Do NOT show the selection toolbar when selecting output texts or any non-editable area
    if (isInsideOutput || !blockEditable) {
      setPosition(null);
      setSelectedText('');
      savedRangeRef.current = null;
      savedBlockElementRef.current = null;
      closeAllMenus();
      return;
    }

    savedBlockElementRef.current = blockEditable;

    // Compute active status
    try {
      setIsBold(document.queryCommandState('bold'));
      setIsItalic(document.queryCommandState('italic'));
      setIsUnderline(document.queryCommandState('underline'));
      setIsStrikethrough(document.queryCommandState('strikethrough'));

      let parentEl = range.commonAncestorContainer as HTMLElement;
      if (parentEl.nodeType === Node.TEXT_NODE && parentEl.parentElement) {
        parentEl = parentEl.parentElement;
      }

      if (parentEl) {
        const computed = window.getComputedStyle(parentEl);
        setActiveFontFamily(computed.fontFamily.split(',')[0].replace(/["']/g, '') || 'Default');
        setActiveFontSize(computed.fontSize || '16px');
        setActiveTextColor(computed.color || '');
        setActiveHighlight(computed.backgroundColor !== 'rgba(0, 0, 0, 0)' && computed.backgroundColor !== 'transparent' ? computed.backgroundColor : '');
      }

      const rect = range.getBoundingClientRect();
      if (rect.width === 0 && rect.height === 0) {
        setPosition(null);
        return;
      }

      // Clamp toolbar strictly within the main workspace canvas bounds (never overflowing into sidebars)
      const canvasEl = document.getElementById('main-document-workspace-canvas');
      const boundsRect = canvasEl ? canvasEl.getBoundingClientRect() : blockEditable.getBoundingClientRect();
      const toolbarWidth = toolbarRef.current?.offsetWidth || 430;
      const toolbarHeight = toolbarRef.current?.offsetHeight || 40;

      const minLeft = Math.max(12, boundsRect.left + 8);
      const maxLeft = Math.max(minLeft, Math.min(window.innerWidth - toolbarWidth - 12, boundsRect.right - toolbarWidth - 8));
      const desiredLeft = rect.left + rect.width / 2 - toolbarWidth / 2;
      const left = Math.max(minLeft, Math.min(maxLeft, desiredLeft));

      let top = rect.top - toolbarHeight - 10;
      if (top < 56) {
        top = Math.min(window.innerHeight - toolbarHeight - 12, rect.bottom + 10);
      }

      setPosition({ top, left });
    } catch (e) {
      setPosition(null);
    }
  };

  useEffect(() => {
    const handleSelectionChange = () => {
      requestAnimationFrame(updateSelectionState);
    };

    const handleDocumentMouseDown = (e: MouseEvent) => {
      if (toolbarRef.current && !toolbarRef.current.contains(e.target as Node)) {
        setShowCitationMenu(false);
        setShowLinkMenu(false);
        setShowFontFamilyMenu(false);
        setShowFontSizeMenu(false);
        setShowColorMenu(false);
        setShowHighlightMenu(false);
        setShowTableMenu(false);
      }
    };

    const handleOpenLinkMenu = () => {
      updateSelectionState();
      closeAllMenus();
      setShowLinkMenu(true);
    };

    document.addEventListener('selectionchange', handleSelectionChange);
    document.addEventListener('mousedown', handleDocumentMouseDown);
    window.addEventListener('scroll', handleSelectionChange, true);
    window.addEventListener('resize', handleSelectionChange);
    window.addEventListener('open-selection-link-menu', handleOpenLinkMenu);

    return () => {
      document.removeEventListener('selectionchange', handleSelectionChange);
      document.removeEventListener('mousedown', handleDocumentMouseDown);
      window.removeEventListener('scroll', handleSelectionChange, true);
      window.removeEventListener('resize', handleSelectionChange);
      window.removeEventListener('open-selection-link-menu', handleOpenLinkMenu);
    };
  }, [showCitationMenu, showLinkMenu, showFontFamilyMenu, showFontSizeMenu]);

  const isVisible = Boolean(position && selectedText);

  useEffect(() => {
    onVisibilityChange?.(isVisible);
    return () => {
      onVisibilityChange?.(false);
    };
  }, [isVisible, onVisibilityChange]);

  if (!isVisible || !position) {
    return null;
  }

  // Helper to re-apply saved DOM range so focus and selection persist during click
  const restoreSelection = () => {
    const targetEl = savedBlockElementRef.current;
    if (targetEl && window.document.body.contains(targetEl)) {
      targetEl.focus();
    } else if (savedRangeRef.current) {
      let targetNode: Node | null = savedRangeRef.current.startContainer;
      if (targetNode.nodeType === Node.TEXT_NODE && targetNode.parentElement) {
        targetNode = targetNode.parentElement;
      }
      const editableParent = (targetNode as HTMLElement)?.closest('[contenteditable="true"]') as HTMLElement | null;
      if (editableParent) {
        editableParent.focus();
      }
    }

    const selection = window.getSelection();
    if (selection && savedRangeRef.current) {
      try {
        selection.removeAllRanges();
        selection.addRange(savedRangeRef.current);
      } catch (e) {
        // ignore range restore error
      }
    }
  };

  // Helper to wrap current selection in custom inline style span
  const applyInlineStyle = (styleProps: Record<string, string>) => {
    restoreSelection();
    const selection = window.getSelection();
    if (!selection || selection.isCollapsed) return;

    const range = selection.getRangeAt(0);
    const text = range.toString();
    if (!text) return;

    const span = document.createElement('span');
    Object.entries(styleProps).forEach(([k, v]) => {
      if (v) (span.style as any)[k] = v;
    });

    try {
      range.surroundContents(span);
    } catch (e) {
      const contents = range.extractContents();
      span.appendChild(contents);
      range.insertNode(span);
    }

    // Keep span selected so user can see selection status dynamically
    const newRange = document.createRange();
    newRange.selectNodeContents(span);
    selection.removeAllRanges();
    selection.addRange(newRange);
    savedRangeRef.current = newRange.cloneRange();

    // Trigger input event on contenteditable container
    const activeEl = document.activeElement as HTMLElement | null;
    if (activeEl) {
      const event = new Event('input', { bubbles: true });
      activeEl.dispatchEvent(event);
    }

    updateSelectionState();
  };

  const handleBold = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    restoreSelection();
    document.execCommand('bold', false);
    updateSelectionState();
  };

  const handleItalic = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    restoreSelection();
    document.execCommand('italic', false);
    updateSelectionState();
  };

  const handleUnderline = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    restoreSelection();
    document.execCommand('underline', false);
    updateSelectionState();
  };

  const handleStrikethrough = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    restoreSelection();
    document.execCommand('strikethrough', false);
    updateSelectionState();
  };

  const handleCode = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const newRange = applySemanticFormattingToRange(savedRangeRef.current, { isCode: true, fontFamily: 'monospace', textColor: '#38bdf8', highlightBg: 'rgba(30, 41, 59, 0.9)' });
    if (newRange) savedRangeRef.current = newRange;
    updateSelectionState();
  };

  const handleFontFamily = (fontVal: string) => {
    setShowFontFamilyMenu(false);
    const newRange = applySemanticFormattingToRange(savedRangeRef.current, { fontFamily: fontVal });
    if (newRange) savedRangeRef.current = newRange;
    updateSelectionState();
  };

  const handleFontSize = (sizeVal: string) => {
    setShowFontSizeMenu(false);
    const newRange = applySemanticFormattingToRange(savedRangeRef.current, { fontSize: sizeVal });
    if (newRange) savedRangeRef.current = newRange;
    updateSelectionState();
  };

  const handleTextColor = (colorVal: string) => {
    setShowColorMenu(false);
    const newRange = applySemanticFormattingToRange(savedRangeRef.current, { textColor: colorVal });
    if (newRange) savedRangeRef.current = newRange;
    updateSelectionState();
  };

  const handleHighlightColor = (bgVal: string) => {
    setShowHighlightMenu(false);
    const newRange = applySemanticFormattingToRange(savedRangeRef.current, { highlightBg: bgVal });
    if (newRange) savedRangeRef.current = newRange;
    updateSelectionState();
  };

  const handleLatex = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const newRange = applySemanticFormattingToRange(savedRangeRef.current, { isLatex: true, textColor: activeTextColor, highlightBg: activeHighlight });
    if (newRange) savedRangeRef.current = newRange;
    updateSelectionState();
  };

  const handleInsertTable = (e: React.MouseEvent) => {
    e.preventDefault();
    setShowTableMenu(false);
    restoreSelection();

    const tableMd = `\n| Column 1 | Column 2 | Column 3 |\n| --- | --- | --- |\n| Item A | Value 1 | Active |\n| Item B | Value 2 | Pending |\n`;
    document.execCommand('insertText', false, tableMd);
    updateSelectionState();
  };

  const handleConvertSelectionToTable = (e: React.MouseEvent) => {
    e.preventDefault();
    setShowTableMenu(false);
    restoreSelection();

    const selection = window.getSelection();
    if (!selection || selection.isCollapsed) return;

    const rawText = selection.toString().trim();
    const lines = rawText.split('\n').filter((l) => l.trim().length > 0);
    if (lines.length === 0) return;

    const firstLine = lines[0];
    const sep = firstLine.includes('\t') ? '\t' : firstLine.includes(',') ? ',' : '|';

    const parsedRows = lines.map((l) => l.split(sep).map((c) => c.trim().replace(/^\||\|$/g, '')));
    const headers = parsedRows[0] || ['Col 1', 'Col 2'];
    const bodyRows = parsedRows.slice(1).length > 0 ? parsedRows.slice(1) : [['Data 1', 'Data 2']];

    const mdLines = [
      `| ${headers.join(' | ')} |`,
      `| ${headers.map(() => '---').join(' | ')} |`,
      ...bodyRows.map((r) => `| ${r.join(' | ')} |`),
    ];
    const formattedTableMd = `\n${mdLines.join('\n')}\n`;

    document.execCommand('insertText', false, formattedTableMd);
    updateSelectionState();
  };

  const handleApplyHyperlink = (e: React.FormEvent) => {
    e.preventDefault();
    e.stopPropagation();
    restoreSelection();
    setShowLinkMenu(false);
    const selection = window.getSelection();
    const text = (selection ? selection.toString().trim() : '') || selectedText || 'Link';
    const url = linkUrlInput.trim() || 'https://';
    const formatted = `[${text}](${url})`;
    document.execCommand('insertText', false, formatted);
    setLinkUrlInput('');
    const activeEl = document.activeElement as HTMLElement | null;
    if (activeEl) {
      activeEl.dispatchEvent(new Event('input', { bubbles: true }));
    }
    setTimeout(() => {
      updateSelectionState();
    }, 100);
  };

  const handleApplyCitation = (e: React.FormEvent) => {
    e.preventDefault();
    e.stopPropagation();

    let range = savedRangeRef.current;
    const selection = window.getSelection();

    if ((!range || range.collapsed) && selection && selection.rangeCount > 0 && !selection.isCollapsed) {
      range = selection.getRangeAt(0).cloneRange();
    }

    const selText = range ? range.toString().trim() : (selectedText || '');
    const title = citeTitleInput.trim() || selText || 'Citation Ref';
    const rawUrl = citeUrlInput.trim() || '';
    let safeUrl = '';
    if (rawUrl) {
      try {
        const parsed = new URL(rawUrl, window.location.origin);
        if (parsed.protocol === 'http:' || parsed.protocol === 'https:' || parsed.protocol === 'mailto:') {
          safeUrl = rawUrl;
        }
      } catch {}
    }

    if (range) {
      // Insert after the selection without modifying or unselecting the selected text
      const insertRange = range.cloneRange();
      insertRange.collapse(false);

      const fragment = document.createDocumentFragment();
      fragment.appendChild(document.createTextNode('\u00A0'));
      const citeEl = document.createElement('cite');
      citeEl.setAttribute('title', title);
      if (safeUrl) {
        citeEl.setAttribute('url', safeUrl);
      }
      citeEl.textContent = title;
      fragment.appendChild(citeEl);
      fragment.appendChild(document.createTextNode('\u00A0'));

      insertRange.insertNode(fragment);

      // Keep the original text selected
      if (selection) {
        try {
          selection.removeAllRanges();
          selection.addRange(range);
        } catch (err) {
          // ignore
        }
      }

      // Dispatch input event to contenteditable so React state updates
      let targetNode: Node | null = range.startContainer;
      if (targetNode && targetNode.nodeType === Node.TEXT_NODE && targetNode.parentElement) {
        targetNode = targetNode.parentElement;
      }
      const editableEl =
        (targetNode as HTMLElement)?.closest?.('[contenteditable="true"]') ||
        savedBlockElementRef.current;

      if (editableEl) {
        editableEl.dispatchEvent(new Event('input', { bubbles: true }));
      }
    }

    setCiteTitleInput('');
    setCiteUrlInput('');
    setShowCitationMenu(false);

    setTimeout(() => {
      updateSelectionState();
    }, 100);
  };

  const handleClearFormat = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    restoreSelection();
    document.execCommand('removeFormat', false);
    updateSelectionState();
  };

  const handleApplyAiPolish = async (mode: 'grammar' | 'concise' | 'clarity' | 'expand') => {
    const rawText = (savedRangeRef.current?.toString() || selectedText || '').trim();
    if (!rawText || isPolishing) return;

    setIsPolishing(true);
    setPolishError(null);

    try {
      const authHeaders = await getSupabaseAuthHeaders();
      const resp = await fetch('/api/ai/polish', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...authHeaders,
        },
        body: JSON.stringify({ text: rawText, mode }),
      });

      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        throw new Error(data?.error || 'Sign in to run 1-click AI writing polish.');
      }

      const revised = typeof data.polishedText === 'string' ? data.polishedText.trim() : '';
      if (!revised) {
        throw new Error('No revision returned.');
      }

      restoreSelection();
      const sel = window.getSelection();
      const range = savedRangeRef.current || (sel && sel.rangeCount > 0 ? sel.getRangeAt(0) : null);
      if (range) {
        range.deleteContents();
        const textNode = document.createTextNode(revised);
        range.insertNode(textNode);
        const nextRange = document.createRange();
        nextRange.selectNodeContents(textNode);
        if (sel) {
          sel.removeAllRanges();
          sel.addRange(nextRange);
        }
        savedRangeRef.current = nextRange.cloneRange();
        setSelectedText(revised);
      } else {
        document.execCommand('insertText', false, revised);
      }

      const activeEl = savedBlockElementRef.current || (document.activeElement as HTMLElement | null);
      if (activeEl) {
        activeEl.dispatchEvent(new Event('input', { bubbles: true }));
      }
      setShowPolishMenu(false);
      updateSelectionState();
    } catch (err: any) {
      setPolishError(err?.message || 'Unable to polish selection right now.');
    } finally {
      setIsPolishing(false);
    }
  };

  return (
    <div
      id="selection-floating-toolbar"
      ref={toolbarRef}
      style={{ top: `${position.top}px`, left: `${position.left}px` }}
      className="fixed z-[95] max-w-[calc(100vw-24px)] bg-white/95 dark:bg-[#16181d] border border-slate-200 dark:border-neutral-700/90 text-slate-900 dark:text-white rounded-2xl px-2 py-1 shadow-xl dark:shadow-2xl flex flex-wrap sm:flex-nowrap items-center gap-0.5 backdrop-blur-xl animate-in fade-in zoom-in-95 duration-100 select-none text-xs font-sans"
      onMouseDown={(e) => {
        const target = e.target as HTMLElement;
        if (target.tagName !== 'INPUT' && target.tagName !== 'TEXTAREA') {
          e.preventDefault();
        }
      }}
    >
      {/* Font Family Dropdown (Keep Font Face label) */}
      <div className="relative shrink-0">
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            setShowFontFamilyMenu(!showFontFamilyMenu);
            setShowFontSizeMenu(false);
            setShowColorMenu(false);
            setShowHighlightMenu(false);
            setShowTableMenu(false);
          }}
          className="px-1.5 py-1 hover:bg-slate-100 dark:hover:bg-neutral-800 rounded-lg text-slate-700 dark:text-neutral-300 hover:text-slate-950 dark:hover:text-white transition-colors flex items-center gap-1 cursor-pointer"
          title={`Font Family: ${activeFontFamily}`}
        >
          <span className="font-semibold text-indigo-400 text-[11px]">Aa</span>
          <span className="text-[11px] font-medium max-w-[78px] truncate">{activeFontFamily}</span>
          <ChevronDown className="w-2.5 h-2.5 opacity-70 shrink-0" />
        </button>

        {showFontFamilyMenu && (
          <div className="absolute top-full left-0 mt-1.5 bg-white dark:bg-[#16171b] border border-slate-200 dark:border-neutral-700 rounded-2xl p-2.5 shadow-2xl w-72 space-y-2 text-xs z-50 animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between border-b border-neutral-800 pb-1.5">
              <span className="text-[10px] font-bold text-indigo-400 uppercase tracking-wider flex items-center gap-1">
                <Type className="w-3.5 h-3.5" />
                Font Family Library
              </span>
              <span className="text-[10px] text-neutral-500 font-mono">{FONT_LIBRARY.length} Fonts</span>
            </div>

            {/* Search Input */}
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-neutral-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search font..."
                value={fontSearch}
                onChange={(e) => setFontSearch(e.target.value)}
                onMouseDown={(e) => e.stopPropagation()}
                onClick={(e) => e.stopPropagation()}
                className="w-full bg-slate-50 dark:bg-black border border-slate-200 dark:border-neutral-800 rounded-xl pl-8 pr-2.5 py-1 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-neutral-500 focus:outline-none focus:border-indigo-500"
              />
            </div>

            {/* Category Filter Chips */}
            <div className="flex items-center gap-1 overflow-x-auto pb-1 no-scrollbar text-[10px]">
              {['All', 'Sans-Serif', 'Serif', 'Monospace', 'Handwriting', 'Display'].map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => setFontCategoryFilter(cat)}
                  className={`px-2 py-0.5 rounded-lg whitespace-nowrap transition-colors cursor-pointer ${
                    fontCategoryFilter === cat
                      ? 'bg-indigo-600 text-white font-bold'
                      : 'bg-slate-100 dark:bg-neutral-900 text-slate-600 dark:text-neutral-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>

            {/* Scrollable Font List */}
            <div className="max-h-56 overflow-y-auto space-y-1 pr-1 border-t border-slate-200 dark:border-neutral-800/80 pt-1.5">
              {FONT_LIBRARY.filter((f) => {
                const matchesCat = fontCategoryFilter === 'All' || f.category === fontCategoryFilter;
                const matchesSearch = f.name.toLowerCase().includes(fontSearch.toLowerCase());
                return matchesCat && matchesSearch;
              }).map((f) => {
                const isSelected = activeFontFamily.toLowerCase().includes(f.name.toLowerCase());
                return (
                  <button
                    key={f.name}
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      ensureFontLoaded(f);
                      handleFontFamily(f.cssValue);
                    }}
                    onMouseEnter={() => ensureFontLoaded(f)}
                    style={{ fontFamily: f.cssValue }}
                    className={`w-full text-left px-2.5 py-1.5 rounded-xl hover:bg-slate-100 dark:hover:bg-neutral-800 transition-all cursor-pointer flex items-center justify-between group ${
                      isSelected ? 'bg-indigo-50 dark:bg-indigo-600/30 text-indigo-700 dark:text-white border border-indigo-500/50 font-bold' : 'text-slate-700 dark:text-neutral-200'
                    }`}
                  >
                    <div className="flex flex-col">
                      <span className="text-xs">{f.name}</span>
                      <span className="text-[9px] text-slate-500 dark:text-neutral-500 font-sans group-hover:text-slate-700 dark:group-hover:text-neutral-400">{f.category}</span>
                    </div>
                    {isSelected && <Check className="w-3.5 h-3.5 text-indigo-500 dark:text-indigo-400 shrink-0" />}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Font Size Editor */}
      <FontSizeEditor
        value={activeFontSize}
        onChange={(newSize) => {
          setActiveFontSize(newSize);
          handleFontSize(newSize);
        }}
      />

      <div className="w-px h-4 bg-slate-200 dark:bg-neutral-800 my-auto" />

      {/* Formatting buttons */}
      <button
        type="button"
        onMouseDown={handleBold}
        className={`p-1.5 rounded-lg transition-colors cursor-pointer ${isBold ? 'bg-indigo-600/40 text-indigo-300 border border-indigo-500/50' : 'hover:bg-slate-100 dark:hover:bg-neutral-800 text-slate-700 dark:text-neutral-300'}`}
        title="Bold (<b>)"
      >
        <Bold className="w-3.5 h-3.5" />
      </button>

      <button
        type="button"
        onMouseDown={handleItalic}
        className={`p-1.5 rounded-lg transition-colors cursor-pointer ${isItalic ? 'bg-indigo-600/40 text-indigo-300 border border-indigo-500/50' : 'hover:bg-slate-100 dark:hover:bg-neutral-800 text-slate-700 dark:text-neutral-300'}`}
        title="Italic (<i>)"
      >
        <Italic className="w-3.5 h-3.5" />
      </button>

      <button
        type="button"
        onMouseDown={handleUnderline}
        className={`p-1.5 rounded-lg transition-colors cursor-pointer ${isUnderline ? 'bg-indigo-600/40 text-indigo-300 border border-indigo-500/50' : 'hover:bg-slate-100 dark:hover:bg-neutral-800 text-slate-700 dark:text-neutral-300'}`}
        title="Underline (<u>)"
      >
        <Underline className="w-3.5 h-3.5" />
      </button>

      <button
        type="button"
        onMouseDown={handleStrikethrough}
        className={`p-1.5 rounded-lg transition-colors cursor-pointer ${isStrikethrough ? 'bg-indigo-600/40 text-indigo-300 border border-indigo-500/50' : 'hover:bg-slate-100 dark:hover:bg-neutral-800 text-slate-700 dark:text-neutral-300'}`}
        title="Strikethrough (<s>)"
      >
        <Strikethrough className="w-3.5 h-3.5" />
      </button>

      <button
        type="button"
        onMouseDown={handleCode}
        className="p-1.5 hover:bg-slate-100 dark:hover:bg-neutral-800 rounded-lg text-slate-700 dark:text-neutral-300 hover:text-slate-950 dark:hover:text-white transition-colors cursor-pointer"
        title="Inline Code Snippet"
      >
        <Code className="w-3.5 h-3.5" />
      </button>

      <button
        type="button"
        onMouseDown={(e) => {
          e.preventDefault();
          e.stopPropagation();
          restoreSelection();
          const sel = window.getSelection();
          const txt = sel ? sel.toString() : '';
          document.execCommand('insertHTML', false, `<sup>${txt || '2'}</sup>`);
          updateSelectionState();
        }}
        className="p-1.5 hover:bg-neutral-800 rounded-lg text-amber-300 hover:text-amber-200 transition-colors cursor-pointer font-bold text-xs font-mono"
        title="Superscript (<sup> or x²)"
      >
        x²
      </button>

      <button
        type="button"
        onMouseDown={(e) => {
          e.preventDefault();
          e.stopPropagation();
          restoreSelection();
          const sel = window.getSelection();
          const txt = sel ? sel.toString() : '';
          document.execCommand('insertHTML', false, `<sub>${txt || '1'}</sub>`);
          updateSelectionState();
        }}
        className="p-1.5 hover:bg-neutral-800 rounded-lg text-cyan-300 hover:text-cyan-200 transition-colors cursor-pointer font-bold text-xs font-mono"
        title="Subscript (<sub> or x₂)"
      >
        x₂
      </button>

      <div className="w-px h-4 bg-slate-200 dark:bg-neutral-800 my-auto" />

      {/* Text Color Picker */}
      <div className="relative">
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            setShowColorMenu(!showColorMenu);
            setShowFontFamilyMenu(false);
            setShowFontSizeMenu(false);
            setShowHighlightMenu(false);
            setShowTableMenu(false);
          }}
          className="p-1.5 hover:bg-slate-100 dark:hover:bg-neutral-800 rounded-lg text-slate-700 dark:text-neutral-300 hover:text-slate-950 dark:hover:text-white transition-colors flex items-center gap-1 cursor-pointer"
          title="Text Color"
        >
          <Palette className="w-3.5 h-3.5 text-indigo-400" />
          {activeTextColor && <span className="w-2 h-2 rounded-full border border-white" style={{ backgroundColor: activeTextColor }} />}
        </button>

        {showColorMenu && (
          <div className="absolute top-full left-0 mt-1.5 bg-white dark:bg-[#20232b] border border-slate-200 dark:border-neutral-700 rounded-xl shadow-2xl p-2 z-50 flex items-center gap-1.5">
            {TEXT_COLORS.map((c) => (
              <button
                key={c.name}
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => handleTextColor(c.value)}
                className="w-5 h-5 rounded-full border border-neutral-600 hover:scale-125 transition-transform cursor-pointer"
                style={{ backgroundColor: c.value || '#ffffff' }}
                title={c.name}
              />
            ))}
          </div>
        )}
      </div>

      {/* Highlight Color Picker */}
      <div className="relative">
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            setShowHighlightMenu(!showHighlightMenu);
            setShowFontFamilyMenu(false);
            setShowFontSizeMenu(false);
            setShowColorMenu(false);
            setShowTableMenu(false);
          }}
          className="p-1.5 hover:bg-slate-100 dark:hover:bg-neutral-800 rounded-lg text-slate-700 dark:text-neutral-300 hover:text-slate-950 dark:hover:text-white transition-colors flex items-center gap-1 cursor-pointer"
          title="Text Highlight / Background Color"
        >
          <Highlighter className="w-3.5 h-3.5 text-yellow-400" />
          {activeHighlight && <span className="w-2 h-2 rounded-full border border-white" style={{ backgroundColor: activeHighlight }} />}
        </button>

        {showHighlightMenu && (
          <div className="absolute top-full left-0 mt-1.5 bg-white dark:bg-[#20232b] border border-slate-200 dark:border-neutral-700 rounded-xl shadow-2xl p-2 z-50 flex items-center gap-1.5">
            {HIGHLIGHT_COLORS.map((c) => (
              <button
                key={c.name}
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => handleHighlightColor(c.value)}
                className="w-5 h-5 rounded-full border border-neutral-600 hover:scale-125 transition-transform cursor-pointer"
                style={{ backgroundColor: c.value || 'transparent' }}
                title={c.name}
              />
            ))}
          </div>
        )}
      </div>

      <div className="w-px h-4 bg-slate-200 dark:bg-neutral-800 my-auto" />

      {/* Table Insertion & Conversion Dropdown */}
      <div className="relative">
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            setShowTableMenu(!showTableMenu);
            setShowFontFamilyMenu(false);
            setShowFontSizeMenu(false);
            setShowColorMenu(false);
            setShowHighlightMenu(false);
          }}
          className="p-1.5 hover:bg-neutral-800 rounded-lg text-cyan-400 hover:text-cyan-300 transition-colors flex items-center gap-1 cursor-pointer font-medium"
          title="Table Insertion & Selection Conversion"
        >
          <TableIcon className="w-3.5 h-3.5" />
          <ChevronDown className="w-3 h-3 opacity-70" />
        </button>

        {showTableMenu && (
          <div className="absolute top-full right-0 mt-1.5 bg-white dark:bg-[#20232b] border border-slate-200 dark:border-neutral-700 rounded-xl shadow-2xl p-1.5 min-w-[180px] flex flex-col gap-1 z-50">
            <button
              type="button"
              onMouseDown={handleInsertTable}
              className="flex items-center gap-2 px-2.5 py-1.5 text-xs text-neutral-200 hover:bg-cyan-600/30 hover:text-white rounded-lg transition-colors cursor-pointer text-left"
            >
              <Grid className="w-3.5 h-3.5 text-cyan-400" />
              <span>Insert 3x3 Table</span>
            </button>

            <button
              type="button"
              onMouseDown={handleConvertSelectionToTable}
              className="flex items-center gap-2 px-2.5 py-1.5 text-xs text-neutral-200 hover:bg-indigo-600/30 hover:text-white rounded-lg transition-colors cursor-pointer text-left"
            >
              <Plus className="w-3.5 h-3.5 text-indigo-400" />
              <span>Convert Selection to Table</span>
            </button>
          </div>
        )}
      </div>

      {/* Hyperlink Dropdown */}
      <div className="relative">
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            setShowLinkMenu(!showLinkMenu);
            setShowCitationMenu(false);
            setShowFontFamilyMenu(false);
            setShowFontSizeMenu(false);
            setShowColorMenu(false);
            setShowHighlightMenu(false);
            setShowTableMenu(false);
          }}
          className="p-1.5 hover:bg-neutral-800 rounded-lg text-blue-400 hover:text-blue-300 transition-colors flex items-center gap-1 cursor-pointer font-medium"
          title="Add Hyperlink"
        >
          <LinkIcon className="w-3.5 h-3.5" />
        </button>

        {showLinkMenu && (
          <form
            onSubmit={handleApplyHyperlink}
            onMouseDown={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
            className="absolute top-full left-0 mt-1.5 bg-white dark:bg-[#20232b] border border-slate-200 dark:border-neutral-700 rounded-xl shadow-2xl p-2.5 min-w-[240px] flex flex-col gap-1.5 z-50 text-xs"
          >
            <div className="flex items-center justify-between text-[11px] font-bold text-blue-400">
              <span className="flex items-center gap-1"><LinkIcon className="w-3.5 h-3.5" /> Insert Hyperlink</span>
              <button type="button" onClick={() => setShowLinkMenu(false)} className="text-neutral-400 hover:text-white p-0.5 rounded cursor-pointer">
                <X className="w-3 h-3" />
              </button>
            </div>
            <input
              type="text"
              placeholder="https://example.com"
              value={linkUrlInput}
              onChange={(e) => setLinkUrlInput(e.target.value)}
              onMouseDown={(e) => e.stopPropagation()}
              onClick={(e) => e.stopPropagation()}
              className="bg-slate-50 dark:bg-black border border-slate-200 dark:border-neutral-800 rounded px-2.5 py-1.5 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-blue-500 font-sans select-text cursor-text"
              autoFocus
            />
            <button
              type="submit"
              className="bg-blue-600 hover:bg-blue-500 text-white font-bold py-1.5 rounded-lg text-xs transition-colors cursor-pointer shadow-md mt-0.5"
            >
              Apply Link
            </button>
          </form>
        )}
      </div>

      {/* Citation Dropdown */}
      <div className="relative">
        <button
          type="button"
          onMouseDown={(e) => {
            e.preventDefault();
            e.stopPropagation();
            const sel = window.getSelection();
            if (sel && !sel.isCollapsed && sel.rangeCount > 0) {
              savedRangeRef.current = sel.getRangeAt(0).cloneRange();
            }
          }}
          onClick={(e) => {
            e.stopPropagation();
            setShowCitationMenu(!showCitationMenu);
            setShowLinkMenu(false);
            setShowFontFamilyMenu(false);
            setShowFontSizeMenu(false);
            setShowColorMenu(false);
            setShowHighlightMenu(false);
            setShowTableMenu(false);
          }}
          className="p-1.5 hover:bg-neutral-800 rounded-lg text-emerald-400 hover:text-emerald-300 transition-colors flex items-center gap-1 cursor-pointer font-medium"
          title="Add Citation"
        >
          <BookOpen className="w-3.5 h-3.5" />
        </button>

        {showCitationMenu && (
          <form
            onSubmit={handleApplyCitation}
            onMouseDown={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
            className="absolute top-full left-0 mt-1.5 bg-white dark:bg-[#20232b] border border-slate-200 dark:border-neutral-700 rounded-xl shadow-2xl p-2.5 min-w-[250px] flex flex-col gap-2 z-50 text-xs"
          >
            <div className="flex items-center justify-between text-[11px] font-bold text-emerald-400 border-b border-neutral-800 pb-1">
              <span className="flex items-center gap-1"><BookOpen className="w-3.5 h-3.5" /> Insert Citation Tag</span>
              <button type="button" onClick={() => setShowCitationMenu(false)} className="text-neutral-400 hover:text-white p-0.5 rounded cursor-pointer">
                <X className="w-3 h-3" />
              </button>
            </div>

            <div>
              <label className="text-[10px] font-bold text-neutral-400 uppercase block mb-0.5">Source Title</label>
              <input
                type="text"
                placeholder="Author / Study / Book Title"
                value={citeTitleInput}
                onChange={(e) => setCiteTitleInput(e.target.value)}
                onMouseDown={(e) => e.stopPropagation()}
                onClick={(e) => e.stopPropagation()}
                className="w-full bg-slate-50 dark:bg-black border border-slate-200 dark:border-neutral-800 rounded px-2.5 py-1.5 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500 font-sans select-text cursor-text"
                autoFocus
              />
            </div>

            <div>
              <label className="text-[10px] font-bold text-neutral-400 uppercase block mb-0.5">Source URL</label>
              <input
                type="text"
                placeholder="https://example.com/source"
                value={citeUrlInput}
                onChange={(e) => setCiteUrlInput(e.target.value)}
                onMouseDown={(e) => e.stopPropagation()}
                onClick={(e) => e.stopPropagation()}
                className="w-full bg-slate-50 dark:bg-black border border-slate-200 dark:border-neutral-800 rounded px-2.5 py-1.5 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500 font-mono select-text cursor-text"
              />
            </div>

            <button
              type="submit"
              onMouseDown={(e) => {
                e.preventDefault();
                e.stopPropagation();
              }}
              className="bg-emerald-600 hover:bg-emerald-500 text-white font-bold py-1.5 rounded-lg text-xs transition-colors cursor-pointer flex items-center justify-center gap-1 shadow-md mt-0.5"
            >
              <BookOpen className="w-3.5 h-3.5" /> Add Citation Tag
            </button>
          </form>
        )}
      </div>

      {/* Side-by-Side Review Comment Button */}
      <div className="relative">
        <button
          type="button"
          onMouseDown={(e) => {
            e.preventDefault();
            e.stopPropagation();
            const sel = window.getSelection();
            if (sel && !sel.isCollapsed && sel.rangeCount > 0) {
              savedRangeRef.current = sel.getRangeAt(0).cloneRange();
            }
          }}
          onClick={(e) => {
            e.stopPropagation();
            setShowCommentMenu(!showCommentMenu);
            setShowCitationMenu(false);
            setShowLinkMenu(false);
            setShowFontFamilyMenu(false);
            setShowFontSizeMenu(false);
            setShowColorMenu(false);
            setShowHighlightMenu(false);
            setShowTableMenu(false);
          }}
          className="p-1.5 hover:bg-neutral-800 rounded-lg text-amber-400 hover:text-amber-300 transition-colors flex items-center cursor-pointer"
          title="Highlight Line & Leave Comment for Review"
        >
          <MessageSquare className="w-3.5 h-3.5 text-amber-400" />
        </button>

        {showCommentMenu && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              e.stopPropagation();
              if (!commentInputText.trim()) return;
              let targetBlockId: string | undefined = undefined;
              if (savedBlockElementRef.current) {
                const bId = savedBlockElementRef.current.id?.replace('block-input-', '').replace('block-', '');
                if (bId) targetBlockId = bId;
              }
              if (onAddComment) {
                onAddComment(commentInputText.trim(), targetBlockId, selectedText, 'Line Review');
              }
              setShowCommentMenu(false);
              setCommentInputText('');
            }}
            onMouseDown={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
            className="absolute top-full left-0 mt-1.5 bg-[#20232b] border border-amber-500/50 rounded-xl shadow-2xl p-2.5 min-w-[260px] flex flex-col gap-2 z-50 text-xs"
          >
            <div className="flex items-center justify-between text-[11px] font-bold text-amber-400 border-b border-neutral-800 pb-1">
              <span className="flex items-center gap-1">
                <MessageSquare className="w-3.5 h-3.5" /> Leave Review Comment
              </span>
              <button
                type="button"
                onClick={() => setShowCommentMenu(false)}
                className="text-neutral-400 hover:text-white p-0.5 rounded cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            </div>

            <div className="bg-black/60 border border-neutral-800 rounded p-2 text-[10px] text-amber-200/90 font-mono italic line-clamp-2">
              "{selectedText}"
            </div>

            <textarea
              placeholder="Write a comment or review feedback for others..."
              value={commentInputText}
              onChange={(e) => setCommentInputText(e.target.value)}
              onMouseDown={(e) => e.stopPropagation()}
              onClick={(e) => e.stopPropagation()}
              rows={2}
              className="w-full bg-slate-50 dark:bg-black border border-slate-200 dark:border-neutral-800 rounded px-2.5 py-1.5 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-amber-500 font-sans select-text cursor-text resize-none"
              autoFocus
            />

            <button
              type="submit"
              disabled={!commentInputText.trim()}
              onMouseDown={(e) => {
                e.preventDefault();
                e.stopPropagation();
              }}
              className="bg-amber-500 hover:bg-amber-400 text-black font-extrabold py-1.5 rounded-lg text-xs transition-colors cursor-pointer flex items-center justify-center gap-1 shadow-md disabled:opacity-40"
            >
              <Send className="w-3.5 h-3.5" /> Post Side-by-Side Comment
            </button>
          </form>
        )}
      </div>

      {/* LaTeX Formula */}
      <button
        type="button"
        onMouseDown={handleLatex}
        className="p-1.5 hover:bg-neutral-800 rounded-lg text-amber-400 hover:text-amber-300 transition-colors cursor-pointer flex items-center"
        title="Wrap selection in LaTeX formula ($...$)"
      >
        <Sigma className="w-3.5 h-3.5" />
      </button>

      {/* AI Grammar & Writing Polish */}
      <div className="relative">
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            setShowPolishMenu((v) => !v);
            setShowCitationMenu(false);
            setShowLinkMenu(false);
            setShowFontFamilyMenu(false);
            setShowFontSizeMenu(false);
            setShowColorMenu(false);
            setShowHighlightMenu(false);
            setShowTableMenu(false);
            setShowCommentMenu(false);
          }}
          className="px-2 py-1 hover:bg-indigo-600/30 rounded-lg text-indigo-300 hover:text-white transition-colors cursor-pointer flex items-center gap-1 font-medium"
          title="1-Click AI Grammar & Writing Polish"
        >
          {isPolishing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Wand2 className="w-3.5 h-3.5" />}
          <span className="text-[11px] hidden sm:inline">Polish</span>
        </button>

        {showPolishMenu && (
          <div
            onMouseDown={(e) => e.stopPropagation()}
            className="absolute top-full right-0 mt-1.5 bg-[#20232b] border border-indigo-500/40 rounded-xl shadow-2xl p-1.5 min-w-[205px] flex flex-col gap-1 z-50 text-xs"
          >
            <div className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-indigo-300 border-b border-neutral-800">
              AI Writing Polish
            </div>
            {[
              { id: 'grammar' as const, label: 'Fix Grammar & Spelling' },
              { id: 'concise' as const, label: 'Make Concise' },
              { id: 'clarity' as const, label: 'Improve Clarity' },
              { id: 'expand' as const, label: 'Expand Technical Detail' },
            ].map((opt) => (
              <button
                key={opt.id}
                type="button"
                disabled={isPolishing}
                onClick={() => handleApplyAiPolish(opt.id)}
                className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-left text-neutral-200 hover:bg-indigo-600/35 hover:text-white transition-colors cursor-pointer disabled:opacity-50"
              >
                <span>{opt.label}</span>
                {isPolishing && <Loader2 className="w-3 h-3 animate-spin text-indigo-400" />}
              </button>
            ))}
            {polishError && (
              <div className="px-2 py-1.5 text-[11px] text-rose-300 bg-rose-950/50 rounded-lg border border-rose-500/30">
                {polishError}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Clear Formatting */}
      <button
        type="button"
        onMouseDown={handleClearFormat}
        className="p-1.5 hover:bg-neutral-800 rounded-lg text-neutral-400 hover:text-rose-400 transition-colors cursor-pointer"
        title="Clear Formatting"
      >
        <Eraser className="w-3.5 h-3.5" />
      </button>
    </div>
  );
};
