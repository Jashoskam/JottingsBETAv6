import jsPDF from 'jspdf';
import html2canvas from 'html2canvas';
import katex from 'katex';
import type { ContentBlock, JotDocument } from '../types';

export type PdfPaperFormat = 'a4' | 'letter' | 'legal';
export type PdfOrientation = 'portrait' | 'landscape';
export type PdfMarginPreset = 'narrow' | 'standard' | 'wide';
export type PdfColorTheme = 'print-light' | 'preserve-canvas';

export interface PdfExportOptions {
  filename?: string;
  documentTitle?: string;
  document?: JotDocument | null;
  quality?: number;
  format?: PdfPaperFormat;
  orientation?: PdfOrientation;
  marginPreset?: PdfMarginPreset;
  colorTheme?: PdfColorTheme;
  respectPageBreaks?: boolean;
  avoidBlockSplits?: boolean;
  includeHeaderFooter?: boolean;
  scale?: number;
  onProgress?: (progress: { current: number; total: number; stage: string }) => void;
}

export interface PdfBlockMetric {
  id: string;
  heightMm: number;
  isPageBreak?: boolean;
  isHeading?: boolean;
}

export interface PdfPagePlacement {
  pageIndex: number;
  blockId: string;
  yMm: number;
  heightMm: number;
  requiresSlice: boolean;
}

export interface PrintPreviewSection {
  id: string;
  html: string;
  isPageBreak: boolean;
  isHeading: boolean;
  estimatedHeightMm: number;
}

export interface PrintPreviewPage {
  pageNumber: number;
  sections: PrintPreviewSection[];
}

export const PDF_MARGIN_MM: Record<PdfMarginPreset, number> = {
  narrow: 10,
  standard: 16,
  wide: 24,
};

export const PDF_PAPER_DIMENSIONS_MM: Record<PdfPaperFormat, { width: number; height: number }> = {
  a4: { width: 210, height: 297 },
  letter: { width: 215.9, height: 279.4 },
  legal: { width: 215.9, height: 355.6 },
};

/**
 * Pure block-aware pagination planner for print-optimized PDF exports & print preview.
 */
export function computeSmartPageLayout(
  blocks: PdfBlockMetric[],
  usablePageHeightMm: number,
  options: {
    respectPageBreaks?: boolean;
    avoidBlockSplits?: boolean;
    blockGapMm?: number;
  } = {}
): { pagesCount: number; placements: PdfPagePlacement[] } {
  const respectPageBreaks = options.respectPageBreaks !== false;
  const avoidBlockSplits = options.avoidBlockSplits !== false;
  const blockGapMm = options.blockGapMm ?? 3.2;
  const maxUsableHeight = Math.max(40, usablePageHeightMm);

  const placements: PdfPagePlacement[] = [];
  let currentPage = 0;
  let cursorY = 0;
  let hasContentOnCurrentPage = false;

  for (let i = 0; i < blocks.length; i++) {
    const item = blocks[i];

    if (item.isPageBreak) {
      if (respectPageBreaks && hasContentOnCurrentPage) {
        currentPage += 1;
        cursorY = 0;
        hasContentOnCurrentPage = false;
      }
      continue;
    }

    const h = Math.max(0.5, item.heightMm);
    const gapBefore = hasContentOnCurrentPage ? blockGapMm : 0;
    const remaining = maxUsableHeight - (cursorY + gapBefore);

    // Heading orphan guard
    if (avoidBlockSplits && item.isHeading && hasContentOnCurrentPage) {
      const nextContent = blocks.slice(i + 1).find((b) => !b.isPageBreak);
      const minFollowHeight = nextContent ? Math.min(nextContent.heightMm, 26) : 18;
      if (h + blockGapMm + minFollowHeight > remaining) {
        currentPage += 1;
        cursorY = 0;
        hasContentOnCurrentPage = false;
      }
    }

    const activeGap = hasContentOnCurrentPage ? blockGapMm : 0;
    const activeRemaining = maxUsableHeight - (cursorY + activeGap);

    if (h > maxUsableHeight) {
      if (hasContentOnCurrentPage && cursorY > maxUsableHeight * 0.35) {
        currentPage += 1;
        cursorY = 0;
        hasContentOnCurrentPage = false;
      }
      const startY = hasContentOnCurrentPage ? cursorY + blockGapMm : 0;
      const firstPageRoom = Math.max(1, maxUsableHeight - startY);
      const extraPages = Math.ceil(Math.max(0, h - firstPageRoom) / maxUsableHeight);
      placements.push({
        pageIndex: currentPage,
        blockId: item.id,
        yMm: startY,
        heightMm: h,
        requiresSlice: true,
      });
      currentPage += extraPages;
      const tailHeight =
        extraPages === 0
          ? startY + h
          : h - firstPageRoom - (extraPages - 1) * maxUsableHeight;
      cursorY = Math.max(0, Math.min(maxUsableHeight, tailHeight));
      hasContentOnCurrentPage = cursorY > 0.5;
      continue;
    }

    if (avoidBlockSplits && hasContentOnCurrentPage && h > activeRemaining) {
      currentPage += 1;
      cursorY = 0;
      hasContentOnCurrentPage = false;
    }

    const finalY = hasContentOnCurrentPage ? cursorY + blockGapMm : 0;
    placements.push({
      pageIndex: currentPage,
      blockId: item.id,
      yMm: finalY,
      heightMm: h,
      requiresSlice: false,
    });
    cursorY = finalY + h;
    hasContentOnCurrentPage = true;
  }

  const maxPageIdx = placements.reduce((acc, p) => Math.max(acc, p.pageIndex), 0);
  return {
    pagesCount: placements.length === 0 ? 1 : maxPageIdx + 1,
    placements,
  };
}

