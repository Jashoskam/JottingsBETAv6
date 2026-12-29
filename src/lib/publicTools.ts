export const tools = {
  markdown: ['Markdown editor', 'Write Markdown and preview tables, lists and equations.','# Lab notes\n\n**Result** · $V = IR$'],
  latex: ['LaTeX editor', 'Preview a mathematical expression as you type.','\\int_0^1 x^2\\,dx = \\frac{1}{3}'],
  cards: ['Flashcard maker', 'Enter one question | answer per line. Tap a card to flip it.','What is FIFO? | First in, first out\nWhat is LIFO? | Last in, first out'],
  map: ['Mind map maker', 'Write a central idea followed by one branch per line.','Data structures\nArrays\nTrees\nGraphs'],
  equation: ['Quadratic solver', 'Enter a, b, c for ax² + bx + c = 0 to find real roots.','1, -5, 6'],
  graph: ['Graphing calculator', 'Enter a, b, c to plot y = ax² + bx + c from −5 to 5.','1, 0, -4'],
  circuit: ['Series circuit calculator', 'Enter voltage in volts, then resistor values in ohms, separated by commas.','9, 100, 200'],
  python: ['Python playground', 'Run a short Python snippet on the configured remote worker. Never include secrets.','print(sum(range(11)))'],
} as const;
export type Tool = keyof typeof tools;
export function toolFor(path: string): Tool | undefined {
  const slug = /^\/tools\/([a-z]+)\/?$/.exec(path)?.[1];
  return slug && Object.hasOwn(tools, slug) ? slug as Tool : undefined;
}
export function calculate(kind: string, source: string) {
  const values = source.split(',').map(v => v.trim() ? Number(v) : NaN);
  if (values.some(n => !Number.isFinite(n) || Math.abs(n)>1e9)) return 'Use comma-separated numbers up to 10⁹ in magnitude.';
  const [a,b,c] = values;
  const fmt = (n:number) => Number(n.toPrecision(9));
  if (kind === 'circuit') {
    const resistors = values.slice(1);
    if (!resistors.length || resistors.some(r => r <= 0)) return 'Add at least one positive resistance.';
    const total = resistors.reduce((x,y)=>x+y);
    return `R = ${fmt(total)} Ω · I = ${fmt(a/total)} A · P = ${fmt(a*a/total)} W`;
  }
  if (values.length !== 3) return 'Enter exactly three coefficients.';
  if (kind === 'graph') return Array.from({length:201},(_,i)=>{
    const x = i/20-5;
    return {x,y:a*x*x+b*x+c};
  });
  if (!a) return b ? `x = ${fmt(-c/b)}` : c ? 'No solution' : 'All real numbers';
  const d = b*b-4*a*c;
  if (d < 0) return 'No real roots';
  if (!d) return `x = ${fmt(-b/(2*a))}`;
  const q = -0.5*(b+(b<0?-1:1)*Math.sqrt(d));
  return `x = ${fmt(q/a)} or ${fmt(c/q)}`;
}
