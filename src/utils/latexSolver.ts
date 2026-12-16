import { getSupabaseAuthHeaders } from '../lib/supabase';

export interface EquationSolveStep {
  stepNumber: number;
  title: string;
  latex: string;
  explanation: string;
}

export interface EquationSolveResult {
  originalLatex: string;
  solution: string;
  summary: string;
  steps: EquationSolveStep[];
  source: 'local' | 'ai';
}

/**
 * Converts casual / industry shorthand math input into crisp LaTeX.
 * e.g. "x^2 + 3/4 <= sqrt(16)" -> "x^{2} + \frac{3}{4} \le \sqrt{16}"
 */
export function naturalMathToLatex(input: string): string {
  if (!input) return '';
  let out = input.trim();

  // Preserve already-braced fractions or commands by doing careful safe transforms
  // Operators & Greek keywords
  out = out
    .replace(/<=/g, '\\le ')
    .replace(/>=/g, '\\ge ')
    .replace(/!=/g, '\\neq ')
    .replace(/->/g, '\\to ')
    .replace(/\+-|-\+/g, '\\pm ')
    .replace(/\*\*/g, '^')
    .replace(/\*/g, ' \\cdot ')
    .replace(/\binfinity\b|\binf\b/gi, '\\infty')
    .replace(/\bpi\b/g, '\\pi')
    .replace(/\btheta\b/g, '\\theta')
    .replace(/\balpha\b/g, '\\alpha')
    .replace(/\bbeta\b/g, '\\beta')
    .replace(/\bgamma\b/g, '\\gamma')
    .replace(/\bdelta\b/g, '\\delta')
    .replace(/\blambda\b/g, '\\lambda')
    .replace(/\bomega\b/g, '\\omega')
    .replace(/\bsigma\b/g, '\\sigma');

  // sqrt(...) -> \sqrt{...}
  out = out.replace(/(?<!\\)\bsqrt\s*\(([^()]+)\)/gi, '\\sqrt{$1}');

  // sin/cos/tan/log/ln/lim -> \sin, \cos, ...
  out = out.replace(/(?<!\\)\b(sin|cos|tan|csc|sec|cot|arcsin|arccos|arctan|sinh|cosh|tanh|log|ln|lim)\b/g, '\\$1');

  // Exponents & subscripts without braces: x^12 -> x^{12}, x_ij -> x_{ij}
  out = out.replace(/\^([a-zA-Z0-9+\-]+)(?![}])/g, (m, exp) => (exp.length > 1 ? `^{${exp}}` : `^${exp}`));
  out = out.replace(/_([a-zA-Z0-9+\-]+)(?![}])/g, (m, sub) => (sub.length > 1 ? `_{${sub}}` : `_${sub}`));

  // Simple fractions a/b -> \frac{a}{b} (only where neither side already starts/ends with backslash command edge)
  out = out.replace(/(\([^()]+\)|[a-zA-Z0-9]+(?:\^\{[^}]+\}|\^[a-zA-Z0-9])?)\s*\/\s*(\([^()]+\)|[a-zA-Z0-9]+(?:\^\{[^}]+\}|\^[a-zA-Z0-9])?)/g, (_, num, den) => {
    const cleanNum = num.startsWith('(') && num.endsWith(')') ? num.slice(1, -1) : num;
    const cleanDen = den.startsWith('(') && den.endsWith(')') ? den.slice(1, -1) : den;
    return `\\frac{${cleanNum}}{${cleanDen}}`;
  });

  return out.replace(/\s{2,}/g, ' ').trim();
}

function formatNumber(n: number): string {
  if (!Number.isFinite(n)) return String(n);
  if (Math.abs(n) < 1e-12) return '0';
  if (Number.isInteger(n)) return String(n);
  const rounded = Number(n.toFixed(6));
  return String(rounded);
}

type MathToken =
  | { kind: 'num'; value: number }
  | { kind: 'ident'; value: string }
  | { kind: 'op'; value: '+' | '-' | '*' | '/' | '(' | ')' | ',' };

const SAFE_MATH_FUNCS: Record<string, (...args: number[]) => number> = {
  sin: (x) => Math.sin(x),
  cos: (x) => Math.cos(x),
  tan: (x) => Math.tan(x),
  log: (x) => Math.log(x),
  log10: (x) => Math.log10(x),
  sqrt: (x) => Math.sqrt(x),
  pow: (a, b) => Math.pow(a, b),
  abs: (x) => Math.abs(x),
};

const SAFE_MATH_CONSTS: Record<string, number> = {
  PI: Math.PI,
  E: Math.E,
};

