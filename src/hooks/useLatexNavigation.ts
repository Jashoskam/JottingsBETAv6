import { useCallback } from 'react';

export interface LatexNavState {
  caretIndex: number;
  math: string;
}

export const LATEX_COMMAND_DICTIONARY = [
  { command: '\\frac', label: '\\frac{a}{b}', desc: 'Fraction', snippet: '\\frac{}{}', cursorOffset: 6 },
  { command: '\\sqrt', label: '\\sqrt{x}', desc: 'Square Root', snippet: '\\sqrt{}', cursorOffset: 6 },
  { command: '\\sum', label: '\\sum_{i=1}^{n}', desc: 'Summation', snippet: '\\sum_{}^{}', cursorOffset: 6 },
  { command: '\\int', label: '\\int_{a}^{b}', desc: 'Integral', snippet: '\\int_{}^{}', cursorOffset: 6 },
  { command: '\\lim', label: '\\lim_{x \\to \\infty}', desc: 'Limit', snippet: '\\lim_{x \\to \\infty}', cursorOffset: 19 },
  { command: '\\alpha', label: '\\alpha', desc: 'Greek Alpha', snippet: '\\alpha ', cursorOffset: 7 },
  { command: '\\beta', label: '\\beta', desc: 'Greek Beta', snippet: '\\beta ', cursorOffset: 6 },
  { command: '\\gamma', label: '\\gamma', desc: 'Greek Gamma', snippet: '\\gamma ', cursorOffset: 7 },
  { command: '\\theta', label: '\\theta', desc: 'Greek Theta', snippet: '\\theta ', cursorOffset: 7 },
  { command: '\\pi', label: '\\pi', desc: 'Greek Pi', snippet: '\\pi ', cursorOffset: 4 },
  { command: '\\sigma', label: '\\sigma', desc: 'Greek Sigma', snippet: '\\sigma ', cursorOffset: 7 },
  { command: '\\infty', label: '\\infty', desc: 'Infinity', snippet: '\\infty ', cursorOffset: 8 },
  { command: '\\partial', label: '\\partial', desc: 'Partial Derivative', snippet: '\\partial ', cursorOffset: 9 },
  { command: '\\cdot', label: '\\cdot', desc: 'Dot Product', snippet: '\\cdot ', cursorOffset: 6 },
  { command: '\\times', label: '\\times', desc: 'Multiplication Cross', snippet: '\\times ', cursorOffset: 7 },
  { command: '\\pm', label: '\\pm', desc: 'Plus-Minus', snippet: '\\pm ', cursorOffset: 4 },
  { command: '\\leq', label: '\\leq', desc: 'Less than or Equal', snippet: '\\leq ', cursorOffset: 5 },
  { command: '\\geq', label: '\\geq', desc: 'Greater than or Equal', snippet: '\\geq ', cursorOffset: 5 },
  { command: '\\neq', label: '\\neq', desc: 'Not Equal', snippet: '\\neq ', cursorOffset: 5 },
  { command: '\\vec', label: '\\vec{v}', desc: 'Vector', snippet: '\\vec{}', cursorOffset: 5 },
  { command: '\\matrix', label: '\\begin{matrix}...\\end{matrix}', desc: 'Matrix', snippet: '\\begin{matrix} a & b \\\\ c & d \\end{matrix}', cursorOffset: 16 },
];

export function useLatexNavigation() {
  const navigate = useCallback((math: string, currentCaret: number, direction: 'left' | 'right' | 'up' | 'down'): number => {
    if (!math) return 0;
    const len = math.length;
    let pos = Math.max(0, Math.min(len, currentCaret));

    if (direction === 'right') {
      if (pos >= len) return len;
      // If at subscript/superscript opener like _{ or ^{
      if (pos < len - 1 && (math[pos] === '_' || math[pos] === '^') && math[pos + 1] === '{') {
        return pos + 2;
      }
      // If at \frac{}{}, jump inside numerator/denominator
      if (math.slice(pos).startsWith('\\frac{')) {
        return pos + 6;
      }
      if (math.slice(pos).startsWith('}{')) {
        return pos + 2;
      }
      return pos + 1;
    }

    if (direction === 'left') {
      if (pos <= 0) return 0;
      // If jumping out of _{ or ^{ leftwards
      if (pos >= 2 && math[pos - 1] === '{' && (math[pos - 2] === '_' || math[pos - 2] === '^')) {
        return pos - 2;
      }
      // If leaving \frac
      if (pos >= 6 && math.slice(pos - 6, pos) === '\\frac{') {
        return pos - 6;
      }
      return pos - 1;
    }

    if (direction === 'up' || direction === 'down') {
      // In \frac{num}{den}, switch between num and den
      const firstFrac = math.indexOf('\\frac{');
      if (firstFrac !== -1) {
        const numStart = firstFrac + 6;
        const divider = math.indexOf('}{', numStart);
        const denEnd = divider !== -1 ? math.indexOf('}', divider + 2) : -1;

        if (divider !== -1 && denEnd !== -1) {
          if (direction === 'down' && pos >= numStart && pos <= divider) {
            return divider + 2; // Jump to denominator
          }
          if (direction === 'up' && pos >= divider + 2 && pos <= denEnd) {
            return numStart; // Jump to numerator
          }
        }
      }

      // Check for superscript/subscript navigation
      if (direction === 'up') {
        const supIndex = math.indexOf('^{', Math.max(0, pos - 10));
        if (supIndex !== -1 && supIndex + 2 <= len) {
          return supIndex + 2;
        }
      } else if (direction === 'down') {
        const subIndex = math.indexOf('_{', Math.max(0, pos - 10));
        if (subIndex !== -1 && subIndex + 2 <= len) {
          return subIndex + 2;
        }
      }
    }

    return pos;
  }, []);

  return { navigate };
}
