import React from 'react';
import { ContentBlock, JotDocument } from '../types';

/**
 * Strips inline formatting wrappers (bold, italic, highlight, HTML tags) when generating
 * plain raw readable text while preserving readable math/code content.
 */
export function stripMarkdownFormattingForRawText(raw: string): string {
  if (!raw) return '';
  let out = raw;

  // Remove %%hidden comments%%
  out = out.replace(/%%[\s\S]*?%%/g, '');
  // Convert <cite ...>Text</cite> to Text
  out = out.replace(/<cite[^>]*>([\s\S]*?)<\/cite>/gi, '$1');
  // Strip remaining simple HTML tags
  out = out.replace(/<br\s*\/?>/gi, '\n');
  out = out.replace(/<\/?(?:span|mark|u|b|strong|i|em|font|sup|sub|ins|del)[^>]*>/gi, '');
  // Convert ==highlight== to highlight
  out = out.replace(/==([^\n=]+)==/g, '$1');
  // Convert [[wikilink|alias]] or [[wikilink]] -> alias / wikilink
  out = out.replace(/!?\[\[([^|\]]+)\|([^\]]+)\]\]/g, '$2');
  out = out.replace(/!?\[\[([^\]]+)\]\]/g, '$1');
  // Convert [label](url) -> label (url)
  out = out.replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1 ($2)');

  return out;
}

export function extractCleanRawBlockText(block: ContentBlock): string {
  if (!block) return '';

  switch (block.type) {
    case 'pagebreak':
      return '---';
    case 'banner': {
      const lines: string[] = [];
      if (block.bannerTitle) lines.push(block.bannerTitle.trim());
      const desc = block.useCustomSummary && block.customSummary ? block.customSummary : block.content;
      if (desc?.trim()) lines.push(desc.trim());
      return lines.join('\n');
    }
    case 'heading': {
      return stripMarkdownFormattingForRawText(block.content || '').trim();
    }
    case 'code': {
      return (block.content || '').trimEnd();
    }
    case 'latex': {
      const math = (block.content || '').trim();
      return math ? `$$${math}$$` : '';
    }
    case 'todo': {
      const check = block.checked ? '[x]' : '[ ]';
      return `${check} ${stripMarkdownFormattingForRawText(block.content || '').trim()}`;
    }
    case 'quote': {
      const body = stripMarkdownFormattingForRawText(block.content || '').trim();
      const author = block.quoteAuthor?.trim() ? `\n— ${block.quoteAuthor.trim()}` : '';
      return body ? `${body}${author}` : '';
    }
    case 'question': {
      if (Array.isArray(block.questionItems) && block.questionItems.length > 0) {
        return block.questionItems
          .map((q) => {
            const parts = [q.question];
            if (q.answer?.trim()) parts.push(stripMarkdownFormattingForRawText(q.answer));
            return parts.filter(Boolean).join('\n');
          })
          .join('\n\n');
      }
      return stripMarkdownFormattingForRawText(block.content || '').trim();
    }
    case 'interactive': {
      return (block.interactiveTitle || block.content || '').trim();
    }
    case 'callout': {
      const label = (block.calloutType || 'Note').toUpperCase();
      const body = stripMarkdownFormattingForRawText(block.content || '').trim();
      return body ? `[${label}] ${body}` : '';
    }
    case 'table': {
      if (Array.isArray(block.tableData) && block.tableData.length > 0) {
        return block.tableData.map((row) => row.join('\t')).join('\n');
      }
      return (block.content || '').trim();
    }
    case 'image': {
      return block.caption ? `[Image: ${block.caption}]` : '';
    }
    default: {
      return stripMarkdownFormattingForRawText(block.content || '').trim();
    }
  }
}

/**
 * Generates clean, well-spaced plain raw text for an entire document.
 */
export function extractCleanRawDocumentText(doc: JotDocument): string {
  if (!doc) return '';
  const parts: string[] = [];
  if (doc.title?.trim()) {
    parts.push(doc.title.trim());
  }
  for (const block of doc.blocks || []) {
    const text = extractCleanRawBlockText(block);
    if (text) {
      parts.push(text);
    }
  }
  return parts.join('\n\n');
}

