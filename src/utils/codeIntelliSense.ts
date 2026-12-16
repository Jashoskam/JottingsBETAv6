export type IntelliSenseItemKind = 'function' | 'snippet' | 'keyword' | 'variable' | 'type';

export interface CodeFunctionSymbol {
  name: string;
  signature: string;
  params: string[];
  returnType?: string;
  line: number;
  blockId: string;
  language: string;
  kind: 'function' | 'struct' | 'class' | 'variable';
  documentation?: string;
}

export interface LanguageBuiltinItem {
  label: string;
  kind: IntelliSenseItemKind;
  signature: string;
  insertText: string;
  params?: string[];
  documentation: string;
  ghostSuffix?: string;
}

// Shared reactive registry of all functions/symbols across code blocks in the active workspace/note
const workspaceSymbolsByBlock = new Map<string, CodeFunctionSymbol[]>();

export function extractSymbolsFromCode(
  code: string,
  language: string,
  blockId = 'current'
): CodeFunctionSymbol[] {
  const symbols: CodeFunctionSymbol[] = [];
  const seen = new Set<string>();
  const lines = (code || '').split(/\r?\n/);
  const normLang = (language || 'c').toLowerCase();

  const addSymbol = (sym: CodeFunctionSymbol) => {
    const key = `${sym.kind}:${sym.name}:${sym.line}`;
    if (seen.has(key)) return;
    seen.add(key);
    symbols.push(sym);
  };

  lines.forEach((line, idx) => {
    const lineNum = idx + 1;
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('//') || trimmed.startsWith('#') || trimmed.startsWith('/*')) {
      // Allow #define macros in C/C++
      if (normLang === 'c' || normLang === 'cpp') {
        const macroMatch = trimmed.match(/^#define\s+([a-zA-Z_]\w*)(?:\(([^)]*)\))?/);
        if (macroMatch) {
          const name = macroMatch[1];
          const params = macroMatch[2]
            ? macroMatch[2].split(',').map((p) => p.trim()).filter(Boolean)
            : [];
          addSymbol({
            name,
            signature: macroMatch[2] !== undefined ? `#define ${name}(${macroMatch[2]})` : `#define ${name}`,
            params,
            line: lineNum,
            blockId,
            language: normLang,
            kind: macroMatch[2] !== undefined ? 'function' : 'variable',
            documentation: `Macro defined on line ${lineNum}`,
          });
        }
      }
      return;
    }

    // 1. Python functions & classes
    if (normLang === 'python') {
      const pyFn = trimmed.match(/^(?:async\s+)?def\s+([a-zA-Z_]\w*)\s*\(([^)]*)\)(?:\s*->\s*([^:]+))?\s*:/);
      if (pyFn) {
        const params = pyFn[2].split(',').map((p) => p.trim()).filter((p) => p && p !== 'self' && p !== 'cls');
        addSymbol({
          name: pyFn[1],
          signature: `def ${pyFn[1]}(${pyFn[2]})${pyFn[3] ? ` -> ${pyFn[3].trim()}` : ''}`,
          params,
          returnType: pyFn[3]?.trim(),
          line: lineNum,
          blockId,
          language: normLang,
          kind: 'function',
          documentation: `Python function defined on line ${lineNum}`,
        });
        return;
      }
      const pyClass = trimmed.match(/^class\s+([a-zA-Z_]\w*)(?:\(([^)]*)\))?\s*:/);
      if (pyClass) {
        addSymbol({
          name: pyClass[1],
          signature: `class ${pyClass[1]}(${pyClass[2] || ''})`,
          params: [],
          line: lineNum,
          blockId,
          language: normLang,
          kind: 'class',
          documentation: `Python class defined on line ${lineNum}`,
        });
        return;
      }
    }

    // 2. JavaScript / TypeScript functions & arrow functions
    if (normLang === 'javascript' || normLang === 'typescript') {
      const jsFn = trimmed.match(/^(?:export\s+)?(?:async\s+)?function\s+([a-zA-Z_$][\w$]*)\s*\(([^)]*)\)/);
      if (jsFn) {
        const params = jsFn[2].split(',').map((p) => p.trim()).filter(Boolean);
        addSymbol({
          name: jsFn[1],
          signature: `function ${jsFn[1]}(${jsFn[2]})`,
          params,
          line: lineNum,
          blockId,
          language: normLang,
          kind: 'function',
          documentation: `Function defined on line ${lineNum}`,
        });
        return;
      }
      const arrowFn = trimmed.match(
        /^(?:export\s+)?(?:const|let|var)\s+([a-zA-Z_$][\w$]*)\s*(?::[^=]+)?=\s*(?:async\s+)?\(([^)]*)\)\s*(?::\s*[^=]+)?=>/
      );
      if (arrowFn) {
        const params = arrowFn[2].split(',').map((p) => p.trim()).filter(Boolean);
        addSymbol({
          name: arrowFn[1],
          signature: `const ${arrowFn[1]} = (${arrowFn[2]}) => ...`,
          params,
          line: lineNum,
          blockId,
          language: normLang,
          kind: 'function',
          documentation: `Arrow function defined on line ${lineNum}`,
        });
        return;
      }
    }

    // 3. Rust functions
    if (normLang === 'rust') {
      const rsFn = trimmed.match(/^(?:pub\s+)?(?:async\s+)?fn\s+([a-zA-Z_]\w*)\s*(?:<[^>]+>)?\s*\(([^)]*)\)(?:\s*->\s*([^{]+))?/);
      if (rsFn) {
        const params = rsFn[2].split(',').map((p) => p.trim()).filter(Boolean);
        addSymbol({
          name: rsFn[1],
          signature: `fn ${rsFn[1]}(${rsFn[2]})${rsFn[3] ? ` -> ${rsFn[3].trim()}` : ''}`,
          params,
          returnType: rsFn[3]?.trim(),
          line: lineNum,
          blockId,
          language: normLang,
          kind: 'function',
          documentation: `Rust function defined on line ${lineNum}`,
        });
        return;
      }
    }

    // 4. Go functions
    if (normLang === 'go') {
      const goFn = trimmed.match(/^func\s+(?:\([^)]+\)\s*)?([a-zA-Z_]\w*)\s*\(([^)]*)\)(?:\s*([^{]+))?/);
      if (goFn) {
        const params = goFn[2].split(',').map((p) => p.trim()).filter(Boolean);
        addSymbol({
          name: goFn[1],
          signature: `func ${goFn[1]}(${goFn[2]})${goFn[3] ? ` ${goFn[3].trim()}` : ''}`,
          params,
          returnType: goFn[3]?.trim(),
          line: lineNum,
          blockId,
          language: normLang,
          kind: 'function',
          documentation: `Go function defined on line ${lineNum}`,
        });
        return;
      }
    }

    // 5. C / C++ functions & structs (exclude control flow keywords)
    if (normLang === 'c' || normLang === 'cpp' || normLang === 'cuda' || normLang === 'java') {
      const cFn = trimmed.match(
        /^(?:static\s+|inline\s+|extern\s+|virtual\s+|public\s+|private\s+|protected\s+)*([a-zA-Z_][\w:<>*&\s]+?)\s+([a-zA-Z_]\w*)\s*\(([^)]*)\)\s*(?:const)?\s*\{?/
      );
      if (
        cFn &&
        !['if', 'for', 'while', 'switch', 'else', 'return', 'sizeof'].includes(cFn[2]) &&
        !trimmed.endsWith(';')
      ) {
        const params = cFn[3].split(',').map((p) => p.trim()).filter((p) => p && p !== 'void');
        addSymbol({
          name: cFn[2],
          signature: `${cFn[1].trim()} ${cFn[2]}(${cFn[3]})`,
          params,
          returnType: cFn[1].trim(),
          line: lineNum,
          blockId,
          language: normLang,
          kind: 'function',
          documentation: `Defined on line ${lineNum}`,
        });
        return;
      }

      const structMatch = trimmed.match(/^(?:typedef\s+)?(?:struct|class)\s+([a-zA-Z_]\w*)/);
      if (structMatch) {
        addSymbol({
          name: structMatch[1],
          signature: `struct ${structMatch[1]}`,
          params: [],
          line: lineNum,
          blockId,
          language: normLang,
          kind: 'struct',
          documentation: `Struct / class defined on line ${lineNum}`,
        });
      }
    }
  });

  return symbols;
}

