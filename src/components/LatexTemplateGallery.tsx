import React, { useState } from 'react';
import {
  Grid,
  Calculator,
  Sigma,
  Atom,
  Binary,
  Layers,
  Search,
  Check,
  Plus,
  Sparkles,
  X,
  Code2,
} from 'lucide-react';
import { KatexRenderer } from './KatexRenderer';

export interface LatexTemplate {
  id: string;
  title: string;
  latex: string;
  category: 'symbols' | 'matrices' | 'integrals' | 'limits' | 'summations' | 'algebra' | 'physics';
  description: string;
  isDisplay?: boolean;
}

export const TEMPLATE_GALLERY_DATA: LatexTemplate[] = [
  // 1. SYMBOLS & GREEK LETTERS
  {
    id: 'sym-greek-alpha',
    title: 'Alpha (α) & Beta (β)',
    latex: '\\alpha + \\beta = \\theta',
    category: 'symbols',
    description: 'Greek letter symbols alpha, beta, theta',
    isDisplay: false,
  },
  {
    id: 'sym-greek-pi-e',
    title: 'Pi (π) & Infinity (∞)',
    latex: '\\pi \\approx 3.14159, \\quad \\infty',
    category: 'symbols',
    description: 'Mathematical constants pi and infinity',
    isDisplay: false,
  },
  {
    id: 'sym-operators',
    title: 'Relational Operators',
    latex: 'x \\le y \\quad \\text{and} \\quad a \\ge b \\quad a \\neq b \\quad x \\approx y',
    category: 'symbols',
    description: 'Inequality and relation operators: ≤, ≥, ≠, ≈',
    isDisplay: false,
  },
  {
    id: 'sym-set-theory',
    title: 'Set Theory Operators',
    latex: 'x \\in A \\quad A \\subset B \\quad A \\cap B \\quad A \\cup B',
    category: 'symbols',
    description: 'Set theory symbols: element of, subset, intersection, union',
    isDisplay: false,
  },
  {
    id: 'sym-arrows',
    title: 'Directional Arrows',
    latex: 'A \\rightarrow B \\quad X \\Rightarrow Y \\quad P \\Leftrightarrow Q',
    category: 'symbols',
    description: 'Right arrow, implication double arrow, equivalence arrow',
    isDisplay: false,
  },
  {
    id: 'sym-brackets',
    title: 'Auto-Resizing Brackets',
    latex: '\\left( \\frac{a}{b} \\right) \\quad \\left[ \\frac{x}{y} \\right] \\quad \\left\\{ \\frac{m}{n} \\right\\}',
    category: 'symbols',
    description: 'Parentheses, square brackets, and curly braces that scale to height',
    isDisplay: true,
  },

  // 2. MATRICES & LINEAR ALGEBRA
  {
    id: 'mat-2x2-parenthesis',
    title: '2x2 Matrix (Parentheses)',
    latex: '\\begin{pmatrix} a & b \\\\ c & d \\end{pmatrix}',
    category: 'matrices',
    description: 'Standard 2x2 matrix framed by rounded parentheses',
    isDisplay: true,
  },
  {
    id: 'mat-2x2-brackets',
    title: '2x2 Matrix (Square Brackets)',
    latex: '\\begin{bmatrix} a & b \\\\ c & d \\end{bmatrix}',
    category: 'matrices',
    description: 'Standard 2x2 matrix with square bracket delimiters',
    isDisplay: true,
  },
  {
    id: 'mat-3x3-identity',
    title: '3x3 Identity Matrix',
    latex: '\\begin{pmatrix} 1 & 0 & 0 \\\\ 0 & 1 & 0 \\\\ 0 & 0 & 1 \\end{pmatrix}',
    category: 'matrices',
    description: '3x3 Identity matrix with ones along main diagonal',
    isDisplay: true,
  },
  {
    id: 'mat-determinant',
    title: 'Determinant Matrix',
    latex: '\\det(A) = \\begin{vmatrix} a & b \\\\ c & d \\end{vmatrix} = ad - bc',
    category: 'matrices',
    description: 'Determinant computation with vertical bars',
    isDisplay: true,
  },
  {
    id: 'mat-vector-column',
    title: 'Column Vector',
    latex: '\\mathbf{v} = \\begin{pmatrix} x \\\\ y \\\\ z \\end{pmatrix}',
    category: 'matrices',
    description: '3D Column vector in matrix representation',
    isDisplay: true,
  },

  // 3. INTEGRALS
  {
    id: 'calc-definite-integral',
    title: 'Definite Integral',
    latex: '\\int_{a}^{b} f(x) \\, dx = F(b) - F(a)',
    category: 'integrals',
    description: 'Fundamental theorem of calculus definite integral',
    isDisplay: true,
  },
  {
    id: 'calc-indefinite-integral',
    title: 'Indefinite Integral',
    latex: '\\int x^n \\, dx = \\frac{x^{n+1}}{n+1} + C',
    category: 'integrals',
    description: 'Standard antiderivative power rule integral',
    isDisplay: true,
  },
  {
    id: 'calc-double-integral',
    title: 'Double Surface Integral',
    latex: '\\iint_{D} f(x,y) \\, dxdy',
    category: 'integrals',
    description: 'Double integral over 2D domain D',
    isDisplay: true,
  },
  {
    id: 'calc-triple-integral',
    title: 'Triple Volume Integral',
    latex: '\\iiint_{V} f(x,y,z) \\, dV',
    category: 'integrals',
    description: 'Triple integral over 3D volume V',
    isDisplay: true,
  },
  {
    id: 'calc-contour-integral',
    title: 'Contour Closed Integral',
    latex: '\\oint_{C} \\mathbf{F} \\cdot d\\mathbf{r} = 0',
    category: 'integrals',
    description: 'Closed path contour line integral',
    isDisplay: true,
  },

  // 4. LIMITS
  {
    id: 'calc-limit',
    title: 'Limit at Infinity',
    latex: '\\lim_{x \\to \\infty} \\left(1 + \\frac{1}{n}\\right)^n = e',
    category: 'limits',
    description: 'Limit definition of Euler number e',
    isDisplay: true,
  },
  {
    id: 'calc-limit-zero',
    title: 'Trigonometric Limit',
    latex: '\\lim_{x \\to 0} \\frac{\\sin x}{x} = 1',
    category: 'limits',
    description: 'Fundamental trigonometric limit quotient',
    isDisplay: true,
  },
  {
    id: 'calc-partial-derivative',
    title: 'Partial Derivative Difference Quotient Limit',
    latex: '\\frac{\\partial f}{\\partial x} = \\lim_{h \\to 0} \\frac{f(x+h, y) - f(x,y)}{h}',
    category: 'limits',
    description: 'Partial derivative limit definition',
    isDisplay: true,
  },

  // 5. SUMMATIONS & SERIES
  {
    id: 'sum-finite',
    title: 'Finite Summation',
    latex: '\\sum_{i=1}^{n} i^2 = \\frac{n(n+1)(2n+1)}{6}',
    category: 'summations',
    description: 'Sum of first n square numbers',
    isDisplay: true,
  },
  {
    id: 'sum-geometric',
    title: 'Infinite Geometric Series',
    latex: '\\sum_{k=0}^{\\infty} a r^k = \\frac{a}{1-r}, \\quad |r| < 1',
    category: 'summations',
    description: 'Geometric series formula for ratio |r| < 1',
    isDisplay: true,
  },
  {
    id: 'prod-capital-pi',
    title: 'Capital Pi Product Operator',
    latex: '\\prod_{k=1}^{n} k = n!',
    category: 'summations',
    description: 'Product operator definition for factorial',
    isDisplay: true,
  },
  {
    id: 'sum-binomial-theorem',
    title: 'Binomial Theorem',
    latex: '(x+y)^n = \\sum_{k=0}^{n} \\binom{n}{k} x^{n-k} y^k',
    category: 'summations',
    description: 'Binomial theorem expansion formula',
    isDisplay: true,
  },

  // 6. ALGEBRA & FUNCTIONS
  {
    id: 'alg-quadratic',
    title: 'Quadratic Formula',
    latex: 'x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}',
    category: 'algebra',
    description: 'Roots of a second-degree polynomial',
    isDisplay: true,
  },
  {
    id: 'alg-piecewise',
    title: 'Piecewise Function',
    latex: 'f(x) = \\begin{cases} x^2, & x \\ge 0 \\\\ -x, & x < 0 \\end{cases}',
    category: 'algebra',
    description: 'Multi-branch piecewise function definition',
    isDisplay: true,
  },
  {
    id: 'alg-aligned-system',
    title: 'System of Linear Equations',
    latex: '\\begin{aligned} 2x + 3y &= 7 \\\\ 4x - y &= 1 \\end{aligned}',
    category: 'algebra',
    description: 'Aligned multi-line linear system',
    isDisplay: true,
  },
  {
    id: 'alg-eulers-identity',
    title: "Euler's Identity",
    latex: 'e^{i \\pi} + 1 = 0',
    category: 'algebra',
    description: "Euler's identity connecting fundamental mathematical constants",
    isDisplay: true,
  },

  // 7. PHYSICS & QUANTUM
  {
    id: 'phys-schrodinger',
    title: 'Time-Dependent Schrödinger Equation',
    latex: 'i \\hbar \\frac{\\partial}{\\partial t} \\Psi(\\mathbf{r}, t) = \\hat{H} \\Psi(\\mathbf{r}, t)',
    category: 'physics',
    description: 'Fundamental equation of quantum mechanics',
    isDisplay: true,
  },
  {
    id: 'phys-einstein',
    title: 'Mass-Energy Equivalence',
    latex: 'E = m c^2 = \\frac{m_0 c^2}{\\sqrt{1 - \\frac{v^2}{c^2}}}',
    category: 'physics',
    description: "Einstein's special relativity mass-energy relation",
    isDisplay: true,
  },
  {
    id: 'phys-maxwell-gauss',
    title: "Maxwell's Equation (Gauss Law)",
    latex: '\\nabla \\cdot \\mathbf{E} = \\frac{\\rho}{\\varepsilon_0}',
    category: 'physics',
    description: 'Divergence of electric field in vacuum',
    isDisplay: true,
  },
  {
    id: 'phys-gravitation',
    title: "Newton's Law of Universal Gravitation",
    latex: '\\mathbf{F} = -G \\frac{m_1 m_2}{r^2} \\hat{\\mathbf{r}}',
    category: 'physics',
    description: 'Gravitational attraction force vector',
    isDisplay: true,
  },
];