export function getPrintableBoxMm(options: PdfExportOptions) {
  const format: PdfPaperFormat = options.format || 'a4';
  const orientation: PdfOrientation = options.orientation || 'portrait';
  const marginMm = PDF_MARGIN_MM[options.marginPreset || 'standard'];
  const includeHeaderFooter = options.includeHeaderFooter !== false;
  const dims = PDF_PAPER_DIMENSIONS_MM[format];
  const pageWidthMm = orientation === 'landscape' ? dims.height : dims.width;
  const pageHeightMm = orientation === 'landscape' ? dims.width : dims.height;
  const headerSpaceMm = includeHeaderFooter ? 7 : 0;
  const footerSpaceMm = includeHeaderFooter ? 7 : 0;
  const contentWidthMm = pageWidthMm - marginMm * 2;
  const contentTopMm = marginMm + headerSpaceMm;
  const contentHeightMm = pageHeightMm - marginMm * 2 - headerSpaceMm - footerSpaceMm;
  return {
    format,
    orientation,
    marginMm,
    includeHeaderFooter,
    pageWidthMm,
    pageHeightMm,
    contentWidthMm,
    contentTopMm,
    contentHeightMm,
  };
}

function sanitizePdfFilename(raw: string): string {
  const clean = (raw || 'jotting-document')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
  return `${clean || 'jotting-document'}.pdf`;
}

export function findActiveDocumentCanvas(): HTMLElement | null {
  return (
    (document.getElementById('main-document-workspace-canvas') as HTMLElement | null) ||
    (document.querySelector('.jotting-document-canvas') as HTMLElement | null) ||
    (document.querySelector('.formatted-content-root') as HTMLElement | null) ||
    (document.querySelector('main') as HTMLElement | null)
  );
}

// ============================================================================
// Pure Hex-Safe Print Document Renderer (Zero oklch / color-mix for 100% html2canvas reliability)
// ============================================================================

interface PrintPalette {
  pageBg: string;
  textPrimary: string;
  textHeading: string;
  textMuted: string;
  surfaceSoft: string;
  codeBg: string;
  codeText: string;
  border: string;
  accent: string;
  accentSoft: string;
  quoteBorder: string;
  markBg: string;
  markText: string;
}

function getPrintPalette(colorTheme: PdfColorTheme): PrintPalette {
  if (colorTheme === 'preserve-canvas') {
    return {
      pageBg: '#0a0b0f',
      textPrimary: '#e2e8f0',
      textHeading: '#ffffff',
      textMuted: '#94a3b8',
      surfaceSoft: '#131620',
      codeBg: '#161922',
      codeText: '#e5e7eb',
      border: '#272c3a',
      accent: '#818cf8',
      accentSoft: '#1e1b4b',
      quoteBorder: '#6366f1',
      markBg: '#78350f',
      markText: '#fef3c7',
    };
  }
  return {
    pageBg: '#ffffff',
    textPrimary: '#1e293b',
    textHeading: '#0f172a',
    textMuted: '#64748b',
    surfaceSoft: '#f8fafc',
    codeBg: '#f1f5f9',
    codeText: '#0f172a',
    border: '#e2e8f0',
    accent: '#4f46e5',
    accentSoft: '#eef2ff',
    quoteBorder: '#6366f1',
    markBg: '#fef08a',
    markText: '#713f12',
  };
}

