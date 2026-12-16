import React, { useState } from 'react';
import {
  X,
  Search,
  Sigma,
  Copy,
  Check,
  Plus,
  BookOpen,
  Sparkles,
  ChevronRight,
  Layers,
  Wrench,
  AlertTriangle,
  AlertCircle,
  Zap,
  Loader2,
} from 'lucide-react';
import { KatexRenderer } from './KatexRenderer';
import { validateAndRepairLatex, fetchAiLatexFix } from '../utils/latexRepair';

interface SymbolItem {
  id: string;
  name: string;
  latex: string;
  category: 'algebra' | 'calculus' | 'greek' | 'operators' | 'physics' | 'environments';
  isDisplay?: boolean;
}

const QUICK_REF_SYMBOLS: SymbolItem[] = [
  // Algebra & Basic
  { id: 'frac', name: 'Fraction', latex: '\\frac{a}{b}', category: 'algebra' },
  { id: 'sqrt', name: 'Square Root', latex: '\\sqrt{x}', category: 'algebra' },
  { id: 'nroot', name: 'N-th Root', latex: '\\sqrt[n]{x}', category: 'algebra' },
  { id: 'power', name: 'Power / Exponent', latex: 'x^{n}', category: 'algebra' },
  { id: 'subscript', name: 'Subscript', latex: 'x_{i}', category: 'algebra' },
  { id: 'binom', name: 'Binomial Coefficient', latex: '\\binom{n}{k}', category: 'algebra' },
  { id: 'abs', name: 'Absolute Value', latex: '|x|', category: 'algebra' },
  { id: 'log', name: 'Logarithm', latex: '\\log_{b}(x)', category: 'algebra' },

  // Calculus & Analysis
  { id: 'int', name: 'Single Integral', latex: '\\int_{a}^{b} x \\, dx', category: 'calculus', isDisplay: true },
  { id: 'iint', name: 'Double Integral', latex: '\\iint_{D} f(x,y) \\, dxdy', category: 'calculus', isDisplay: true },
  { id: 'sum', name: 'Summation', latex: '\\sum_{i=1}^{n} i^2', category: 'calculus', isDisplay: true },
  { id: 'prod', name: 'Product', latex: '\\prod_{i=1}^{n} x_i', category: 'calculus', isDisplay: true },
  { id: 'lim', name: 'Limit', latex: '\\lim_{x \\to \\infty} f(x)', category: 'calculus', isDisplay: true },
  { id: 'deriv', name: 'Derivative', latex: '\\frac{d y}{d x}', category: 'calculus' },
  { id: 'pderiv', name: 'Partial Derivative', latex: '\\frac{\\partial f}{\\partial x}', category: 'calculus' },

  // Greek Letters
  { id: 'alpha', name: 'Alpha', latex: '\\alpha', category: 'greek' },
  { id: 'beta', name: 'Beta', latex: '\\beta', category: 'greek' },
  { id: 'gamma', name: 'Gamma', latex: '\\gamma', category: 'greek' },
  { id: 'delta', name: 'Delta', latex: '\\delta', category: 'greek' },
  { id: 'theta', name: 'Theta', latex: '\\theta', category: 'greek' },
  { id: 'lambda', name: 'Lambda', latex: '\\lambda', category: 'greek' },
  { id: 'mu', name: 'Mu', latex: '\\mu', category: 'greek' },
  { id: 'pi', name: 'Pi', latex: '\\pi', category: 'greek' },
  { id: 'sigma', name: 'Sigma', latex: '\\sigma', category: 'greek' },
  { id: 'phi', name: 'Phi', latex: '\\phi', category: 'greek' },
  { id: 'omega', name: 'Omega', latex: '\\omega', category: 'greek' },
  { id: 'CapDelta', name: 'Capital Delta', latex: '\\Delta', category: 'greek' },
  { id: 'CapOmega', name: 'Capital Omega', latex: '\\Omega', category: 'greek' },
  { id: 'CapSigma', name: 'Capital Sigma', latex: '\\Sigma', category: 'greek' },

  // Operators & Relations
  { id: 'pm', name: 'Plus-Minus', latex: '\\pm', category: 'operators' },
  { id: 'times', name: 'Multiply', latex: '\\times', category: 'operators' },
  { id: 'cdot', name: 'Dot Product', latex: '\\cdot', category: 'operators' },
  { id: 'div', name: 'Divide', latex: '\\div', category: 'operators' },
  { id: 'le', name: 'Less or Equal', latex: '\\le', category: 'operators' },
  { id: 'ge', name: 'Greater or Equal', latex: '\\ge', category: 'operators' },
  { id: 'neq', name: 'Not Equal', latex: '\\neq', category: 'operators' },
  { id: 'approx', name: 'Approximately', latex: '\\approx', category: 'operators' },
  { id: 'in', name: 'Element of', latex: '\\in', category: 'operators' },
  { id: 'infty', name: 'Infinity', latex: '\\infty', category: 'operators' },
  { id: 'to', name: 'Arrow Right', latex: '\\to', category: 'operators' },
  { id: 'implies', name: 'Implies', latex: '\\implies', category: 'operators' },

  // Physics & Constants
  { id: 'emc2', name: 'Mass-Energy Equivalence', latex: 'E = m c^2', category: 'physics', isDisplay: true },
  { id: 'schrodinger', name: 'Schrödinger Equation', latex: 'i \\hbar \\frac{\\partial}{\\partial t}\\Psi = \\hat{H}\\Psi', category: 'physics', isDisplay: true },
  { id: 'hbar', name: 'Reduced Planck Constant', latex: '\\hbar', category: 'physics' },
  { id: 'nabla', name: 'Del / Nabla Vector', latex: '\\nabla', category: 'physics' },
  { id: 'vec', name: 'Vector Notation', latex: '\\vec{v}', category: 'physics' },
  { id: 'dot', name: 'Time Derivative', latex: '\\dot{x}', category: 'physics' },
  { id: 'ddot', name: 'Second Time Derivative', latex: '\\ddot{x}', category: 'physics' },

  // Math Environments
  { id: 'pmatrix', name: '2x2 Parenthesis Matrix', latex: '\\begin{pmatrix} a & b \\\\ c & d \\end{pmatrix}', category: 'environments', isDisplay: true },
  { id: 'bmatrix', name: '2x2 Bracket Matrix', latex: '\\begin{bmatrix} 1 & 0 \\\\ 0 & 1 \\end{bmatrix}', category: 'environments', isDisplay: true },
  { id: 'cases', name: 'Piecewise Cases', latex: 'f(x) = \\begin{cases} x & x \\ge 0 \\\\ -x & x < 0 \\end{cases}', category: 'environments', isDisplay: true },
  { id: 'aligned', name: 'Aligned Multi-line', latex: '\\begin{aligned} a &= b + c \\\\ &= d + e \\end{aligned}', category: 'environments', isDisplay: true },
];

