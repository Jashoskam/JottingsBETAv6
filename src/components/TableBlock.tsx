import React, { useState, useEffect, useRef } from 'react';
import {
  ArrowUp,
  ArrowDown,
  AlignLeft,
  AlignCenter,
  AlignRight,
  BarChart3,
  LineChart,
  PieChart,
  AreaChart,
  X,
  Sparkles,
  ClipboardPaste,
  FileSpreadsheet,
  Download,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart as ReBarChart,
  Bar,
  LineChart as ReLineChart,
  Line,
  AreaChart as ReAreaChart,
  Area,
  PieChart as RePieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  Tooltip,
  Legend,
  CartesianGrid,
} from 'recharts';
import { ControlledContentEditable } from './ControlledContentEditable';
import { FormattedContent } from './FormattedContent';
import { TableToolbar } from './TableToolbar';
import { LatexEquationDialog, LatexAnchorRect } from './LatexEquationDialog';
import { LatexAutocompleteMenu } from './LatexAutocompleteMenu';
import { CellStyle, CellSpan, TableDataStructure, JotDocument } from '../types';
import {
  parseTsvOrCsvText,
  normalizeMarkdownTables,
  isMarkdownTableRowLine,
  isMarkdownTableSeparatorLine,
  splitMarkdownTableCells,
} from '../utils/clipboardParser';
import { ensureFontLoaded } from '../lib/fonts';
import { captureClickCaretHint, placeCaretInContentEditable, ClickCaretHint } from '../utils/caretUtils';
import { useAppTheme } from '../context/ThemeContext';

interface TableBlockProps {
  content: string;
  tableData?: TableDataStructure;
  onChange: (updates: { content: string; tableData: TableDataStructure }) => void;
  isFocused?: boolean;
  readOnly?: boolean;
  fillHeight?: boolean;
  allDocs?: JotDocument[];
  onSelectDocument?: (docId: string) => void;
}

export function tableDataToMarkdown(headers: string[], rows: string[][]): string {
  if (!headers || headers.length === 0) return '';
  const headerLine = `| ${headers.map((h) => h || ' ').join(' | ')} |`;
  const separatorLine = `| ${headers.map(() => '---').join(' | ')} |`;
  const rowLines = rows.map((r) => `| ${r.map((cell) => cell || ' ').join(' | ')} |`).join('\n');
  return `${headerLine}\n${separatorLine}\n${rowLines}`;
}

export function markdownToTableData(md: string): { headers: string[]; rows: string[][] } {
  const fallback = {
    headers: ['Item / Name', 'Category', 'Quantity', 'Price ($)', 'Total ($)'],
    rows: [
      ['Product Alpha', 'Hardware', '12', '45.00', '540.00'],
      ['Product Beta', 'Software', '5', '120.00', '600.00'],
      ['Product Gamma', 'Services', '8', '85.00', '680.00'],
    ],
  };

  if (!md || typeof md !== 'string') {
    return fallback;
  }

  const normalized = normalizeMarkdownTables(md);
  const lines = normalized
    .trim()
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && isMarkdownTableRowLine(l));

  if (lines.length < 2) {
    return fallback;
  }

  const sepIdx = lines.findIndex(isMarkdownTableSeparatorLine);
  const parsedRows = lines
    .filter((_, idx) => idx !== sepIdx)
    .map((l) => splitMarkdownTableCells(l))
    .filter((cells) => cells.length > 0);

  if (parsedRows.length === 0) {
    return fallback;
  }

  const numCols = Math.max(...parsedRows.map((r) => r.length), 1);
  const headers = [...parsedRows[0]];
  while (headers.length < numCols) headers.push(`Col ${headers.length + 1}`);

  const rows = parsedRows.slice(1).map((r) => {
    const padded = [...r];
    while (padded.length < numCols) padded.push('');
    return padded.slice(0, numCols);
  });

  return { headers, rows };
}

function getColumnLabel(index: number): string {
  let label = '';
  let i = index;
  while (i >= 0) {
    label = String.fromCharCode((i % 26) + 65) + label;
    i = Math.floor(i / 26) - 1;
  }
  return label;
}

function parseCellRef(ref: string): { col: number; row: number } | null {
  const m = ref.trim().toUpperCase().match(/^([A-Z]+)([0-9]+)$/);
  if (!m) return null;
  const colStr = m[1];
  let colIdx = 0;
  for (let i = 0; i < colStr.length; i++) {
    colIdx = colIdx * 26 + (colStr.charCodeAt(i) - 64);
  }
  return { col: colIdx - 1, row: parseInt(m[2], 10) - 1 };
}

function getCellValue(r: number, c: number, rows: string[][], visited = new Set<string>()): string {
  if (!rows[r] || rows[r][c] === undefined) return '';
  const cellKey = `${r}-${c}`;
  if (visited.has(cellKey)) return '#CIRCULAR!';
  const val = rows[r][c];
  if (val.startsWith('=')) {
    visited.add(cellKey);
    return evaluateFormulaWithVisited(val, rows, visited);
  }
  return val;
}

function getCellNumericValue(r: number, c: number, rows: string[][], visited = new Set<string>()): number {
  const valStr = getCellValue(r, c, rows, visited);
  const cleanStr = valStr.replace(/[^0-9.-]+/g, '');
  const num = parseFloat(cleanStr);
  return isNaN(num) ? 0 : num;
}