function escapeHtml(text: string): string {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderLatexSafe(expr: string, displayMode: boolean, palette: PrintPalette): string {
  try {
    const html = katex.renderToString(expr.trim(), {
      displayMode,
      throwOnError: false,
      strict: false,
      trust: false,
      output: 'html',
    });
    if (displayMode) {
      return `<div style="margin:10px 0;padding:8px 12px;text-align:center;color:${palette.textHeading};overflow-x:auto;">${html}</div>`;
    }
    return `<span style="color:${palette.textHeading};">${html}</span>`;
  } catch {
    return `<code style="font-family:ui-monospace,SFMono-Regular,Menlo,monospace;background:${palette.codeBg};color:${palette.codeText};padding:1px 5px;border-radius:4px;">${escapeHtml(expr)}</code>`;
  }
}

function renderInlineMarkdownToHtml(raw: string, palette: PrintPalette): string {
  if (!raw) return '';
  const tokens: string[] = [];
  const stash = (html: string) => {
    const key = `@@PRINT_TOK_${tokens.length}@@`;
    tokens.push(html);
    return key;
  };

  let text = raw;

  // Strip hidden %%comments%%
  text = text.replace(/%%[\s\S]*?%%/g, '');

  // Inline code `...`
  text = text.replace(/`([^`\n]+)`/g, (_, code) =>
    stash(
      `<code style="font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:0.88em;background:${palette.codeBg};color:${palette.codeText};border:1px solid ${palette.border};padding:1px 5px;border-radius:4px;">${escapeHtml(code)}</code>`
    )
  );

  // Display math $$...$$
  text = text.replace(/\$\$([\s\S]+?)\$\$/g, (_, math) => stash(renderLatexSafe(math, true, palette)));

  // Inline math $...$
  text = text.replace(/(?<!\\)\$(?!\s)([^\$\n]+?)(?<!\s)\$/g, (_, math) =>
    stash(renderLatexSafe(math, false, palette))
  );

  // Escape remaining HTML safely
  text = escapeHtml(text);

  // Wikilinks [[Note]]
  text = text.replace(/\[\[([^\]]+)\]\]/g, (_, title) => {
    const label = String(title).split('|')[0].trim();
    return `<span style="display:inline-block;padding:0 6px;border-radius:5px;background:${palette.accentSoft};color:${palette.accent};font-weight:600;font-size:0.92em;">${label}</span>`;
  });

  // Markdown links [label](url)
  text = text.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+|mailto:[^\s)]+)\)/g, (_, label, url) => {
    return `<a href="${url}" style="color:${palette.accent};text-decoration:underline;text-underline-offset:2px;">${label}</a>`;
  });

  // Highlights ==text==
  text = text.replace(/==([^=\n]+)==/g, (_, inner) => {
    return `<mark style="background:${palette.markBg};color:${palette.markText};padding:0 4px;border-radius:3px;">${inner}</mark>`;
  });

  // Bold + Italic ***text***
  text = text.replace(/\*\*\*([^\n*]+)\*\*\*/g, '<strong><em>$1</em></strong>');
  // Bold **text**
  text = text.replace(/\*\*([^\n*]+)\*\*/g, `<strong style="color:${palette.textHeading};font-weight:700;">$1</strong>`);
  // Italic *text*
  text = text.replace(/(?<!\*)\*([^\n*]+)\*(?!\*)/g, '<em>$1</em>');
  // Strikethrough ~~text~~
  text = text.replace(/~~([^\n~]+)~~/g, '<del style="opacity:0.7;">$1</del>');

  // Restore stashed tokens
  return text.replace(/@@PRINT_TOK_(\d+)@@/g, (_, idx) => tokens[Number(idx)] || '');
}

function renderMarkdownTableToHtml(lines: string[], palette: PrintPalette): string {
  const rows = lines
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) =>
      l
        .replace(/^\|/, '')
        .replace(/\|$/, '')
        .split('|')
        .map((c) => c.trim())
    );
  if (rows.length < 2) return '';
  const header = rows[0];
  const bodyRows = rows.slice(2);
  const ths = header
    .map(
      (cell) =>
        `<th style="text-align:left;padding:7px 10px;font-weight:700;font-size:12px;color:${palette.textHeading};background:${palette.surfaceSoft};border-bottom:1px solid ${palette.border};">${renderInlineMarkdownToHtml(cell, palette)}</th>`
    )
    .join('');
  const trs = bodyRows
    .map((r) => {
      const tds = header
        .map(
          (_, i) =>
            `<td style="padding:7px 10px;font-size:12px;color:${palette.textPrimary};border-bottom:1px solid ${palette.border};vertical-align:top;">${renderInlineMarkdownToHtml(r[i] || '', palette)}</td>`
        )
        .join('');
      return `<tr>${tds}</tr>`;
    })
    .join('');
  return `<div style="margin:8px 0;border:1px solid ${palette.border};border-radius:8px;overflow:hidden;"><table style="width:100%;border-collapse:collapse;font-family:Inter,system-ui,-apple-system,sans-serif;"><thead><tr>${ths}</tr></thead><tbody>${trs}</tbody></table></div>`;
}

function renderRichParagraphToHtml(raw: string, palette: PrintPalette): string {
  if (!raw || !raw.trim()) return '';
  const cleaned = raw.replace(/\r\n/g, '\n');

  // Split out fenced code blocks first
  const parts = cleaned.split(/(```[\s\S]*?```)/g);
  const htmlChunks: string[] = [];

  for (const part of parts) {
    if (!part) continue;
    if (part.startsWith('```') && part.endsWith('```')) {
      const inner = part.slice(3, -3);
      const firstNl = inner.indexOf('\n');
      const lang = firstNl >= 0 ? inner.slice(0, firstNl).trim() : '';
      const codeBody = firstNl >= 0 ? inner.slice(firstNl + 1) : inner;
      const label = lang ? escapeHtml(lang.toUpperCase()) : 'PLAIN TEXT';
      htmlChunks.push(
        `<div style="margin:8px 0;border:1px solid ${palette.border};border-radius:10px;background:${palette.codeBg};overflow:hidden;">` +
          `<div style="padding:5px 12px;border-bottom:1px solid ${palette.border};font-size:10px;font-weight:700;letter-spacing:0.06em;color:${palette.textMuted};font-family:ui-monospace,SFMono-Regular,Menlo,monospace;">${label}</div>` +
          `<pre style="margin:0;padding:10px 12px;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:11.5px;line-height:1.5;color:${palette.codeText};white-space:pre-wrap;word-break:break-word;">${escapeHtml(codeBody.replace(/\n$/, ''))}</pre>` +
          `</div>`
      );
      continue;
    }

    const lines = part.split('\n');
    let i = 0;
    while (i < lines.length) {
      const line = lines[i];
      const trimmed = line.trim();
      if (!trimmed) {
        i += 1;
        continue;
      }

      // Markdown table
      if (
        trimmed.includes('|') &&
        i + 1 < lines.length &&
        /^\|?\s*[:\-]+[\s|:\-]+\|?$/.test(lines[i + 1].trim())
      ) {
        const tableLines: string[] = [lines[i], lines[i + 1]];
        i += 2;
        while (i < lines.length && lines[i].trim().includes('|')) {
          tableLines.push(lines[i]);
          i += 1;
        }
        htmlChunks.push(renderMarkdownTableToHtml(tableLines, palette));
        continue;
      }

      // Headings
      const hMatch = trimmed.match(/^(#{1,6})\s+(.+)$/);
      if (hMatch) {
        const level = hMatch[1].length;
        const sizes = [22, 18, 15.5, 14, 13, 12];
        const sz = sizes[Math.min(level - 1, 5)];
        htmlChunks.push(
          `<h${level} style="margin:10px 0 5px;font-size:${sz}px;line-height:1.3;font-weight:700;color:${palette.textHeading};">${renderInlineMarkdownToHtml(hMatch[2], palette)}</h${level}>`
        );
        i += 1;
        continue;
      }

      // Blockquote
      if (trimmed.startsWith('>')) {
        const qLines: string[] = [];
        while (i < lines.length && lines[i].trim().startsWith('>')) {
          qLines.push(lines[i].trim().replace(/^>\s?/, ''));
          i += 1;
        }
        htmlChunks.push(
          `<blockquote style="margin:8px 0;padding:8px 12px;border-left:3px solid ${palette.quoteBorder};background:${palette.surfaceSoft};color:${palette.textPrimary};font-style:italic;border-radius:0 6px 6px 0;">${qLines
            .map((ql) => renderInlineMarkdownToHtml(ql, palette))
            .join('<br/>')}</blockquote>`
        );
        continue;
      }

      // Unordered list
      if (/^[-*+•]\s+/.test(trimmed)) {
        const items: string[] = [];
        while (i < lines.length && /^[-*+•]\s+/.test(lines[i].trim())) {
          items.push(lines[i].trim().replace(/^[-*+•]\s+/, ''));
          i += 1;
        }
        htmlChunks.push(
          `<ul style="margin:6px 0 8px 18px;padding:0;list-style-type:disc;color:${palette.textPrimary};">${items
            .map((it) => `<li style="margin:3px 0;line-height:1.55;">${renderInlineMarkdownToHtml(it, palette)}</li>`)
            .join('')}</ul>`
        );
        continue;
      }

      // Ordered list
      if (/^\d+\.\s+/.test(trimmed)) {
        const items: string[] = [];
        while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
          items.push(lines[i].trim().replace(/^\d+\.\s+/, ''));
          i += 1;
        }
        htmlChunks.push(
          `<ol style="margin:6px 0 8px 20px;padding:0;list-style-type:decimal;color:${palette.textPrimary};">${items
            .map((it) => `<li style="margin:3px 0;line-height:1.55;">${renderInlineMarkdownToHtml(it, palette)}</li>`)
            .join('')}</ol>`
        );
        continue;
      }

      // Horizontal rule
      if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
        htmlChunks.push(`<hr style="border:none;border-top:1px solid ${palette.border};margin:12px 0;" />`);
        i += 1;
        continue;
      }

      // Regular paragraph lines
      const pLines: string[] = [];
      while (
        i < lines.length &&
        lines[i].trim() &&
        !/^(#{1,6}\s|[-*+•]\s|\d+\.\s|>|(-{3,}|\*{3,}|_{3,})$)/.test(lines[i].trim())
      ) {
        pLines.push(lines[i]);
        i += 1;
      }
      htmlChunks.push(
        `<p style="margin:0 0 7px;font-size:13px;line-height:1.62;color:${palette.textPrimary};word-break:break-word;">${pLines
          .map((pl) => renderInlineMarkdownToHtml(pl, palette))
          .join('<br/>')}</p>`
      );
    }
  }

  return htmlChunks.join('');
}

function estimateBlockHeightMm(block: ContentBlock, contentWidthMm: number): number {
  const charsPerLine = Math.max(42, Math.round(contentWidthMm * 0.56));
  const raw = block.content || '';
  const lineCount = raw
    .split('\n')
    .reduce((acc, l) => acc + Math.max(1, Math.ceil(l.length / charsPerLine)), 0);

  switch (String(block.type)) {
    case 'pagebreak':
      return 0;
    case 'divider':
      return 7;
    case 'heading':
      return Math.max(11, lineCount * 7.5 + 4);
    case 'code':
      return Math.max(18, Math.min(180, lineCount * 4.9 + 14));
    case 'latex':
      return 18;
    case 'image':
    case 'diagram':
      return 64;
    case 'table': {
      const rows = Math.max(2, raw.split('\n').filter((r) => r.includes('|')).length);
      return Math.min(160, rows * 8.5 + 10);
    }
    default:
      return Math.max(8, Math.min(200, lineCount * 5.2 + 4));
  }
}

function renderSingleBlockToPrintSection(
  block: ContentBlock,
  palette: PrintPalette,
  contentWidthMm: number
): PrintPreviewSection | null {
  const blockType = String(block.type || 'paragraph');

  if (blockType === 'pagebreak') {
    return {
      id: block.id,
      html: '',
      isPageBreak: true,
      isHeading: false,
      estimatedHeightMm: 0,
    };
  }

  if (blockType === 'divider') {
    return {
      id: block.id,
      html: `<hr style="border:none;border-top:1px solid ${palette.border};margin:10px 0;" />`,
      isPageBreak: false,
      isHeading: false,
      estimatedHeightMm: 7,
    };
  }

  if (blockType === 'heading') {
    const level = Number((block as any).level || (block as any).headingLevel) || 2;
    const sizePx = level === 1 ? 23 : level === 2 ? 19 : 16;
    const html = `<h${level} style="margin:8px 0 4px;font-size:${sizePx}px;line-height:1.28;font-weight:700;color:${palette.textHeading};font-family:Inter,system-ui,-apple-system,sans-serif;">${renderInlineMarkdownToHtml(block.content || 'Untitled Section', palette)}</h${level}>`;
    return {
      id: block.id,
      html,
      isPageBreak: false,
      isHeading: true,
      estimatedHeightMm: estimateBlockHeightMm(block, contentWidthMm),
    };
  }

  if (blockType === 'code') {
    const langLabel = block.language && block.language !== 'text' ? String(block.language).toUpperCase() : 'PLAIN TEXT';
    const html =
      `<div style="margin:6px 0;border:1px solid ${palette.border};border-radius:10px;background:${palette.codeBg};overflow:hidden;">` +
      `<div style="padding:5px 12px;border-bottom:1px solid ${palette.border};font-size:10px;font-weight:700;letter-spacing:0.06em;color:${palette.textMuted};font-family:ui-monospace,SFMono-Regular,Menlo,monospace;">${escapeHtml(langLabel)}</div>` +
      `<pre style="margin:0;padding:10px 12px;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:11.5px;line-height:1.5;color:${palette.codeText};white-space:pre-wrap;word-break:break-word;">${escapeHtml(block.content || '')}</pre>` +
      `</div>`;
    return {
      id: block.id,
      html,
      isPageBreak: false,
      isHeading: false,
      estimatedHeightMm: estimateBlockHeightMm(block, contentWidthMm),
    };
  }

  if (blockType === 'latex') {
    const html =
      `<div style="margin:6px 0;padding:10px 14px;border:1px solid ${palette.border};border-radius:10px;background:${palette.surfaceSoft};text-align:center;">` +
      renderLatexSafe(block.content || 'E = mc^2', true, palette) +
      `</div>`;
    return {
      id: block.id,
      html,
      isPageBreak: false,
      isHeading: false,
      estimatedHeightMm: 18,
    };
  }

  if (blockType === 'image') {
    if (!block.imageUrl) return null;
    const captionHtml = block.caption
      ? `<figcaption style="margin-top:6px;font-size:11px;color:${palette.textMuted};text-align:center;font-style:italic;">${escapeHtml(block.caption)}</figcaption>`
      : '';
    const html =
      `<figure style="margin:8px 0;text-align:center;">` +
      `<img src="${escapeHtml(block.imageUrl)}" alt="${escapeHtml(block.caption || 'Document Image')}" style="max-width:100%;max-height:360px;object-fit:contain;border-radius:10px;border:1px solid ${palette.border};display:inline-block;" />` +
      captionHtml +
      `</figure>`;
    return {
      id: block.id,
      html,
      isPageBreak: false,
      isHeading: false,
      estimatedHeightMm: 64,
    };
  }

  if (blockType === 'table') {
    const tableLines = (block.content || '').split('\n').filter((l) => l.trim());
    const tableHtml = renderMarkdownTableToHtml(tableLines, palette);
    return {
      id: block.id,
      html:
        tableHtml ||
        `<pre style="margin:6px 0;font-size:12px;color:${palette.textPrimary};white-space:pre-wrap;">${escapeHtml(block.content || '')}</pre>`,
      isPageBreak: false,
      isHeading: false,
      estimatedHeightMm: estimateBlockHeightMm(block, contentWidthMm),
    };
  }

  if (blockType === 'callout' || blockType === 'quote') {
    const html = `<blockquote style="margin:6px 0;padding:10px 14px;border-left:3.5px solid ${palette.quoteBorder};background:${palette.surfaceSoft};border-radius:0 8px 8px 0;color:${palette.textPrimary};font-size:13px;line-height:1.58;">${renderRichParagraphToHtml(block.content || '', palette)}</blockquote>`;
    return {
      id: block.id,
      html,
      isPageBreak: false,
      isHeading: false,
      estimatedHeightMm: estimateBlockHeightMm(block, contentWidthMm),
    };
  }

  if (blockType === 'checklist' || blockType === 'todo') {
    const checked = Boolean((block as any).checked);
    const boxGlyph = checked ? '☑' : '☐';
    const textStyle = checked
      ? `text-decoration:line-through;color:${palette.textMuted};`
      : `color:${palette.textPrimary};`;
    const html = `<div style="display:flex;align-items:flex-start;gap:8px;margin:4px 0;font-size:13px;line-height:1.55;"><span style="color:${palette.accent};font-size:14px;line-height:1.3;">${boxGlyph}</span><span style="${textStyle}">${renderInlineMarkdownToHtml(block.content || '', palette)}</span></div>`;
    return {
      id: block.id,
      html,
      isPageBreak: false,
      isHeading: false,
      estimatedHeightMm: estimateBlockHeightMm(block, contentWidthMm),
    };
  }

  // Default: paragraph / rich markdown / question / etc.
  const body = block.content || (block as any).question || '';
  if (!body.trim()) return null;

  const rendered = renderRichParagraphToHtml(body, palette);
  if (!rendered) return null;

  return {
    id: block.id,
    html: `<div style="font-family:Inter,system-ui,-apple-system,sans-serif;">${rendered}</div>`,
    isPageBreak: false,
    isHeading: false,
    estimatedHeightMm: estimateBlockHeightMm(block, contentWidthMm),
  };
}

/**
 * Builds clean, hex-only semantic print sections from a JotDocument for both
 * Live Print Preview and guaranteed-working direct PDF export.
 */
export function buildPrintDocumentSections(
  doc: JotDocument | null | undefined,
  options: PdfExportOptions = {}
): PrintPreviewSection[] {
  const colorTheme: PdfColorTheme = options.colorTheme || 'print-light';
  const palette = getPrintPalette(colorTheme);
  const box = getPrintableBoxMm(options);
  const title = options.documentTitle || doc?.title || 'Untitled Document';
  const sections: PrintPreviewSection[] = [];

  // Title header section
  const tagsHtml =
    doc?.tags && doc.tags.length > 0
      ? `<div style="margin-top:6px;display:flex;flex-wrap:wrap;gap:5px;">${doc.tags
          .map(
            (t) =>
              `<span style="font-size:10px;font-weight:600;padding:2px 7px;border-radius:999px;background:${palette.accentSoft};color:${palette.accent};">#${escapeHtml(t)}</span>`
          )
          .join('')}</div>`
      : '';

  const subtitleMeta = `${doc?.blocks?.filter((b) => b.type !== 'pagebreak').length ?? 0} blocks · ${new Date().toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  })}`;

  sections.push({
    id: '__doc_title__',
    html:
      `<div style="padding-bottom:10px;margin-bottom:6px;border-bottom:1.5px solid ${palette.border};font-family:Inter,system-ui,-apple-system,sans-serif;">` +
      `<h1 style="margin:0;font-size:26px;line-height:1.2;font-weight:800;letter-spacing:-0.02em;color:${palette.textHeading};">${escapeHtml(title)}</h1>` +
      `<div style="margin-top:4px;font-size:11px;color:${palette.textMuted};">${escapeHtml(subtitleMeta)}</div>` +
      tagsHtml +
      `</div>`,
    isPageBreak: false,
    isHeading: true,
    estimatedHeightMm: 22,
  });

  const blocks = doc?.blocks || [];
  for (const block of blocks) {
    const sec = renderSingleBlockToPrintSection(block, palette, box.contentWidthMm);
    if (sec) sections.push(sec);
  }

  if (sections.length === 1) {
    sections.push({
      id: '__empty_hint__',
      html: `<p style="font-size:13px;color:${palette.textMuted};font-style:italic;margin:8px 0;">This canvas has no written blocks yet.</p>`,
      isPageBreak: false,
      isHeading: false,
      estimatedHeightMm: 10,
    });
  }

  return sections;
}

/**
 * Computes paginated sheet previews for the interactive Print Preview modal.
 */
export function buildPaginatedPrintPreview(
  doc: JotDocument | null | undefined,
  options: PdfExportOptions = {}
): {
  pages: PrintPreviewPage[];
  box: ReturnType<typeof getPrintableBoxMm>;
  palette: PrintPalette;
} {
  const colorTheme: PdfColorTheme = options.colorTheme || 'print-light';
  const palette = getPrintPalette(colorTheme);
  const box = getPrintableBoxMm(options);
  const sections = buildPrintDocumentSections(doc, options);

  const layout = computeSmartPageLayout(
    sections.map((s) => ({
      id: s.id,
      heightMm: s.estimatedHeightMm,
      isPageBreak: s.isPageBreak,
      isHeading: s.isHeading,
    })),
    box.contentHeightMm,
    {
      respectPageBreaks: options.respectPageBreaks !== false,
      avoidBlockSplits: options.avoidBlockSplits !== false,
      blockGapMm: 3.2,
    }
  );

  const byId = new Map(sections.map((s) => [s.id, s]));
  const pageBuckets: PrintPreviewSection[][] = Array.from(
    { length: Math.max(1, layout.pagesCount) },
    () => []
  );

  for (const placement of layout.placements) {
    const sec = byId.get(placement.blockId);
    if (sec && pageBuckets[placement.pageIndex]) {
      pageBuckets[placement.pageIndex].push(sec);
    }
  }

  const pages: PrintPreviewPage[] = pageBuckets.map((pageSections, idx) => ({
    pageNumber: idx + 1,
    sections: pageSections,
  }));

  return { pages, box, palette };
}

/**
 * Builds a complete, standalone print-ready HTML document with pure hex/rgb styling
 * (zero Tailwind oklch) suitable for both isolated iframe vector printing and offscreen rendering.
 */
export function buildStandalonePrintHtml(
  doc: JotDocument | null | undefined,
  options: PdfExportOptions = {}
): string {
  const colorTheme: PdfColorTheme = options.colorTheme || 'print-light';
  const palette = getPrintPalette(colorTheme);
  const box = getPrintableBoxMm(options);
  const title = options.documentTitle || doc?.title || 'Untitled Document';
  const sections = buildPrintDocumentSections(doc, options);
  const respectPageBreaks = options.respectPageBreaks !== false;
  const avoidBlockSplits = options.avoidBlockSplits !== false;

  // Grab KaTeX stylesheet links if already loaded in parent document
  const katexCssLinks = Array.from(document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]'))
    .map((l) => l.href)
    .filter((href) => /katex|fonts\.googleapis/i.test(href))
    .map((href) => `<link rel="stylesheet" href="${escapeHtml(href)}" />`)
    .join('\n');

  const bodyHtml = sections
    .map((sec) => {
      if (sec.isPageBreak) {
        return respectPageBreaks
          ? `<div style="page-break-after:always;break-after:page;height:0;"></div>`
          : '';
      }
      const breakStyle = avoidBlockSplits
        ? sec.isHeading
          ? 'break-after:avoid;page-break-after:avoid;'
          : 'break-inside:avoid;page-break-inside:avoid;'
        : '';
      return `<section data-print-section="${escapeHtml(sec.id)}" data-print-heading="${sec.isHeading ? 'true' : 'false'}" style="${breakStyle}margin-bottom:8px;">${sec.html}</section>`;
    })
    .join('\n');

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(title)}</title>
  ${katexCssLinks}
  <style>
    @page {
      size: ${box.format} ${box.orientation};
      margin: ${box.marginMm}mm;
    }
    * { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 0;
      background: ${palette.pageBg};
      color: ${palette.textPrimary};
      font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .print-sheet-body {
      width: 100%;
      padding: 0;
      margin: 0;
    }
    .katex, .katex * { color: ${palette.textHeading} !important; border-color: ${palette.textHeading} !important; }
    img { max-width: 100%; height: auto; }
  </style>
</head>
<body>
  <div class="print-sheet-body">
    ${bodyHtml}
  </div>
</body>
</html>`;
}