const CATEGORIES = [
  { id: 'all', label: 'All Symbols' },
  { id: 'fixer', label: 'Fix & Repair' },
  { id: 'algebra', label: 'Algebra' },
  { id: 'calculus', label: 'Calculus' },
  { id: 'greek', label: 'Greek' },
  { id: 'operators', label: 'Operators' },
  { id: 'physics', label: 'Physics' },
  { id: 'environments', label: 'Environments' },
];

interface LatexQuickReferenceSidebarProps {
  isOpen: boolean;
  onClose: () => void;
  onInsertLatex: (latexCode: string) => void;
}

export const LatexQuickReferenceSidebar: React.FC<LatexQuickReferenceSidebarProps> = ({
  isOpen,
  onClose,
  onInsertLatex,
}) => {
  const [activeCategory, setActiveCategory] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Fixer tab state
  const [testMath, setTestMath] = useState('\\frac{a}{b');
  const [isAiFixing, setIsAiFixing] = useState(false);
  const [fixerMsg, setFixerMsg] = useState<string | null>(null);

  if (!isOpen) return null;

  const testValidation = validateAndRepairLatex(testMath, true);

  const handleApplyFixerFix = () => {
    if (testValidation.recommendedFix) {
      setTestMath(testValidation.recommendedFix);
      setFixerMsg('Applied recommended fix!');
      setTimeout(() => setFixerMsg(null), 3000);
    }
  };

  const handleAiFixer = async () => {
    if (!testValidation.error) return;
    setIsAiFixing(true);
    try {
      const res = await fetchAiLatexFix(testMath, testValidation.error, true);
      if (res.recommendedFix) {
        setTestMath(res.recommendedFix);
        setFixerMsg(`AI Repair: ${res.explanation}`);
        setTimeout(() => setFixerMsg(null), 4000);
      }
    } catch (e) {
      setFixerMsg('AI repair unavailable. Applied rule-based fix.');
      if (testValidation.recommendedFix) {
        setTestMath(testValidation.recommendedFix);
      }
    } finally {
      setIsAiFixing(false);
    }
  };

  const filteredSymbols = QUICK_REF_SYMBOLS.filter((item) => {
    const matchesCat = activeCategory === 'all' || item.category === activeCategory;
    const matchesQuery =
      searchQuery.trim() === '' ||
      item.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      item.latex.toLowerCase().includes(searchQuery.toLowerCase());
    return matchesCat && matchesQuery;
  });

  const handleSelectSymbol = (item: SymbolItem) => {
    onInsertLatex(item.latex);
    setCopiedId(item.id);
    setTimeout(() => setCopiedId(null), 1800);
  };

  return (
    <div className="fixed inset-y-0 right-0 z-50 w-80 md:w-96 bg-[#16171b] border-l border-neutral-800 shadow-2xl flex flex-col animate-in slide-in-from-right duration-200 text-white select-none">
      {/* HEADER */}
      <div className="p-4 border-b border-neutral-800 flex items-center justify-between bg-neutral-900/50 backdrop-blur-md">
        <div className="flex items-center gap-2 text-[#AFA9FF] font-bold">
          <BookOpen className="w-4 h-4 text-[#7C78F3]" />
          <span className="text-sm tracking-tight">LaTeX Quick Reference</span>
        </div>
        <button
          onClick={onClose}
          className="p-1.5 text-neutral-400 hover:text-white hover:bg-neutral-800 rounded-xl cursor-pointer transition-colors"
          title="Close Sidebar"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* SEARCH BAR */}
      <div className="p-3 border-b border-neutral-800 bg-neutral-950/40">
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-neutral-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search equations, e.g. integral, matrix, alpha..."
            className="w-full bg-black/80 border border-neutral-800 rounded-xl pl-9 pr-3 py-1.5 text-xs text-neutral-200 focus:outline-none focus:border-[#7C78F3] font-sans"
          />
          {searchQuery && (
            <button
              onClick={() => setSearchQuery('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-neutral-500 hover:text-white"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>

      {/* CATEGORIES HORIZONTAL PILLS */}
      <div className="px-3 py-2 border-b border-neutral-800/80 flex items-center gap-1.5 overflow-x-auto no-scrollbar scrollbar-none">
        {CATEGORIES.map((cat) => (
          <button
            key={cat.id}
            onClick={() => setActiveCategory(cat.id)}
            className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold whitespace-nowrap cursor-pointer border transition-all ${
              activeCategory === cat.id
                ? 'bg-[#5855E5]/25 text-[#AFA9FF] border-[#7C78F3]/60 font-bold'
                : 'bg-neutral-900 border-neutral-800 text-neutral-400 hover:text-neutral-200 hover:bg-neutral-800'
            }`}
          >
            {cat.label}
          </button>
        ))}
      </div>

      {/* SYMBOL TILES LIST OR FIXER TOOL */}
      <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
        {activeCategory === 'fixer' ? (
          <div className="space-y-3 p-1">
            <div className="flex items-center gap-2 text-[#AFA9FF] text-xs font-bold border-b border-neutral-800 pb-2">
              <Wrench className="w-4 h-4 text-[#7C78F3]" />
              <span>LaTeX Notation Error Fixer & Diagnostics</span>
            </div>

            <p className="text-[11px] text-neutral-400 leading-relaxed">
              Paste or type any LaTeX expression below to check syntax errors, get recommended fixes, and test AI repair.
            </p>

            <div className="space-y-1.5">
              <label className="text-[10px] font-bold text-neutral-400 uppercase tracking-wider block">
                LaTeX Formula Code
              </label>
              <textarea
                rows={3}
                value={testMath}
                onChange={(e) => setTestMath(e.target.value)}
                placeholder="Paste broken LaTeX e.g. \frac{a}{b or \begin{matrix} 1 & 2"
                className={`w-full bg-black/90 rounded-xl p-2.5 text-xs font-mono text-indigo-200 focus:outline-none transition-all ${
                  testValidation.isValid
                    ? 'border border-neutral-800 focus:border-[#7C78F3]'
                    : 'border-2 border-rose-500 bg-rose-950/20 text-rose-200 focus:border-rose-400'
                }`}
              />
            </div>

            {fixerMsg && (
              <div className="p-2 bg-emerald-950/80 border border-emerald-800 rounded-xl text-emerald-200 text-xs flex items-center gap-1.5 animate-in fade-in">
                <Check className="w-3.5 h-3.5 text-emerald-400" />
                <span>{fixerMsg}</span>
              </div>
            )}

            {!testValidation.isValid ? (
              <div className="space-y-2.5 bg-rose-950/70 border border-rose-800/80 rounded-2xl p-3 text-xs">
                <div className="flex items-start gap-1.5 text-rose-300 font-mono text-[11px]">
                  <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                  <div>
                    <span className="font-bold text-rose-200 block">Syntax Error Detected:</span>
                    <span>{testValidation.error}</span>
                  </div>
                </div>

                {testValidation.recommendedFix && (
                  <div className="bg-neutral-900 border border-[#7C78F3]/45 rounded-xl p-2.5 space-y-2">
                    <div className="flex items-center justify-between text-[10px]">
                      <span className="text-[#AFA9FF] font-bold flex items-center gap-1">
                        <Wrench className="w-3.5 h-3.5 text-[#7C78F3]" /> Recommended Fix
                      </span>
                      {testValidation.fixExplanation && (
                        <span className="text-[9px] text-neutral-400 italic">
                          {testValidation.fixExplanation}
                        </span>
                      )}
                    </div>

                    <div className="p-2 bg-black rounded-lg border border-neutral-800 font-mono text-indigo-200 text-[11px] break-all">
                      {testValidation.recommendedFix}
                    </div>

                    <div className="p-2 bg-neutral-950 rounded-lg border border-neutral-800 flex items-center justify-center min-h-[40px]">
                      <KatexRenderer math={testValidation.recommendedFix} displayMode={true} />
                    </div>

                    <div className="flex items-center gap-1.5 pt-1">
                      <button
                        type="button"
                        onClick={handleApplyFixerFix}
                        className="flex-1 py-1.5 px-2 bg-active-gradient hover:brightness-110 text-white font-bold text-xs rounded-lg transition-all flex items-center justify-center gap-1 cursor-pointer"
                      >
                        <Zap className="w-3.5 h-3.5 fill-white" />
                        <span>Apply Fix</span>
                      </button>

                      <button
                        type="button"
                        onClick={handleAiFixer}
                        disabled={isAiFixing}
                        className="py-1.5 px-2 bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs rounded-lg transition-all flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50"
                      >
                        {isAiFixing ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Sparkles className="w-3.5 h-3.5" />
                        )}
                        <span>AI Fix</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-2 bg-emerald-950/40 border border-emerald-800/60 rounded-2xl p-3 text-xs text-emerald-200">
                <div className="flex items-center justify-between">
                  <span className="font-bold flex items-center gap-1 text-emerald-300">
                    <Check className="w-4 h-4 text-emerald-400" /> Syntax Valid!
                  </span>
                  <button
                    type="button"
                    onClick={() => onInsertLatex(testMath)}
                    className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-[11px] rounded-lg transition-colors flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Insert to Note</span>
                  </button>
                </div>

                <div className="p-3 bg-neutral-950 rounded-xl border border-neutral-800 flex items-center justify-center min-h-[50px] overflow-x-auto text-white">
                  <KatexRenderer math={testMath} displayMode={true} />
                </div>
              </div>
            )}
          </div>
        ) : filteredSymbols.length === 0 ? (
          <div className="p-8 text-center text-neutral-500 text-xs">
            No matching symbols or formulas found for "{searchQuery}".
          </div>
        ) : (
          filteredSymbols.map((item) => (
            <div
              key={item.id}
              onClick={() => handleSelectSymbol(item)}
              className="group relative bg-neutral-900/80 hover:bg-neutral-800/90 border border-neutral-800 hover:border-[#7C78F3]/50 rounded-2xl p-3 cursor-pointer transition-all duration-150 shadow-sm flex flex-col gap-2"
            >
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-neutral-300 group-hover:text-[#AFA9FF] transition-colors">
                  {item.name}
                </span>
                <span className="text-[10px] text-[#AFA9FF] font-bold bg-[#5855E5]/20 border border-[#7C78F3]/35 px-2 py-0.5 rounded-lg flex items-center gap-1 opacity-80 group-hover:opacity-100">
                  {copiedId === item.id ? (
                    <>
                      <Check className="w-3 h-3 text-emerald-400" />
                      <span className="text-emerald-300">Inserted!</span>
                    </>
                  ) : (
                    <>
                      <Plus className="w-3 h-3" />
                      <span>Insert</span>
                    </>
                  )}
                </span>
              </div>

              {/* Live Rendered KaTeX */}
              <div className="p-2.5 bg-black/80 rounded-xl border border-neutral-800/80 flex items-center justify-center overflow-x-auto min-h-[40px] text-neutral-100">
                <KatexRenderer math={item.latex} displayMode={item.isDisplay ?? false} />
              </div>

              {/* Code string preview */}
              <div className="text-[10px] font-mono text-neutral-500 truncate group-hover:text-neutral-400">
                {item.latex}
              </div>
            </div>
          ))
        )}
      </div>

      {/* FOOTER TIP */}
      <div className="p-3 border-t border-neutral-800 bg-neutral-950/80 text-[10px] text-neutral-400 flex items-center justify-between">
        <span className="flex items-center gap-1">
          <Sparkles className="w-3 h-3 text-[#7C78F3]" />
          <span>Click any formula to insert into document</span>
        </span>
      </div>
    </div>
  );
};