export function registerWorkspaceCodeSymbols(blockId: string, code: string, language: string): CodeFunctionSymbol[] {
  const extracted = extractSymbolsFromCode(code, language, blockId);
  workspaceSymbolsByBlock.set(blockId, extracted);
  return extracted;
}

export function unregisterWorkspaceCodeSymbols(blockId: string): void {
  workspaceSymbolsByBlock.delete(blockId);
}

export function getAllRegisteredCodeSymbols(): CodeFunctionSymbol[] {
  const all: CodeFunctionSymbol[] = [];
  for (const list of workspaceSymbolsByBlock.values()) {
    all.push(...list);
  }
  return all;
}

export const LANGUAGE_BUILTINS_CATALOG: Record<string, LanguageBuiltinItem[]> = {
  c: [
    {
      label: 'main',
      kind: 'snippet',
      signature: 'int main(void)',
      insertText: 'int main(void) {\n\t${1:printf("Hello\\n");}\n\treturn 0;\n}',
      documentation: 'Standard C program entry point',
      ghostSuffix: 'int main(void) {\n\treturn 0;\n}',
    },
    {
      label: 'fn',
      kind: 'snippet',
      signature: 'returnType name(params) { ... }',
      insertText: '${1:int} ${2:myFunction}(${3:int a, int b}) {\n\t${4:return 0;}\n}',
      documentation: 'Write a new C function with return type and parameters',
    },
    {
      label: 'printf',
      kind: 'function',
      signature: 'int printf(const char *format, ...)',
      params: ['const char *format', '...args'],
      insertText: 'printf("${1:%s\\n}"${2:, value});',
      documentation: 'Prints formatted output to standard output (stdout)',
      ghostSuffix: 'printf("Hello\\n");',
    },
    {
      label: 'scanf',
      kind: 'function',
      signature: 'int scanf(const char *format, ...)',
      params: ['const char *format', '...pointers'],
      insertText: 'scanf("${1:%d}", &${2:var});',
      documentation: 'Reads formatted input from standard input (stdin)',
    },
    {
      label: 'fprintf',
      kind: 'function',
      signature: 'int fprintf(FILE *stream, const char *format, ...)',
      params: ['FILE *stream', 'const char *format', '...args'],
      insertText: 'fprintf(${1:stderr}, "${2:Error: %s\\n}", ${3:msg});',
      documentation: 'Writes formatted text to a FILE stream (e.g. stderr)',
    },
    {
      label: 'fgets',
      kind: 'function',
      signature: 'char *fgets(char *str, int n, FILE *stream)',
      params: ['char *str', 'int n', 'FILE *stream'],
      insertText: 'fgets(${1:buffer}, sizeof(${1:buffer}), ${2:stdin});',
      documentation: 'Safely reads a line from a stream into a character buffer',
    },
    {
      label: 'malloc',
      kind: 'function',
      signature: 'void *malloc(size_t size)',
      params: ['size_t size'],
      insertText: '(${1:int} *)malloc(${2:n} * sizeof(${1:int}))',
      documentation: 'Allocates uninitialized heap memory (stdlib.h)',
    },
    {
      label: 'calloc',
      kind: 'function',
      signature: 'void *calloc(size_t num, size_t size)',
      params: ['size_t num', 'size_t size'],
      insertText: '(${1:int} *)calloc(${2:n}, sizeof(${1:int}))',
      documentation: 'Allocates zero-initialized heap memory (stdlib.h)',
    },
    {
      label: 'free',
      kind: 'function',
      signature: 'void free(void *ptr)',
      params: ['void *ptr'],
      insertText: 'free(${1:ptr});',
      documentation: 'Frees previously allocated heap memory',
    },
    {
      label: 'sizeof',
      kind: 'keyword',
      signature: 'size_t sizeof(type_or_expr)',
      params: ['type_or_expr'],
      insertText: 'sizeof(${1:int})',
      documentation: 'Returns byte size of a type or expression at compile time',
    },
    {
      label: 'strlen',
      kind: 'function',
      signature: 'size_t strlen(const char *str)',
      params: ['const char *str'],
      insertText: 'strlen(${1:str})',
      documentation: 'Returns length of a null-terminated string (string.h)',
    },
    {
      label: 'strcmp',
      kind: 'function',
      signature: 'int strcmp(const char *s1, const char *s2)',
      params: ['const char *s1', 'const char *s2'],
      insertText: 'strcmp(${1:s1}, ${2:s2})',
      documentation: 'Compares two C strings lexicographically',
    },
    {
      label: 'memcpy',
      kind: 'function',
      signature: 'void *memcpy(void *dest, const void *src, size_t n)',
      params: ['void *dest', 'const void *src', 'size_t n'],
      insertText: 'memcpy(${1:dest}, ${2:src}, ${3:size});',
      documentation: 'Copies n bytes from src to dest memory area',
    },
    {
      label: 'qsort',
      kind: 'function',
      signature: 'void qsort(void *base, size_t nitems, size_t size, int (*compar)(const void *, const void *))',
      params: ['void *base', 'size_t nitems', 'size_t size', 'comparator'],
      insertText: 'qsort(${1:arr}, ${2:n}, sizeof(${3:int}), ${4:cmp});',
      documentation: 'Sorts an array in place using standard library quicksort',
    },
    {
      label: 'for',
      kind: 'snippet',
      signature: 'for (int i = 0; i < n; i++)',
      insertText: 'for (int ${1:i} = 0; ${1:i} < ${2:n}; ${1:i}++) {\n\t${3}\n}',
      documentation: 'Indexed C for-loop',
    },
    {
      label: 'while',
      kind: 'snippet',
      signature: 'while (condition)',
      insertText: 'while (${1:condition}) {\n\t${2}\n}',
      documentation: 'C while loop',
    },
    {
      label: 'struct',
      kind: 'snippet',
      signature: 'typedef struct Name { ... } Name;',
      insertText: 'typedef struct {\n\t${1:int value;}\n} ${2:Node};',
      documentation: 'Define a typed C struct',
    },
    {
      label: '#include',
      kind: 'snippet',
      signature: '#include <stdio.h>',
      insertText: '#include <${1:stdio.h}>',
      documentation: 'Include standard C header',
    },
  ],
  cpp: [
    {
      label: 'main',
      kind: 'snippet',
      signature: 'int main()',
      insertText: 'int main() {\n\t${1:std::cout << "Hello" << std::endl;}\n\treturn 0;\n}',
      documentation: 'Standard C++ entry point',
    },
    {
      label: 'fn',
      kind: 'snippet',
      signature: 'auto name(params) { ... }',
      insertText: '${1:int} ${2:solve}(${3:int n}) {\n\t${4:return n;}\n}',
      documentation: 'Create a C++ helper function',
    },
    {
      label: 'cout',
      kind: 'function',
      signature: 'std::cout << value << std::endl',
      insertText: 'std::cout << ${1:value} << std::endl;',
      documentation: 'Stream output to stdout with newline',
    },
    {
      label: 'vector',
      kind: 'type',
      signature: 'std::vector<T> name',
      insertText: 'std::vector<${1:int}> ${2:nums};',
      documentation: 'Dynamic contiguous array container (<vector>)',
    },
    {
      label: 'sort',
      kind: 'function',
      signature: 'std::sort(begin, end)',
      params: ['RandomIt first', 'RandomIt last'],
      insertText: 'std::sort(${1:v}.begin(), ${1:v}.end());',
      documentation: 'Sorts range in ascending order (<algorithm>)',
    },
    {
      label: 'for',
      kind: 'snippet',
      signature: 'for (const auto &item : container)',
      insertText: 'for (const auto &${1:item} : ${2:container}) {\n\t${3}\n}',
      documentation: 'Range-based C++ for-loop',
    },
  ],
  python: [
    {
      label: 'def',
      kind: 'snippet',
      signature: 'def function_name(params):',
      insertText: 'def ${1:solve}(${2:items}):\n\t"""${3:Describe function behavior.}"""\n\t${4:return items}',
      documentation: 'Define a Python function with docstring',
    },
    {
      label: 'class',
      kind: 'snippet',
      signature: 'class ClassName:',
      insertText: 'class ${1:Solution}:\n\tdef __init__(self${2:, value=None}):\n\t\tself.${3:value} = ${3:value}',
      documentation: 'Define a Python class with __init__',
    },
    {
      label: 'print',
      kind: 'function',
      signature: 'print(*values, sep=" ", end="\\n")',
      params: ['*values', 'sep=" "', 'end="\\n"'],
      insertText: 'print(${1:value})',
      documentation: 'Prints objects to stdout',
    },
    {
      label: 'len',
      kind: 'function',
      signature: 'len(obj) -> int',
      params: ['obj'],
      insertText: 'len(${1:items})',
      documentation: 'Returns the number of items in a container',
    },
    {
      label: 'range',
      kind: 'function',
      signature: 'range(start, stop[, step])',
      params: ['start', 'stop', 'step=1'],
      insertText: 'range(${1:0}, ${2:n})',
      documentation: 'Generates an immutable sequence of integers',
    },
    {
      label: 'enumerate',
      kind: 'function',
      signature: 'enumerate(iterable, start=0)',
      params: ['iterable', 'start=0'],
      insertText: 'enumerate(${1:items})',
      documentation: 'Yields (index, value) pairs while iterating',
    },
    {
      label: 'zip',
      kind: 'function',
      signature: 'zip(*iterables)',
      params: ['*iterables'],
      insertText: 'zip(${1:a}, ${2:b})',
      documentation: 'Aggregates elements from multiple iterables',
    },
    {
      label: 'sorted',
      kind: 'function',
      signature: 'sorted(iterable, key=None, reverse=False)',
      params: ['iterable', 'key=None', 'reverse=False'],
      insertText: 'sorted(${1:items})',
      documentation: 'Returns a new sorted list from items in iterable',
    },
    {
      label: 'for',
      kind: 'snippet',
      signature: 'for item in items:',
      insertText: 'for ${1:item} in ${2:items}:\n\t${3:pass}',
      documentation: 'Python for-in loop',
    },
    {
      label: 'ifmain',
      kind: 'snippet',
      signature: 'if __name__ == "__main__":',
      insertText: 'if __name__ == "__main__":\n\t${1:main()}',
      documentation: 'Standard Python script entry guard',
    },
  ],
  javascript: [
    {
      label: 'function',
      kind: 'snippet',
      signature: 'function name(params) { ... }',
      insertText: 'function ${1:handleAction}(${2:input}) {\n\t${3:return input;}\n}',
      documentation: 'Declare a standard JavaScript function',
    },
    {
      label: 'arrow',
      kind: 'snippet',
      signature: 'const name = (params) => { ... }',
      insertText: 'const ${1:compute} = (${2:value}) => {\n\t${3:return value;}\n};',
      documentation: 'Create an arrow function expression',
    },
    {
      label: 'console.log',
      kind: 'function',
      signature: 'console.log(...data)',
      params: ['...data'],
      insertText: 'console.log(${1:value});',
      documentation: 'Logs diagnostic output to console',
    },
    {
      label: 'fetch',
      kind: 'function',
      signature: 'fetch(input, init?) -> Promise<Response>',
      params: ['input: RequestInfo', 'init?: RequestInit'],
      insertText: 'const res = await fetch("${1:/api/data}");\nconst data = await res.json();',
      documentation: 'Performs an asynchronous HTTP request',
    },
    {
      label: 'map',
      kind: 'function',
      signature: 'array.map((item, index) => result)',
      params: ['callbackFn'],
      insertText: 'map((${1:item}) => ${2:item})',
      documentation: 'Creates a new array populated with transformed elements',
    },
    {
      label: 'filter',
      kind: 'function',
      signature: 'array.filter((item) => boolean)',
      params: ['predicate'],
      insertText: 'filter((${1:item}) => ${2:Boolean(item)})',
      documentation: 'Returns elements matching the predicate',
    },
    {
      label: 'asyncfn',
      kind: 'snippet',
      signature: 'async function name(params) { ... }',
      insertText: 'async function ${1:loadData}(${2:id}) {\n\ttry {\n\t\t${3}\n\t} catch (err) {\n\t\tconsole.error(err);\n\t}\n}',
      documentation: 'Async function with try/catch error handling',
    },
  ],
  typescript: [],
  rust: [
    {
      label: 'fn',
      kind: 'snippet',
      signature: 'fn name(params) -> ReturnType',
      insertText: 'fn ${1:compute}(${2:x: i32}) -> ${3:i32} {\n\t${4:x}\n}',
      documentation: 'Declare a Rust function',
    },
    {
      label: 'main',
      kind: 'snippet',
      signature: 'fn main()',
      insertText: 'fn main() {\n\tprintln!("${1:Hello, Rust!}");\n}',
      documentation: 'Rust binary entry point',
    },
    {
      label: 'println!',
      kind: 'function',
      signature: 'println!(fmt, ...args)',
      params: ['fmt', '...args'],
      insertText: 'println!("${1:{}}", ${2:val});',
      documentation: 'Prints formatted output with trailing newline',
    },
  ],
  go: [
    {
      label: 'func',
      kind: 'snippet',
      signature: 'func name(params) returnType',
      insertText: 'func ${1:solve}(${2:n int}) ${3:int} {\n\t${4:return n}\n}',
      documentation: 'Declare a Go function',
    },
    {
      label: 'fmt.Println',
      kind: 'function',
      signature: 'fmt.Println(a ...any)',
      params: ['...any'],
      insertText: 'fmt.Println(${1:val})',
      documentation: 'Prints space-separated arguments with newline',
    },
  ],
  sql: [
    {
      label: 'SELECT',
      kind: 'snippet',
      signature: 'SELECT columns FROM table WHERE condition',
      insertText: 'SELECT ${1:*}\nFROM ${2:table_name}\nWHERE ${3:id = 1};',
      documentation: 'Query rows from a relational table',
    },
    {
      label: 'CREATE TABLE',
      kind: 'snippet',
      signature: 'CREATE TABLE name (...)',
      insertText: 'CREATE TABLE ${1:users} (\n\tid SERIAL PRIMARY KEY,\n\t${2:name TEXT NOT NULL}\n);',
      documentation: 'Define a new SQL table schema',
    },
  ],
  bash: [
    {
      label: 'function',
      kind: 'snippet',
      signature: 'name() { ... }',
      insertText: '${1:run_task}() {\n\techo "${2:Running...}"\n}',
      documentation: 'Define a shell function',
    },
    {
      label: 'echo',
      kind: 'function',
      signature: 'echo [args...]',
      params: ['...args'],
      insertText: 'echo "${1:message}"',
      documentation: 'Prints text to standard output',
    },
  ],
};

