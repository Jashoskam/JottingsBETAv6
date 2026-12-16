import { CodeLanguage } from '../types';

export interface CodeToken {
  text: string;
  className: string;
}

const GENERIC_LANG_TAGS = new Set([
  '',
  'code',
  'text',
  'plaintext',
  'plain',
  'txt',
  'none',
  'auto',
  'unknown',
]);

const ALIAS_MAP: Record<string, string> = {
  py: 'python',
  python: 'python',
  python3: 'python',
  py3: 'python',
  cpp: 'cpp',
  'c++': 'cpp',
  cxx: 'cpp',
  cc: 'cpp',
  hpp: 'cpp',
  c: 'c',
  h: 'c',
  js: 'javascript',
  javascript: 'javascript',
  jsx: 'javascript',
  node: 'javascript',
  mjs: 'javascript',
  ts: 'typescript',
  typescript: 'typescript',
  tsx: 'typescript',
  rs: 'rust',
  rust: 'rust',
  go: 'go',
  golang: 'go',
  cu: 'cuda',
  cuda: 'cuda',
  v: 'verilog',
  sv: 'verilog',
  verilog: 'verilog',
  systemverilog: 'verilog',
  sh: 'bash',
  bash: 'bash',
  shell: 'bash',
  zsh: 'bash',
  fish: 'bash',
  sql: 'sql',
  mysql: 'sql',
  postgres: 'sql',
  postgresql: 'sql',
  sqlite: 'sql',
  html: 'html',
  htm: 'html',
  xml: 'html',
  svg: 'html',
  css: 'css',
  scss: 'css',
  sass: 'css',
  less: 'css',
  json: 'json',
  jsonc: 'json',
  java: 'java',
  kt: 'kotlin',
  kotlin: 'kotlin',
  cs: 'csharp',
  csharp: 'csharp',
  rb: 'ruby',
  ruby: 'ruby',
  php: 'php',
  yaml: 'yaml',
  yml: 'yaml',
  md: 'markdown',
  markdown: 'markdown',
  mermaid: 'mermaid',
  mindmap: 'mindmap',
  chart: 'chart',
};

const FILE_EXT_MAP: Record<string, string> = {
  c: 'c',
  cpp: 'cpp',
  python: 'py',
  javascript: 'js',
  typescript: 'ts',
  rust: 'rs',
  go: 'go',
  cuda: 'cu',
  verilog: 'v',
  bash: 'sh',
  sql: 'sql',
  html: 'html',
  css: 'css',
  json: 'json',
  java: 'java',
  kotlin: 'kt',
  csharp: 'cs',
  ruby: 'rb',
  php: 'php',
  yaml: 'yml',
  markdown: 'md',
};

export function normalizeExplicitLanguage(rawLang?: string): string {
  if (!rawLang) return '';
  const cleaned = rawLang.trim().toLowerCase().replace(/^language-/, '');
  if (GENERIC_LANG_TAGS.has(cleaned)) return '';
  return ALIAS_MAP[cleaned] || cleaned;
}

/**
 * Automatically identifies the programming language from source code using deterministic
 * syntactic and structural scoring. If a non-generic explicit language tag is provided,
 * it normalizes and honors that tag.
 */
