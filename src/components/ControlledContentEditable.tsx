import React, { useRef, useEffect, useState } from 'react';
import katex from 'katex';
import { Edit3, Copy, Code, Check, FileText, Image as ImageIcon } from 'lucide-react';
import {
  convertHtmlToSingleMarkdown,
  normalizeLatexDelimiters,
  normalizeMarkdownTables,
  isChatGptOrSingleNoteHtml,
  isMarkdownTableRowLine,
  isMarkdownTableSeparatorLine,
  splitMarkdownTableCells,
} from '../utils/clipboardParser';
import { sanitizeLatexCandidate, prepareLatexForKatex, isNaturalLanguageText, requiresDisplayMode, validateAndRepairLatex } from '../utils/latexRepair';
import {
  cleanCopiedUrl,
  findClosingParenIndex,
  identifyLinkInfo,
  isSafeExternalUrl,
  isSafeImageUrl,
  parseMarkdownDestination,
} from '../utils/linkUtils';
import { sanitizeRichHtml } from '../utils/htmlSanitizer';

function safeDecodeUri(encoded: string): string {
  if (!encoded) return '';
  try {
    return decodeURIComponent(encoded);
  } catch {
    return encoded;
  }
}

function escapeHtmlAttr(val: string): string {
  return String(val || '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function isSafeImageSrc(rawUrl: string): boolean {
  return isSafeImageUrl(rawUrl);
}

function sanitizeSpanAttributes(rawAttrs: string): string {
  const decoded = rawAttrs
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&');

  const safeParts: string[] = [];
  const classMatch = decoded.match(/\bclass\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
  if (classMatch) {
    const rawClass = (classMatch[1] ?? classMatch[2] ?? '').trim();
    const cleanedClass = rawClass.replace(/[^a-zA-Z0-9_\-:\[\]\/.\s]/g, '');
    if (cleanedClass) {
      safeParts.push(`class="${escapeHtmlAttr(cleanedClass)}"`);
    }
  }

  const styleMatch = decoded.match(/\bstyle\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
  if (styleMatch) {
    const rawStyle = styleMatch[1] ?? styleMatch[2] ?? '';
    const allowedProps = new Set([
      'color',
      'background-color',
      'background',
      'font-size',
      'font-family',
      'font-weight',
      'font-style',
      'text-decoration',
      'text-align',
      'margin-left',
      'padding',
      'border-radius',
      'line-height',
    ]);
    const cleanDecls: string[] = [];
    for (const decl of rawStyle.split(';')) {
      const colonIdx = decl.indexOf(':');
      if (colonIdx === -1) continue;
      const prop = decl.slice(0, colonIdx).trim().toLowerCase();
      const val = decl.slice(colonIdx + 1).trim();
      if (!allowedProps.has(prop) || !val) continue;
      if (/(url\s*\(|expression\s*\(|javascript:|@import|behavior\s*:|<|>)/i.test(val)) continue;
      cleanDecls.push(`${prop}:${val}`);
    }
    if (cleanDecls.length > 0) {
      safeParts.push(`style="${escapeHtmlAttr(cleanDecls.join(';'))}"`);
    }
  }

  return safeParts.join(' ');
}

export function markdownToRichHtml(text: string, options?: { disableStandaloneCenter?: boolean }): string {
  if (!text) return '';

  // Auto-heal ChatGPT backslash math, code fences, bracket delimiters, and spaced Markdown tables
  const normalizedText = normalizeMarkdownTables(normalizeLatexDelimiters(text));

  // 1. Preserve multi-line fenced code blocks BEFORE bold/italic/heading/math replacements
  const fencedItems: { raw: string; placeholder: string }[] = [];
  let temp = normalizedText.replace(/(````[\s\S]*?````|```[\s\S]*?```|'''[\s\S]*?''')/g, (match) => {
    const id = `___FENCED_CODE_${fencedItems.length}___`;
    fencedItems.push({ raw: match, placeholder: id });
    return id;
  });

  // 2. Preserve inline code BEFORE bold/italic/heading/math replacements so ** or * inside code is never altered
  const inlineCodeItems: { code: string; placeholder: string }[] = [];
  temp = temp.replace(/(`[^`\n]+`|['‘’′ʼ]{3}[^\n]+?['‘’′ʼ]{3})/g, (match) => {
    const inner = match.startsWith('`') ? match.slice(1, -1) : match.slice(3, -3);
    const id = `___INLINE_CODE_${inlineCodeItems.length}___`;
    inlineCodeItems.push({ code: inner, placeholder: id });
    return id;
  });

  // 3. Extract embedded images ![alt](url) with balanced parenthesis support
  const imageItems: { alt: string; url: string; placeholder: string }[] = [];
  {
    let out = '';
    let idx = 0;
    while (idx < temp.length) {
      if (temp[idx] === '!' && temp[idx + 1] === '[') {
        const altEnd = temp.indexOf(']', idx + 2);
        if (altEnd !== -1 && !temp.slice(idx + 2, altEnd).includes('\n') && temp[altEnd + 1] === '(') {
          const parenClose = findClosingParenIndex(temp, altEnd + 1);
          if (parenClose !== -1) {
            const alt = temp.slice(idx + 2, altEnd);
            const dest = parseMarkdownDestination(temp.slice(altEnd + 2, parenClose));
            const cleanUrl = cleanCopiedUrl(dest.url);
            const id = `___IMG_EMBED_${imageItems.length}___`;
            imageItems.push({ alt, url: cleanUrl, placeholder: id });
            out += id;
            idx = parenClose + 1;
            continue;
          }
        }
      }
      out += temp[idx];
      idx++;
    }
    temp = out;
  }

  // 3b. Preserve Markdown links [label](url) & bare https:// URLs BEFORE escaping/emphasis
  const linkItems: { label: string; url: string; isBare: boolean; placeholder: string }[] = [];
  {
    let out = '';
    let idx = 0;
    while (idx < temp.length) {
      if (temp[idx] === '[' && (idx === 0 || temp[idx - 1] !== '!')) {
        const closeBracket = temp.indexOf(']', idx + 1);
        if (closeBracket !== -1 && !temp.slice(idx + 1, closeBracket).includes('\n') && temp[closeBracket + 1] === '(') {
          const parenClose = findClosingParenIndex(temp, closeBracket + 1);
          if (parenClose !== -1) {
            const label = temp.slice(idx + 1, closeBracket);
            const dest = parseMarkdownDestination(temp.slice(closeBracket + 2, parenClose));
            if (dest.url && (isSafeExternalUrl(dest.url) || dest.url.startsWith('#'))) {
              const id = `___LINK_ITEM_${linkItems.length}___`;
              linkItems.push({
                label,
                url: cleanCopiedUrl(dest.url),
                isBare: false,
                placeholder: id,
              });
              out += id;
              idx = parenClose + 1;
              continue;
            }
          }
        }
      }
      out += temp[idx];
      idx++;
    }
    temp = out;

    // Also linkify bare https?:// URLs that are not inside existing placeholders
    temp = temp.replace(
      /(^|[\s(>])(https?:\/\/[^\s<>"'`)\]]+(?:\([^\s<>"'`)]*\)[^\s<>"'`)\]]*)*)/gi,
      (full, prefix, rawUrl) => {
        const trailingMatch = rawUrl.match(/([.,;:!?]+)$/);
        const trailing = trailingMatch ? trailingMatch[1] : '';
        const strippedUrl = trailing ? rawUrl.slice(0, -trailing.length) : rawUrl;
        const cleanUrl = cleanCopiedUrl(strippedUrl);
        if (!cleanUrl || !isSafeExternalUrl(cleanUrl)) return full;
        const id = `___LINK_ITEM_${linkItems.length}___`;
        linkItems.push({
          label: cleanUrl,
          url: cleanUrl,
          isBare: true,
          placeholder: id,
        });
        return `${prefix}${id}${trailing}`;
      }
    );
  }

  const mathItems: { math: string; isDisplay: boolean; placeholder: string }[] = [];

  // 4. Extract display math $$...$$
  temp = temp.replace(/\$\$([\s\S]*?)\$\$/g, (_match, math) => {
    const cleanMath = sanitizeLatexCandidate(math);
    if (!cleanMath) return '';
    if (isNaturalLanguageText(cleanMath)) {
      return math.trim();
    }
    const id = `___MATH_DISP_${mathItems.length}___`;
    mathItems.push({ math: cleanMath, isDisplay: true, placeholder: id });
    return id;
  });

  // 5. Extract inline math $...$ (tight or space-tolerant when containing LaTeX/math syntax)
  temp = temp.replace(
    /(?<!\\)\$(?!\s)((?:\\\$|[^\$\n\r])+?)(?<!\s|\$|\\)\$|(?<!\\)\$(?!\$)((?:\\\$|[^\$\n\r])*?(?:\\[a-zA-Z]+|[\^_{}=<>~±×÷≈≤≥∞∂∇∫∑∏√α-ωΑ-Ω])(?:\\\$|[^\$\n\r])*?)(?<!\\|\$)\$/g,
    (_match, tightMath, paddedMath) => {
      const rawMath = (tightMath ?? paddedMath ?? '').trim();
      const cleanMath = sanitizeLatexCandidate(rawMath);
      if (!cleanMath) return '';
      if (isNaturalLanguageText(cleanMath)) {
        return rawMath;
      }
      const id = `___MATH_INL_${mathItems.length}___`;
      mathItems.push({ math: cleanMath, isDisplay: false, placeholder: id });
      return id;
    }
  );

  // 6. Clean comments & unwrap bolded headings / inline Unicode bullets just like FormattedContent's cleanRawMarkup
  temp = temp
    .replace(/%%[\s\S]*?%%/g, '')
    .replace(/(?:^|\n)\s*\*\*([ \t]*#{1,6}\s+[^\n*]+?)\*\*\s*(?=\n|$)/g, '\n$1\n')
    .replace(/(?:^|\n)[ \t]*•[ \t]+/g, '\n- ')
    .replace(/([^\n])\s+•\s+/g, '$1\n- ');

  // 7. Escape HTML in surrounding text
  let html = temp
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

  // 8. Convert <br> before headings to real newlines, and preserve remaining inline <br> as tokens
  html = html
    .replace(/&lt;br\s*\/?&gt;\s*(#{1,6}\s+)/gi, '\n$1')
    .replace(/&lt;br\s*\/?&gt;/gi, '___INLINE_BR___');

  // 9. Restore allowed formatting tags and markdown emphasis (code & math are safely masked)
  html = html
    .replace(/&lt;b&gt;([\s\S]*?)&lt;\/b&gt;/gi, '<b class="font-semibold text-slate-900 dark:text-white">$1</b>')
    .replace(/&lt;strong&gt;([\s\S]*?)&lt;\/strong&gt;/gi, '<b class="font-semibold text-slate-900 dark:text-white">$1</b>')
    .replace(/\*\*([^\n*]+?)\*\*/g, '<b class="font-semibold text-slate-900 dark:text-white">$1</b>')
    .replace(/&lt;i&gt;([\s\S]*?)&lt;\/i&gt;/gi, '<i>$1</i>')
    .replace(/&lt;em&gt;([\s\S]*?)&lt;\/em&gt;/gi, '<i>$1</i>')
    .replace(/(?<!\*)\*(?!\*)([^\n*]+?)(?<!\*)\*(?!\*)/g, '<i>$1</i>')
    .replace(/&lt;u&gt;([\s\S]*?)&lt;\/u&gt;/gi, '<u>$1</u>')
    .replace(/&lt;s&gt;([\s\S]*?)&lt;\/s&gt;/gi, '<s>$1</s>')
    .replace(/&lt;del&gt;([\s\S]*?)&lt;\/del&gt;/gi, '<s>$1</s>')
    .replace(/~~([^\n~]+?)~~/g, '<s>$1</s>')
    .replace(/&lt;mark&gt;([\s\S]*?)&lt;\/mark&gt;/gi, '<mark class="bg-amber-400/30 dark:bg-amber-500/35 text-amber-950 dark:text-amber-100 px-1 py-0.5 rounded font-medium border-b border-amber-500/50">$1</mark>')
    .replace(/==([^\n=]+?)==/g, '<mark class="bg-amber-400/30 dark:bg-amber-500/35 text-amber-950 dark:text-amber-100 px-1 py-0.5 rounded font-medium border-b border-amber-500/50">$1</mark>')
    .replace(/&lt;code&gt;([\s\S]*?)&lt;\/code&gt;/gi, (_, inner) => `<code class="bg-slate-100 border border-slate-200 text-slate-800 dark:bg-neutral-800/85 dark:border-neutral-700/60 dark:text-neutral-200 px-1.5 py-0.5 rounded-md font-mono text-[12px]">${inner}</code>`)
    .replace(/&lt;sup&gt;([\s\S]*?)&lt;\/sup&gt;/gi, '<sup class="text-[0.75em] font-medium align-super ml-0.5 inline-block">$1</sup>')
    .replace(/&lt;sub&gt;([\s\S]*?)&lt;\/sub&gt;/gi, '<sub class="text-[0.75em] font-medium align-sub ml-0.5 inline-block">$1</sub>');

  // 10. Restore styled span tags safely (allowlisting safe class & style attributes only)
  // Iterate inner-to-outer so nested styled spans (e.g. font-size + color + highlight) all parse cleanly.
  // Note: avoid broken character class [^&gt;]+ which rejects 'g', 't', ';', '&' inside style="font-size:24px;"!
  const innerSpanWithAttrsRe = /&lt;span\s+((?:(?!&gt;).)+)&gt;((?:(?!&lt;span\b|&lt;\/span&gt;)[\s\S])*?)&lt;\/span&gt;/gi;
  const innerBareSpanRe = /&lt;span&gt;((?:(?!&lt;span\b|&lt;\/span&gt;)[\s\S])*?)&lt;\/span&gt;/gi;
  for (let pass = 0; pass < 6; pass++) {
    let changed = false;
    const nextHtml = html
      .replace(innerSpanWithAttrsRe, (_match, attrs, inner) => {
        changed = true;
        const safeAttrs = sanitizeSpanAttributes(attrs);
        return safeAttrs ? `<span ${safeAttrs}>${inner}</span>` : `<span>${inner}</span>`;
      })
      .replace(innerBareSpanRe, (_match, inner) => {
        changed = true;
        return `<span>${inner}</span>`;
      });
    html = nextHtml;
    if (!changed) break;
  }

  // 11. Build clean block-level HTML matching FormattedContent without stray '\n' text nodes between blocks
  const headingClasses: Record<number, string> = {
    1: 'text-2xl font-bold text-slate-900 dark:text-white my-3',
    2: 'text-xl font-bold text-slate-900 dark:text-white my-2.5',
    3: 'text-[17px] font-semibold text-slate-900 dark:text-white mt-4 mb-2',
    4: 'text-base font-semibold text-slate-900 dark:text-neutral-100 my-2',
    5: 'text-sm font-semibold text-slate-800 dark:text-neutral-200 my-1.5',
    6: 'text-xs font-semibold text-slate-600 dark:text-neutral-400 tracking-wide my-1',
  };

  const lines = html.split(/\r?\n/);
  const outputBlocks: string[] = [];
  let pLines: string[] = [];
  let listType: 'ul' | 'ol' | null = null;
  let listItems: { indent: string; num?: string; body: string }[] = [];
  let quoteLines: string[] = [];

  const flushParagraph = () => {
    if (pLines.length === 0) return;
    outputBlocks.push(`<p class="block mb-2.5 leading-relaxed">${pLines.join('<br>')}</p>`);
    pLines = [];
  };

  const flushList = () => {
    if (!listType || listItems.length === 0) {
      listType = null;
      listItems = [];
      return;
    }
    const itemsHtml = listItems
      .map((item) => {
        const marginLeftPx = item.indent ? Math.min(48, item.indent.replace(/\t/g, '  ').length * 8) : 0;
        const marginAttr = marginLeftPx > 0 ? ` style="margin-left:${marginLeftPx}px"` : '';
        const numAttr = item.num ? ` data-list-num="${item.num}"` : '';
        return `<li data-list-item="${listType}" data-list-indent="${item.indent}"${numAttr}${marginAttr} class="my-1 leading-relaxed pl-1">${item.body}</li>`;
      })
      .join('');
    if (listType === 'ul') {
      outputBlocks.push(`<ul data-list-group="ul" class="list-disc pl-5 my-2 space-y-1 text-inherit [&_ul]:list-[circle] [&_ul]:my-1 [&_ul_ul]:list-[square]">${itemsHtml}</ul>`);
    } else {
      outputBlocks.push(`<ol data-list-group="ol" class="list-decimal pl-5 my-2 space-y-1 text-inherit [&_ol]:my-1">${itemsHtml}</ol>`);
    }
    listType = null;
    listItems = [];
  };

  const flushQuote = () => {
    if (quoteLines.length === 0) return;
    outputBlocks.push(
      `<blockquote class="border-l-4 border-indigo-500/60 pl-3 italic my-2 text-slate-700 dark:text-neutral-300">${quoteLines.join('<br>')}</blockquote>`
    );
    quoteLines = [];
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      flushParagraph();
      flushQuote();

      // Count consecutive blank lines
      let j = i + 1;
      while (j < lines.length && !lines[j].trim()) j++;
      const blankRun = j - i;
      const nextLine = j < lines.length ? lines[j] : '';
      const nextIsSameList =
        blankRun === 1 &&
        listType !== null &&
        ((listType === 'ul' && /^[ \t]*[-*]\s+/.test(nextLine)) ||
          (listType === 'ol' && /^[ \t]*\d+\.\s+/.test(nextLine)));

      if (!nextIsSameList) {
        flushList();
        // Only render spacer paragraphs for extra blank lines beyond standard Markdown \n\n
        for (let k = 1; k < blankRun; k++) {
          outputBlocks.push('<p class="block mb-2.5 leading-relaxed"><br></p>');
        }
      }
      i = j - 1;
      continue;
    }

    // Standalone fenced code, display math, standalone single-line inline math, or embedded image lines
    if (
      /^___FENCED_CODE_\d+___$/.test(trimmed) ||
      /^___MATH_DISP_\d+___$/.test(trimmed) ||
      /^___MATH_INL_\d+___$/.test(trimmed) ||
      /^___IMG_EMBED_\d+___$/.test(trimmed)
    ) {
      flushParagraph();
      flushList();
      flushQuote();
      outputBlocks.push(trimmed);
      continue;
    }

    // Markdown Table (| Header | ... | followed by | --- | ... | and body rows)
    if (
      isMarkdownTableRowLine(line) &&
      i + 1 < lines.length &&
      isMarkdownTableSeparatorLine(lines[i + 1])
    ) {
      flushParagraph();
      flushList();
      flushQuote();

      const headerCells = splitMarkdownTableCells(line);
      const sepCells = splitMarkdownTableCells(lines[i + 1]);
      const colAligns = sepCells.map((cell) => {
        const c = cell.trim();
        if (c.startsWith(':') && c.endsWith(':')) return 'center';
        if (c.endsWith(':')) return 'right';
        return 'left';
      });

      const bodyRows: string[][] = [];
      let scan = i + 2;
      while (scan < lines.length && lines[scan].trim() && isMarkdownTableRowLine(lines[scan])) {
        bodyRows.push(splitMarkdownTableCells(lines[scan]));
        scan++;
      }

      const numCols = Math.max(headerCells.length, ...bodyRows.map((r) => r.length), 1);
      const theadCellsHtml = Array.from({ length: numCols }, (_, colIdx) => {
        const align = colAligns[colIdx] || 'left';
        const val = headerCells[colIdx] ?? '';
        return `<th style="text-align:${align}" class="px-4 py-2.5 font-medium text-[13px] text-slate-900 dark:text-neutral-100 align-top whitespace-nowrap">${val}</th>`;
      }).join('');

      const tbodyRowsHtml = bodyRows
        .map((row) => {
          const tds = Array.from({ length: numCols }, (_, colIdx) => {
            const align = colAligns[colIdx] || 'left';
            const val = row[colIdx] ?? '';
            return `<td style="text-align:${align}" class="px-4 py-2.5 text-[13px] leading-relaxed text-slate-700 dark:text-neutral-200 border-b border-slate-200/70 dark:border-white/[0.08] align-top">${val}</td>`;
          }).join('');
          return `<tr>${tds}</tr>`;
        })
        .join('');

      outputBlocks.push(
        `<div class="my-2.5 overflow-x-auto rounded-xl border border-slate-200/85 dark:border-white/[0.1] bg-slate-50/50 dark:bg-white/[0.02]"><table data-markdown-table="true" class="w-full text-left text-[13px] text-slate-800 dark:text-neutral-200 border-collapse [&_tbody_tr:last-child_td]:border-b-0"><thead class="bg-slate-100/80 dark:bg-white/[0.04] border-b border-slate-200 dark:border-white/[0.12]"><tr>${theadCellsHtml}</tr></thead><tbody>${tbodyRowsHtml}</tbody></table></div>`
      );
      i = scan - 1;
      continue;
    }

    // Markdown Heading (# to ######) — full line captured, preserving inline bold/italic/code/math
    const headingMatch = line.match(/^[ \t]*(#{1,6})\s+(.+)$/);
    if (headingMatch) {
      flushParagraph();
      flushList();
      flushQuote();
      const lvl = headingMatch[1].length;
      const headingBody = headingMatch[2];
      outputBlocks.push(`<h${lvl} class="${headingClasses[lvl] || headingClasses[3]}">${headingBody}</h${lvl}>`);
      continue;
    }

    // Horizontal Rule (---, ***, ___)
    if (/^[ \t]*([-*_])(?:\s*\1){2,}[ \t]*$/.test(line)) {
      flushParagraph();
      flushList();
      flushQuote();
      outputBlocks.push('<hr data-markdown-hr="true" class="my-4 border-slate-200 dark:border-neutral-800" />');
      continue;
    }

    // Blockquote (> ...)
    const quoteMatch = line.match(/^[ \t]*&gt;[ \t]?(.*)$/);
    if (quoteMatch) {
      flushParagraph();
      flushList();
      quoteLines.push(quoteMatch[1]);
      continue;
    } else {
      flushQuote();
    }

    // Unordered List (- item, * item)
    const ulMatch = line.match(/^([ \t]*)[-*]\s+(.+)$/);
    if (ulMatch) {
      flushParagraph();
      if (listType && listType !== 'ul') flushList();
      listType = 'ul';
      listItems.push({ indent: ulMatch[1] || '', body: ulMatch[2] });
      continue;
    }

    // Ordered List (1. item)
    const olMatch = line.match(/^([ \t]*)(\d+)\.\s+(.+)$/);
    if (olMatch) {
      flushParagraph();
      if (listType && listType !== 'ol') flushList();
      listType = 'ol';
      listItems.push({ indent: olMatch[1] || '', num: olMatch[2], body: olMatch[3] });
      continue;
    }

    // Regular prose line
    flushList();
    pLines.push(line);
  }

  flushParagraph();
  flushList();
  flushQuote();

  html = outputBlocks.join('').replace(/___INLINE_BR___/g, '<br>');

  // 12. Restore inline code chips matching FormattedContent styling
  inlineCodeItems.forEach(({ code, placeholder }) => {
    const escapedCode = code.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    html = html.replace(
      placeholder,
      () => `<code class="bg-slate-100 border border-slate-200 text-slate-800 dark:bg-neutral-800/85 dark:border-neutral-700/60 dark:text-neutral-200 px-1.5 py-0.5 rounded-md font-mono text-[12px]">${escapedCode}</code>`
    );
  });

  // 13. Restore masked fenced code blocks as formatted <pre data-fenced-code="true">
  fencedItems.forEach(({ raw, placeholder }) => {
    const escapedRaw = raw
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/\r?\n/g, '<br>');
    html = html.replace(
      placeholder,
      () => `<pre data-fenced-code="true" class="my-2 px-4 py-2.5 rounded-2xl bg-slate-50 dark:bg-[#1e1f22] border border-slate-200 dark:border-white/[0.08] font-mono text-[13px] leading-[1.45] text-slate-900 dark:text-[#e5e7eb] whitespace-pre-wrap overflow-x-auto">${escapedRaw}</pre>`
    );
  });

  // 14. Restore embedded image placeholders with strict URL scheme & attribute escaping
  imageItems.forEach(({ alt, url, placeholder }) => {
    const cleanUrl = url.trim();
    const safeAlt = escapeHtmlAttr(alt);
    if (!isSafeImageSrc(cleanUrl)) {
      html = html.replace(placeholder, () => `<span class="text-xs text-neutral-400 italic">[Blocked unsafe image URL]</span>`);
      return;
    }
    const safeSrc = escapeHtmlAttr(cleanUrl);
    const encodedAlt = encodeURIComponent(alt);
    const encodedUrl = encodeURIComponent(cleanUrl);
    const imgChipHtml = `<span data-markdown-image="true" data-image-alt="${encodedAlt}" data-image-url="${encodedUrl}" contenteditable="false" class="block my-3 text-center select-none"><img src="${safeSrc}" alt="${safeAlt}" referrerpolicy="no-referrer" class="max-w-full max-h-80 mx-auto rounded-2xl border border-neutral-700/80 shadow-2xl object-contain inline-block pointer-events-none bg-white" />${safeAlt ? `<span class="block text-[11px] text-neutral-400 mt-1.5 italic font-sans">${safeAlt}</span>` : ''}</span>`;
    html = html.replace(placeholder, () => imgChipHtml);
  });

  // 14b. Restore protected links with readable domain badges
  linkItems.forEach(({ label, url, isBare, placeholder }) => {
    const safeHref = escapeHtmlAttr(url);
    const info = identifyLinkInfo(url, label);
    const safeDisplay = escapeHtmlAttr(info.isGenericLabel ? info.displayLabel : label);
    const safeHost = escapeHtmlAttr(info.hostname);
    const showBadge = Boolean(info.hostname && !info.displayLabel.toLowerCase().includes(info.hostname.toLowerCase()));
    const badgeHtml = showBadge
      ? `<span data-link-badge="true" contenteditable="false" class="px-1 py-0 rounded bg-indigo-500/15 text-[10px] font-semibold mr-1 select-none">${safeHost}</span>`
      : '';
    const bareAttr = isBare ? ' data-bare-url="true"' : '';
    const linkHtml = `<a href="${safeHref}"${bareAttr} target="_blank" rel="noopener noreferrer" title="${safeHref}" class="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-indigo-500/10 border border-indigo-500/25 text-indigo-400 hover:text-indigo-300 underline underline-offset-2 font-medium">${badgeHtml}${safeDisplay}</a>`;
    html = html.replace(placeholder, () => linkHtml);
  });

  // 15. Replace math placeholders with seamless KaTeX chips matching non-edit LatexObject view
  const standaloneInlineMath = new Set<string>();
  lines.forEach((l) => {
    const m = l.trim().match(/^(___MATH_INL_\d+___)$/);
    if (m) standaloneInlineMath.add(m[1]);
  });

  mathItems.forEach(({ math, isDisplay, placeholder }) => {
    const cleanMath = sanitizeLatexCandidate(math);
    if (!cleanMath) {
      html = html.replace(placeholder, () => '');
      return;
    }
    const effectiveDisplay = isDisplay || requiresDisplayMode(cleanMath);
    let katexHtml = '';
    try {
      katexHtml = katex.renderToString(prepareLatexForKatex(cleanMath), {
        displayMode: effectiveDisplay,
        throwOnError: true,
      });
    } catch (_e) {
      const repaired = validateAndRepairLatex(cleanMath, effectiveDisplay);
      const fallbackMath = repaired.recommendedFix || cleanMath;
      try {
        katexHtml = katex.renderToString(prepareLatexForKatex(fallbackMath), {
          displayMode: effectiveDisplay || requiresDisplayMode(fallbackMath),
          throwOnError: false,
        });
      } catch (_err2) {
        katexHtml = `<span class="text-indigo-300 font-mono text-xs">${cleanMath}</span>`;
      }
    }

    const encodedMath = encodeURIComponent(cleanMath);
    const isStandaloneInline = !options?.disableStandaloneCenter && !effectiveDisplay && standaloneInlineMath.has(placeholder);
    const chipHtml = effectiveDisplay
      ? `<div data-latex-math="${encodedMath}" data-latex-display="true" contenteditable="false" class="katex-display-wrapper my-2 py-1 flex justify-center w-full text-center select-none cursor-pointer hover:bg-neutral-800/30 rounded-xl transition-colors" title="Click to edit LaTeX">${katexHtml}</div>`
      : isStandaloneInline
      ? `<div class="flex justify-center w-full my-2 py-1"><span data-latex-math="${encodedMath}" data-latex-display="false" contenteditable="false" style="padding:2px 6px" class="inline-latex-chip inline-block align-middle rounded hover:bg-indigo-500/15 hover:ring-1 hover:ring-indigo-400/50 text-inherit select-none cursor-pointer transition-colors group/chip" title="Click to edit LaTeX"><span class="pointer-events-none text-inherit [&_.katex]:text-inherit [&_.katex-html]:text-inherit">${katexHtml}</span></span></div>`
      : `<span data-latex-math="${encodedMath}" data-latex-display="false" contenteditable="false" style="padding:0 3px" class="inline-latex-chip inline-block align-middle rounded hover:bg-indigo-500/15 hover:ring-1 hover:ring-indigo-400/50 text-inherit select-none cursor-pointer transition-colors group/chip" title="Click to edit LaTeX"><span class="pointer-events-none text-inherit [&_.katex]:text-inherit [&_.katex-html]:text-inherit">${katexHtml}</span></span>`;

    html = html.replace(placeholder, () => chipHtml);
  });

  return html;
}

export function domToMarkdown(container: HTMLElement): string {
  if (!container) return '';

  const ensureParagraphBreak = (buf: string): string => {
    if (!buf) return '';
    if (buf.endsWith('\n\n')) return buf;
    if (buf.endsWith('\n')) return `${buf}\n`;
    return `${buf}\n\n`;
  };

  const serializeChildrenPlain = (node: Node): string => {
    let out = '';
    node.childNodes.forEach((child) => {
      if (child.nodeType === Node.TEXT_NODE) {
        out += (child.nodeValue || '').replace(/\u200B/g, '');
      } else if (child.nodeType === Node.ELEMENT_NODE) {
        const el = child as HTMLElement;
        if (el.tagName === 'BR') out += '\n';
        else out += serializeChildrenPlain(el);
      }
    });
    return out;
  };

  let result = '';

  function processNode(node: Node) {
    if (node.nodeType === Node.TEXT_NODE) {
      const val = node.nodeValue || '';
      result += val.replace(/\u200B/g, '');
    } else if (node.nodeType === Node.ELEMENT_NODE) {
      const el = node as HTMLElement;

      if (el.hasAttribute('data-latex-math')) {
        const encoded = el.getAttribute('data-latex-math') || '';
        const math = safeDecodeUri(encoded).trim();
        if (!math) return;
        const isDisplay = el.getAttribute('data-latex-display') === 'true';
        if (isDisplay && result && !result.endsWith('\n')) {
          result = ensureParagraphBreak(result);
        }
        result += isDisplay ? `$$${math}$$` : `$${math}$`;
        if (isDisplay) {
          result += '\n\n';
        }
        return;
      }

      if (el.hasAttribute('data-list-marker')) {
        return;
      }

      if (el.tagName === 'HR' || el.hasAttribute('data-markdown-hr')) {
        result = ensureParagraphBreak(result);
        result += '---\n\n';
        return;
      }

      if (el.tagName === 'UL' || el.tagName === 'OL' || el.hasAttribute('data-list-group')) {
        result = ensureParagraphBreak(result);
        el.childNodes.forEach(processNode);
        result = ensureParagraphBreak(result);
        return;
      }

      if (el.tagName === 'LI' || el.hasAttribute('data-list-item')) {
        if (result && !result.endsWith('\n')) result += '\n';
        const indent = el.getAttribute('data-list-indent') || '';
        const explicitType = el.getAttribute('data-list-item');
        const isOrdered = explicitType === 'ol' || el.parentElement?.tagName === 'OL';
        if (isOrdered) {
          const explicitNum = el.getAttribute('data-list-num');
          let num = explicitNum;
          if (!num && el.parentElement) {
            const siblings = Array.from(el.parentElement.children).filter((c) => c.tagName === 'LI');
            num = String(Math.max(1, siblings.indexOf(el) + 1));
          }
          result += `${indent}${num || '1'}. `;
        } else {
          result += `${indent}- `;
        }
        el.childNodes.forEach(processNode);
        if (!result.endsWith('\n')) result += '\n';
        return;
      }

      if (el.tagName === 'SUP') {
        const beforeLen = result.length;
        el.childNodes.forEach(processNode);
        const inner = result.slice(beforeLen);
        if (!inner.trim()) {
          result = result.slice(0, beforeLen);
          return;
        }
        result = result.slice(0, beforeLen) + `<sup>${inner}</sup>`;
        return;
      }

      if (el.tagName === 'SUB') {
        const beforeLen = result.length;
        el.childNodes.forEach(processNode);
        const inner = result.slice(beforeLen);
        if (!inner.trim()) {
          result = result.slice(0, beforeLen);
          return;
        }
        result = result.slice(0, beforeLen) + `<sub>${inner}</sub>`;
        return;
      }

      if (el.tagName === 'PRE') {
        const preText = serializeChildrenPlain(el).replace(/^\n+|\n+$/g, '');
        if (preText) {
          result = ensureParagraphBreak(result);
          result += `${preText}\n\n`;
        }
        return;
      }

      if (el.tagName === 'TABLE') {
        const trs = Array.from(el.querySelectorAll('tr')).filter((tr) => tr.closest('table') === el);
        if (trs.length === 0) return;

        const serializeCell = (cellEl: HTMLElement): string => {
          const savedResult = result;
          result = '';
          cellEl.childNodes.forEach(processNode);
          const cellMd = result
            .replace(/\r?\n+/g, ' ')
            .replace(/\s{2,}/g, ' ')
            .trim();
          result = savedResult;
          const kept: string[] = [];
          const masked = cellMd.replace(/(`[^`\n]+`|\$[^$\n]+\$)/g, (m) => {
            const tok = `CELLM${kept.length}END`;
            kept.push(m);
            return tok;
          });
          return masked
            .replace(/(?<!\\)\|/g, '\\|')
            .replace(/CELLM(\d+)END/g, (_, idx) => kept[parseInt(idx, 10)] || '');
        };

        const headerRows: string[][] = [];
        const bodyRows: string[][] = [];
        trs.forEach((tr) => {
          const cells = Array.from(tr.children).filter(
            (c) => c.tagName === 'TH' || c.tagName === 'TD'
          ) as HTMLElement[];
          if (cells.length === 0) return;
          const vals = cells.map(serializeCell);
          const isHeader =
            Boolean(tr.closest('thead')) ||
            (headerRows.length === 0 && bodyRows.length === 0 && cells.every((c) => c.tagName === 'TH'));
          if (isHeader && headerRows.length === 0) {
            headerRows.push(vals);
          } else {
            bodyRows.push(vals);
          }
        });

        let headers = headerRows[0] || [];
        if (headers.length === 0 && bodyRows.length > 0) {
          headers = bodyRows.shift() || [];
        }
        if (headers.length === 0) return;

        const numCols = Math.max(headers.length, ...bodyRows.map((r) => r.length), 1);
        const formatRow = (cells: string[]) => {
          const padded = [...cells];
          while (padded.length < numCols) padded.push('');
          return `| ${padded.slice(0, numCols).join(' | ')} |`;
        };
        const sepRow = `| ${Array.from({ length: numCols }, () => '---').join(' | ')} |`;
        const tableMd = [formatRow(headers), sepRow, ...bodyRows.map(formatRow)].join('\n');

        result = ensureParagraphBreak(result);
        result += `${tableMd}\n\n`;
        return;
      }

      if (el.tagName === 'BR') {
        result += '\n';
        return;
      }

      if (el.tagName === 'B' || el.tagName === 'STRONG') {
        const beforeLen = result.length;
        el.childNodes.forEach(processNode);
        const added = result.slice(beforeLen);
        if (!added.trim()) {
          return;
        }
        const lead = /^\s/.test(added) ? ' ' : '';
        const trail = /\s$/.test(added) ? ' ' : '';
        result = result.slice(0, beforeLen) + `${lead}**${added.trim()}**${trail}`;
        return;
      }

      if (el.tagName === 'I' || el.tagName === 'EM') {
        const beforeLen = result.length;
        el.childNodes.forEach(processNode);
        const added = result.slice(beforeLen);
        if (!added.trim()) {
          return;
        }
        const lead = /^\s/.test(added) ? ' ' : '';
        const trail = /\s$/.test(added) ? ' ' : '';
        result = result.slice(0, beforeLen) + `${lead}*${added.trim()}*${trail}`;
        return;
      }

      if (el.tagName === 'U') {
        const beforeLen = result.length;
        el.childNodes.forEach(processNode);
        if (!result.slice(beforeLen).trim()) {
          result = result.slice(0, beforeLen);
          return;
        }
        result = result.slice(0, beforeLen) + `<u>${result.slice(beforeLen)}</u>`;
        return;
      }

      if (el.tagName === 'S' || el.tagName === 'DEL' || el.tagName === 'STRIKE') {
        const beforeLen = result.length;
        el.childNodes.forEach(processNode);
        if (!result.slice(beforeLen).trim()) {
          result = result.slice(0, beforeLen);
          return;
        }
        result = result.slice(0, beforeLen) + `<s>${result.slice(beforeLen)}</s>`;
        return;
      }

      if (el.tagName === 'CODE') {
        const plainCode = serializeChildrenPlain(el);
        if (plainCode.trim()) {
          result += `\`${plainCode}\``;
        }
        return;
      }

      if (el.tagName === 'MARK') {
        const beforeLen = result.length;
        el.childNodes.forEach(processNode);
        if (!result.slice(beforeLen).trim()) {
          result = result.slice(0, beforeLen);
          return;
        }
        result = result.slice(0, beforeLen) + `==${result.slice(beforeLen)}==`;
        return;
      }

      if (el.tagName === 'A') {
        const href = el.getAttribute('href') || '';
        const imgChild = el.querySelector('[data-markdown-image], img') as HTMLElement | null;
        if (imgChild) {
          const prevLen = result.length;
          el.childNodes.forEach((child) => {
            if (child instanceof HTMLElement && child.hasAttribute('data-link-badge')) {
              return;
            }
            processNode(child);
          });
          const innerImgMd = result.slice(prevLen).trim();
          result = result.slice(0, prevLen);
          if (innerImgMd) {
            result += href ? `\n\n[${innerImgMd}](${href})\n\n` : `\n\n${innerImgMd}\n\n`;
          }
          return;
        }
        let linkText = '';
        el.childNodes.forEach((child) => {
          if (child instanceof HTMLElement && child.hasAttribute('data-link-badge')) {
            return;
          }
          linkText += child.textContent || '';
        });
        if (!linkText.trim()) {
          return;
        }
        if (el.hasAttribute('data-bare-url') && href && linkText === identifyLinkInfo(href, href).displayLabel) {
          result += href;
        } else {
          result += href ? `[${linkText}](${href})` : linkText;
        }
        return;
      }

      if (el.tagName === 'SPAN') {
        if (el.hasAttribute('data-latex-math')) {
          const encoded = el.getAttribute('data-latex-math') || '';
          const math = safeDecodeUri(encoded).trim();
          if (!math) return;
          const isDisplay = el.getAttribute('data-latex-display') === 'true';
          result += isDisplay ? `$$${math}$$` : `$${math}$`;
          return;
        }

        // Ignore internal KaTeX / chip artifacts
        if (el.classList.contains('katex') || el.classList.contains('katex-html')) {
          return;
        }

        const style = el.getAttribute('style');
        const className = el.getAttribute('class');

        if (style || (className && !className.includes('inline-latex-chip'))) {
          const beforeLen = result.length;
          el.childNodes.forEach(processNode);
          const inner = result.slice(beforeLen);
          // Never emit empty styled span wrappers (e.g. left behind after splitting a block on Enter)
          if (!inner.replace(/[\u200B\uFEFF\s]/g, '')) {
            result = result.slice(0, beforeLen);
            return;
          }
          let attrs = '';
          if (style) attrs += ` style="${style}"`;
          if (className) attrs += ` class="${className}"`;
          result = result.slice(0, beforeLen) + `<span${attrs}>${inner}</span>`;
          return;
        }

        el.childNodes.forEach(processNode);
        return;
      }

      if (el.hasAttribute('data-markdown-image')) {
        const alt = safeDecodeUri(el.getAttribute('data-image-alt') || '');
        const url = safeDecodeUri(el.getAttribute('data-image-url') || '');
        result = ensureParagraphBreak(result);
        result += `![${alt}](${url})\n\n`;
        return;
      }

      if (el.tagName === 'IMG') {
        const src = el.getAttribute('src') || '';
        const alt = el.getAttribute('alt') || 'Diagram';
        result = ensureParagraphBreak(result);
        result += `![${alt}](${src})\n\n`;
        return;
      }

      if (el.tagName === 'H1') {
        result = ensureParagraphBreak(result);
        result += '# ';
        el.childNodes.forEach(processNode);
        result += '\n\n';
        return;
      }

      if (el.tagName === 'H2') {
        result = ensureParagraphBreak(result);
        result += '## ';
        el.childNodes.forEach(processNode);
        result += '\n\n';
        return;
      }

      if (el.tagName === 'H3') {
        result = ensureParagraphBreak(result);
        result += '### ';
        el.childNodes.forEach(processNode);
        result += '\n\n';
        return;
      }

      if (el.tagName === 'H4') {
        result = ensureParagraphBreak(result);
        result += '#### ';
        el.childNodes.forEach(processNode);
        result += '\n\n';
        return;
      }

      if (el.tagName === 'H5') {
        result = ensureParagraphBreak(result);
        result += '##### ';
        el.childNodes.forEach(processNode);
        result += '\n\n';
        return;
      }

      if (el.tagName === 'H6') {
        result = ensureParagraphBreak(result);
        result += '###### ';
        el.childNodes.forEach(processNode);
        result += '\n\n';
        return;
      }

      if (el.tagName === 'BLOCKQUOTE') {
        result = ensureParagraphBreak(result);
        const beforeLen = result.length;
        el.childNodes.forEach(processNode);
        const qContent = result.slice(beforeLen).replace(/\n+$/g, '');
        const prefixed = qContent
          .split('\n')
          .map((l) => `> ${l}`)
          .join('\n');
        result = result.slice(0, beforeLen) + prefixed + '\n\n';
        return;
      }

      if (el.tagName === 'P') {
        const isEmptySpacer =
          !el.textContent?.trim() &&
          !el.querySelector('[data-latex-math], img, code, hr') &&
          el.querySelectorAll('br').length <= 1;
        if (isEmptySpacer) {
          result += '\n';
          return;
        }
        result = ensureParagraphBreak(result);
        el.childNodes.forEach(processNode);
        result = ensureParagraphBreak(result);
        return;
      }

      if (el.tagName === 'DIV') {
        if (result && !result.endsWith('\n')) {
          result += '\n';
        }
        el.childNodes.forEach(processNode);
        if (result && !result.endsWith('\n')) {
          result += '\n';
        }
        return;
      }

      el.childNodes.forEach(processNode);
    }
  }

  container.childNodes.forEach(processNode);
  return result.replace(/\n{3,}/g, '\n\n').replace(/^\n+|\n+$/g, '');
}

interface ControlledContentEditableProps {
  id?: string;
  value: string;
  fontSize?: string;
  fontFamily?: string;
  style?: React.CSSProperties;
  onChange: (newValue: string) => void;
  onSelectionChange?: (start: number, end: number) => void;
  onChipClick?: (
    math: string,
    isDisplay: boolean,
    anchorRect?: { top: number; left: number; width: number; height: number; bottom: number; right: number }
  ) => void;
  placeholder?: string;
  className?: string;
  tagName?: 'p' | 'div' | 'h1' | 'h2' | 'h3';
  autoFocus?: boolean;
  onBlur?: (e?: any) => void;
  onFlushCommit?: (markdown: string) => void;
  onFocus?: () => void;
  onKeyDown?: (e: React.KeyboardEvent<HTMLElement>) => void;
  onPaste?: (e: React.ClipboardEvent<HTMLElement>) => void;
  onPasteImage?: (dataUrl: string, file?: File) => void;
  onEnterPress?: (
    e: React.KeyboardEvent<HTMLElement>,
    startOffset: number,
    endOffset: number,
    splitMarkdown?: { beforeContent: string; afterContent: string }
  ) => void;
  onBackspaceAtStart?: (e: React.KeyboardEvent<HTMLElement>) => void;
}

export const ControlledContentEditable: React.FC<ControlledContentEditableProps> = ({
  id,
  value,
  fontSize,
  fontFamily,
  style,
  onChange,
  onSelectionChange,
  onChipClick,
  placeholder = '',
  className = '',
  tagName = 'div',
  autoFocus = false,
  onBlur,
  onFlushCommit,
  onFocus,
  onKeyDown,
  onPaste,
  onPasteImage,
  onEnterPress,
  onBackspaceAtStart,
}) => {
  const elementRef = useRef<HTMLElement>(null);
  const isComposingRef = useRef(false);
  const hasUserEditedRef = useRef(false);
  const lastEmittedValueRef = useRef<string>(value);
  const lastSyncedValueRef = useRef<string | null>(null);
  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    math: string;
    isDisplay: boolean;
    anchorRect?: { top: number; left: number; width: number; height: number; bottom: number; right: number };
  } | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  useEffect(() => {
    const handleOutsideClick = () => setContextMenu(null);
    window.addEventListener('click', handleOutsideClick);
    return () => window.removeEventListener('click', handleOutsideClick);
  }, []);

  const reportSelection = () => {
    const el = elementRef.current;
    if (!el || !onSelectionChange) return;

    try {
      const sel = window.getSelection();
      if (!sel || sel.rangeCount === 0) return;
      const range = sel.getRangeAt(0);
      if (!el.contains(range.commonAncestorContainer)) return;

      const preCaretStart = range.cloneRange();
      preCaretStart.selectNodeContents(el);
      preCaretStart.setEnd(range.startContainer, range.startOffset);
      const start = preCaretStart.toString().length;

      const preCaretEnd = range.cloneRange();
      preCaretEnd.selectNodeContents(el);
      preCaretEnd.setEnd(range.endContainer, range.endOffset);
      const end = preCaretEnd.toString().length;

      onSelectionChange(start, end);
    } catch (e) {
      // Ignore range calculation errors
    }
  };

  const latestOnChangeRef = useRef(onChange);
  latestOnChangeRef.current = onChange;
  const latestOnFlushCommitRef = useRef(onFlushCommit);
  latestOnFlushCommitRef.current = onFlushCommit;

  // Ensure DOM has initial HTML on mount and flush uncommitted edits on unmount
  useEffect(() => {
    const el = elementRef.current;
    const isHeadingTag = /^h[1-6]$/i.test(tagName);
    if (el && !el.innerHTML && value) {
      el.innerHTML = sanitizeRichHtml(markdownToRichHtml(value, { disableStandaloneCenter: isHeadingTag }));
      lastSyncedValueRef.current = value;
      lastEmittedValueRef.current = value;
      hasUserEditedRef.current = false;
    } else if (el) {
      lastSyncedValueRef.current = value;
    }

    return () => {
      // React clears elementRef.current before cleanup runs, so use captured `el`
      isComposingRef.current = false;
      if (el) {
        const finalMarkdown = domToMarkdown(el);
        const hadPendingEdit = hasUserEditedRef.current || finalMarkdown !== lastEmittedValueRef.current;
        if (finalMarkdown !== lastEmittedValueRef.current) {
          lastEmittedValueRef.current = finalMarkdown;
          latestOnChangeRef.current(finalMarkdown);
        }
        if (hadPendingEdit) {
          latestOnFlushCommitRef.current?.(finalMarkdown);
        }
        hasUserEditedRef.current = false;
      }
    };
  }, []);

  // Synchronize incoming value with DOM innerHTML only when value genuinely changes externally
  useEffect(() => {
    const el = elementRef.current;
    if (!el || isComposingRef.current) return;

    if (value === lastSyncedValueRef.current) {
      return;
    }

    // Never overwrite DOM while this element holds focus if the value matches what we just emitted
    // or if the user has actively edited more recently than this prop echo
    if (document.activeElement === el && (value === lastEmittedValueRef.current || hasUserEditedRef.current)) {
      lastSyncedValueRef.current = value;
      return;
    }

    const currentMarkdown = domToMarkdown(el);
    if (currentMarkdown !== value) {
      const isHeadingTag = /^h[1-6]$/i.test(tagName);
      const targetHtml = value ? sanitizeRichHtml(markdownToRichHtml(value, { disableStandaloneCenter: isHeadingTag })) : '';
      el.innerHTML = targetHtml;
      lastEmittedValueRef.current = value;
      hasUserEditedRef.current = false;
    }
    lastSyncedValueRef.current = value;
  }, [value, tagName]);

  useEffect(() => {
    if (autoFocus && elementRef.current) {
      const timer = setTimeout(() => {
        const el = elementRef.current;
        if (!el) return;

        const existingSel = window.getSelection();
        const hadValidSelection =
          document.activeElement === el &&
          Boolean(existingSel && existingSel.rangeCount > 0 && el.contains(existingSel.anchorNode));

        if (hadValidSelection) {
          return;
        }

        el.focus({ preventScroll: true });
        try {
          const sel = window.getSelection();
          if (
            sel &&
            sel.rangeCount > 0 &&
            el.contains(sel.anchorNode) &&
            !(sel.anchorNode === el && sel.anchorOffset === 0 && (el.textContent?.length ?? 0) > 0)
          ) {
            return;
          }
          const range = document.createRange();
          range.selectNodeContents(el);
          range.collapse(false);
          if (sel) {
            sel.removeAllRanges();
            sel.addRange(range);
          }
        } catch (e) {
          // Ignore selection error on empty element
        }
      }, 0);
      return () => clearTimeout(timer);
    }
  }, [autoFocus]);

  const handleInput = () => {
    const el = elementRef.current;
    if (!el || isComposingRef.current) return;

    hasUserEditedRef.current = true;
    const markdown = domToMarkdown(el);
    lastEmittedValueRef.current = markdown;
    lastSyncedValueRef.current = markdown;
    onChange(markdown);
    reportSelection();
  };

  const handleClick = (e: React.MouseEvent<HTMLElement>) => {
    const target = e.target as HTMLElement;
    const chip = target.closest('[data-latex-math]') as HTMLElement | null;
    if (chip && onChipClick) {
      e.stopPropagation();
      const encoded = chip.getAttribute('data-latex-math') || '';
      const math = safeDecodeUri(encoded);
      const isDisplay = chip.getAttribute('data-latex-display') === 'true';
      const rect = chip.getBoundingClientRect();
      onChipClick(math, isDisplay, {
        top: rect.top,
        left: rect.left,
        width: rect.width,
        height: rect.height,
        bottom: rect.bottom,
        right: rect.right,
      });
    }
  };

  const handleContextMenu = (e: React.MouseEvent<HTMLElement>) => {
    const target = e.target as HTMLElement;
    const chip = target.closest('[data-latex-math]') as HTMLElement | null;
    if (chip) {
      e.preventDefault();
      e.stopPropagation();
      const encoded = chip.getAttribute('data-latex-math') || '';
      const math = safeDecodeUri(encoded);
      const isDisplay = chip.getAttribute('data-latex-display') === 'true';
      const rect = chip.getBoundingClientRect();
      setContextMenu({
        x: e.clientX,
        y: e.clientY,
        math,
        isDisplay,
        anchorRect: {
          top: rect.top,
          left: rect.left,
          width: rect.width,
          height: rect.height,
          bottom: rect.bottom,
          right: rect.right,
        },
      });
    }
  };

  const handleKeyDownInternal = (e: React.KeyboardEvent<HTMLElement>) => {
    const isCmdOrCtrl = e.metaKey || e.ctrlKey;

    if (isCmdOrCtrl) {
      const key = e.key.toLowerCase();

      // Bold: Ctrl+B / Cmd+B
      if (key === 'b' && !e.shiftKey && !e.altKey) {
        e.preventDefault();
        e.stopPropagation();
        document.execCommand('bold', false);
        handleInput();
        return;
      }

      // Italic: Ctrl+I / Cmd+I
      if (key === 'i' && !e.shiftKey && !e.altKey) {
        e.preventDefault();
        e.stopPropagation();
        document.execCommand('italic', false);
        handleInput();
        return;
      }

      // Underline: Ctrl+U / Cmd+U
      if (key === 'u' && !e.shiftKey && !e.altKey) {
        e.preventDefault();
        e.stopPropagation();
        document.execCommand('underline', false);
        handleInput();
        return;
      }

      // Strikethrough: Ctrl+Shift+X or Ctrl+Shift+S
      if ((key === 'x' && e.shiftKey) || (key === 's' && e.shiftKey)) {
        e.preventDefault();
        e.stopPropagation();
        document.execCommand('strikeThrough', false);
        handleInput();
        return;
      }

      // Inline Code: Ctrl+E, Ctrl+`, or Ctrl+'
      if ((key === 'e' && !e.shiftKey) || key === '`' || (key === "'" && !e.shiftKey)) {
        e.preventDefault();
        e.stopPropagation();
        const sel = window.getSelection();
        if (sel && sel.rangeCount > 0) {
          const selectedText = sel.toString();
          if (selectedText) {
            const escaped = selectedText
              .replace(/&/g, '&amp;')
              .replace(/</g, '&lt;')
              .replace(/>/g, '&gt;');
            document.execCommand('insertHTML', false, `<code class="bg-slate-100 border border-slate-200 text-slate-800 dark:bg-neutral-800/85 dark:border-neutral-700/60 dark:text-neutral-200 px-1.5 py-0.5 rounded-md font-mono text-[12px]">${escaped}</code>`);
            handleInput();
            return;
          }
        }
      }

      // Link: Ctrl+K -> open the inline SelectionFloatingToolbar link popover (no window.prompt)
      if (key === 'k' && !e.shiftKey && !e.altKey) {
        const sel = window.getSelection();
        const selText = sel?.toString();
        if (selText && selText.length > 0) {
          e.preventDefault();
          e.stopPropagation();
          window.dispatchEvent(new CustomEvent('open-selection-link-menu'));
          return;
        }
      }
    }

    // Enter key: Split block or create new block below at exact visual cursor position
    if (e.key === 'Enter' && !e.shiftKey && !e.metaKey && !e.ctrlKey) {
      if (onEnterPress) {
        e.preventDefault();
        e.stopPropagation();
        let startOffset = 0;
        let endOffset = 0;
        let splitMarkdown: { beforeContent: string; afterContent: string } | undefined;
        const el = elementRef.current;
        if (el) {
          const fullMd = domToMarkdown(el);
          const hasVisibleFragmentContent = (container: HTMLElement): boolean => {
            const visibleText = (container.textContent || '').replace(/[\u200B\uFEFF\u00A0\s]/g, '');
            if (visibleText.length > 0) return true;
            return Boolean(container.querySelector('img, table, [data-latex-math], [data-markdown-image], hr'));
          };

          try {
            const sel = window.getSelection();
            if (sel && sel.rangeCount > 0 && el.contains(sel.getRangeAt(0).commonAncestorContainer)) {
              const range = sel.getRangeAt(0);

              const preCaretStart = range.cloneRange();
              preCaretStart.selectNodeContents(el);
              preCaretStart.setEnd(range.startContainer, range.startOffset);
              startOffset = preCaretStart.toString().length;

              const preCaretEnd = range.cloneRange();
              preCaretEnd.selectNodeContents(el);
              preCaretEnd.setEnd(range.endContainer, range.endOffset);
              endOffset = preCaretEnd.toString().length;

              const beforeRange = document.createRange();
              beforeRange.setStart(el, 0);
              beforeRange.setEnd(range.startContainer, range.startOffset);
              const beforeDiv = document.createElement('div');
              beforeDiv.appendChild(beforeRange.cloneContents());

              const afterRange = document.createRange();
              afterRange.setStart(range.endContainer, range.endOffset);
              afterRange.setEnd(el, el.childNodes.length);
              const afterDiv = document.createElement('div');
              afterDiv.appendChild(afterRange.cloneContents());

              const hasBefore = hasVisibleFragmentContent(beforeDiv);
              const hasAfter = hasVisibleFragmentContent(afterDiv);

              let beforeMd: string;
              let afterMd: string;

              if (!hasAfter) {
                // Caret is at the end of the block — keep entire block intact and start a completely empty next block
                beforeMd = range.collapsed ? fullMd : domToMarkdown(beforeDiv);
                afterMd = '';
              } else if (!hasBefore) {
                // Caret is at the very beginning of the block — empty before, move full content cleanly into next block
                beforeMd = '';
                afterMd = range.collapsed ? fullMd : domToMarkdown(afterDiv);
              } else {
                beforeMd = domToMarkdown(beforeDiv);
                afterMd = domToMarkdown(afterDiv).replace(/^\n+/, '');
              }

              splitMarkdown = {
                beforeContent: beforeMd,
                afterContent: afterMd,
              };

              el.innerHTML = beforeMd
                ? sanitizeRichHtml(markdownToRichHtml(beforeMd, { disableStandaloneCenter: /^h[1-6]$/i.test(tagName) }))
                : '';
              lastEmittedValueRef.current = beforeMd;
              lastSyncedValueRef.current = beforeMd;
              hasUserEditedRef.current = false;
            } else {
              // Safe fallback when selection isn't resolvable: NEVER steal the previous block into the next block
              splitMarkdown = {
                beforeContent: fullMd,
                afterContent: '',
              };
              startOffset = fullMd.length;
              endOffset = fullMd.length;
            }
          } catch {
            splitMarkdown = {
              beforeContent: fullMd,
              afterContent: '',
            };
            startOffset = fullMd.length;
            endOffset = fullMd.length;
          }
        }
        onEnterPress(e, startOffset, endOffset, splitMarkdown);
        return;
      }
    }

    // Backspace key: Merge or remove empty block
    if (e.key === 'Backspace' && !e.shiftKey && !e.metaKey && !e.ctrlKey) {
      const el = elementRef.current;
      if (el && onBackspaceAtStart) {
        const textLen = el.innerText.replace(/[\n\r]/g, '').trim().length;
        if (textLen === 0) {
          e.preventDefault();
          e.stopPropagation();
          onBackspaceAtStart(e);
          return;
        }

        try {
          const sel = window.getSelection();
          if (sel && sel.rangeCount > 0 && sel.isCollapsed && el.contains(sel.getRangeAt(0).commonAncestorContainer)) {
            const range = sel.getRangeAt(0);
            const preCaret = range.cloneRange();
            preCaret.selectNodeContents(el);
            preCaret.setEnd(range.startContainer, range.startOffset);
            if (preCaret.toString().length === 0) {
              e.preventDefault();
              e.stopPropagation();
              onBackspaceAtStart(e);
              return;
            }
          }
        } catch (err) {}
      }
    }

    if (onKeyDown) {
      onKeyDown(e);
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLElement>) => {
    const htmlData = e.clipboardData?.getData('text/html') || '';
    const plainText = e.clipboardData?.getData('text/plain') || '';
    const hasSubstantialText =
      plainText.trim().length > 20 ||
      /<(?:p|h[1-6]|ul|ol|li|pre|table|blockquote|a)\b/i.test(htmlData);

    // 1. Check for standalone binary image in clipboard (when no accompanying rich HTML/text)
    const items = e.clipboardData?.items;
    if (!hasSubstantialText && items && items.length > 0) {
      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        if (item.type.indexOf('image') !== -1) {
          const file = item.getAsFile();
          if (file) {
            e.preventDefault();
            e.stopPropagation();
            const reader = new FileReader();
            reader.onload = (loadEvt) => {
              const dataUrl = loadEvt.target?.result as string;
              if (dataUrl) {
                if (onPasteImage) {
                  onPasteImage(dataUrl, file);
                } else if (onPaste) {
                  onPaste(e);
                }
              }
            };
            reader.readAsDataURL(file);
            return;
          }
        }
      }
    }

    // 2. Delegate to onPaste prop (e.g. handleSmartPaste for multi-block / image expansion)
    if (onPaste) {
      onPaste(e);
      if (e.defaultPrevented) return;
    }

    // 3. Smart paste handler: preserves full ChatGPT/KaTeX output, equations, and images into this single paragraph block
    e.preventDefault();
    e.stopPropagation();

    let contentToInsert = '';

    const htmlHasRichStructures =
      !!htmlData &&
      (/<(table|sup|sub|pre|code|h[1-6]|img|picture|a|blockquote|mjx-container|math-inline|math-block)\b/i.test(htmlData) ||
        htmlData.includes('katex') ||
        htmlData.includes('math/tex') ||
        htmlData.includes('annotation') ||
        htmlData.includes('data-latex-math') ||
        htmlData.includes('data-math'));

    const htmlHasDomOnlySemantics =
      !!htmlData &&
      (/<(table|sup|sub|img|picture|annotation|mjx-container|math-inline|math-block)\b/i.test(htmlData) ||
        (/<a\b[^>]*href=["']https?:\/\//i.test(htmlData) && !/https?:\/\//i.test(plainText)) ||
        htmlData.includes('katex') ||
        htmlData.includes('math/tex') ||
        htmlData.includes('data-latex-math') ||
        htmlData.includes('data-math'));

    const plainHasExplicitMarkdown =
      !!plainText &&
      (plainText.includes('```') ||
        plainText.includes("'''") ||
        /(?:^|\n)\s*#{1,6}\s+\S/.test(plainText) ||
        /\$\$[\s\S]+?\$\$/.test(plainText) ||
        /\*\*[^*\n]+\*\*/.test(plainText) ||
        plainText.split(/\r?\n/).some((l) => isMarkdownTableSeparatorLine(l)));

    if (plainHasExplicitMarkdown && !htmlHasDomOnlySemantics) {
      contentToInsert = normalizeMarkdownTables(normalizeLatexDelimiters(plainText));
    } else if (
      htmlData &&
      (isChatGptOrSingleNoteHtml(htmlData) ||
        htmlHasRichStructures ||
        htmlData.includes('<p') ||
        htmlData.includes('<ul') ||
        htmlData.includes('<ol'))
    ) {
      contentToInsert = convertHtmlToSingleMarkdown(htmlData);
    }

    if (!contentToInsert && plainText) {
      contentToInsert = normalizeMarkdownTables(normalizeLatexDelimiters(plainText));
    } else if (contentToInsert) {
      contentToInsert = normalizeMarkdownTables(normalizeLatexDelimiters(contentToInsert));
    }

    if (!contentToInsert) {
      contentToInsert = plainText || htmlData;
    }

    // For headings (h1, h2, h3), collapse newlines into single spaces so it remains a single clean header line
    const isHeadingTag = /^h[1-6]$/i.test(tagName);
    if (isHeadingTag) {
      contentToInsert = contentToInsert.replace(/[\r\n\t]+/g, ' ').trim();
    }

    const el = elementRef.current;
    if (!el) {
      hasUserEditedRef.current = false;
      lastEmittedValueRef.current = contentToInsert;
      lastSyncedValueRef.current = contentToInsert;
      latestOnChangeRef.current(contentToInsert);
      return;
    }

    const collapseCaretToEnd = (container: HTMLElement) => {
      try {
        const sel = window.getSelection();
        if (!sel) return;
        const range = document.createRange();
        range.selectNodeContents(container);
        range.collapse(false);
        sel.removeAllRanges();
        sel.addRange(range);
      } catch {
        // Ignore selection placement error
      }
    };

    // If block is currently empty, set formatted rich HTML and save exact clean Markdown directly
    if (!el.innerText.trim() && !el.querySelector('[data-latex-math], img, table, pre, hr')) {
      try {
        el.innerHTML = sanitizeRichHtml(
          markdownToRichHtml(contentToInsert, {
            disableStandaloneCenter: isHeadingTag,
          })
        );
      } catch {
        el.innerText = contentToInsert;
      }
      collapseCaretToEnd(el);
      hasUserEditedRef.current = false;
      lastEmittedValueRef.current = contentToInsert;
      lastSyncedValueRef.current = contentToInsert;
      latestOnChangeRef.current(contentToInsert);
      reportSelection();
      return;
    }

    // Non-empty block: split DOM around current selection with sentinel markers so exact spacing around cursor stays intact,
    // merge everything into this SAME block, render formatted rich HTML, and emit immediately.
    let beforeMd = '';
    let afterMd = '';
    let splitSucceeded = false;

    try {
      const sel = window.getSelection();
      if (sel && sel.rangeCount > 0 && el.contains(sel.getRangeAt(0).commonAncestorContainer)) {
        const range = sel.getRangeAt(0);

        const beforeRange = document.createRange();
        beforeRange.setStart(el, 0);
        beforeRange.setEnd(range.startContainer, range.startOffset);
        const beforeDiv = document.createElement('div');
        beforeDiv.appendChild(beforeRange.cloneContents());
        beforeDiv.appendChild(document.createTextNode('ZXQPASTEEND'));
        const rawBefore = domToMarkdown(beforeDiv);
        beforeMd = rawBefore.endsWith('ZXQPASTEEND')
          ? rawBefore.slice(0, -'ZXQPASTEEND'.length)
          : rawBefore.replace(/ZXQPASTEEND/g, '');

        const afterRange = document.createRange();
        afterRange.setStart(range.endContainer, range.endOffset);
        afterRange.setEnd(el, el.childNodes.length);
        const afterDiv = document.createElement('div');
        afterDiv.appendChild(document.createTextNode('ZXQPASTESTART'));
        afterDiv.appendChild(afterRange.cloneContents());
        const rawAfter = domToMarkdown(afterDiv);
        afterMd = rawAfter.startsWith('ZXQPASTESTART')
          ? rawAfter.slice('ZXQPASTESTART'.length)
          : rawAfter.replace(/ZXQPASTESTART/g, '');

        splitSucceeded = true;
      }
    } catch {
      splitSucceeded = false;
    }

    if (!splitSucceeded) {
      beforeMd = domToMarkdown(el);
      afterMd = '';
    }

    let mergedMd = '';
    let pastedEndPrefix = '';
    if (isHeadingTag) {
      pastedEndPrefix = `${beforeMd}${contentToInsert}`;
      mergedMd = `${pastedEndPrefix}${afterMd}`;
    } else {
      const trimmedPaste = contentToInsert.replace(/^\n+|\n+$/g, '');
      const startsWithBlockStructure =
        contentToInsert.includes('\n') ||
        /^(?:#{1,6}\s|\||>\s|```|'''|\$\$|!\[|[-*]\s|\d+\.\s|---)/m.test(trimmedPaste);

      let joinBefore = '';
      if (beforeMd && startsWithBlockStructure) {
        if (!beforeMd.endsWith('\n')) joinBefore = '\n\n';
        else if (!beforeMd.endsWith('\n\n')) joinBefore = '\n';
      }
      const pasteSegment = startsWithBlockStructure ? trimmedPaste : contentToInsert;

      let joinAfter = '';
      if (afterMd && startsWithBlockStructure) {
        if (!afterMd.startsWith('\n')) joinAfter = '\n\n';
        else if (!afterMd.startsWith('\n\n')) joinAfter = '\n';
      }

      pastedEndPrefix = `${beforeMd}${joinBefore}${pasteSegment}`;
      mergedMd = `${pastedEndPrefix}${joinAfter}${afterMd}`;
    }

    try {
      el.innerHTML = mergedMd
        ? sanitizeRichHtml(markdownToRichHtml(mergedMd, { disableStandaloneCenter: isHeadingTag }))
        : '';
    } catch {
      el.innerText = mergedMd;
    }

    if (!afterMd) {
      collapseCaretToEnd(el);
    } else {
      try {
        const measureDiv = document.createElement('div');
        measureDiv.innerHTML = pastedEndPrefix
          ? sanitizeRichHtml(markdownToRichHtml(pastedEndPrefix, { disableStandaloneCenter: isHeadingTag }))
          : '';
        const targetOffset = (measureDiv.textContent || '').length;
        const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
        let remaining = targetOffset;
        let placed = false;
        let node = walker.nextNode() as Text | null;
        while (node) {
          const len = node.nodeValue?.length || 0;
          if (remaining <= len) {
            const sel = window.getSelection();
            if (sel) {
              const r = document.createRange();
              r.setStart(node, Math.max(0, remaining));
              r.collapse(true);
              sel.removeAllRanges();
              sel.addRange(r);
              placed = true;
            }
            break;
          }
          remaining -= len;
          node = walker.nextNode() as Text | null;
        }
        if (!placed) collapseCaretToEnd(el);
      } catch {
        collapseCaretToEnd(el);
      }
    }

    hasUserEditedRef.current = false;
    lastEmittedValueRef.current = mergedMd;
    lastSyncedValueRef.current = mergedMd;
    latestOnChangeRef.current(mergedMd);
    reportSelection();
  };

  const Component = tagName as any;

  return (
    <>
      <Component
        id={id}
        ref={elementRef}
        contentEditable
        suppressContentEditableWarning
        onInput={handleInput}
        onClick={handleClick}
        onContextMenu={handleContextMenu}
        onSelect={reportSelection}
        onKeyUp={reportSelection}
        onMouseUp={reportSelection}
        onPaste={handlePaste}
        onCompositionStart={() => { isComposingRef.current = true; }}
        onCompositionEnd={() => {
          isComposingRef.current = false;
          handleInput();
        }}
        onFocus={() => {
          if (onFocus) onFocus();
          reportSelection();
        }}
        onKeyDown={handleKeyDownInternal}
        onBlur={(e) => {
          isComposingRef.current = false;
          reportSelection();
          const el = elementRef.current;
          if (el) {
            const markdown = domToMarkdown(el);
            const hadEdit = hasUserEditedRef.current || markdown !== lastEmittedValueRef.current;
            if (markdown !== lastEmittedValueRef.current) {
              lastEmittedValueRef.current = markdown;
              lastSyncedValueRef.current = markdown;
              latestOnChangeRef.current(markdown);
            }
            if (hadEdit) {
              latestOnFlushCommitRef.current?.(markdown);
            }
            hasUserEditedRef.current = false;
          }
          if (onBlur) onBlur(e);
        }}
        data-placeholder={placeholder}
        style={{
          fontSize: fontSize || undefined,
          fontFamily: fontFamily || undefined,
          ...style,
        }}
        className={`select-text cursor-text outline-none whitespace-pre-wrap min-h-[1.5em] focus:outline-none [&_b]:font-semibold [&_b]:text-slate-900 dark:[&_b]:text-white [&_strong]:font-semibold [&_strong]:text-slate-900 dark:[&_strong]:text-white empty:before:content-[attr(data-placeholder)] empty:before:text-neutral-400 dark:empty:before:text-neutral-500 empty:before:italic empty:before:select-none ${className}`}
      />

      {contextMenu && (
        <div
          className="fixed z-50 bg-[#1a1b1e] border border-neutral-700 text-white rounded-2xl p-1.5 shadow-2xl w-60 text-xs animate-in fade-in zoom-in-95 duration-150 select-none"
          style={{
            left: Math.min(contextMenu.x, window.innerWidth - 250),
            top: Math.min(contextMenu.y, window.innerHeight - 200),
          }}
          onClick={(e) => e.stopPropagation()}
        >
          <div className="px-2.5 py-1.5 border-b border-neutral-800 text-[10px] font-bold text-amber-400 uppercase tracking-wider flex items-center justify-between">
            <span>LaTeX Equation Menu</span>
            <Code className="w-3.5 h-3.5 text-neutral-500" />
          </div>

          <button
            onClick={(e) => {
              e.stopPropagation();
              const { math, isDisplay } = contextMenu;
              setContextMenu(null);
              const textToCopy = isDisplay ? `$$${math}$$` : `$${math}$`;
              navigator.clipboard.writeText(textToCopy);
              setToastMessage('Copy LaTeX');
              setTimeout(() => setToastMessage(null), 2000);
            }}
            className="w-full text-left px-2.5 py-2 hover:bg-neutral-800 rounded-xl flex items-center gap-2.5 text-neutral-200 hover:text-white transition-colors cursor-pointer"
          >
            <Copy className="w-3.5 h-3.5 text-indigo-400" />
            <span>Copy LaTeX</span>
          </button>

          <button
            onClick={(e) => {
              e.stopPropagation();
              const { math, isDisplay, anchorRect } = contextMenu;
              setContextMenu(null);
              if (onChipClick) onChipClick(math, isDisplay, anchorRect);
            }}
            className="w-full text-left px-2.5 py-2 hover:bg-neutral-800 rounded-xl flex items-center gap-2.5 text-neutral-200 hover:text-white transition-colors cursor-pointer"
          >
            <Edit3 className="w-3.5 h-3.5 text-indigo-400" />
            <span>Edit Formula</span>
          </button>

          <button
            onClick={(e) => {
              e.stopPropagation();
              const { math } = contextMenu;
              setContextMenu(null);
              const plain = math.replace(/\\[a-zA-Z]+/g, '').replace(/[\{\}\_]/g, ' ').trim();
              navigator.clipboard.writeText(plain);
              setToastMessage('Converted to Text & Copied');
              setTimeout(() => setToastMessage(null), 2000);
            }}
            className="w-full text-left px-2.5 py-2 hover:bg-neutral-800 rounded-xl flex items-center gap-2.5 text-neutral-200 hover:text-white transition-colors cursor-pointer"
          >
            <FileText className="w-3.5 h-3.5 text-cyan-400" />
            <span>Convert to Text</span>
          </button>

          <button
            onClick={(e) => {
              e.stopPropagation();
              const { math, isDisplay } = contextMenu;
              setContextMenu(null);
              try {
                const sanitized = sanitizeLatexCandidate(math);
                // Validate formula renders cleanly before copying
                katex.renderToString(prepareLatexForKatex(sanitized), {
                  displayMode: isDisplay || requiresDisplayMode(sanitized),
                  throwOnError: false,
                });
                const textToCopy = isDisplay ? `$$${math}$$` : `$${math}$`;
                navigator.clipboard.writeText(textToCopy);
                setToastMessage('Copy as Image (Copied formula)');
                setTimeout(() => setToastMessage(null), 2000);
              } catch (err) {
                setToastMessage('Copied LaTeX formula');
                setTimeout(() => setToastMessage(null), 2000);
              }
            }}
            className="w-full text-left px-2.5 py-2 hover:bg-neutral-800 rounded-xl flex items-center gap-2.5 text-neutral-200 hover:text-white transition-colors cursor-pointer"
          >
            <ImageIcon className="w-3.5 h-3.5 text-emerald-400" />
            <span>Copy as Image</span>
          </button>
        </div>
      )}

      {toastMessage && (
        <span className="fixed bottom-6 right-6 z-50 bg-neutral-900 border border-emerald-500/60 text-emerald-300 text-xs font-bold px-3.5 py-2 rounded-xl shadow-2xl flex items-center gap-2 animate-in fade-in slide-in-from-bottom-2 duration-200">
          <Check className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{toastMessage}</span>
        </span>
      )}
    </>
  );
};