// Share JS builtins with TypeScript + add TS-specific items
LANGUAGE_BUILTINS_CATALOG.typescript = [
  ...LANGUAGE_BUILTINS_CATALOG.javascript,
  {
    label: 'interface',
    kind: 'snippet',
    signature: 'interface Name { ... }',
    insertText: 'interface ${1:Props} {\n\t${2:id}: ${3:string};\n}',
    documentation: 'Declare a TypeScript interface',
  },
];

export function getCatalogForLanguage(lang: string): LanguageBuiltinItem[] {
  const norm = (lang || 'c').toLowerCase();
  return LANGUAGE_BUILTINS_CATALOG[norm] || LANGUAGE_BUILTINS_CATALOG.c;
}

/**
 * Given the full source text and 1-based cursor line/column, checks if cursor is inside a function call
 * e.g. `printf("hello", ` -> { fnName: 'printf', paramIndex: 1 }.
 */
export function getActiveCallContext(
  code: string,
  lineNumber: number,
  column: number
): { fnName: string; paramIndex: number } | null {
  const lines = (code || '').split(/\r?\n/);
  const currentLine = lines[lineNumber - 1] || '';
  const beforeCursor = currentLine.slice(0, Math.max(0, column - 1));

  let depth = 0;
  let commaCount = 0;
  for (let i = beforeCursor.length - 1; i >= 0; i--) {
    const ch = beforeCursor[i];
    if (ch === ')') depth++;
    else if (ch === '(') {
      if (depth === 0) {
        const prefix = beforeCursor.slice(0, i);
        const match = prefix.match(/([a-zA-Z_$][\w$.!]*)\s*$/);
        if (match) {
          return { fnName: match[1], paramIndex: commaCount };
        }
        return null;
      }
      depth--;
    } else if (ch === ',' && depth === 0) {
      commaCount++;
    }
  }
  return null;
}

