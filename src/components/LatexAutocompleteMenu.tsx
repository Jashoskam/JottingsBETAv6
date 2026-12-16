import React, { useEffect, useState } from 'react';
import { Sigma, ChevronRight, Check, Code } from 'lucide-react';
import { KatexRenderer } from './KatexRenderer';

export interface LatexSuggestion {
  label: string;
  command: string;
  description: string;
  isDisplay?: boolean;
}

export const COMMON_LATEX_SUGGESTIONS: LatexSuggestion[] = [
  // Basic Operators & Fraction
  { label: 'Fraction', command: '\\frac{a}{b}', description: 'Numerator and denominator fraction' },
  { label: 'Square Root', command: '\\sqrt{x}', description: 'Radical square root' },
  { label: 'N-th Root', command: '\\sqrt[n]{x}', description: 'Radical with index' },
  { label: 'Subscript', command: 'x_{i}', description: 'Subscript index' },
  { label: 'Superscript / Power', command: 'x^{n}', description: 'Exponent power' },

  // Calculus & Analysis
  { label: 'Definite Integral', command: '\\int_{a}^{b} x \\, dx', description: 'Integral with upper/lower bounds', isDisplay: true },
  { label: 'Indefinite Integral', command: '\\int f(x) \\, dx', description: 'Standard integral' },
  { label: 'Double Integral', command: '\\iint_{D} f(x,y) \\, dxdy', description: '2D Surface integral', isDisplay: true },
  { label: 'Triple Integral', command: '\\iiint_{V} f(x,y,z) \\, dV', description: '3D Volume integral', isDisplay: true },
  { label: 'Contour Integral', command: '\\oint_{C} \\mathbf{F} \\cdot d\\mathbf{r}', description: 'Closed line integral', isDisplay: true },
  { label: 'Summation', command: '\\sum_{i=1}^{n} i', description: 'Sigma sum operator', isDisplay: true },
  { label: 'Product', command: '\\prod_{i=1}^{n} x_i', description: 'Capital pi product operator', isDisplay: true },
  { label: 'Limit', command: '\\lim_{x \\to \\infty} f(x)', description: 'Limit as x approaches infinity', isDisplay: true },
  { label: 'Derivative', command: '\\frac{dy}{dx}', description: 'Ordinary derivative' },
  { label: 'Partial Derivative', command: '\\frac{\\partial f}{\\partial x}', description: 'Partial derivative fraction' },
  { label: 'Binomial Coefficient', command: '\\binom{n}{k}', description: 'Combinatorics n choose k' },
  
  // Linear Algebra & Matrices
  { label: '2x2 Parenthesis Matrix', command: '\\begin{pmatrix} a & b \\\\ c & d \\end{pmatrix}', description: 'Matrix with curved brackets', isDisplay: true },
  { label: '2x2 Square Bracket Matrix', command: '\\begin{bmatrix} a & b \\\\ c & d \\end{bmatrix}', description: 'Matrix with square brackets', isDisplay: true },
  { label: 'Determinant Matrix', command: '\\begin{vmatrix} a & b \\\\ c & d \\end{vmatrix}', description: 'Matrix with vertical bars', isDisplay: true },
  { label: 'Piecewise Cases', command: 'f(x) = \\begin{cases} x & x \\ge 0 \\\\ -x & x < 0 \\end{cases}', description: 'Piecewise function definition', isDisplay: true },
  { label: 'Aligned Equations', command: '\\begin{aligned} a &= b + c \\\\ &= d + e \\end{aligned}', description: 'Multi-line equation block', isDisplay: true },

  // Vectors & Accents
  { label: 'Vector Arrow', command: '\\vec{v}', description: 'Vector arrow over letter' },
  { label: 'Hat Unit Vector', command: '\\hat{u}', description: 'Unit vector hat' },
  { label: 'Bold Vector', command: '\\mathbf{v}', description: 'Bold math vector' },
  { label: 'Dot Derivative', command: '\\dot{x}', description: 'First time derivative' },
  { label: 'Double Dot', command: '\\ddot{x}', description: 'Second time derivative' },
  { label: 'Bar Overline', command: '\\bar{x}', description: 'Mean / conjugate bar' },

  // Greek Letters (Lower & Upper)
  { label: 'Alpha', command: '\\alpha', description: 'Greek letter alpha' },
  { label: 'Beta', command: '\\beta', description: 'Greek letter beta' },
  { label: 'Gamma', command: '\\gamma', description: 'Greek letter gamma' },
  { label: 'Delta', command: '\\delta', description: 'Greek letter delta' },
  { label: 'Epsilon', command: '\\epsilon', description: 'Greek letter epsilon' },
  { label: 'Theta', command: '\\theta', description: 'Greek letter theta' },
  { label: 'Lambda', command: '\\lambda', description: 'Greek letter lambda' },
  { label: 'Mu', command: '\\mu', description: 'Greek letter mu' },
  { label: 'Pi Constant', command: '\\pi', description: 'Greek constant pi' },
  { label: 'Sigma', command: '\\sigma', description: 'Greek letter sigma' },
  { label: 'Phi', command: '\\phi', description: 'Greek letter phi' },
  { label: 'Psi', command: '\\psi', description: 'Greek letter psi' },
  { label: 'Omega', command: '\\omega', description: 'Greek letter omega' },
  { label: 'Capital Delta', command: '\\Delta', description: 'Capital Greek Delta' },
  { label: 'Capital Omega', command: '\\Omega', description: 'Capital Greek Omega' },
  { label: 'Capital Sigma', command: '\\Sigma', description: 'Capital Greek Sigma' },

  // Logic, Relations & Sets
  { label: 'Plus-Minus', command: '\\pm', description: 'Plus or minus symbol' },
  { label: 'Multiply Cross', command: '\\times', description: 'Cartesian product or multiplication' },
  { label: 'Dot Multiply', command: '\\cdot', description: 'Dot product operator' },
  { label: 'Divide', command: '\\div', description: 'Division operator' },
  { label: 'Approximately Equal', command: '\\approx', description: 'Approximate sign' },
  { label: 'Not Equal', command: '\\neq', description: 'Inequality sign' },
  { label: 'Less or Equal', command: '\\le', description: 'Less than or equal' },
  { label: 'Greater or Equal', command: '\\ge', description: 'Greater than or equal' },
  { label: 'Infinity', command: '\\infty', description: 'Infinity symbol' },
  { label: 'Element Of', command: '\\in', description: 'Set membership' },
  { label: 'Not Element Of', command: '\\notin', description: 'Set non-membership' },
  { label: 'Subset', command: '\\subset', description: 'Strict subset' },
  { label: 'Union', command: '\\cup', description: 'Set union' },
  { label: 'Intersection', command: '\\cap', description: 'Set intersection' },
  { label: 'Implies Arrow', command: '\\implies', description: 'Logical implication' },
  { label: 'If and Only If', command: '\\iff', description: 'Logical equivalence' },
  { label: 'For All', command: '\\forall', description: 'Universal quantifier' },
  { label: 'There Exists', command: '\\exists', description: 'Existential quantifier' },
  
  // Special Number Sets & Physics
  { label: 'Real Numbers R', command: '\\mathbb{R}', description: 'Set of real numbers' },
  { label: 'Complex Numbers C', command: '\\mathbb{C}', description: 'Set of complex numbers' },
  { label: 'Nabla / Del Operator', command: '\\nabla', description: 'Gradient vector operator' },
  { label: 'Partial Symbol', command: '\\partial', description: 'Partial differential symbol' },
  { label: 'Reduced Planck Constant', command: '\\hbar', description: 'Quantum h-bar constant' },
];

