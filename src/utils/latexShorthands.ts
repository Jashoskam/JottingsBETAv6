export interface LatexShorthand {
  trigger: string;
  replacement: string;
  description: string;
}

export const LATEX_SHORTHANDS: LatexShorthand[] = [
  { trigger: '\\sum', replacement: '\\sum_{i=1}^{n} ', description: 'Summation with bounds' },
  { trigger: '\\frac', replacement: '\\frac{a}{b} ', description: 'Fraction numerator/denominator' },
  { trigger: '\\int', replacement: '\\int_{a}^{b} f(x) \\, dx ', description: 'Definite integral' },
  { trigger: '\\iint', replacement: '\\iint_{D} f(x,y) \\, dxdy ', description: 'Double integral' },
  { trigger: '\\iiint', replacement: '\\iiint_{V} f(x,y,z) \\, dV ', description: 'Triple integral' },
  { trigger: '\\matrix', replacement: '\\begin{pmatrix} a & b \\\\ c & d \\end{pmatrix} ', description: '2x2 Matrix' },
  { trigger: '\\bmatrix', replacement: '\\begin{bmatrix} a & b \\\\ c & d \\end{bmatrix} ', description: '2x2 Bracket Matrix' },
  { trigger: '\\vmatrix', replacement: '\\begin{vmatrix} a & b \\\\ c & d \\end{vmatrix} ', description: 'Determinant Matrix' },
  { trigger: '\\lim', replacement: '\\lim_{x \\to \\infty} ', description: 'Limit to infinity' },
  { trigger: '\\sqrt', replacement: '\\sqrt{x} ', description: 'Square root' },
  { trigger: '\\vec', replacement: '\\vec{v} ', description: 'Vector arrow' },
  { trigger: '\\binom', replacement: '\\binom{n}{k} ', description: 'Binomial coefficient' },
  { trigger: '\\cases', replacement: '\\begin{cases} x & x \\ge 0 \\\\ -x & x < 0 \\end{cases} ', description: 'Piecewise cases' },
  { trigger: '\\diff', replacement: '\\frac{dy}{dx} ', description: 'Derivative fraction' },
  { trigger: '\\pdiff', replacement: '\\frac{\\partial f}{\\partial x} ', description: 'Partial derivative' },
  { trigger: '\\inf', replacement: '\\infty ', description: 'Infinity symbol' },
  { trigger: '\\prod', replacement: '\\prod_{i=1}^{n} ', description: 'Product operator' },
];

/**
 * Checks input string as user types space or enter.
 * Returns updated string and description if shorthand matched and was expanded.
 */
export function expandLatexShorthand(
  input: string,
  lastChar: string = ' '
): { text: string; expanded: boolean; description?: string; trigger?: string } {
  // Only expand when user typed a whitespace or space character
  if (lastChar !== ' ' && lastChar !== '\t' && lastChar !== '\n') {
    return { text: input, expanded: false };
  }

  const trimmedEnding = input.trimEnd();
  
  for (const item of LATEX_SHORTHANDS) {
    // Match exact shorthand keyword at the end of the input (e.g. "... \sum")
    const regex = new RegExp(`${item.trigger.replace('\\', '\\\\')}\\s*$`);
    if (regex.test(trimmedEnding)) {
      const replaced = trimmedEnding.replace(regex, item.replacement);
      return {
        text: replaced,
        expanded: true,
        description: item.description,
        trigger: item.trigger,
      };
    }
  }

  return { text: input, expanded: false };
}
