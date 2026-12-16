import { ContentBlock } from '../types';

export interface TemplateVariableField {
  key: string;
  label: string;
  kind: 'text' | 'select';
  defaultValue: string;
  options?: string[];
}

const TOKEN_REGEX = /\{\{\s*(date|time|year|author|doc_title|prompt:[^}]+|select:[^}]+)\s*\}\}/gi;

function collectStringsFromBlocks(blocks: ContentBlock[]): string[] {
  const out: string[] = [];
  for (const b of blocks) {
    if (b.content) out.push(b.content);
    if (b.bannerTitle) out.push(b.bannerTitle);
    if (b.customSummary) out.push(b.customSummary);
    if (b.caption) out.push(b.caption);
    if (b.interactiveTitle) out.push(b.interactiveTitle);
    if (b.interactiveHtml) out.push(b.interactiveHtml);
    if (b.interactiveCss) out.push(b.interactiveCss);
    if (b.interactiveJs) out.push(b.interactiveJs);
    if (b.tableData) {
      if (b.tableData.caption) out.push(b.tableData.caption);
      out.push(...(b.tableData.headers || []));
      for (const row of b.tableData.rows || []) {
        out.push(...row);
      }
    }
    if (Array.isArray(b.questionItems)) {
      for (const q of b.questionItems) {
        if (q.question) out.push(q.question);
        if (q.answer) out.push(q.answer);
      }
    }
  }
  return out;
}

export function extractTemplateVariables(
  blocks: ContentBlock[],
  title?: string
): TemplateVariableField[] {
  const fields = new Map<string, TemplateVariableField>();
  const sources = [...collectStringsFromBlocks(blocks), title || ''];

  for (const text of sources) {
    TOKEN_REGEX.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = TOKEN_REGEX.exec(text)) !== null) {
      const expr = match[1].trim();
      const lower = expr.toLowerCase();
      if (lower.startsWith('prompt:')) {
        const body = expr.slice(7);
        const [rawLabel, rawDefault] = body.split('|');
        const label = (rawLabel || 'Value').trim();
        const key = `prompt:${label.toLowerCase()}`;
        if (!fields.has(key)) {
          fields.set(key, {
            key,
            label,
            kind: 'text',
            defaultValue: (rawDefault ?? '').trim(),
          });
        }
      } else if (lower.startsWith('select:')) {
        const body = expr.slice(7);
        const [rawLabel, rawOpts] = body.split('|');
        const label = (rawLabel || 'Choice').trim();
        const options = (rawOpts || 'Option A,Option B')
          .split(',')
          .map((o) => o.trim())
          .filter(Boolean);
        const key = `select:${label.toLowerCase()}`;
        if (!fields.has(key)) {
          fields.set(key, {
            key,
            label,
            kind: 'select',
            defaultValue: options[0] || '',
            options,
          });
        }
      }
    }
  }

  return Array.from(fields.values());
}

export function resolveTemplateString(
  input: string,
  values: Record<string, string>,
  meta: { author?: string; docTitle?: string } = {}
): string {
  if (!input || !input.includes('{{')) return input;
  const now = new Date();
  const dateStr = now.toISOString().slice(0, 10);
  const timeStr = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const yearStr = String(now.getFullYear());

  return input.replace(TOKEN_REGEX, (full, rawExpr: string) => {
    const expr = rawExpr.trim();
    const lower = expr.toLowerCase();
    if (lower === 'date') return dateStr;
    if (lower === 'time') return timeStr;
    if (lower === 'year') return yearStr;
    if (lower === 'author') return meta.author || 'Author';
    if (lower === 'doc_title') return meta.docTitle || 'Untitled Jotting';
    if (lower.startsWith('prompt:')) {
      const [rawLabel, rawDefault] = expr.slice(7).split('|');
      const label = (rawLabel || 'Value').trim();
      const key = `prompt:${label.toLowerCase()}`;
      const val = values[key];
      return val !== undefined && val !== '' ? val : (rawDefault ?? label).trim();
    }
    if (lower.startsWith('select:')) {
      const [rawLabel, rawOpts] = expr.slice(7).split('|');
      const label = (rawLabel || 'Choice').trim();
      const key = `select:${label.toLowerCase()}`;
      const options = (rawOpts || '')
        .split(',')
        .map((o) => o.trim())
        .filter(Boolean);
      return values[key] ?? options[0] ?? label;
    }
    return full;
  });
}

export function resolveTemplateBlocks(
  blocks: ContentBlock[],
  values: Record<string, string>,
  meta: { author?: string; docTitle?: string } = {}
): ContentBlock[] {
  const rep = (s?: string) => (typeof s === 'string' ? resolveTemplateString(s, values, meta) : s);

  return blocks.map((block) => {
    const cloned: ContentBlock = JSON.parse(JSON.stringify(block));
    if (cloned.content) cloned.content = rep(cloned.content);
    if (cloned.bannerTitle) cloned.bannerTitle = rep(cloned.bannerTitle);
    if (cloned.customSummary) cloned.customSummary = rep(cloned.customSummary);
    if (cloned.caption) cloned.caption = rep(cloned.caption);
    if (cloned.interactiveTitle) cloned.interactiveTitle = rep(cloned.interactiveTitle);
    if (cloned.interactiveHtml) cloned.interactiveHtml = rep(cloned.interactiveHtml);
    if (cloned.interactiveCss) cloned.interactiveCss = rep(cloned.interactiveCss);
    if (cloned.interactiveJs) cloned.interactiveJs = rep(cloned.interactiveJs);
    if (cloned.tableData) {
      if (cloned.tableData.caption) cloned.tableData.caption = rep(cloned.tableData.caption);
      if (Array.isArray(cloned.tableData.headers)) {
        cloned.tableData.headers = cloned.tableData.headers.map((h) => rep(h) || '');
      }
      if (Array.isArray(cloned.tableData.rows)) {
        cloned.tableData.rows = cloned.tableData.rows.map((row) =>
          row.map((cell) => rep(cell) || '')
        );
      }
    }
    if (Array.isArray(cloned.questionItems)) {
      cloned.questionItems = cloned.questionItems.map((q) => ({
        ...q,
        question: rep(q.question) || q.question,
        answer: rep(q.answer) || q.answer,
      }));
    }
    return cloned;
  });
}
