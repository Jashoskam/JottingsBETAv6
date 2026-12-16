import { describe, it, expect } from 'vitest';
import katex from 'katex';
import {
  sanitizeLatexCandidate,
  prepareLatexForKatex,
  validateAndRepairLatex,
  isNaturalLanguageText,
} from '../utils/latexRepair';
import { naturalMathToLatex } from '../utils/latexSolver';

describe('latexRepair tilde (~) handling', () => {
  it('preserves bare tilde (~) in user LaTeX source without rewriting it to sim', () => {
    const out = sanitizeLatexCandidate('~n = -n -1');
    expect(out).toBe('~n = -n -1');

    const validation = validateAndRepairLatex('~n = -n -1', true);
    expect(validation.isValid).toBe(true);
    expect(validation.recommendedFix).toBeNull();

    const prepared = prepareLatexForKatex(out);
    const html = katex.renderToString(prepared, { displayMode: true, throwOnError: true });
    expect(html).toContain('~');
    expect(html).not.toContain('>s<');
  });

  it('never splits valid LaTeX commands like \\sim, \\sin, \\leq, or \\textbf while separating Unicode math from letters', () => {
    expect(sanitizeLatexCandidate('{\\sim}n = -n -1')).toBe('{\\sim}n = -n -1');
    expect(sanitizeLatexCandidate('\\sin x + \\leq + \\textbf{hi}')).toBe('\\sin x + \\leq + \\textbf{hi}');
    expect(sanitizeLatexCandidate('αx + βy')).toBe('\\alpha x + \\beta y');
    expect(sanitizeLatexCandidate('\\~{n}')).toBe('\\~{n}');
  });

  it('prepares ~ inside \\text{...} and \\texttt{...} for KaTeX while preserving source', () => {
    expect(sanitizeLatexCandidate('\\text{a~b}')).toBe('\\text{a~b}');
    expect(prepareLatexForKatex('\\text{a~b}')).toBe('\\text{a{\\texttt{\\textasciitilde}}b}');
    expect(prepareLatexForKatex('\\texttt{a~b}')).toBe('\\texttt{a\\textasciitilde{}b}');
  });

  it('treats ~n expressions as math rather than natural language text and preserves ~ in naturalMathToLatex', () => {
    expect(isNaturalLanguageText('~n')).toBe(false);
    expect(naturalMathToLatex('~n = -n - 1')).toBe('~n = -n - 1');
  });
});