function tokenizeSafeMath(expr: string): MathToken[] | null {
  if (expr.length > 512) return null;
  const tokens: MathToken[] = [];
  let i = 0;
  while (i < expr.length) {
    const ch = expr[i];
    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }
    if (ch === '+' || ch === '-' || ch === '*' || ch === '/' || ch === '(' || ch === ')' || ch === ',') {
      tokens.push({ kind: 'op', value: ch });
      i += 1;
      continue;
    }
    if (/[0-9.]/.test(ch)) {
      const start = i;
      let sawDot = false;
      while (i < expr.length && /[0-9.]/.test(expr[i])) {
        if (expr[i] === '.') {
          if (sawDot) return null;
          sawDot = true;
        }
        i += 1;
      }
      // Scientific notation like 1e-5 or 2.5E+3
      if (i < expr.length && (expr[i] === 'e' || expr[i] === 'E')) {
        const next = expr[i + 1];
        if (next && /[0-9+-]/.test(next)) {
          i += 1;
          if (expr[i] === '+' || expr[i] === '-') i += 1;
          if (i >= expr.length || !/[0-9]/.test(expr[i])) return null;
          while (i < expr.length && /[0-9]/.test(expr[i])) i += 1;
        }
      }
      const num = Number(expr.slice(start, i));
      if (!Number.isFinite(num)) return null;
      tokens.push({ kind: 'num', value: num });
      continue;
    }
    if (/[a-zA-Z]/.test(ch)) {
      const start = i;
      while (i < expr.length && /[a-zA-Z0-9.]/.test(expr[i])) i += 1;
      const ident = expr.slice(start, i);
      if (!ident.startsWith('Math.')) return null;
      const member = ident.slice(5);
      if (!(member in SAFE_MATH_FUNCS) && !(member in SAFE_MATH_CONSTS)) return null;
      tokens.push({ kind: 'ident', value: member });
      continue;
    }
    return null;
  }
  return tokens;
}

function evaluateSafeMathExpression(expr: string): number | null {
  const tokens = tokenizeSafeMath(expr);
  if (!tokens || tokens.length === 0) return null;

  let pos = 0;
  let depth = 0;
  const MAX_DEPTH = 40;

  const peek = () => tokens[pos];
  const consume = () => tokens[pos++];

  const parseExpression = (): number => {
    let left = parseTerm();
    while (pos < tokens.length) {
      const t = peek();
      if (t?.kind === 'op' && (t.value === '+' || t.value === '-')) {
        consume();
        const right = parseTerm();
        left = t.value === '+' ? left + right : left - right;
      } else {
        break;
      }
    }
    return left;
  };

  const parseTerm = (): number => {
    let left = parseUnary();
    while (pos < tokens.length) {
      const t = peek();
      if (t?.kind === 'op' && (t.value === '*' || t.value === '/')) {
        consume();
        const right = parseUnary();
        left = t.value === '*' ? left * right : left / right;
      } else {
        break;
      }
    }
    return left;
  };

  const parseUnary = (): number => {
    const t = peek();
    if (t?.kind === 'op' && (t.value === '+' || t.value === '-')) {
      consume();
      const val = parseUnary();
      return t.value === '-' ? -val : val;
    }
    return parsePrimary();
  };

  const parsePrimary = (): number => {
    depth += 1;
    if (depth > MAX_DEPTH) throw new Error('Expression too deeply nested');
    try {
      const t = consume();
      if (!t) throw new Error('Unexpected end of expression');
      if (t.kind === 'num') return t.value;
      if (t.kind === 'op' && t.value === '(') {
        const val = parseExpression();
        const close = consume();
        if (!close || close.kind !== 'op' || close.value !== ')') {
          throw new Error('Missing closing parenthesis');
        }
        return val;
      }
      if (t.kind === 'ident') {
        if (t.value in SAFE_MATH_CONSTS) {
          return SAFE_MATH_CONSTS[t.value];
        }
        const fn = SAFE_MATH_FUNCS[t.value];
        if (!fn) throw new Error('Unknown function');
        const open = consume();
        if (!open || open.kind !== 'op' || open.value !== '(') {
          throw new Error('Expected function arguments');
        }
        const args: number[] = [];
        if (!(peek()?.kind === 'op' && peek()?.value === ')')) {
          args.push(parseExpression());
          while (peek()?.kind === 'op' && peek()?.value === ',') {
            consume();
            args.push(parseExpression());
          }
        }
        const close = consume();
        if (!close || close.kind !== 'op' || close.value !== ')') {
          throw new Error('Unclosed function call');
        }
        if (args.length < 1 || args.length > 2) {
          throw new Error('Invalid argument count');
        }
        return fn(...args);
      }
      throw new Error('Unexpected token');
    } finally {
      depth -= 1;
    }
  };

  try {
    const result = parseExpression();
    if (pos !== tokens.length) return null;
    return typeof result === 'number' && Number.isFinite(result) ? result : null;
  } catch {
    return null;
  }
}

