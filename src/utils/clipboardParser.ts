import { ContentBlock, BlockType, TableDataStructure, CodeLanguage, CalloutType } from '../types';
import {
  detectCodeLanguage,
  isPlainTextContent,
  mapLanguageToBlockCodeLanguage,
} from './codeLanguageUtils';
import { isNaturalLanguageText, sanitizeLatexCandidate } from './latexRepair';
import {
  cleanCopiedUrl,
  extractMarkdownLinksFromText,
  findClosingParenIndex,
  getUrlHostname,
  isLikelyImageUrl,
  isSafeExternalUrl,
  isSafeImageUrl,
  normalizeCopiedUrl,
  parseMarkdownDestination,
} from './linkUtils';

export interface ParsedClipboardResult {
  blocks: Partial<ContentBlock>[];
  type: 'table' | 'code' | 'document' | 'plain' | 'diagram';
  hasBlobImages?: boolean;
}

export interface ExtractedClipboardImageMeta {
  sourceUrl?: string;
  sourceTitle?: string;
  caption?: string;
}

const KNOWN_CODE_LANG_TOKENS = new Set([
  'python', 'py', 'python3',
  'cpp', 'c++', 'cxx', 'cc',
  'c',
  'javascript', 'js', 'node', 'jsx',
  'typescript', 'ts', 'tsx',
  'rust', 'rs',
  'cuda', 'cu',
  'go', 'golang',
  'verilog', 'v', 'sv', 'systemverilog',
  'html', 'css', 'json', 'sql', 'bash', 'sh', 'shell', 'zsh', 'yaml', 'yml', 'xml', 'java',
  'mermaid', 'mindmap', 'chart', 'code', 'plaintext', 'text', 'txt',
]);

export function isKnownCodeLangToken(token?: string): boolean {
  if (!token) return false;
  return KNOWN_CODE_LANG_TOKENS.has(token.trim().toLowerCase());
}

export function mapCodeLanguageToken(rawLang?: string, fallback: CodeLanguage = 'python'): CodeLanguage {
  if (!rawLang) return fallback;
  const langStr = rawLang.trim().toLowerCase();
  if (langStr === 'py' || langStr === 'python' || langStr === 'python3') return 'python';
  if (langStr === 'cpp' || langStr === 'c++' || langStr === 'cxx' || langStr === 'cc') return 'cpp';
  if (langStr === 'c') return 'c';
  if (langStr === 'rust' || langStr === 'rs') return 'rust';
  if (langStr === 'cuda' || langStr === 'cu') return 'cuda';
  if (langStr === 'go' || langStr === 'golang') return 'go';
  if (langStr === 'verilog' || langStr === 'v' || langStr === 'sv' || langStr === 'systemverilog') return 'verilog';
  if (['javascript', 'js', 'node', 'jsx', 'typescript', 'ts', 'tsx', 'html', 'css', 'json', 'sql'].includes(langStr)) {
    return 'javascript';
  }
  if (['python', 'cpp', 'rust', 'cuda', 'javascript', 'c', 'go', 'verilog'].includes(langStr)) {
    return langStr as CodeLanguage;
  }
  return fallback;
}

/**
 * Checks if a paragraph/prompt string is an interactive code-block start command
 * (supports `, ```, ''', '', and single-quote ' / 'lang).
 */
