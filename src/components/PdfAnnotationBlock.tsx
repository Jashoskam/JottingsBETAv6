import React from 'react';
import { motion, MotionConfig } from 'motion/react';
import { Highlighter, ExternalLink, FileText, ArrowDownToLine } from 'lucide-react';
import { Attachment, ContentBlock } from '../types';

interface PdfAnnotationBlockProps {
  block: ContentBlock;
  attachments?: Attachment[];
  readOnly?: boolean;
  onUpdateBlock?: (updates: Partial<ContentBlock>) => void;
  onOpenAttachment?: (attachment: Attachment) => void;
  onInsertQuoteBlock?: (quoteBlock: ContentBlock) => void;
}

const HIGHLIGHT_STYLES: Record<
  NonNullable<NonNullable<ContentBlock['pdfAnnotationData']>['highlightColor']>,
  { border: string; bg: string; dot: string; label: string }
> = {
  amber: {
    border: 'border-amber-300 dark:border-amber-500/40',
    bg: 'bg-amber-50/70 dark:bg-amber-950/20',
    dot: 'bg-amber-400',
    label: 'Amber',
  },
  emerald: {
    border: 'border-emerald-300 dark:border-emerald-500/40',
    bg: 'bg-emerald-50/70 dark:bg-emerald-950/20',
    dot: 'bg-emerald-400',
    label: 'Emerald',
  },
  sky: {
    border: 'border-sky-300 dark:border-sky-500/40',
    bg: 'bg-sky-50/70 dark:bg-sky-950/20',
    dot: 'bg-sky-400',
    label: 'Sky',
  },
  rose: {
    border: 'border-rose-300 dark:border-rose-500/40',
    bg: 'bg-rose-50/70 dark:bg-rose-950/20',
    dot: 'bg-rose-400',
    label: 'Rose',
  },
  purple: {
    border: 'border-purple-300 dark:border-purple-500/40',
    bg: 'bg-purple-50/70 dark:bg-purple-950/20',
    dot: 'bg-purple-400',
    label: 'Purple',
  },
};

