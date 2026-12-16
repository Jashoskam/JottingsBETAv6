import React, { useState, useRef, useEffect } from 'react';
import {
  Plus,
  Trash2,
  Palette,
  Highlighter,
  AlignLeft,
  AlignCenter,
  AlignRight,
  Bold,
  Italic,
  Underline,
  Strikethrough,
  Code,
  Eraser,
  Download,
  Upload,
  Copy,
  Check,
  Sigma,
  FileSpreadsheet,
  Undo2,
  Redo2,
  Grid3x3,
  Rows,
  Square,
  SquareDashed,
  Combine,
  Split,
  TableProperties,
  BarChart3,
  ClipboardPaste,
  Wand2,
  Type,
  Search,
  ChevronDown,
} from 'lucide-react';
import { CellStyle } from '../types';
import { FONT_LIBRARY, ensureFontLoaded } from '../lib/fonts';

export const CELL_BG_PALETTE = [
  { name: 'None', value: '' },
  { name: 'Yellow', value: 'rgba(254, 240, 138, 0.25)', border: '#fef08a' },
  { name: 'Emerald', value: 'rgba(187, 247, 208, 0.25)', border: '#bbf7d0' },
  { name: 'Cyan', value: 'rgba(165, 243, 252, 0.25)', border: '#a5f3fc' },
  { name: 'Indigo', value: 'rgba(199, 210, 254, 0.25)', border: '#c7d2fe' },
  { name: 'Purple', value: 'rgba(233, 213, 255, 0.25)', border: '#e9d5ff' },
  { name: 'Rose', value: 'rgba(251, 207, 232, 0.25)', border: '#fbcfe8' },
  { name: 'Dark Slate', value: 'rgba(30, 41, 59, 0.85)', border: '#475569' },
  { name: 'Midnight Charcoal', value: 'rgba(15, 23, 42, 0.95)', border: '#334155' },
];

export const CELL_TEXT_PALETTE = [
  { name: 'Default', value: '' },
  { name: 'White', value: '#ffffff' },
  { name: 'Slate', value: '#cbd5e1' },
  { name: 'Emerald', value: '#34d399' },
  { name: 'Cyan', value: '#38bdf8' },
  { name: 'Amber', value: '#fbbf24' },
  { name: 'Rose', value: '#f87171' },
  { name: 'Purple', value: '#c084fc' },
  { name: 'Indigo', value: '#818cf8' },
  { name: 'Dark', value: '#0f172a' },
];

export const TABLE_BORDER_COLORS = [
  { name: 'Default', value: '' },
  { name: 'Neutral', value: '#404040' },
  { name: 'Slate', value: '#64748b' },
  { name: 'Cyan', value: '#0891b2' },
  { name: 'Indigo', value: '#6366f1' },
  { name: 'Emerald', value: '#10b981' },
  { name: 'Amber', value: '#f59e0b' },
  { name: 'Rose', value: '#f43f5e' },
  { name: 'White', value: '#e5e5e5' },
];

const CELL_FONT_SIZES = [
  { label: 'Default', value: '' },
  { label: '11px (XS)', value: '11px' },
  { label: '12px (SM)', value: '12px' },
  { label: '13px', value: '13px' },
  { label: '14px (Base)', value: '14px' },
  { label: '15px', value: '15px' },
  { label: '16px (MD)', value: '16px' },
  { label: '18px (LG)', value: '18px' },
  { label: '20px (XL)', value: '20px' },
  { label: '24px (2XL)', value: '24px' },
  { label: '28px (3XL)', value: '28px' },
];

interface TableToolbarProps {
  activeCell: { row: number; col: number } | null;
  activeHeaderCol?: number | null;
  activeCellValue?: string;
  cellRefLabel: string;
  totalRows: number;
  totalCols: number;
  onAddRowAbove: () => void;
  onAddRowBelow: () => void;
  onAddColLeft: () => void;
  onAddColRight: () => void;
  onRemoveRow: () => void;
  onRemoveCol: () => void;
  onMoveRowUp: () => void;
  onMoveRowDown: () => void;
  onApplyBgColor: (color: string) => void;
  onApplyTextColor: (color: string) => void;
  onApplyFontFamily?: (fontFamily: string) => void;
  onApplyFontSize?: (fontSize: string) => void;
  onApplyAlignment: (align: 'left' | 'center' | 'right') => void;
  onToggleBold: () => void;
  onToggleItalic: () => void;
  onToggleUnderline?: () => void;
  onToggleStrikethrough?: () => void;
  onInsertInlineCode?: () => void;
  onOpenLatexModal?: () => void;
  onClearCellStyles: () => void;
  onInsertFormula: (formula: string) => void;
  onFormulaInputChange?: (val: string) => void;
  onCopyTSV: () => void;
  onExportCSV: () => void;
  onImportCSV?: (file: File) => void;
  isCopied: boolean;
  activeStyle?: CellStyle;
  emptyCellCount?: number;
  // Border Customization
  borderStyle?: 'grid' | 'horizontal' | 'outline' | 'none';
  onSelectBorderStyle?: (style: 'grid' | 'horizontal' | 'outline' | 'none') => void;
  borderWidth?: number;
  onSelectBorderWidth?: (width: number) => void;
  borderColor?: string;
  onSelectBorderColor?: (color: string) => void;
  // Merge & Split
  canMergeSelection?: boolean;
  canMergeRight?: boolean;
  canMergeDown?: boolean;
  canSplit?: boolean;
  onMergeSelection?: () => void;
  onMergeRight?: () => void;
  onMergeDown?: () => void;
  onSplitCell?: () => void;
  // Undo / Redo
  canUndo?: boolean;
  canRedo?: boolean;
  onUndo?: () => void;
  onRedo?: () => void;
  // Chart, Paste & Format
  onVisualize?: () => void;
  onPasteData?: () => void;
  onAutoFormatTable?: () => void;
  // Header & Index Settings
  showRowNumbers?: boolean;
  onToggleRowNumbers?: () => void;
  showColumnLetters?: boolean;
  onToggleColumnLetters?: () => void;
  showHeaderRow?: boolean;
  onToggleHeaderRow?: () => void;
  headerTheme?: 'cyan' | 'slate' | 'emerald' | 'indigo' | 'minimal';
  onSelectHeaderTheme?: (theme: 'cyan' | 'slate' | 'emerald' | 'indigo' | 'minimal') => void;
  headerUppercase?: boolean;
  onToggleHeaderUppercase?: () => void;
}