// ============================================================================
// Direct PDF Generation via Isolated Same-Origin Iframe (Completely immune to Tailwind v4 oklch!)
// ============================================================================

function drawPageChrome(
  pdf: jsPDF,
  pageNumber: number,
  totalPages: number,
  documentTitle: string,
  box: ReturnType<typeof getPrintableBoxMm>,
  colorTheme: PdfColorTheme
) {
  const isLight = colorTheme === 'print-light';
  const mutedRgb: [number, number, number] = isLight ? [100, 116, 139] : [148, 163, 184];
  const ruleRgb: [number, number, number] = isLight ? [226, 232, 240] : [38, 38, 46];

  if (!box.includeHeaderFooter) return;

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(8);
  pdf.setTextColor(mutedRgb[0], mutedRgb[1], mutedRgb[2]);

  const truncatedTitle =
    documentTitle.length > 72 ? `${documentTitle.slice(0, 69)}...` : documentTitle;
  pdf.text(truncatedTitle, box.marginMm, box.marginMm + 3);
  pdf.setDrawColor(ruleRgb[0], ruleRgb[1], ruleRgb[2]);
  pdf.setLineWidth(0.2);
  pdf.line(
    box.marginMm,
    box.marginMm + 5,
    box.pageWidthMm - box.marginMm,
    box.marginMm + 5
  );

  const footerRuleY = box.pageHeightMm - box.marginMm - 5;
  const footerTextY = box.pageHeightMm - box.marginMm - 1.5;
  pdf.line(box.marginMm, footerRuleY, box.pageWidthMm - box.marginMm, footerRuleY);
  const dateStr = new Date().toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
  pdf.text(`Exported ${dateStr}`, box.marginMm, footerTextY);
  pdf.text(
    `Page ${pageNumber} of ${totalPages}`,
    box.pageWidthMm - box.marginMm,
    footerTextY,
    { align: 'right' }
  );
}

