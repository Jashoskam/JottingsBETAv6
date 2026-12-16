import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  Eye,
  FileDown,
  Loader2,
  Plus,
  Printer,
  Scissors,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { JotDocument } from '../types';
import {
  buildPaginatedPrintPreview,
  exportCanvasToPdf,
  findActiveDocumentCanvas,
  openPrintOptimizedPdfDialog,
  type PdfColorTheme,
  type PdfMarginPreset,
  type PdfOrientation,
  type PdfPaperFormat,
} from '../utils/pdfExport';

interface PdfExportModalProps {
  isOpen: boolean;
  document: JotDocument | null | undefined;
  onClose: () => void;
  onInsertPageBreak?: () => void;
}

const PREVIEW_ZOOM_STEPS = [0.55, 0.7, 0.85, 1.0];

export const PdfExportModal: React.FC<PdfExportModalProps> = ({
  isOpen,
  document: activeDoc,
  onClose,
  onInsertPageBreak,
}) => {
  const [format, setFormat] = useState<PdfPaperFormat>('a4');
  const [orientation, setOrientation] = useState<PdfOrientation>('portrait');
  const [marginPreset, setMarginPreset] = useState<PdfMarginPreset>('standard');
  const [colorTheme, setColorTheme] = useState<PdfColorTheme>('print-light');
  const [respectPageBreaks, setRespectPageBreaks] = useState(true);
  const [avoidBlockSplits, setAvoidBlockSplits] = useState(true);
  const [includeHeaderFooter, setIncludeHeaderFooter] = useState(true);
  const [previewZoomIdx, setPreviewZoomIdx] = useState(1); // 0.7 default
  const [isExporting, setIsExporting] = useState(false);
  const [progressText, setProgressText] = useState<string>('');
  const [exportResult, setExportResult] = useState<{
    filename: string;
    pagesCount: number;
    usedPrintFallback?: boolean;
  } | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);

  const docStats = useMemo(() => {
    const blocks = activeDoc?.blocks || [];
    const manualBreaks = blocks.filter((b) => b.type === 'pagebreak').length;
    const contentBlocks = blocks.length - manualBreaks;
    return {
      title: activeDoc?.title || 'Untitled Document',
      totalBlocks: contentBlocks,
      manualBreaks,
    };
  }, [activeDoc]);

  const previewData = useMemo(() => {
    if (!isOpen) return null;
    return buildPaginatedPrintPreview(activeDoc, {
      documentTitle: docStats.title,
      format,
      orientation,
      marginPreset,
      colorTheme,
      respectPageBreaks,
      avoidBlockSplits,
      includeHeaderFooter,
    });
  }, [
    isOpen,
    activeDoc,
    docStats.title,
    format,
    orientation,
    marginPreset,
    colorTheme,
    respectPageBreaks,
    avoidBlockSplits,
    includeHeaderFooter,
  ]);

  if (!isOpen || typeof window === 'undefined' || !previewData) return null;

  const previewZoom = PREVIEW_ZOOM_STEPS[previewZoomIdx] ?? 0.7;
  // Base 96-DPI-ish sheet dimensions (3.4 px/mm gives crisp readable proportions)
  const PX_PER_MM = 3.4;
  const rawSheetWidthPx = Math.round(previewData.box.pageWidthMm * PX_PER_MM);
  const rawSheetHeightPx = Math.round(previewData.box.pageHeightMm * PX_PER_MM);
  const marginPx = Math.round(previewData.box.marginMm * PX_PER_MM);
  const exportDateStr = new Date().toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });

  const handleDirectPdfExport = async () => {
    if (isExporting) return;
    setIsExporting(true);
    setExportError(null);
    setExportResult(null);
    setProgressText('Preparing print-optimized canvas stage...');

    try {
      const target = findActiveDocumentCanvas();
      const result = await exportCanvasToPdf(target, {
        document: activeDoc,
        documentTitle: docStats.title,
        format,
        orientation,
        marginPreset,
        colorTheme,
        respectPageBreaks,
        avoidBlockSplits,
        includeHeaderFooter,
        scale: 2,
        onProgress: (p) => {
          setProgressText(p.stage);
        },
      });
      setExportResult({
        filename: result.filename,
        pagesCount: result.pagesCount,
        usedPrintFallback: result.usedPrintFallback,
      });
    } catch (err: any) {
      setExportError(err?.message || 'Failed to generate PDF export.');
    } finally {
      setIsExporting(false);
      setProgressText('');
    }
  };

  const handleNativePrintDialog = () => {
    openPrintOptimizedPdfDialog(docStats.title, {
      document: activeDoc,
      format,
      orientation,
      marginPreset,
      colorTheme,
      respectPageBreaks,
      avoidBlockSplits,
      includeHeaderFooter,
    });
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[10050] flex items-center justify-center bg-slate-950/65 dark:bg-black/80 backdrop-blur-sm p-3 sm:p-5 no-print"
      onClick={onClose}
    >
      <div
        className="w-full max-w-6xl h-[90vh] max-h-[860px] rounded-2xl border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#0b0c10] text-slate-900 dark:text-neutral-100 shadow-2xl overflow-hidden flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Header */}
        <div className="flex items-center justify-between gap-4 px-5 py-3.5 border-b border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-[#0e1017] shrink-0">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <FileDown className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
              <h2 className="text-sm sm:text-base font-semibold tracking-tight text-slate-900 dark:text-white truncate">
                Print Preview &amp; Export to PDF
              </h2>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-neutral-400 truncate mt-0.5">
              {docStats.title} · {docStats.totalBlocks} blocks · {previewData.pages.length}{' '}
              {previewData.pages.length === 1 ? 'page' : 'pages'} ({format.toUpperCase()} {orientation})
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:text-neutral-400 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-white/[0.06] transition-colors cursor-pointer shrink-0"
            aria-label="Close print preview and PDF export modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Split Studio Body: Left Controls + Right Live Print Preview */}
        <div className="flex-1 min-h-0 flex flex-col md:flex-row overflow-hidden">
          {/* LEFT: Export Settings Column */}
          <div className="w-full md:w-[320px] lg:w-[340px] shrink-0 border-b md:border-b-0 md:border-r border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#0b0c10] overflow-y-auto custom-scrollbar p-4 sm:p-5 space-y-4">
            {/* Paper Size */}
            <div className="space-y-1.5">
              <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-neutral-400">
                Paper Size
              </label>
              <div className="grid grid-cols-3 gap-1.5">
                {(['a4', 'letter', 'legal'] as PdfPaperFormat[]).map((opt) => (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => setFormat(opt)}
                    className={`py-1.5 rounded-lg border text-xs font-semibold uppercase transition-colors cursor-pointer ${
                      format === opt
                        ? 'border-indigo-600 bg-indigo-600 text-white dark:border-white/30 dark:bg-white dark:text-neutral-950'
                        : 'border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-white/[0.02] text-slate-700 dark:text-neutral-300 hover:bg-slate-100 dark:hover:bg-white/[0.06]'
                    }`}
                  >
                    {opt}
                  </button>
                ))}
              </div>
            </div>

            {/* Orientation */}
            <div className="space-y-1.5">
              <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-neutral-400">
                Orientation
              </label>
              <div className="grid grid-cols-2 gap-1.5">
                {(['portrait', 'landscape'] as PdfOrientation[]).map((opt) => (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => setOrientation(opt)}
                    className={`py-1.5 rounded-lg border text-xs font-semibold capitalize transition-colors cursor-pointer ${
                      orientation === opt
                        ? 'border-indigo-600 bg-indigo-600 text-white dark:border-white/30 dark:bg-white dark:text-neutral-950'
                        : 'border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-white/[0.02] text-slate-700 dark:text-neutral-300 hover:bg-slate-100 dark:hover:bg-white/[0.06]'
                    }`}
                  >
                    {opt}
                  </button>
                ))}
              </div>
            </div>

            {/* Page Margins */}
            <div className="space-y-1.5">
              <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-neutral-400">
                Margins
              </label>
              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    { id: 'narrow', label: '10mm' },
                    { id: 'standard', label: '16mm' },
                    { id: 'wide', label: '24mm' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setMarginPreset(opt.id)}
                    className={`py-1.5 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                      marginPreset === opt.id
                        ? 'border-indigo-600 bg-indigo-600 text-white dark:border-white/30 dark:bg-white dark:text-neutral-950'
                        : 'border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-white/[0.02] text-slate-700 dark:text-neutral-300 hover:bg-slate-100 dark:hover:bg-white/[0.06]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Page Appearance */}
            <div className="space-y-1.5">
              <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-neutral-400">
                Sheet Theme
              </label>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => setColorTheme('print-light')}
                  className={`py-1.5 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                    colorTheme === 'print-light'
                      ? 'border-indigo-600 bg-indigo-600 text-white dark:border-white/30 dark:bg-white dark:text-neutral-950'
                      : 'border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-white/[0.02] text-slate-700 dark:text-neutral-300 hover:bg-slate-100 dark:hover:bg-white/[0.06]'
                  }`}
                >
                  Print Light
                </button>
                <button
                  type="button"
                  onClick={() => setColorTheme('preserve-canvas')}
                  className={`py-1.5 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                    colorTheme === 'preserve-canvas'
                      ? 'border-indigo-600 bg-indigo-600 text-white dark:border-white/30 dark:bg-white dark:text-neutral-950'
                      : 'border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-white/[0.02] text-slate-700 dark:text-neutral-300 hover:bg-slate-100 dark:hover:bg-white/[0.06]'
                  }`}
                >
                  Dark Canvas
                </button>
              </div>
            </div>

            {/* Layout & Page Break Options */}
            <div className="space-y-2 pt-3 border-t border-slate-200 dark:border-white/[0.08]">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-neutral-400">
                  <Scissors className="w-3.5 h-3.5" />
                  Pagination Rules
                </span>
                {onInsertPageBreak && (
                  <button
                    type="button"
                    onClick={() => {
                      onInsertPageBreak();
                      onClose();
                    }}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                  >
                    <Plus className="w-3 h-3" />
                    Add Break
                  </button>
                )}
              </div>

              <label className="flex items-start gap-2.5 p-2.5 rounded-xl border border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-white/[0.02] cursor-pointer">
                <input
                  type="checkbox"
                  checked={avoidBlockSplits}
                  onChange={(e) => setAvoidBlockSplits(e.target.checked)}
                  className="mt-0.5 rounded border-slate-300 dark:border-neutral-600 text-indigo-600 focus:ring-0"
                />
                <div className="text-xs leading-snug">
                  <div className="font-medium text-slate-800 dark:text-neutral-100">
                    Avoid splitting blocks
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-neutral-400">
                    Keeps headings, code &amp; tables intact.
                  </div>
                </div>
              </label>

              <label className="flex items-start gap-2.5 p-2.5 rounded-xl border border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-white/[0.02] cursor-pointer">
                <input
                  type="checkbox"
                  checked={respectPageBreaks}
                  onChange={(e) => setRespectPageBreaks(e.target.checked)}
                  className="mt-0.5 rounded border-slate-300 dark:border-neutral-600 text-indigo-600 focus:ring-0"
                />
                <div className="text-xs leading-snug">
                  <div className="font-medium text-slate-800 dark:text-neutral-100">
                    Honor manual page breaks ({docStats.manualBreaks})
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-neutral-400">
                    Starts a fresh page at break dividers.
                  </div>
                </div>
              </label>

              <label className="flex items-start gap-2.5 p-2.5 rounded-xl border border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-white/[0.02] cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeHeaderFooter}
                  onChange={(e) => setIncludeHeaderFooter(e.target.checked)}
                  className="mt-0.5 rounded border-slate-300 dark:border-neutral-600 text-indigo-600 focus:ring-0"
                />
                <div className="text-xs leading-snug">
                  <div className="font-medium text-slate-800 dark:text-neutral-100">
                    Header &amp; page numbers
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-neutral-400">
                    Document title, date &amp; Page X of Y.
                  </div>
                </div>
              </label>
            </div>

            {/* Export Status Banners */}
            {isExporting && (
              <div className="rounded-xl border border-indigo-200 dark:border-indigo-500/30 bg-indigo-50 dark:bg-indigo-950/30 px-3 py-2.5 flex items-center gap-2 text-xs text-indigo-800 dark:text-indigo-200">
                <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                <span>{progressText || 'Generating PDF...'}</span>
              </div>
            )}

            {exportResult && !isExporting && (
              <div className="rounded-xl border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50 dark:bg-emerald-950/25 px-3 py-2.5 flex items-center gap-2 text-xs text-emerald-800 dark:text-emerald-200">
                <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span>
                  {exportResult.usedPrintFallback
                    ? 'Opened vector Print dialog for PDF saving.'
                    : `Downloaded ${exportResult.filename} (${exportResult.pagesCount} ${
                        exportResult.pagesCount === 1 ? 'page' : 'pages'
                      }).`}
                </span>
              </div>
            )}

            {exportError && (
              <div className="rounded-xl border border-rose-200 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-950/25 px-3 py-2.5 text-xs text-rose-700 dark:text-rose-200">
                {exportError}
              </div>
            )}
          </div>

          {/* RIGHT: Live Paginated Print Preview Desk */}
          <div className="flex-1 min-w-0 flex flex-col bg-slate-100 dark:bg-[#07080d] overflow-hidden">
            {/* Preview Toolbar */}
            <div className="px-4 py-2 border-b border-slate-200 dark:border-white/[0.08] bg-white/80 dark:bg-[#0d0f17] flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-neutral-300">
                <Eye className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                <span>Live Print Preview</span>
                <span className="hidden sm:inline text-[11px] font-mono text-slate-400 dark:text-neutral-500">
                  {Math.round(previewData.box.pageWidthMm)} × {Math.round(previewData.box.pageHeightMm)} mm
                </span>
              </div>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setPreviewZoomIdx((i) => Math.max(0, i - 1))}
                  disabled={previewZoomIdx <= 0}
                  className="p-1 rounded-md text-slate-600 dark:text-neutral-300 hover:bg-slate-200/70 dark:hover:bg-white/[0.08] disabled:opacity-35 cursor-pointer"
                  title="Zoom out preview"
                >
                  <ZoomOut className="w-3.5 h-3.5" />
                </button>
                <span className="text-[11px] font-mono font-semibold text-slate-700 dark:text-neutral-300 w-10 text-center tabular-nums">
                  {Math.round(previewZoom * 100)}%
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setPreviewZoomIdx((i) => Math.min(PREVIEW_ZOOM_STEPS.length - 1, i + 1))
                  }
                  disabled={previewZoomIdx >= PREVIEW_ZOOM_STEPS.length - 1}
                  className="p-1 rounded-md text-slate-600 dark:text-neutral-300 hover:bg-slate-200/70 dark:hover:bg-white/[0.08] disabled:opacity-35 cursor-pointer"
                  title="Zoom in preview"
                >
                  <ZoomIn className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Paginated Sheets Viewport */}
            <div className="flex-1 overflow-auto custom-scrollbar p-5 sm:p-7 flex flex-col items-center gap-6">
              {previewData.pages.map((page) => {
                const scaledWidth = Math.round(rawSheetWidthPx * previewZoom);
                const scaledHeight = Math.round(rawSheetHeightPx * previewZoom);
                return (
                  <div key={page.pageNumber} className="flex flex-col items-center gap-1.5 shrink-0">
                    <div
                      className="relative overflow-hidden rounded-sm shadow-[0_12px_36px_rgba(15,23,42,0.16)] dark:shadow-[0_14px_40px_rgba(0,0,0,0.65)] ring-1 ring-slate-300/80 dark:ring-white/15"
                      style={{
                        width: `${scaledWidth}px`,
                        height: `${scaledHeight}px`,
                        backgroundColor: previewData.palette.pageBg,
                      }}
                    >
                      <div
                        data-keep-dark={colorTheme === 'preserve-canvas' ? 'true' : undefined}
                        style={{
                          width: `${rawSheetWidthPx}px`,
                          height: `${rawSheetHeightPx}px`,
                          transform: `scale(${previewZoom})`,
                          transformOrigin: 'top left',
                          backgroundColor: previewData.palette.pageBg,
                          color: previewData.palette.textPrimary,
                          padding: `${marginPx}px`,
                          display: 'flex',
                          flexDirection: 'column',
                          justifyContent: 'space-between',
                          boxSizing: 'border-box',
                        }}
                      >
                        {/* Top Running Header */}
                        {includeHeaderFooter && (
                          <div
                            style={{
                              display: 'flex',
                              justifyContent: 'space-between',
                              alignItems: 'center',
                              fontSize: '10px',
                              color: previewData.palette.textMuted,
                              borderBottom: `1px solid ${previewData.palette.border}`,
                              paddingBottom: '6px',
                              marginBottom: '12px',
                              flexShrink: 0,
                            }}
                          >
                            <span className="truncate">{docStats.title}</span>
                            <span style={{ fontFamily: 'ui-monospace, monospace' }}>JottingLabs</span>
                          </div>
                        )}

                        {/* Sheet Content */}
                        <div style={{ flex: 1, overflow: 'hidden' }}>
                          {page.sections.map((sec) => (
                            <div
                              key={sec.id}
                              style={{ marginBottom: '8px' }}
                              dangerouslySetInnerHTML={{ __html: sec.html }}
                            />
                          ))}
                        </div>

                        {/* Bottom Running Footer */}
                        {includeHeaderFooter && (
                          <div
                            style={{
                              display: 'flex',
                              justifyContent: 'space-between',
                              alignItems: 'center',
                              fontSize: '10px',
                              color: previewData.palette.textMuted,
                              borderTop: `1px solid ${previewData.palette.border}`,
                              paddingTop: '6px',
                              marginTop: '12px',
                              flexShrink: 0,
                            }}
                          >
                            <span>Exported {exportDateStr}</span>
                            <span>
                              Page {page.pageNumber} of {previewData.pages.length}
                            </span>
                          </div>
                        )}
                      </div>
                    </div>

                    <span className="text-[10.5px] font-mono text-slate-500 dark:text-neutral-500">
                      Page {page.pageNumber} / {previewData.pages.length}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="px-5 py-3.5 border-t border-slate-200 dark:border-white/[0.08] bg-slate-50/80 dark:bg-[#0e1017] flex flex-wrap items-center justify-between gap-3 shrink-0">
          <button
            type="button"
            onClick={handleNativePrintDialog}
            disabled={isExporting}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 dark:border-white/[0.12] bg-white dark:bg-white/[0.04] hover:bg-slate-100 dark:hover:bg-white/[0.08] text-xs font-semibold text-slate-800 dark:text-neutral-200 transition-colors cursor-pointer disabled:opacity-50"
            title="Opens the clean browser Print dialog with selectable vector text"
          >
            <Printer className="w-3.5 h-3.5 text-slate-500 dark:text-neutral-400" />
            <span>Print / Vector PDF</span>
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 rounded-xl text-xs font-medium text-slate-600 dark:text-neutral-400 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
            >
              Close
            </button>
            <button
              type="button"
              onClick={handleDirectPdfExport}
              disabled={isExporting}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50 shadow-sm"
            >
              {isExporting ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <FileDown className="w-3.5 h-3.5" />
              )}
              <span>{isExporting ? 'Generating PDF...' : 'Download PDF (.pdf)'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>,
    window.document.body
  );
};