/**
 * Safely evaluates purely numeric mathematical expressions written in LaTeX or plain math
 * using a bounded recursive-descent parser (no eval or Function constructor).
 */
function evaluateNumericLatex(latex: string): number | null {
  try {
    let expr = latex
      .replace(/\\left|\\right/g, '')
      .replace(/\\cdot|\\times/g, '*')
      .replace(/\\div/g, '/')
      .replace(/\\pi/g, `(${Math.PI})`)
      .replace(/\be\b/g, `(${Math.E})`)
      .replace(/\\sin/g, 'Math.sin')
      .replace(/\\cos/g, 'Math.cos')
      .replace(/\\tan/g, 'Math.tan')
      .replace(/\\ln/g, 'Math.log')
      .replace(/\\log/g, 'Math.log10')
      .replace(/\\abs\{([^}]+)\}/g, 'Math.abs($1)')
      .replace(/,/g, '')
      .trim();

    // Recursively resolve \frac{a}{b}, \sqrt{a}, and power expressions (including parenthesized bases like (-1)^2)
    for (let i = 0; i < 6; i++) {
      const prev = expr;
      expr = expr
        .replace(/\\frac\{([^{}]+)\}\{([^{}]+)\}/g, '(($1)/($2))')
        .replace(/\\sqrt\{([^{}]+)\}/g, 'Math.sqrt($1)')
        .replace(/(\([^()]+\)|[a-zA-Z0-9.]+)\^\{([^{}]+)\}/g, 'Math.pow($1,$2)')
        .replace(/(\([^()]+\)|[a-zA-Z0-9.]+)\^([0-9.-]+)/g, 'Math.pow($1,$2)');
      if (expr === prev) break;
    }

    expr = expr.replace(/[{}]/g, (ch) => (ch === '{' ? '(' : ')'));

    // Implicit multiplication like 2(3) or 2Math.PI
    expr = expr.replace(/(\d)\s*\(/g, '$1*(').replace(/(\d)\s*(Math\.)/g, '$1*$2');

    return evaluateSafeMathExpression(expr);
  } catch {
    return null;
  }
}

/**
 * Attempts instant deterministic local solving for arithmetic, linear equations, and quadratic equations.
 */
