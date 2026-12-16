import katex from 'katex';
import { getSupabaseAuthHeaders } from '../lib/supabase';

export interface LatexValidationResult {
  isValid: boolean;
  error: string | null;
  rawError: string | null;
  recommendedFix: string | null;
  fixExplanation: string | null;
  fixType?: 'rule' | 'ai' | null;
}

const COMMON_TYPOS: Record<string, string> = {
  '\\sbrt': '\\sqrt',
  '\\sqr': '\\sqrt',
  '\\srqt': '\\sqrt',
  '\\squrt': '\\sqrt',
  '\\fraca': '\\frac{a}{b}',
  '\\fract': '\\frac',
  '\\inft': '\\infty',
  '\\infin': '\\infty',
  '\\limi': '\\lim',
  '\\intg': '\\int',
  '\\integr': '\\int',
  '\\summation': '\\sum',
  '\\alfa': '\\alpha',
  '\\alphaa': '\\alpha',
  '\\betta': '\\beta',
  '\\thetta': '\\theta',
  '\\sigm': '\\sigma',
  '\\parti': '\\partial',
  '\\pmat': '\\begin{pmatrix} a & b \\\\ c & d \\end{pmatrix}',
  '\\bmat': '\\begin{bmatrix} a & b \\\\ c & d \\end{bmatrix}',
  '\\vmat': '\\begin{vmatrix} a & b \\\\ c & d \\end{vmatrix}',
};

/**
 * Detects whether a string is actually natural language English text (e.g. from an unclosed delimiter
 * or markdown heading) rather than a mathematical formula.
 */