function addSlicedCanvasToPdf(
  pdf: jsPDF,
  sourceCanvas: HTMLCanvasElement,
  startPageIndex: number,
  startYMm: number,
  box: ReturnType<typeof getPrintableBoxMm>,
  quality: number
) {
  const pxPerMm = sourceCanvas.width / box.contentWidthMm;
  let remainingPx = sourceCanvas.height;
  let offsetPx = 0;
  let pageIdx = startPageIndex;
  let currentTopMm = box.contentTopMm + startYMm;

  while (remainingPx > 1) {
    while (pdf.getNumberOfPages() <= pageIdx) {
      pdf.addPage();
    }
    pdf.setPage(pageIdx + 1);

    const availableHeightMm = Math.max(
      10,
      box.contentTopMm + box.contentHeightMm - currentTopMm
    );
    const sliceHeightPx = Math.min(remainingPx, Math.floor(availableHeightMm * pxPerMm));
    if (sliceHeightPx <= 0) break;

    const sliceCanvas = document.createElement('canvas');
    sliceCanvas.width = sourceCanvas.width;
    sliceCanvas.height = sliceHeightPx;
    const ctx = sliceCanvas.getContext('2d');
    if (ctx) {
      ctx.drawImage(
        sourceCanvas,
        0,
        offsetPx,
        sourceCanvas.width,
        sliceHeightPx,
        0,
        0,
        sourceCanvas.width,
        sliceHeightPx
      );
      const sliceDataUrl = sliceCanvas.toDataURL('image/png', quality);
      const sliceHeightMm = sliceHeightPx / pxPerMm;
      pdf.addImage(
        sliceDataUrl,
        'PNG',
        box.marginMm,
        currentTopMm,
        box.contentWidthMm,
        sliceHeightMm,
        undefined,
        'FAST'
      );
    }

    offsetPx += sliceHeightPx;
    remainingPx -= sliceHeightPx;
    pageIdx += 1;
    currentTopMm = box.contentTopMm;
  }
}

