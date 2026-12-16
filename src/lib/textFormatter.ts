export interface SelectionState {
  isBold: boolean;
  isItalic: boolean;
  isUnderline: boolean;
  isStrikethrough: boolean;
  fontSize?: string;
  selectedText: string;
}

export function cleanRawMarkup(rawText: string): string {
  if (!rawText) return '';
  let cleaned = rawText;
  cleaned = cleaned.replace(/<span[^>]*>\s*<\/span>/gi, '');
  cleaned = cleaned.replace(/<font[^>]*>\s*<\/font>/gi, '');
  cleaned = cleaned.replace(/<u>\s*<\/u>/gi, '');
  cleaned = cleaned.replace(/<b>\s*<\/b>/gi, '');
  cleaned = cleaned.replace(/<i>\s*<\/i>/gi, '');
  cleaned = cleaned.replace(/~~~\s*~~~/gi, '');
  cleaned = cleaned.replace(/\*\*\s*\*\*/gi, '');
  return cleaned;
}

/**
 * Detects whether the selected text range in a string has active formatting.
 */
export function detectSelectionState(
  text: string,
  start: number,
  end: number
): SelectionState {
  if (!text) {
    return { isBold: false, isItalic: false, isUnderline: false, isStrikethrough: false, selectedText: '' };
  }

  const selStart = Math.min(start, end);
  const selEnd = Math.max(start, end);

  const selectedText = text.slice(selStart, selEnd);
  const before = text.slice(0, selStart);
  const after = text.slice(selEnd);

  // Check markdown / html surrounding wrappers
  const isBold =
    (before.endsWith('**') && after.startsWith('**')) ||
    (before.endsWith('<b>') && after.startsWith('</b>')) ||
    (selectedText.startsWith('**') && selectedText.endsWith('**'));

  const isItalic =
    (before.endsWith('*') && after.startsWith('*') && !before.endsWith('**')) ||
    (before.endsWith('<i>') && after.startsWith('</i>')) ||
    (selectedText.startsWith('*') && selectedText.endsWith('*') && !selectedText.startsWith('**'));

  const isUnderline =
    (before.endsWith('<u>') && after.startsWith('</u>')) ||
    (selectedText.startsWith('<u>') && selectedText.endsWith('</u>'));

  const isStrikethrough =
    (before.endsWith('~~') && after.startsWith('~~')) ||
    (before.endsWith('<s>') && after.startsWith('</s>')) ||
    (selectedText.startsWith('~~') && selectedText.endsWith('~~'));

  return { isBold, isItalic, isUnderline, isStrikethrough, fontSize: undefined, selectedText };
}

/**
 * Toggles or applies formatting tags strictly around the selected substring.
 */
export function applySelectionFormat(
  text: string,
  start: number,
  end: number,
  type: 'bold' | 'italic' | 'underline' | 'strikethrough' | 'highlight' | 'fontSize' | 'fontFamily' | 'textColor' | 'bgColor',
  value?: string
): { newText: string; newStart: number; newEnd: number } {
  if (text === undefined || text === null) text = '';

  const selStart = Math.min(start, end);
  const selEnd = Math.max(start, end);

  const before = text.slice(0, selStart);
  const selectedText = text.slice(selStart, selEnd);
  const after = text.slice(selEnd);

  let prefix = '';
  let suffix = '';

  if (type === 'bold') {
    prefix = '**';
    suffix = '**';
  } else if (type === 'italic') {
    prefix = '*';
    suffix = '*';
  } else if (type === 'underline') {
    prefix = '<u>';
    suffix = '</u>';
  } else if (type === 'strikethrough') {
    prefix = '~~';
    suffix = '~~';
  } else if (type === 'highlight') {
    prefix = '==';
    suffix = '==';
  } else if (type === 'fontSize' && value) {
    prefix = `<span style="font-size: ${value}">`;
    suffix = `</span>`;
  } else if (type === 'fontFamily' && value) {
    prefix = `<span style="font-family: '${value}'">`;
    suffix = `</span>`;
  } else if (type === 'textColor' && value) {
    prefix = `<span style="color: ${value}">`;
    suffix = `</span>`;
  } else if (type === 'bgColor' && value) {
    prefix = `<span style="background-color: ${value}">`;
    suffix = `</span>`;
  }

  if (!prefix || !suffix) {
    return { newText: text, newStart: selStart, newEnd: selEnd };
  }

  // Check if selection already has wrapper inside or outside
  if (before.endsWith(prefix) && after.startsWith(suffix)) {
    // Unwrap outside
    const newText = before.slice(0, before.length - prefix.length) + selectedText + after.slice(suffix.length);
    return {
      newText: cleanRawMarkup(newText),
      newStart: Math.max(0, selStart - prefix.length),
      newEnd: Math.max(0, selEnd - prefix.length),
    };
  } else if (selectedText.startsWith(prefix) && selectedText.endsWith(suffix)) {
    // Unwrap inside
    const unwrapped = selectedText.slice(prefix.length, selectedText.length - suffix.length);
    const newText = before + unwrapped + after;
    return {
      newText: cleanRawMarkup(newText),
      newStart: selStart,
      newEnd: selStart + unwrapped.length,
    };
  } else {
    // Wrap selection
    const newText = before + prefix + selectedText + suffix + after;
    return {
      newText: cleanRawMarkup(newText),
      newStart: selStart + prefix.length,
      newEnd: selEnd + prefix.length,
    };
  }
}