export const TableToolbar: React.FC<TableToolbarProps> = ({
  activeCell,
  activeHeaderCol = null,
  activeCellValue = '',
  cellRefLabel,
  totalRows,
  totalCols,
  onAddRowBelow,
  onAddColRight,
  onRemoveRow,
  onRemoveCol,
  onApplyBgColor,
  onApplyTextColor,
  onApplyFontFamily,
  onApplyFontSize,
  onApplyAlignment,
  onToggleBold,
  onToggleItalic,
  onToggleUnderline,
  onToggleStrikethrough,
  onInsertInlineCode,
  onOpenLatexModal,
  onClearCellStyles,
  onInsertFormula,
  onFormulaInputChange,
  onCopyTSV,
  onExportCSV,
  onImportCSV,
  isCopied,
  activeStyle,
  borderStyle = 'grid',
  onSelectBorderStyle,
  borderWidth = 1,
  onSelectBorderWidth,
  borderColor = '',
  onSelectBorderColor,
  canMergeSelection = false,
  canMergeRight = false,
  canMergeDown = false,
  canSplit = false,
  onMergeSelection,
  onMergeRight,
  onMergeDown,
  onSplitCell,
  canUndo = false,
  canRedo = false,
  onUndo,
  onRedo,
  onVisualize,
  onPasteData,
  onAutoFormatTable,
  showRowNumbers = false,
  onToggleRowNumbers,
  showColumnLetters = false,
  onToggleColumnLetters,
  showHeaderRow = true,
  onToggleHeaderRow,
  headerTheme = 'minimal',
  onSelectHeaderTheme,
  headerUppercase = false,
  onToggleHeaderUppercase,
}) => {
  const [showBgPicker, setShowBgPicker] = useState(false);
  const [showTextPicker, setShowTextPicker] = useState(false);
  const [showFontMenu, setShowFontMenu] = useState(false);
  const [showSizeMenu, setShowSizeMenu] = useState(false);
  const [showFormulaMenu, setShowFormulaMenu] = useState(false);
  const [showBorderMenu, setShowBorderMenu] = useState(false);
  const [showHeadersMenu, setShowHeadersMenu] = useState(false);
  const [fontSearch, setFontSearch] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);
  const toolbarContainerRef = useRef<HTMLDivElement>(null);

  const hasTarget = activeCell !== null || (activeHeaderCol !== null && activeHeaderCol !== undefined);

  const closeAllMenus = (except?: string) => {
    if (except !== 'bg') setShowBgPicker(false);
    if (except !== 'text') setShowTextPicker(false);
    if (except !== 'font') setShowFontMenu(false);
    if (except !== 'size') setShowSizeMenu(false);
    if (except !== 'formula') setShowFormulaMenu(false);
    if (except !== 'border') setShowBorderMenu(false);
    if (except !== 'headers') setShowHeadersMenu(false);
  };

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (toolbarContainerRef.current && !toolbarContainerRef.current.contains(e.target as Node)) {
        closeAllMenus();
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file && onImportCSV) {
      onImportCSV(file);
    }
    if (e.target) {
      e.target.value = '';
    }
  };

  const activeFontLabel = activeStyle?.fontFamily
    ? activeStyle.fontFamily.split(',')[0].replace(/['"]/g, '')
    : 'Font';

  return (
    <div
      ref={toolbarContainerRef}
      data-table-toolbar="true"
      onMouseDown={(e) => {
        const tag = (e.target as HTMLElement)?.tagName;
        if (tag === 'INPUT' || tag === 'SELECT' || tag === 'OPTION') return;
        e.preventDefault();
      }}
      className="sticky top-2 z-40 bg-white/95 dark:bg-[#12141c]/95 border border-slate-200 dark:border-neutral-800/90 rounded-2xl p-2 shadow-xl dark:shadow-2xl backdrop-blur-xl text-slate-800 dark:text-neutral-200 text-xs flex flex-col gap-1.5 font-sans select-none animate-in fade-in zoom-in-98 duration-150"
    >
      {/* Row 1: Cell/Header Reference, Undo/Redo, Value & Rich Content Bar */}
      <div className="flex items-center gap-2 flex-wrap">
        {/* Active Cell or Header Reference Indicator */}
        <div className="bg-slate-100 dark:bg-[#181a24] border border-slate-200 dark:border-neutral-800/90 font-mono text-[11px] text-cyan-400 px-2 py-1 rounded-lg flex items-center gap-1.5 shrink-0 shadow-xs">
          <FileSpreadsheet className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
          <span className="font-bold tracking-wide">{cellRefLabel}</span>
        </div>

        {/* Local Undo / Redo */}
        <div className="flex items-center gap-0.5 bg-slate-100 dark:bg-[#181a24] border border-slate-200 dark:border-neutral-800/90 p-0.5 rounded-lg shrink-0">
          <button
            type="button"
            onClick={onUndo}
            disabled={!canUndo}
            className="p-1 hover:bg-slate-200 dark:hover:bg-neutral-800 text-slate-700 dark:text-neutral-300 disabled:opacity-25 rounded cursor-pointer transition-colors"
            title="Undo (Ctrl+Z)"
          >
            <Undo2 className="w-3.5 h-3.5 text-neutral-300" />
          </button>
          <button
            type="button"
            onClick={onRedo}
            disabled={!canRedo}
            className="p-1 hover:bg-slate-200 dark:hover:bg-neutral-800 text-slate-700 dark:text-neutral-300 disabled:opacity-25 rounded cursor-pointer transition-colors"
            title="Redo (Ctrl+Y)"
          >
            <Redo2 className="w-3.5 h-3.5 text-neutral-300" />
          </button>
        </div>

        {/* Value / Formula Bar Input + Rich Content Quick Actions */}
        <div className="flex items-center gap-1.5 bg-slate-50 dark:bg-[#0c0e15] border border-slate-200 dark:border-neutral-800/80 rounded-lg px-2.5 py-1 flex-1 min-w-[220px] focus-within:border-cyan-500/70 transition-colors">
          <span className="font-mono text-amber-600 dark:text-amber-400 font-extrabold text-xs select-none shrink-0">fx</span>
          <input
            type="text"
            value={activeCellValue}
            onChange={(e) => onFormulaInputChange && onFormulaInputChange(e.target.value)}
            placeholder={
              hasTarget
                ? `Text, Markdown, \`code\`, $LaTeX$, or =SUM(A1:A${totalRows})`
                : 'Click any cell or header to edit content & styling...'
            }
            disabled={!hasTarget}
            className="bg-transparent text-xs font-mono text-slate-900 dark:text-neutral-100 focus:outline-none w-full placeholder:text-slate-400 dark:placeholder:text-neutral-600 disabled:opacity-40"
          />
          <div className="flex items-center gap-1 shrink-0">
            {onInsertInlineCode && (
              <button
                type="button"
                onClick={onInsertInlineCode}
                disabled={!hasTarget}
                className="px-1.5 py-0.5 bg-sky-500/15 hover:bg-sky-500/30 text-sky-300 rounded font-mono text-[10px] border border-sky-500/30 cursor-pointer disabled:opacity-30 transition-colors flex items-center gap-0.5"
                title="Insert inline code (`code`)"
              >
                <Code className="w-2.5 h-2.5" />
                <span>Code</span>
              </button>
            )}
            {onOpenLatexModal && (
              <button
                type="button"
                onClick={onOpenLatexModal}
                disabled={!hasTarget}
                className="px-1.5 py-0.5 bg-violet-500/15 hover:bg-violet-500/30 text-violet-300 rounded font-mono text-[10px] border border-violet-500/30 cursor-pointer disabled:opacity-30 transition-colors flex items-center gap-0.5"
                title="Insert or edit LaTeX math ($...$)"
              >
                <Sigma className="w-2.5 h-2.5" />
                <span>LaTeX</span>
              </button>
            )}
            {activeCell && (
              <>
                <button
                  type="button"
                  onClick={() => onInsertFormula(`=SUM(A1:A${totalRows})`)}
                  className="px-1.5 py-0.5 bg-amber-500/15 hover:bg-amber-500/30 text-amber-300 rounded font-mono text-[10px] border border-amber-500/30 cursor-pointer transition-colors"
                >
                  +SUM
                </button>
                <button
                  type="button"
                  onClick={() => onInsertFormula(`=AVERAGE(A1:A${totalRows})`)}
                  className="px-1.5 py-0.5 bg-indigo-500/15 hover:bg-indigo-500/30 text-indigo-300 rounded font-mono text-[10px] border border-indigo-500/30 cursor-pointer transition-colors"
                >
                  +AVG
                </button>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Row 2: Structure, Typography, Borders, Headers, Colors, Alignments, Export */}
      <div className="flex items-center justify-between gap-1.5 flex-wrap pt-1 border-t border-slate-200 dark:border-neutral-800/60">
        <div className="flex items-center gap-1 flex-wrap">
          {/* Structure Actions: Add Row / Col */}
          <div className="flex items-center gap-0.5 bg-slate-100 dark:bg-[#181a24] border border-slate-200 dark:border-neutral-800/90 p-0.5 rounded-lg">
            <button
              type="button"
              onClick={onAddRowBelow}
              className="px-2 py-1 hover:bg-slate-200 dark:hover:bg-neutral-800 text-slate-700 dark:text-neutral-300 hover:text-white rounded flex items-center gap-1 cursor-pointer transition-colors text-[11px]"
              title="Add Row Below"
            >
              <Plus className="w-3.5 h-3.5 text-indigo-400" />
              <span>Row</span>
            </button>
            <button
              type="button"
              onClick={onAddColRight}
              className="px-2 py-1 hover:bg-slate-200 dark:hover:bg-neutral-800 text-slate-700 dark:text-neutral-300 hover:text-white rounded flex items-center gap-1 cursor-pointer transition-colors text-[11px]"
              title="Add Column Right"
            >
              <Plus className="w-3.5 h-3.5 text-emerald-400" />
              <span>Col</span>
            </button>
          </div>

          {/* Merge & Split */}
          <div className="flex items-center gap-0.5 bg-slate-100 dark:bg-[#181a24] border border-slate-200 dark:border-neutral-800/90 p-0.5 rounded-lg">
            {canMergeSelection && (
              <button
                type="button"
                onClick={onMergeSelection}
                className="px-2 py-1 bg-cyan-950 text-cyan-300 border border-cyan-700/80 font-bold rounded flex items-center gap-1 cursor-pointer hover:bg-cyan-900 transition-colors text-[11px]"
                title="Merge Selected Cells"
              >
                <Combine className="w-3.5 h-3.5 text-cyan-400" />
                <span>Merge</span>
              </button>
            )}
            <button
              type="button"
              onClick={onMergeRight}
              disabled={!canMergeRight}
              className="p-1 hover:bg-indigo-950/80 text-indigo-300 disabled:opacity-25 rounded cursor-pointer transition-colors"
              title="Merge Right →"
            >
              <Combine className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onMergeDown}
              disabled={!canMergeDown}
              className="p-1 hover:bg-indigo-950/80 text-indigo-300 disabled:opacity-25 rounded cursor-pointer transition-colors"
              title="Merge Down ↓"
            >
              <Combine className="w-3.5 h-3.5 rotate-90" />
            </button>
            <button
              type="button"
              onClick={onSplitCell}
              disabled={!canSplit}
              className="p-1 hover:bg-amber-950/80 text-amber-300 disabled:opacity-25 rounded cursor-pointer transition-colors"
              title="Split Cell"
            >
              <Split className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Delete Row / Col */}
          <div className="flex items-center gap-0.5 bg-slate-100 dark:bg-[#181a24] border border-slate-200 dark:border-neutral-800/90 p-0.5 rounded-lg">
            <button
              type="button"
              onClick={onRemoveRow}
              disabled={totalRows <= 1}
              className="px-1.5 py-1 hover:bg-rose-950/80 text-rose-400 disabled:opacity-25 rounded flex items-center gap-1 cursor-pointer transition-colors text-[11px]"
              title="Delete Selected Row"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Row</span>
            </button>
            <button
              type="button"
              onClick={onRemoveCol}
              disabled={totalCols <= 1}
              className="px-1.5 py-1 hover:bg-rose-950/80 text-rose-400 disabled:opacity-25 rounded flex items-center gap-1 cursor-pointer transition-colors text-[11px]"
              title="Delete Selected Column"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Col</span>
            </button>
          </div>

          <div className="w-px h-4 bg-neutral-800 mx-0.5" />

          {/* Font Family Selector */}
          {onApplyFontFamily && (
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  const next = !showFontMenu;
                  closeAllMenus('font');
                  setShowFontMenu(next);
                }}
                className="px-2 py-1 bg-slate-100 dark:bg-[#181a24] hover:bg-slate-200 dark:hover:bg-neutral-800 border border-slate-200 dark:border-neutral-800 rounded-lg text-slate-700 dark:text-neutral-200 flex items-center gap-1 cursor-pointer text-[11px] max-w-[115px]"
                title="Cell / Header Font Family"
              >
                <Type className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                <span className="truncate">{activeFontLabel}</span>
                <ChevronDown className="w-3 h-3 text-neutral-500 shrink-0" />
              </button>

              {showFontMenu && (
                <div className="absolute top-full left-0 mt-1.5 bg-white dark:bg-[#1e212b] border border-slate-200 dark:border-neutral-700 rounded-xl shadow-2xl p-2 w-60 z-50 flex flex-col gap-1.5">
                  <div className="flex items-center gap-1.5 bg-neutral-900 border border-neutral-700 rounded-lg px-2 py-1">
                    <Search className="w-3 h-3 text-neutral-400 shrink-0" />
                    <input
                      type="text"
                      value={fontSearch}
                      onChange={(e) => setFontSearch(e.target.value)}
                      placeholder="Search fonts..."
                      className="bg-transparent text-xs text-neutral-100 outline-none w-full placeholder:text-neutral-500"
                    />
                  </div>
                  <div className="max-h-56 overflow-y-auto custom-scrollbar flex flex-col gap-0.5">
                    <button
                      type="button"
                      onClick={() => {
                        onApplyFontFamily('');
                        setShowFontMenu(false);
                      }}
                      className={`text-left px-2 py-1 rounded text-xs cursor-pointer ${
                        !activeStyle?.fontFamily ? 'bg-cyan-950 text-cyan-300 font-bold' : 'text-neutral-300 hover:bg-neutral-800'
                      }`}
                    >
                      Default Document Font
                    </button>
                    {FONT_LIBRARY.filter((f) =>
                      !fontSearch.trim() || f.name.toLowerCase().includes(fontSearch.trim().toLowerCase())
                    ).map((f) => (
                      <button
                        key={f.name}
                        type="button"
                        onMouseEnter={() => ensureFontLoaded(f)}
                        onClick={() => {
                          ensureFontLoaded(f);
                          onApplyFontFamily(f.cssValue);
                          setShowFontMenu(false);
                        }}
                        style={{ fontFamily: f.cssValue }}
                        className={`text-left px-2 py-1 rounded text-xs cursor-pointer flex items-center justify-between ${
                          activeStyle?.fontFamily === f.cssValue
                            ? 'bg-cyan-950 text-cyan-300 font-bold'
                            : 'text-neutral-200 hover:bg-neutral-800'
                        }`}
                      >
                        <span className="truncate">{f.name}</span>
                        <span className="text-[9px] text-neutral-500 font-mono uppercase shrink-0">{f.category}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Font Size Selector */}
          {onApplyFontSize && (
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  const next = !showSizeMenu;
                  closeAllMenus('size');
                  setShowSizeMenu(next);
                }}
                className="px-2 py-1 bg-slate-100 dark:bg-[#181a24] hover:bg-slate-200 dark:hover:bg-neutral-800 border border-slate-200 dark:border-neutral-800 rounded-lg text-slate-700 dark:text-neutral-200 flex items-center gap-1 cursor-pointer text-[11px]"
                title="Cell / Header Font Size"
              >
                <span className="font-mono">{activeStyle?.fontSize || 'Size'}</span>
                <ChevronDown className="w-3 h-3 text-neutral-500" />
              </button>

              {showSizeMenu && (
                <div className="absolute top-full left-0 mt-1.5 bg-white dark:bg-[#1e212b] border border-slate-200 dark:border-neutral-700 rounded-xl shadow-2xl p-1.5 min-w-[125px] flex flex-col gap-0.5 z-50 max-h-60 overflow-y-auto custom-scrollbar">
                  {CELL_FONT_SIZES.map((sz) => (
                    <button
                      key={sz.label}
                      type="button"
                      onClick={() => {
                        onApplyFontSize(sz.value);
                        setShowSizeMenu(false);
                      }}
                      className={`text-left px-2 py-1 rounded-lg text-xs cursor-pointer ${
                        (activeStyle?.fontSize || '') === sz.value
                          ? 'bg-cyan-950 text-cyan-300 font-bold'
                          : 'text-neutral-200 hover:bg-neutral-800'
                      }`}
                    >
                      {sz.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Custom Border Options Dropdown (Style + Width + Color) */}
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                const next = !showBorderMenu;
                closeAllMenus('border');
                setShowBorderMenu(next);
              }}
              className="px-2 py-1 bg-slate-100 dark:bg-[#181a24] hover:bg-slate-200 dark:hover:bg-neutral-800 border border-slate-200 dark:border-neutral-800 rounded-lg text-slate-700 dark:text-neutral-200 flex items-center gap-1 cursor-pointer text-[11px]"
              title="Customize Table Borders (Style, Thickness, Color)"
            >
              {borderStyle === 'grid' ? (
                <Grid3x3 className="w-3.5 h-3.5 text-cyan-400" />
              ) : borderStyle === 'horizontal' ? (
                <Rows className="w-3.5 h-3.5 text-amber-400" />
              ) : borderStyle === 'outline' ? (
                <Square className="w-3.5 h-3.5 text-indigo-400" />
              ) : (
                <SquareDashed className="w-3.5 h-3.5 text-rose-400" />
              )}
              <span>Borders</span>
            </button>

            {showBorderMenu && (
              <div className="absolute top-full left-0 mt-1.5 bg-white dark:bg-[#1e212b] border border-slate-200 dark:border-neutral-700 rounded-xl shadow-2xl p-2.5 min-w-[235px] flex flex-col gap-2.5 z-50">
                <div className="text-[10px] font-bold uppercase tracking-wider text-neutral-400 px-1">
                  Border Style
                </div>
                <div className="grid grid-cols-2 gap-1">
                  <button
                    type="button"
                    onClick={() => onSelectBorderStyle && onSelectBorderStyle('grid')}
                    className={`flex items-center gap-1.5 px-2 py-1.5 rounded-lg text-xs cursor-pointer ${
                      borderStyle === 'grid' ? 'bg-cyan-950 text-cyan-300 font-bold border border-cyan-700' : 'bg-neutral-800/60 text-neutral-300 hover:bg-neutral-800'
                    }`}
                  >
                    <Grid3x3 className="w-3.5 h-3.5 text-cyan-400" />
                    <span>Full Grid</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onSelectBorderStyle && onSelectBorderStyle('horizontal')}
                    className={`flex items-center gap-1.5 px-2 py-1.5 rounded-lg text-xs cursor-pointer ${
                      borderStyle === 'horizontal' ? 'bg-amber-950 text-amber-300 font-bold border border-amber-700' : 'bg-neutral-800/60 text-neutral-300 hover:bg-neutral-800'
                    }`}
                  >
                    <Rows className="w-3.5 h-3.5 text-amber-400" />
                    <span>Horizontal</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onSelectBorderStyle && onSelectBorderStyle('outline')}
                    className={`flex items-center gap-1.5 px-2 py-1.5 rounded-lg text-xs cursor-pointer ${
                      borderStyle === 'outline' ? 'bg-indigo-950 text-indigo-300 font-bold border border-indigo-700' : 'bg-neutral-800/60 text-neutral-300 hover:bg-neutral-800'
                    }`}
                  >
                    <Square className="w-3.5 h-3.5 text-indigo-400" />
                    <span>Outer Box</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onSelectBorderStyle && onSelectBorderStyle('none')}
                    className={`flex items-center gap-1.5 px-2 py-1.5 rounded-lg text-xs cursor-pointer ${
                      borderStyle === 'none' ? 'bg-rose-950 text-rose-300 font-bold border border-rose-700' : 'bg-neutral-800/60 text-neutral-300 hover:bg-neutral-800'
                    }`}
                  >
                    <SquareDashed className="w-3.5 h-3.5 text-rose-400" />
                    <span>Borderless</span>
                  </button>
                </div>

                {onSelectBorderWidth && (
                  <div className="border-t border-neutral-700/80 pt-2">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-neutral-400 px-1 mb-1">
                      Border Thickness
                    </div>
                    <div className="flex items-center gap-1">
                      {[1, 2, 3].map((w) => (
                        <button
                          key={w}
                          type="button"
                          onClick={() => onSelectBorderWidth(w)}
                          className={`flex-1 py-1 rounded-lg text-[11px] font-mono cursor-pointer border ${
                            borderWidth === w
                              ? 'bg-cyan-950 text-cyan-200 border-cyan-500 font-bold'
                              : 'bg-neutral-800 text-neutral-300 border-neutral-700 hover:bg-neutral-700'
                          }`}
                        >
                          {w}px
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {onSelectBorderColor && (
                  <div className="border-t border-neutral-700/80 pt-2">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-neutral-400 px-1 mb-1.5 flex items-center justify-between">
                      <span>Border Color</span>
                      <label className="cursor-pointer text-[10px] text-cyan-400 hover:underline flex items-center gap-1">
                        <span>Custom</span>
                        <input
                          type="color"
                          value={borderColor || '#404040'}
                          onChange={(e) => onSelectBorderColor(e.target.value)}
                          className="w-4 h-4 rounded cursor-pointer bg-transparent border-0 p-0"
                        />
                      </label>
                    </div>
                    <div className="flex items-center gap-1.5 flex-wrap px-0.5">
                      {TABLE_BORDER_COLORS.map((c) => (
                        <button
                          key={c.name}
                          type="button"
                          onClick={() => onSelectBorderColor(c.value)}
                          className={`w-5 h-5 rounded-full border hover:scale-125 transition-transform cursor-pointer ${
                            borderColor === c.value ? 'ring-2 ring-cyan-400 ring-offset-1 ring-offset-[#1e212b]' : ''
                          }`}
                          style={{
                            backgroundColor: c.value || '#262626',
                            borderColor: c.value || '#525252',
                          }}
                          title={`Border Color: ${c.name}`}
                        />
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Flexible Header & Row Number Options Dropdown */}
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                const next = !showHeadersMenu;
                closeAllMenus('headers');
                setShowHeadersMenu(next);
              }}
              className="px-2 py-1 bg-slate-100 dark:bg-[#181a24] hover:bg-slate-200 dark:hover:bg-neutral-800 border border-slate-200 dark:border-neutral-800 rounded-lg text-slate-700 dark:text-neutral-200 flex items-center gap-1 cursor-pointer text-[11px]"
              title="Header Formatting, Row Numbers (Sl. No) & Column Letters"
            >
              <TableProperties className="w-3.5 h-3.5 text-cyan-400" />
              <span>Header</span>
            </button>

            {showHeadersMenu && (
              <div className="absolute top-full left-0 mt-1.5 bg-white dark:bg-[#1e212b] border border-slate-200 dark:border-neutral-700 rounded-xl shadow-2xl p-2.5 min-w-[235px] flex flex-col gap-1.5 z-50">
                <div className="text-[10px] font-bold uppercase tracking-wider text-neutral-400 px-1">
                  Headers & Indices
                </div>

                <button
                  type="button"
                  onClick={() => onToggleHeaderRow && onToggleHeaderRow()}
                  className="flex items-center justify-between px-2 py-1.5 rounded-lg text-xs hover:bg-neutral-800 text-neutral-200 cursor-pointer"
                >
                  <span>Show Header Row</span>
                  <span className={`text-[10px] px-1.5 py-0.5 rounded font-mono ${showHeaderRow ? 'bg-emerald-900 text-emerald-300 font-bold' : 'bg-neutral-800 text-neutral-400'}`}>
                    {showHeaderRow ? 'ON' : 'OFF'}
                  </span>
                </button>

                {onToggleRowNumbers && (
                  <button
                    type="button"
                    onClick={() => onToggleRowNumbers()}
                    className="flex items-center justify-between px-2 py-1.5 rounded-lg text-xs hover:bg-neutral-800 text-neutral-200 cursor-pointer"
                  >
                    <span>Row Numbers (Sl. No)</span>
                    <span className={`text-[10px] px-1.5 py-0.5 rounded font-mono ${showRowNumbers ? 'bg-cyan-900 text-cyan-300 font-bold' : 'bg-neutral-800 text-neutral-400'}`}>
                      {showRowNumbers ? 'ON' : 'OFF'}
                    </span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => onToggleColumnLetters && onToggleColumnLetters()}
                  className="flex items-center justify-between px-2 py-1.5 rounded-lg text-xs hover:bg-neutral-800 text-neutral-200 cursor-pointer"
                >
                  <span>Column Letters (A,B,C)</span>
                  <span className={`text-[10px] px-1.5 py-0.5 rounded font-mono ${showColumnLetters ? 'bg-cyan-900 text-cyan-300 font-bold' : 'bg-neutral-800 text-neutral-400'}`}>
                    {showColumnLetters ? 'ON' : 'OFF'}
                  </span>
                </button>

                {onToggleHeaderUppercase && (
                  <button
                    type="button"
                    onClick={() => onToggleHeaderUppercase()}
                    className="flex items-center justify-between px-2 py-1.5 rounded-lg text-xs hover:bg-neutral-800 text-neutral-200 cursor-pointer"
                  >
                    <span>Uppercase Headers</span>
                    <span className={`text-[10px] px-1.5 py-0.5 rounded font-mono ${headerUppercase ? 'bg-indigo-900 text-indigo-300 font-bold' : 'bg-neutral-800 text-neutral-400'}`}>
                      {headerUppercase ? 'ON' : 'OFF'}
                    </span>
                  </button>
                )}

                <div className="border-t border-neutral-700/80 pt-1.5">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-neutral-400 px-1 mb-1">
                    Header Theme Preset
                  </div>
                  <div className="grid grid-cols-2 gap-1">
                    {(['minimal', 'slate', 'cyan', 'emerald', 'indigo'] as const).map((theme) => (
                      <button
                        key={theme}
                        type="button"
                        onClick={() => {
                          onSelectHeaderTheme && onSelectHeaderTheme(theme);
                          setShowHeadersMenu(false);
                        }}
                        className={`capitalize px-2 py-1 text-[11px] rounded border cursor-pointer ${
                          headerTheme === theme
                            ? 'bg-cyan-950 text-cyan-200 border-cyan-500 font-bold'
                            : 'bg-neutral-800 text-neutral-300 border-neutral-700 hover:bg-neutral-700'
                        }`}
                      >
                        {theme}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Cell / Header Background Color Picker */}
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                const next = !showBgPicker;
                closeAllMenus('bg');
                setShowBgPicker(next);
              }}
              className="p-1.5 bg-slate-100 dark:bg-[#181a24] hover:bg-slate-200 dark:hover:bg-neutral-800 border border-slate-200 dark:border-neutral-800 rounded-lg text-slate-700 dark:text-neutral-200 flex items-center gap-1 cursor-pointer"
              title="Cell / Header Background Color"
            >
              <Highlighter className="w-3.5 h-3.5 text-yellow-400" />
              {activeStyle?.bg && <span className="w-2 h-2 rounded-full border border-white" style={{ backgroundColor: activeStyle.bg }} />}
            </button>

            {showBgPicker && (
              <div className="absolute top-full left-0 mt-1.5 bg-white dark:bg-[#1e212b] border border-slate-200 dark:border-neutral-700 rounded-xl shadow-2xl p-2 z-50 flex items-center gap-1.5 flex-wrap min-w-[220px]">
                {CELL_BG_PALETTE.map((c) => (
                  <button
                    key={c.name}
                    type="button"
                    onClick={() => {
                      onApplyBgColor(c.value);
                      setShowBgPicker(false);
                    }}
                    className="w-5 h-5 rounded-full border hover:scale-125 transition-transform cursor-pointer"
                    style={{ backgroundColor: c.value || 'transparent', borderColor: c.border || '#525252' }}
                    title={`Fill: ${c.name}`}
                  />
                ))}
                <label className="flex items-center gap-1 ml-1 pl-1.5 border-l border-neutral-700 cursor-pointer text-[10px] text-neutral-300" title="Custom background color">
                  <input
                    type="color"
                    value={activeStyle?.bg?.startsWith('#') ? activeStyle.bg : '#1e293b'}
                    onChange={(e) => onApplyBgColor(e.target.value)}
                    className="w-5 h-5 rounded cursor-pointer bg-transparent border-0 p-0"
                  />
                </label>
              </div>
            )}
          </div>

          {/* Cell / Header Text Color Picker */}
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                const next = !showTextPicker;
                closeAllMenus('text');
                setShowTextPicker(next);
              }}
              className="p-1.5 bg-slate-100 dark:bg-[#181a24] hover:bg-slate-200 dark:hover:bg-neutral-800 border border-slate-200 dark:border-neutral-800 rounded-lg text-slate-700 dark:text-neutral-200 flex items-center gap-1 cursor-pointer"
              title="Cell / Header Text Color"
            >
              <Palette className="w-3.5 h-3.5 text-indigo-400" />
              {activeStyle?.color && <span className="w-2 h-2 rounded-full border border-white" style={{ backgroundColor: activeStyle.color }} />}
            </button>

            {showTextPicker && (
              <div className="absolute top-full left-0 mt-1.5 bg-white dark:bg-[#1e212b] border border-slate-200 dark:border-neutral-700 rounded-xl shadow-2xl p-2 z-50 flex items-center gap-1.5 flex-wrap min-w-[230px]">
                {CELL_TEXT_PALETTE.map((c) => (
                  <button
                    key={c.name}
                    type="button"
                    onClick={() => {
                      onApplyTextColor(c.value);
                      setShowTextPicker(false);
                    }}
                    className="w-5 h-5 rounded-full border border-neutral-600 hover:scale-125 transition-transform cursor-pointer"
                    style={{ backgroundColor: c.value || '#ffffff' }}
                    title={`Text: ${c.name}`}
                  />
                ))}
                <label className="flex items-center gap-1 ml-1 pl-1.5 border-l border-neutral-700 cursor-pointer text-[10px] text-neutral-300" title="Custom text color">
                  <input
                    type="color"
                    value={activeStyle?.color?.startsWith('#') ? activeStyle.color : '#ffffff'}
                    onChange={(e) => onApplyTextColor(e.target.value)}
                    className="w-5 h-5 rounded cursor-pointer bg-transparent border-0 p-0"
                  />
                </label>
              </div>
            )}
          </div>

          {/* Bold, Italic, Underline, Strikethrough */}
          <div className="flex items-center gap-0.5 bg-slate-100 dark:bg-[#181a24] border border-slate-200 dark:border-neutral-800/90 p-0.5 rounded-lg">
            <button
              type="button"
              onClick={onToggleBold}
              className={`p-1 rounded cursor-pointer transition-colors ${
                activeStyle?.bold ? 'bg-indigo-600/40 text-indigo-300' : 'hover:bg-slate-200 dark:hover:bg-neutral-800 text-slate-700 dark:text-neutral-300'
              }`}
              title="Bold"
            >
              <Bold className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onToggleItalic}
              className={`p-1 rounded cursor-pointer transition-colors ${
                activeStyle?.italic ? 'bg-indigo-600/40 text-indigo-300' : 'hover:bg-slate-200 dark:hover:bg-neutral-800 text-slate-700 dark:text-neutral-300'
              }`}
              title="Italic"
            >
              <Italic className="w-3.5 h-3.5" />
            </button>
            {onToggleUnderline && (
              <button
                type="button"
                onClick={onToggleUnderline}
                className={`p-1 rounded cursor-pointer transition-colors ${
                  activeStyle?.underline ? 'bg-indigo-600/40 text-indigo-300' : 'hover:bg-slate-200 dark:hover:bg-neutral-800 text-slate-700 dark:text-neutral-300'
                }`}
                title="Underline"
              >
                <Underline className="w-3.5 h-3.5" />
              </button>
            )}
            {onToggleStrikethrough && (
              <button
                type="button"
                onClick={onToggleStrikethrough}
                className={`p-1 rounded cursor-pointer transition-colors ${
                  activeStyle?.strikethrough ? 'bg-indigo-600/40 text-indigo-300' : 'hover:bg-slate-200 dark:hover:bg-neutral-800 text-slate-700 dark:text-neutral-300'
                }`}
                title="Strikethrough"
              >
                <Strikethrough className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Alignments */}
          <div className="flex items-center gap-0.5 bg-slate-100 dark:bg-[#181a24] border border-slate-200 dark:border-neutral-800/90 p-0.5 rounded-lg">
            <button
              type="button"
              onClick={() => onApplyAlignment('left')}
              className={`p-1 rounded cursor-pointer transition-colors ${
                activeStyle?.align === 'left' || !activeStyle?.align ? 'bg-indigo-600/40 text-indigo-300' : 'hover:bg-slate-200 dark:hover:bg-neutral-800 text-slate-700 dark:text-neutral-300'
              }`}
              title="Align Left"
            >
              <AlignLeft className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onApplyAlignment('center')}
              className={`p-1 rounded cursor-pointer transition-colors ${
                activeStyle?.align === 'center' ? 'bg-indigo-600/40 text-indigo-300' : 'hover:bg-slate-200 dark:hover:bg-neutral-800 text-slate-700 dark:text-neutral-300'
              }`}
              title="Align Center"
            >
              <AlignCenter className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onApplyAlignment('right')}
              className={`p-1 rounded cursor-pointer transition-colors ${
                activeStyle?.align === 'right' ? 'bg-indigo-600/40 text-indigo-300' : 'hover:bg-slate-200 dark:hover:bg-neutral-800 text-slate-700 dark:text-neutral-300'
              }`}
              title="Align Right"
            >
              <AlignRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Clear Style */}
          <button
            type="button"
            onClick={onClearCellStyles}
            className="p-1.5 hover:bg-rose-950 text-neutral-400 hover:text-rose-400 rounded-lg transition-colors cursor-pointer"
            title="Clear Cell / Header Formatting"
          >
            <Eraser className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Right Tools Group: Formulas, AutoFormat, Paste, Visualize, Copy, Export */}
        <div className="flex items-center gap-1 flex-wrap">
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                const next = !showFormulaMenu;
                closeAllMenus('formula');
                setShowFormulaMenu(next);
              }}
              className="px-2 py-1 bg-slate-100 dark:bg-[#181a24] hover:bg-slate-200 dark:hover:bg-neutral-800 border border-slate-200 dark:border-neutral-800 text-amber-400 font-mono font-bold rounded-lg cursor-pointer flex items-center gap-1 text-[11px]"
              title="Formula Library"
            >
              <Sigma className="w-3.5 h-3.5 text-amber-400" />
              <span>Formulas</span>
            </button>

            {showFormulaMenu && (
              <div className="absolute top-full right-0 mt-1.5 bg-white dark:bg-[#1b1e26] border border-slate-200 dark:border-neutral-700 rounded-xl shadow-2xl p-2 min-w-[210px] max-h-[300px] overflow-y-auto flex flex-col gap-1 z-50 custom-scrollbar">
                <div className="text-[10px] font-bold uppercase tracking-wider text-amber-400/90 px-2 pt-1 pb-0.5">
                  Math & Aggregations
                </div>
                {[
                  { label: `=SUM(A1:A${totalRows})`, desc: 'Sum' },
                  { label: `=AVERAGE(A1:A${totalRows})`, desc: 'Avg' },
                  { label: `=COUNT(A1:A${totalRows})`, desc: 'Count' },
                  { label: `=MAX(A1:A${totalRows})`, desc: 'Max' },
                  { label: `=MIN(A1:A${totalRows})`, desc: 'Min' },
                ].map((f) => (
                  <button
                    key={f.desc}
                    type="button"
                    onClick={() => {
                      onInsertFormula(f.label);
                      setShowFormulaMenu(false);
                    }}
                    className="text-left px-2 py-1 text-xs text-neutral-200 hover:bg-amber-600/30 hover:text-amber-300 rounded-lg cursor-pointer font-mono flex items-center justify-between"
                  >
                    <span>={f.desc.toUpperCase()}(Range)</span>
                    <span className="text-[10px] text-neutral-400">{f.desc}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {onAutoFormatTable && (
            <button
              type="button"
              onClick={onAutoFormatTable}
              className="px-2 py-1 bg-gradient-to-r from-indigo-950 to-purple-950 hover:from-indigo-900 hover:to-purple-900 border border-indigo-700/80 text-indigo-200 font-semibold rounded-lg cursor-pointer flex items-center gap-1 text-[11px] shadow-sm transition-all"
              title="Auto-fit column widths & clean whitespace"
            >
              <Wand2 className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
              <span>Format</span>
            </button>
          )}

          {onPasteData && (
            <button
              type="button"
              onClick={onPasteData}
              className="p-1.5 bg-slate-100 dark:bg-[#181a24] hover:bg-slate-200 dark:hover:bg-neutral-800 border border-slate-200 dark:border-neutral-800 text-slate-700 dark:text-neutral-200 rounded-lg cursor-pointer flex items-center gap-1 text-[11px]"
              title="Paste Excel / CSV Data"
            >
              <ClipboardPaste className="w-3.5 h-3.5 text-emerald-400" />
            </button>
          )}

          {onVisualize && (
            <button
              type="button"
              onClick={onVisualize}
              className="px-2 py-1 bg-purple-950/80 hover:bg-purple-900 border border-purple-700/80 text-purple-200 rounded-lg cursor-pointer flex items-center gap-1 text-[11px] transition-colors"
              title="Generate Chart"
            >
              <BarChart3 className="w-3.5 h-3.5 text-purple-400" />
              <span>Chart</span>
            </button>
          )}

          <button
            type="button"
            onClick={onCopyTSV}
            className="p-1.5 bg-slate-100 dark:bg-[#181a24] hover:bg-slate-200 dark:hover:bg-neutral-800 border border-slate-200 dark:border-neutral-800 text-slate-700 dark:text-neutral-200 rounded-lg cursor-pointer flex items-center gap-1 text-[11px]"
            title="Copy Table TSV"
          >
            {isCopied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5 text-indigo-400" />}
          </button>

          <button
            type="button"
            onClick={onExportCSV}
            className="px-2 py-1 bg-cyan-950 hover:bg-cyan-900 border border-cyan-700/80 text-cyan-300 font-medium rounded-lg cursor-pointer flex items-center gap-1 text-[11px] transition-colors"
            title="Export CSV"
          >
            <Download className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
            <span>CSV</span>
          </button>

          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,.tsv,.txt"
            onChange={handleFileChange}
            className="hidden"
          />

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="px-2 py-1 bg-emerald-950/80 hover:bg-emerald-900 border border-emerald-700/80 text-emerald-300 font-medium rounded-lg cursor-pointer flex items-center gap-1 text-[11px] transition-colors"
            title="Import CSV or TSV file"
          >
            <Upload className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <span>Import</span>
          </button>
        </div>
      </div>
    </div>
  );
};