/**
 * Fallback helper that turns a live DOM element into a synthetic JotDocument-like
 * text structure when `options.document` is not passed directly.
 */
function synthesizeDocumentFromDom(targetEl: HTMLElement | null, title: string): JotDocument {
  const blocks: ContentBlock[] = [];
  if (targetEl) {
    const rawBlocks = Array.from(
      targetEl.querySelectorAll<HTMLElement>('[data-pdf-block="true"]')
    );
    if (rawBlocks.length > 0) {
      rawBlocks.forEach((el, idx) => {
        const bType = el.getAttribute('data-pdf-block-type') || 'paragraph';
        if (bType === 'pagebreak') {
          blocks.push({ id: `dom_pb_${idx}`, type: 'pagebreak', content: '' });
          return;
        }
        const img = el.querySelector('img');
        if (bType === 'image' && img?.src) {
          blocks.push({
            id: `dom_img_${idx}`,
            type: 'image',
            content: '',
            imageUrl: img.src,
            caption: img.alt || '',
          });
          return;
        }
        const text = (el.innerText || el.textContent || '').trim();
        if (!text) return;
        blocks.push({
          id: `dom_blk_${idx}`,
          type: bType === 'heading' ? 'heading' : bType === 'code' ? 'code' : 'paragraph',
          content: text,
        });
      });
    } else {
      const text = (targetEl.innerText || targetEl.textContent || '').trim();
      if (text) {
        blocks.push({ id: 'dom_body', type: 'paragraph', content: text });
      }
    }
  }
  return {
    id: 'canvas-export',
    title,
    blocks,
    tags: [],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  } as JotDocument;
}