export function detectCodeLanguage(code: string, explicitLang?: string): string {
  const normalizedExplicit = normalizeExplicitLanguage(explicitLang);
  if (normalizedExplicit) {
    return normalizedExplicit;
  }

  const src = (code || '').trim();
  if (!src) return 'text';

  const scores: Record<string, number> = {
    c: 0,
    cpp: 0,
    python: 0,
    javascript: 0,
    typescript: 0,
    rust: 0,
    go: 0,
    cuda: 0,
    verilog: 0,
    java: 0,
    sql: 0,
    html: 0,
    css: 0,
    json: 0,
    bash: 0,
  };

  // JSON check
  if ((src.startsWith('{') && src.endsWith('}')) || (src.startsWith('[') && src.endsWith(']'))) {
    try {
      JSON.parse(src);
      if (/"[^"]+"\s*:/.test(src)) {
        scores.json += 12;
      }
    } catch {
      // Not strict JSON
    }
  }

  // Shebang checks
  if (/^#!.*\b(python3?|python)\b/m.test(src)) scores.python += 15;
  if (/^#!.*\b(bash|sh|zsh)\b/m.test(src)) scores.bash += 15;
  if (/^#!.*\bnode\b/m.test(src)) scores.javascript += 15;

  // CUDA
  if (/\b(__global__|__device__|__host__|__shared__)\b/.test(src)) scores.cuda += 10;
  if (/\b(cudaMalloc|cudaMemcpy|cudaFree|cudaDeviceSynchronize)\b/.test(src)) scores.cuda += 10;
  if (/\b(threadIdx|blockIdx|blockDim|gridDim)\.[xyz]\b/.test(src) || /<<<[^>]+>>>/.test(src)) {
    scores.cuda += 10;
  }

  // Verilog
  if (/\bmodule\s+[a-zA-Z_]\w*\s*[#(;]/.test(src) && /\bendmodule\b/.test(src)) scores.verilog += 14;
  if (/\balways\s*@\s*\(/.test(src) || /\balways_ff\b|\balways_comb\b/.test(src)) scores.verilog += 8;
  if (/\b(wire|reg|logic)\s+(\[\d+:\d+\]\s*)?[a-zA-Z_]\w*/.test(src)) scores.verilog += 6;

  // HTML / XML
  if (/<!DOCTYPE\s+html/i.test(src) || /<(html|head|body|div|span|section|script|style|table|tr|td|p|h[1-6])\b[^>]*>/i.test(src)) {
    scores.html += 9;
    if (/<\/[a-zA-Z][a-zA-Z0-9]*>/.test(src)) scores.html += 5;
  }

  // CSS
  if (/(^|\n)\s*([.#]?[a-zA-Z_-][\w-]*|@media|:root)\s*\{[^}]*\b(color|background|background-color|display|flex|grid|padding|margin|font-size|border)\s*:/s.test(src)) {
    scores.css += 10;
  }

  // SQL
  if (/\bSELECT\b[\s\S]+\bFROM\b/i.test(src)) scores.sql += 9;
  if (/\b(INSERT\s+INTO|CREATE\s+TABLE|ALTER\s+TABLE|UPDATE\s+\w+\s+SET|DELETE\s+FROM|GROUP\s+BY|ORDER\s+BY|INNER\s+JOIN|LEFT\s+JOIN)\b/i.test(src)) {
    scores.sql += 7;
  }

  // Rust
  if (/\bfn\s+[a-zA-Z_]\w*\s*(?:<[^>]+>)?\s*\(/.test(src)) scores.rust += 7;
  if (/\blet\s+mut\b/.test(src)) scores.rust += 6;
  if (/\b(println!|eprintln!|format!|vec!|panic!)/.test(src)) scores.rust += 8;
  if (/\bimpl\b[\s\S]*\{|\bpub\s+(fn|struct|enum|mod)\b|\bOption<|\bResult<|&str\b|::new\(\)/.test(src)) {
    scores.rust += 6;
  }

  // Go
  if (/^package\s+\w+/m.test(src)) scores.go += 9;
  if (/\bfunc\s+(?:\([^)]+\)\s*)?[a-zA-Z_]\w*\s*\(/.test(src)) scores.go += 7;
  if (/\bfmt\.(Println|Printf|Sprintf|Scan)\b/.test(src) || /:=\s*/.test(src)) scores.go += 6;
  if (/\bgo\s+func\b|\bchan\s+\w+|\bdefer\s+/.test(src)) scores.go += 5;

  // Java
  if (/\bpublic\s+static\s+void\s+main\s*\(/.test(src)) scores.java += 12;
  if (/\bSystem\.out\.(println|print|printf)\b/.test(src)) scores.java += 9;
  if (/\b(public|private|protected)\s+(class|interface|enum)\s+\w+/.test(src) && !/\bconst\b|\blet\b/.test(src)) {
    scores.java += 5;
  }
  if (/\bArrayList<|\bHashMap<|@Override\b/.test(src)) scores.java += 5;

  // Python
  if (/(^|\n)\s*(async\s+)?def\s+[a-zA-Z_]\w*\s*\([^)]*\)\s*(?:->\s*[^:]+)?\s*:/.test(src)) scores.python += 9;
  if (/(^|\n)\s*from\s+[\w.]+\s+import\s+/.test(src)) scores.python += 8;
  if (/(^|\n)\s*import\s+(numpy|pandas|torch|tensorflow|math|os|sys|re|json|collections|itertools|heapq|typing)\b/.test(src)) {
    scores.python += 8;
  }
  if (/\belif\b/.test(src)) scores.python += 6;
  if (/\bself\.\w+/.test(src)) scores.python += 5;
  if (/\bprint\s*\(/.test(src) && !/;\s*$/m.test(src)) scores.python += 4;
  if (/\b(True|False|None)\b/.test(src)) scores.python += 3;
  if (/\brange\s*\(|\blen\s*\(|\benumerate\s*\(|\blambda\s+[^:]+:/.test(src) && !/[{}]/.test(src)) scores.python += 4;
  if (/(^|\n)\s*(if|while|for|class)\b[^;{}\n]+:\s*(#.*)?$/m.test(src) && !/;/.test(src)) scores.python += 4;

  // TypeScript & JavaScript
  const hasTsTypes =
    /:\s*(string|number|boolean|any|unknown|never|void|Record<|Array<)\b/.test(src) ||
    /\binterface\s+[A-Z]\w*\s*\{/.test(src) ||
    /\btype\s+[A-Z]\w*\s*=/.test(src);
  if (hasTsTypes) scores.typescript += 8;

  if (/\b(const|let|var)\s+[a-zA-Z_$][\w$]*\s*=/.test(src)) {
    scores.javascript += 5;
    if (hasTsTypes) scores.typescript += 4;
  }
  if (/\bfunction\s*[a-zA-Z_$]?[\w$]*\s*\(/.test(src) || /=>\s*[\{(]/.test(src)) {
    scores.javascript += 5;
    if (hasTsTypes) scores.typescript += 4;
  }
  if (/\bconsole\.(log|error|warn|info)\s*\(/.test(src) || /\b(document|window)\.\w+/.test(src)) {
    scores.javascript += 7;
  }
  if (/\b(async\s+function|await\s+|export\s+(default|const|function|interface|type)|import\s+.*\s+from\s+['"])/.test(src)) {
    scores.javascript += 5;
    if (hasTsTypes) scores.typescript += 5;
  }
  if (/===|!==/.test(src)) {
    scores.javascript += 4;
  }

  // C++ vs C distinction
  const hasCppHeaders = /#include\s*<(iostream|vector|string|algorithm|map|set|unordered_map|unordered_set|queue|stack|deque|memory|utility|bits\/stdc\+\+\.h|cmath|sstream|fstream)>/.test(src);
  const hasCHeaders = /#include\s*<(stdio\.h|stdlib\.h|string\.h|math\.h|ctype\.h|stdint\.h|stdbool\.h|limits\.h|time\.h|assert\.h|unistd\.h|pthread\.h)>/.test(src);

  if (hasCppHeaders) scores.cpp += 12;
  if (hasCHeaders) scores.c += 12;

  if (/\bstd::/.test(src) || /\busing\s+namespace\s+std\b/.test(src)) scores.cpp += 12;
  if (/\b(cout|cin|cerr)\s*(<<|>>)/.test(src) || /\bendl\b/.test(src)) scores.cpp += 10;
  if (/\b(vector|unordered_map|unordered_set|priority_queue|pair|string)\s*</.test(src)) scores.cpp += 8;
  if (/\btemplate\s*<|\bnullptr\b|\bnamespace\s+\w+|\bpublic:\s*|\bprivate:\s*/.test(src)) scores.cpp += 7;

  // C standard idioms & snippets (including loop/algo snippets without headers!)
  if (/\b(printf|scanf|fprintf|fscanf|sprintf|snprintf|fgets|puts|putchar|getchar)\s*\(/.test(src)) scores.c += 8;
  if (/\b(malloc|calloc|realloc|free)\s*\(/.test(src)) scores.c += 7;
  if (/\bsizeof\s*\(/.test(src)) scores.c += 4;
  if (/\bstruct\s+[a-zA-Z_]\w*\s*\{/.test(src)) scores.c += 5;
  if (/\btypedef\s+(struct|enum|union|unsigned|signed|int|long|char|void)\b/.test(src)) scores.c += 6;
  if (/\bint\s+main\s*\(\s*(void|int\s+\w+\s*,\s*char\s*\*+)?\s*\)/.test(src)) scores.c += 6;
  if (/\bNULL\b/.test(src)) scores.c += 3;

  // Typed variable declarations & C-style loops:
  // e.g. `int i = 1, k = 1; while (k <= n) { i++; k += i; }`
  const hasCTypedVarDecl =
    /\b(int|long|short|char|float|double|unsigned|signed|size_t|bool)\s+[a-zA-Z_]\w*(?:\s*\[[^\]]*\])?(?:\s*=\s*[^;,\n]+)?(?:\s*,\s*\*?\s*[a-zA-Z_]\w*(?:\s*=\s*[^;,\n]+)?)*\s*;/.test(src);
  if (hasCTypedVarDecl && !/\b(System\.out|public\s+class|cout|std::)\b/.test(src)) {
    scores.c += 7;
    scores.cpp += 2; // C is preferred over C++ unless C++ markers exist
  }
  if (/\bfor\s*\(\s*(int|size_t|long)\s+\w+\s*=/.test(src) && !/\b(cout|std::|System\.out)\b/.test(src)) {
    scores.c += 5;
  }
  if (/\b(while|for|if)\s*\([^)]+\)\s*\{/.test(src) && /[;]/.test(src) && !/\b(const|let|var|function|fn|func|cout|std::|System\.out)\b/.test(src)) {
    scores.c += 4;
  }
  if (/(\+\+|--)/.test(src) && /[;]/.test(src) && !/\b(const|let|var|function|=>|console\.|System\.out|cout|std::)\b/.test(src)) {
    scores.c += 3;
  }

  // Bash / Shell commands
  if (/(^|\n)\s*(echo|cd|ls|mkdir|rm|cp|mv|cat|grep|sed|awk|chmod|export|sudo|apt-get|npm|npx|yarn|pip|pip3|python3?|gcc|g\+\+|curl|wget|git|docker)\s+/.test(src)) {
    if (!/[;{}]$/.test(src) || /\|\s*(grep|awk|sed|head|tail|sort|wc)/.test(src)) {
      scores.bash += 7;
    }
  }

  // Select top scoring language
  let bestLang = 'text';
  let bestScore = 0;

  for (const [lang, score] of Object.entries(scores)) {
    if (score > bestScore) {
      bestScore = score;
      bestLang = lang;
    }
  }

  if (bestScore >= 3) {
    return bestLang;
  }

  // Fallback heuristics for single-line / short code snippets
  if (/^#include\s*<(iostream|vector|string|algorithm|map|set)\b/m.test(src) || /\bstd::/.test(src)) return 'cpp';
  if (/^#include\b/m.test(src) || /\b(printf|scanf)\s*\(/.test(src) || /\bint\s+main\s*\(/.test(src)) return 'c';
  if (/\bdef\s+\w+\s*\(/.test(src) || /\bprint\s*\([^)]*\)\s*$/.test(src) || /^import\s+\w+\s*$/m.test(src)) return 'python';
  if (/\bconsole\.(log|warn|error)\s*\(/.test(src) || /\b(const|let|var)\s+\w+\s*=/.test(src) || /=>/.test(src)) return 'javascript';
  if (/\bfn\s+\w+\s*\(/.test(src) || /\bprintln!\s*\(/.test(src)) return 'rust';
  if (/\bfunc\s+\w+\s*\(/.test(src) || /\bfmt\.\w+\s*\(/.test(src)) return 'go';
  if (/^\s*(SELECT|INSERT|UPDATE|DELETE|CREATE)\b/i.test(src)) return 'sql';
  if (/^\s*<[a-zA-Z][a-zA-Z0-9-]*[\s>]/.test(src)) return 'html';
  if (/;\s*$/m.test(src) && /[{}]/.test(src)) return 'c';

  return 'text';
}

/**
 * Maps any detected/normalized language string onto the supported standalone CodeBlock CodeLanguage union.
 */
export function mapLanguageToBlockCodeLanguage(lang: string): CodeLanguage {
  const norm = normalizeExplicitLanguage(lang) || (lang || '').toLowerCase().trim();
  if (
    !norm ||
    norm === 'text' ||
    norm === 'plaintext' ||
    norm === 'plain' ||
    norm === 'txt' ||
    norm === 'code' ||
    norm === 'none' ||
    norm === 'auto' ||
    norm === 'unknown'
  ) {
    return 'text';
  }
  if (
    norm === 'c' ||
    norm === 'cpp' ||
    norm === 'python' ||
    norm === 'javascript' ||
    norm === 'rust' ||
    norm === 'go' ||
    norm === 'cuda' ||
    norm === 'verilog'
  ) {
    return norm;
  }
  if (norm === 'typescript') return 'javascript';
  if (norm === 'bash' || norm === 'shell') return 'c';
  return 'python';
}

export function isPlainTextContent(code: string, explicitLang?: string): boolean {
  const rawTag = (explicitLang || '').trim().toLowerCase().replace(/^language-/, '');
  if (rawTag === 'text' || rawTag === 'plaintext' || rawTag === 'plain' || rawTag === 'txt') {
    return true;
  }
  const normalizedExplicit = normalizeExplicitLanguage(explicitLang);
  if (normalizedExplicit) {
    return false;
  }
  return detectCodeLanguage(code) === 'text';
}

export function getCodeFileExtension(lang: string): string {
  const norm = (lang || '').toLowerCase().trim();
  return FILE_EXT_MAP[norm] || 'txt';
}

export function getCodeDisplayLabel(lang: string): string {
  const norm = (lang || '').toLowerCase().trim();
  if (!norm || norm === 'text' || norm === 'plaintext' || norm === 'plain' || norm === 'txt' || norm === 'code') {
    return 'Plain text';
  }
  return norm;
}

export function isLanguageRunnable(lang: string): boolean {
  const norm = (lang || '').toLowerCase().trim();
  return [
    'c',
    'cpp',
    'c++',
    'python',
    'py',
    'javascript',
    'js',
    'typescript',
    'ts',
    'rust',
    'go',
    'cuda',
    'verilog',
    'bash',
    'sh',
    'shell',
  ].includes(norm);
}

// Keyword sets per language group for crisp, accurate syntax highlighting
const C_FAMILY_KEYWORDS = new Set([
  'auto', 'break', 'case', 'char', 'const', 'continue', 'default', 'do', 'double',
  'else', 'enum', 'extern', 'float', 'for', 'goto', 'if', 'inline', 'int', 'long',
  'register', 'restrict', 'return', 'short', 'signed', 'sizeof', 'static', 'struct',
  'switch', 'typedef', 'union', 'unsigned', 'void', 'volatile', 'while', 'bool',
  'true', 'false', 'NULL', 'nullptr', 'class', 'public', 'private', 'protected',
  'virtual', 'override', 'template', 'typename', 'namespace', 'using', 'new', 'delete',
  'this', 'try', 'catch', 'throw', 'size_t', 'uint8_t', 'uint16_t', 'uint32_t',
  'uint64_t', 'int32_t', 'int64_t', '__global__', '__device__', '__host__', '__shared__',
]);

const PYTHON_KEYWORDS = new Set([
  'False', 'None', 'True', 'and', 'as', 'assert', 'async', 'await', 'break', 'class',
  'continue', 'def', 'del', 'elif', 'else', 'except', 'finally', 'for', 'from',
  'global', 'if', 'import', 'in', 'is', 'lambda', 'nonlocal', 'not', 'or', 'pass',
  'raise', 'return', 'try', 'while', 'with', 'yield', 'self', 'cls',
]);

const JS_TS_KEYWORDS = new Set([
  'async', 'await', 'break', 'case', 'catch', 'class', 'const', 'continue', 'debugger',
  'default', 'delete', 'do', 'else', 'enum', 'export', 'extends', 'false', 'finally',
  'for', 'from', 'function', 'if', 'implements', 'import', 'in', 'instanceof', 'interface',
  'let', 'new', 'null', 'of', 'package', 'private', 'protected', 'public', 'return',
  'static', 'super', 'switch', 'this', 'throw', 'true', 'try', 'type', 'typeof',
  'undefined', 'var', 'void', 'while', 'with', 'yield', 'string', 'number', 'boolean',
]);

const RUST_KEYWORDS = new Set([
  'as', 'async', 'await', 'break', 'const', 'continue', 'crate', 'dyn', 'else', 'enum',
  'extern', 'false', 'fn', 'for', 'if', 'impl', 'in', 'let', 'loop', 'match', 'mod',
  'move', 'mut', 'pub', 'ref', 'return', 'self', 'Self', 'static', 'struct', 'super',
  'trait', 'true', 'type', 'unsafe', 'use', 'where', 'while', 'i32', 'i64', 'u32', 'u64',
  'usize', 'f32', 'f64', 'bool', 'str', 'String', 'Vec', 'Option', 'Result', 'Some', 'None', 'Ok', 'Err',
]);

const GO_KEYWORDS = new Set([
  'break', 'case', 'chan', 'const', 'continue', 'default', 'defer', 'else', 'fallthrough',
  'for', 'func', 'go', 'goto', 'if', 'import', 'interface', 'map', 'package', 'range',
  'return', 'select', 'struct', 'switch', 'type', 'var', 'int', 'int64', 'float64',
  'string', 'bool', 'byte', 'rune', 'error', 'true', 'false', 'nil',
]);

const SQL_KEYWORDS = new Set([
  'SELECT', 'FROM', 'WHERE', 'INSERT', 'INTO', 'VALUES', 'UPDATE', 'SET', 'DELETE',
  'CREATE', 'TABLE', 'ALTER', 'DROP', 'JOIN', 'INNER', 'LEFT', 'RIGHT', 'OUTER', 'ON',
  'GROUP', 'BY', 'ORDER', 'ASC', 'DESC', 'HAVING', 'LIMIT', 'OFFSET', 'AS', 'AND', 'OR',
  'NOT', 'NULL', 'IS', 'IN', 'LIKE', 'BETWEEN', 'DISTINCT', 'COUNT', 'SUM', 'AVG', 'MIN', 'MAX',
  'PRIMARY', 'KEY', 'FOREIGN', 'REFERENCES', 'INT', 'VARCHAR', 'TEXT', 'BOOLEAN', 'TIMESTAMP',
]);

const BASH_KEYWORDS = new Set([
  'if', 'then', 'else', 'elif', 'fi', 'case', 'esac', 'for', 'select', 'while', 'until',
  'do', 'done', 'in', 'function', 'time', 'export', 'local', 'readonly', 'return', 'exit',
  'echo', 'printf', 'cd', 'ls', 'mkdir', 'rm', 'cp', 'mv', 'grep', 'sed', 'awk', 'cat',
]);

const VERILOG_KEYWORDS = new Set([
  'module', 'endmodule', 'input', 'output', 'inout', 'wire', 'reg', 'logic', 'integer',
  'parameter', 'localparam', 'always', 'always_ff', 'always_comb', 'initial', 'begin',
  'end', 'if', 'else', 'case', 'endcase', 'default', 'for', 'assign', 'posedge', 'negedge',
]);

function getKeywordSet(lang: string): Set<string> {
  const norm = lang.toLowerCase();
  if (norm === 'python') return PYTHON_KEYWORDS;
  if (norm === 'javascript' || norm === 'typescript') return JS_TS_KEYWORDS;
  if (norm === 'rust') return RUST_KEYWORDS;
  if (norm === 'go') return GO_KEYWORDS;
  if (norm === 'sql') return SQL_KEYWORDS;
  if (norm === 'bash' || norm === 'shell') return BASH_KEYWORDS;
  if (norm === 'verilog') return VERILOG_KEYWORDS;
  return C_FAMILY_KEYWORDS;
}

/**
 * Tokenizes source code line-by-line into syntax-highlighted spans with colors matching
 * modern dark IDE cards (violet-indigo keywords, magenta numbers, mint strings, muted comments).
 */
export function highlightCodeTokens(code: string, language: string): CodeToken[][] {
  const normLang = (language || 'text').toLowerCase().trim();
  const lines = code.replace(/\n$/, '').split(/\r?\n/);

  if (!normLang || normLang === 'text' || normLang === 'plaintext' || normLang === 'plain' || normLang === 'txt') {
    return lines.map((line) => (line ? [{ text: line, className: 'text-inherit' }] : []));
  }

  const keywords = getKeywordSet(normLang);
  const hashComments = normLang === 'python' || normLang === 'bash' || normLang === 'yaml';
  const sqlComments = normLang === 'sql';
  const isSql = normLang === 'sql';

  let inBlockComment = false;

  return lines.map((line) => {
    const tokens: CodeToken[] = [];
    let i = 0;
    const n = line.length;

    const pushToken = (text: string, className: string) => {
      if (!text) return;
      const last = tokens[tokens.length - 1];
      if (last && last.className === className) {
        last.text += text;
      } else {
        tokens.push({ text, className });
      }
    };

    while (i < n) {
      // Continue multi-line /* ... */ comment
      if (inBlockComment) {
        const endIdx = line.indexOf('*/', i);
        if (endIdx === -1) {
          pushToken(line.slice(i), 'text-zinc-500 italic');
          i = n;
        } else {
          pushToken(line.slice(i, endIdx + 2), 'text-zinc-500 italic');
          i = endIdx + 2;
          inBlockComment = false;
        }
        continue;
      }

      const ch = line[i];
      const next = i + 1 < n ? line[i + 1] : '';

      // Whitespace
      if (/\s/.test(ch)) {
        let j = i + 1;
        while (j < n && /\s/.test(line[j])) j++;
        pushToken(line.slice(i, j), 'text-[#e5e7eb]');
        i = j;
        continue;
      }

      // Line comments (//, # for Python/Bash, -- for SQL)
      if (
        (ch === '/' && next === '/' && !hashComments) ||
        (hashComments && ch === '#') ||
        (sqlComments && ch === '-' && next === '-')
      ) {
        pushToken(line.slice(i), 'text-zinc-500 italic');
        break;
      }

      // Block comment /* ... */
      if (ch === '/' && next === '*') {
        const endIdx = line.indexOf('*/', i + 2);
        if (endIdx === -1) {
          pushToken(line.slice(i), 'text-zinc-500 italic');
          inBlockComment = true;
          break;
        } else {
          pushToken(line.slice(i, endIdx + 2), 'text-zinc-500 italic');
          i = endIdx + 2;
          continue;
        }
      }

      // Preprocessor directives in C/C++/CUDA (#include, #define, etc.)
      if (ch === '#' && !hashComments && (normLang === 'c' || normLang === 'cpp' || normLang === 'cuda' || normLang === 'csharp')) {
        let j = i + 1;
        while (j < n && /[a-zA-Z_]/.test(line[j])) j++;
        pushToken(line.slice(i, j), 'text-[#948bff]');
        i = j;
        continue;
      }

      // String & character literals ("...", '...', `...`)
      if (ch === '"' || ch === "'" || ch === '`') {
        const quote = ch;
        let j = i + 1;
        while (j < n) {
          if (line[j] === '\\' && j + 1 < n) {
            j += 2;
            continue;
          }
          if (line[j] === quote) {
            j++;
            break;
          }
          j++;
        }
        pushToken(line.slice(i, j), 'text-[#7ee787]');
        i = j;
        continue;
      }

      // Number literals (hex, binary, float, int)
      if (/[0-9]/.test(ch)) {
        let j = i + 1;
        if (ch === '0' && (next === 'x' || next === 'X' || next === 'b' || next === 'B')) {
          j = i + 2;
          while (j < n && /[0-9a-fA-F_]/.test(line[j])) j++;
        } else {
          while (j < n && /[0-9._eE+-]/.test(line[j])) {
            if ((line[j] === '+' || line[j] === '-') && line[j - 1] !== 'e' && line[j - 1] !== 'E') break;
            j++;
          }
          if (j < n && /[uUlLfF]/.test(line[j])) {
            while (j < n && /[uUlLfF]/.test(line[j])) j++;
          }
        }
        pushToken(line.slice(i, j), 'text-[#ff61c6]');
        i = j;
        continue;
      }

      // Identifiers & keywords
      if (/[a-zA-Z_$]/.test(ch)) {
        let j = i + 1;
        while (j < n && /[a-zA-Z0-9_$]/.test(line[j])) j++;
        const word = line.slice(i, j);
        const checkWord = isSql ? word.toUpperCase() : word;

        if (keywords.has(checkWord)) {
          pushToken(word, 'text-[#948bff]');
        } else {
          // Check if followed by '(' -> subtle function color
          let k = j;
          while (k < n && line[k] === ' ') k++;
          if (k < n && line[k] === '(') {
            pushToken(word, 'text-[#79c0ff]');
          } else {
            pushToken(word, 'text-[#e5e7eb]');
          }
        }
        i = j;
        continue;
      }

      // Operators and punctuation
      pushToken(ch, 'text-[#e5e7eb]');
      i++;
    }

    return tokens;
  });
}