/**
 * Extracts clean raw text from the active browser selection inside a Reading Mode container.
 * Recovers original raw LaTeX (`data-raw-latex`) instead of garbled duplicated KaTeX DOM nodes
 * (katex-mathml + katex-html), strips hidden action tooltips, and returns clean plain text.
 */
export function extractCleanSelectionRawText(rootEl?: HTMLElement | null): string | null {
  if (typeof window === 'undefined') return null;
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0 || sel.isCollapsed) return null;

  const range = sel.getRangeAt(0);
  if (rootEl && !rootEl.contains(range.commonAncestorContainer)) {
    return null;
  }

  // If the entire selection sits inside a single [data-raw-latex] node, return that raw LaTeX directly
  const startEl =
    range.startContainer.nodeType === Node.ELEMENT_NODE
      ? (range.startContainer as HTMLElement)
      : range.startContainer.parentElement;
  const singleLatexHost = startEl?.closest?.('[data-raw-latex]') as HTMLElement | null;
  const endEl =
    range.endContainer.nodeType === Node.ELEMENT_NODE
      ? (range.endContainer as HTMLElement)
      : range.endContainer.parentElement;
  const endLatexHost = endEl?.closest?.('[data-raw-latex]') as HTMLElement | null;

  if (singleLatexHost && endLatexHost && singleLatexHost === endLatexHost) {
    return singleLatexHost.getAttribute('data-raw-latex') || sel.toString();
  }

  const fragment = range.cloneContents();
  const sandbox = window.document.createElement('div');
  sandbox.appendChild(fragment);

  // Replace any KaTeX / LatexObject fragments with their exact clean raw LaTeX source
  sandbox.querySelectorAll('[data-raw-latex]').forEach((el) => {
    const rawLatex = el.getAttribute('data-raw-latex') || '';
    const txt = window.document.createTextNode(rawLatex);
    el.parentNode?.replaceChild(txt, el);
  });

  // Fallback for raw KaTeX wrappers that don't have a parent [data-raw-latex]
  sandbox.querySelectorAll('.katex').forEach((katexEl) => {
    const annotation = katexEl.querySelector('annotation[encoding="application/x-tex"]');
    const tex = annotation?.textContent?.trim();
    if (tex) {
      const isDisp = Boolean(katexEl.closest('.katex-display'));
      const txt = window.document.createTextNode(isDisp ? `$$${tex}$$` : `$${tex}$`);
      katexEl.parentNode?.replaceChild(txt, katexEl);
    } else {
      katexEl.querySelectorAll('.katex-mathml').forEach((m) => m.remove());
    }
  });

  // Strip UI-only helper chrome if accidentally captured in range
  sandbox.querySelectorAll('[data-copy-ignore="true"], button[title="Delete formula"]').forEach((el) => el.remove());

  // Normalize block breaks so paragraphs stay cleanly separated when copied
  sandbox.querySelectorAll('p, div, h1, h2, h3, h4, h5, h6, li, tr, pre, blockquote').forEach((el) => {
    if (el.tagName === 'TR') {
      const cells = Array.from(el.querySelectorAll('th, td')).map((c) => (c.textContent || '').trim());
      if (cells.length > 0) {
        const line = window.document.createTextNode(cells.join('\t') + '\n');
        el.parentNode?.replaceChild(line, el);
      }
      return;
    }
    el.appendChild(window.document.createTextNode('\n'));
  });

  const text = (sandbox.textContent || '')
    .replace(/\u00a0/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  return text || sel.toString();
}

/**
 * Shared React onCopy handler for Reading Mode containers.
 */
export function handleReadingModeClipboardCopy(
  e: React.ClipboardEvent<HTMLElement>,
  containerEl?: HTMLElement | null
) {
  // Never hijack copy inside active editable inputs, textareas, or Monaco/code editors
  const target = e.target as HTMLElement | null;
  if (
    target &&
    target.closest('input, textarea, [contenteditable="true"], .monaco-editor')
  ) {
    return;
  }

  const cleanText = extractCleanSelectionRawText(containerEl ?? e.currentTarget);
  if (cleanText && cleanText.length > 0) {
    e.clipboardData.setData('text/plain', cleanText);
    e.preventDefault();
  }
}