interface LatexAutocompleteMenuProps {
  isOpen: boolean;
  searchQuery: string;
  position?: { top: number; left: number };
  onSelect: (command: string, isDisplay?: boolean) => void;
  onClose: () => void;
}

export const LatexAutocompleteMenu: React.FC<LatexAutocompleteMenuProps> = ({
  isOpen,
  searchQuery,
  position,
  onSelect,
  onClose,
}) => {
  const [selectedIndex, setSelectedIndex] = useState(0);

  const cleanQuery = searchQuery.replace(/^\$+/, '').toLowerCase();

  const filtered = COMMON_LATEX_SUGGESTIONS.filter(
    (item) =>
      item.label.toLowerCase().includes(cleanQuery) ||
      item.command.toLowerCase().includes(cleanQuery) ||
      item.description.toLowerCase().includes(cleanQuery)
  );

  useEffect(() => {
    setSelectedIndex(0);
  }, [searchQuery]);

  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSelectedIndex((prev) => (filtered.length > 0 ? (prev + 1) % filtered.length : 0));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSelectedIndex((prev) => (filtered.length > 0 ? (prev - 1 + filtered.length) % filtered.length : 0));
      } else if (e.key === 'Enter' || e.key === 'Tab') {
        if (filtered.length > 0 && filtered[selectedIndex]) {
          e.preventDefault();
          const item = filtered[selectedIndex];
          onSelect(item.command, item.isDisplay);
        }
      } else if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, filtered, selectedIndex, onSelect, onClose]);

  if (!isOpen || filtered.length === 0) return null;

  return (
    <div
      className="fixed z-[350] bg-[#0e1018]/96 border border-[#7C78F3]/45 text-white rounded-xl shadow-2xl p-1.5 w-72 max-h-64 overflow-y-auto backdrop-blur-xl animate-in fade-in zoom-in-95 duration-150 select-none"
      style={{
        top: position ? `${position.top}px` : '50%',
        left: position ? `${position.left}px` : '50%',
      }}
      onClick={(e) => e.stopPropagation()}
    >
      <div className="px-2 py-1 mb-1 border-b border-white/[0.08] flex items-center justify-between text-[10px] font-bold text-[#AFA9FF] uppercase tracking-wider">
        <span className="flex items-center gap-1">
          <Sigma className="w-3 h-3 text-[#7C78F3]" />
          <span>LaTeX Commands</span>
        </span>
        <span className="text-neutral-500 font-mono text-[9px]">↑↓ • ↵</span>
      </div>

      <div className="space-y-1">
        {filtered.map((item, idx) => {
          const isSelected = idx === selectedIndex;
          return (
            <div
              key={item.label + idx}
              onClick={() => onSelect(item.command, item.isDisplay)}
              onMouseEnter={() => setSelectedIndex(idx)}
              className={`p-1.5 rounded-lg cursor-pointer transition-all flex items-center justify-between border ${
                isSelected
                  ? 'bg-[#5855E5]/20 border-[#7C78F3]/60 text-indigo-100'
                  : 'bg-[#090a10]/70 border-white/[0.05] hover:bg-white/[0.07] text-neutral-300'
              }`}
            >
              <div className="flex flex-col min-w-0 pr-2">
                <span className="text-xs font-bold truncate flex items-center gap-1.5">
                  <span>{item.label}</span>
                  <span className="text-[10px] font-mono text-neutral-500">{item.command}</span>
                </span>
                <span className="text-[10px] text-neutral-400 truncate">{item.description}</span>
              </div>

              <div className="shrink-0 bg-black/60 px-2 py-1 rounded-lg border border-neutral-800 max-w-[80px] overflow-hidden flex items-center justify-center">
                <KatexRenderer math={item.command} displayMode={false} />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