export const PdfAnnotationBlock: React.FC<PdfAnnotationBlockProps> = ({
  block,
  attachments = [],
  readOnly = false,
  onUpdateBlock,
  onOpenAttachment,
  onInsertQuoteBlock,
}) => {
  const pdfAttachments = attachments.filter(
    (a) => a.type === 'pdf' || a.mimeType?.toLowerCase().includes('pdf') || a.name.toLowerCase().endsWith('.pdf')
  );

  const meta = block.pdfAnnotationData || {};
  const highlightColor = meta.highlightColor || 'amber';
  const style = HIGHLIGHT_STYLES[highlightColor];
  const matchedAttachment =
    pdfAttachments.find((a) => a.id === meta.pdfAttachmentId || a.name === meta.pdfTitle) || null;

  const updateMeta = (patch: Partial<NonNullable<ContentBlock['pdfAnnotationData']>>) => {
    const next = {
      highlightColor,
      pageNumber: meta.pageNumber || 1,
      selectedText: meta.selectedText ?? block.content ?? '',
      note: meta.note || '',
      createdAt: meta.createdAt || new Date().toISOString(),
      ...meta,
      ...patch,
    };
    onUpdateBlock?.({
      content: next.selectedText || '',
      pdfAnnotationData: next,
    });
  };

  return (
    <MotionConfig reducedMotion="user">
      <motion.div
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
        className={`w-full rounded-2xl border ${style.border} ${style.bg} p-4 space-y-3 shadow-xs`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/70 dark:border-white/[0.08] pb-2.5">
          <div className="flex items-center gap-2 min-w-0">
            <Highlighter className="w-4 h-4 text-amber-500 shrink-0" />
            <span className="text-xs font-semibold text-slate-900 dark:text-white truncate">
              {meta.pdfTitle || 'PDF Annotation Highlight'}
            </span>
            <span aria-hidden="true" className="text-slate-400 dark:text-neutral-600">·</span>
            <span className="font-mono text-[11px] text-slate-600 dark:text-neutral-300 tabular-nums shrink-0">
              Page {meta.pageNumber || 1}
            </span>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            {!readOnly &&
              (Object.keys(HIGHLIGHT_STYLES) as Array<keyof typeof HIGHLIGHT_STYLES>).map((key) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => updateMeta({ highlightColor: key })}
                  title={`Highlight: ${HIGHLIGHT_STYLES[key].label}`}
                  className={`w-3.5 h-3.5 rounded-full ${HIGHLIGHT_STYLES[key].dot} border transition-transform cursor-pointer ${
                    highlightColor === key ? 'border-slate-900 dark:border-white scale-115' : 'border-transparent opacity-70 hover:opacity-100'
                  }`}
                />
              ))}

            {matchedAttachment && onOpenAttachment && (
              <button
                type="button"
                onClick={() => onOpenAttachment(matchedAttachment)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-black text-[11px] font-semibold hover:opacity-90 transition-opacity cursor-pointer whitespace-nowrap"
              >
                <ExternalLink className="w-3 h-3" />
                <span>Open PDF</span>
              </button>
            )}
          </div>
        </div>

        {!readOnly && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {pdfAttachments.length > 0 ? (
              <select
                aria-label="Select source PDF attachment"
                value={meta.pdfAttachmentId || ''}
                onChange={(e) => {
                  const chosen = pdfAttachments.find((a) => a.id === e.target.value);
                  updateMeta({
                    pdfAttachmentId: chosen?.id,
                    pdfTitle: chosen?.name || meta.pdfTitle,
                    pdfUrl: chosen?.publicUrl || chosen?.url,
                  });
                }}
                className="sm:col-span-2 px-2.5 py-1.5 rounded-lg text-xs bg-white dark:bg-black/40 border border-slate-200 dark:border-white/[0.1] text-slate-800 dark:text-neutral-200 focus:outline-none focus:border-indigo-500"
              >
                <option value="">Select attached PDF...</option>
                {pdfAttachments.map((att) => (
                  <option key={att.id} value={att.id}>
                    {att.name}
                  </option>
                ))}
              </select>
            ) : (
              <div className="sm:col-span-2 flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-white/80 dark:bg-black/40 border border-slate-200 dark:border-white/[0.1]">
                <FileText className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <input
                  type="text"
                  value={meta.pdfTitle || ''}
                  onChange={(e) => updateMeta({ pdfTitle: e.target.value })}
                  placeholder="Source PDF title (e.g. Lecture_04_Slides.pdf)"
                  className="w-full bg-transparent text-xs text-slate-800 dark:text-neutral-200 focus:outline-none"
                />
              </div>
            )}

            <label className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-white/80 dark:bg-black/40 border border-slate-200 dark:border-white/[0.1] text-xs">
              <span className="text-slate-500 dark:text-neutral-400 font-mono text-[11px] shrink-0">Page</span>
              <input
                type="number"
                min={1}
                value={meta.pageNumber || 1}
                onChange={(e) => updateMeta({ pageNumber: Math.max(1, Number(e.target.value) || 1) })}
                className="w-full bg-transparent font-mono text-xs text-slate-900 dark:text-white focus:outline-none"
              />
            </label>
          </div>
        )}

        {readOnly ? (
          <blockquote className="pl-3 border-l-2 border-current text-sm text-slate-800 dark:text-neutral-100 leading-relaxed italic">
            “{meta.selectedText || block.content || 'Highlighted PDF excerpt'}”
          </blockquote>
        ) : (
          <textarea
            value={meta.selectedText ?? block.content ?? ''}
            onChange={(e) => updateMeta({ selectedText: e.target.value })}
            placeholder="Paste or type the highlighted passage from the PDF..."
            rows={2}
            className="w-full rounded-xl bg-white/85 dark:bg-black/45 border border-slate-200 dark:border-white/[0.1] p-2.5 text-xs sm:text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-indigo-500 resize-y"
          />
        )}

        {readOnly ? (
          meta.note ? (
            <p className="text-xs text-slate-600 dark:text-neutral-300">Note: {meta.note}</p>
          ) : null
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={meta.note || ''}
              onChange={(e) => updateMeta({ note: e.target.value })}
              placeholder="Margin note or citation commentary..."
              className="flex-1 min-w-[200px] rounded-lg bg-white/80 dark:bg-black/40 border border-slate-200 dark:border-white/[0.1] px-2.5 py-1.5 text-xs text-slate-800 dark:text-neutral-200 focus:outline-none focus:border-indigo-500"
            />
            {onInsertQuoteBlock && (meta.selectedText || block.content) && (
              <button
                type="button"
                onClick={() =>
                  onInsertQuoteBlock({
                    id: `b-pdfq-${Date.now()}`,
                    type: 'quote',
                    content: meta.selectedText || block.content || '',
                    quoteAuthor: `${meta.pdfTitle || 'PDF Reference'}, p. ${meta.pageNumber || 1}`,
                    quoteStyle: 'bordered',
                  })
                }
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white dark:bg-white/[0.06] hover:bg-slate-100 dark:hover:bg-white/[0.12] border border-slate-200 dark:border-white/[0.1] text-xs font-medium text-slate-700 dark:text-neutral-200 cursor-pointer whitespace-nowrap"
              >
                <ArrowDownToLine className="w-3.5 h-3.5 text-indigo-500" />
                <span>Extract Quote Block</span>
              </button>
            )}
          </div>
        )}
      </motion.div>
    </MotionConfig>
  );
};