/**
 * Exports the active document canvas to a crisp, multi-page `.pdf` file.
 * Renders inside an isolated same-origin iframe using pure hex/rgb styles so
 * Tailwind v4 `oklch()` / `color-mix()` stylesheets NEVER crash `html2canvas`.
 */
export async function exportCanvasToPdf(
  elementOrId: HTMLElement | string | null,
  options: PdfExportOptions = {}
): Promise<{ success: boolean; pagesCount: number; filename: string; usedPrintFallback?: boolean }> {
  const documentTitle = options.documentTitle || options.document?.title || 'Untitled Document';
  const filename = sanitizePdfFilename(options.filename || documentTitle);
  const colorTheme: PdfColorTheme = options.colorTheme || 'print-light';
  const quality = options.quality ?? 0.95;
  const scale = options.scale ?? 2;
  const respectPageBreaks = options.respectPageBreaks !== false;
  const avoidBlockSplits = options.avoidBlockSplits !== false;
  const box = getPrintableBoxMm(options);

  const targetEl =
    typeof elementOrId === 'string'
      ? document.getElementById(elementOrId) ||
        (document.querySelector(elementOrId) as HTMLElement | null)
      : elementOrId || findActiveDocumentCanvas();

  const sourceDoc: JotDocument =
    options.document || synthesizeDocumentFromDom(targetEl, documentTitle);

  const sections = buildPrintDocumentSections(sourceDoc, {
    ...options,
    documentTitle,
    colorTheme,
  });

  const palette = getPrintPalette(colorTheme);
  const stageWidthPx = Math.max(740, Math.round(box.contentWidthMm * 4.2));

  // Create isolated hidden iframe so Tailwind v4 oklch() stylesheets are completely absent
  const iframe = document.createElement('iframe');
  iframe.setAttribute('aria-hidden', 'true');
  iframe.style.position = 'fixed';
  iframe.style.left = '-99999px';
  iframe.style.top = '0';
  iframe.style.width = `${stageWidthPx + 40}px`;
  iframe.style.height = '1200px';
  iframe.style.border = '0';
  iframe.style.opacity = '0';
  iframe.style.pointerEvents = 'none';
  document.body.appendChild(iframe);

  try {
    const iframeDoc = iframe.contentDocument;
    if (!iframeDoc) {
      throw new Error('Could not initialize isolated PDF render frame.');
    }

    const katexCssLinks = Array.from(
      document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]')
    )
      .map((l) => l.href)
      .filter((href) => /katex/i.test(href))
      .map((href) => `<link rel="stylesheet" href="${escapeHtml(href)}" />`)
      .join('\n');

    const sectionMarkup = sections
      .map((sec) => {
        if (sec.isPageBreak) {
          return `<div data-iso-sec="${escapeHtml(sec.id)}" data-iso-pb="true"></div>`;
        }
        return `<div data-iso-sec="${escapeHtml(sec.id)}" data-iso-heading="${sec.isHeading ? 'true' : 'false'}" style="width:${stageWidthPx}px;padding:4px 6px;background:${palette.pageBg};">${sec.html}</div>`;
      })
      .join('\n');

    iframeDoc.open();
    iframeDoc.write(`<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  ${katexCssLinks}
  <style>
    * { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 12px;
      background: ${palette.pageBg};
      color: ${palette.textPrimary};
      font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    }
    .katex, .katex * { color: ${palette.textHeading} !important; border-color: ${palette.textHeading} !important; }
  </style>
</head>
<body>${sectionMarkup}</body>
</html>`);
    iframeDoc.close();

    // Wait for images & fonts inside the isolated frame to settle
    await new Promise((resolve) => setTimeout(resolve, 180));
    const imgs = Array.from(iframeDoc.querySelectorAll('img'));
    await Promise.all(
      imgs.map(
        (img) =>
          new Promise<void>((resolve) => {
            if (img.complete) return resolve();
            img.onload = () => resolve();
            img.onerror = () => resolve();
            setTimeout(resolve, 2500);
          })
      )
    );

    const capturedBlocks: Array<{
      metric: PdfBlockMetric;
      canvas?: HTMLCanvasElement;
    }> = [];

    const domNodes = Array.from(iframeDoc.querySelectorAll<HTMLElement>('[data-iso-sec]'));
    const renderableCount = domNodes.filter((n) => n.getAttribute('data-iso-pb') !== 'true').length;
    let renderedIdx = 0;

    for (const node of domNodes) {
      const id = node.getAttribute('data-iso-sec') || `sec_${renderedIdx}`;
      const isPageBreak = node.getAttribute('data-iso-pb') === 'true';
      const isHeading = node.getAttribute('data-iso-heading') === 'true';

      if (isPageBreak) {
        capturedBlocks.push({
          metric: { id, heightMm: 0, isPageBreak: true },
        });
        continue;
      }

      if (node.offsetHeight < 2) continue;

      renderedIdx += 1;
      options.onProgress?.({
        current: renderedIdx,
        total: Math.max(1, renderableCount),
        stage: `Rendering section ${renderedIdx} of ${Math.max(1, renderableCount)}...`,
      });

      const sectionCanvas = await html2canvas(node, {
        scale,
        useCORS: true,
        allowTaint: true,
        backgroundColor: palette.pageBg,
        logging: false,
        width: stageWidthPx,
        windowWidth: stageWidthPx + 40,
      });

      const heightMm =
        sectionCanvas.width > 0
          ? (sectionCanvas.height * box.contentWidthMm) / sectionCanvas.width
          : 0;

      if (heightMm > 0.4) {
        capturedBlocks.push({
          metric: { id, heightMm, isHeading },
          canvas: sectionCanvas,
        });
      }
    }

    if (capturedBlocks.length === 0) {
      throw new Error('No printable content was found in the active canvas.');
    }

    options.onProgress?.({
      current: renderableCount,
      total: Math.max(1, renderableCount),
      stage: 'Paginating and assembling PDF file...',
    });

    const layout = computeSmartPageLayout(
      capturedBlocks.map((b) => b.metric),
      box.contentHeightMm,
      { respectPageBreaks, avoidBlockSplits, blockGapMm: 2.8 }
    );

    const pdf = new jsPDF({
      orientation: box.orientation,
      unit: 'mm',
      format: box.format,
      compress: true,
    });

    for (let p = 1; p < layout.pagesCount; p++) {
      pdf.addPage();
    }

    if (colorTheme === 'preserve-canvas') {
      for (let p = 1; p <= layout.pagesCount; p++) {
        pdf.setPage(p);
        pdf.setFillColor(10, 11, 15);
        pdf.rect(0, 0, box.pageWidthMm, box.pageHeightMm, 'F');
      }
    }

    const canvasById = new Map<string, HTMLCanvasElement>();
    capturedBlocks.forEach((b) => {
      if (b.canvas) canvasById.set(b.metric.id, b.canvas);
    });

    for (const placement of layout.placements) {
      const secCanvas = canvasById.get(placement.blockId);
      if (!secCanvas) continue;

      if (placement.requiresSlice) {
        addSlicedCanvasToPdf(pdf, secCanvas, placement.pageIndex, placement.yMm, box, quality);
      } else {
        while (pdf.getNumberOfPages() <= placement.pageIndex) {
          pdf.addPage();
        }
        pdf.setPage(placement.pageIndex + 1);
        const imgData = secCanvas.toDataURL('image/png', quality);
        pdf.addImage(
          imgData,
          'PNG',
          box.marginMm,
          box.contentTopMm + placement.yMm,
          box.contentWidthMm,
          placement.heightMm,
          undefined,
          'FAST'
        );
      }
    }

    const finalTotalPages = pdf.getNumberOfPages();
    for (let p = 1; p <= finalTotalPages; p++) {
      pdf.setPage(p);
      drawPageChrome(pdf, p, finalTotalPages, documentTitle, box, colorTheme);
    }

    pdf.save(filename);
    return { success: true, pagesCount: finalTotalPages, filename };
  } catch (err) {
    console.warn('Direct PDF generation failed; falling back to isolated vector print:', err);
    openPrintOptimizedPdfDialog(documentTitle, { ...options, document: sourceDoc });
    return { success: false, pagesCount: 1, filename, usedPrintFallback: true };
  } finally {
    iframe.remove();
  }
}