/**
 * Wraps or converts selected text to a Citation Pill (<cite title="..." url="..." note="...">Selected Text</cite>).
 */
export function insertCitationPill(
  text: string,
  start: number,
  end: number,
  url?: string,
  title?: string,
  note?: string
): { newText: string; newStart: number; newEnd: number } {
  if (text === undefined || text === null) text = '';

  let selStart = Math.min(start, end);
  let selEnd = Math.max(start, end);

  // If no selection range, expand to current word boundaries
  if (selStart === selEnd && text.length > 0) {
    let wStart = selStart;
    let wEnd = selEnd;
    while (wStart > 0 && /\w/.test(text[wStart - 1])) wStart--;
    while (wEnd < text.length && /\w/.test(text[wEnd])) wEnd++;
    selStart = wStart;
    selEnd = wEnd;
  }

  const before = text.slice(0, selStart);
  const selectedText = text.slice(selStart, selEnd);
  const after = text.slice(selEnd);

  const citeTitle = title ? ` title="${title.replace(/"/g, '&quot;')}"` : '';
  const citeUrl = url ? ` url="${url.replace(/"/g, '&quot;')}"` : '';
  const citeNote = note ? ` note="${note.replace(/"/g, '&quot;')}"` : '';

  const citeLabel = title || 'Ref';
  const citationTag = ` <cite${citeTitle}${citeUrl}${citeNote}>${citeLabel}</cite>`;

  // Keep selectedText as text, append citation tag right after selectedText
  const newText = before + selectedText + citationTag + after;
  return {
    newText,
    newStart: selStart,
    newEnd: selStart + selectedText.length,
  };
}

/**
 * Wraps selected text in inline LaTeX ($...$).
 */
export function insertLatexSyntax(
  text: string,
  start: number,
  end: number,
  latexFormula?: string
): { newText: string; newStart: number; newEnd: number } {
  if (text === undefined || text === null) text = '';

  let selStart = Math.min(start, end);
  let selEnd = Math.max(start, end);

  const before = text.slice(0, selStart);
  const after = text.slice(selEnd);

  let formula = (latexFormula !== undefined && latexFormula !== null && latexFormula.trim().length > 0)
    ? latexFormula.trim()
    : text.slice(selStart, selEnd);

  if (!formula.trim()) {
    formula = 'E=mc^2';
  }

  const baseMath = formula.startsWith('$') && formula.endsWith('$')
    ? formula
    : `$${formula}$`;

  const needsLeadSpace = before.length > 0 && !/\s$/.test(before);
  const needsTrailSpace = after.length > 0 && !/^\s/.test(after);

  const lead = needsLeadSpace ? ' ' : '';
  const trail = needsTrailSpace ? ' ' : '';

  const formattedMath = lead + baseMath + trail;

  const newText = before + formattedMath + after;
  return {
    newText,
    newStart: selStart + formattedMath.length,
    newEnd: selStart + formattedMath.length,
  };
}

export function insertTableMarkdown(
  text: string,
  start: number,
  end: number,
  rows = 3,
  cols = 3
): { newText: string; newStart: number; newEnd: number } {
  if (text === undefined || text === null) text = '';

  let selStart = Math.min(start, end);
  let selEnd = Math.max(start, end);

  const before = text.slice(0, selStart);
  const after = text.slice(selEnd);

  // Generate Markdown Table String
  let headers = '| ' + Array.from({ length: cols }, (_, i) => `Header ${i + 1}`).join(' | ') + ' |\n';
  let divider = '| ' + Array.from({ length: cols }, () => '---').join(' | ') + ' |\n';
  let bodyRows = '';
  for (let r = 0; r < rows; r++) {
    bodyRows += '| ' + Array.from({ length: cols }, (_, c) => `Data ${r + 1}-${c + 1}`).join(' | ') + ' |\n';
  }

  const tableMd = `\n\n${headers}${divider}${bodyRows}\n`;

  const newText = before + tableMd + after;
  return {
    newText,
    newStart: selStart + tableMd.length,
    newEnd: selStart + tableMd.length,
  };
}

export function insertChartMarkdown(
  text: string,
  start: number,
  end: number,
  chartType: 'bar' | 'line' | 'pie' = 'bar',
  chartTitle = 'Performance Overview'
): { newText: string; newStart: number; newEnd: number } {
  if (text === undefined || text === null) text = '';

  let selStart = Math.min(start, end);
  let selEnd = Math.max(start, end);

  const before = text.slice(0, selStart);
  const after = text.slice(selEnd);

  const sampleData = [
    { label: 'Q1 / Jan', value: 45 },
    { label: 'Q2 / Feb', value: 78 },
    { label: 'Q3 / Mar', value: 92 },
    { label: 'Q4 / Apr', value: 120 },
  ];

  const chartObj = {
    type: chartType,
    title: chartTitle,
    data: sampleData,
  };

  const chartMd = `\n\n\`\`\`chart\n${JSON.stringify(chartObj, null, 2)}\n\`\`\`\n\n`;

  const newText = before + chartMd + after;
  return {
    newText,
    newStart: selStart + chartMd.length,
    newEnd: selStart + chartMd.length,
  };
}