export function isNaturalLanguageText(str: string): boolean {
  if (!str) return false;
  const trimmed = str.trim();
  if (!trimmed) return false;

  // 1. Markdown headings like # 5. or ### 4.1 or # Title
  if (/(?:^|\s)#{1,6}\s+/.test(trimmed)) return true;

  // 2. Multiple paragraphs without a LaTeX environment
  if (trimmed.includes('\n\n')) {
    const lines = trimmed.split('\n').filter((l) => l.trim().length > 0);
    if (lines.length > 2 && !trimmed.includes('\\begin')) return true;
  }

  // 3. Question marks without LaTeX commands
  if (trimmed.includes('?') && !trimmed.includes('\\')) return true;

  // 4. Pure prose tokens with NO LaTeX commands, NO digits, and NO math operators/brackets
  // Catches stray transition words like "Substituting,", "Therefore,", "For example," while keeping "$x$", "$T$", "$dx$" as math.
  const hasMathSyntax = /[\\0-9=<>^_+\-*/|~{}()[\]]/.test(trimmed);
  if (!hasMathSyntax) {
    // Single capitalized prose word (4+ letters, e.g. "Substituting,", "Therefore,", "Note:", "Where:")
    if (/^[A-Z][a-z]{3,}[,.:;!?]?$/.test(trimmed)) return true;
    // Lowercase prose word with trailing sentence/clause punctuation (e.g. "substituting,", "hence,")
    if (/^[a-z]{4,}[,.:;!?]$/.test(trimmed)) return true;
    // Multi-word plain text with at least one 3+ letter word and no math operators
    const words = trimmed.split(/\s+/).filter(Boolean);
    if (words.length >= 2 && words.every((w) => /^[a-zA-Z]+[,.:;!?]?$/.test(w)) && words.some((w) => w.replace(/[^a-zA-Z]/g, '').length >= 3)) {
      return true;
    }
  }

  // 5. Strip LaTeX commands (e.g. \in, \to, \text{...}) before counting English prose words so `\in` / `\to` never trigger false positives
  const outsideLatexCmds = trimmed
    .replace(/\\(?:text|textrm|textbf|textit|mathrm)\{[^{}]*\}/g, ' ')
    .replace(/\\[a-zA-Z]+/g, ' ');

  const englishWords = /\b(the|is|are|was|were|in|of|and|or|to|that|this|these|those|we|have|has|had|when|why|what|how|which|with|from|for|using|obtain|gives|since|therefore|hence|because|substituting|similarly|assuming|consider|remember|happens|other|words|between|along|inside|sphere|radius|centred|origin|divergence|integral|theorem|connects|volume|flux|total|outward|closed|fluid|balloon|amount|flowing|boundary|approaches|calculate|small|area|integrate|throughout|result|where|tells|us|much|our|actual|perpendicular|think|about|logically|if|you|move|starting|ending|point|meanings|understand|each|diagram|first|second|points|direction|movement|gradient|vector|surface|equipotential|change|rate|maximum|scalar|value|does|not|equation|successfully|explains|complete|spectrum|frequencies)\b/gi;
  const matches = outsideLatexCmds.match(englishWords);
  return !!(matches && matches.length >= 2);
}

const DISPLAY_ONLY_CONSTRUCT_REGEX =
  /\\tag\*?\b|\\begin\{(?:align\*?|equation\*?|gather\*?|multline\*?|eqnarray\*?|flalign\*?|alignat\*?|aligned|alignedat|gathered|split)\}/;

export function requiresDisplayMode(mathStr: string): boolean {
  if (!mathStr) return false;
  return DISPLAY_ONLY_CONSTRUCT_REGEX.test(mathStr);
}

const KNOWN_LATEX_COMMAND_NAMES = new Set([
  // Greek lowercase & uppercase
  'alpha', 'beta', 'gamma', 'delta', 'epsilon', 'varepsilon', 'zeta', 'eta', 'theta', 'vartheta',
  'iota', 'kappa', 'varkappa', 'lambda', 'mu', 'nu', 'xi', 'omicron', 'pi', 'varpi', 'rho', 'varrho',
  'sigma', 'varsigma', 'tau', 'upsilon', 'phi', 'varphi', 'chi', 'psi', 'omega',
  'Gamma', 'Delta', 'Theta', 'Lambda', 'Xi', 'Pi', 'Sigma', 'Upsilon', 'Phi', 'Psi', 'Omega',
  // Special letters & constants
  'hbar', 'hslash', 'ell', 'wp', 'Re', 'Im', 'aleph', 'beth', 'gimel', 'daleth',
  'imath', 'jmath', 'mho', 'Finv', 'Game', 'Bbbk', 'eth', 'backprime', 'prime',
  // Logic, quantifiers, calculus & set operators
  'partial', 'nabla', 'infty', 'forall', 'exists', 'nexists', 'emptyset', 'varnothing',
  'int', 'iint', 'iiint', 'iiiint', 'oint', 'oiint', 'oiiint', 'smallint',
  'sum', 'prod', 'coprod', 'lim', 'limsup', 'liminf', 'projlim', 'injlim',
  'sup', 'inf', 'max', 'min', 'argmax', 'argmin', 'det', 'gcd', 'ker', 'dim', 'deg', 'hom', 'Pr', 'lg',
  'bigvee', 'bigwedge', 'bigcap', 'bigcup', 'bigoplus', 'bigotimes', 'bigodot', 'biguplus', 'bigsqcup',
  // Trig, hyperbolic, log
  'sin', 'cos', 'tan', 'cot', 'sec', 'csc',
  'arcsin', 'arccos', 'arctan', 'arcsec', 'arccsc', 'arccot',
  'sinh', 'cosh', 'tanh', 'coth', 'sech', 'csch',
  'ln', 'log', 'exp', 'arg', 'mod', 'bmod', 'pmod', 'pod',
  // Fractions, roots, binomials, stacked expressions
  'frac', 'dfrac', 'tfrac', 'cfrac', 'sfrac', 'sqrt', 'root', 'binom', 'dbinom', 'tbinom',
  'stackrel', 'overset', 'underset', 'substack', 'atop', 'choose', 'brack', 'brace', 'genfrac',
  'xrightarrow', 'xleftarrow', 'xRightarrow', 'xLeftarrow', 'xleftrightarrow', 'xLeftrightarrow',
  'xhookleftarrow', 'xhookrightarrow', 'xmapsto', 'xleftharpoonup', 'xrightharpoonup',
  'xleftrightharpoons', 'xrightleftharpoons', 'xtwoheadleftarrow', 'xtwoheadrightarrow',
  // Accents & decorations
  'vec', 'hat', 'bar', 'tilde', 'dot', 'ddot', 'dddot', 'ddddot', 'acute', 'grave', 'breve', 'check', 'ring', 'mathring',
  'overline', 'underline', 'overbrace', 'underbrace', 'overgroup', 'undergroup',
  'overrightarrow', 'overleftarrow', 'overleftrightarrow', 'underrightarrow', 'underleftarrow', 'underleftrightarrow',
  'widehat', 'widetilde', 'widecheck', 'utilde',
  // Text & font styles
  'text', 'textrm', 'textbf', 'textit', 'texttt', 'textsf', 'textsc', 'textnormal', 'textup', 'textmd', 'emph', 'mbox',
  'mathrm', 'mathbf', 'mathit', 'mathcal', 'mathbb', 'mathfrak', 'mathscr', 'mathsf', 'mathtt', 'mathnormal',
  'boldsymbol', 'pmb', 'bm', 'mathbbm', 'mathds', 'operatorname', 'rm', 'bf', 'it', 'sf', 'tt', 'cal', 'frak',
  // Delimiters & sizing
  'left', 'right', 'middle', 'big', 'Big', 'bigg', 'Bigg', 'bigl', 'bigr', 'Bigl', 'Bigr', 'biggl', 'biggr', 'Biggl', 'Biggr',
  'bigm', 'Bigm', 'biggm', 'Biggm', 'langle', 'rangle', 'lfloor', 'rfloor', 'lceil', 'rceil', 'lvert', 'rvert', 'lVert', 'rVert',
  'ulcorner', 'urcorner', 'llcorner', 'lrcorner', 'lmoustache', 'rmoustache',
  // Binary & relational operators
  'cdot', 'cdotp', 'cdots', 'ldots', 'vdots', 'ddots', 'iddots', 'dots', 'dotsb', 'dotsc', 'dotsi', 'dotsm', 'dotso',
  'times', 'div', 'pm', 'mp', 'ast', 'star', 'circ', 'bullet', 'dagger', 'ddagger', 'amalg',
  'cap', 'cup', 'uplus', 'sqcap', 'sqcup', 'vee', 'wedge', 'land', 'lor', 'lnot', 'neg', 'setminus', 'smallsetminus', 'wr',
  'oplus', 'ominus', 'otimes', 'oslash', 'odot', 'bigcirc', 'diamond', 'triangleleft', 'triangleright', 'bigtriangleup', 'bigtriangledown',
  'le', 'leq', 'leqq', 'leqslant', 'ge', 'geq', 'geqq', 'geqslant', 'll', 'lll', 'gg', 'ggg',
  'neq', 'ne', 'approx', 'approxeq', 'sim', 'simeq', 'backsimeq', 'cong', 'ncong', 'equiv', 'asymp', 'propto',
  'doteq', 'Doteq', 'triangleq', 'coloneqq', 'eqqcolon', 'lessdot', 'gtrdot', 'lesssim', 'gtrsim', 'lessgtr', 'gtrless',
  'prec', 'succ', 'preceq', 'succeq', 'preccurlyeq', 'succcurlyeq', 'nless', 'ngtr', 'nleq', 'ngeq',
  'in', 'notin', 'ni', 'owns', 'subset', 'subseteq', 'subseteqq', 'subsetneq', 'subsetneqq',
  'supset', 'supseteq', 'supseteqq', 'supsetneq', 'supsetneqq', 'nsubseteq', 'nsupseteq',
  'sqsubset', 'sqsubseteq', 'sqsupset', 'sqsupseteq',
  'perp', 'parallel', 'nparallel', 'mid', 'nmid', 'shortmid', 'vdash', 'dashv', 'models', 'vDash', 'Vdash', 'nvdash', 'nvDash',
  'therefore', 'because', 'top', 'bot', 'angle', 'measuredangle', 'sphericalangle', 'triangle', 'square', 'blacksquare', 'lozenge', 'checkmark',
  // Arrows
  'to', 'gets', 'rightarrow', 'leftarrow', 'leftrightarrow', 'Rightarrow', 'Leftarrow', 'Leftrightarrow',
  'mapsto', 'longmapsto', 'longrightarrow', 'longleftarrow', 'longleftrightarrow', 'Longrightarrow', 'Longleftarrow', 'Longleftrightarrow',
  'implies', 'iff', 'impliedby', 'hookrightarrow', 'hookleftarrow', 'twoheadrightarrow', 'twoheadleftarrow',
  'uparrow', 'downarrow', 'updownarrow', 'Uparrow', 'Downarrow', 'Updownarrow',
  'nearrow', 'searrow', 'swarrow', 'nwarrow', 'rightharpoonup', 'rightharpoondown', 'leftharpoonup', 'leftharpoondown',
  'rightleftharpoons', 'leftrightharpoons', 'rightsquigarrow', 'leftrightsquigarrow', 'leadsto',
  // Boxes, spacing, layout, environments
  'boxed', 'tag', 'color', 'textcolor', 'colorbox', 'fcolorbox', 'fbox', 'phantom', 'hphantom', 'vphantom',
  'smash', 'mathclap', 'mathllap', 'mathrlap', 'llap', 'rlap', 'raisebox', 'rule', 'vcenter', 'strut', 'mathstrut',
  'quad', 'qquad', 'enspace', 'thinspace', 'medspace', 'thickspace', 'negthinspace', 'negmedspace', 'negthickspace',
  'hspace', 'hskip', 'vspace', 'kern', 'mkern', 'mskip',
  'displaystyle', 'textstyle', 'scriptstyle', 'scriptscriptstyle', 'limits', 'nolimits',
  'not', 'cancel', 'bcancel', 'xcancel', 'sout', 'begin', 'end', 'hline', 'hdashline', 'cline', 'multicolumn',
  // Physics / chemistry shorthands normalized in sanitizeLatexCandidate
  'ket', 'bra', 'braket', 'dd', 'dv', 'pdv', 'abs', 'norm', 'vb', 'va', 'vu', 'grad', 'curl', 'laplacian',
  'oiint', 'varint', 'ce', 'SI', 'si', 'qty', 'unit', 'intertext', 'shortintertext',
  'LaTeX', 'TeX', 'KaTeX',
]);

const UNICODE_SUPER_MAP: Record<string, string> = {
  '⁰': '0', '¹': '1', '²': '2', '³': '3', '⁴': '4',
  '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9',
  '⁺': '+', '⁻': '-', '⁼': '=', '⁽': '(', '⁾': ')',
  'ⁿ': 'n', 'ⁱ': 'i',
};

const UNICODE_SUB_MAP: Record<string, string> = {
  '₀': '0', '₁': '1', '₂': '2', '₃': '3', '₄': '4',
  '₅': '5', '₆': '6', '₇': '7', '₈': '8', '₉': '9',
  '₊': '+', '₋': '-', '₌': '=', '₍': '(', '₎': ')',
  'ₐ': 'a', 'ₑ': 'e', 'ₒ': 'o', 'ₓ': 'x', 'ₔ': 'e',
  'ₕ': 'h', 'ₖ': 'k', 'ₗ': 'l', 'ₘ': 'm', 'ₙ': 'n',
  'ₚ': 'p', 'ₛ': 's', 'ₜ': 't',
};

const UNICODE_MATH_REPLACEMENTS: [RegExp, string][] = [
  [/α/g, '\\alpha'],
  [/β/g, '\\beta'],
  [/γ/g, '\\gamma'],
  [/δ/g, '\\delta'],
  [/[εϵ]/g, '\\epsilon'],
  [/ζ/g, '\\zeta'],
  [/η/g, '\\eta'],
  [/[θϑ]/g, '\\theta'],
  [/ι/g, '\\iota'],
  [/κ/g, '\\kappa'],
  [/λ/g, '\\lambda'],
  [/μ/g, '\\mu'],
  [/ν/g, '\\nu'],
  [/ξ/g, '\\xi'],
  [/π/g, '\\pi'],
  [/[ρϱ]/g, '\\rho'],
  [/[σς]/g, '\\sigma'],
  [/τ/g, '\\tau'],
  [/υ/g, '\\upsilon'],
  [/[φϕ]/g, '\\phi'],
  [/χ/g, '\\chi'],
  [/ψ/g, '\\psi'],
  [/ω/g, '\\omega'],
  [/Γ/g, '\\Gamma'],
  [/Δ/g, '\\Delta'],
  [/Θ/g, '\\Theta'],
  [/Λ/g, '\\Lambda'],
  [/Ξ/g, '\\Xi'],
  [/Π/g, '\\Pi'],
  [/Σ/g, '\\Sigma'],
  [/Υ/g, '\\Upsilon'],
  [/Φ/g, '\\Phi'],
  [/Ψ/g, '\\Psi'],
  [/Ω/g, '\\Omega'],
  [/ℏ/g, '\\hbar'],
  [/ℓ/g, '\\ell'],
  [/Å/g, '\\mathrm{\\mathring{A}}'],
  [/ℝ/g, '\\mathbb{R}'],
  [/ℂ/g, '\\mathbb{C}'],
  [/ℕ/g, '\\mathbb{N}'],
  [/ℤ/g, '\\mathbb{Z}'],
  [/ℚ/g, '\\mathbb{Q}'],
  [/ℙ/g, '\\mathbb{P}'],
  [/𝔼/g, '\\mathbb{E}'],
  [/ℍ/g, '\\mathbb{H}'],
  [/∂/g, '\\partial'],
  [/∇/g, '\\nabla'],
  [/∞/g, '\\infty'],
  [/∬/g, '\\iint'],
  [/∭/g, '\\iiint'],
  [/∮/g, '\\oint'],
  [/∫/g, '\\int'],
  [/∑/g, '\\sum'],
  [/∏/g, '\\prod'],
  [/√/g, '\\sqrt'],
  [/⟨/g, '\\langle '],
  [/⟩/g, '\\rangle '],
  [/≤/g, '\\le'],
  [/≥/g, '\\ge'],
  [/≠/g, '\\ne'],
  [/≈/g, '\\approx'],
  [/≡/g, '\\equiv'],
  [/∝/g, '\\propto'],
  [/×/g, '\\times'],
  [/÷/g, '\\div'],
  [/[·⋅]/g, '\\cdot'],
  [/±/g, '\\pm'],
  [/∓/g, '\\mp'],
  [/→/g, '\\to'],
  [/←/g, '\\leftarrow'],
  [/↔/g, '\\leftrightarrow'],
  [/⇒/g, '\\Rightarrow'],
  [/⇐/g, '\\Leftarrow'],
  [/⇔/g, '\\Leftrightarrow'],
  [/↦/g, '\\mapsto'],
  [/∈/g, '\\in'],
  [/∉/g, '\\notin'],
  [/∀/g, '\\forall'],
  [/∃/g, '\\exists'],
  [/∄/g, '\\nexists'],
  [/∅/g, '\\emptyset'],
  [/⊂/g, '\\subset'],
  [/⊆/g, '\\subseteq'],
  [/⊃/g, '\\supset'],
  [/⊇/g, '\\supseteq'],
  [/∪/g, '\\cup'],
  [/∩/g, '\\cap'],
  [/∧/g, '\\wedge'],
  [/∨/g, '\\vee'],
  [/¬/g, '\\neg'],
  [/⊕/g, '\\oplus'],
  [/⊗/g, '\\otimes'],
  [/⊙/g, '\\odot'],
  [/⊥/g, '\\perp'],
  [/∥/g, '\\parallel'],
  [/∠/g, '\\angle'],
  [/△/g, '\\triangle'],
  [/□/g, '\\square'],
  [/∎/g, '\\blacksquare'],
  [/⊢/g, '\\vdash'],
  [/⊨/g, '\\models'],
  [/∴/g, '\\therefore'],
  [/∵/g, '\\because'],
  [/…/g, '\\dots'],
  [/°/g, '^\\circ'],
  [/½/g, '\\frac{1}{2}'],
  [/⅓/g, '\\frac{1}{3}'],
  [/⅔/g, '\\frac{2}{3}'],
  [/¼/g, '\\frac{1}{4}'],
  [/¾/g, '\\frac{3}{4}'],
  [/⅛/g, '\\frac{1}{8}'],
  [/⅜/g, '\\frac{3}{8}'],
  [/⅝/g, '\\frac{5}{8}'],
  [/⅞/g, '\\frac{7}{8}'],
  [/′/g, "'"],
  [/″/g, "''"],
  [/[−–—]/g, '-'],
  [/[“”]/g, '"'],
  [/[‘’]/g, "'"],
];

/**
 * Strips copy-pasted artifacts, leaked `$` / `\(` / `\[` delimiters, over-escaped `\\cmd` sequences,
 * unsupported environments/macros, Unicode math symbols/scripts, and structural glitches.
 */
export function sanitizeLatexCandidate(math: string): string {
  if (!math) return '';
  let cleaned = math
    .replace(/\u00A0/g, ' ')
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .trim();

  // 0. Unwrap accidental enclosing math delimiters ($$...$$, $...$, \[...\], \(...\))
  for (let pass = 0; pass < 3; pass++) {
    if (/^\$\$[\s\S]+\$\$$/.test(cleaned) && !cleaned.slice(2, -2).includes('$$')) {
      cleaned = cleaned.slice(2, -2).trim();
    } else if (/^\\\[[\s\S]+\\\]$/.test(cleaned)) {
      cleaned = cleaned.slice(2, -2).trim();
    } else if (/^\\\([\s\S]+\\\)$/.test(cleaned)) {
      cleaned = cleaned.slice(2, -2).trim();
    } else if (/^(?<!\\)\$[\s\S]+(?<!\\)\$$/.test(cleaned) && !cleaned.slice(1, -1).includes('$')) {
      cleaned = cleaned.slice(1, -1).trim();
    } else {
      break;
    }
  }

  // 0b. Remove leaked unescaped '$', '\(', '\)', '\[', '\]' inside math mode
  if (cleaned.includes('$')) {
    cleaned = cleaned
      .replace(/\$\$/g, ' ')
      .replace(/(\\[a-zA-Z]+)\$(?!\$)/g, '$1 ')
      .replace(/(^|[^\\])((?:\\\\)*)\$/g, '$1$2')
      .replace(/[^\S\r\n]{2,}/g, ' ')
      .trim();
  }
  cleaned = cleaned
    .replace(/\\\[|\\\]|\\\(|\\\)/g, ' ')
    .replace(/[^\S\r\n]{2,}/g, ' ')
    .trim();

  // 0c. Collapse accidental double-backslash before ALL known LaTeX commands
  // Uses lookbehind so adjacent sequences like \\vec{k}\\cdot\\vec{r} or \\omega all collapse cleanly,
  // while genuine row breaks `\\ ` or `\\\gamma` (3 backslashes) remain intact.
  cleaned = cleaned.replace(/(?<!\\)\\\\([a-zA-Z]+)/g, (full, cmd) => {
    if (KNOWN_LATEX_COMMAND_NAMES.has(cmd)) {
      return `\\${cmd}`;
    }
    return full;
  });

  // 1. Remove circled info unicode characters and citation artifacts
  cleaned = cleaned.replace(/[\u24D8\u2139\u24BE\u24B6-\u24E9\u2460-\u2473\u3251-\u325F\u32B1-\u32BF\u{1F6C8}]/gu, '').trim();

  // 1b. Convert Unicode combining accents (e.g. x⃗, x̂, x̄, ẋ, ẍ, x̃) to proper LaTeX macros
  cleaned = cleaned
    .replace(/([a-zA-Z0-9])\u20D7/g, '\\vec{$1}')
    .replace(/([a-zA-Z0-9])\u0302/g, '\\hat{$1}')
    .replace(/([a-zA-Z0-9])\u0304/g, '\\bar{$1}')
    .replace(/([a-zA-Z0-9])\u0307/g, '\\dot{$1}')
    .replace(/([a-zA-Z0-9])\u0308/g, '\\ddot{$1}')
    .replace(/([a-zA-Z0-9])\u0303/g, '\\tilde{$1}');

  // 1c. Group Unicode superscripts and subscripts into ^{...} / _{...}
  cleaned = cleaned.replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻⁼⁽⁾ⁿⁱ]+/g, (seq) => {
    const mapped = Array.from(seq).map((ch) => UNICODE_SUPER_MAP[ch] ?? ch).join('');
    return `^{${mapped}}`;
  });
  cleaned = cleaned.replace(/[₀₁₂₃₄₅₆₇₈₉₊₋₌₍₎ₐₑₒₓₔₕₖₗₘₙₚₛₜ]+/g, (seq) => {
    const mapped = Array.from(seq).map((ch) => UNICODE_SUB_MAP[ch] ?? ch).join('');
    return `_{${mapped}}`;
  });

  // 2. Replace Unicode math symbols with KaTeX commands (preserving separation only when Unicode symbol was directly followed by ASCII letters)
  for (const [pattern, replacement] of UNICODE_MATH_REPLACEMENTS) {
    if (/\\[a-zA-Z]+$/.test(replacement)) {
      cleaned = cleaned.replace(
        new RegExp(`(${pattern.source})(?=[a-zA-Z])`, pattern.flags),
        `${replacement} `
      );
    }
    cleaned = cleaned.replace(pattern, replacement);
  }
  // Handle √(expr) -> \sqrt{expr} when followed immediately by parens
  cleaned = cleaned.replace(/\\sqrt\(([^()]+)\)/g, '\\sqrt{$1}');

  // 3. Remove trailing stray single backslashes (keep \\ inside environments if needed)
  cleaned = cleaned.replace(/(?<!\\)\\\s*$/, '').trim();

  // 4. Remove leading double/redundant backslashes with spaces (e.g. \ \phi -> \phi)
  cleaned = cleaned.replace(/^\\(?:\s*\\)+/, '\\').trim();

  // 5. Fix \S_1, \S_2, \S_n where \S (section symbol) was mistakenly used for surface variable S_n
  cleaned = cleaned.replace(/\\S_([0-9a-zA-Z]+)/g, 'S_$1');

  // 6. Fix isolated backslash before single variables (e.g. \ S_1 -> S_1, \ P -> P)
  cleaned = cleaned.replace(/^\\\s+([a-zA-Z])/, '$1');

  // 7. Fix common Greek letter concatenations
  cleaned = cleaned.replace(/\\?phi\s*\+\s*d\s*\\?phi/gi, '\\phi + d\\phi');

  // 8. Fix degree symbol and broken circ expressions
  cleaned = cleaned.replace(/\\?cos\s*0\^\{?[^}]*circ\s*=\s*1\}?/gi, '\\cos 0^\\circ = 1');
  cleaned = cleaned.replace(/(?<![\$\w])0\^\{?[^}]*circ\s*=\s*1\}?/gi, '0^\\circ = 1');
  cleaned = cleaned.replace(/\\?theta\s*=\s*0\^\{?[^}]*circ\}?/gi, '\\theta = 0^\\circ');
  cleaned = cleaned.replace(/(?<![\$\w])0\^\{?[^}]*circ\}?/gi, '0^\\circ');
  cleaned = cleaned.replace(/\^\{?\s*(?:o\s*)?\\?circ\s*\}?/gi, '^\\circ');
  cleaned = cleaned.replace(/\\?circ\s*=\s*1\}?/gi, '\\circ = 1');
  cleaned = cleaned.replace(/\\cos\s+0\^\{?\s*$/gi, '\\cos 0^\\circ');
  cleaned = cleaned.replace(/\\(?:textdegree|degree)\b/g, '^\\circ');
  cleaned = cleaned.replace(/[\^_]\{?\s*$/g, '');

  // 9. Normalize KaTeX-unsupported LaTeX environments & labels
  cleaned = cleaned
    .replace(/\\begin\{(?:equation|displaymath|math|subequations|center)\*?\}([\s\S]*?)\\end\{(?:equation|displaymath|math|subequations|center)\*?\}/g, (_, body) => body.trim())
    .replace(/\\begin\{alignat\*?\}\{([^{}]+)\}/g, '\\begin{alignedat}{$1}')
    .replace(/\\end\{alignat\*?\}/g, '\\end{alignedat}')
    .replace(/\\begin\{(?:align|eqnarray|flalign)\*?\}/g, '\\begin{aligned}')
    .replace(/\\end\{(?:align|eqnarray|flalign)\*?\}/g, '\\end{aligned}')
    .replace(/\\begin\{(?:gather|multline)\*?\}/g, '\\begin{gathered}')
    .replace(/\\end\{(?:gather|multline)\*?\}/g, '\\end{gathered}')
    .replace(/\\begin\{tabular\}/g, '\\begin{array}')
    .replace(/\\end\{tabular\}/g, '\\end{array}')
    .replace(/\\(?:shortintertext|intertext)\{([^{}]*)\}/g, ' \\\\ \\text{$1} \\\\ ')
    .replace(/\\label\{[^}]*\}/g, '')
    .replace(/\\eqref\{([^}]*)\}/g, '(\\text{$1})')
    .replace(/\\ref\{([^}]*)\}/g, '\\text{$1}')
    .replace(/\\(?:nonumber|notag|boldmath|unboldmath)\b/g, '');

  // 10. Normalize common physics, chemistry & siunitx macros not built into vanilla KaTeX
  cleaned = cleaned
    .replace(/\\braket\{([^{}]+)\}\{([^{}]+)\}/g, '\\left\\langle $1 \\middle| $2 \\right\\rangle')
    .replace(/\\mel\{([^{}]+)\}\{([^{}]+)\}\{([^{}]+)\}/g, '\\left\\langle $1 \\middle| $2 \\middle| $3 \\right\\rangle')
    .replace(/\\dyad\{([^{}]+)\}\{([^{}]+)\}/g, '\\left| $1 \\right\\rangle\\left\\langle $2 \\right|')
    .replace(/\\ket\{([^{}]+)\}/g, '\\left| $1 \\right\\rangle')
    .replace(/\\bra\{([^{}]+)\}/g, '\\left\\langle $1 \\right|')
    .replace(/\\(?:expval|ev)\{([^{}]+)\}/g, '\\left\\langle $1 \\right\\rangle')
    .replace(/\\abs\{([^{}]+)\}/g, '\\left| $1 \\right|')
    .replace(/\\norm\{([^{}]+)\}/g, '\\left\\| $1 \\right\\|')
    .replace(/\\pdv\[([^\]]+)\]\{([^{}]+)\}\{([^{}]+)\}/g, '\\frac{\\partial^{$1} $2}{\\partial $3^{$1}}')
    .replace(/\\dv\[([^\]]+)\]\{([^{}]+)\}\{([^{}]+)\}/g, '\\frac{\\mathrm{d}^{$1} $2}{\\mathrm{d} $3^{$1}}')
    .replace(/\\pdv\{([^{}]+)\}\{([^{}]+)\}/g, '\\frac{\\partial $1}{\\partial $2}')
    .replace(/\\dv\{([^{}]+)\}\{([^{}]+)\}/g, '\\frac{\\mathrm{d} $1}{\\mathrm{d} $2}')
    .replace(/\\(?:SI|qty)\{([^{}]+)\}\{([^{}]+)\}/g, '$1\\,\\mathrm{$2}')
    .replace(/\\(?:si|unit)\{([^{}]+)\}/g, '\\mathrm{$1}')
    .replace(/\\ce\{([^{}]+)\}/g, '\\mathrm{$1}')
    .replace(/\\vb\{([^{}]+)\}/g, '\\mathbf{$1}')
    .replace(/\\va\{([^{}]+)\}/g, '\\vec{$1}')
    .replace(/\\vu\{([^{}]+)\}/g, '\\hat{\\mathbf{$1}}')
    .replace(/\\order\{([^{}]+)\}/g, '\\mathcal{O}\\left($1\\right)')
    .replace(/\\dd(?![a-zA-Z])/g, '\\mathrm{d}')
    .replace(/\\grad(?![a-zA-Z])/g, '\\nabla')
    .replace(/\\curl(?![a-zA-Z])/g, '\\nabla \\times')
    .replace(/\\laplacian(?![a-zA-Z])/g, '\\nabla^2')
    .replace(/\\bm(?![a-zA-Z])/g, '\\boldsymbol')
    .replace(/\\(?:mathbbm|mathds)(?![a-zA-Z])/g, '\\mathbb')
    .replace(/\\emph\{([^{}]*)\}/g, '\\textit{$1}')
    .replace(/\\mbox\{([^{}]*)\}/g, '\\text{$1}')
    .replace(/\\uline\{([^{}]*)\}/g, '\\underline{$1}')
    .replace(/\\sout\{([^{}]*)\}/g, '\\xcancel{$1}')
    .replace(/\\argmax(?![a-zA-Z])/g, '\\operatorname{arg\\,max}')
    .replace(/\\argmin(?![a-zA-Z])/g, '\\operatorname{arg\\,min}')
    .replace(/\\oiint(?![a-zA-Z])/g, '\\oint')
    .replace(/\\varint(?![a-zA-Z])/g, '\\int');

  // 10b. Group accidental double subscripts / superscripts (e.g. x_1_2 -> x_{12}, x^{a}^{b} -> x^{ab})
  cleaned = cleaned
    .replace(/([a-zA-Z0-9\}\)])_\{([^{}]*)\}_\{([^{}]*)\}/g, '$1_{$2$3}')
    .replace(/([a-zA-Z0-9\}\)])\^\{([^{}]*)\}\^\{([^{}]*)\}/g, '$1^{$2$3}')
    .replace(/([a-zA-Z0-9])_([a-zA-Z0-9])_([a-zA-Z0-9])/g, '$1_{$2$3}')
    .replace(/([a-zA-Z0-9])\^([a-zA-Z0-9])\^([a-zA-Z0-9])/g, '$1^{$2$3}');

  // 10c. Escape bare underscores inside \text{...}, \textrm{...}, \textbf{...}, \textit{...}, \texttt{...}
  cleaned = cleaned.replace(/(\\(?:text|textrm|textbf|textit|texttt|textsf|mathrm)\{)([^{}]*)(\})/g, (_m, open, inner, close) => {
    const safeInner = inner.replace(/(?<!\\)_/g, '\\_');
    return `${open}${safeInner}${close}`;
  });


  // 11. Escape unescaped hashtags and '%' so KaTeX never crashes on them
  cleaned = cleaned.replace(/(?<!\\)#/g, '\\#');
  cleaned = cleaned.replace(/(?<!\\)%/g, '\\%');

  // 12. Escape stray '&' when NOT inside an alignment/matrix/cases environment
  if (
    /(?<!\\)&/.test(cleaned) &&
    !/\\begin\{(?:aligned|alignedat|alignat|array|matrix|pmatrix|bmatrix|vmatrix|Vmatrix|Bmatrix|smallmatrix|cases|rcases|dcases|drcases|split|gathered)\}/.test(cleaned)
  ) {
    cleaned = cleaned.replace(/(?<!\\)&/g, '\\&');
  }

  // 13. Balance \left and \right delimiters
  const leftCount = (cleaned.match(/\\left(?![a-zA-Z])/g) || []).length;
  const rightCount = (cleaned.match(/\\right(?![a-zA-Z])/g) || []).length;
  if (leftCount > rightCount) {
    cleaned += ' \\right.'.repeat(leftCount - rightCount);
  } else if (rightCount > leftCount) {
    cleaned = '\\left. '.repeat(rightCount - leftCount) + cleaned;
  }

  // 14. Balance unclosed or excess braces (ignoring escaped \{ and \})
  let open = 0;
  let close = 0;
  for (let i = 0; i < cleaned.length; i++) {
    if (cleaned[i] === '\\') {
      i++;
      continue;
    }
    if (cleaned[i] === '{') open++;
    if (cleaned[i] === '}') close++;
  }
  if (open > close) {
    cleaned += '}'.repeat(open - close);
  } else if (close > open) {
    while (cleaned.endsWith('}') && !cleaned.endsWith('\\}') && close > open) {
      cleaned = cleaned.slice(0, -1);
      close--;
    }
  }

  return cleaned.trim();
}