/**
 * Triggers a clean, vector-crisp native Print / Save as PDF dialog using an isolated
 * hidden iframe so ONLY the formatted document prints (never the app sidebars/toolbars).
 */
export function openPrintOptimizedPdfDialog(
  documentTitle: string = 'Untitled Document',
  options: PdfExportOptions = {}
): void {
  const sourceDoc =
    options.document || synthesizeDocumentFromDom(findActiveDocumentCanvas(), documentTitle);
  const html = buildStandalonePrintHtml(sourceDoc, {
    ...options,
    documentTitle,
  });

  const iframe = document.createElement('iframe');
  iframe.setAttribute('aria-hidden', 'true');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  document.body.appendChild(iframe);

  const iframeDoc = iframe.contentDocument;
  const iframeWin = iframe.contentWindow;
  if (!iframeDoc || !iframeWin) {
    iframe.remove();
    window.print();
    return;
  }

  iframeDoc.open();
  iframeDoc.write(html);
  iframeDoc.close();

  const cleanup = () => {
    setTimeout(() => {
      iframe.remove();
    }, 500);
  };

  setTimeout(() => {
    try {
      iframeWin.focus();
      iframeWin.onafterprint = cleanup;
      iframeWin.print();
    } catch {
      window.print();
    }
    setTimeout(cleanup, 10000);
  }, 220);
}

/**
 * Backwards-compatible helper: exports the specified element as a print-optimized PDF.
 */
export async function saveElementAsPdf(
  elementOrId: HTMLElement | string,
  options: PdfExportOptions = {}
): Promise<boolean> {
  const result = await exportCanvasToPdf(elementOrId, options);
  return result.success;
}

/**
 * Backwards-compatible helper: exports the active document canvas with print-optimized page breaks.
 */
export async function saveCurrentDocumentPagesAsPdf(
  documentTitle: string = 'Untitled Document',
  options: PdfExportOptions = {}
): Promise<boolean> {
  const result = await exportCanvasToPdf(findActiveDocumentCanvas(), {
    ...options,
    documentTitle,
    filename: options.filename || sanitizePdfFilename(documentTitle),
  });
  return result.success;
}