function evaluateFormulaWithVisited(formula: string, rows: string[][], visited = new Set<string>()): string {
  if (!formula.startsWith('=')) return formula;

  const expr = formula.substring(1).trim();
  const upperExpr = expr.toUpperCase();

  // 1. Statistical & Range Functions: SUM, AVERAGE, AVG, COUNT, COUNTA, MAX, MIN, PRODUCT, MEDIAN
  const fnMatch = upperExpr.match(/^(SUM|AVERAGE|AVG|COUNT|COUNTA|MAX|MIN|PRODUCT|MEDIAN)\s*(?:\((.*)\))?$/);
  if (fnMatch) {
    const fn = fnMatch[1];
    const argsContent = fnMatch[2] !== undefined ? fnMatch[2].trim() : '';

    const numValues: number[] = [];
    const rawValues: string[] = [];

    if (!argsContent) {
      // Empty parens like =SUM() or =AVERAGE(): aggregate ALL numeric cells in the table!
      rows.forEach((r, rIdx) => {
        r.forEach((_, cIdx) => {
          const valStr = getCellValue(rIdx, cIdx, rows, new Set(visited));
          rawValues.push(valStr);
          const num = parseFloat(valStr.replace(/[^0-9.-]+/g, ''));
          if (!isNaN(num)) numValues.push(num);
        });
      });
    } else {
      const args = argsContent.split(',').map((a) => a.trim());
      args.forEach((arg) => {
        const rangeParts = arg.split(':').map((p) => p.trim());
        if (rangeParts.length === 2) {
          const start = parseCellRef(rangeParts[0]);
          const end = parseCellRef(rangeParts[1]);
          if (start && end) {
            for (let r = Math.min(start.row, end.row); r <= Math.max(start.row, end.row); r++) {
              for (let c = Math.min(start.col, end.col); c <= Math.max(start.col, end.col); c++) {
                const valStr = getCellValue(r, c, rows, new Set(visited));
                rawValues.push(valStr);
                const num = parseFloat(valStr.replace(/[^0-9.-]+/g, ''));
                if (!isNaN(num)) numValues.push(num);
              }
            }
          }
        } else {
          const ref = parseCellRef(arg);
          if (ref) {
            const valStr = getCellValue(ref.row, ref.col, rows, new Set(visited));
            rawValues.push(valStr);
            const num = parseFloat(valStr.replace(/[^0-9.-]+/g, ''));
            if (!isNaN(num)) numValues.push(num);
          } else {
            const num = parseFloat(arg);
            if (!isNaN(num)) numValues.push(num);
          }
        }
      });
    }

    if (fn === 'SUM') {
      const sum = numValues.reduce((a, b) => a + b, 0);
      return Number.isInteger(sum) ? sum.toString() : sum.toFixed(2);
    }
    if (fn === 'AVERAGE' || fn === 'AVG') {
      if (numValues.length === 0) return '0';
      const avg = numValues.reduce((a, b) => a + b, 0) / numValues.length;
      return Number.isInteger(avg) ? avg.toString() : avg.toFixed(2);
    }
    if (fn === 'COUNT') return numValues.length.toString();
    if (fn === 'COUNTA') return rawValues.filter((v) => v.trim() !== '').length.toString();
    if (fn === 'MAX') return numValues.length ? Math.max(...numValues).toString() : '0';
    if (fn === 'MIN') return numValues.length ? Math.min(...numValues).toString() : '0';
    if (fn === 'PRODUCT') {
      if (numValues.length === 0) return '0';
      const prod = numValues.reduce((a, b) => a * b, 1);
      return Number.isInteger(prod) ? prod.toString() : prod.toFixed(2);
    }
    if (fn === 'MEDIAN') {
      if (numValues.length === 0) return '0';
      const sorted = [...numValues].sort((a, b) => a - b);
      const mid = Math.floor(sorted.length / 2);
      const med = sorted.length % 2 !== 0 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
      return Number.isInteger(med) ? med.toString() : med.toFixed(2);
    }
  }

  // 2. Single or dual argument functions: ROUND(val, dec)
  const roundMatch = upperExpr.match(/^ROUND\((.+),([0-9]+)\)$/);
  if (roundMatch) {
    const valArg = evaluateFormulaWithVisited('=' + roundMatch[1], rows, new Set(visited));
    const dec = parseInt(roundMatch[2], 10);
    const num = parseFloat(valArg.replace(/[^0-9.-]+/g, ''));
    if (isNaN(num)) return '#VALUE!';
    return num.toFixed(dec);
  }

  // ABS(val), SQRT(val), UPPER(val), LOWER(val)
  const singleFuncMatch = upperExpr.match(/^(ABS|SQRT|UPPER|LOWER)\((.+)\)$/);
  if (singleFuncMatch) {
    const fn = singleFuncMatch[1];
    const argStr = singleFuncMatch[2];
    let argVal = argStr;
    const ref = parseCellRef(argStr);
    if (ref) argVal = getCellValue(ref.row, ref.col, rows, new Set(visited));

    if (fn === 'UPPER') return argVal.toUpperCase();
    if (fn === 'LOWER') return argVal.toLowerCase();

    const num = parseFloat(argVal.replace(/[^0-9.-]+/g, ''));
    if (isNaN(num)) return '#VALUE!';
    if (fn === 'ABS') return Math.abs(num).toString();
    if (fn === 'SQRT') return num >= 0 ? Math.sqrt(num).toFixed(2) : '#NUM!';
  }

  // POWER(base, exp)
  const powerMatch = upperExpr.match(/^POWER\((.+),(.+)\)$/);
  if (powerMatch) {
    const ref1 = parseCellRef(powerMatch[1]);
    const num1 = ref1 ? getCellNumericValue(ref1.row, ref1.col, rows, new Set(visited)) : parseFloat(powerMatch[1]);
    const ref2 = parseCellRef(powerMatch[2]);
    const num2 = ref2 ? getCellNumericValue(ref2.row, ref2.col, rows, new Set(visited)) : parseFloat(powerMatch[2]);
    if (isNaN(num1) || isNaN(num2)) return '#VALUE!';
    const res = Math.pow(num1, num2);
    return Number.isInteger(res) ? res.toString() : res.toFixed(2);
  }

  // CONCAT or CONCATENATE
  const concatMatch = upperExpr.match(/^(CONCAT|CONCATENATE)\((.+)\)$/);
  if (concatMatch) {
    const argsStr = concatMatch[2];
    const parts = argsStr.split(',').map((p) => p.trim());
    const res = parts
      .map((p) => {
        if ((p.startsWith('"') && p.endsWith('"')) || (p.startsWith("'") && p.endsWith("'"))) {
          return p.slice(1, -1);
        }
        const ref = parseCellRef(p);
        if (ref) return getCellValue(ref.row, ref.col, rows, new Set(visited));
        return p;
      })
      .join('');
    return res;
  }

  // IF(condition, trueVal, falseVal)
  const ifMatch = upperExpr.match(/^IF\((.+),(.+),(.+)\)$/);
  if (ifMatch) {
    const condStr = ifMatch[1].trim();
    const trueVal = ifMatch[2].trim().replace(/^['"]|['"]$/g, '');
    const falseVal = ifMatch[3].trim().replace(/^['"]|['"]$/g, '');

    let isTrue = false;
    const opMatch = condStr.match(/^([A-Z0-9]+)\s*(>=|<=|>|<|=|!=)\s*([A-Z0-9."']+)/);
    if (opMatch) {
      const leftRef = parseCellRef(opMatch[1]);
      const leftVal = leftRef ? getCellNumericValue(leftRef.row, leftRef.col, rows, new Set(visited)) : parseFloat(opMatch[1]);
      const op = opMatch[2];
      const rightRef = parseCellRef(opMatch[3]);
      const rightVal = rightRef ? getCellNumericValue(rightRef.row, rightRef.col, rows, new Set(visited)) : parseFloat(opMatch[3]);

      if (op === '>') isTrue = leftVal > rightVal;
      else if (op === '<') isTrue = leftVal < rightVal;
      else if (op === '>=') isTrue = leftVal >= rightVal;
      else if (op === '<=') isTrue = leftVal <= rightVal;
      else if (op === '=' || op === '==') isTrue = leftVal === rightVal;
      else if (op === '!=') isTrue = leftVal !== rightVal;
    }

    const resRaw = isTrue ? trueVal : falseVal;
    const resRef = parseCellRef(resRaw);
    if (resRef) return getCellValue(resRef.row, resRef.col, rows, new Set(visited));
    return resRaw;
  }

  // 3. General mathematical expression evaluation (e.g. =A1+B1*2, =(A1+B1)/C1, =A1*1.05)
  try {
    const replacedExpr = upperExpr.replace(/([A-Z]+[0-9]+)/g, (match) => {
      const ref = parseCellRef(match);
      if (!ref) return '0';
      const val = getCellNumericValue(ref.row, ref.col, rows, new Set(visited));
      return val.toString();
    });

    if (/^[0-9\.\+\-\*\/\%\(\)\s]+$/.test(replacedExpr)) {
      if (/\/\s*0(?![0-9\.])/.test(replacedExpr)) return '#DIV/0!';
      const res = Function(`"use strict"; return (${replacedExpr})`)();
      if (typeof res === 'number') {
        if (!isFinite(res)) return '#DIV/0!';
        if (isNaN(res)) return '#VALUE!';
        return Number.isInteger(res) ? res.toString() : res.toFixed(2);
      }
    }
  } catch (e) {
    // fallback to single reference or error
  }

  // 4. Single cell reference fallback
  const singleRef = parseCellRef(upperExpr);
  if (singleRef) {
    return getCellValue(singleRef.row, singleRef.col, rows, new Set(visited));
  }

  return '#VALUE!';
}

function evaluateFormula(formula: string, headers: string[], rows: string[][]): string {
  if (!formula.startsWith('=')) return formula;
  return evaluateFormulaWithVisited(formula, rows);
}

function adjustFormulaReferences(formula: string, rowOffset: number, colOffset: number): string {
  if (!formula.startsWith('=')) return formula;

  return formula.replace(/([A-Z]+)([0-9]+)/g, (match, colStr, rowStr) => {
    let colIdx = 0;
    for (let i = 0; i < colStr.length; i++) {
      colIdx = colIdx * 26 + (colStr.charCodeAt(i) - 64);
    }
    colIdx -= 1;
    let rowIdx = parseInt(rowStr, 10) - 1;

    const newColIdx = Math.max(0, colIdx + colOffset);
    const newRowIdx = Math.max(0, rowIdx + rowOffset);

    let label = '';
    let i = newColIdx;
    while (i >= 0) {
      label = String.fromCharCode((i % 26) + 65) + label;
      i = Math.floor(i / 26) - 1;
    }
    return `${label}${newRowIdx + 1}`;
  });
}

interface TableSnapshot {
  headers: string[];
  rows: string[][];
  cellStyles: Record<string, CellStyle>;
  cellSpans: Record<string, CellSpan>;
  borderStyle: 'grid' | 'horizontal' | 'outline' | 'none';
  borderWidth: number;
  borderColor: string;
  columnAlignments: ('left' | 'center' | 'right')[];
  columnWidths: number[];
  headerTheme: 'cyan' | 'slate' | 'emerald' | 'indigo' | 'minimal';
  headerUppercase: boolean;
  showRowNumbers: boolean;
  showColumnLetters: boolean;
  showHeaderRow: boolean;
}

export const TableBlock: React.FC<TableBlockProps> = ({
  content,
  tableData: initialTableData,
  onChange,
  isFocused = false,
  readOnly = false,
  fillHeight = false,
  allDocs,
  onSelectDocument,
}) => {
  const { isLight } = useAppTheme();
  const [headers, setHeaders] = useState<string[]>(() => {
    if (initialTableData && initialTableData.headers?.length) {
      return initialTableData.headers;
    }
    return markdownToTableData(content).headers;
  });

  const [rows, setRows] = useState<string[][]>(() => {
    if (initialTableData && initialTableData.rows?.length) {
      return initialTableData.rows;
    }
    return markdownToTableData(content).rows;
  });

  const [cellStyles, setCellStyles] = useState<Record<string, CellStyle>>(() => initialTableData?.cellStyles || {});
  const [cellSpans, setCellSpans] = useState<Record<string, CellSpan>>(() => initialTableData?.cellSpans || {});
  const [borderStyle, setBorderStyle] = useState<'grid' | 'horizontal' | 'outline' | 'none'>(
    initialTableData?.borderStyle || 'horizontal'
  );
  const [borderWidth, setBorderWidth] = useState<number>(initialTableData?.borderWidth ?? 1);
  const [borderColor, setBorderColor] = useState<string>(initialTableData?.borderColor || '');
  const [columnAlignments, setColumnAlignments] = useState<('left' | 'center' | 'right')[]>(() =>
    initialTableData?.columnAlignments || headers.map(() => 'left')
  );
  const [columnWidths, setColumnWidths] = useState<number[]>(() =>
    initialTableData?.columnWidths || headers.map(() => 150)
  );
  const [headerTheme, setHeaderTheme] = useState<'cyan' | 'slate' | 'emerald' | 'indigo' | 'minimal'>(
    initialTableData?.headerTheme || 'minimal'
  );
  const [headerUppercase, setHeaderUppercase] = useState<boolean>(
    initialTableData?.headerUppercase ?? false
  );
  const [zebraStripes, setZebraStripes] = useState<boolean>(initialTableData?.zebraStripes ?? false);
  const [showColumnLetters, setShowColumnLetters] = useState<boolean>(
    initialTableData?.showColumnLetters ?? false
  );
  const [showRowNumbers, setShowRowNumbers] = useState<boolean>(
    initialTableData?.showRowNumbers ?? false
  );
  const [showHeaderRow, setShowHeaderRow] = useState<boolean>(
    initialTableData?.showHeaderRow ?? true
  );
  const [caption, setCaption] = useState<string>(initialTableData?.caption || '');

  const [activeCell, setActiveCell] = useState<{ row: number; col: number } | null>(null);
  const [activeHeaderCol, setActiveHeaderCol] = useState<number | null>(null);
  const [editingCell, setEditingCell] = useState<{ row: number; col: number } | null>(null);
  const pendingCaretHintRef = useRef<ClickCaretHint | null>(null);

  const [selectionStart, setSelectionStart] = useState<{ row: number; col: number } | null>(null);
  const [selectionEnd, setSelectionEnd] = useState<{ row: number; col: number } | null>(null);
  const [isDraggingSelection, setIsDraggingSelection] = useState<boolean>(false);
  const [isDraggingFillHandle, setIsDraggingFillHandle] = useState<boolean>(false);
  const [fillStartRange, setFillStartRange] = useState<{ minRow: number; maxRow: number; minCol: number; maxCol: number } | null>(null);
  const [fillTargetCell, setFillTargetCell] = useState<{ row: number; col: number } | null>(null);
  const [copiedNotification, setCopiedNotification] = useState(false);
  const [resizingColIdx, setResizingColIdx] = useState<number | null>(null);

  const [latexModalState, setLatexModalState] = useState<{
    isOpen: boolean;
    row: number;
    col: number;
    initialMath: string;
    originalMath: string | null;
    initialDisplayMode: boolean;
    anchorRect?: LatexAnchorRect | null;
  }>({
    isOpen: false,
    row: 0,
    col: 0,
    initialMath: '',
    originalMath: null,
    initialDisplayMode: false,
    anchorRect: null,
  });

  const [latexAutocompleteState, setLatexAutocompleteState] = useState<{
    isOpen: boolean;
    row: number;
    col: number;
    searchQuery: string;
    position: { top: number; left: number };
  }>({
    isOpen: false,
    row: 0,
    col: 0,
    searchQuery: '',
    position: { top: 300, left: 300 },
  });

  // Visualization Chart State
  const [showChart, setShowChart] = useState<boolean>(false);
  const [chartType, setChartType] = useState<'bar' | 'line' | 'area' | 'pie'>('bar');
  const [chartXCol, setChartXCol] = useState<number>(0);

  // Paste Modal State
  const [showPasteModal, setShowPasteModal] = useState<boolean>(false);
  const [pasteInputText, setPasteInputText] = useState<string>('');

  const tableContainerRef = useRef<HTMLDivElement>(null);

  // History stack for Table-level local Undo/Redo
  const historyRef = useRef<TableSnapshot[]>([]);
  const historyIdxRef = useRef<number>(-1);
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);
  const isUndoRedoActionRef = useRef(false);

  const updateUndoRedoState = () => {
    setCanUndo(historyIdxRef.current > 0);
    setCanRedo(historyIdxRef.current < historyRef.current.length - 1);
  };

  const pushSnapshot = (snapshot: TableSnapshot) => {
    if (isUndoRedoActionRef.current) return;
    const nextHistory = historyRef.current.slice(0, historyIdxRef.current + 1);
    nextHistory.push(snapshot);
    if (nextHistory.length > 50) nextHistory.shift();
    historyRef.current = nextHistory;
    historyIdxRef.current = nextHistory.length - 1;
    updateUndoRedoState();
  };

  useEffect(() => {
    Object.values(cellStyles).forEach((s) => {
      if (s?.fontFamily) ensureFontLoaded(s.fontFamily);
    });
  }, [cellStyles]);

  useEffect(() => {
    if (historyRef.current.length === 0) {
      const initialSnapshot: TableSnapshot = {
        headers,
        rows,
        cellStyles,
        cellSpans,
        borderStyle,
        borderWidth,
        borderColor,
        columnAlignments,
        columnWidths,
        headerTheme,
        headerUppercase,
        showRowNumbers,
        showColumnLetters,
        showHeaderRow,
      };
      historyRef.current = [initialSnapshot];
      historyIdxRef.current = 0;
      updateUndoRedoState();
    }
  }, []);

  useEffect(() => {
    const handleMouseUp = () => {
      if (isDraggingFillHandle) {
        handleExecuteAutoFill();
        setIsDraggingFillHandle(false);
        setFillStartRange(null);
        setFillTargetCell(null);
      }
      setIsDraggingSelection(false);
    };
    window.addEventListener('mouseup', handleMouseUp);
    return () => {
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isDraggingFillHandle, fillStartRange, fillTargetCell, rows, headers, cellStyles]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target?.closest('#selection-floating-toolbar') ||
        target?.closest('[data-table-toolbar="true"]')
      ) {
        return;
      }
      if (tableContainerRef.current && !tableContainerRef.current.contains(target as Node)) {
        setActiveCell(null);
        setActiveHeaderCol(null);
        setEditingCell(null);
        setSelectionStart(null);
        setSelectionEnd(null);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, []);

  const initialDataJson = JSON.stringify({ content, initialTableData });
  const prevInitialDataRef = useRef(initialDataJson);
  const lastEmittedJsonRef = useRef(initialDataJson);

  useEffect(() => {
    if (prevInitialDataRef.current !== initialDataJson) {
      prevInitialDataRef.current = initialDataJson;
      if (initialDataJson === lastEmittedJsonRef.current) {
        return;
      }
      if (initialTableData && initialTableData.headers?.length) {
        setHeaders(initialTableData.headers);
        setRows(initialTableData.rows || []);
        if (initialTableData.cellStyles) setCellStyles(initialTableData.cellStyles);
        if (initialTableData.cellSpans) setCellSpans(initialTableData.cellSpans);
        if (initialTableData.borderStyle) setBorderStyle(initialTableData.borderStyle);
        if (initialTableData.borderWidth !== undefined) setBorderWidth(initialTableData.borderWidth);
        if (initialTableData.borderColor !== undefined) setBorderColor(initialTableData.borderColor);
        if (initialTableData.columnAlignments) setColumnAlignments(initialTableData.columnAlignments);
        if (initialTableData.columnWidths) setColumnWidths(initialTableData.columnWidths);
        if (initialTableData.headerTheme) setHeaderTheme(initialTableData.headerTheme);
        if (initialTableData.headerUppercase !== undefined) setHeaderUppercase(initialTableData.headerUppercase);
        if (initialTableData.zebraStripes !== undefined) setZebraStripes(initialTableData.zebraStripes);
        if (initialTableData.showRowNumbers !== undefined) setShowRowNumbers(initialTableData.showRowNumbers);
        if (initialTableData.showColumnLetters !== undefined) setShowColumnLetters(initialTableData.showColumnLetters);
        if (initialTableData.showHeaderRow !== undefined) setShowHeaderRow(initialTableData.showHeaderRow);
        if (initialTableData.caption !== undefined) setCaption(initialTableData.caption);
      } else if (content) {
        const parsed = markdownToTableData(content);
        setHeaders(parsed.headers);
        setRows(parsed.rows);
      }
    }
  }, [initialDataJson, content, initialTableData]);

  const updateTable = (
    newHeaders: string[],
    newRows: string[][],
    newCellStyles = cellStyles,
    newColumnAlignments = columnAlignments,
    newHeaderTheme = headerTheme,
    newZebraStripes = zebraStripes,
    newColumnWidths = columnWidths,
    newBorderStyle = borderStyle,
    newCellSpans = cellSpans,
    newCaption = caption,
    newShowColumnLetters = showColumnLetters,
    newShowHeaderRow = showHeaderRow,
    extra?: {
      borderWidth?: number;
      borderColor?: string;
      headerUppercase?: boolean;
      showRowNumbers?: boolean;
    }
  ) => {
    const nextBorderWidth = extra?.borderWidth ?? borderWidth;
    const nextBorderColor = extra?.borderColor ?? borderColor;
    const nextHeaderUppercase = extra?.headerUppercase ?? headerUppercase;
    const nextShowRowNumbers = extra?.showRowNumbers ?? showRowNumbers;

    setHeaders(newHeaders);
    setRows(newRows);
    setCellStyles(newCellStyles);
    setColumnAlignments(newColumnAlignments);
    setHeaderTheme(newHeaderTheme);
    setZebraStripes(newZebraStripes);
    setColumnWidths(newColumnWidths);
    setBorderStyle(newBorderStyle);
    setBorderWidth(nextBorderWidth);
    setBorderColor(nextBorderColor);
    setCellSpans(newCellSpans);
    setCaption(newCaption);
    setShowColumnLetters(newShowColumnLetters);
    setShowHeaderRow(newShowHeaderRow);
    setHeaderUppercase(nextHeaderUppercase);
    setShowRowNumbers(nextShowRowNumbers);

    pushSnapshot({
      headers: newHeaders,
      rows: newRows,
      cellStyles: newCellStyles,
      cellSpans: newCellSpans,
      borderStyle: newBorderStyle,
      borderWidth: nextBorderWidth,
      borderColor: nextBorderColor,
      columnAlignments: newColumnAlignments,
      columnWidths: newColumnWidths,
      headerTheme: newHeaderTheme,
      headerUppercase: nextHeaderUppercase,
      showRowNumbers: nextShowRowNumbers,
      showColumnLetters: newShowColumnLetters,
      showHeaderRow: newShowHeaderRow,
    });

    const markdown = tableDataToMarkdown(newHeaders, newRows);
    const nextPayload = {
      content: markdown,
      tableData: {
        headers: newHeaders,
        rows: newRows,
        cellStyles: newCellStyles,
        cellSpans: newCellSpans,
        borderStyle: newBorderStyle,
        borderWidth: nextBorderWidth,
        borderColor: nextBorderColor,
        columnAlignments: newColumnAlignments,
        columnWidths: newColumnWidths,
        headerTheme: newHeaderTheme,
        headerUppercase: nextHeaderUppercase,
        zebraStripes: newZebraStripes,
        showColumnLetters: newShowColumnLetters,
        showRowNumbers: nextShowRowNumbers,
        showHeaderRow: newShowHeaderRow,
        caption: newCaption,
      },
    };
    lastEmittedJsonRef.current = JSON.stringify({
      content: nextPayload.content,
      initialTableData: nextPayload.tableData,
    });
    onChange(nextPayload);
  };

  const applySnapshot = (snap: TableSnapshot) => {
    setHeaders(snap.headers);
    setRows(snap.rows);
    setCellStyles(snap.cellStyles);
    setCellSpans(snap.cellSpans);
    setBorderStyle(snap.borderStyle);
    setBorderWidth(snap.borderWidth);
    setBorderColor(snap.borderColor);
    setColumnAlignments(snap.columnAlignments);
    setColumnWidths(snap.columnWidths);
    setHeaderTheme(snap.headerTheme);
    setHeaderUppercase(snap.headerUppercase);
    setShowRowNumbers(snap.showRowNumbers);
    setShowColumnLetters(snap.showColumnLetters);
    setShowHeaderRow(snap.showHeaderRow);

    const markdown = tableDataToMarkdown(snap.headers, snap.rows);
    const nextPayload = {
      content: markdown,
      tableData: {
        headers: snap.headers,
        rows: snap.rows,
        cellStyles: snap.cellStyles,
        cellSpans: snap.cellSpans,
        borderStyle: snap.borderStyle,
        borderWidth: snap.borderWidth,
        borderColor: snap.borderColor,
        columnAlignments: snap.columnAlignments,
        columnWidths: snap.columnWidths,
        headerTheme: snap.headerTheme,
        headerUppercase: snap.headerUppercase,
        zebraStripes,
        showColumnLetters: snap.showColumnLetters,
        showRowNumbers: snap.showRowNumbers,
        showHeaderRow: snap.showHeaderRow,
        caption,
      },
    };
    lastEmittedJsonRef.current = JSON.stringify({
      content: nextPayload.content,
      initialTableData: nextPayload.tableData,
    });
    onChange(nextPayload);
  };

  const handleUndo = () => {
    if (historyIdxRef.current <= 0) return;
    isUndoRedoActionRef.current = true;
    historyIdxRef.current -= 1;
    const snap = historyRef.current[historyIdxRef.current];
    if (snap) applySnapshot(snap);
    isUndoRedoActionRef.current = false;
    updateUndoRedoState();
  };

  const handleRedo = () => {
    if (historyIdxRef.current >= historyRef.current.length - 1) return;
    isUndoRedoActionRef.current = true;
    historyIdxRef.current += 1;
    const snap = historyRef.current[historyIdxRef.current];
    if (snap) applySnapshot(snap);
    isUndoRedoActionRef.current = false;
    updateUndoRedoState();
  };

  // Process pasted CSV/TSV/Excel text or HTML table
  const processPastedData = (pastedText: string, customStartRow?: number, customStartCol?: number) => {
    if (!pastedText || !pastedText.trim()) return;

    let parsedGrid: string[][] = [];

    // Check if pastedText contains HTML table structure
    if (pastedText.toLowerCase().includes('<table') || pastedText.toLowerCase().includes('<tr')) {
      try {
        const parser = new DOMParser();
        const doc = parser.parseFromString(pastedText, 'text/html');
        const trEls = Array.from(doc.querySelectorAll('tr'));
        trEls.forEach((tr) => {
          const rowCells: string[] = [];
          const tdEls = tr.querySelectorAll('td, th');
          tdEls.forEach((td) => {
            rowCells.push((td.textContent || '').trim().replace(/\u00A0/g, ' '));
          });
          if (rowCells.length > 0) parsedGrid.push(rowCells);
        });
      } catch (e) {
        // Fallback to text parsing
      }
    }

    if (parsedGrid.length === 0) {
      const rawLines = pastedText.trim().split(/\r?\n/).filter((l) => l.length > 0);
      if (rawLines.length === 0) return;

      const isTSV = rawLines.some((l) => l.includes('\t'));
      parsedGrid = rawLines.map((line) => {
        if (isTSV) {
          return line.split('\t').map((c) => c.trim().replace(/^"|"$/g, '').replace(/\u00A0/g, ' '));
        }
        const cells: string[] = [];
        let current = '';
        let inQuotes = false;
        for (let i = 0; i < line.length; i++) {
          const char = line[i];
          if (char === '"') {
            inQuotes = !inQuotes;
          } else if (char === ',' && !inQuotes) {
            cells.push(current.trim().replace(/^"|"$/g, ''));
            current = '';
          } else {
            current += char;
          }
        }
        cells.push(current.trim().replace(/^"|"$/g, ''));
        return cells;
      });
    }

    if (parsedGrid.length === 0 || parsedGrid[0].length === 0) return;

    const startRow = customStartRow !== undefined ? customStartRow : (activeCell ? activeCell.row : 0);
    const startCol = customStartCol !== undefined ? customStartCol : (activeCell ? activeCell.col : 0);

    const requiredRows = Math.max(rows.length, startRow + parsedGrid.length);
    const requiredCols = Math.max(headers.length, startCol + Math.max(...parsedGrid.map((r) => r.length)));

    const newHeaders = [...headers];
    while (newHeaders.length < requiredCols) {
      newHeaders.push(`Column ${getColumnLabel(newHeaders.length)}`);
    }

    const newRows: string[][] = [];
    for (let r = 0; r < requiredRows; r++) {
      const existingRow = rows[r] ? [...rows[r]] : [];
      while (existingRow.length < requiredCols) {
        existingRow.push('');
      }
      newRows.push(existingRow);
    }

    for (let r = 0; r < parsedGrid.length; r++) {
      for (let c = 0; c < parsedGrid[r].length; c++) {
        const targetR = startRow + r;
        const targetC = startCol + c;
        if (targetR < requiredRows && targetC < requiredCols) {
          newRows[targetR][targetC] = parsedGrid[r][c];
        }
      }
    }

    const newColumnWidths = [...columnWidths];
    while (newColumnWidths.length < requiredCols) {
      newColumnWidths.push(150);
    }

    const newColumnAlignments = [...columnAlignments];
    while (newColumnAlignments.length < requiredCols) {
      newColumnAlignments.push('left');
    }

    updateTable(
      newHeaders,
      newRows,
      cellStyles,
      newColumnAlignments,
      headerTheme,
      zebraStripes,
      newColumnWidths,
      borderStyle,
      cellSpans,
      caption
    );
    setShowPasteModal(false);
    setPasteInputText('');
    setCopiedNotification(true);
    setTimeout(() => setCopiedNotification(false), 2000);
  };

  const handleCellPaste = (e: React.ClipboardEvent<HTMLElement>, rowIdx: number, colIdx: number) => {
    const clipboardData = e.clipboardData;
    if (!clipboardData) return;

    const htmlData = clipboardData.getData('text/html');
    const plainText = clipboardData.getData('text/plain');

    if (
      (plainText && (plainText.includes('\t') || plainText.includes('\n'))) ||
      (htmlData && (htmlData.toLowerCase().includes('<table') || htmlData.toLowerCase().includes('<tr')))
    ) {
      e.preventDefault();
      e.stopPropagation();
      setActiveCell({ row: rowIdx, col: colIdx });
      processPastedData(htmlData || plainText, rowIdx, colIdx);
    }
  };

  const handlePasteFromClipboard = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text && (text.includes('\t') || text.includes('\n') || text.includes(','))) {
        processPastedData(text);
        return;
      }
    } catch {
      // Fallback
    }
    setShowPasteModal(true);
  };

  // Chart Rendering Helpers
  const CHART_COLORS = ['#38bdf8', '#34d399', '#fbbf24', '#f87171', '#c084fc', '#818cf8', '#f472b6', '#2dd4bf'];

  const getChartData = () => {
    return rows.map((row, rIdx) => {
      const xValRaw = row[chartXCol] !== undefined ? row[chartXCol] : `Row ${rIdx + 1}`;
      const xVal = xValRaw.startsWith('=') ? evaluateFormula(xValRaw, headers, rows) : xValRaw;
      const dataObj: Record<string, any> = { name: xVal || `Row ${rIdx + 1}` };

      headers.forEach((h, cIdx) => {
        if (cIdx !== chartXCol) {
          const rawCell = row[cIdx] || '0';
          const evaluated = rawCell.startsWith('=') ? evaluateFormula(rawCell, headers, rows) : rawCell;
          const cleanNum = parseFloat(evaluated.replace(/[^0-9.-]+/g, ''));
          const keyName = h.trim() || `Col ${getColumnLabel(cIdx)}`;
          dataObj[keyName] = isNaN(cleanNum) ? 0 : cleanNum;
        }
      });
      return dataObj;
    });
  };

  // Keyboard navigation between cells
  const focusCellElement = (row: number, col: number, clickTargetEl?: HTMLElement, clientX?: number, clientY?: number) => {
    if (readOnly) return;
    if (clickTargetEl && clientX !== undefined && clientY !== undefined) {
      pendingCaretHintRef.current = captureClickCaretHint(clickTargetEl, clientX, clientY);
    } else {
      pendingCaretHintRef.current = null;
    }
    setActiveHeaderCol(null);
    setActiveCell({ row, col });
    setEditingCell({ row, col });
    setSelectionStart({ row, col });
    setSelectionEnd({ row, col });
    requestAnimationFrame(() => {
      const el = document.getElementById(`table-cell-${row}-${col}`) as HTMLElement | null;
      if (!el) return;
      const hint = pendingCaretHintRef.current;
      pendingCaretHintRef.current = null;
      if (hint) placeCaretInContentEditable(el, hint);
      else el.focus();
    });
  };

  const focusHeaderElement = (col: number, clickTargetEl?: HTMLElement, clientX?: number, clientY?: number) => {
    if (readOnly) return;
    if (clickTargetEl && clientX !== undefined && clientY !== undefined) {
      pendingCaretHintRef.current = captureClickCaretHint(clickTargetEl, clientX, clientY);
    } else {
      pendingCaretHintRef.current = null;
    }
    setActiveCell(null);
    setActiveHeaderCol(col);
    setEditingCell({ row: -1, col });
    setSelectionStart(null);
    setSelectionEnd(null);
    requestAnimationFrame(() => {
      const el = document.getElementById(`table-header-${col}`) as HTMLElement | null;
      if (!el) return;
      const hint = pendingCaretHintRef.current;
      pendingCaretHintRef.current = null;
      if (hint) placeCaretInContentEditable(el, hint);
      else el.focus();
    });
  };

  const handleCellKeyDown = (
    e: React.KeyboardEvent<HTMLElement>,
    rowIdx: number,
    colIdx: number
  ) => {
    if (latexAutocompleteState.isOpen && ['ArrowUp', 'ArrowDown', 'Enter', 'Tab', 'Escape'].includes(e.key)) {
      return;
    }

    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      if (e.shiftKey) handleRedo();
      else handleUndo();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
      e.preventDefault();
      handleRedo();
      return;
    }

    if (e.shiftKey && ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
      e.preventDefault();
      const start = selectionStart || { row: rowIdx, col: colIdx };
      const currentEnd = selectionEnd || { row: rowIdx, col: colIdx };
      let newRow = currentEnd.row;
      let newCol = currentEnd.col;
      if (e.key === 'ArrowUp') newRow = Math.max(0, currentEnd.row - 1);
      if (e.key === 'ArrowDown') newRow = Math.min(rows.length - 1, currentEnd.row + 1);
      if (e.key === 'ArrowLeft') newCol = Math.max(0, currentEnd.col - 1);
      if (e.key === 'ArrowRight') newCol = Math.min(headers.length - 1, currentEnd.col + 1);

      setSelectionStart(start);
      setSelectionEnd({ row: newRow, col: newCol });
      return;
    }

    const cellContent = rows[rowIdx]?.[colIdx] || '';
    const isMultiline = cellContent.includes('\n') || e.currentTarget.innerText.includes('\n');

    if (e.key === 'Escape') {
      e.stopPropagation();
      setEditingCell(null);
      return;
    }

    if (e.key === 'ArrowUp' && (!isMultiline || e.altKey)) {
      e.preventDefault();
      if (rowIdx > 0) focusCellElement(rowIdx - 1, colIdx);
      else if (showHeaderRow) focusHeaderElement(colIdx);
    } else if (e.key === 'ArrowDown' && (!isMultiline || e.altKey)) {
      e.preventDefault();
      if (rowIdx < rows.length - 1) focusCellElement(rowIdx + 1, colIdx);
    } else if (e.key === 'ArrowLeft' && e.altKey) {
      e.preventDefault();
      if (colIdx > 0) focusCellElement(rowIdx, colIdx - 1);
    } else if (e.key === 'ArrowRight' && e.altKey) {
      e.preventDefault();
      if (colIdx < headers.length - 1) focusCellElement(rowIdx, colIdx + 1);
    } else if (e.key === 'Tab') {
      e.preventDefault();
      if (e.shiftKey) {
        if (colIdx > 0) focusCellElement(rowIdx, colIdx - 1);
        else if (rowIdx > 0) focusCellElement(rowIdx - 1, headers.length - 1);
        else if (showHeaderRow) focusHeaderElement(headers.length - 1);
      } else {
        if (colIdx < headers.length - 1) focusCellElement(rowIdx, colIdx + 1);
        else if (rowIdx < rows.length - 1) focusCellElement(rowIdx + 1, 0);
        else {
          addRowBelow();
        }
      }
    }
  };

  const handleHeaderKeyDown = (e: React.KeyboardEvent<HTMLElement>, colIdx: number) => {
    if (latexAutocompleteState.isOpen && ['ArrowUp', 'ArrowDown', 'Enter', 'Tab', 'Escape'].includes(e.key)) {
      return;
    }
    if (e.key === 'Escape') {
      e.stopPropagation();
      setEditingCell(null);
      return;
    }
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (rows.length > 0) focusCellElement(0, colIdx);
    } else if (e.key === 'ArrowDown' && e.altKey) {
      e.preventDefault();
      if (rows.length > 0) focusCellElement(0, colIdx);
    } else if (e.key === 'ArrowLeft' && e.altKey) {
      e.preventDefault();
      if (colIdx > 0) focusHeaderElement(colIdx - 1);
    } else if (e.key === 'ArrowRight' && e.altKey) {
      e.preventDefault();
      if (colIdx < headers.length - 1) focusHeaderElement(colIdx + 1);
    } else if (e.key === 'Tab') {
      e.preventDefault();
      if (e.shiftKey) {
        if (colIdx > 0) focusHeaderElement(colIdx - 1);
      } else {
        if (colIdx < headers.length - 1) focusHeaderElement(colIdx + 1);
        else if (rows.length > 0) focusCellElement(0, 0);
      }
    }
  };

  const startColumnResize = (colIdx: number, e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const startX = e.clientX;
    const startWidth = columnWidths[colIdx] || 150;

    const onMouseMove = (moveEvent: MouseEvent) => {
      const deltaX = moveEvent.clientX - startX;
      const newWidth = Math.max(70, startWidth + deltaX);
      setColumnWidths((prev) => {
        const copy = [...prev];
        copy[colIdx] = newWidth;
        return copy;
      });
    };

    const onMouseUp = () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      setResizingColIdx(null);
      setColumnWidths((latestWidths) => {
        updateTable(headers, rows, cellStyles, columnAlignments, headerTheme, zebraStripes, latestWidths);
        return latestWidths;
      });
    };

    setResizingColIdx(colIdx);
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
  };

  const getCellKey = (rIdx: number, cIdx: number) => `${rIdx}-${cIdx}`;
  const getHeaderKey = (cIdx: number) => `h-${cIdx}`;

  const getSelectionBounds = () => {
    if (selectionStart && selectionEnd) {
      return {
        minRow: Math.min(selectionStart.row, selectionEnd.row),
        maxRow: Math.max(selectionStart.row, selectionEnd.row),
        minCol: Math.min(selectionStart.col, selectionEnd.col),
        maxCol: Math.max(selectionStart.col, selectionEnd.col),
      };
    }
    if (activeCell) {
      return {
        minRow: activeCell.row,
        maxRow: activeCell.row,
        minCol: activeCell.col,
        maxCol: activeCell.col,
      };
    }
    return null;
  };

  const isCellInSelection = (r: number, c: number) => {
    const bounds = getSelectionBounds();
    if (!bounds) return false;
    return r >= bounds.minRow && r <= bounds.maxRow && c >= bounds.minCol && c <= bounds.maxCol;
  };

  const isCellInFillPreview = (r: number, c: number) => {
    if (!isDraggingFillHandle || !fillStartRange || !fillTargetCell) return false;
    const { minRow, maxRow, minCol, maxCol } = fillStartRange;
    const targetRow = fillTargetCell.row;
    const targetCol = fillTargetCell.col;

    if (targetRow > maxRow) {
      return r > maxRow && r <= targetRow && c >= minCol && c <= maxCol;
    }
    if (targetCol > maxCol) {
      return c > maxCol && c <= targetCol && r >= minRow && r <= maxRow;
    }
    return false;
  };

  const handleFillHandleMouseDown = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const bounds = getSelectionBounds();
    if (!bounds) return;
    setIsDraggingFillHandle(true);
    setFillStartRange(bounds);
    setFillTargetCell({ row: bounds.maxRow, col: bounds.maxCol });
  };

  const handleExecuteAutoFill = () => {
    if (!fillStartRange || !fillTargetCell) return;
    const { minRow, maxRow, minCol, maxCol } = fillStartRange;
    const targetRow = fillTargetCell.row;
    const targetCol = fillTargetCell.col;

    let newRows = rows.map((r) => [...r]);
    let newStyles = { ...cellStyles };

    // Fill Down
    if (targetRow > maxRow) {
      const srcHeight = maxRow - minRow + 1;
      for (let r = maxRow + 1; r <= targetRow; r++) {
        const stepOffset = r - maxRow;
        const srcRowIdx = minRow + ((r - (maxRow + 1)) % srcHeight);
        const rowDelta = r - srcRowIdx;

        for (let c = minCol; c <= maxCol; c++) {
          const srcVal = rows[srcRowIdx][c] || '';
          const srcStyleKey = getCellKey(srcRowIdx, c);
          const tgtStyleKey = getCellKey(r, c);

          if (srcVal.startsWith('=')) {
            newRows[r][c] = adjustFormulaReferences(srcVal, rowDelta, 0);
          } else {
            const num = parseFloat(srcVal);
            if (!isNaN(num) && srcVal.trim() === num.toString()) {
              if (srcHeight > 1) {
                const val1 = parseFloat(rows[minRow][c]) || 0;
                const val2 = parseFloat(rows[maxRow][c]) || 0;
                const step = (val2 - val1) / (srcHeight - 1 || 1);
                const val = val2 + step * stepOffset;
                newRows[r][c] = Number.isInteger(val) ? val.toString() : val.toFixed(2);
              } else {
                const val = num + stepOffset;
                newRows[r][c] = val.toString();
              }
            } else {
              const matchTrailingDigits = srcVal.match(/^(.*?)(\d+)$/);
              if (matchTrailingDigits) {
                const prefix = matchTrailingDigits[1];
                const digits = parseInt(matchTrailingDigits[2], 10);
                newRows[r][c] = `${prefix}${digits + stepOffset}`;
              } else {
                newRows[r][c] = srcVal;
              }
            }
          }
          if (cellStyles[srcStyleKey]) {
            newStyles[tgtStyleKey] = { ...cellStyles[srcStyleKey] };
          }
        }
      }
    }
    // Fill Right
    else if (targetCol > maxCol) {
      const srcWidth = maxCol - minCol + 1;
      for (let c = maxCol + 1; c <= targetCol; c++) {
        const stepOffset = c - maxCol;
        const srcColIdx = minCol + ((c - (maxCol + 1)) % srcWidth);
        const colDelta = c - srcColIdx;

        for (let r = minRow; r <= maxRow; r++) {
          const srcVal = rows[r][srcColIdx] || '';
          const srcStyleKey = getCellKey(r, srcColIdx);
          const tgtStyleKey = getCellKey(r, c);

          if (srcVal.startsWith('=')) {
            newRows[r][c] = adjustFormulaReferences(srcVal, 0, colDelta);
          } else {
            const num = parseFloat(srcVal);
            if (!isNaN(num) && srcVal.trim() === num.toString()) {
              if (srcWidth > 1) {
                const val1 = parseFloat(rows[r][minCol]) || 0;
                const val2 = parseFloat(rows[r][maxCol]) || 0;
                const step = (val2 - val1) / (srcWidth - 1 || 1);
                const val = val2 + step * stepOffset;
                newRows[r][c] = Number.isInteger(val) ? val.toString() : val.toFixed(2);
              } else {
                const val = num + stepOffset;
                newRows[r][c] = val.toString();
              }
            } else {
              const matchTrailingDigits = srcVal.match(/^(.*?)(\d+)$/);
              if (matchTrailingDigits) {
                const prefix = matchTrailingDigits[1];
                const digits = parseInt(matchTrailingDigits[2], 10);
                newRows[r][c] = `${prefix}${digits + stepOffset}`;
              } else {
                newRows[r][c] = srcVal;
              }
            }
          }
          if (cellStyles[srcStyleKey]) {
            newStyles[tgtStyleKey] = { ...cellStyles[srcStyleKey] };
          }
        }
      }
    }

    updateTable(headers, newRows, newStyles);
    setSelectionEnd({
      row: Math.max(maxRow, targetRow),
      col: Math.max(maxCol, targetCol),
    });
  };

  const handleCellMouseDown = (rIdx: number, cIdx: number, e: React.MouseEvent) => {
    if (readOnly || e.button !== 0) return;
    const target = e.target as HTMLElement | null;
    if (
      (editingCell?.row === rIdx && editingCell?.col === cIdx) ||
      target?.closest('[contenteditable="true"]')
    ) {
      setIsDraggingSelection(false);
      setActiveHeaderCol(null);
      setActiveCell({ row: rIdx, col: cIdx });
      return;
    }
    setActiveHeaderCol(null);
    setIsDraggingSelection(true);
    setSelectionStart({ row: rIdx, col: cIdx });
    setSelectionEnd({ row: rIdx, col: cIdx });
    setActiveCell({ row: rIdx, col: cIdx });
  };

  const handleCellMouseEnter = (rIdx: number, cIdx: number) => {
    if (isDraggingFillHandle) {
      setFillTargetCell({ row: rIdx, col: cIdx });
    } else if (isDraggingSelection) {
      setSelectionEnd({ row: rIdx, col: cIdx });
    }
  };

  const updateActiveCellStyle = (updater: (prev: CellStyle) => CellStyle) => {
    if (activeHeaderCol !== null) {
      const hKey = getHeaderKey(activeHeaderCol);
      const nextStyles = { ...cellStyles, [hKey]: updater(cellStyles[hKey] || {}) };
      updateTable(headers, rows, nextStyles);
      return;
    }

    const bounds = getSelectionBounds();
    if (!bounds) return;

    const nextStyles = { ...cellStyles };
    for (let r = bounds.minRow; r <= bounds.maxRow; r++) {
      for (let c = bounds.minCol; c <= bounds.maxCol; c++) {
        const key = getCellKey(r, c);
        const existing = cellStyles[key] || {};
        nextStyles[key] = updater(existing);
      }
    }
    updateTable(headers, rows, nextStyles);
  };

  const checkCellLatexTriggers = (rowIdx: number, colIdx: number, val: string) => {
    if (val.trim() === '$$' || val.endsWith('$$') || val.endsWith('$$ ')) {
      setLatexAutocompleteState((prev) => ({ ...prev, isOpen: false }));
      setLatexModalState({
        isOpen: true,
        row: rowIdx,
        col: colIdx,
        initialMath: '\\approx 10^{6}',
        originalMath: null,
        initialDisplayMode: false,
      });
      return;
    }

    const match = val.match(/\$([a-zA-Z0-9\\]*)$/);
    if (match && !val.endsWith('$$')) {
      const domId = rowIdx === -1 ? `table-header-${colIdx}` : `table-cell-${rowIdx}-${colIdx}`;
      const el = document.getElementById(domId);
      let pos = { top: 300, left: 300 };
      if (el) {
        const rect = el.getBoundingClientRect();
        pos = {
          top: Math.min(rect.bottom + 8, window.innerHeight - 300),
          left: Math.max(rect.left + 8, 80),
        };
      }
      setLatexAutocompleteState({
        isOpen: true,
        row: rowIdx,
        col: colIdx,
        searchQuery: match[1],
        position: pos,
      });
    } else {
      setLatexAutocompleteState((prev) => ({ ...prev, isOpen: false }));
    }
  };

  const handleHeaderChange = (index: number, val: string) => {
    const nextHeaders = [...headers];
    nextHeaders[index] = val;
    updateTable(nextHeaders, rows);
    checkCellLatexTriggers(-1, index, val);
  };

  const handleCellChange = (rowIndex: number, colIndex: number, val: string) => {
    const nextRows = rows.map((r, rIdx) => {
      if (rIdx !== rowIndex) return r;
      const nextRow = [...r];
      nextRow[colIndex] = val;
      return nextRow;
    });
    updateTable(headers, nextRows);
    checkCellLatexTriggers(rowIndex, colIndex, val);
  };

  const handleSelectLatexAutocomplete = (command: string, isDisplay?: boolean) => {
    const { row, col } = latexAutocompleteState;
    const formatted = isDisplay ? `$$${command}$$` : `$${command}$`;
    if (row === -1) {
      const cur = headers[col] || '';
      const updated = cur.replace(/\$([a-zA-Z0-9\\]*)$/, formatted);
      const nextHeaders = [...headers];
      nextHeaders[col] = updated;
      updateTable(nextHeaders, rows);
    } else {
      const cur = rows[row]?.[col] || '';
      const updated = cur.replace(/\$([a-zA-Z0-9\\]*)$/, formatted);
      const nextRows = rows.map((r, rIdx) => (rIdx === row ? r.map((c, cIdx) => (cIdx === col ? updated : c)) : r));
      updateTable(headers, nextRows);
    }
    setLatexAutocompleteState((prev) => ({ ...prev, isOpen: false }));
  };

  const handleInsertInlineCodeInTarget = () => {
    const sel = window.getSelection();
    if (sel && !sel.isCollapsed && sel.rangeCount > 0) {
      const selected = sel.toString();
      if (selected) {
        const range = sel.getRangeAt(0);
        const startEl = range.startContainer.nodeType === Node.TEXT_NODE ? range.startContainer.parentElement : (range.startContainer as HTMLElement);
        const editable = startEl?.closest('[contenteditable="true"]') as HTMLElement | null;
        if (editable && tableContainerRef.current?.contains(editable)) {
          const escaped = selected.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
          document.execCommand(
            'insertHTML',
            false,
            `<code class="bg-neutral-800 text-amber-300 px-1 py-0.5 rounded font-mono text-xs">${escaped}</code>`
          );
          editable.dispatchEvent(new Event('input', { bubbles: true }));
          return;
        }
      }
    }

    if (activeHeaderCol !== null) {
      const cur = headers[activeHeaderCol] || '';
      const updated = cur ? (cur.includes('`') ? `${cur} \`code\`` : `\`${cur}\``) : '`code`';
      handleHeaderChange(activeHeaderCol, updated);
    } else if (activeCell) {
      const cur = rows[activeCell.row]?.[activeCell.col] || '';
      const updated = cur ? (cur.includes('`') ? `${cur} \`code\`` : `\`${cur}\``) : '`code`';
      handleCellChange(activeCell.row, activeCell.col, updated);
    }
  };

  const handleOpenLatexModalForTarget = (
    row?: number,
    col?: number,
    math?: string,
    isDisplay?: boolean,
    rect?: LatexAnchorRect | null
  ) => {
    const r = row !== undefined ? row : activeCell ? activeCell.row : activeHeaderCol !== null ? -1 : 0;
    const c = col !== undefined ? col : activeCell ? activeCell.col : activeHeaderCol !== null ? activeHeaderCol : 0;
    const curVal = r === -1 ? (headers[c] || '') : (rows[r]?.[c] || '');
    let resolvedRect: LatexAnchorRect | null = rect || null;
    if (!resolvedRect) {
      const cellEl = r >= 0 ? window.document.getElementById(`table-cell-${r}-${c}`) : null;
      if (cellEl) {
        const br = cellEl.getBoundingClientRect();
        resolvedRect = { top: br.top, left: br.left, width: br.width, height: br.height, bottom: br.bottom, right: br.right };
      }
    }
    setLatexModalState({
      isOpen: true,
      row: r,
      col: c,
      initialMath: math !== undefined ? math : (curVal && !curVal.includes('$') ? curVal : '\\approx 10^{6}'),
      originalMath: math !== undefined ? math : null,
      initialDisplayMode: isDisplay ?? false,
      anchorRect: resolvedRect,
    });
  };

  const handleInsertLatexFromModal = (math: string, isDisplay: boolean) => {
    const { row, col, originalMath } = latexModalState;
    const formatted = isDisplay ? `$$${math}$$` : `$${math}$`;
    const curVal = row === -1 ? (headers[col] || '') : (rows[row]?.[col] || '');

    let nextVal = curVal;
    if (originalMath) {
      const escaped = originalMath.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const flexEscaped = originalMath
        .trim()
        .split(/\s+/)
        .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
        .join('\\s*');
      const dispRe = new RegExp(`\\$\\$\\s*${escaped}\\s*\\$\\$`);
      const inlRe = new RegExp(`\\$\\s*${escaped}\\s*\\$`);
      const flexDispRe = new RegExp(`\\$\\$\\s*${flexEscaped}\\s*\\$\\$`);
      const flexInlRe = new RegExp(`\\$\\s*${flexEscaped}\\s*\\$`);
      if (dispRe.test(curVal)) nextVal = curVal.replace(dispRe, formatted);
      else if (inlRe.test(curVal)) nextVal = curVal.replace(inlRe, formatted);
      else if (flexDispRe.test(curVal)) nextVal = curVal.replace(flexDispRe, formatted);
      else if (flexInlRe.test(curVal)) nextVal = curVal.replace(flexInlRe, formatted);
      else if (curVal.includes(originalMath)) nextVal = curVal.replace(originalMath, formatted);
      else nextVal = curVal ? `${curVal} ${formatted}` : formatted;
    } else if (curVal.trim() === '$$') {
      nextVal = formatted;
    } else if (curVal.endsWith('$$')) {
      nextVal = `${curVal.slice(0, -2)}${formatted}`;
    } else if (curVal.endsWith('$$ ')) {
      nextVal = `${curVal.slice(0, -3)} ${formatted}`;
    } else {
      nextVal = curVal ? `${curVal} ${formatted}` : formatted;
    }

    if (row === -1) {
      const nextHeaders = [...headers];
      nextHeaders[col] = nextVal;
      updateTable(nextHeaders, rows);
    } else {
      const nextRows = rows.map((r, rIdx) => (rIdx === row ? r.map((c, cIdx) => (cIdx === col ? nextVal : c)) : r));
      updateTable(headers, nextRows);
    }

    setLatexModalState({
      isOpen: false,
      row: 0,
      col: 0,
      initialMath: '',
      originalMath: null,
      initialDisplayMode: false,
    });
  };

  // Cell Merge & Split Logic
  const bounds = getSelectionBounds();
  const canMergeSelection = !!(bounds && (bounds.maxRow > bounds.minRow || bounds.maxCol > bounds.minCol));

  const canMergeRight = activeCell ? activeCell.col < headers.length - 1 : false;
  const canMergeDown = activeCell ? activeCell.row < rows.length - 1 : false;

  const activeCellSpan = activeCell ? cellSpans[getCellKey(activeCell.row, activeCell.col)] : undefined;
  const canSplit = !!(activeCellSpan && ((activeCellSpan.colspan || 1) > 1 || (activeCellSpan.rowspan || 1) > 1));

  const handleMergeSelection = () => {
    const selBounds = getSelectionBounds();
    if (!selBounds || !canMergeSelection) return;

    const { minRow, maxRow, minCol, maxCol } = selBounds;
    const mainKey = getCellKey(minRow, minCol);

    const nextSpans: Record<string, CellSpan> = { ...cellSpans };

    nextSpans[mainKey] = {
      rowspan: maxRow - minRow + 1,
      colspan: maxCol - minCol + 1,
    };

    for (let r = minRow; r <= maxRow; r++) {
      for (let c = minCol; c <= maxCol; c++) {
        if (r === minRow && c === minCol) continue;
        nextSpans[getCellKey(r, c)] = { hidden: true };
      }
    }

    updateTable(
      headers,
      rows,
      cellStyles,
      columnAlignments,
      headerTheme,
      zebraStripes,
      columnWidths,
      borderStyle,
      nextSpans
    );

    setActiveCell({ row: minRow, col: minCol });
    setSelectionStart({ row: minRow, col: minCol });
    setSelectionEnd({ row: minRow, col: minCol });
  };

  const handleMergeRight = () => {
    if (!activeCell || !canMergeRight) return;
    const { row, col } = activeCell;
    const key = getCellKey(row, col);
    const rightKey = getCellKey(row, col + 1);

    const curSpan = cellSpans[key] || { rowspan: 1, colspan: 1 };
    const rightSpan = cellSpans[rightKey] || { rowspan: 1, colspan: 1 };

    const nextSpans: Record<string, CellSpan> = {
      ...cellSpans,
      [key]: {
        rowspan: curSpan.rowspan || 1,
        colspan: (curSpan.colspan || 1) + (rightSpan.colspan || 1),
      },
      [rightKey]: {
        hidden: true,
      },
    };

    updateTable(headers, rows, cellStyles, columnAlignments, headerTheme, zebraStripes, columnWidths, borderStyle, nextSpans);
  };

  const handleMergeDown = () => {
    if (!activeCell || !canMergeDown) return;
    const { row, col } = activeCell;
    const key = getCellKey(row, col);
    const downKey = getCellKey(row + 1, col);

    const curSpan = cellSpans[key] || { rowspan: 1, colspan: 1 };
    const downSpan = cellSpans[downKey] || { rowspan: 1, colspan: 1 };

    const nextSpans: Record<string, CellSpan> = {
      ...cellSpans,
      [key]: {
        rowspan: (curSpan.rowspan || 1) + (downSpan.rowspan || 1),
        colspan: curSpan.colspan || 1,
      },
      [downKey]: {
        hidden: true,
      },
    };

    updateTable(headers, rows, cellStyles, columnAlignments, headerTheme, zebraStripes, columnWidths, borderStyle, nextSpans);
  };

  const handleSplitCell = () => {
    if (!activeCell) return;
    const { row, col } = activeCell;
    const key = getCellKey(row, col);
    const curSpan = cellSpans[key];
    if (!curSpan) return;

    const cSpan = curSpan.colspan || 1;
    const rSpan = curSpan.rowspan || 1;

    const nextSpans = { ...cellSpans };
    delete nextSpans[key];

    // Unhide cells within span range
    for (let r = row; r < row + rSpan; r++) {
      for (let c = col; c < col + cSpan; c++) {
        const k = getCellKey(r, c);
        if (k !== key) {
          delete nextSpans[k];
        }
      }
    }

    updateTable(headers, rows, cellStyles, columnAlignments, headerTheme, zebraStripes, columnWidths, borderStyle, nextSpans);
  };

  // Structural Table Operations
  const addRowAbove = () => {
    const targetIdx = activeCell ? activeCell.row : 0;
    const newRow = Array(headers.length).fill('');
    const nextRows = [...rows];
    nextRows.splice(targetIdx, 0, newRow);

    const nextStyles: Record<string, CellStyle> = {};
    Object.entries(cellStyles).forEach(([key, style]) => {
      const [rStr, cStr] = key.split('-');
      if (rStr === 'h') {
        nextStyles[key] = style;
        return;
      }
      const r = parseInt(rStr, 10);
      if (r >= targetIdx) {
        nextStyles[`${r + 1}-${cStr}`] = style;
      } else {
        nextStyles[key] = style;
      }
    });

    updateTable(headers, nextRows, nextStyles);
    setActiveCell({ row: targetIdx, col: activeCell ? activeCell.col : 0 });
  };

  const addRowBelow = () => {
    const targetIdx = activeCell ? activeCell.row + 1 : rows.length;
    const newRow = Array(headers.length).fill('');
    const nextRows = [...rows];
    nextRows.splice(targetIdx, 0, newRow);

    const nextStyles: Record<string, CellStyle> = {};
    Object.entries(cellStyles).forEach(([key, style]) => {
      const [rStr, cStr] = key.split('-');
      if (rStr === 'h') {
        nextStyles[key] = style;
        return;
      }
      const r = parseInt(rStr, 10);
      if (r >= targetIdx) {
        nextStyles[`${r + 1}-${cStr}`] = style;
      } else {
        nextStyles[key] = style;
      }
    });

    updateTable(headers, nextRows, nextStyles);
    setActiveCell({ row: targetIdx, col: activeCell ? activeCell.col : 0 });
  };

  const addColumnLeft = () => {
    const targetIdx = activeCell ? activeCell.col : activeHeaderCol !== null ? activeHeaderCol : 0;
    const nextHeaders = [...headers];
    nextHeaders.splice(targetIdx, 0, `Col ${targetIdx + 1}`);
    const nextRows = rows.map((r) => {
      const copy = [...r];
      copy.splice(targetIdx, 0, '');
      return copy;
    });

    const nextAlign = [...columnAlignments];
    nextAlign.splice(targetIdx, 0, 'left');

    const nextStyles: Record<string, CellStyle> = {};
    Object.entries(cellStyles).forEach(([key, style]) => {
      const [rStr, cStr] = key.split('-');
      const c = parseInt(cStr, 10);
      if (!isNaN(c) && c >= targetIdx) {
        nextStyles[`${rStr}-${c + 1}`] = style;
      } else {
        nextStyles[key] = style;
      }
    });

    updateTable(nextHeaders, nextRows, nextStyles, nextAlign);
    if (activeHeaderCol !== null) setActiveHeaderCol(targetIdx);
    else setActiveCell({ row: activeCell ? activeCell.row : 0, col: targetIdx });
  };

  const addColumnRight = () => {
    const targetIdx = activeCell ? activeCell.col + 1 : activeHeaderCol !== null ? activeHeaderCol + 1 : headers.length;
    const nextHeaders = [...headers];
    nextHeaders.splice(targetIdx, 0, `Col ${targetIdx + 1}`);
    const nextRows = rows.map((r) => {
      const copy = [...r];
      copy.splice(targetIdx, 0, '');
      return copy;
    });

    const nextAlign = [...columnAlignments];
    nextAlign.splice(targetIdx, 0, 'left');

    const nextStyles: Record<string, CellStyle> = {};
    Object.entries(cellStyles).forEach(([key, style]) => {
      const [rStr, cStr] = key.split('-');
      const c = parseInt(cStr, 10);
      if (!isNaN(c) && c >= targetIdx) {
        nextStyles[`${rStr}-${c + 1}`] = style;
      } else {
        nextStyles[key] = style;
      }
    });

    updateTable(nextHeaders, nextRows, nextStyles, nextAlign);
    if (activeHeaderCol !== null) setActiveHeaderCol(targetIdx);
    else setActiveCell({ row: activeCell ? activeCell.row : 0, col: targetIdx });
  };

  const removeRow = () => {
    if (rows.length <= 1) return;
    const targetIdx = activeCell ? activeCell.row : rows.length - 1;
    const nextRows = rows.filter((_, idx) => idx !== targetIdx);

    const nextStyles: Record<string, CellStyle> = {};
    Object.entries(cellStyles).forEach(([key, style]) => {
      const [rStr, cStr] = key.split('-');
      if (rStr === 'h') {
        nextStyles[key] = style;
        return;
      }
      const r = parseInt(rStr, 10);
      if (r < targetIdx) {
        nextStyles[key] = style;
      } else if (r > targetIdx) {
        nextStyles[`${r - 1}-${cStr}`] = style;
      }
    });

    updateTable(headers, nextRows, nextStyles);
    setActiveCell({ row: Math.max(0, targetIdx - 1), col: activeCell ? activeCell.col : 0 });
  };

  const removeColumn = () => {
    if (headers.length <= 1) return;
    const targetIdx = activeCell ? activeCell.col : activeHeaderCol !== null ? activeHeaderCol : headers.length - 1;
    const nextHeaders = headers.filter((_, idx) => idx !== targetIdx);
    const nextRows = rows.map((r) => r.filter((_, idx) => idx !== targetIdx));
    const nextAlign = columnAlignments.filter((_, idx) => idx !== targetIdx);

    const nextStyles: Record<string, CellStyle> = {};
    Object.entries(cellStyles).forEach(([key, style]) => {
      const [rStr, cStr] = key.split('-');
      const c = parseInt(cStr, 10);
      if (c < targetIdx) {
        nextStyles[key] = style;
      } else if (c > targetIdx) {
        nextStyles[`${rStr}-${c - 1}`] = style;
      }
    });

    updateTable(nextHeaders, nextRows, nextStyles, nextAlign);
    if (activeHeaderCol !== null) setActiveHeaderCol(Math.max(0, targetIdx - 1));
    else setActiveCell({ row: activeCell ? activeCell.row : 0, col: Math.max(0, targetIdx - 1) });
  };

  const moveRowUp = () => {
    if (!activeCell || activeCell.row <= 0) return;
    const rIdx = activeCell.row;
    const nextRows = [...rows];
    const temp = nextRows[rIdx];
    nextRows[rIdx] = nextRows[rIdx - 1];
    nextRows[rIdx - 1] = temp;

    const nextStyles = { ...cellStyles };
    headers.forEach((_, cIdx) => {
      const k1 = `${rIdx}-${cIdx}`;
      const k2 = `${rIdx - 1}-${cIdx}`;
      const s1 = nextStyles[k1];
      const s2 = nextStyles[k2];
      if (s2) nextStyles[k1] = s2; else delete nextStyles[k1];
      if (s1) nextStyles[k2] = s1; else delete nextStyles[k2];
    });

    updateTable(headers, nextRows, nextStyles);
    setActiveCell({ row: rIdx - 1, col: activeCell.col });
  };

  const moveRowDown = () => {
    if (!activeCell || activeCell.row >= rows.length - 1) return;
    const rIdx = activeCell.row;
    const nextRows = [...rows];
    const temp = nextRows[rIdx];
    nextRows[rIdx] = nextRows[rIdx + 1];
    nextRows[rIdx + 1] = temp;

    const nextStyles = { ...cellStyles };
    headers.forEach((_, cIdx) => {
      const k1 = `${rIdx}-${cIdx}`;
      const k2 = `${rIdx + 1}-${cIdx}`;
      const s1 = nextStyles[k1];
      const s2 = nextStyles[k2];
      if (s2) nextStyles[k1] = s2; else delete nextStyles[k1];
      if (s1) nextStyles[k2] = s1; else delete nextStyles[k2];
    });

    updateTable(headers, nextRows, nextStyles);
    setActiveCell({ row: rIdx + 1, col: activeCell.col });
  };

  const sortColumn = (colIdx: number, direction: 'asc' | 'desc') => {
    const combined = rows.map((r, rIdx) => ({
      row: r,
      rIdx,
      styles: headers.map((_, cIdx) => cellStyles[`${rIdx}-${cIdx}`]),
    }));

    combined.sort((a, b) => {
      const valA = (a.row[colIdx] || '').toLowerCase();
      const valB = (b.row[colIdx] || '').toLowerCase();
      const numA = parseFloat(valA);
      const numB = parseFloat(valB);

      if (!isNaN(numA) && !isNaN(numB)) {
        return direction === 'asc' ? numA - numB : numB - numA;
      }
      return direction === 'asc' ? valA.localeCompare(valB) : valB.localeCompare(valA);
    });

    const nextRows = combined.map((item) => item.row);
    const nextStyles: Record<string, CellStyle> = {};
    // Preserve header styles (keys prefixed with 'h-')
    Object.entries(cellStyles).forEach(([k, v]) => {
      if (k.startsWith('h-')) nextStyles[k] = v;
    });
    combined.forEach((item, newRowIdx) => {
      item.styles.forEach((style, cIdx) => {
        if (style) nextStyles[`${newRowIdx}-${cIdx}`] = style;
      });
    });

    updateTable(headers, nextRows, nextStyles);
  };

  const toggleColumnAlignment = (colIdx: number) => {
    const copy = [...columnAlignments];
    const current = copy[colIdx] || 'left';
    copy[colIdx] = current === 'left' ? 'center' : current === 'center' ? 'right' : 'left';
    updateTable(headers, rows, cellStyles, copy);
  };

  const insertFormulaInActiveCell = (formula: string) => {
    if (!activeCell) return;
    handleCellChange(activeCell.row, activeCell.col, formula);
  };

  // Math Statistics calculation
  const getTableStats = () => {
    let targetValues: number[] = [];
    if (activeCell) {
      const colIdx = activeCell.col;
      rows.forEach((r) => {
        const val = parseFloat((r[colIdx] || '').replace(/[^0-9.-]+/g, ''));
        if (!isNaN(val)) targetValues.push(val);
      });
    } else {
      rows.forEach((r) =>
        r.forEach((c) => {
          const val = parseFloat((c || '').replace(/[^0-9.-]+/g, ''));
          if (!isNaN(val)) targetValues.push(val);
        })
      );
    }

    if (targetValues.length === 0) return null;

    const sum = targetValues.reduce((a, b) => a + b, 0);
    const avg = sum / targetValues.length;
    const max = Math.max(...targetValues);
    const min = Math.min(...targetValues);

    return {
      sum: Number.isInteger(sum) ? sum.toString() : sum.toFixed(2),
      avg: Number.isInteger(avg) ? avg.toString() : avg.toFixed(2),
      count: targetValues.length,
      max: Number.isInteger(max) ? max.toString() : max.toFixed(2),
      min: Number.isInteger(min) ? min.toString() : min.toFixed(2),
    };
  };

  const stats = getTableStats();

  const getEmptyCellCount = () => {
    let count = 0;
    headers.forEach((h) => {
      if (!h || h.trim() === '') count++;
    });
    rows.forEach((r) => {
      r.forEach((cell) => {
        if (!cell || cell.trim() === '') count++;
      });
    });
    return count;
  };

  const emptyCellCount = getEmptyCellCount();

  const exportCSV = () => {
    const csvLines = [
      headers.map((h) => `"${(h || '').replace(/"/g, '""')}"`).join(','),
      ...rows.map((row) =>
        row.map((cell) => `"${(cell || '').replace(/"/g, '""')}"`).join(',')
      ),
    ];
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

  const importCSV = (file: File) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const text = e.target?.result as string;
      if (!text) return;

      const parsed = parseTsvOrCsvText(text);
      if (parsed && parsed.tableData) {
        const { headers: newHeaders, rows: newRows } = parsed.tableData;
        const newWidths = newHeaders.map(() => 150);
        updateTable(
          newHeaders,
          newRows,
          {},
          newHeaders.map(() => 'left'),
          headerTheme,
          zebraStripes,
          newWidths,
          borderStyle
        );
        setCopiedNotification(true);
        setTimeout(() => setCopiedNotification(false), 2000);
      }
    };
    reader.readAsText(file);
  };

  const copyTSV = async () => {
    const tsv = [headers.join('\t'), ...rows.map((r) => r.join('\t'))].join('\n');

    let html = '<table border="1" style="border-collapse: collapse; font-family: sans-serif;"><thead><tr>';
    headers.forEach((h) => {
      html += `<th style="background-color: #262626; color: #ffffff; padding: 6px 10px; font-weight: bold; border: 1px solid #404040;">${h || ''}</th>`;
    });
    html += '</tr></thead><tbody>';
    rows.forEach((r) => {
      html += '<tr>';
      r.forEach((cell) => {
        html += `<td style="padding: 6px 10px; border: 1px solid #404040;">${cell || ''}</td>`;
      });
      html += '</tr>';
    });
    html += '</tbody></table>';

    try {
      if (navigator.clipboard && window.ClipboardItem) {
        const textBlob = new Blob([tsv], { type: 'text/plain' });
        const htmlBlob = new Blob([html], { type: 'text/html' });
        await navigator.clipboard.write([
          new ClipboardItem({
            'text/plain': textBlob,
            'text/html': htmlBlob,
          }),
        ]);
      } else {
        await navigator.clipboard.writeText(tsv);
      }
    } catch (e) {
      await navigator.clipboard.writeText(tsv);
    }

    setCopiedNotification(true);
    setTimeout(() => setCopiedNotification(false), 2000);
  };

  const handleAutoFormatTable = () => {
    const numCols = headers.length;
    const newWidths: number[] = [];
    const newAlignments: ('left' | 'center' | 'right')[] = [];

    for (let colIdx = 0; colIdx < numCols; colIdx++) {
      let maxCharLen = (headers[colIdx] || '').trim().length;
      let numericCount = 0;
      let totalNonEmpty = 0;

      rows.forEach((row) => {
        const val = (row[colIdx] || '').trim();
        if (val) {
          totalNonEmpty++;
          if (val.length > maxCharLen) {
            maxCharLen = val.length;
          }
          const evaluated = val.startsWith('=') ? evaluateFormula(val, headers, rows) : val;
          const cleanNum = evaluated.replace(/[^0-9.-]+/g, '');
          if (cleanNum !== '' && !isNaN(Number(cleanNum))) {
            numericCount++;
          }
        }
      });

      const calculatedWidth = Math.max(120, Math.min(420, maxCharLen * 11 + 36));
      newWidths.push(calculatedWidth);

      if (totalNonEmpty > 0 && numericCount / totalNonEmpty >= 0.7) {
        newAlignments.push('right');
      } else if (maxCharLen <= 6) {
        newAlignments.push('center');
      } else {
        newAlignments.push('left');
      }
    }

    const newHeaders = headers.map((h, idx) => {
      const trimmed = (h || '').trim();
      return trimmed || `Header ${getColumnLabel(idx)}`;
    });

    const newRows = rows.map((r) => r.map((c) => c.trim()));

    updateTable(
      newHeaders,
      newRows,
      cellStyles,
      newAlignments,
      headerTheme || 'minimal',
      zebraStripes,
      newWidths,
      borderStyle || 'horizontal'
    );
  };

  const activeStyle = activeCell
    ? cellStyles[getCellKey(activeCell.row, activeCell.col)]
    : activeHeaderCol !== null
    ? cellStyles[getHeaderKey(activeHeaderCol)]
    : undefined;

  const activeCellValue =
    activeCell && rows[activeCell.row]
      ? rows[activeCell.row][activeCell.col] || ''
      : activeHeaderCol !== null
      ? headers[activeHeaderCol] || ''
      : '';

  const headerThemeClasses: Record<'cyan' | 'slate' | 'emerald' | 'indigo' | 'minimal', string> = {
    minimal: 'bg-transparent text-slate-900 dark:text-neutral-200',
    cyan: 'bg-sky-50 dark:bg-[#121b28] text-sky-700 dark:text-cyan-400',
    slate: 'bg-slate-100 dark:bg-neutral-900 text-slate-800 dark:text-slate-100',
    emerald: 'bg-emerald-50 dark:bg-[#10241b] text-emerald-700 dark:text-emerald-400',
    indigo: 'bg-indigo-50 dark:bg-[#19192b] text-indigo-700 dark:text-indigo-300',
  };

  const cellRefLabel = (() => {
    if (activeHeaderCol !== null) {
      return `Header ${getColumnLabel(activeHeaderCol)}`;
    }
    const selBounds = getSelectionBounds();
    if (selBounds && (selBounds.maxRow > selBounds.minRow || selBounds.maxCol > selBounds.minCol)) {
      const numRows = selBounds.maxRow - selBounds.minRow + 1;
      const numCols = selBounds.maxCol - selBounds.minCol + 1;
      return `${getColumnLabel(selBounds.minCol)}${selBounds.minRow + 1}:${getColumnLabel(selBounds.maxCol)}${selBounds.maxRow + 1} (${numRows}×${numCols})`;
    }
    if (activeCell) {
      return `${getColumnLabel(activeCell.col)}${activeCell.row + 1}`;
    }
    return `${headers.length} Cols × ${rows.length} Rows`;
  })();

  const selectionSummary = (() => {
    const selBounds = getSelectionBounds();
    if (!selBounds) return null;
    const numRows = selBounds.maxRow - selBounds.minRow + 1;
    const numCols = selBounds.maxCol - selBounds.minCol + 1;
    const totalCells = numRows * numCols;

    let filledCount = 0;
    let numericCount = 0;
    let sum = 0;
    let min = Infinity;
    let max = -Infinity;

    for (let r = selBounds.minRow; r <= selBounds.maxRow; r++) {
      for (let c = selBounds.minCol; c <= selBounds.maxCol; c++) {
        if (rows[r] && rows[r][c] !== undefined) {
          const raw = rows[r][c].trim();
          if (raw !== '') filledCount++;
          const evaluated = raw.startsWith('=') ? evaluateFormula(raw, headers, rows) : raw;
          const num = parseFloat(evaluated.replace(/[^0-9.-]+/g, ''));
          if (!isNaN(num)) {
            numericCount++;
            sum += num;
            if (num < min) min = num;
            if (num > max) max = num;
          }
        }
      }
    }

    if (totalCells <= 1 && filledCount === 0) return null;

    return {
      numCells: totalCells,
      rangeLabel: `${getColumnLabel(selBounds.minCol)}${selBounds.minRow + 1}:${getColumnLabel(selBounds.maxCol)}${selBounds.maxRow + 1}`,
      filledCount,
      numericCount,
      sum: numericCount > 0 ? (Number.isInteger(sum) ? sum.toLocaleString() : sum.toFixed(2)) : null,
      avg: numericCount > 0 ? (sum / numericCount).toFixed(2) : null,
      min: min !== Infinity ? min.toLocaleString() : null,
      max: max !== -Infinity ? max.toLocaleString() : null,
    };
  })();

  const widthTransitionClass = resizingColIdx !== null ? 'transition-none' : 'transition-[width,min-width] duration-300 ease-in-out';

  // Custom Border Definitions
  const effectiveBorderColor =
    borderColor || (isLight ? 'rgba(15, 23, 42, 0.12)' : 'rgba(115, 115, 115, 0.28)');
  const bwPx = `${borderWidth || 1}px`;

  const getOuterContainerStyle = (): React.CSSProperties => {
    if (borderStyle === 'none' || borderStyle === 'horizontal') {
      return { borderWidth: 0, borderStyle: 'none' };
    }
    return {
      borderStyle: 'solid',
      borderWidth: bwPx,
      borderColor:
        borderColor ||
        (isFocused && !readOnly
          ? 'rgba(99, 102, 241, 0.5)'
          : isLight
          ? 'rgba(15, 23, 42, 0.14)'
          : 'rgba(64, 64, 64, 0.65)'),
    };
  };

  const getCellBorderInlineStyle = (
    isHeader: boolean,
    isLastCol: boolean,
    isLastRow: boolean
  ): React.CSSProperties => {
    if (borderStyle === 'none' || borderStyle === 'outline') {
      return { borderWidth: 0, borderStyle: 'none' };
    }
    if (borderStyle === 'horizontal') {
      return {
        borderTopWidth: 0,
        borderLeftWidth: 0,
        borderRightWidth: 0,
        borderBottomWidth: !isHeader && isLastRow ? 0 : bwPx,
        borderStyle: 'solid',
        borderColor: effectiveBorderColor,
      };
    }
    return {
      borderTopWidth: 0,
      borderLeftWidth: 0,
      borderRightWidth: isLastCol ? 0 : bwPx,
      borderBottomWidth: !isHeader && isLastRow ? 0 : bwPx,
      borderStyle: 'solid',
      borderColor: effectiveBorderColor,
    };
  };

  const handleCellBlur = (e: any) => {
    const active = document.activeElement;
    const related = e?.relatedTarget as HTMLElement | null;
    if (
      active?.closest('#selection-floating-toolbar') ||
      related?.closest('#selection-floating-toolbar') ||
      active?.closest('[data-table-toolbar="true"]') ||
      related?.closest('[data-table-toolbar="true"]')
    ) {
      return;
    }
    setTimeout(() => {
      const curActive = document.activeElement;
      if (
        curActive?.closest('#selection-floating-toolbar') ||
        curActive?.closest('[data-table-toolbar="true"]') ||
        (tableContainerRef.current && tableContainerRef.current.contains(curActive))
      ) {
        return;
      }
      setEditingCell(null);
    }, 180);
  };

  return (
    <div ref={tableContainerRef} className={`space-y-2.5 w-full max-w-full font-sans transition-all ${fillHeight ? 'h-full flex-1 flex flex-col justify-between' : ''}`}>
      {/* Floating TableToolbar rendered when table block is focused or cell/header is active */}
      {!readOnly && (isFocused || activeCell !== null || activeHeaderCol !== null) && (
        <TableToolbar
          activeCell={activeCell}
          activeHeaderCol={activeHeaderCol}
          activeCellValue={activeCellValue}
          cellRefLabel={cellRefLabel}
          totalRows={rows.length}
          totalCols={headers.length}
          onAddRowAbove={addRowAbove}
          onAddRowBelow={addRowBelow}
          onAddColLeft={addColumnLeft}
          onAddColRight={addColumnRight}
          onRemoveRow={removeRow}
          onRemoveCol={removeColumn}
          onMoveRowUp={moveRowUp}
          onMoveRowDown={moveRowDown}
          onApplyBgColor={(bg) => updateActiveCellStyle((prev) => ({ ...prev, bg }))}
          onApplyTextColor={(color) => updateActiveCellStyle((prev) => ({ ...prev, color }))}
          onApplyFontFamily={(fontFamily) => {
            if (fontFamily) ensureFontLoaded(fontFamily);
            updateActiveCellStyle((prev) => ({ ...prev, fontFamily }));
          }}
          onApplyFontSize={(fontSize) => updateActiveCellStyle((prev) => ({ ...prev, fontSize }))}
          onApplyAlignment={(align) => updateActiveCellStyle((prev) => ({ ...prev, align }))}
          onToggleBold={() => updateActiveCellStyle((prev) => ({ ...prev, bold: !prev.bold }))}
          onToggleItalic={() => updateActiveCellStyle((prev) => ({ ...prev, italic: !prev.italic }))}
          onToggleUnderline={() => updateActiveCellStyle((prev) => ({ ...prev, underline: !prev.underline }))}
          onToggleStrikethrough={() => updateActiveCellStyle((prev) => ({ ...prev, strikethrough: !prev.strikethrough }))}
          onInsertInlineCode={handleInsertInlineCodeInTarget}
          onOpenLatexModal={() => handleOpenLatexModalForTarget()}
          onClearCellStyles={() => updateActiveCellStyle(() => ({}))}
          onInsertFormula={insertFormulaInActiveCell}
          onFormulaInputChange={(val) => {
            if (activeHeaderCol !== null) handleHeaderChange(activeHeaderCol, val);
            else if (activeCell) handleCellChange(activeCell.row, activeCell.col, val);
          }}
          onCopyTSV={copyTSV}
          onExportCSV={exportCSV}
          onImportCSV={importCSV}
          isCopied={copiedNotification}
          activeStyle={activeStyle}
          emptyCellCount={emptyCellCount}
          borderStyle={borderStyle}
          onSelectBorderStyle={(style) =>
            updateTable(headers, rows, cellStyles, columnAlignments, headerTheme, zebraStripes, columnWidths, style)
          }
          borderWidth={borderWidth}
          onSelectBorderWidth={(w) =>
            updateTable(headers, rows, cellStyles, columnAlignments, headerTheme, zebraStripes, columnWidths, borderStyle, cellSpans, caption, showColumnLetters, showHeaderRow, { borderWidth: w })
          }
          borderColor={borderColor}
          onSelectBorderColor={(c) =>
            updateTable(headers, rows, cellStyles, columnAlignments, headerTheme, zebraStripes, columnWidths, borderStyle, cellSpans, caption, showColumnLetters, showHeaderRow, { borderColor: c })
          }
          canMergeSelection={canMergeSelection}
          onMergeSelection={handleMergeSelection}
          canMergeRight={canMergeRight}
          canMergeDown={canMergeDown}
          canSplit={canSplit}
          onMergeRight={handleMergeRight}
          onMergeDown={handleMergeDown}
          onSplitCell={handleSplitCell}
          canUndo={canUndo}
          canRedo={canRedo}
          onUndo={handleUndo}
          onRedo={handleRedo}
          onVisualize={() => setShowChart(!showChart)}
          onPasteData={handlePasteFromClipboard}
          onAutoFormatTable={handleAutoFormatTable}
          showColumnLetters={showColumnLetters}
          onToggleColumnLetters={() =>
            updateTable(
              headers,
              rows,
              cellStyles,
              columnAlignments,
              headerTheme,
              zebraStripes,
              columnWidths,
              borderStyle,
              cellSpans,
              caption,
              !showColumnLetters,
              showHeaderRow
            )
          }
          showRowNumbers={showRowNumbers}
          onToggleRowNumbers={() =>
            updateTable(
              headers,
              rows,
              cellStyles,
              columnAlignments,
              headerTheme,
              zebraStripes,
              columnWidths,
              borderStyle,
              cellSpans,
              caption,
              showColumnLetters,
              showHeaderRow,
              { showRowNumbers: !showRowNumbers }
            )
          }
          showHeaderRow={showHeaderRow}
          onToggleHeaderRow={() =>
            updateTable(
              headers,
              rows,
              cellStyles,
              columnAlignments,
              headerTheme,
              zebraStripes,
              columnWidths,
              borderStyle,
              cellSpans,
              caption,
              showColumnLetters,
              !showHeaderRow
            )
          }
          headerTheme={headerTheme}
          onSelectHeaderTheme={(theme) =>
            updateTable(
              headers,
              rows,
              cellStyles,
              columnAlignments,
              theme,
              zebraStripes,
              columnWidths,
              borderStyle,
              cellSpans,
              caption,
              showColumnLetters,
              showHeaderRow
            )
          }
          headerUppercase={headerUppercase}
          onToggleHeaderUppercase={() =>
            updateTable(
              headers,
              rows,
              cellStyles,
              columnAlignments,
              headerTheme,
              zebraStripes,
              columnWidths,
              borderStyle,
              cellSpans,
              caption,
              showColumnLetters,
              showHeaderRow,
              { headerUppercase: !headerUppercase }
            )
          }
        />
      )}

      {/* Interactive Grid Table */}
      <div
        style={getOuterContainerStyle()}
        className={`overflow-x-auto custom-scrollbar ${
          borderStyle === 'horizontal' || borderStyle === 'none'
            ? 'bg-transparent rounded-none shadow-none'
            : 'rounded-2xl bg-white dark:bg-neutral-950/80 shadow-xs dark:shadow-md'
        } ${
          isFocused && !readOnly ? 'ring-1 ring-indigo-500/35 rounded-xl' : ''
        } ${widthTransitionClass} ${isDraggingSelection ? 'select-none' : ''}`}
      >
        <table className={`w-full text-left text-xs border-collapse font-sans ${widthTransitionClass}`}>
          <thead>
            {/* Excel Column Letters (A, B, C...) - Optional toggle */}
            {showColumnLetters && (
              <tr className="bg-neutral-900/90 text-neutral-500 font-mono text-[10px] border-b border-neutral-800 select-none">
                {showRowNumbers && (
                  <th className="w-9 px-2 py-1 text-center border-r border-neutral-800 bg-neutral-950">
                    #
                  </th>
                )}
                {headers.map((_, colIdx) => (
                  <th
                    key={colIdx}
                    style={{ width: columnWidths[colIdx] ? `${columnWidths[colIdx]}px` : '150px', minWidth: '70px' }}
                    className={`px-2.5 py-1 text-center border-r border-neutral-800/60 last:border-r-0 relative group/colheader ${widthTransitionClass}`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-bold text-neutral-400">{getColumnLabel(colIdx)}</span>
                      {!readOnly && (
                        <div className="flex items-center gap-0.5">
                          <button
                            type="button"
                            onClick={() => sortColumn(colIdx, 'asc')}
                            className="p-1 hover:bg-neutral-800 hover:text-cyan-400 text-neutral-400 rounded cursor-pointer transition-colors"
                            title="Sort Column Ascending (A-Z / 0-9)"
                          >
                            <ArrowUp className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => sortColumn(colIdx, 'desc')}
                            className="p-1 hover:bg-neutral-800 hover:text-cyan-400 text-neutral-400 rounded cursor-pointer transition-colors"
                            title="Sort Column Descending (Z-A / 9-0)"
                          >
                            <ArrowDown className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => toggleColumnAlignment(colIdx)}
                            className="p-1 hover:bg-neutral-800 hover:text-cyan-400 text-neutral-400 rounded cursor-pointer transition-colors ml-0.5"
                            title="Toggle Column Alignment"
                          >
                            {columnAlignments[colIdx] === 'center' ? (
                              <AlignCenter className="w-3 h-3" />
                            ) : columnAlignments[colIdx] === 'right' ? (
                              <AlignRight className="w-3 h-3" />
                            ) : (
                              <AlignLeft className="w-3 h-3" />
                            )}
                          </button>
                        </div>
                      )}
                    </div>

                    {!readOnly && (
                      <div
                        onMouseDown={(e) => startColumnResize(colIdx, e)}
                        className={`absolute top-0 right-0 w-3 h-full cursor-col-resize hover:bg-cyan-500/80 active:bg-cyan-400 z-30 transition-colors group/resize flex items-center justify-center ${
                          resizingColIdx === colIdx ? 'bg-cyan-400' : ''
                        }`}
                        title="Drag to resize column width"
                      >
                        <div className="w-0.5 h-full bg-cyan-500/40 group-hover/resize:bg-cyan-300 transition-colors" />
                      </div>
                    )}
                  </th>
                ))}
              </tr>
            )}

            {/* Flexible, Individually Stylable & Paragraph-Rich Column Headers */}
            {showHeaderRow && (
              <tr className={headerThemeClasses[headerTheme] || headerThemeClasses.minimal}>
                {showRowNumbers && (
                  <th
                    style={getCellBorderInlineStyle(true, false, rows.length === 0)}
                    className="w-9 px-2 py-2.5 text-center font-mono text-[10px] select-none opacity-60"
                  >
                    #
                  </th>
                )}
                {headers.map((header, colIdx) => {
                  const hKey = getHeaderKey(colIdx);
                  const hStyle = cellStyles[hKey];
                  const hAlign = hStyle?.align || columnAlignments[colIdx] || 'left';
                  const isEditingThisHeader =
                    !readOnly && editingCell?.row === -1 && editingCell?.col === colIdx;
                  const isActiveHeader = !readOnly && activeHeaderCol === colIdx;
                  const isLastCol = colIdx === headers.length - 1;

                  const headerInlineStyle: React.CSSProperties = {
                    width: columnWidths[colIdx] ? `${columnWidths[colIdx]}px` : '150px',
                    backgroundColor: hStyle?.bg || undefined,
                    color: hStyle?.color || undefined,
                    fontFamily: hStyle?.fontFamily || undefined,
                    fontSize: hStyle?.fontSize || undefined,
                    fontWeight: hStyle?.bold === false ? 'normal' : hStyle?.bold ? 'bold' : headerTheme === 'minimal' ? 500 : 600,
                    fontStyle: hStyle?.italic ? 'italic' : undefined,
                    textDecoration:
                      [hStyle?.underline ? 'underline' : '', hStyle?.strikethrough ? 'line-through' : '']
                        .filter(Boolean)
                        .join(' ') || undefined,
                    ...getCellBorderInlineStyle(true, isLastCol, rows.length === 0),
                  };

                  return (
                    <th
                      key={colIdx}
                      style={headerInlineStyle}
                      onClick={(e) => {
                        if (readOnly || isEditingThisHeader) return;
                        const targetEl = e.target as HTMLElement;
                        if (
                          targetEl.tagName === 'A' ||
                          targetEl.tagName === 'BUTTON' ||
                          targetEl.closest('a') ||
                          targetEl.closest('button') ||
                          targetEl.closest('.group\\/latex') ||
                          targetEl.closest('.latex-floating-toolbox')
                        ) {
                          return;
                        }
                        e.stopPropagation();
                        focusHeaderElement(colIdx, e.currentTarget, e.clientX, e.clientY);
                      }}
                      className={`px-3 py-2.5 relative group/th ${readOnly ? '' : 'cursor-text'} ${widthTransitionClass} ${
                        hAlign === 'center'
                          ? 'text-center'
                          : hAlign === 'right'
                          ? 'text-right'
                          : 'text-left'
                      } ${isActiveHeader ? 'ring-2 ring-cyan-400 ring-inset z-10' : ''} ${
                        headerUppercase ? 'uppercase tracking-wider' : ''
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1 w-full">
                        <div className="flex-1 min-w-[70px]">
                          {isEditingThisHeader ? (
                            <ControlledContentEditable
                              id={`table-header-${colIdx}`}
                              value={header}
                              fontSize={hStyle?.fontSize}
                              fontFamily={hStyle?.fontFamily}
                              onChange={(val) => handleHeaderChange(colIdx, val)}
                              onKeyDown={(e) => handleHeaderKeyDown(e, colIdx)}
                              onChipClick={(math, isDisp, rect) => handleOpenLatexModalForTarget(-1, colIdx, math, isDisp, rect)}
                              onFocus={() => {
                                setActiveCell(null);
                                setActiveHeaderCol(colIdx);
                                setSelectionStart(null);
                                setSelectionEnd(null);
                              }}
                              onBlur={handleCellBlur}
                              placeholder={`Header ${getColumnLabel(colIdx)}`}
                              autoFocus
                              className={`outline-none min-w-[70px] w-full leading-relaxed text-xs ${
                                headerUppercase ? 'uppercase tracking-wider' : ''
                              }`}
                            />
                          ) : (
                            <div
                              style={{
                                fontFamily: hStyle?.fontFamily || undefined,
                                fontSize: hStyle?.fontSize || undefined,
                              }}
                              className={`min-h-[1.25rem] leading-relaxed text-xs [&_span.block:last-child]:mb-0 [&_:not(pre)>code]:bg-neutral-800 [&_:not(pre)>code]:text-amber-300 [&_:not(pre)>code]:px-1 [&_:not(pre)>code]:py-0.5 [&_:not(pre)>code]:rounded ${
                                headerUppercase ? 'uppercase tracking-wider' : ''
                              }`}
                            >
                              {header && header.trim() !== '' ? (
                                <FormattedContent
                                  content={header}
                                  allDocs={allDocs}
                                  onSelectDocument={onSelectDocument}
                                  onUpdateContent={readOnly ? undefined : (newVal) => handleHeaderChange(colIdx, newVal)}
                                />
                              ) : (
                                <span className="text-neutral-500 font-normal italic">
                                  {readOnly ? '' : `Header ${getColumnLabel(colIdx)}`}
                                </span>
                              )}
                            </div>
                          )}
                        </div>

                        {!readOnly && (
                          <div className="opacity-0 group-hover/th:opacity-100 transition-opacity flex items-center gap-0.5 shrink-0 bg-neutral-900/90 p-0.5 rounded border border-neutral-800">
                            <button
                              type="button"
                              onClick={(e) => { e.stopPropagation(); sortColumn(colIdx, 'asc'); }}
                              className="p-0.5 hover:text-cyan-400 text-neutral-400 rounded cursor-pointer"
                              title="Sort Ascending"
                            >
                              <ArrowUp className="w-2.5 h-2.5" />
                            </button>
                            <button
                              type="button"
                              onClick={(e) => { e.stopPropagation(); sortColumn(colIdx, 'desc'); }}
                              className="p-0.5 hover:text-cyan-400 text-neutral-400 rounded cursor-pointer"
                              title="Sort Descending"
                            >
                              <ArrowDown className="w-2.5 h-2.5" />
                            </button>
                            <button
                              type="button"
                              onClick={(e) => { e.stopPropagation(); toggleColumnAlignment(colIdx); }}
                              className="p-0.5 hover:text-cyan-400 text-neutral-400 rounded cursor-pointer"
                              title="Toggle Alignment"
                            >
                              {columnAlignments[colIdx] === 'center' ? (
                                <AlignCenter className="w-2.5 h-2.5 text-cyan-400" />
                              ) : columnAlignments[colIdx] === 'right' ? (
                                <AlignRight className="w-2.5 h-2.5 text-cyan-400" />
                              ) : (
                                <AlignLeft className="w-2.5 h-2.5" />
                              )}
                            </button>
                          </div>
                        )}
                      </div>

                      {!readOnly && (
                        <div
                          onMouseDown={(e) => startColumnResize(colIdx, e)}
                          className={`absolute top-0 right-0 w-3 h-full cursor-col-resize hover:bg-cyan-500/80 active:bg-cyan-400 z-30 transition-colors group/resize flex items-center justify-center ${
                            resizingColIdx === colIdx ? 'bg-cyan-400' : ''
                          }`}
                          title="Drag to resize column width"
                        >
                          <div className="w-0.5 h-full bg-cyan-500/40 group-hover/resize:bg-cyan-300 transition-colors" />
                        </div>
                      )}
                    </th>
                  );
                })}
              </tr>
            )}
          </thead>

          <tbody className="text-slate-800 dark:text-neutral-200">
            {rows.map((row, rowIdx) => {
              const isLastRow = rowIdx === rows.length - 1;
              return (
                <tr
                  key={rowIdx}
                  className={`transition-colors ${
                    zebraStripes && rowIdx % 2 === 1
                      ? 'bg-slate-50 dark:bg-neutral-900/30'
                      : 'bg-white dark:bg-transparent'
                  } ${readOnly ? '' : 'hover:bg-slate-100/70 dark:hover:bg-white/[0.03]'} group/row`}
                >
                  {/* Optional Row Number (Sl. No) - Hidden by default */}
                  {showRowNumbers && (
                    <td
                      style={getCellBorderInlineStyle(false, false, isLastRow)}
                      className="w-9 px-2 py-2 text-center text-neutral-500 font-mono text-[10px] select-none bg-neutral-950/80"
                    >
                      {rowIdx + 1}
                    </td>
                  )}

                  {/* Editable Paragraph-Rich Cells with Custom Formatting, Spans, Code & LaTeX */}
                  {row.map((cell, colIdx) => {
                    const key = getCellKey(rowIdx, colIdx);
                    const span = cellSpans[key];
                    if (span?.hidden) return null;

                    const isPrimaryActiveCell = !readOnly && activeCell?.row === rowIdx && activeCell?.col === colIdx;
                    const isEditingThisCell = !readOnly && editingCell?.row === rowIdx && editingCell?.col === colIdx;
                    const isCellSelected = !readOnly && isCellInSelection(rowIdx, colIdx);
                    const isFillPreview = !readOnly && isCellInFillPreview(rowIdx, colIdx);
                    const isLastCol = colIdx + (span?.colspan || 1) - 1 >= headers.length - 1;

                    const bounds = getSelectionBounds();
                    const isBottomRightCell = !readOnly && bounds && rowIdx === bounds.maxRow && colIdx === bounds.maxCol;

                    const style = cellStyles[key];
                    const isFormula = cell.startsWith('=');
                    const evaluatedValue = isFormula ? evaluateFormula(cell, headers, rows) : cell;

                    const cellAlign = style?.align || columnAlignments[colIdx] || 'left';

                    return (
                      <td
                        key={colIdx}
                        colSpan={span?.colspan || 1}
                        rowSpan={span?.rowspan || 1}
                        onMouseDown={(e) => handleCellMouseDown(rowIdx, colIdx, e)}
                        onMouseEnter={() => handleCellMouseEnter(rowIdx, colIdx)}
                        onClick={(e) => {
                          if (readOnly || isEditingThisCell) return;
                          const targetEl = e.target as HTMLElement;
                          if (
                            targetEl.tagName === 'A' ||
                            targetEl.tagName === 'BUTTON' ||
                            targetEl.closest('a') ||
                            targetEl.closest('button') ||
                            targetEl.closest('.group\\/latex') ||
                            targetEl.closest('.latex-floating-toolbox')
                          ) {
                            return;
                          }
                          focusCellElement(rowIdx, colIdx, e.currentTarget, e.clientX, e.clientY);
                        }}
                        style={{
                          width: columnWidths[colIdx] ? `${columnWidths[colIdx]}px` : '150px',
                          backgroundColor: style?.bg || undefined,
                          color: style?.color || undefined,
                          fontFamily: style?.fontFamily || undefined,
                          fontSize: style?.fontSize || undefined,
                          fontWeight: style?.bold ? 'bold' : undefined,
                          fontStyle: style?.italic ? 'italic' : undefined,
                          textDecoration:
                            [style?.underline ? 'underline' : '', style?.strikethrough ? 'line-through' : '']
                              .filter(Boolean)
                              .join(' ') || undefined,
                          ...getCellBorderInlineStyle(false, isLastCol, isLastRow),
                        }}
                        className={`px-3 py-2 relative ${widthTransitionClass} ${readOnly ? '' : 'cursor-text'} ${
                          cellAlign === 'center'
                            ? 'text-center'
                            : cellAlign === 'right'
                            ? 'text-right'
                            : 'text-left'
                        } ${
                          isFillPreview
                            ? 'ring-2 ring-cyan-400 ring-dashed bg-cyan-950/60 z-20'
                            : isPrimaryActiveCell
                            ? 'ring-2 ring-cyan-400 ring-inset z-10'
                            : isCellSelected
                            ? 'ring-1 ring-cyan-500/80 ring-inset z-0'
                            : ''
                        }`}
                      >
                        <div className="relative group/cell">
                          {isEditingThisCell ? (
                            <ControlledContentEditable
                              id={`table-cell-${rowIdx}-${colIdx}`}
                              value={cell}
                              fontSize={style?.fontSize}
                              fontFamily={style?.fontFamily}
                              onChange={(val) => handleCellChange(rowIdx, colIdx, val)}
                              onKeyDown={(e) => handleCellKeyDown(e, rowIdx, colIdx)}
                              onChipClick={(math, isDisp, rect) => handleOpenLatexModalForTarget(rowIdx, colIdx, math, isDisp, rect)}
                              placeholder="Type text, `code`, $LaTeX$, or Markdown..."
                              onFocus={() => {
                                setActiveHeaderCol(null);
                                setActiveCell({ row: rowIdx, col: colIdx });
                              }}
                              onBlur={handleCellBlur}
                              onPaste={(e) => handleCellPaste(e, rowIdx, colIdx)}
                              className="outline-none min-w-[80px] leading-relaxed text-xs"
                              autoFocus
                            />
                          ) : isFormula ? (
                            <div className="text-xs font-mono text-emerald-700 dark:text-emerald-400 font-bold leading-relaxed">
                              {evaluatedValue}
                            </div>
                          ) : (
                            <div
                              style={{
                                fontFamily: style?.fontFamily || undefined,
                                fontSize: style?.fontSize || undefined,
                              }}
                              className="min-w-[80px] min-h-[1.25rem] leading-relaxed text-xs [&_span.block:last-child]:mb-0 [&_h1]:text-base [&_h2]:text-sm [&_h3]:text-xs [&_:not(pre)>code]:bg-neutral-900 [&_:not(pre)>code]:border [&_:not(pre)>code]:border-neutral-800 [&_:not(pre)>code]:text-indigo-300 [&_:not(pre)>code]:px-1 [&_:not(pre)>code]:py-0.5 [&_:not(pre)>code]:rounded [&_mark]:bg-amber-500/25 [&_mark]:px-1 [&_mark]:rounded"
                            >
                              {cell && cell.trim() !== '' ? (
                                <FormattedContent
                                  content={cell}
                                  allDocs={allDocs}
                                  onSelectDocument={onSelectDocument}
                                  onUpdateContent={readOnly ? undefined : (newVal) => handleCellChange(rowIdx, colIdx, newVal)}
                                />
                              ) : (
                                <span className="text-neutral-600/70 italic select-none">
                                  {readOnly ? '' : ' '}
                                </span>
                              )}
                            </div>
                          )}

                          {/* Formula Evaluated Output hint while editing */}
                          {isEditingThisCell && isFormula && (
                            <div className="text-[10px] font-mono text-emerald-400 font-bold mt-0.5">
                              = {evaluatedValue}
                            </div>
                          )}
                        </div>

                        {/* Excel Auto-Fill Drag Handle */}
                        {isBottomRightCell && (
                          <div
                            onMouseDown={handleFillHandleMouseDown}
                            className="absolute -bottom-1 -right-1 w-3 h-3 bg-cyan-400 border-2 border-neutral-950 rounded-sm cursor-crosshair z-30 hover:scale-125 hover:bg-cyan-300 transition-transform shadow-md"
                            title="Click and drag down or right to auto-fill cells"
                          />
                        )}

                        {/* Column Resize Drag Edge Handle */}
                        {!readOnly && (
                          <div
                            onMouseDown={(e) => startColumnResize(colIdx, e)}
                            className={`absolute top-0 right-0 w-1.5 h-full cursor-col-resize hover:bg-cyan-400/80 active:bg-cyan-300 z-20 opacity-0 hover:opacity-100 transition-opacity ${
                              resizingColIdx === colIdx ? 'bg-cyan-400 opacity-100' : ''
                            }`}
                            title="Drag boundary to resize column"
                          />
                        )}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* LaTeX Equation Modal & $ Autocomplete for Table Cells / Headers */}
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
                row: 0,
                col: 0,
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
            onSelect={handleSelectLatexAutocomplete}
            onClose={() => setLatexAutocompleteState((prev) => ({ ...prev, isOpen: false }))}
          />
        </>
      )}

      {/* Live Selection Status Bar (Excel-style) */}
      {!readOnly && selectionSummary && (
        <div className="flex items-center justify-between gap-3 bg-[#12141c] border border-neutral-800/90 rounded-xl px-3 py-1.5 text-[11px] font-mono text-neutral-300 shadow-md flex-wrap animate-in fade-in duration-150">
          <div className="flex items-center gap-2">
            <span className="text-cyan-400 font-bold">{selectionSummary.rangeLabel}</span>
            <span className="text-neutral-500">({selectionSummary.numCells} {selectionSummary.numCells === 1 ? 'cell' : 'cells'})</span>
          </div>

          <div className="flex items-center gap-3 flex-wrap">
            {selectionSummary.numericCount > 0 && (
              <>
                <div className="flex items-center gap-1 bg-amber-500/10 px-2 py-0.5 rounded border border-amber-500/20 text-amber-300">
                  <span className="text-neutral-400 text-[10px] uppercase">Sum:</span>
                  <span className="font-bold">{selectionSummary.sum}</span>
                </div>

                <div className="flex items-center gap-1 bg-indigo-500/10 px-2 py-0.5 rounded border border-indigo-500/20 text-indigo-300">
                  <span className="text-neutral-400 text-[10px] uppercase">Avg:</span>
                  <span className="font-bold">{selectionSummary.avg}</span>
                </div>

                <div className="flex items-center gap-2 text-neutral-400 text-[10px]">
                  <span>Min: <strong className="text-neutral-200">{selectionSummary.min}</strong></span>
                  <span>Max: <strong className="text-neutral-200">{selectionSummary.max}</strong></span>
                </div>
              </>
            )}

            <div className="text-neutral-400 text-[10px]">
              Filled: <strong className="text-neutral-200">{selectionSummary.filledCount}</strong>
            </div>
          </div>
        </div>
      )}

      {/* Table Caption Input & Documentation Context */}
      {readOnly ? (
        caption.trim() !== '' && (
          <div className="pt-1 px-1 text-xs text-neutral-400 italic text-center">
            {caption}
          </div>
        )
      ) : (
        <div className="flex items-center gap-2 pt-1 px-1 text-xs">
          <span className="text-[10px] font-bold text-neutral-500 uppercase tracking-wider font-mono shrink-0">
            Caption:
          </span>
          <input
            type="text"
            value={caption}
            onChange={(e) => {
              setCaption(e.target.value);
              updateTable(headers, rows, cellStyles, columnAlignments, headerTheme, zebraStripes, columnWidths, borderStyle, cellSpans, e.target.value);
            }}
            placeholder="e.g. Table 1.1: Annual Revenue Breakdown ($ USD)"
            className="flex-1 bg-transparent border-b border-neutral-800 hover:border-neutral-700 focus:border-cyan-500 text-neutral-300 italic text-xs outline-none px-1 py-0.5 transition-colors placeholder:text-neutral-600"
          />
        </div>
      )}

      {/* Recharts Data Visualization Chart Block */}
      {showChart && (
        <div className="mt-4 p-4 bg-[#14161f] border border-purple-500/40 rounded-2xl shadow-2xl animate-in fade-in zoom-in-95 duration-200">
          <div className="flex items-center justify-between pb-3 border-b border-neutral-800 mb-4 flex-wrap gap-2">
            <div className="flex items-center gap-2">
              <BarChart3 className="w-5 h-5 text-purple-400" />
              <h4 className="text-xs font-bold text-neutral-100 uppercase tracking-wide">Data Visualization</h4>
              <span className="text-[10px] px-2 py-0.5 bg-purple-950 text-purple-300 border border-purple-800/60 rounded-full font-mono">
                Recharts
              </span>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              {/* Chart Type Toggle */}
              <div className="flex bg-neutral-900 border border-neutral-800 rounded-xl p-0.5">
                <button
                  type="button"
                  onClick={() => setChartType('bar')}
                  className={`px-2.5 py-1 text-xs rounded-lg flex items-center gap-1 font-medium transition-colors ${
                    chartType === 'bar' ? 'bg-purple-600 text-white shadow-sm' : 'text-neutral-400 hover:text-neutral-200'
                  }`}
                >
                  <BarChart3 className="w-3.5 h-3.5" />
                  <span>Bar</span>
                </button>
                <button
                  type="button"
                  onClick={() => setChartType('line')}
                  className={`px-2.5 py-1 text-xs rounded-lg flex items-center gap-1 font-medium transition-colors ${
                    chartType === 'line' ? 'bg-purple-600 text-white shadow-sm' : 'text-neutral-400 hover:text-neutral-200'
                  }`}
                >
                  <LineChart className="w-3.5 h-3.5" />
                  <span>Line</span>
                </button>
                <button
                  type="button"
                  onClick={() => setChartType('area')}
                  className={`px-2.5 py-1 text-xs rounded-lg flex items-center gap-1 font-medium transition-colors ${
                    chartType === 'area' ? 'bg-purple-600 text-white shadow-sm' : 'text-neutral-400 hover:text-neutral-200'
                  }`}
                >
                  <AreaChart className="w-3.5 h-3.5" />
                  <span>Area</span>
                </button>
                <button
                  type="button"
                  onClick={() => setChartType('pie')}
                  className={`px-2.5 py-1 text-xs rounded-lg flex items-center gap-1 font-medium transition-colors ${
                    chartType === 'pie' ? 'bg-purple-600 text-white shadow-sm' : 'text-neutral-400 hover:text-neutral-200'
                  }`}
                >
                  <PieChart className="w-3.5 h-3.5" />
                  <span>Pie</span>
                </button>
              </div>

              {/* X-Axis Selector */}
              <div className="flex items-center gap-1.5 bg-neutral-900 border border-neutral-800 rounded-xl px-2.5 py-1 text-xs">
                <span className="text-neutral-400 font-mono text-[10px] uppercase">Axis Label:</span>
                <select
                  value={chartXCol}
                  onChange={(e) => setChartXCol(parseInt(e.target.value, 10))}
                  className="bg-transparent text-neutral-200 text-xs font-medium outline-none cursor-pointer"
                >
                  {headers.map((h, idx) => (
                    <option key={idx} value={idx} className="bg-neutral-900 text-neutral-200">
                      {h || `Column ${getColumnLabel(idx)}`}
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="button"
                onClick={() => setShowChart(false)}
                className="p-1 hover:bg-neutral-800 text-neutral-400 hover:text-neutral-200 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="w-full h-72 pt-2">
            <ResponsiveContainer width="100%" height="100%">
              {chartType === 'bar' ? (
                <ReBarChart data={getChartData()}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#262626" />
                  <XAxis dataKey="name" stroke="#a3a3a3" fontSize={11} />
                  <YAxis stroke="#a3a3a3" fontSize={11} />
                  <Tooltip contentStyle={{ backgroundColor: '#181a20', borderColor: '#374151', borderRadius: '12px', color: '#f5f5f5' }} />
                  <Legend wrapperStyle={{ fontSize: '11px', paddingTop: '10px' }} />
                  {headers.map((h, cIdx) => {
                    if (cIdx === chartXCol) return null;
                    const keyName = h.trim() || `Col ${getColumnLabel(cIdx)}`;
                    return <Bar key={cIdx} dataKey={keyName} fill={CHART_COLORS[cIdx % CHART_COLORS.length]} radius={[4, 4, 0, 0]} />;
                  })}
                </ReBarChart>
              ) : chartType === 'line' ? (
                <ReLineChart data={getChartData()}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#262626" />
                  <XAxis dataKey="name" stroke="#a3a3a3" fontSize={11} />
                  <YAxis stroke="#a3a3a3" fontSize={11} />
                  <Tooltip contentStyle={{ backgroundColor: '#181a20', borderColor: '#374151', borderRadius: '12px', color: '#f5f5f5' }} />
                  <Legend wrapperStyle={{ fontSize: '11px', paddingTop: '10px' }} />
                  {headers.map((h, cIdx) => {
                    if (cIdx === chartXCol) return null;
                    const keyName = h.trim() || `Col ${getColumnLabel(cIdx)}`;
                    return <Line key={cIdx} type="monotone" dataKey={keyName} stroke={CHART_COLORS[cIdx % CHART_COLORS.length]} strokeWidth={2.5} dot={{ r: 4 }} />;
                  })}
                </ReLineChart>
              ) : chartType === 'area' ? (
                <ReAreaChart data={getChartData()}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#262626" />
                  <XAxis dataKey="name" stroke="#a3a3a3" fontSize={11} />
                  <YAxis stroke="#a3a3a3" fontSize={11} />
                  <Tooltip contentStyle={{ backgroundColor: '#181a20', borderColor: '#374151', borderRadius: '12px', color: '#f5f5f5' }} />
                  <Legend wrapperStyle={{ fontSize: '11px', paddingTop: '10px' }} />
                  {headers.map((h, cIdx) => {
                    if (cIdx === chartXCol) return null;
                    const keyName = h.trim() || `Col ${getColumnLabel(cIdx)}`;
                    return <Area key={cIdx} type="monotone" dataKey={keyName} fill={CHART_COLORS[cIdx % CHART_COLORS.length]} stroke={CHART_COLORS[cIdx % CHART_COLORS.length]} fillOpacity={0.3} />;
                  })}
                </ReAreaChart>
              ) : (
                <RePieChart>
                  <Tooltip contentStyle={{ backgroundColor: '#181a20', borderColor: '#374151', borderRadius: '12px', color: '#f5f5f5' }} />
                  <Legend wrapperStyle={{ fontSize: '11px', paddingTop: '10px' }} />
                  <Pie
                    data={getChartData()}
                    dataKey={headers.find((_, idx) => idx !== chartXCol) ? (headers.find((_, idx) => idx !== chartXCol)?.trim() || `Col 1`) : 'value'}
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    outerRadius={95}
                    label
                  >
                    {getChartData().map((_, entryIdx) => (
                      <Cell key={entryIdx} fill={CHART_COLORS[entryIdx % CHART_COLORS.length]} />
                    ))}
                  </Pie>
                </RePieChart>
              )}
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* Paste CSV / Excel Data Modal */}
      {showPasteModal && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-[#181a20] border border-neutral-700 rounded-2xl max-w-lg w-full p-5 shadow-2xl flex flex-col gap-3 animate-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between pb-2 border-b border-neutral-800">
              <div className="flex items-center gap-2">
                <ClipboardPaste className="w-5 h-5 text-emerald-400" />
                <h3 className="text-sm font-bold text-neutral-100">Paste Excel or CSV Data</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowPasteModal(false)}
                className="p-1 hover:bg-neutral-800 text-neutral-400 hover:text-neutral-200 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-neutral-400">
              Paste raw tab-separated text (copied directly from Excel or Google Sheets) or comma-separated CSV text below:
            </p>

            <textarea
              value={pasteInputText}
              onChange={(e) => setPasteInputText(e.target.value)}
              placeholder={"Name\tCategory\tSales\nAlpha\tHardware\t1200\nBeta\tSoftware\t2400"}
              rows={6}
              className="w-full bg-neutral-950 border border-neutral-800 rounded-xl p-3 text-xs font-mono text-neutral-200 outline-none focus:border-cyan-500 custom-scrollbar"
            />

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-neutral-800">
              <button
                type="button"
                onClick={() => setShowPasteModal(false)}
                className="px-3 py-1.5 bg-neutral-800 hover:bg-neutral-700 text-neutral-300 text-xs rounded-lg cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => processPastedData(pasteInputText)}
                disabled={!pasteInputText.trim()}
                className="px-4 py-1.5 bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-white font-medium text-xs rounded-lg cursor-pointer flex items-center gap-1.5 shadow-md"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>Import Table Data</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