interface LatexTemplateGalleryProps {
  isOpen: boolean;
  onClose: () => void;
  onSelectTemplate: (latex: string) => void;
}

export const LatexTemplateGallery: React.FC<LatexTemplateGalleryProps> = ({
  isOpen,
  onClose,
  onSelectTemplate,
}) => {
  const [activeCategory, setActiveCategory] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedTemplateId, setSelectedTemplateId] = useState<string | null>(null);

  if (!isOpen) return null;

  const categories = [
    { id: 'all', label: 'All Grid Items', icon: Layers },
    { id: 'symbols', label: 'Symbols', icon: Atom },
    { id: 'matrices', label: 'Matrices', icon: Grid },
    { id: 'integrals', label: 'Integrals', icon: Calculator },
    { id: 'limits', label: 'Limits', icon: Binary },
    { id: 'summations', label: 'Summations', icon: Sigma },
    { id: 'algebra', label: 'Algebra', icon: Code2 },
    { id: 'physics', label: 'Physics', icon: Atom },
  ];

  const filteredTemplates = TEMPLATE_GALLERY_DATA.filter((tmpl) => {
    const matchCat = activeCategory === 'all' || tmpl.category === activeCategory;
    const matchQuery =
      !searchQuery.trim() ||
      tmpl.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      tmpl.description.toLowerCase().includes(searchQuery.toLowerCase()) ||
      tmpl.latex.toLowerCase().includes(searchQuery.toLowerCase());
    return matchCat && matchQuery;
  });

  return (
    <div
      className="fixed inset-0 z-[200] bg-black/80 backdrop-blur-md flex items-center justify-center p-4 animate-in fade-in duration-150"
      onClick={onClose}
    >
      <div
        className="bg-[#121316] border border-neutral-700/90 rounded-2xl w-full max-w-3xl max-h-[85vh] shadow-[0_25px_60px_rgba(0,0,0,0.9)] flex flex-col overflow-hidden text-white animate-in zoom-in-95 duration-150"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header Bar */}
        <div className="p-4 border-b border-neutral-800 flex items-center justify-between bg-neutral-900/50">
          <div className="flex items-center gap-2.5">
            <span className="p-2 rounded-xl bg-[#5855E5]/20 text-[#AFA9FF] border border-[#7C78F3]/35">
              <Sparkles className="w-5 h-5" />
            </span>
            <div>
              <h2 className="text-base font-bold text-white tracking-tight">LaTeX Formula Template Gallery</h2>
              <p className="text-xs text-neutral-400">
                Select a formula template to instantly insert complex mathematical expressions.
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-1.5 hover:bg-neutral-800 rounded-xl text-neutral-400 hover:text-white transition-colors cursor-pointer"
            title="Close Template Gallery"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Search & Filter Toolbar */}
        <div className="p-3 border-b border-neutral-800 bg-neutral-950/60 flex flex-col sm:flex-row items-center gap-3">
          {/* Search Bar */}
          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 text-neutral-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search templates e.g. matrix, integral..."
              className="w-full bg-black border border-neutral-800 focus:border-[#7C78F3] rounded-xl pl-9 pr-3 py-1.5 text-xs text-indigo-100 focus:outline-none transition-all placeholder:text-neutral-600"
            />
          </div>

          {/* Category Tabs */}
          <div className="flex items-center gap-1 overflow-x-auto w-full custom-scrollbar pb-1 sm:pb-0">
            {categories.map((cat) => {
              const IconComp = cat.icon;
              const isActive = activeCategory === cat.id;
              return (
                <button
                  key={cat.id}
                  onClick={() => setActiveCategory(cat.id)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-all whitespace-nowrap cursor-pointer shrink-0 ${
                    isActive
                      ? 'bg-active-gradient text-white shadow-[0_4px_14px_rgba(88,85,229,0.4)] font-bold'
                      : 'bg-neutral-900 hover:bg-neutral-800 text-neutral-400 hover:text-white border border-neutral-800'
                  }`}
                >
                  <IconComp className="w-3.5 h-3.5" />
                  <span>{cat.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Templates Grid Container */}
        <div className="flex-1 overflow-y-auto p-4 grid grid-cols-1 md:grid-cols-2 gap-3 custom-scrollbar">
          {filteredTemplates.length === 0 ? (
            <div className="col-span-full py-12 text-center text-neutral-500 text-xs">
              No matching LaTeX formula templates found for "{searchQuery}".
            </div>
          ) : (
            filteredTemplates.map((tmpl) => {
              const isSelected = selectedTemplateId === tmpl.id;
              return (
                <div
                  key={tmpl.id}
                  onClick={() => setSelectedTemplateId(tmpl.id)}
                  className={`group relative border rounded-2xl p-3.5 transition-all flex flex-col justify-between cursor-pointer ${
                    isSelected
                      ? 'bg-[#5855E5]/15 border-[#7C78F3] ring-2 ring-[#5855E5]/40 shadow-lg shadow-[#5855E5]/15'
                      : 'bg-neutral-900/60 hover:bg-neutral-800/80 border-neutral-800 hover:border-[#7C78F3]/50'
                  }`}
                >
                  <div>
                    {/* Header */}
                    <div className="flex items-center justify-between pb-2 border-b border-neutral-800/80">
                      <span className="font-bold text-xs text-white group-hover:text-[#AFA9FF] transition-colors">
                        {tmpl.title}
                      </span>
                      <span className="text-[10px] font-mono text-neutral-500 uppercase px-1.5 py-0.5 rounded bg-neutral-950 border border-neutral-800">
                        {tmpl.category}
                      </span>
                    </div>

                    {/* Description */}
                    <p className="text-[11px] text-neutral-400 mt-1.5 leading-snug">
                      {tmpl.description}
                    </p>

                    {/* KaTeX Live Rendered Preview Box */}
                    <div className="my-3 p-3 bg-neutral-950 rounded-xl border border-neutral-800/90 flex items-center justify-center min-h-[60px] overflow-x-auto text-white">
                      <KatexRenderer math={tmpl.latex} displayMode={tmpl.isDisplay ?? true} />
                    </div>
                  </div>

                  {/* Footer Action */}
                  <div className="flex items-center justify-between pt-2 border-t border-neutral-800/80">
                    <span className="font-mono text-[10px] text-neutral-500 truncate max-w-[180px]">
                      {tmpl.latex}
                    </span>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectTemplate(tmpl.latex);
                        onClose();
                      }}
                      className="px-3 py-1 bg-active-gradient hover:brightness-110 text-white font-bold text-xs rounded-xl shadow-md transition-all flex items-center gap-1 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Insert Template</span>
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Modal Footer */}
        <div className="p-3 border-t border-neutral-800 bg-neutral-950/80 flex items-center justify-between text-xs text-neutral-400">
          <span className="flex items-center gap-1 text-[11px]">
            <Code2 className="w-3.5 h-3.5 text-[#7C78F3]" /> Total {filteredTemplates.length} Ready-to-Use LaTeX Templates
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 bg-neutral-800 hover:bg-neutral-700 text-neutral-200 rounded-xl font-medium transition-colors cursor-pointer"
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
};