/**
 * Prepares sanitized LaTeX for KaTeX rendering without mutating the user's saved source.
 * Converts bare ASCII '~' (which KaTeX normally treats as an invisible non-breaking space)
 * into a visible ASCII tilde glyph while leaving LaTeX accents (\~{n}) and \sim untouched.
 */
export function prepareLatexForKatex(math: string): string {
  if (!math || !math.includes('~')) return math;

  const TT_MODES = new Set(['texttt', 'mathtt']);
  const braceModes: Array<'normal' | 'tt'> = [];
  let out = '';

  for (let i = 0; i < math.length; i++) {
    const ch = math[i];
    if (ch === '\\') {
      const rest = math.slice(i + 1);
      const macroMatch = rest.match(/^([a-zA-Z]+)\s*\{/);
      if (macroMatch) {
        out += '\\' + macroMatch[0];
        braceModes.push(TT_MODES.has(macroMatch[1]) ? 'tt' : 'normal');
        i += macroMatch[0].length;
        continue;
      }
      if (i + 1 < math.length) {
        out += ch + math[i + 1];
        i++;
        continue;
      }
    }
    if (ch === '{') {
      const parentMode = braceModes.length > 0 ? braceModes[braceModes.length - 1] : 'normal';
      braceModes.push(parentMode);
      out += ch;
      continue;
    }
    if (ch === '}') {
      if (braceModes.length > 0) braceModes.pop();
      out += ch;
      continue;
    }
    if (ch === '~') {
      const inTypewriter = braceModes.length > 0 && braceModes[braceModes.length - 1] === 'tt';
      out += inTypewriter ? '\\textasciitilde{}' : '{\\texttt{\\textasciitilde}}';
      continue;
    }
    out += ch;
  }

  return out;
}

/**
 * Deterministically tests and attempts to repair broken LaTeX notation using heuristic rules.
 */
export function validateAndRepairLatex(mathStr: string, isDisplayMode: boolean = false): LatexValidationResult {
  if (!mathStr || !mathStr.trim()) {
    return {
      isValid: true,
      error: null,
      rawError: null,
      recommendedFix: null,
      fixExplanation: null,
    };
  }

  // If the string is natural language text (e.g. from an unclosed delimiter or markdown heading), do not show error badges
  if (isNaturalLanguageText(mathStr)) {
    return {
      isValid: true,
      error: null,
      rawError: null,
      recommendedFix: mathStr,
      fixExplanation: 'Natural language text',
    };
  }

  // Pre-sanitize candidate (fixes trailing backslashes, leaked $, \\cmd, unicode math, environments, macros)
  const sanitized = sanitizeLatexCandidate(mathStr);
  const effectiveDisplay = isDisplayMode || requiresDisplayMode(sanitized);

  // 1. First test if the sanitized LaTeX string renders without error
  try {
    katex.renderToString(prepareLatexForKatex(sanitized), {
      displayMode: effectiveDisplay,
      throwOnError: true,
    });
    return {
      isValid: true,
      error: null,
      rawError: null,
      recommendedFix: sanitized !== mathStr ? sanitized : null,
      fixExplanation: sanitized !== mathStr ? 'Auto-normalized LaTeX notation' : null,
      fixType: sanitized !== mathStr ? 'rule' : null,
    };
  } catch (err: any) {
    const rawError = err?.message || 'KaTeX parse error';
    const cleanError = rawError.replace(/^KaTeX parse error:\s*/i, '');

    // 2. Attempt heuristic repairs on sanitized string
    let candidate = sanitized;
    const explanation: string[] = [];

    // Rule A: Fix common typos in command names
    let typoFixed = candidate;
    Object.entries(COMMON_TYPOS).forEach(([typo, fix]) => {
      if (typoFixed.includes(typo)) {
        typoFixed = typoFixed.replace(new RegExp(typo.replace('\\', '\\\\'), 'g'), fix);
        explanation.push(`Corrected typo \`${typo}\` to \`${fix}\``);
      }
    });
    candidate = typoFixed;

    // Rule A2: Remove any remaining trailing backslash or incomplete script
    if (/(?<!\\)\\+$/.test(candidate)) {
      candidate = candidate.replace(/(?<!\\)\\+$/, '').trim();
      explanation.push('Removed trailing escape backslash');
    }
    if (/[\^_]\s*$/.test(candidate)) {
      candidate = candidate.replace(/[\^_]\s*$/, '').trim();
      explanation.push('Removed trailing empty script');
    }

    // Rule B: Unclosed environment check (\begin{env} without \end{env})
    const envBeginMatches = Array.from(candidate.matchAll(/\\begin\{([a-zA-Z0-9\*]+)\}/g));
    const envEndMatches = Array.from(candidate.matchAll(/\\end\{([a-zA-Z0-9\*]+)\}/g));

    if (envBeginMatches.length > envEndMatches.length) {
      const openEnvs = envBeginMatches.map((m) => m[1]);
      const closedEnvs = envEndMatches.map((m) => m[1]);

      for (let i = openEnvs.length - 1; i >= 0; i--) {
        const env = openEnvs[i];
        const closedIdx = closedEnvs.indexOf(env);
        if (closedIdx !== -1) {
          closedEnvs.splice(closedIdx, 1);
        } else {
          candidate = `${candidate} \\end{${env}}`;
          explanation.push(`Added missing \`\\end{${env}}\``);
        }
      }
    }

    // Rule C: Unbalanced braces count (ignoring escaped braces)
    let openBraces = 0;
    let closeBraces = 0;
    for (let i = 0; i < candidate.length; i++) {
      if (candidate[i] === '\\') {
        i++;
        continue;
      }
      if (candidate[i] === '{') openBraces++;
      if (candidate[i] === '}') closeBraces++;
    }

    if (openBraces > closeBraces) {
      const diff = openBraces - closeBraces;
      candidate = candidate + '}'.repeat(diff);
      explanation.push(`Added ${diff} missing \`}\``);
    } else if (closeBraces > openBraces) {
      const diff = closeBraces - openBraces;
      let removed = 0;
      while (candidate.endsWith('}') && !candidate.endsWith('\\}') && removed < diff) {
        candidate = candidate.slice(0, -1);
        removed++;
      }
      if (removed > 0) {
        explanation.push(`Removed ${removed} extra \`}\``);
      }
    }

    // Rule D: Missing arguments for fraction, sqrt, vector, hat, bar, text
    if (/\\frac\s*$/.test(candidate)) {
      candidate = candidate.replace(/\\frac\s*$/, '\\frac{a}{b}');
      explanation.push('Added `{a}{b}` to `\\frac`');
    } else if (/\\frac\{([^}]*)\}\s*$/.test(candidate)) {
      candidate = candidate.replace(/\\frac\{([^}]*)\}\s*$/, '\\frac{$1}{b}');
      explanation.push('Added denominator `{b}` to `\\frac`');
    }

    if (/\\sqrt\s*$/.test(candidate)) {
      candidate = candidate.replace(/\\sqrt\s*$/, '\\sqrt{x}');
      explanation.push('Added `{x}` to `\\sqrt`');
    }

    if (/\\(vec|hat|bar|tilde|dot|ddot)\s*$/.test(candidate)) {
      candidate = candidate.replace(/\\(vec|hat|bar|tilde|dot|ddot)\s*$/, '\\$1{v}');
      explanation.push('Added `{v}` argument');
    }

    // Rule E: Double subscript or superscript without braces
    if (/([a-zA-Z0-9])_([a-zA-Z0-9])_([a-zA-Z0-9])/.test(candidate)) {
      candidate = candidate.replace(/([a-zA-Z0-9])_([a-zA-Z0-9])_([a-zA-Z0-9])/g, '$1_{$2$3}');
      explanation.push('Grouped subscripts');
    }
    if (/([a-zA-Z0-9])\^([a-zA-Z0-9])\^([a-zA-Z0-9])/.test(candidate)) {
      candidate = candidate.replace(/([a-zA-Z0-9])\^([a-zA-Z0-9])\^([a-zA-Z0-9])/g, '$1^{$2$3}');
      explanation.push('Grouped superscripts');
    }

    // Rule F: Multi-pass repair for remaining Undefined control sequences, '$' in math mode, or Extra '}'
    for (let attempt = 0; attempt < 6; attempt++) {
      const attemptDisplay = effectiveDisplay || requiresDisplayMode(candidate);
      try {
        katex.renderToString(prepareLatexForKatex(candidate), {
          displayMode: attemptDisplay,
          throwOnError: true,
        });
        return {
          isValid: false,
          error: cleanError,
          rawError,
          recommendedFix: candidate,
          fixExplanation: explanation.join(' · ') || 'Repaired LaTeX syntax',
          fixType: 'rule',
        };
      } catch (iterErr: any) {
        const msg = (iterErr?.message || '').replace(/^KaTeX parse error:\s*/i, '');
        if (msg.includes("Can't use function '$'")) {
          const stripped = candidate.replace(/(?<!\\)\$/g, '');
          if (stripped !== candidate) {
            candidate = stripped;
            explanation.push('Removed stray `$` in math mode');
            continue;
          }
        }
        if (msg.includes('Undefined control sequence')) {
          const matchCmd = msg.match(/Undefined control sequence:\s*(\\[a-zA-Z]+)/i);
          const unknownCmd = matchCmd?.[1];
          if (unknownCmd && candidate.includes(unknownCmd)) {
            const escapedUnknown = unknownCmd.replace('\\', '\\\\');
            candidate = candidate.replace(
              new RegExp(`${escapedUnknown}(?![a-zA-Z])`, 'g'),
              `\\mathrm{${unknownCmd.slice(1)}}`
            );
            explanation.push(`Converted \`${unknownCmd}\` to upright text`);
            continue;
          }
        }
        if (msg.includes('Extra }')) {
          const idx = candidate.lastIndexOf('}');
          if (idx !== -1 && (idx === 0 || candidate[idx - 1] !== '\\')) {
            candidate = candidate.slice(0, idx) + candidate.slice(idx + 1);
            explanation.push('Removed unmatched `}`');
            continue;
          }
        }
        break;
      }
    }

    // Default fallback explanation based on KaTeX error message analysis
    let smartExplanation = 'LaTeX syntax error in formula';
    if (cleanError.includes('Expected')) {
      smartExplanation = cleanError;
    } else if (cleanError.includes('Undefined control sequence')) {
      const matchCmd = cleanError.match(/Undefined control sequence:\s*(\\?[\w]+)/i);
      const cmd = matchCmd ? matchCmd[1] : '';
      smartExplanation = cmd ? `Unknown command \`${cmd}\`` : cleanError;
    }

    return {
      isValid: false,
      error: cleanError,
      rawError,
      recommendedFix: candidate !== mathStr ? candidate : null,
      fixExplanation: smartExplanation,
      fixType: candidate !== mathStr ? 'rule' : null,
    };
  }
}

/**
 * Fetches AI-powered LaTeX fix from server endpoint using Gemini.
 */
export async function fetchAiLatexFix(
  mathStr: string,
  errorMessage: string,
  isDisplayMode: boolean = true
): Promise<{ recommendedFix: string; explanation: string }> {
  try {
    const authHeaders = await getSupabaseAuthHeaders();
    const res = await fetch('/api/ai/fix-latex', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders },
      body: JSON.stringify({
        math: mathStr,
        error: errorMessage,
        displayMode: isDisplayMode,
      }),
    });

    if (!res.ok) {
      throw new Error('AI LaTeX repair request failed');
    }

    const data = await res.json();
    return {
      recommendedFix: data.recommendedFix || mathStr,
      explanation: data.explanation || 'AI corrected the LaTeX syntax',
    };
  } catch (err: any) {
    console.error('Error fetching AI LaTeX fix:', err);
    throw err;
  }
}