// Track which Monaco instance has already had providers registered to prevent duplicates
const registeredMonacoInstances = new WeakSet<any>();

export function registerMonacoIntelliSense(monaco: any): void {
  if (!monaco || registeredMonacoInstances.has(monaco)) return;
  registeredMonacoInstances.add(monaco);

  const monacoLanguages = [
    'c',
    'cpp',
    'python',
    'javascript',
    'typescript',
    'rust',
    'go',
    'sql',
    'shell',
    'html',
    'css',
  ];

  const toOurLang = (langId: string): string => {
    if (langId === 'shell') return 'bash';
    return langId;
  };

  for (const monacoLang of monacoLanguages) {
    const ourLang = toOurLang(monacoLang);

    // 1. Autocomplete & Function Suggestions Provider
    monaco.languages.registerCompletionItemProvider(monacoLang, {
      triggerCharacters: ['.', '(', '#', ':', '_'],
      provideCompletionItems: (model: any, position: any) => {
        const wordInfo = model.getWordUntilPosition(position);
        const range = {
          startLineNumber: position.lineNumber,
          endLineNumber: position.lineNumber,
          startColumn: wordInfo.startColumn,
          endColumn: wordInfo.endColumn,
        };

        const modelText = model.getValue();
        const localSymbols = extractSymbolsFromCode(modelText, ourLang, 'active');
        const appSymbols = getAllRegisteredCodeSymbols();
        const builtins = getCatalogForLanguage(ourLang);

        const suggestions: any[] = [];
        const seenLabels = new Set<string>();

        // Local & Workspace/App User-Defined Functions first
        const combinedSymbols = [...localSymbols, ...appSymbols];
        for (const sym of combinedSymbols) {
          if (seenLabels.has(`sym:${sym.name}`)) continue;
          seenLabels.add(`sym:${sym.name}`);

          const argSnippets =
            sym.params.length > 0
              ? sym.params
                  .map((p, idx) => `\${${idx + 1}:${p.split(/\s+/).pop()?.replace(/[=*&[\]]/g, '') || `arg${idx + 1}`}}`)
                  .join(', ')
              : '';

          suggestions.push({
            label: {
              label: sym.name,
              detail: sym.kind === 'function' ? `(${sym.params.join(', ')})` : '',
              description: sym.blockId === 'active' ? 'Local function' : 'App function',
            },
            kind:
              sym.kind === 'function'
                ? monaco.languages.CompletionItemKind.Function
                : sym.kind === 'class' || sym.kind === 'struct'
                ? monaco.languages.CompletionItemKind.Struct
                : monaco.languages.CompletionItemKind.Variable,
            insertText: sym.kind === 'function' ? `${sym.name}(${argSnippets})` : sym.name,
            insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
            detail: sym.signature,
            documentation: sym.documentation || sym.signature,
            sortText: sym.blockId === 'active' ? `0_${sym.name}` : `1_${sym.name}`,
            range,
          });
        }

        // Builtin language functions, snippets & function writers
        for (const item of builtins) {
          if (seenLabels.has(`builtin:${item.label}`)) continue;
          seenLabels.add(`builtin:${item.label}`);

          const kindMap: Record<IntelliSenseItemKind, any> = {
            function: monaco.languages.CompletionItemKind.Function,
            snippet: monaco.languages.CompletionItemKind.Snippet,
            keyword: monaco.languages.CompletionItemKind.Keyword,
            variable: monaco.languages.CompletionItemKind.Variable,
            type: monaco.languages.CompletionItemKind.Class,
          };

          suggestions.push({
            label: {
              label: item.label,
              detail: item.params ? `(${item.params.join(', ')})` : '',
              description: item.kind === 'snippet' ? 'Template' : ourLang.toUpperCase(),
            },
            kind: kindMap[item.kind] || monaco.languages.CompletionItemKind.Text,
            insertText: item.insertText,
            insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
            detail: item.signature,
            documentation: item.documentation,
            sortText: item.kind === 'snippet' ? `2_${item.label}` : `3_${item.label}`,
            range,
          });
        }

        return { suggestions };
      },
    });

    // 2. Signature Help (Parameter hints when typing `func(` or `,`)
    monaco.languages.registerSignatureHelpProvider(monacoLang, {
      signatureHelpTriggerCharacters: ['(', ','],
      provideSignatureHelp: (model: any, position: any) => {
        const ctx = getActiveCallContext(model.getValue(), position.lineNumber, position.column);
        if (!ctx) return null;

        const modelText = model.getValue();
        const allSyms = [
          ...extractSymbolsFromCode(modelText, ourLang, 'active'),
          ...getAllRegisteredCodeSymbols(),
        ];
        const matchingSym = allSyms.find((s) => s.name === ctx.fnName);
        const matchingBuiltin = getCatalogForLanguage(ourLang).find(
          (b) => b.label === ctx.fnName || b.label.endsWith(`.${ctx.fnName}`)
        );

        if (!matchingSym && !matchingBuiltin) return null;

        const signatureLabel = matchingSym ? matchingSym.signature : matchingBuiltin!.signature;
        const paramsList = matchingSym ? matchingSym.params : matchingBuiltin?.params || [];
        const docText = matchingSym ? matchingSym.documentation : matchingBuiltin?.documentation;

        return {
          value: {
            signatures: [
              {
                label: signatureLabel,
                documentation: docText,
                parameters: paramsList.map((p) => ({ label: p })),
              },
            ],
            activeSignature: 0,
            activeParameter: Math.min(ctx.paramIndex, Math.max(0, paramsList.length - 1)),
          },
          dispose: () => {},
        };
      },
    });

    // 3. Inline Ghost-Text Code Prediction (Tab to accept)
    if (monaco.languages.registerInlineCompletionsProvider) {
      monaco.languages.registerInlineCompletionsProvider(monacoLang, {
        provideInlineCompletions: (model: any, position: any) => {
          const lineText = model.getLineContent(position.lineNumber) || '';
          const before = lineText.slice(0, position.column - 1);
          const after = lineText.slice(position.column - 1).trim();
          if (after.length > 0) return { items: [] };

          const tokenMatch = before.match(/([a-zA-Z_#][\w.]*)$/);
          if (!tokenMatch || tokenMatch[1].length < 2) return { items: [] };
          const prefix = tokenMatch[1];

          const allSyms = [
            ...extractSymbolsFromCode(model.getValue(), ourLang, 'active'),
            ...getAllRegisteredCodeSymbols(),
          ];

          // Predict matching user/app function call first
          const symMatch = allSyms.find(
            (s) => s.name.toLowerCase().startsWith(prefix.toLowerCase()) && s.name !== prefix
          );
          if (symMatch) {
            const suffix =
              symMatch.kind === 'function'
                ? `${symMatch.name.slice(prefix.length)}(${symMatch.params
                    .map((p) => p.split(/\s+/).pop()?.replace(/[=*&[\]]/g, '') || 'arg')
                    .join(', ')})`
                : symMatch.name.slice(prefix.length);
            return {
              items: [
                {
                  insertText: prefix + suffix,
                  range: {
                    startLineNumber: position.lineNumber,
                    endLineNumber: position.lineNumber,
                    startColumn: position.column - prefix.length,
                    endColumn: position.column,
                  },
                },
              ],
            };
          }

          // Predict common builtin call/template
          const builtinMatch = getCatalogForLanguage(ourLang).find(
            (b) =>
              b.label.toLowerCase().startsWith(prefix.toLowerCase()) &&
              b.label !== prefix &&
              b.ghostSuffix
          );
          if (builtinMatch && builtinMatch.ghostSuffix) {
            return {
              items: [
                {
                  insertText: builtinMatch.ghostSuffix,
                  range: {
                    startLineNumber: position.lineNumber,
                    endLineNumber: position.lineNumber,
                    startColumn: position.column - prefix.length,
                    endColumn: position.column,
                  },
                },
              ],
            };
          }

          return { items: [] };
        },
        freeInlineCompletions: () => {},
      });
    }
  }
}