export function trySolveEquationLocally(rawLatex: string): EquationSolveResult | null {
  const cleaned = rawLatex
    .replace(/^\$\$|\$\$$/g, '')
    .replace(/^\$|\$$/g, '')
    .replace(/\\text\{[^}]*\}/g, '')
    .trim();

  if (!cleaned) return null;

  // 1. Direct numeric evaluation (no '=' or ends with '=')
  const evalTarget = cleaned.endsWith('=') ? cleaned.slice(0, -1).trim() : cleaned;
  if (!evalTarget.includes('=')) {
    const val = evaluateNumericLatex(evalTarget);
    if (val !== null) {
      const formatted = formatNumber(val);
      return {
        originalLatex: cleaned,
        solution: formatted,
        summary: `Evaluated numeric expression to ${formatted}.`,
        steps: [
          {
            stepNumber: 1,
            title: 'Evaluate Expression',
            latex: `${evalTarget} = ${formatted}`,
            explanation: 'Computed exact floating-point value from the mathematical expression.',
          },
        ],
        source: 'local',
      };
    }
  }

  // 2. Simple single-variable linear or quadratic equation in x: ax^2 + bx + c = d or mx + b = c
  if (cleaned.includes('=') && /^[0-9xX+\-*/^.\s=(){}]+$/.test(cleaned.replace(/\\frac|\\cdot/g, ''))) {
    const parts = cleaned.split('=');
    if (parts.length === 2) {
      const lhsStr = parts[0].trim();
      const rhsStr = parts[1].trim();
      if (/[x]/.test(cleaned) && !/[a-wyzA-WYZ]/.test(cleaned.replace(/\\frac|\\cdot/g, ''))) {
        const rhsVal = evaluateNumericLatex(rhsStr);
        const evalAt = (expr: string, xVal: number): number | null => {
          const sub = expr
            .replace(/(\d)\s*x/g, `$1*(${xVal})`)
            .replace(/\bx\b/g, `(${xVal})`);
          return evaluateNumericLatex(sub);
        };
        if (rhsVal !== null) {
          // Sample f(x) = lhs(x) - rhs at x = 0, 1, -1 to determine degree <= 2 exactly!
          const y0 = evalAt(lhsStr, 0);
          const y1 = evalAt(lhsStr, 1);
          const ym1 = evalAt(lhsStr, -1);
          const y2 = evalAt(lhsStr, 2);

          if (y0 !== null && y1 !== null && ym1 !== null && y2 !== null) {
            const c = y0 - rhsVal;
            const a = (y1 + ym1 - 2 * y0) / 2;
            const b = (y1 - ym1) / 2;
            // Verify degree <= 2 using x = 2
            const check2 = a * 4 + b * 2 + c;
            if (Math.abs(check2 - (y2 - rhsVal)) < 1e-7) {
              if (Math.abs(a) < 1e-9 && Math.abs(b) > 1e-9) {
                const sol = -c / b;
                const solStr = formatNumber(sol);
                return {
                  originalLatex: cleaned,
                  solution: `x = ${solStr}`,
                  summary: 'Solved linear equation by isolating x.',
                  steps: [
                    {
                      stepNumber: 1,
                      title: 'Standard Linear Form',
                      latex: `${formatNumber(b)}x + (${formatNumber(c)}) = 0`,
                      explanation: 'Moved all terms to the left-hand side.',
                    },
                    {
                      stepNumber: 2,
                      title: 'Isolate Variable x',
                      latex: `x = \\frac{${formatNumber(-c)}}{${formatNumber(b)}} = ${solStr}`,
                      explanation: 'Divided both sides by the coefficient of x.',
                    },
                  ],
                  source: 'local',
                };
              } else if (Math.abs(a) >= 1e-9) {
                const disc = b * b - 4 * a * c;
                if (disc >= 0) {
                  const r1 = (-b + Math.sqrt(disc)) / (2 * a);
                  const r2 = (-b - Math.sqrt(disc)) / (2 * a);
                  const r1Str = formatNumber(r1);
                  const r2Str = formatNumber(r2);
                  const solLatex =
                    Math.abs(r1 - r2) < 1e-9 ? `x = ${r1Str}` : `x = ${r1Str}, \\quad x = ${r2Str}`;
                  return {
                    originalLatex: cleaned,
                    solution: solLatex,
                    summary: 'Solved quadratic equation using the quadratic formula.',
                    steps: [
                      {
                        stepNumber: 1,
                        title: 'Standard Quadratic Form',
                        latex: `${formatNumber(a)}x^2 + (${formatNumber(b)})x + (${formatNumber(c)}) = 0`,
                        explanation: `Identified coefficients a = ${formatNumber(a)}, b = ${formatNumber(b)}, c = ${formatNumber(c)}.`,
                      },
                      {
                        stepNumber: 2,
                        title: 'Compute Discriminant',
                        latex: `\\Delta = b^2 - 4ac = ${formatNumber(disc)}`,
                        explanation: 'Calculated the discriminant to determine real roots.',
                      },
                      {
                        stepNumber: 3,
                        title: 'Apply Quadratic Formula',
                        latex: `x = \\frac{-b \\pm \\sqrt{\\Delta}}{2a} \\implies ${solLatex}`,
                        explanation: 'Substituted coefficients to obtain exact root values.',
                      },
                    ],
                    source: 'local',
                  };
                }
              }
            }
          }
        }
      }
    }
  }

  return null;
}

/**
 * Solves any equation, integral, derivative, limit, or physics expression via Gemini backend,
 * falling back cleanly to local deterministic solver when available.
 */
export async function solveLatexEquation(
  equation: string,
  prompt?: string
): Promise<EquationSolveResult> {
  // Fast local path when no special instruction prompt is given
  if (!prompt || !prompt.trim()) {
    const localHit = trySolveEquationLocally(equation);
    if (localHit) {
      return localHit;
    }
  }

  const authHeaders = await getSupabaseAuthHeaders();
  const res = await fetch('/api/ai/solve-equation', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeaders },
    body: JSON.stringify({
      equation,
      prompt: prompt?.trim() || undefined,
    }),
  });

  if (!res.ok) {
    // Fallback to local solver if AI endpoint rejects (e.g., offline)
    const fallbackLocal = trySolveEquationLocally(equation);
    if (fallbackLocal) return fallbackLocal;
    const errData = await res.json().catch(() => ({}));
    throw new Error(errData.error || 'Equation solver service unavailable');
  }

  const data = await res.json();
  return {
    originalLatex: data.originalLatex || equation,
    solution: data.solution || equation,
    summary: data.summary || 'Step-by-step resolution completed.',
    steps: Array.isArray(data.steps) ? data.steps : [],
    source: 'ai',
  };
}