export function extractCodeBlockStartCommand(
  rawText: string,
  mode: 'enter' | 'prefix'
): { language: CodeLanguage; remainingContent: string } | null {
  if (!rawText) return null;

  if (mode === 'enter') {
    const trimmed = rawText.trim();
    // 1. Triple backticks or triple single/smart quotes: ```python, ''', '''cpp, ‘’’js
    const tripleMatch = trimmed.match(/^(?:```|['‘’′ʼ]{3,})([a-zA-Z0-9_+#-]*)$/);
    if (tripleMatch) {
      const langToken = tripleMatch[1] || '';
      if (!langToken || isKnownCodeLangToken(langToken) || trimmed.startsWith('```') || /^['‘’′ʼ]{3,}/.test(trimmed)) {
        return {
          language: langToken ? mapCodeLanguageToken(langToken, 'python') : ('' as CodeLanguage),
          remainingContent: '',
        };
      }
    }

    // 2. Single quote alone (') or single quote + known language ('python, 'cpp, 'c, 'js)
    const singleMatch = trimmed.match(/^['‘’′ʼ]([a-zA-Z0-9_+#-]*)$/);
    if (singleMatch) {
      const langToken = (singleMatch[1] || '').toLowerCase();
      if (langToken === '' || isKnownCodeLangToken(langToken)) {
        return {
          language: langToken ? mapCodeLanguageToken(langToken, 'python') : ('' as CodeLanguage),
          remainingContent: '',
        };
      }
    }
    return null;
  }

  // mode === 'prefix': triggered while typing Space / Tab / Newline at start of paragraph
  const prefixMatch = rawText.match(/^(?:```|['‘’′ʼ]{3,})([a-zA-Z0-9_+#-]*)([ \t]+|\r?\n)([\s\S]*)$/);
  if (prefixMatch) {
    const langToken = (prefixMatch[1] || '').toLowerCase();
    const sep = prefixMatch[2];
    const rest = prefixMatch[3] || '';
    const isNewline = /\n/.test(sep);
    if (langToken === '' || isKnownCodeLangToken(langToken) || isNewline) {
      // Strip trailing closing fence if already present in pasted content
      const cleanRest = rest.replace(/\r?\n\s*(?:```|['‘’′ʼ]{3,})\s*$/, '');
      const resolvedLang = langToken
        ? mapCodeLanguageToken(langToken, 'python')
        : cleanRest.trim()
        ? mapLanguageToBlockCodeLanguage(detectCodeLanguage(cleanRest))
        : ('' as CodeLanguage);
      return {
        language: resolvedLang,
        remainingContent: cleanRest,
      };
    }
  }

  // Also allow standalone ' or 'lang followed immediately by a newline & code
  const singleNewlineMatch = rawText.match(/^['‘’′ʼ]([a-zA-Z0-9_+#-]*)\r?\n([\s\S]+)$/);
  if (singleNewlineMatch) {
    const langToken = (singleNewlineMatch[1] || '').toLowerCase();
    const rest = singleNewlineMatch[2] || '';
    // Only auto-convert single-quote + newline if closed with standalone ' at end
    if ((langToken === '' || isKnownCodeLangToken(langToken)) && /\r?\n\s*['‘’′ʼ]\s*$/.test(rest)) {
      const cleanRest = rest.replace(/\r?\n\s*['‘’′ʼ]\s*$/, '');
      const resolvedLang = langToken
        ? mapCodeLanguageToken(langToken, 'python')
        : mapLanguageToBlockCodeLanguage(detectCodeLanguage(cleanRest));
      return {
        language: resolvedLang,
        remainingContent: cleanRest,
      };
    }
  }

  return null;
}

/**
 * Normalizes single-quote (') and triple-single-quote (''') code fences into standard ``` Markdown fences
 * while preserving Python triple-quoted docstrings inside existing ``` blocks and normal English apostrophes.
 */
export function normalizeCodeFences(text: string): string {
  if (!text) return '';
  if (!/['‘’′ʼ]/.test(text)) return text;

  const lines = text.split(/\r?\n/);
  const output: string[] = [];
  let inBacktickFence = false;
  let quoteFenceType: 'triple' | 'single' | null = null;
  let hasClosingTripleAhead = false;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();

    if (inBacktickFence) {
      output.push(line);
      if (/^```/.test(trimmed)) {
        inBacktickFence = false;
      }
      continue;
    }

    if (quoteFenceType === 'triple') {
      if (/^['‘’′ʼ]{3,}\s*$/.test(trimmed)) {
        output.push('```');
        quoteFenceType = null;
      } else if (!hasClosingTripleAhead && /['‘’′ʼ]{3,}\s*$/.test(trimmed)) {
        const beforeClose = line.replace(/['‘’′ʼ]{3,}\s*$/, '');
        if (beforeClose) output.push(beforeClose);
        output.push('```');
        quoteFenceType = null;
      } else {
        output.push(line);
      }
      continue;
    }

    if (quoteFenceType === 'single') {
      if (/^['‘’′ʼ]$/.test(trimmed)) {
        output.push('```');
        quoteFenceType = null;
      } else {
        output.push(line);
      }
      continue;
    }

    // Standard backtick fence start
    if (/^```/.test(trimmed)) {
      const singleLineBacktick = /^```[^`\n]+```$/.test(trimmed);
      output.push(line);
      if (!singleLineBacktick) {
        inBacktickFence = true;
      }
      continue;
    }

    // 1. Standalone single-line triple-quote code: '''some code''' -> fenced block
    const singleLineTriple = trimmed.match(/^['‘’′ʼ]{3,}([^\n]+?)['‘’′ʼ]{3,}$/);
    if (singleLineTriple) {
      const inner = singleLineTriple[1].trim();
      output.push('```');
      output.push(inner);
      output.push('```');
      continue;
    }

    // 2. Opening triple single-quote fence: '''python or ''' (or smart quotes)
    const openTriple = trimmed.match(/^['‘’′ʼ]{3,}\s*([a-zA-Z0-9_+#-]*)\s*$/);
    if (openTriple) {
      const lang = openTriple[1] || '';
      hasClosingTripleAhead = lines.slice(i + 1).some((l) => /^['‘’′ʼ]{3,}\s*$/.test(l.trim()));
      output.push(`\`\`\`${lang}`);
      quoteFenceType = 'triple';
      continue;
    }

    // 2b. Opening triple single-quote followed on same line by code: '''python print(1) ... closing ''' on later line
    const openTripleWithInlineCode = trimmed.match(/^['‘’′ʼ]{3,}([a-zA-Z0-9_+#-]*)[ \t]+(.+)$/);
    if (openTripleWithInlineCode) {
      const maybeLang = openTripleWithInlineCode[1] || '';
      const hasCloser = lines.slice(i + 1).some((l) => /^['‘’′ʼ]{3,}\s*$/.test(l.trim()));
      if (hasCloser) {
        if (!maybeLang || isKnownCodeLangToken(maybeLang)) {
          output.push(`\`\`\`${maybeLang}`);
          output.push(openTripleWithInlineCode[2]);
        } else {
          output.push('```');
          output.push(`${maybeLang} ${openTripleWithInlineCode[2]}`);
        }
        hasClosingTripleAhead = true;
        quoteFenceType = 'triple';
        continue;
      }
    }

    // 3. Standalone single-quote line fence: ' or 'python closed later by a standalone ' line
    const openSingle = trimmed.match(/^['‘’′ʼ]([a-zA-Z0-9_+#-]*)$/);
    if (openSingle) {
      const maybeLang = (openSingle[1] || '').toLowerCase();
      if (maybeLang === '' || isKnownCodeLangToken(maybeLang)) {
        const closingIdx = lines.findIndex((l, idx) => idx > i && /^['‘’′ʼ]$/.test(l.trim()));
        if (closingIdx !== -1 && closingIdx > i + 1) {
          output.push(`\`\`\`${maybeLang}`);
          quoteFenceType = 'single';
          continue;
        }
      }
    }

    // 4. Inline triple single-quotes inside prose: Use '''x = 1''' -> Use `x = 1`
    const replacedInline = line.replace(/['‘’′ʼ]{3}([^\n]+?)['‘’′ʼ]{3}/g, (_, codeInner) => `\`${codeInner}\``);
    output.push(replacedInline);
  }

  return output.join('\n');
}

/**
 * Universal Smart Clipboard Parser for Jottings
 * Parses Mermaid/SVG diagrams, Excel/Sheets/Markdown tables, Google Colab/VS Code/GitHub code, and Google Docs/Word HTML into native Jottings blocks.
 */
export function parseClipboardData(clipboardData: DataTransfer): ParsedClipboardResult | null {
  const htmlData = clipboardData.getData('text/html');
  const plainText = clipboardData.getData('text/plain');

  if (!htmlData && !plainText) return null;

  // 0. Check for Mermaid or SVG Architecture / Flow Diagrams
  if (plainText && isMermaidDiagram(plainText)) {
    const diagramBlock = parseMermaidDiagram(plainText);
    if (diagramBlock) {
      return {
        blocks: [diagramBlock],
        type: 'diagram',
      };
    }
  }

  if ((plainText && isSvgDiagram(plainText)) || (htmlData && isSvgDiagram(htmlData))) {
    const diagramBlock = parseSvgDiagram(plainText || htmlData);
    if (diagramBlock) {
      return {
        blocks: [diagramBlock],
        type: 'diagram',
      };
    }
  }

  // 1. Check for standalone HTML <table> (Excel, Google Sheets, pure web tables).
  // If the HTML also contains surrounding prose, headings, or lists (e.g. copied AI chat response),
  // fall through to unified HTML-to-Markdown conversion so surrounding text & tables are both preserved!
  if (htmlData && (htmlData.toLowerCase().includes('<table') || htmlData.toLowerCase().includes('<tr') || htmlData.toLowerCase().includes('<td'))) {
    let isStandaloneTable = true;
    try {
      const parser = new DOMParser();
      const doc = parser.parseFromString(htmlData, 'text/html');
      const tables = doc.querySelectorAll('table');
      if (tables.length > 0) {
        const cloneBody = doc.body.cloneNode(true) as HTMLElement;
        cloneBody.querySelectorAll('table').forEach((t) => t.remove());
        // Strip Google Sheets / Excel style or Gemini Export-to-Sheets UI noise
        cloneBody.querySelectorAll('style, script, button, svg').forEach((el) => el.remove());
        const remainingText = (cloneBody.textContent || '')
          .replace(/export to sheets/gi, '')
          .replace(/\s+/g, ' ')
          .trim();
        const hasStructuredOuterContent =
          Boolean(cloneBody.querySelector('h1, h2, h3, h4, h5, h6, ul, ol, pre, blockquote, img')) ||
          remainingText.length > 24;
        if (hasStructuredOuterContent) {
          isStandaloneTable = false;
        }
      }
    } catch {
      // Fallback to treating as standalone table
    }

    if (isStandaloneTable) {
      const tableBlock = parseHtmlTable(htmlData);
      if (tableBlock) {
        return {
          blocks: [tableBlock],
          type: 'table',
        };
      }
    }
  }

  // 2. Check for Markdown Table in Plain Text (| col 1 | col 2 |)
  if (plainText && isMarkdownTable(plainText)) {
    const tableBlock = parseMarkdownTable(plainText);
    if (tableBlock) {
      return {
        blocks: [tableBlock],
        type: 'table',
      };
    }
  }

  // 3. Check for Plain TSV / CSV Data (Excel, Sheets, Numbers)
  if (plainText && isTsvOrCsvData(plainText)) {
    const tableBlock = parseTsvOrCsvText(plainText);
    if (tableBlock) {
      return {
        blocks: [tableBlock],
        type: 'table',
      };
    }
  }

  // 4. Check for Google Colab / VS Code / GitHub / Markdown Code Blocks or Code syntax
  if (isCodeContent(plainText, htmlData)) {
    const codeBlock = parseCodeContent(plainText, htmlData);
    if (codeBlock) {
      return {
        blocks: [codeBlock],
        type: 'code',
      };
    }
  }

  // 5. Check for ChatGPT, Gemini, Claude, or Rich Markdown in HTML or Plain Text
  let htmlExtract: HtmlClipboardExtraction | null = null;
  let rawMarkdown = '';
  const hasRichHtmlStructures =
    Boolean(htmlData) &&
    /(katex|math\/tex|<annotation|<table|<sup\b|<sub\b|<code\b|<pre\b|<h[1-6]\b|<ul\b|<ol\b|<strong\b|<b\b|<img\b|<picture\b|<a\b)/i.test(
      htmlData
    );

  if (htmlData && (isChatGptOrSingleNoteHtml(htmlData) || hasRichHtmlStructures)) {
    htmlExtract = extractHtmlClipboardContent(htmlData);
    rawMarkdown = htmlExtract.markdown;
  }

  // If plainText explicitly contains raw Markdown source (fences, bold markers, headings, $$ or separator tables)
  // AND doesn't discard rich HTML tables/math/code/images/links that Chrome stripped in text/plain, prefer plainText.
  const normalizedPlainForCheck = plainText ? normalizeCodeFences(plainText) : '';
  const plainHasExplicitMarkdownSyntax =
    Boolean(plainText) &&
    (normalizedPlainForCheck.includes('```') ||
      plainText.includes("'''") ||
      /(?:^|\n)#{1,6}\s+/.test(plainText) ||
      /\$\$[\s\S]+?\$\$/.test(plainText) ||
      /\*\*[^*\n]+\*\*/.test(plainText) ||
      /\|[\s:|\-]+\|/.test(plainText) ||
      plainText.includes('- [ ]') ||
      /!\[[^\]]*\]\([^)]+\)/.test(plainText));

  if (plainHasExplicitMarkdownSyntax) {
    const htmlHasLinksPlainStripped =
      Boolean(htmlExtract?.identifiedLinks.length) &&
      htmlExtract!.identifiedLinks.some((lnk) => !plainText.includes(lnk.url));

    const htmlHasThingsPlainStripped =
      Boolean(rawMarkdown) &&
      ((Boolean(htmlExtract?.imageMetaByUrl.size) && !plainText.includes('![') && !/https?:\/\/\S+/i.test(plainText)) ||
        (rawMarkdown.includes('![') && !plainText.includes('![')) ||
        htmlHasLinksPlainStripped ||
        (/<table\b/i.test(htmlData) && !plainText.includes('|---') && !plainText.includes('| ---')) ||
        (/(?:<sup|<sub|katex|annotation)/i.test(htmlData) && !plainText.includes('$') && !plainText.includes('^')));

    if (!htmlHasThingsPlainStripped) {
      rawMarkdown = normalizedPlainForCheck || plainText;
    }
  } else if (!rawMarkdown && plainText && (isChatGptOrGeminiMarkdown(plainText) || /!\[[^\]]*\]\(|https?:\/\/\S+/i.test(plainText))) {
    rawMarkdown = normalizedPlainForCheck || plainText;
  }

  if (rawMarkdown) {
    const normalizedMd = normalizeMarkdownTables(normalizeLatexDelimiters(normalizeCodeFences(rawMarkdown)));
    const parsedMulti = parseMarkdownTextToBlocks(normalizedMd, {
      imageMetaByUrl: htmlExtract?.imageMetaByUrl,
      autoExtractImageLinks: true,
    });
    const containsImages =
      parsedMulti.some((b) => b.type === 'image') ||
      Boolean(htmlExtract?.imageMetaByUrl.size) ||
      Boolean(htmlExtract?.hasBlobImages);
    const containsStructuredNonParagraph = parsedMulti.some(
      (b) => b.type === 'table' || b.type === 'code' || b.type === 'diagram' || b.type === 'latex'
    );

    if ((containsImages || containsStructuredNonParagraph) && parsedMulti.length > 0) {
      return {
        blocks: parsedMulti,
        type: parsedMulti.length === 1 && parsedMulti[0].type === 'table' ? 'table' : 'document',
        hasBlobImages: htmlExtract?.hasBlobImages,
      };
    }

    return {
      blocks: [{ type: 'paragraph', content: normalizedMd }],
      type: 'plain',
    };
  }

  // 6. Check for Google Docs / MS Word Rich HTML Document Structure
  if (htmlData && isRichDocumentHtml(htmlData)) {
    const extracted = extractHtmlClipboardContent(htmlData);
    if (extracted.markdown) {
      const normalizedExtracted = normalizeMarkdownTables(extracted.markdown);
      const parsedMulti = parseMarkdownTextToBlocks(normalizedExtracted, {
        imageMetaByUrl: extracted.imageMetaByUrl,
        autoExtractImageLinks: true,
      });
      if (parsedMulti.some((b) => b.type === 'image' || b.type === 'table' || b.type === 'code' || b.type === 'diagram' || b.type === 'latex')) {
        return {
          blocks: parsedMulti,
          type: parsedMulti.length === 1 && parsedMulti[0].type === 'table' ? 'table' : 'document',
          hasBlobImages: extracted.hasBlobImages,
        };
      }
      return {
        blocks: [{ type: 'paragraph', content: normalizedExtracted }],
        type: 'plain',
      };
    }
  }

  // 7. Fallback: Parse Plain Text directly (splitting out any copied image URLs or Markdown tables into blocks)
  if (plainText) {
    const normalizedPlain = normalizeMarkdownTables(normalizeLatexDelimiters(plainText));
    const parsedPlain = parseMarkdownTextToBlocks(normalizedPlain, {
      autoExtractImageLinks: true,
    });
    if (parsedPlain.some((b) => b.type === 'image' || b.type === 'table')) {
      return {
        blocks: parsedPlain,
        type: parsedPlain.length === 1 && parsedPlain[0].type === 'table' ? 'table' : 'document',
      };
    }
    return {
      blocks: [{ type: 'paragraph', content: normalizedPlain }],
      type: 'plain',
    };
  }

  return null;
}

// Check if text is a Mermaid Diagram definition
export function isMermaidDiagram(text: string): boolean {
  if (!text) return false;
  const clean = normalizeCodeFences(text).trim();

  // Explicit ```mermaid or '''mermaid code fence
  if (/```mermaid\s*[\s\S]+?```/i.test(clean)) {
    return true;
  }

  // Strip initial comments
  const lines = clean.split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('%%'));
  if (lines.length === 0) return false;
  const firstLine = lines[0];

  const mermaidKeywords = [
    /^graph\s+(TD|TB|BT|RL|LR|default)/i,
    /^flowchart\s+(TD|TB|BT|RL|LR)/i,
    /^sequenceDiagram/i,
    /^classDiagram(-v2)?/i,
    /^stateDiagram(-v2)?/i,
    /^erDiagram/i,
    /^gantt/i,
    /^pie(\s+title|\s+showData)?/i,
    /^gitGraph/i,
    /^mindmap/i,
    /^quadrantChart/i,
    /^c4Context/i,
    /^c4Container/i,
    /^c4Component/i,
    /^requirementDiagram/i,
    /^journey/i,
    /^timeline/i,
    /^sankey-beta/i,
    /^block-beta/i,
  ];

  return mermaidKeywords.some((pattern) => pattern.test(firstLine));
}

export function parseMermaidDiagram(text: string): Partial<ContentBlock> | null {
  if (!text) return null;
  let cleanCode = normalizeCodeFences(text).trim();

  // Strip markdown code fences if wrapped in ```mermaid ... ``` or '''mermaid ... '''
  if (cleanCode.startsWith('```')) {
    cleanCode = cleanCode.replace(/^```(?:mermaid)?\s*\r?\n?/, '').replace(/\r?\n?```\s*$/, '').trim();
  }

  return {
    type: 'diagram',
    diagramType: 'mermaid',
    diagramCode: cleanCode,
    content: cleanCode,
  };
}

// Check if text or HTML is an SVG diagram
export function isSvgDiagram(text: string): boolean {
  if (!text) return false;
  const clean = text.trim();
  return /<svg[\s\S]*?<\/svg>/i.test(clean);
}

export function parseSvgDiagram(text: string): Partial<ContentBlock> | null {
  const match = text.match(/<svg[\s\S]*?<\/svg>/i);
  if (!match) return null;
  const svg = match[0];
  const dataUrl = `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;

  return {
    type: 'diagram',
    diagramType: 'freehand',
    freehandData: dataUrl,
    content: svg,
  };
}

export function isMarkdownTableSeparatorLine(line: string): boolean {
  const t = (line || '').trim();
  if (!t || !t.includes('|') || !t.includes('-')) return false;
  if (/[a-zA-Z0-9]/.test(t)) return false;
  if (!/^[\s|:\-]+$/.test(t)) return false;
  return (
    /^\|?\s*:?-{1,}:?\s*(?:\|\s*:?-{1,}:?\s*)+\|?$/.test(t) ||
    /^\|\s*:?-{2,}:?\s*\|$/.test(t)
  );
}

export function isMarkdownTableRowLine(line: string): boolean {
  const t = (line || '').trim();
  if (!t) return false;
  if (t.startsWith('>') || /^#{1,6}\s/.test(t) || t.startsWith('```') || t.startsWith('$$')) return false;
  if (t.startsWith('|')) {
    return t.slice(1).includes('|') || isMarkdownTableSeparatorLine(t);
  }
  return (t.match(/(?<!\\)\|/g) || []).length >= 1;
}

export function splitMarkdownTableCells(line: string): string[] {
  let cleanLine = (line || '').trim();
  if (cleanLine.startsWith('|')) cleanLine = cleanLine.slice(1);
  if (cleanLine.endsWith('|') && !cleanLine.endsWith('\\|')) cleanLine = cleanLine.slice(0, -1);

  const cells: string[] = [];
  let current = '';
  for (let i = 0; i < cleanLine.length; i++) {
    const ch = cleanLine[i];
    if (ch === '\\' && i + 1 < cleanLine.length && cleanLine[i + 1] === '|') {
      current += '|';
      i++;
      continue;
    }
    if (ch === '|') {
      cells.push(current.trim());
      current = '';
      continue;
    }
    current += ch;
  }
  cells.push(current.trim());
  return cells;
}

/**
 * Collapses accidental blank lines between Markdown table rows (header, separator, body)
 * outside fenced code blocks so GFM / block parsers always recognize the table.
 */
export function normalizeMarkdownTables(text: string): string {
  if (!text || !text.includes('|')) return text;

  const lines = text.split(/\r?\n/);
  const output: string[] = [];
  let inFence = false;
  let fenceChar = '';
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (inFence) {
      output.push(line);
      if (fenceChar && new RegExp(`^${fenceChar}{3,}`).test(trimmed)) {
        inFence = false;
        fenceChar = '';
      }
      i++;
      continue;
    }

    if (/^(?:```|''')/.test(trimmed)) {
      inFence = true;
      fenceChar = trimmed[0];
      output.push(line);
      i++;
      continue;
    }

    // Look ahead across up to 2 blank lines for a table separator row
    if (isMarkdownTableRowLine(line)) {
      let sepIdx = i + 1;
      while (sepIdx < lines.length && sepIdx <= i + 3 && !lines[sepIdx].trim()) {
        sepIdx++;
      }

      if (sepIdx < lines.length && isMarkdownTableSeparatorLine(lines[sepIdx])) {
        const tableLines: string[] = [trimmed, lines[sepIdx].trim()];
        let scan = sepIdx + 1;

        while (scan < lines.length) {
          let nextNonBlank = scan;
          while (nextNonBlank < lines.length && nextNonBlank <= scan + 2 && !lines[nextNonBlank].trim()) {
            nextNonBlank++;
          }
          if (nextNonBlank >= lines.length) break;
          const candidate = lines[nextNonBlank].trim();
          // Require pipe-row syntax; if separated by blank lines, require explicit leading '|' or >= 2 pipes so prose isn't pulled in
          const hadBlankGap = nextNonBlank > scan;
          const isTableRow = hadBlankGap
            ? candidate.startsWith('|') && isMarkdownTableRowLine(candidate)
            : isMarkdownTableRowLine(candidate);
          if (!isTableRow) break;

          tableLines.push(candidate);
          scan = nextNonBlank + 1;
        }

        // Ensure blank line before table if preceded by non-blank content
        if (output.length > 0 && output[output.length - 1].trim() !== '') {
          output.push('');
        }
        output.push(...tableLines);
        // Ensure blank line after table if followed by non-blank content
        if (scan < lines.length && lines[scan].trim() !== '') {
          output.push('');
        }
        i = scan;
        continue;
      }
    }

    output.push(line);
    i++;
  }

  return output.join('\n');
}

export function isPureMarkdownTable(text: string): boolean {
  if (!text) return false;
  const normalized = normalizeMarkdownTables(text);
  const trimmedLines = normalized
    .trim()
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  return (
    trimmedLines.length >= 2 &&
    trimmedLines.every(isMarkdownTableRowLine) &&
    trimmedLines.some(isMarkdownTableSeparatorLine)
  );
}

// Check if plain text is a Markdown formatted table
function isMarkdownTable(text: string): boolean {
  if (!text) return false;
  const normalized = normalizeMarkdownTables(text);
  const lines = normalized.trim().split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length < 2) return false;

  // A markdown table with a separator row like |---|---| or | :--- | :--- |
  const sepIdx = lines.findIndex(isMarkdownTableSeparatorLine);
  if (sepIdx >= 1 && lines.every(isMarkdownTableRowLine)) {
    return true;
  }

  // Or at least 3 rows each with 2+ pipes and uniform column count
  const pipeCounts = lines.map((l) => (l.match(/(?<!\\)\|/g) || []).length);
  const allHavePipes = pipeCounts.every((c) => c >= 2);
  const uniformPipes = pipeCounts.length >= 3 && pipeCounts.every((c) => c === pipeCounts[0]);
  return allHavePipes && uniformPipes;
}

export function parseMarkdownTable(text: string): Partial<ContentBlock> | null {
  const normalized = normalizeMarkdownTables(text || '');
  const lines = normalized.trim().split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length === 0) return null;

  const parsedRows: string[][] = [];

  lines.forEach((line) => {
    if (isMarkdownTableSeparatorLine(line)) return;
    const cells = splitMarkdownTableCells(line);
    if (cells.length > 0) {
      parsedRows.push(cells);
    }
  });

  if (parsedRows.length === 0) return null;

  const numCols = Math.max(...parsedRows.map((r) => r.length));
  if (numCols === 0) return null;

  let headers = [...parsedRows[0]];
  while (headers.length < numCols) headers.push(`Col ${headers.length + 1}`);

  let rows = parsedRows.slice(1);
  if (rows.length === 0) {
    rows = [headers];
    headers = Array.from({ length: numCols }, (_, i) => String.fromCharCode(65 + i));
  }

  const normalizedRows = rows.map((r) => {
    const padded = [...r];
    while (padded.length < numCols) padded.push('');
    return padded.slice(0, numCols);
  });

  const mdHeader = `| ${headers.map((h) => h.replace(/\|/g, '\\|')).join(' | ')} |`;
  const mdSep = `| ${headers.map(() => '---').join(' | ')} |`;
  const mdRows = normalizedRows.map((r) => `| ${r.map((c) => c.replace(/\|/g, '\\|')).join(' | ')} |`);
  const tableMarkdown = [mdHeader, mdSep, ...mdRows].join('\n');

  return {
    type: 'table',
    content: tableMarkdown,
    tableData: {
      headers,
      rows: normalizedRows,
      borderStyle: 'horizontal',
      headerTheme: 'minimal',
      headerUppercase: false,
      zebraStripes: false,
      showRowNumbers: false,
    },
  };
}

// Check if plain text is TSV or CSV
function isTsvOrCsvData(text: string): boolean {
  if (!text) return false;
  const clean = text.trim();
  if (!clean) return false;

  const lines = clean.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length < 2) return false;

  // For TSV: Must have multiple rows and each row has multiple tab-separated fields
  const tabLines = lines.filter((l) => l.includes('\t'));
  if (tabLines.length >= 2 && tabLines.length === lines.length) {
    const tabCounts = tabLines.map((l) => l.split('\t').length);
    if (tabCounts.every((cnt) => cnt >= 2 && cnt === tabCounts[0])) {
      return true;
    }
  }

  // For CSV: Must have at least 2 rows, at least 2 commas per row (3+ columns), and uniform column count across all lines
  const commaCounts = lines.map((l) => (l.match(/,/g) || []).length);
  if (commaCounts.length >= 2 && commaCounts.every((c) => c >= 2 && c === commaCounts[0])) {
    return true;
  }

  return false;
}

export function parseTsvOrCsvText(text: string): Partial<ContentBlock> | null {
  const clean = text.trim();
  if (!clean) return null;

  const lines = clean.split(/\r?\n/).filter(Boolean);
  if (lines.length === 0) return null;

  const isTsv = lines.some((l) => l.includes('\t'));
  const delimiter = isTsv ? '\t' : ',';

  const rawRows = lines.map((line) => {
    return line.split(delimiter).map((c) => {
      let cell = c.trim();
      if (cell.startsWith('"') && cell.endsWith('"')) {
        cell = cell.slice(1, -1).replace(/""/g, '"');
      }
      return cell.replace(/\u00A0/g, ' ');
    });
  });

  if (rawRows.length === 0) return null;

  const numCols = Math.max(...rawRows.map((r) => r.length));
  if (numCols <= 1 && rawRows.length <= 1) return null;

  let headers: string[] = [];
  let rows: string[][] = [];

  const firstRow = rawRows[0];
  const secondRow = rawRows[1];

  const firstRowAllNumbers = firstRow.every((c) => c !== '' && !isNaN(Number(c)));
  if (!firstRowAllNumbers && secondRow && secondRow.length > 0) {
    headers = firstRow.map((h, i) => h || `Col ${i + 1}`);
    rows = rawRows.slice(1);
  } else {
    headers = Array.from({ length: numCols }, (_, i) => String.fromCharCode(65 + i));
    rows = rawRows;
  }

  rows = rows.map((r) => {
    const padded = [...r];
    while (padded.length < numCols) padded.push('');
    return padded.slice(0, numCols);
  });

  return {
    type: 'table',
    tableData: {
      headers,
      rows,
      borderStyle: 'horizontal',
      headerTheme: 'minimal',
      headerUppercase: false,
      zebraStripes: false,
      showRowNumbers: false,
    },
  };
}

function parseHtmlTable(html: string): Partial<ContentBlock> | null {
  try {
    const parser = new DOMParser();
    let doc = parser.parseFromString(html, 'text/html');
    let table = doc.querySelector('table');

    if (!table) {
      // Try wrapping fragment in <table>
      const wrappedDoc = parser.parseFromString(`<table>${html}</table>`, 'text/html');
      table = wrappedDoc.querySelector('table');
    }

    if (!table) return null;

    const headers: string[] = [];
    const rows: string[][] = [];

    const thEls = table.querySelectorAll('thead th, tr:first-child th');
    if (thEls.length > 0) {
      thEls.forEach((th) => headers.push((th.textContent || '').trim().replace(/\u00A0/g, ' ')));
    }

    const trEls = Array.from(table.querySelectorAll('tr'));
    trEls.forEach((tr, rIdx) => {
      if (rIdx === 0 && headers.length > 0 && tr.querySelector('th')) return;

      const rowCells: string[] = [];
      const tdEls = tr.querySelectorAll('td, th');
      tdEls.forEach((td) => {
        rowCells.push((td.textContent || '').trim().replace(/\u00A0/g, ' '));
      });

      if (rowCells.length > 0) {
        rows.push(rowCells);
      }
    });

    if (rows.length === 0 && headers.length === 0) return null;

    const maxCols = Math.max(headers.length, ...rows.map((r) => r.length));
    if (maxCols === 0 || (maxCols <= 1 && rows.length <= 1)) return null;

    if (headers.length === 0) {
      if (rows.length > 1 && rows[0].some((cell) => cell.length > 0) && rows[0].every((cell) => isNaN(Number(cell)))) {
        headers.push(...rows[0]);
        rows.shift();
      } else {
        for (let i = 0; i < maxCols; i++) {
          headers.push(String.fromCharCode(65 + i));
        }
      }
    }

    while (headers.length < maxCols) headers.push(`Col ${headers.length + 1}`);

    const normalizedRows = rows.map((r) => {
      const padded = [...r];
      while (padded.length < maxCols) padded.push('');
      return padded.slice(0, maxCols);
    });

    return {
      type: 'table',
      tableData: {
        headers,
        rows: normalizedRows,
        borderStyle: 'horizontal',
        headerTheme: 'minimal',
        headerUppercase: false,
        zebraStripes: false,
        showRowNumbers: false,
      },
    };
  } catch (e) {
    console.error('Error parsing HTML table clipboard:', e);
    return null;
  }
}

function isCodeContent(text: string, html: string): boolean {
  if (!text && !html) return false;

  const normalized = text ? normalizeCodeFences(text) : '';

  // 1. Explicit Markdown code block: ```language\n...\n``` or '''language\n...\n''' or standalone ' ... '
  const explicitBlockMatch = normalized.match(/```([a-zA-Z0-9_+#-]*)\r?\n([\s\S]+?)\r?\n```/);
  if (explicitBlockMatch) {
    // Only treat the whole clipboard as a single code block if there isn't substantial non-code prose around it
    const withoutFence = normalized.replace(/```[a-zA-Z0-9_+#-]*\r?\n[\s\S]*?\r?\n```/g, '').trim();
    if (!withoutFence) {
      return true;
    }
  }

  // Single-line fenced block: '''code''' or ```code```
  const singleLineFence = text.trim().match(/^(?:```|['‘’′ʼ]{3,})([^\n]+)(?:```|['‘’′ʼ]{3,})$/);
  if (singleLineFence) {
    return true;
  }

  // 2. Clear HTML code block markup with explicit code styling/tags (only when standalone, without outer prose blocks)
  if (
    html &&
    !/<(?:h[1-6]|p|ul|ol|table|img|picture)\b/i.test(html) &&
    (html.includes('class="highlight"') ||
      html.includes('monaco-editor') ||
      html.includes('colab-notebook') ||
      html.includes('class="hljs') ||
      /<pre[^>]*><code[^>]*>[\s\S]+?<\/code><\/pre>/i.test(html))
  ) {
    return true;
  }

  if (/!\[[^\]]*\]\(|https?:\/\/\S+/i.test(text)) {
    return false;
  }

  // 3. Multi-line code construct check (must be at least 2 lines of real code syntax)
  const strippedSingleQuoteWrap = text.trim().replace(/^['‘’′ʼ](?=[a-zA-Z0-9_#\s])/, '').replace(/['‘’′ʼ]$/, '').trim();
  const lines = strippedSingleQuoteWrap.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length < 2) return false;

  // Python function/class definition or package imports
  const hasPython = lines.some((l) => /^(def|class)\s+[a-zA-Z0-9_]+\s*\(.*?\)\s*:/.test(l)) ||
                    (lines.some((l) => /^import\s+(numpy|pandas|torch|os|sys|re|json|math)\b/.test(l)) && lines.some((l) => /^from\s+[a-zA-Z0-9_.]+\s+import\b/.test(l)));

  // C/C++ includes and function
  const hasCpp = lines.some((l) => /^#include\s*<[a-zA-Z0-9_.]+>/.test(l)) ||
                 lines.some((l) => /^(int|void|double|float)\s+main\s*\([^)]*\)\s*\{?/.test(l));

  // JS/TS clear assignments or function definitions with syntax markers
  const hasJs = lines.some((l) => /^(const|let|var)\s+[a-zA-Z0-9_$]+\s*=\s*(?:function|\(?[a-zA-Z0-9_$,\s]*\)?\s*=>|require\(['"][^'"]+['"]\)|\[|\{)/.test(l)) ||
                (lines.some((l) => /^import\s+.*\s+from\s+['"][^'"]+['"];?$/.test(l)) && lines.some((l) => /^(export|const|function)\b/.test(l)));

  // Rust
  const hasRust = lines.some((l) => /^(fn\s+[a-zA-Z0-9_]+\s*\(|let\s+mut\s+[a-zA-Z0-9_]+)/.test(l));

  // CUDA
  const hasCuda = lines.some((l) => /^__global__\s+void\s+[a-zA-Z0-9_]+/.test(l));

  return hasPython || hasCpp || hasJs || hasRust || hasCuda;
}

function parseCodeContent(text: string, html: string): Partial<ContentBlock> {
  const normalized = normalizeCodeFences(text || '');
  let cleanCode = normalized;
  let explicitToken = '';

  // Check for markdown backtick/quote code blocks anywhere in normalized text
  const codeBlockMatch = normalized.match(/```([a-zA-Z0-9_+#-]+)?\r?\n([\s\S]*?)\r?\n```/);
  const singleLineFenceMatch = !codeBlockMatch
    ? (text || '').trim().match(/^(?:```|['‘’′ʼ]{3,})([^\n]+?)(?:```|['‘’′ʼ]{3,})$/)
    : null;

  if (codeBlockMatch) {
    explicitToken = codeBlockMatch[1] || '';
    cleanCode = codeBlockMatch[2];
  } else if (singleLineFenceMatch) {
    cleanCode = singleLineFenceMatch[1].trim();
  } else if (html && (html.includes('<pre') || html.includes('<code'))) {
    try {
      const parser = new DOMParser();
      const doc = parser.parseFromString(html, 'text/html');
      const codeEl = doc.querySelector('pre, code');
      if (codeEl && codeEl.textContent) {
        cleanCode = codeEl.textContent;
        const cls = (codeEl.getAttribute('class') || '') + ' ' + (codeEl.querySelector('code')?.getAttribute('class') || '');
        const match = cls.match(/language-([^\s]+)/);
        if (match) explicitToken = match[1];
      }
    } catch (e) {
      // Fallback to plain text
    }
  } else {
    // Strip outer single quotes if wrapped like 'int main() { ... }'
    if (/^['‘’′ʼ][\s\S]+['‘’′ʼ]$/.test(cleanCode.trim())) {
      cleanCode = cleanCode.trim().slice(1, -1);
    }
  }

  const language: CodeLanguage = isPlainTextContent(cleanCode, explicitToken)
    ? 'text'
    : mapLanguageToBlockCodeLanguage(detectCodeLanguage(cleanCode, explicitToken));

  return {
    type: 'code',
    language,
    content: cleanCode.trim(),
  };
}

function isRichDocumentHtml(html: string): boolean {
  return html.includes('<h1') || html.includes('<h2') || html.includes('<h3') || html.includes('<p') || html.includes('<ul') || html.includes('<ol') || html.includes('<blockquote') || html.includes('<table') || html.includes('<pre');
}

function parseRichHtmlDocument(html: string): Partial<ContentBlock>[] {
  const blocks: Partial<ContentBlock>[] = [];
  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(html, 'text/html');

    // Query for all semantic block elements recursively
    const selector = 'h1, h2, h3, h4, h5, h6, p, blockquote, ul, ol, pre, table';
    const elements = Array.from(doc.body.querySelectorAll(selector));

    // Filter elements to avoid duplicating nested children (e.g. <li> inside <ul> or <tr> inside <table>)
    const topLevelElements = elements.filter((el) => {
      let parent = el.parentElement;
      while (parent && parent !== doc.body) {
        if (parent.matches(selector)) return false;
        parent = parent.parentElement;
      }
      return true;
    });

    topLevelElements.forEach((node) => {
      const tag = node.tagName.toLowerCase();
      const text = node.textContent?.trim() || '';

      if (tag === 'h1') {
        if (text) blocks.push({ type: 'heading', headingLevel: 1, content: text });
      } else if (tag === 'h2') {
        if (text) blocks.push({ type: 'heading', headingLevel: 2, content: text });
      } else if (tag === 'h3' || tag === 'h4' || tag === 'h5' || tag === 'h6') {
        if (text) blocks.push({ type: 'heading', headingLevel: 3, content: text });
      } else if (tag === 'p') {
        if (text) blocks.push({ type: 'paragraph', content: text });
      } else if (tag === 'blockquote') {
        if (text) blocks.push({ type: 'callout', calloutType: 'note', content: text });
      } else if (tag === 'ul' || tag === 'ol') {
        const lis = Array.from(node.querySelectorAll('li'));
        lis.forEach((li) => {
          const liText = li.textContent?.trim();
          if (liText) {
            blocks.push({ type: 'todo', content: liText, checked: false });
          }
        });
      } else if (tag === 'pre') {
        if (text) {
          const cls = (node.getAttribute('class') || '') + ' ' + (node.querySelector('code')?.getAttribute('class') || '');
          const match = cls.match(/language-([^\s]+)/);
          const detected = detectCodeLanguage(text, match ? match[1] : undefined);
          blocks.push({ type: 'code', language: mapLanguageToBlockCodeLanguage(detected), content: text });
        }
      } else if (tag === 'table') {
        const tableBlock = parseHtmlTable(node.outerHTML);
        if (tableBlock) blocks.push(tableBlock);
      }
    });
  } catch (e) {
    console.error('Error parsing rich document html:', e);
  }
  return blocks;
}

/**
 * Checks if a plain text string contains structured ChatGPT or Gemini output
 * such as headings, code blocks, math equations, or lists.
 */
export function isChatGptOrGeminiMarkdown(text: string): boolean {
  if (!text) return false;
  const hasHeadings = /(?:^|\n)#{1,6}\s+/.test(text) || /(?:^|\n)\d+\.\d*\s+[A-Z]/.test(text);
  const hasMath = text.includes('$$') || text.includes('\\boxed') || text.includes('\\frac') || text.includes('\\iiint') || text.includes('\\oiint') || text.includes('\\nabla') || text.includes('\\[') || text.includes('\\(');
  const hasLists = /(?:^|\n)[\s]*[-*•]\s+/.test(text) || /(?:^|\n)[\s]*\d+\.\s+/.test(text);
  const hasCode = text.includes('```') || /['‘’′ʼ]{3}/.test(text) || /(?:^|\n)\s*['‘’′ʼ](?:[a-zA-Z0-9_+#-]*)\s*\r?\n[\s\S]+?\r?\n\s*['‘’′ʼ]\s*(?:\r?\n|$)/.test(text);
  const hasCallout = text.includes('> [!') || text.includes('> ');
  const hasStructure = text.includes('Your PDF:') || text.includes('equipotential') || text.includes('Theorem') || text.includes('Statement') || text.includes('Example');
  return (hasHeadings && (hasMath || hasLists || hasCode)) || (hasMath && (hasLists || hasCode || hasStructure));
}

export interface ParseMarkdownToBlocksOptions {
  imageMetaByUrl?: Map<string, ExtractedClipboardImageMeta>;
  autoExtractImageLinks?: boolean;
}

function parseStandaloneImageToken(
  line: string
): { alt: string; imageUrl: string; sourceUrl?: string; sourceTitle?: string } | null {
  const t = line.trim();
  if (!t) return null;

  // Case 1: Nested linked image [![alt](imgUrl)](pageUrl)
  if (t.startsWith('[![')) {
    const altEnd = t.indexOf(']', 3);
    if (altEnd !== -1 && t[altEnd + 1] === '(') {
      const imgParenClose = findClosingParenIndex(t, altEnd + 1);
      if (imgParenClose !== -1 && t[imgParenClose + 1] === ']' && t[imgParenClose + 2] === '(') {
        const linkParenClose = findClosingParenIndex(t, imgParenClose + 2);
        if (linkParenClose === t.length - 1) {
          const alt = t.slice(3, altEnd).trim();
          const imgDest = parseMarkdownDestination(t.slice(altEnd + 2, imgParenClose));
          const linkDest = parseMarkdownDestination(t.slice(imgParenClose + 3, linkParenClose));
          const cleanImg = cleanCopiedUrl(imgDest.url);
          const cleanPage = cleanCopiedUrl(linkDest.url);
          if (cleanImg && isSafeImageUrl(cleanImg)) {
            return {
              alt: alt || 'Image',
              imageUrl: cleanImg,
              sourceUrl: cleanPage || cleanImg,
              sourceTitle: linkDest.title || getUrlHostname(cleanPage || cleanImg),
            };
          }
        }
      }
    }
  }

  // Case 2: Standard Markdown image ![alt](url) with balanced parens
  if (t.startsWith('![')) {
    const altEnd = t.indexOf(']', 2);
    if (altEnd !== -1 && t[altEnd + 1] === '(') {
      const parenClose = findClosingParenIndex(t, altEnd + 1);
      if (parenClose === t.length - 1) {
        const alt = t.slice(2, altEnd).trim();
        const dest = parseMarkdownDestination(t.slice(altEnd + 2, parenClose));
        const cleanImg = cleanCopiedUrl(dest.url);
        if (cleanImg === '__BLOB_IMAGE__') {
          return {
            alt: alt || 'ChatGPT Image',
            imageUrl: '__BLOB_IMAGE__',
          };
        }
        if (cleanImg && isSafeImageUrl(cleanImg)) {
          return {
            alt: alt || 'Image',
            imageUrl: cleanImg,
            sourceUrl: /^https?:\/\//i.test(cleanImg) ? cleanImg : undefined,
            sourceTitle: dest.title || getUrlHostname(cleanImg),
          };
        }
      }
    }
  }

  // Case 3: Standalone bare image URL on its own line
  if (/^https?:\/\/\S+$/i.test(t) && isLikelyImageUrl(t)) {
    const cleanImg = cleanCopiedUrl(t);
    return {
      alt: getUrlHostname(cleanImg) || 'Linked Image',
      imageUrl: cleanImg,
      sourceUrl: cleanImg,
      sourceTitle: getUrlHostname(cleanImg),
    };
  }

  // Case 4: Standalone Markdown link pointing directly to an image URL [label](https://.../img.png)
  if (t.startsWith('[') && !t.startsWith('[![')) {
    const links = extractMarkdownLinksFromText(t);
    if (links.length === 1 && links[0].start === 0 && links[0].end === t.length && isLikelyImageUrl(links[0].url)) {
      return {
        alt: links[0].label || getUrlHostname(links[0].url) || 'Linked Image',
        imageUrl: links[0].url,
        sourceUrl: links[0].url,
        sourceTitle: links[0].label || getUrlHostname(links[0].url),
      };
    }
  }

  return null;
}

function parseStandaloneNonImageLink(
  line: string
): { label: string; url: string } | null {
  const t = line.trim();
  if (!t || !t.startsWith('[') || t.startsWith('[![')) return null;
  const links = extractMarkdownLinksFromText(t);
  if (
    links.length === 1 &&
    links[0].start === 0 &&
    links[0].end === t.length &&
    isSafeExternalUrl(links[0].url) &&
    !isLikelyImageUrl(links[0].url)
  ) {
    return {
      label: links[0].label || getUrlHostname(links[0].url),
      url: links[0].url,
    };
  }
  return null;
}

function splitTextAroundInlineImages(
  chunk: string
): Array<
  | { kind: 'text'; text: string }
  | { kind: 'image'; alt: string; imageUrl: string; sourceUrl?: string; sourceTitle?: string }
> {
  const segments: Array<
    | { kind: 'text'; text: string }
    | { kind: 'image'; alt: string; imageUrl: string; sourceUrl?: string; sourceTitle?: string }
  > = [];

  let cursor = 0;
  let i = 0;
  while (i < chunk.length) {
    // Check nested [![alt](imgUrl)](pageUrl)
    if (chunk.startsWith('[![', i)) {
      const altEnd = chunk.indexOf(']', i + 3);
      if (altEnd !== -1 && chunk[altEnd + 1] === '(') {
        const imgClose = findClosingParenIndex(chunk, altEnd + 1);
        if (imgClose !== -1 && chunk[imgClose + 1] === ']' && chunk[imgClose + 2] === '(') {
          const linkClose = findClosingParenIndex(chunk, imgClose + 2);
          if (linkClose !== -1) {
            const alt = chunk.slice(i + 3, altEnd).trim();
            const imgDest = parseMarkdownDestination(chunk.slice(altEnd + 2, imgClose));
            const linkDest = parseMarkdownDestination(chunk.slice(imgClose + 3, linkClose));
            const cleanImg = cleanCopiedUrl(imgDest.url);
            const cleanPage = cleanCopiedUrl(linkDest.url);
            if (cleanImg && isSafeImageUrl(cleanImg)) {
              const before = chunk.slice(cursor, i).trim();
              if (before) segments.push({ kind: 'text', text: before });
              segments.push({
                kind: 'image',
                alt: alt || 'Image',
                imageUrl: cleanImg,
                sourceUrl: cleanPage || cleanImg,
                sourceTitle: linkDest.title || getUrlHostname(cleanPage || cleanImg),
              });
              cursor = linkClose + 1;
              i = cursor;
              continue;
            }
          }
        }
      }
    }

    // Check inline ![alt](imgUrl)
    if (chunk[i] === '!' && chunk[i + 1] === '[') {
      const altEnd = chunk.indexOf(']', i + 2);
      if (altEnd !== -1 && !chunk.slice(i + 2, altEnd).includes('\n') && chunk[altEnd + 1] === '(') {
        const parenClose = findClosingParenIndex(chunk, altEnd + 1);
        if (parenClose !== -1) {
          const alt = chunk.slice(i + 2, altEnd).trim();
          const dest = parseMarkdownDestination(chunk.slice(altEnd + 2, parenClose));
          const cleanImg = cleanCopiedUrl(dest.url);
          if (cleanImg === '__BLOB_IMAGE__' || (cleanImg && isSafeImageUrl(cleanImg))) {
            const before = chunk.slice(cursor, i).trim();
            if (before) segments.push({ kind: 'text', text: before });
            segments.push({
              kind: 'image',
              alt: alt || 'Image',
              imageUrl: cleanImg,
              sourceUrl: /^https?:\/\//i.test(cleanImg) ? cleanImg : undefined,
              sourceTitle: dest.title || getUrlHostname(cleanImg),
            });
            cursor = parenClose + 1;
            i = cursor;
            continue;
          }
        }
      }
    }

    i++;
  }

  const tail = chunk.slice(cursor).trim();
  if (tail) segments.push({ kind: 'text', text: tail });
  return segments;
}

export function parseMarkdownTextToBlocks(
  markdownText: string,
  options?: ParseMarkdownToBlocksOptions
): Partial<ContentBlock>[] {
  if (!markdownText) return [];
  const text = normalizeMarkdownTables(normalizeLatexDelimiters(normalizeCodeFences(markdownText)));
  const lines = text.split(/\r?\n/);
  const blocks: Partial<ContentBlock>[] = [];
  const seenImageUrls = new Set<string>();

  const buildImageBlock = (
    rawUrl: string,
    caption?: string,
    sourceUrl?: string,
    sourceTitle?: string
  ): Partial<ContentBlock> => {
    const cleanImg = rawUrl === '__BLOB_IMAGE__' ? '' : cleanCopiedUrl(rawUrl);
    const meta = cleanImg ? options?.imageMetaByUrl?.get(cleanImg) : undefined;
    const resolvedSourceUrl =
      meta?.sourceUrl ||
      (sourceUrl && isSafeExternalUrl(sourceUrl) ? cleanCopiedUrl(sourceUrl) : undefined) ||
      (/^https?:\/\//i.test(cleanImg) ? cleanImg : undefined);
    const resolvedSourceTitle =
      meta?.sourceTitle ||
      sourceTitle ||
      (resolvedSourceUrl ? getUrlHostname(resolvedSourceUrl) : undefined);

    if (cleanImg) {
      seenImageUrls.add(cleanImg);
    }

    return {
      type: 'image',
      caption: caption || meta?.caption || 'Image',
      imageUrl: cleanImg,
      imageWrap: 'center',
      imageWidth: 640,
      sourceUrl: resolvedSourceUrl,
      sourceTitle: resolvedSourceTitle,
    };
  };

  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    // 1. Skip blank lines
    if (!trimmed) {
      i++;
      continue;
    }

    // 2. Fenced Code Block: ```language ... ``` (includes normalized ''' and ' fences)
    if (trimmed.startsWith('```')) {
      const langMatch = trimmed.match(/^```([a-zA-Z0-9_\-#+]*)/);
      const langStr = langMatch ? langMatch[1].toLowerCase() : '';

      if (trimmed.includes('mermaid') || trimmed.includes('mindmap')) {
        const codeLines: string[] = [];
        i++;
        while (i < lines.length && !lines[i].trim().startsWith('```')) {
          codeLines.push(lines[i]);
          i++;
        }
        if (i < lines.length && lines[i].trim().startsWith('```')) i++;
        blocks.push({
          type: 'diagram',
          diagramType: trimmed.includes('mindmap') ? ('mindmap' as any) : 'mermaid',
          diagramCode: codeLines.join('\n'),
          content: codeLines.join('\n'),
        });
        continue;
      }

      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i++;
      }
      if (i < lines.length && lines[i].trim().startsWith('```')) i++;

      const codeStr = codeLines.join('\n');
      const detected = detectCodeLanguage(codeStr, langStr);
      const language: CodeLanguage = isPlainTextContent(codeStr, langStr)
        ? 'text'
        : langStr
          ? mapCodeLanguageToken(langStr, mapLanguageToBlockCodeLanguage(detected))
          : mapLanguageToBlockCodeLanguage(detected);

      blocks.push({
        type: 'code',
        language,
        content: codeStr,
      });
      continue;
    }

    // 3. Display Math Block ($$ ... $$)
    if (trimmed === '$$' || (trimmed.startsWith('$$') && trimmed.length > 2 && trimmed.endsWith('$$'))) {
      if (trimmed === '$$') {
        const mathLines: string[] = [];
        i++;
        while (i < lines.length && lines[i].trim() !== '$$') {
          mathLines.push(lines[i]);
          i++;
        }
        if (i < lines.length && lines[i].trim() === '$$') i++;
        const formula = sanitizeLatexCandidate(mathLines.join('\n').trim());
        if (formula) {
          blocks.push({
            type: 'latex',
            content: formula,
            equationLatex: formula,
          });
        }
        continue;
      } else {
        // Single line $$ ... $$
        const formula = sanitizeLatexCandidate(trimmed.slice(2, -2).trim());
        if (formula) {
          blocks.push({
            type: 'latex',
            content: formula,
            equationLatex: formula,
          });
        }
        i++;
        continue;
      }
    }

    // 4. Standalone Boxed Math: \boxed{...} or $$\boxed{...}$$
    if (/^(?:\$\$)?\s*\\boxed\{[\s\S]*\}\s*(?:\$\$)?$/.test(trimmed)) {
      const cleanFormula = trimmed.replace(/^\$\$/, '').replace(/\$\$$/, '').trim();
      blocks.push({
        type: 'latex',
        content: cleanFormula,
        equationLatex: cleanFormula,
      });
      i++;
      continue;
    }

    // 5. Markdown Headings (# H1, ## H2, ### H3, #### H4)
    if (trimmed.startsWith('#')) {
      const hMatch = trimmed.match(/^(#{1,6})\s+(.*)/);
      if (hMatch) {
        const level = Math.min(3, hMatch[1].length) as 1 | 2 | 3;
        blocks.push({
          type: 'heading',
          headingLevel: level,
          content: hMatch[2].trim(),
        });
        i++;
        continue;
      }
    }

    // 6. Numbered section headings without # (e.g. "4. Gauss divergence theorem", "4.1 Statement")
    const numHeadingMatch = trimmed.match(/^(\d+(?:\.\d+)*)\s+([A-Z][^\n]{2,80})$/);
    if (numHeadingMatch && !trimmed.endsWith('.') && !trimmed.endsWith(':')) {
      const isSub = numHeadingMatch[1].includes('.');
      blocks.push({
        type: 'heading',
        headingLevel: isSub ? 2 : 1,
        content: trimmed,
      });
      i++;
      continue;
    }

    // 7. Markdown Table (| Col 1 | Col 2 | ... followed by separator | --- |)
    if (isMarkdownTableRowLine(trimmed) && i + 1 < lines.length && isMarkdownTableSeparatorLine(lines[i + 1].trim())) {
      const tableLines: string[] = [];
      while (i < lines.length && isMarkdownTableRowLine(lines[i].trim())) {
        tableLines.push(lines[i].trim());
        i++;
      }
      const tableBlock = parseMarkdownTable(tableLines.join('\n'));
      if (tableBlock) {
        blocks.push(tableBlock);
        continue;
      }
    }

    // 8. Callout (> [!note]) or Blockquote (> quote)
    if (trimmed.startsWith('>')) {
      const quoteLines: string[] = [];
      let calloutType: CalloutType = 'note';
      const firstLineMatch = trimmed.match(/^>\s*\[!([a-zA-Z0-9_\-]+)\]\s*(.*)/);
      if (firstLineMatch) {
        calloutType = (['info', 'warning', 'tip', 'note', 'quote', 'cite', 'danger', 'success'].includes(firstLineMatch[1].toLowerCase())
          ? firstLineMatch[1].toLowerCase()
          : 'note') as CalloutType;
        if (firstLineMatch[2]) quoteLines.push(firstLineMatch[2]);
        i++;
      }

      while (i < lines.length && lines[i].trim().startsWith('>')) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ''));
        i++;
      }

      blocks.push({
        type: 'callout',
        calloutType,
        content: quoteLines.join('\n').trim(),
      });
      continue;
    }

    // 9. Todo Checklist (- [ ] or - [x])
    if (/^-\s*\[[ xX]\]/.test(trimmed)) {
      const isChecked = /^-\s*\[[xX]\]/.test(trimmed);
      const content = trimmed.replace(/^-\s*\[[ xX]\]\s*/, '');
      blocks.push({
        type: 'todo',
        checked: isChecked,
        content,
      });
      i++;
      continue;
    }

    // 10. Standalone Image: ![alt](url), [![alt](imgUrl)](pageUrl), bare image URL, or image-only link
    const standaloneImg = parseStandaloneImageToken(trimmed);
    if (standaloneImg) {
      if (standaloneImg.imageUrl === '__BLOB_IMAGE__' || !seenImageUrls.has(standaloneImg.imageUrl)) {
        let resolvedSourceUrl = standaloneImg.sourceUrl;
        let resolvedSourceTitle = standaloneImg.sourceTitle;

        // If the image block's sourceUrl is currently just the raw/proxy image URL itself,
        // check the immediately following non-blank line for an accompanying citation/article link
        // (e.g. ChatGPT Search pairs [Title](https://images.openai.com/thumbnails/...) + [chem.libretexts.org](https://chem.libretexts.org/...))
        if (!resolvedSourceUrl || resolvedSourceUrl === standaloneImg.imageUrl) {
          let lookahead = i + 1;
          while (lookahead < lines.length && !lines[lookahead].trim()) {
            lookahead++;
          }
          if (lookahead < lines.length) {
            const nextLink = parseStandaloneNonImageLink(lines[lookahead]);
            if (nextLink) {
              resolvedSourceUrl = nextLink.url;
              const nextHost = getUrlHostname(nextLink.url);
              if (resolvedSourceTitle && nextHost && !resolvedSourceTitle.toLowerCase().includes(nextHost.toLowerCase())) {
                resolvedSourceTitle = `${resolvedSourceTitle} · ${nextHost}`;
              } else if (!resolvedSourceTitle) {
                resolvedSourceTitle = nextLink.label || nextHost;
              }
            }
          }
        }

        // Keep clickable link paragraph if the user copied a standalone link to an image
        if (trimmed.startsWith('[') && !trimmed.startsWith('[![')) {
          blocks.push({
            type: 'paragraph',
            content: trimmed,
          });
        }
        blocks.push(
          buildImageBlock(
            standaloneImg.imageUrl,
            standaloneImg.alt,
            resolvedSourceUrl,
            resolvedSourceTitle
          )
        );
      }
      i++;
      continue;
    }

    // 11. Horizontal Rule / Pagebreak (--- or ***)
    if (trimmed === '---' || trimmed === '***') {
      blocks.push({
        type: 'pagebreak',
      });
      i++;
      continue;
    }

    // 12. Paragraph Block (aggregating consecutive lines until blank line or block break)
    const paraLines: string[] = [];
    while (i < lines.length) {
      const curLine = lines[i];
      const curTrimmed = curLine.trim();

      // Break paragraph on empty line or start of other block type
      if (!curTrimmed) break;
      if (curTrimmed.startsWith('```')) break;
      if (curTrimmed === '$$') break;
      if (/^(#{1,6})\s+/.test(curTrimmed)) break;
      if (curTrimmed.startsWith('>')) break;
      if (/^-\s*\[[ xX]\]/.test(curTrimmed)) break;
      if (parseStandaloneImageToken(curTrimmed)) break;
      if (curTrimmed === '---' || curTrimmed === '***') break;
      if (isMarkdownTableRowLine(curTrimmed) && i + 1 < lines.length && isMarkdownTableSeparatorLine(lines[i + 1].trim())) break;

      // Format "Your PDF: Page X" badge if present
      let lineFormatted = curLine;
      if (/Your PDF:\s*Page\s*\d+/i.test(lineFormatted) && !lineFormatted.includes('<span')) {
        lineFormatted = lineFormatted.replace(
          /(Your PDF:\s*Page\s*\d+)/gi,
          '<span class="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-950/80 text-emerald-400 border border-emerald-800/80">$1</span>'
        );
      }

      paraLines.push(lineFormatted);
      i++;
    }

    if (paraLines.length > 0) {
      const paraText = paraLines.join('\n').trim();
      const splitParts = splitTextAroundInlineImages(paraText);

      splitParts.forEach((part) => {
        if (part.kind === 'image') {
          if (part.imageUrl === '__BLOB_IMAGE__' || !seenImageUrls.has(part.imageUrl)) {
            blocks.push(
              buildImageBlock(part.imageUrl, part.alt, part.sourceUrl, part.sourceTitle)
            );
          }
          return;
        }

        const segText = part.text;
        blocks.push({
          type: 'paragraph',
          content: segText,
        });

        // Also detect Markdown links or bare URLs pointing directly to images and emit associated image blocks
        if (options?.autoExtractImageLinks !== false) {
          const associatedImgs: Array<{ url: string; caption: string; sourceUrl: string; sourceTitle?: string }> = [];

          const mdLinks = extractMarkdownLinksFromText(segText);
          const nonImageLinks = mdLinks.filter((l) => !isLikelyImageUrl(l.url) && isSafeExternalUrl(l.url));
          mdLinks.forEach((lnk) => {
            if (isLikelyImageUrl(lnk.url) && isSafeImageUrl(lnk.url) && !seenImageUrls.has(lnk.url)) {
              seenImageUrls.add(lnk.url);
              // Associate nearby non-image article citation link in the same paragraph if available
              const pairedCitation =
                nonImageLinks.find((nl) => nl.start > lnk.start) ||
                (nonImageLinks.length === 1 ? nonImageLinks[0] : undefined);
              const resolvedSrcUrl = pairedCitation ? pairedCitation.url : lnk.url;
              const baseTitle = lnk.label || getUrlHostname(lnk.url);
              const pairedHost = pairedCitation ? getUrlHostname(pairedCitation.url) : '';
              const resolvedSrcTitle =
                pairedCitation && pairedHost && !baseTitle.toLowerCase().includes(pairedHost.toLowerCase())
                  ? `${baseTitle} · ${pairedHost}`
                  : baseTitle;

              associatedImgs.push({
                url: lnk.url,
                caption: lnk.label || getUrlHostname(lnk.url) || 'Linked Image',
                sourceUrl: resolvedSrcUrl,
                sourceTitle: resolvedSrcTitle,
              });
            }
          });

          // Strip markdown links temporarily before scanning for bare image URLs
          const textWithoutMdLinks = segText.replace(/\[[^\]]+\]\([^)]+\)/g, ' ');
          const bareUrlMatches: string[] =
            textWithoutMdLinks.match(/https?:\/\/[^\s<>"'`)\]]+(?:\([^\s<>"'`)]*\)[^\s<>"'`)\]]*)*/gi) || [];
          bareUrlMatches.forEach((rawBare) => {
            const cleanBare = cleanCopiedUrl(rawBare.replace(/[.,;:!?]+$/, ''));
            if (isLikelyImageUrl(cleanBare) && isSafeImageUrl(cleanBare) && !seenImageUrls.has(cleanBare)) {
              seenImageUrls.add(cleanBare);
              associatedImgs.push({
                url: cleanBare,
                caption: getUrlHostname(cleanBare) || 'Linked Image',
                sourceUrl: cleanBare,
                sourceTitle: getUrlHostname(cleanBare),
              });
            }
          });

          associatedImgs.forEach((imgItem) => {
            blocks.push(
              buildImageBlock(imgItem.url, imgItem.caption, imgItem.sourceUrl, imgItem.sourceTitle)
            );
          });
        }
      });
    }
  }

  return blocks;
}

function parsePlainTextParagraphs(text: string): Partial<ContentBlock>[] {
  return parseMarkdownTextToBlocks(text);
}

/**
 * Normalizes LaTeX delimiters and repairs raw ChatGPT backslash notation:
 * - \[ ... \] -> $$ ... $$ (display math)
 * - \( ... \) -> $ ... $ (inline math)
 * - \S_1\, \S_2\ -> $S_1$, $S_2$
 * - \ \phi\, \phi\ -> $\phi$
 * - \ \phi+d\phi\, \phi+d\phi\ -> $\phi + d\phi$
 * - Strips copied ⓘ error icons
 * - Strips trailing escape backslashes before $ delimiters
 */
export function normalizeLatexDelimiters(text: string): string {
  if (!text) return '';

  // Mask fenced and inline code blocks so code indentation, (i) array indexing, and LaTeX-like literals aren't corrupted
  const fencedPreserved: string[] = [];
  let result = normalizeCodeFences(text).replace(/(````[\s\S]*?````|```[\s\S]*?```|'''[\s\S]*?'''|`[^`\n]+?`)/g, (match) => {
    const token = `LATEXCODEMASK${fencedPreserved.length}ENDMASK`;
    fencedPreserved.push(match);
    return token;
  });

  // 1. Strip circled info unicode characters and citation artifacts that may have been pasted (ⓘ \u24D8, \u2139, \u24BE, etc.)
  result = result.replace(/[\u24D8\u2139\u24BE\u24B6-\u24E9\u2460-\u2473\u3251-\u325F\u32B1-\u32BF]|\u{1F6C8}/gu, '');
  result = result.replace(/(?:^|\s)\(i\)(?=[.,;:!?\s]|$)/g, ' ');
  result = result.replace(/(?:^|\s)\[i\](?=[.,;:!?\s]|$)/g, ' ');

  // 1b. Strip empty math delimiter shells ($$ $$, $$\n$$, \[\], \(\)) that otherwise render literal "Formula" boxes
  result = result
    .replace(/\$\$[ \t]*\$\$/g, '')
    .replace(/\$\$[ \t]*\r?\n[ \t]*\$\$/g, '')
    .replace(/\\\[[ \t\r\n]*\\\]|\\\([ \t]*\\\)/g, '');

  // 2. Standard bracket delimiters \[...\] and \(...\)
  result = result
    .replace(/\\\[([\s\S]*?)\\\]/g, (_, math) => (math.trim() ? `\n\n$$\n${math.trim()}\n$$\n\n` : ''))
    .replace(/\\\(([\s\S]*?)\\\)/g, (_, math) => (math.trim() ? `$${math.trim()}$` : ''));

  // 2b. Fix trailing escape backslashes inside existing $...$ or $$...$$ before masking
  result = result.replace(/\$([^$\n]*?)\\\$/g, (_, inner) => `$${inner.trim()}$`);
  result = result.replace(/\$\$([\s\S]*?)\\\$\$/g, (_, inner) => `$$${inner.trim()}$$`);

  // Helper: strip accidental unescaped single '$' leaked inside math mode & collapse \\cmd artifacts
  const stripLeakedMathDollars = (math: string): string => {
    const preStripped = math
      .replace(/(\\[a-zA-Z]+)\$(?!\$)/g, '$1 ')
      .replace(/(^|[^\\])((?:\\\\)*)\$/g, '$1$2');
    return sanitizeLatexCandidate(preStripped);
  };

  // 2c. Clean any nested unescaped single '$' already stored inside $$...$$ blocks (and strip empty $$...$$)
  result = result.replace(/\$\$([\s\S]*?)\$\$/g, (m, inner) => {
    if (isNaturalLanguageText(inner)) return inner.trim();
    const cleaned = stripLeakedMathDollars(inner);
    return cleaned ? `$$${cleaned}$$` : '';
  });

  // 2c-ii. Heal standalone bare LaTeX equations and \begin{env}...\end{env} blocks BEFORE Rules 3-8b
  // so formulas like `\psi(\vec{r}, t) = ... - $\\omega$ t ... \tag{19}` or `\frac{1}{e^{h\nu/k_{BT}} - 1}` are preserved whole
  const PROSE_CHECK_REGEX =
    /\b(the|is|are|was|were|in|of|and|or|to|that|this|these|those|we|you|they|have|has|had|when|where|why|what|how|which|with|from|by|for|using|obtain|gives|since|therefore|hence|because|note|notice|between|along|into|onto|such|so|can|will|must|should|be|an|as|at|it)\b/gi;

  result = result.replace(
    /(?:^|\n)([ \t]*(?:[a-zA-Z0-9_()\[\]\\]+\s*=\s*)?\\begin\{(equation\*?|align\*?|gather\*?|multline\*?|eqnarray\*?|flalign\*?|alignat\*?|aligned|alignedat|gathered|cases|dcases|rcases|pmatrix|bmatrix|vmatrix|matrix|array)\}[\s\S]*?\\end\{\2\}[ \t]*)(?=\n|$)/g,
    (full, envBlock) => {
      const cleanedEnv = stripLeakedMathDollars(envBlock);
      return cleanedEnv ? `\n\n$$\n${cleanedEnv}\n$$\n\n` : '';
    }
  );

  result = result
    .split('\n')
    .map((line) => {
      const trimmed = line.trim();
      if (!trimmed) return line;
      if (
        trimmed.startsWith('$$') ||
        trimmed.startsWith('#') ||
        trimmed.startsWith('>') ||
        trimmed.startsWith('|') ||
        trimmed.startsWith('![') ||
        /^[-*]\s+/.test(trimmed) ||
        /^\d+\.\s+/.test(trimmed) ||
        /LATEXCODEMASK\d+ENDMASK/.test(trimmed)
      ) {
        return line;
      }

      const strippedLine = stripLeakedMathDollars(trimmed);
      const outsideText = strippedLine.replace(/\\(?:text|textrm|textbf|textit|mathrm)\{[^}]*\}/g, ' ');
      const proseMatches = outsideText.match(PROSE_CHECK_REGEX) || [];
      const isNaturalProse = isNaturalLanguageText(outsideText) || proseMatches.length >= 2;

      // Case A: Single-line formula wrapped in outer $...$ that accidentally contains nested $ (e.g. $... $\omega$ ...$)
      const dollarCount = (trimmed.match(/(?<!\\)\$/g) || []).length;
      if (
        !isNaturalProse &&
        dollarCount >= 3 &&
        trimmed.startsWith('$') &&
        trimmed.endsWith('$') &&
        !trimmed.startsWith('$$')
      ) {
        if (!strippedLine) return '';
        return trimmed.includes('\\tag') || trimmed.includes('\\begin')
          ? `\n\n$$${strippedLine}$$\n\n`
          : `$${strippedLine}$`;
      }

      // Case B: Bare LaTeX equation line (not wrapped in $...$)
      const startsWithLatexCmd = /^\\[a-zA-Z]{2,}/.test(trimmed) || /^\\[a-zA-Z]{2,}/.test(strippedLine);
      const hasLatexOutsideDollars = /\\[a-zA-Z]{2,}/.test(
        trimmed.replace(/\$[^$\n]+\$/g, ' ')
      );
      const cmdMatches = strippedLine.match(/\\[a-zA-Z]{2,}/g) || [];
      const hasStructuralLatex = /\\(?:frac|dfrac|tfrac|cfrac|sqrt|boxed|int|iint|iiint|oint|sum|prod|lim|tag)\b/.test(
        strippedLine
      );
      const hasMathRelationOrTag = /[=<>]|\\(?:tag|boxed|approx|equiv|le|leq|ge|geq|neq|to|Rightarrow|int|iint|iiint|oint|sum|prod|lim|frac|dfrac|nabla|partial|sqrt)\b/.test(
        strippedLine
      );

      if (
        !isNaturalProse &&
        hasLatexOutsideDollars &&
        strippedLine &&
        (hasStructuralLatex || (hasMathRelationOrTag && (startsWithLatexCmd || cmdMatches.length >= 2)))
      ) {
        return `\n\n$$${strippedLine}$$\n\n`;
      }
      return line;
    })
    .join('\n');

  // Helper: mask ALL valid $$...$$ and $...$ (tight OR space-padded when containing math tokens)
  const existingMathBlocks: string[] = [];
  const maskMathBlock = (rawMathBlock: string): string => {
    const token = `EXISTINGMATHMASK${existingMathBlocks.length}ENDMASK`;
    existingMathBlocks.push(rawMathBlock);
    return token;
  };
  const unmaskInlineExpr = (expr: string): string =>
    expr.replace(/EXISTINGMATHMASK(\d+)ENDMASK/g, (_, idx) => {
      const m = existingMathBlocks[parseInt(idx, 10)] ?? '';
      return m.replace(/^\$\$?|\$\$?$/g, '').trim();
    });

  result = result.replace(
    /(\$\$[\s\S]*?\$\$|(?<!\\)\$(?!\s)(?:\\\$|[^$\n\r])+?(?<!\s|\$|\\)\$|(?<!\\)\$(?!\$)(?:\\\$|[^$\n\r])*?(?:\\[a-zA-Z]+|[\^_{}=<>±×÷≈≤≥∞∂∇∫∑∏√α-ωΑ-Ω])(?:\\\$|[^$\n\r])*?(?<!\\|\$)\$)/g,
    (m) => {
      const isDisp = m.startsWith('$$') && m.endsWith('$$');
      const inner = isDisp ? m.slice(2, -2).trim() : m.slice(1, -1).trim();
      if (!inner || !sanitizeLatexCandidate(inner)) return '';
      if (isNaturalLanguageText(inner)) return inner;
      return maskMathBlock(m);
    }
  );

  // Balanced-brace helper for extracting {...} arguments accurately
  const scanBalancedBraces = (src: string, openIdx: number): number => {
    if (openIdx >= src.length || src[openIdx] !== '{') return -1;
    let depth = 0;
    let pos = openIdx;
    while (pos < src.length) {
      const ch = src[pos];
      if (ch === '\\' && pos + 1 < src.length) {
        pos += 2;
        continue;
      }
      if (ch === '{') depth++;
      else if (ch === '}') {
        depth--;
        if (depth === 0) return pos + 1;
      }
      pos++;
    }
    return -1;
  };

  // 2d. Repair and wrap any bare/unwrapped \boxed{...} formulas outside $...$/$$...$$ using balanced brace scanning
  if (result.includes('\\boxed')) {
    let out = '';
    let cursor = 0;
    while (cursor < result.length) {
      const boxIdx = result.indexOf('\\boxed', cursor);
      if (boxIdx === -1) {
        out += result.slice(cursor);
        break;
      }
      out += result.slice(cursor, boxIdx);
      let braceStart = boxIdx + 6;
      while (braceStart < result.length && /\s/.test(result[braceStart])) braceStart++;
      const endPos = scanBalancedBraces(result, braceStart);
      if (endPos === -1) {
        out += '\\boxed';
        cursor = boxIdx + 6;
        continue;
      }
      const rawBoxed = unmaskInlineExpr(result.slice(boxIdx, endPos));
      const cleanBoxed = stripLeakedMathDollars(rawBoxed).replace(/\s{2,}/g, ' ').trim();
      out += cleanBoxed ? maskMathBlock(`$$${cleanBoxed}$$`) : '';
      cursor = endPos;
    }
    result = out;
  }

  // 2e. Heal bare/split inline \frac{...}{...}, \dfrac{...}{...}, \tfrac{...}{...}, \sqrt{...} with nested braces or masked fragments
  const wrapBalancedLatexCommands = (input: string, cmdRegex: RegExp, argCount: number): string => {
    let out = '';
    let cursor = 0;
    cmdRegex.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = cmdRegex.exec(input)) !== null) {
      const idx = match.index;
      if (idx < cursor) continue;
      out += input.slice(cursor, idx);
      let pos = idx + match[0].length;
      // Optional [...] argument for \sqrt[n]{x}
      while (pos < input.length && /[ \t]/.test(input[pos])) pos++;
      if (input[pos] === '[' && match[0].includes('sqrt')) {
        const closeBracket = input.indexOf(']', pos);
        if (closeBracket !== -1 && closeBracket - pos < 24) {
          pos = closeBracket + 1;
        }
      }
      let ok = true;
      for (let a = 0; a < argCount; a++) {
        while (pos < input.length && /[ \t]/.test(input[pos])) pos++;
        const nextEnd = scanBalancedBraces(input, pos);
        if (nextEnd === -1) {
          ok = false;
          break;
        }
        pos = nextEnd;
      }
      if (!ok) {
        out += match[0];
        cursor = idx + match[0].length;
        cmdRegex.lastIndex = cursor;
        continue;
      }
      const rawExpr = unmaskInlineExpr(input.slice(idx, pos));
      const cleanExpr = stripLeakedMathDollars(rawExpr);
      out += cleanExpr ? maskMathBlock(`$${cleanExpr}$`) : '';
      cursor = pos;
      cmdRegex.lastIndex = cursor;
    }
    out += input.slice(cursor);
    return out;
  };

  if (/\\(?:frac|dfrac|tfrac|cfrac|sqrt)\b/.test(result)) {
    result = wrapBalancedLatexCommands(result, /\\(?:frac|dfrac|tfrac|cfrac)(?![a-zA-Z])/g, 2);
    result = wrapBalancedLatexCommands(result, /\\sqrt(?![a-zA-Z])/g, 1);
  }

  // 2f. Heal bare script expressions containing LaTeX commands or masked math inside {...} (e.g. e^{h\nu/k_{BT}} or e^{h\nu/ EXISTINGMATHMASK } -1 $)
  result = result
    .split('\n')
    .map((line) => {
      if (!line.includes('^{') && !line.includes('_{')) return line;
      let out = '';
      let cursor = 0;
      const scriptHeadRegex = /(?<![\\$a-zA-Z0-9_])([a-zA-Z0-9]+)\s*([\^_])\s*\{/g;
      let m: RegExpExecArray | null;
      while ((m = scriptHeadRegex.exec(line)) !== null) {
        const startIdx = m.index;
        if (startIdx < cursor) continue;
        const braceIdx = line.indexOf('{', startIdx + m[1].length);
        const endPos = scanBalancedBraces(line, braceIdx);
        if (endPos === -1) continue;
        const inner = line.slice(braceIdx + 1, endPos - 1);
        const hasLatexOrMask = /\\[a-zA-Z]+|EXISTINGMATHMASK\d+ENDMASK/.test(inner);
        if (!hasLatexOrMask) continue;

        out += line.slice(cursor, startIdx);
        let finalEnd = endPos;
        const restOfLine = line.slice(endPos);
        // Check if followed by an arithmetic continuation ending with an unmatched stray '$' (e.g. " - 1 $")
        const unmaskedRestDollars = (restOfLine.match(/(?<!\\)\$/g) || []).length;
        const strayTrailMatch =
          unmaskedRestDollars === 1
            ? restOfLine.match(/^(\s*[+\-*/=<>]\s*(?:[a-zA-Z0-9_]+|EXISTINGMATHMASK\d+ENDMASK|\s)*?)\s*(?<!\\)\$(?=\s|$|[.,;:!?])/)
            : null;

        let combinedRaw = line.slice(startIdx, endPos);
        if (strayTrailMatch) {
          combinedRaw += strayTrailMatch[1];
          finalEnd = endPos + strayTrailMatch[0].length;
        }
        const cleaned = stripLeakedMathDollars(unmaskInlineExpr(combinedRaw));
        out += cleaned ? maskMathBlock(`$${cleaned}$`) : '';
        cursor = finalEnd;
        scriptHeadRegex.lastIndex = cursor;
      }
      out += line.slice(cursor);
      return out;
    })
    .join('\n');

  // 2g. Heal bare function/parenthesized math expressions containing LaTeX commands (e.g. u(\nu,T), f(\theta,\phi), \psi(\vec{r}, t))
  result = result.replace(
    /(?<![\\$a-zA-Z0-9_])((?:\\[a-zA-Z]+|[a-zA-Z][a-zA-Z0-9_]*)\([^()\n]*\\[a-zA-Z]+[^()\n]*\))(?![$])/g,
    (match) => {
      const cleaned = stripLeakedMathDollars(unmaskInlineExpr(match));
      return cleaned ? maskMathBlock(`$${cleaned}$`) : match;
    }
  );

  // 3. Fix \S_1, \S_2, \S_n where \S was mistakenly used with backslashes
  result = result.replace(/(?:^|(?<=[\s,;:!?]))\\+(?:\s*\\+)?\s*S_([0-9a-zA-Z]+)(?:\\+)?(?=[.,;:!?\s]|$)/g, ' $S_$1$ ');

  // 4. Fix \ \phi+d\phi\ or \phi+d\phi\ expressions
  result = result.replace(/\\*\\?phi\s*\+\s*d\s*\\*\\?phi\\*/gi, '$\\phi + d\\phi$');

  // 5. Greek letters wrapped in backslashes (e.g. \ \phi\ or \phi\ or \theta\)
  const greekLetters = 'alpha|beta|gamma|delta|epsilon|zeta|eta|theta|iota|kappa|lambda|mu|nu|xi|omicron|pi|rho|sigma|tau|upsilon|phi|chi|psi|omega';
  result = result.replace(new RegExp(`(?:^|(?<=[\\s,;:!?]))\\\\+(?:\\s*\\\\+)?\\s*\\\\?(${greekLetters})\\s*\\\\?(?=[.,;:!?\\s]|$)`, 'gi'), ' $\\$1$ ');

  // 6. Standalone point variables wrapped in backslashes (e.g. \ P \ or \ Q \ or \ S_1 \)
  result = result.replace(/(?:^|\s)\\+\s*([PQR])\s*\\+(?=[.,;:!?\s]|$)/g, ' $$1$ ');

  // 7. Degree formulas and circ expressions (e.g. \cos 0^\circ = 1, \theta = 0^\circ)
  result = result.replace(/\\?cos\s*0\^\{?[^}]*circ\s*=\s*1\}?/gi, '$\\cos 0^\\circ = 1$');
  result = result.replace(/\\?theta\s*=\s*0\^\{?[^}]*circ\}?/gi, '$\\theta = 0^\\circ$');
  result = result.replace(/(?<![\$\w])0\^\{?[^}]*circ\s*=\s*1\}?/gi, '$0^\\circ = 1$');
  result = result.replace(/(?<![\$\w])0\^\{?[^}]*circ\}?(?![\$\w])/gi, '$0^\\circ$');
  result = result.replace(/\^\{?[^}]*circ\}?/gi, '^\\circ');

  // 8b. Auto-wrap standalone LaTeX relation/symbol expressions outside $...$ (including `\approx EXISTINGMATHMASK` or `\approx 10^{19}`)
  const standaloneLatexCmds =
    'approx|sim|simeq|cong|equiv|neq|ne|le|leq|ge|geq|ll|gg|pm|mp|times|cdot|div|propto|infty|partial|nabla|forall|exists|in|notin|subset|subseteq|cup|cap';
  result = result.replace(
    new RegExp(
      `(?<!\\\\)\\\\(${standaloneLatexCmds})(?![a-zA-Z])(?:\\s*(?:EXISTINGMATHMASK\\d+ENDMASK|[\\+\\-]?[0-9]+(?:\\.[0-9]+)?(?:\\s*(?:\\^|\\\\\\^)\\s*(?:\\{[^}\\n]*\\}|[\\+\\-]?[0-9a-zA-Z]+)?)?))?`,
      'g'
    ),
    (match) => {
      const merged = unmaskInlineExpr(match).replace(/\s{2,}/g, ' ').trim();
      return `$${merged}$`;
    }
  );

  // Restore masked math expressions verbatim
  result = result.replace(/EXISTINGMATHMASK(\d+)ENDMASK/g, (_, idx) => existingMathBlocks[parseInt(idx, 10)] ?? '');

  // 9. Clean up awkward spacing before punctuation caused by ChatGPT backslash stripping (e.g. "$S_1$ :" -> "$S_1$:", "$\phi$ ." -> "$\phi$.")
  result = result.replace(/([$])\s+([.,;:!?])/g, '$1$2');
  // Collapse multiple horizontal spaces and tabs without destroying newlines
  result = result.replace(/[^\S\r\n]{2,}/g, ' ');
  // Clean up excessive blank lines (more than 2 consecutive newlines)
  result = result.replace(/\n{3,}/g, '\n\n');

  // Restore masked code blocks verbatim
  result = result.replace(/LATEXCODEMASK(\d+)ENDMASK/g, (_, idx) => fencedPreserved[parseInt(idx, 10)] ?? '');

  return result;
}

/**
 * Checks if plain text is a cohesive ChatGPT note, scientific lecture or math explanation
 * containing equations, boxes, or diagrams that should be preserved in a single block.
 */
export function isSingleNoteWithMathOrImages(text: string): boolean {
  if (!text) return false;
  const hasLatex = text.includes('$$') || text.includes('\\boxed') || text.includes('\\int') || text.includes('\\iiint') || text.includes('\\oiint') || text.includes('\\frac') || text.includes('\\vec') || text.includes('\\nabla') || text.includes('\\[') || /\\S_\d\\/.test(text) || /\\phi\\/.test(text);
  const hasImage = text.includes('![') || text.includes('<img');
  const hasChatGptStructure = text.includes('Your PDF:') || text.includes('equipotential') || (hasLatex && (text.includes('###') || text.includes('Theorem') || text.includes('Method 1:') || text.includes('Step 1:')));
  return (hasLatex && hasImage) || hasChatGptStructure || (hasLatex && text.length > 200);
}

/**
 * Checks if HTML is generated by ChatGPT, KaTeX, MathJax, or contains math equations & images
 * that belong in a unified single paragraph block.
 */
export function isChatGptOrSingleNoteHtml(html: string): boolean {
  if (!html) return false;
  const lower = html.toLowerCase();
  return (
    lower.includes('katex') ||
    lower.includes('math/tex') ||
    lower.includes('math-inline') ||
    lower.includes('math-block') ||
    lower.includes('mjx-') ||
    lower.includes('annotation') ||
    lower.includes('<img') ||
    lower.includes('data-latex-math') ||
    lower.includes('data-math') ||
    lower.includes('your pdf:') ||
    lower.includes('prose') ||
    lower.includes('markdown') ||
    lower.includes('chatgpt') ||
    lower.includes('<table') ||
    lower.includes('<sup') ||
    lower.includes('<sub') ||
    (lower.includes('$$') && lower.includes('<p')) ||
    (lower.includes('<h') && lower.includes('<p')) ||
    lower.includes('\\boxed')
  );
}

export interface HtmlClipboardExtraction {
  markdown: string;
  imageMetaByUrl: Map<string, ExtractedClipboardImageMeta>;
  hasBlobImages: boolean;
  identifiedLinks: Array<{ url: string; label: string }>;
}

/**
 * Converts rich HTML (from Gemini, ChatGPT, Claude, Perplexity, Google Docs, or web browsers)
 * into clean Markdown plus extracted image-source and link metadata.
 */
export function convertHtmlToSingleMarkdown(html: string): string {
  return extractHtmlClipboardContent(html).markdown;
}

export function extractHtmlClipboardContent(html: string): HtmlClipboardExtraction {
  const imageMetaByUrl = new Map<string, ExtractedClipboardImageMeta>();
  const identifiedLinks: Array<{ url: string; label: string }> = [];
  let hasBlobImages = false;

  if (!html) {
    return { markdown: '', imageMetaByUrl, hasBlobImages, identifiedLinks };
  }

  const lowerHtml = html.toLowerCase();
  const isChatGptHtml =
    lowerHtml.includes('chatgpt') ||
    lowerHtml.includes('oaiusercontent') ||
    lowerHtml.includes('oaistatic') ||
    lowerHtml.includes('data-message-author-role') ||
    lowerHtml.includes('/backend-api/') ||
    lowerHtml.includes('markdown prose');

  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(html, 'text/html');

    // Helper: reconstruct LaTeX from MathML when <annotation> / data-math is missing (e.g. MathJax assistive-mml or partial KaTeX copy)
    const mathmlToLatex = (el: Element | null): string => {
      if (!el) return '';
      const tag = el.tagName.toLowerCase();
      const children = Array.from(el.children);
      const wrapGroup = (s: string) => (s.length === 1 && /^[a-zA-Z0-9]$/.test(s) ? s : `{${s}}`);
      if (tag === 'math' || tag === 'mrow' || tag === 'semantics' || tag === 'mpadded' || tag === 'mstyle') {
        const filtered = tag === 'semantics' ? children.filter((c) => c.tagName.toLowerCase() !== 'annotation' && c.tagName.toLowerCase() !== 'annotation-xml') : children;
        return filtered.map((c) => mathmlToLatex(c)).join('');
      }
      if (tag === 'mfrac' && children.length >= 2) {
        return `\\frac{${mathmlToLatex(children[0])}}{${mathmlToLatex(children[1])}}`;
      }
      if (tag === 'msup' && children.length >= 2) {
        return `${wrapGroup(mathmlToLatex(children[0]))}^{${mathmlToLatex(children[1])}}`;
      }
      if (tag === 'msub' && children.length >= 2) {
        return `${wrapGroup(mathmlToLatex(children[0]))}_{${mathmlToLatex(children[1])}}`;
      }
      if (tag === 'msubsup' && children.length >= 3) {
        return `${wrapGroup(mathmlToLatex(children[0]))}_{${mathmlToLatex(children[1])}}^{${mathmlToLatex(children[2])}}`;
      }
      if (tag === 'msqrt') {
        return `\\sqrt{${children.map((c) => mathmlToLatex(c)).join('')}}`;
      }
      if (tag === 'mroot' && children.length >= 2) {
        return `\\sqrt[${mathmlToLatex(children[1])}]{${mathmlToLatex(children[0])}}`;
      }
      if (tag === 'mtext') {
        const txt = (el.textContent || '').trim();
        return txt ? `\\text{${txt}}` : '';
      }
      if (tag === 'mspace') return ' ';
      if (tag === 'mfenced') {
        const open = el.getAttribute('open') || '(';
        const close = el.getAttribute('close') || ')';
        return `${open}${children.map((c) => mathmlToLatex(c)).join(',')}${close}`;
      }
      return sanitizeLatexCandidate((el.textContent || '').trim());
    };

    // 1. Process all KaTeX / Gemini / MathJax / JottingLabs elements: extract original LaTeX formula
    const mathNodes = Array.from(
      doc.querySelectorAll(
        '.katex-display, .katex, [data-raw-latex], [data-latex-math], [data-math], .math-block, .math-inline, math-block, math-inline, mjx-container'
      )
    );
    mathNodes.forEach((node) => {
      if (!node.isConnected) return;

      let latex = '';
      const annotation = node.querySelector('annotation[encoding="application/x-tex"], annotation');
      const rawLatexAttr = node.getAttribute('data-raw-latex') || '';
      if (annotation && annotation.textContent) {
        latex = annotation.textContent.trim();
      } else if (rawLatexAttr) {
        latex = sanitizeLatexCandidate(rawLatexAttr);
      } else if (node.getAttribute('data-latex-math')) {
        const rawAttr = node.getAttribute('data-latex-math') || '';
        try {
          latex = decodeURIComponent(rawAttr);
        } catch {
          latex = rawAttr;
        }
      } else if (node.getAttribute('data-math')) {
        latex = (node.getAttribute('data-math') || '').trim();
      } else {
        const mathScript = node.querySelector('script[type="math/tex"]');
        if (mathScript?.textContent) {
          latex = mathScript.textContent.trim();
        } else {
          const mathEl = node.querySelector('math');
          if (mathEl) {
            latex = mathmlToLatex(mathEl).trim();
          }
        }
      }

      const cleanLatex = sanitizeLatexCandidate(latex);
      const inCompactContainer = Boolean(node.closest('td, th, li, h1, h2, h3, h4, h5, h6'));
      const isDisplay =
        !inCompactContainer &&
        (node.classList.contains('katex-display') ||
          node.classList.contains('math-block') ||
          node.tagName.toLowerCase() === 'math-block' ||
          node.getAttribute('data-latex-display') === 'true' ||
          rawLatexAttr.trim().startsWith('$$') ||
          node.getAttribute('display') === 'true' ||
          node.getAttribute('display') === 'block');

      if (cleanLatex) {
        const replacement = isDisplay ? `\n\n$$\n${cleanLatex}\n$$\n\n` : `$${cleanLatex}$`;
        const textNode = doc.createTextNode(replacement);
        node.parentNode?.replaceChild(textNode, node);
      } else {
        // Prevent raw .katex-html / .katex-mathml / mjx-container layout spans from splitting into broken fragments
        node.querySelectorAll('.katex-mathml, mjx-assistive-mml').forEach((dup) => dup.remove());
        const fallbackText = (node.textContent || '').replace(/\s+/g, ' ').trim();
        const textNode = doc.createTextNode(fallbackText);
        node.parentNode?.replaceChild(textNode, node);
      }
    });

    // 2. Process MathJax <script type="math/tex"> elements if any remain
    const mathjaxNodes = Array.from(doc.querySelectorAll('script[type*="math/tex"]'));
    mathjaxNodes.forEach((node) => {
      if (!node.isConnected) return;
      const latex = node.textContent?.trim() || '';
      if (!latex) return;
      const inCompactContainer = Boolean(node.closest('td, th, li, h1, h2, h3, h4, h5, h6'));
      const isDisplay = !inCompactContainer && (node.getAttribute('mode') === 'display' || (node.getAttribute('type') || '').includes('mode=display'));
      const replacement = isDisplay ? `\n\n$$\n${latex}\n$$\n\n` : `$${latex}$`;
      const textNode = doc.createTextNode(replacement);
      node.parentNode?.replaceChild(textNode, node);
    });

    // 3. Process Images <img> and <picture> (including ChatGPT search image cards wrapped in <a>)
    const pickBestSrcFromSrcset = (srcset: string): string => {
      if (!srcset) return '';
      const candidates = srcset
        .split(',')
        .map((entry) => {
          const parts = entry.trim().split(/\s+/);
          const candidateUrl = parts[0] || '';
          const descriptor = parts[1] || '1x';
          let weight = 1;
          if (descriptor.endsWith('w')) {
            weight = parseFloat(descriptor) || 1;
          } else if (descriptor.endsWith('x')) {
            weight = (parseFloat(descriptor) || 1) * 1000;
          }
          return { url: candidateUrl, weight };
        })
        .filter((c) => Boolean(c.url));
      if (candidates.length === 0) return '';
      candidates.sort((a, b) => b.weight - a.weight);
      return candidates[0].url;
    };

    const resolveImgRawSrc = (img: HTMLImageElement): string => {
      const directSrc =
        img.getAttribute('src') ||
        img.getAttribute('data-src') ||
        img.getAttribute('data-original') ||
        img.getAttribute('data-lazy-src') ||
        '';
      const imgSrcset = pickBestSrcFromSrcset(img.getAttribute('srcset') || img.getAttribute('data-srcset') || '');
      const pictureEl = img.closest('picture');
      const pictureSource = pictureEl?.querySelector('source[srcset]')?.getAttribute('srcset') || '';
      const pictureSrc = pickBestSrcFromSrcset(pictureSource);

      if (imgSrcset && (!directSrc || directSrc.startsWith('data:image/gif'))) return imgSrcset;
      if (pictureSrc && !directSrc) return pictureSrc;
      return directSrc || imgSrcset || pictureSrc;
    };

    const isTinyUiOrFavicon = (img: HTMLImageElement, src: string): boolean => {
      const lowerSrc = src.toLowerCase();
      if (
        lowerSrc.includes('google.com/s2/favicons') ||
        lowerSrc.includes('icons.duckduckgo.com') ||
        lowerSrc.includes('favicon.ico') ||
        lowerSrc.includes('apple-touch-icon') ||
        lowerSrc.startsWith('data:image/svg+xml')
      ) {
        return true;
      }

      const wAttr = Number(img.getAttribute('width') || '0');
      const hAttr = Number(img.getAttribute('height') || '0');

      const isKnownContentImage =
        isLikelyImageUrl(src) &&
        (lowerSrc.includes('images.openai.com') ||
          lowerSrc.includes('oaiusercontent.com') ||
          lowerSrc.includes('cdn.openai.com') ||
          lowerSrc.includes('/backend-api/estuary/content'));

      if (isKnownContentImage) {
        return (wAttr > 0 && wAttr <= 16) || (hAttr > 0 && hAttr <= 16);
      }

      if ((wAttr > 0 && wAttr <= 24) || (hAttr > 0 && hAttr <= 24)) {
        return true;
      }
      const cls = (img.getAttribute('class') || '').toLowerCase();
      const parentAnchor = img.closest('a');
      if (parentAnchor) {
        const anchorText = (parentAnchor.textContent || '').trim();
        if (
          anchorText.length > 0 &&
          (/(?:^|\s)(?:w-[2-6]|h-[2-6]|size-[2-6]|favicon|avatar|icon)(?:\s|$)/.test(cls) ||
            (wAttr > 0 && wAttr <= 32 && hAttr > 0 && hAttr <= 32))
        ) {
          return true;
        }
      }
      return false;
    };

    const imgNodes = Array.from(doc.querySelectorAll('img'));
    imgNodes.forEach((img) => {
      if (!img.isConnected) return;
      const rawSrc = resolveImgRawSrc(img).trim();
      if (!rawSrc) {
        img.remove();
        return;
      }

      if (isTinyUiOrFavicon(img, rawSrc)) {
        img.remove();
        return;
      }

      const rawAlt = (img.getAttribute('alt') || img.getAttribute('title') || '').replace(/[\r\n]+/g, ' ').trim();
      const safeAlt = (rawAlt || 'Image').replace(/[\[\]]/g, '');

      let cleanSrc = '';
      if (rawSrc.startsWith('blob:')) {
        hasBlobImages = true;
        cleanSrc = '__BLOB_IMAGE__';
      } else {
        cleanSrc = normalizeCopiedUrl(rawSrc, { isChatGpt: isChatGptHtml });
        if (!cleanSrc || !isSafeImageUrl(cleanSrc)) {
          return;
        }
      }

      const wrappingAnchor = img.closest('a[href]') as HTMLAnchorElement | null;
      const enclosingFigure = img.closest('figure');
      const captionLink = enclosingFigure?.querySelector('figcaption a[href]') as HTMLAnchorElement | null;
      const anchorHrefRaw = wrappingAnchor?.getAttribute('href') || captionLink?.getAttribute('href') || '';
      const anchorHref = anchorHrefRaw ? normalizeCopiedUrl(anchorHrefRaw, { isChatGpt: isChatGptHtml }) : '';
      const validSourceUrl = anchorHref && isSafeExternalUrl(anchorHref) ? anchorHref : undefined;

      let remainingAnchorText = '';
      if (wrappingAnchor && wrappingAnchor.querySelectorAll('img').length === 1) {
        const cloneAnchor = wrappingAnchor.cloneNode(true) as HTMLElement;
        cloneAnchor.querySelectorAll('img, svg, button').forEach((n) => n.remove());
        remainingAnchorText = (cloneAnchor.textContent || '').replace(/\s+/g, ' ').trim();
      }

      const effectiveAlt =
        (!rawAlt || safeAlt === 'Image') && remainingAnchorText && remainingAnchorText.length <= 220
          ? remainingAnchorText.replace(/[\[\]]/g, '')
          : safeAlt;

      if (cleanSrc !== '__BLOB_IMAGE__') {
        const sourceTitle =
          (wrappingAnchor?.getAttribute('title') || '').trim() ||
          (captionLink?.textContent || '').trim() ||
          (remainingAnchorText && remainingAnchorText.length <= 220 ? remainingAnchorText : '') ||
          (validSourceUrl ? getUrlHostname(validSourceUrl) : getUrlHostname(cleanSrc));
        imageMetaByUrl.set(cleanSrc, {
          sourceUrl: validSourceUrl || (/^https?:\/\//i.test(cleanSrc) ? cleanSrc : undefined),
          sourceTitle: sourceTitle || undefined,
          caption: effectiveAlt,
        });
      }

      if (validSourceUrl) {
        identifiedLinks.push({
          url: validSourceUrl,
          label: effectiveAlt || getUrlHostname(validSourceUrl),
        });
      }

      // If <a> wraps only this image + card title/host label (up to 220 chars, no multi-paragraph prose),
      // unwrap the whole <a> cleanly so serializeNode doesn't mangle [![alt](img)](href)
      if (wrappingAnchor && wrappingAnchor.querySelectorAll('img').length === 1) {
        const host = validSourceUrl ? getUrlHostname(validSourceUrl) : '';
        const hasHeavyProse =
          Boolean(wrappingAnchor.querySelector('ul, ol, table, pre, blockquote')) ||
          remainingAnchorText.length > 220;
        const isOnlyHostOrCaption =
          !remainingAnchorText ||
          remainingAnchorText.toLowerCase() === host.toLowerCase() ||
          remainingAnchorText.toLowerCase() === effectiveAlt.toLowerCase() ||
          !hasHeavyProse;

        if (isOnlyHostOrCaption) {
          const replacementMd = validSourceUrl && validSourceUrl !== cleanSrc
            ? `\n\n[![${effectiveAlt}](${cleanSrc})](${validSourceUrl})\n\n`
            : `\n\n![${effectiveAlt}](${cleanSrc})\n\n`;
          const textNode = doc.createTextNode(replacementMd);
          wrappingAnchor.parentNode?.replaceChild(textNode, wrappingAnchor);
          return;
        }
      }

      const replacement = `\n\n![${effectiveAlt}](${cleanSrc})\n\n`;
      const textNode = doc.createTextNode(replacement);
      img.parentNode?.replaceChild(textNode, img);
    });

    // 3b. Extract CSS background-image thumbnails (e.g. ChatGPT search cards using div style="background-image: url(...)")
    const bgStyledNodes = Array.from(doc.querySelectorAll('[style*="background-image"], [style*="background:"]'));
    bgStyledNodes.forEach((bgEl) => {
      if (!bgEl.isConnected) return;
      if (bgEl.querySelector('img') || (bgEl.textContent || '').includes('![')) return;
      const styleAttr = bgEl.getAttribute('style') || '';
      const bgMatch = styleAttr.match(/url\(\s*(['"]?)([^'")]+)\1\s*\)/i);
      if (!bgMatch) return;
      const rawBg = bgMatch[2].trim();
      if (!rawBg || rawBg.toLowerCase().startsWith('data:image/svg+xml')) return;

      const cleanBg = normalizeCopiedUrl(rawBg, { isChatGpt: isChatGptHtml });
      if (!cleanBg || !isSafeImageUrl(cleanBg) || !isLikelyImageUrl(cleanBg)) return;

      const wrappingAnchor = bgEl.closest('a[href]') as HTMLAnchorElement | null;
      const anchorHrefRaw = wrappingAnchor?.getAttribute('href') || '';
      const anchorHref = anchorHrefRaw ? normalizeCopiedUrl(anchorHrefRaw, { isChatGpt: isChatGptHtml }) : '';
      const validSourceUrl = anchorHref && isSafeExternalUrl(anchorHref) ? anchorHref : undefined;

      let remainingAnchorText = '';
      if (wrappingAnchor && !wrappingAnchor.querySelector('img')) {
        const cloneAnchor = wrappingAnchor.cloneNode(true) as HTMLElement;
        cloneAnchor.querySelectorAll('svg, button').forEach((n) => n.remove());
        remainingAnchorText = (cloneAnchor.textContent || '').replace(/\s+/g, ' ').trim();
      }

      const caption = (
        (bgEl.getAttribute('aria-label') || bgEl.getAttribute('title') || remainingAnchorText || 'Image')
          .replace(/[\r\n]+/g, ' ')
          .replace(/[\[\]]/g, '')
          .trim() || 'Image'
      );

      if (!imageMetaByUrl.has(cleanBg)) {
        imageMetaByUrl.set(cleanBg, {
          sourceUrl: validSourceUrl || (/^https?:\/\//i.test(cleanBg) ? cleanBg : undefined),
          sourceTitle: (wrappingAnchor?.getAttribute('title') || '').trim() || caption || getUrlHostname(validSourceUrl || cleanBg),
          caption,
        });
      }

      if (validSourceUrl) {
        identifiedLinks.push({ url: validSourceUrl, label: caption });
      }

      if (wrappingAnchor && !wrappingAnchor.querySelector('img') && remainingAnchorText.length <= 220) {
        const replacementMd = validSourceUrl && validSourceUrl !== cleanBg
          ? `\n\n[![${caption}](${cleanBg})](${validSourceUrl})\n\n`
          : `\n\n![${caption}](${cleanBg})\n\n`;
        wrappingAnchor.parentNode?.replaceChild(doc.createTextNode(replacementMd), wrappingAnchor);
        return;
      }

      bgEl.parentNode?.replaceChild(doc.createTextNode(`\n\n![${caption}](${cleanBg})\n\n`), bgEl);
    });

    // 4. Process Badges / Spans with background or styling (like 'Your PDF: Page 4')
    const badgeNodes = Array.from(doc.querySelectorAll('span, button'));
    badgeNodes.forEach((span) => {
      const text = span.textContent?.trim() || '';
      if (/Your PDF:\s*Page\s*\d+/i.test(text)) {
        const replacement = `\n<span class="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-950/80 text-emerald-400 border border-emerald-800/80">${text}</span>\n`;
        const textNode = doc.createTextNode(replacement);
        span.parentNode?.replaceChild(textNode, span);
      }
    });

    // Extract plain text inside <pre> or <code> without inserting ** / <b> / HTML artifacts
    const extractPlainCodeText = (node: Node): string => {
      if (node.nodeType === Node.TEXT_NODE) {
        return (node.nodeValue || '').replace(/\u00A0/g, ' ');
      }
      if (node.nodeType !== Node.ELEMENT_NODE) {
        return '';
      }
      const el = node as HTMLElement;
      const tag = el.tagName.toLowerCase();
      if (tag === 'button' || tag === 'svg') return '';
      if (tag === 'br') return '\n';

      let text = '';
      el.childNodes.forEach((child) => {
        text += extractPlainCodeText(child);
      });
      if ((tag === 'div' || tag === 'p' || tag === 'tr') && text && !text.endsWith('\n')) {
        text += '\n';
      }
      return text;
    };

    const escapeCellPipes = (cellMd: string): string => {
      // Mask inline code and $...$ math before escaping bare pipes
      const kept: string[] = [];
      const masked = cellMd.replace(/(`[^`\n]+`|\$[^$\n]+\$)/g, (m) => {
        const tok = `CELLMASK${kept.length}END`;
        kept.push(m);
        return tok;
      });
      const escaped = masked.replace(/(?<!\\)\|/g, '\\|');
      return escaped.replace(/CELLMASK(\d+)END/g, (_, idx) => kept[parseInt(idx, 10)] || '');
    };

    type ListContext = {
      type: 'ul' | 'ol';
      index: number;
      depth: number;
      insideLi?: boolean;
      insideTableCell?: boolean;
    };

    // Helper recursive serializer for DOM to Markdown
    const serializeNode = (node: Node, listCtx?: ListContext): string => {
      if (node.nodeType === Node.TEXT_NODE) {
        return (node.nodeValue || '').replace(/\u00A0/g, ' ');
      }
      if (node.nodeType !== Node.ELEMENT_NODE) {
        return '';
      }

      const el = node as HTMLElement;
      const tag = el.tagName.toLowerCase();

      // Skip hidden screen-reader elements, scripts, styles, SVGs
      if (tag === 'style' || tag === 'script' || tag === 'svg' || tag === 'noscript') {
        return '';
      }
      if (el.classList?.contains('sr-only')) {
        return '';
      }

      // Skip UI action buttons (e.g. ChatGPT "Copy code", Gemini "Export to Sheets", feedback icons)
      if (tag === 'button') {
        const btnText = (el.textContent || '').trim().toLowerCase();
        if (
          !btnText ||
          btnText.includes('copy') ||
          btnText.includes('export to sheets') ||
          btnText === 'edit' ||
          btnText === 'run' ||
          btnText === 'more' ||
          btnText === 'share'
        ) {
          return '';
        }
      }

      // Skip Gemini / ChatGPT table action toolbars
      if (
        el.className &&
        typeof el.className === 'string' &&
        (el.className.includes('table-footer') ||
          el.className.includes('export-sheets') ||
          el.className.includes('code-block-decoration'))
      ) {
        return '';
      }

      // If it's our styled span badge
      if (tag === 'span' && el.className.includes('bg-emerald-950')) {
        return el.outerHTML;
      }

      // HTML Table -> Clean GFM Markdown Table
      if (tag === 'table') {
        const allTrs = Array.from(el.querySelectorAll('tr')).filter((tr) => tr.closest('table') === el);
        if (allTrs.length === 0) return '';

        const headerRows: string[][] = [];
        const bodyRows: string[][] = [];

        allTrs.forEach((tr) => {
          const cells = Array.from(tr.children).filter(
            (c) => c.tagName.toLowerCase() === 'th' || c.tagName.toLowerCase() === 'td'
          ) as HTMLElement[];
          if (cells.length === 0) return;

          const rowValues = cells.map((cell) => {
            let cellContent = '';
            cell.childNodes.forEach((child) => {
              cellContent += serializeNode(child, { type: 'ul', index: 1, depth: 0, insideTableCell: true });
            });
            const normalizedCell = cellContent
              .replace(/\r?\n+/g, ' ')
              .replace(/\s{2,}/g, ' ')
              .trim();
            return escapeCellPipes(normalizedCell);
          });

          const isHeaderRow =
            Boolean(tr.closest('thead')) ||
            (headerRows.length === 0 && bodyRows.length === 0 && cells.every((c) => c.tagName.toLowerCase() === 'th'));

          if (isHeaderRow && headerRows.length === 0) {
            headerRows.push(rowValues);
          } else {
            bodyRows.push(rowValues);
          }
        });

        let headers = headerRows[0] || [];
        if (headers.length === 0 && bodyRows.length > 0) {
          headers = bodyRows.shift() || [];
        }
        if (headers.length === 0) return '';

        const numCols = Math.max(headers.length, ...bodyRows.map((r) => r.length), 1);
        while (headers.length < numCols) headers.push('');

        const formatRow = (cells: string[]) => {
          const padded = [...cells];
          while (padded.length < numCols) padded.push('');
          return `| ${padded.slice(0, numCols).join(' | ')} |`;
        };

        const sepLine = `| ${Array.from({ length: numCols }, () => '---').join(' | ')} |`;
        const lines = [formatRow(headers), sepLine, ...bodyRows.map(formatRow)];
        return `\n\n${lines.join('\n')}\n\n`;
      }

      // Fenced Code Blocks <pre> (including ChatGPT/Claude/Gemini header wrappers)
      if (tag === 'pre') {
        const codeEl = el.querySelector('code');
        let lang = '';
        const classMatch = (codeEl?.className || el.className || '').match(/language-([a-zA-Z0-9_+#-]+)/i);
        if (classMatch) {
          lang = classMatch[1].toLowerCase();
        } else {
          // Check ChatGPT / Gemini header label sibling/first element
          const firstChild = el.firstElementChild as HTMLElement | null;
          if (firstChild && firstChild !== codeEl && !firstChild.contains(codeEl)) {
            const headerCandidate = (firstChild.textContent || '').replace(/copy code/gi, '').trim().split(/\s+/)[0]?.toLowerCase() || '';
            if (isKnownCodeLangToken(headerCandidate)) {
              lang = headerCandidate;
            }
          }
        }
        const rawCode = extractPlainCodeText(codeEl || el).replace(/^\r?\n+|\r?\n+$/g, '');
        if (!rawCode.trim()) return '';
        if (listCtx?.insideTableCell) {
          return `\`${rawCode.replace(/\s+/g, ' ').trim()}\``;
        }
        const fenceLang = isPlainTextContent(rawCode, lang) ? (lang || 'plaintext') : lang;
        return `\n\n\`\`\`${fenceLang}\n${rawCode}\n\`\`\`\n\n`;
      }

      // Inline or block <code> outside <pre>
      if (tag === 'code') {
        const rawCode = extractPlainCodeText(el);
        if (!rawCode.trim()) return '';
        if (rawCode.includes('\n') && !listCtx?.insideTableCell) {
          const langMatch = (el.className || '').match(/language-([a-zA-Z0-9_+#-]+)/i);
          const lang = langMatch ? langMatch[1].toLowerCase() : '';
          const fenceLang = isPlainTextContent(rawCode, lang) ? (lang || 'plaintext') : lang;
          return `\n\n\`\`\`${fenceLang}\n${rawCode.replace(/^\r?\n+|\r?\n+$/g, '')}\n\`\`\`\n\n`;
        }
        return `\`${rawCode.trim()}\``;
      }

      // Nested / top-level <ul> / <ol>
      if (tag === 'ul' || tag === 'ol') {
        const nextDepth = listCtx?.insideLi ? listCtx.depth + 1 : listCtx ? listCtx.depth : 0;
        let out = '';
        let idx = Number(el.getAttribute('start') || '1') || 1;
        el.childNodes.forEach((child) => {
          if (child.nodeType === Node.ELEMENT_NODE && (child as HTMLElement).tagName.toLowerCase() === 'li') {
            out += serializeNode(child, {
              type: tag,
              index: idx,
              depth: nextDepth,
              insideTableCell: listCtx?.insideTableCell,
            });
            idx++;
          } else {
            out += serializeNode(child, listCtx);
          }
        });
        if (!out.trim()) return '';
        if (nextDepth > 0 || listCtx?.insideLi) {
          return out;
        }
        return `\n\n${out.replace(/^\n+|\n+$/g, '')}\n\n`;
      }

      if (tag === 'li') {
        const depth = listCtx?.depth || 0;
        const indent = '  '.repeat(depth);
        const marker = listCtx?.type === 'ol' ? `${listCtx.index}. ` : '- ';

        let inlineContent = '';
        let nestedListContent = '';

        el.childNodes.forEach((child) => {
          const childTag = child.nodeType === Node.ELEMENT_NODE ? (child as HTMLElement).tagName.toLowerCase() : '';
          if (childTag === 'ul' || childTag === 'ol') {
            nestedListContent += serializeNode(child, {
              type: listCtx?.type || 'ul',
              index: listCtx?.index || 1,
              depth,
              insideLi: true,
              insideTableCell: listCtx?.insideTableCell,
            });
          } else {
            inlineContent += serializeNode(child, {
              type: listCtx?.type || 'ul',
              index: listCtx?.index || 1,
              depth,
              insideLi: true,
              insideTableCell: listCtx?.insideTableCell,
            });
          }
        });

        const cleanInline = inlineContent.replace(/\n{2,}/g, ' ').replace(/\n/g, ' ').replace(/\s{2,}/g, ' ').trim();
        if (!cleanInline && !nestedListContent) return '';
        return `\n${indent}${marker}${cleanInline}${nestedListContent}`;
      }

      let inner = '';
      el.childNodes.forEach((child) => {
        inner += serializeNode(child, listCtx);
      });

      if (tag === 'sup') {
        const supTrim = inner.trim();
        if (!supTrim) return '';
        if (/^[a-zA-Z0-9+\-*/().,\s]+$/.test(supTrim) && supTrim.length <= 24) {
          return `^{${supTrim}}`;
        }
        return `<sup>${supTrim}</sup>`;
      }
      if (tag === 'sub') {
        const subTrim = inner.trim();
        if (!subTrim) return '';
        if (/^[a-zA-Z0-9+\-*/().,\s]+$/.test(subTrim) && subTrim.length <= 16) {
          return `_{${subTrim}}`;
        }
        return `<sub>${subTrim}</sub>`;
      }

      if (tag === 'h1') return inner.trim() ? `\n\n# ${inner.trim()}\n\n` : '';
      if (tag === 'h2') return inner.trim() ? `\n\n## ${inner.trim()}\n\n` : '';
      if (tag === 'h3') return inner.trim() ? `\n\n### ${inner.trim()}\n\n` : '';
      if (tag === 'h4') return inner.trim() ? `\n\n#### ${inner.trim()}\n\n` : '';
      if (tag === 'h5') return inner.trim() ? `\n\n##### ${inner.trim()}\n\n` : '';
      if (tag === 'h6') return inner.trim() ? `\n\n###### ${inner.trim()}\n\n` : '';

      if (tag === 'hr') {
        return '\n\n---\n\n';
      }
      if (tag === 'p' || tag === 'div') {
        if (!inner.trim()) return '';
        if (listCtx?.insideTableCell) {
          return `${inner.trim()} `;
        }
        if (listCtx?.insideLi) {
          return `${inner.trim()} `;
        }
        // Avoid double newlines if inner already starts/ends cleanly
        return `\n\n${inner.trim()}\n\n`;
      }
      if (tag === 'strong' || tag === 'b') {
        const trimmed = inner.trim();
        if (!trimmed) return '';
        const lead = /^\s/.test(inner) ? ' ' : '';
        const trail = /\s$/.test(inner) ? ' ' : '';
        return `${lead}**${trimmed}**${trail}`;
      }
      if (tag === 'em' || tag === 'i') {
        const trimmed = inner.trim();
        if (!trimmed) return '';
        const lead = /^\s/.test(inner) ? ' ' : '';
        const trail = /\s$/.test(inner) ? ' ' : '';
        return `${lead}*${trimmed}*${trail}`;
      }
      if (tag === 'u') {
        return inner.trim() ? `<u>${inner.trim()}</u>` : '';
      }
      if (tag === 's' || tag === 'del' || tag === 'strike') {
        return inner.trim() ? `~~${inner.trim()}~~` : '';
      }
      if (tag === 'a') {
        const rawHref = el.getAttribute('href') || '';
        const href = normalizeCopiedUrl(rawHref, { isChatGpt: isChatGptHtml });
        const preservedImages: string[] = [];
        const innerWithoutImages = inner.replace(/!\[[^\]]*\]\([^)\n]+\)/g, (imgMd) => {
          preservedImages.push(imgMd);
          return ' ';
        });
        const cleanLabel = innerWithoutImages
          .replace(/\r?\n+/g, ' ')
          .replace(/\s{2,}/g, ' ')
          .replace(/\[/g, '(')
          .replace(/\]/g, ')')
          .trim();
        const imagePrefix = preservedImages.length > 0 ? `\n\n${preservedImages.join('\n\n')}\n\n` : '';
        if (href && (isSafeExternalUrl(href) || href.startsWith('#'))) {
          const fallbackLabel = cleanLabel || getUrlHostname(href) || 'Source Link';
          if (isSafeExternalUrl(href) && !href.startsWith('#')) {
            identifiedLinks.push({ url: href, label: fallbackLabel });
          }
          return `${imagePrefix}[${fallbackLabel}](${href})`;
        }
        return `${imagePrefix}${cleanLabel}`;
      }
      if (tag === 'br') {
        return listCtx?.insideTableCell ? ' ' : '\n';
      }
      if (tag === 'blockquote') {
        const lines = inner.trim().split(/\r?\n/).map((l) => `> ${l}`).join('\n');
        return lines ? `\n\n${lines}\n\n` : '';
      }

      return inner;
    };

    let md = serializeNode(doc.body);

    // Normalize code fences, LaTeX delimiters, and spaced Markdown tables
    md = normalizeMarkdownTables(normalizeLatexDelimiters(md));

    // Clean up excessive blank lines (more than 2 consecutive newlines)
    md = md.replace(/\n{3,}/g, '\n\n').trim();

    return {
      markdown: md,
      imageMetaByUrl,
      hasBlobImages,
      identifiedLinks,
    };
  } catch (e) {
    console.error('Failed to parse HTML to single markdown:', e);
    return {
      markdown: normalizeLatexDelimiters(html),
      imageMetaByUrl,
      hasBlobImages,
      identifiedLinks,
    };
  }
}

