import React from 'react';
import { LATEX_COMMAND_DICTIONARY } from '../hooks/useLatexNavigation';
import { Sparkles, Terminal } from 'lucide-react';

interface LaTeXAutocompleteProps {
  query: string;
  isOpen: boolean;
  selectedIndex: number;
  onSelect: (cmd: typeof LATEX_COMMAND_DICTIONARY[0]) => void;
  position?: { top: number; left: number };
}

export const LaTeXAutocomplete: React.FC<LaTeXAutocompleteProps> = ({
  query,
  isOpen,
  selectedIndex,
  onSelect,
  position,
}) => {
  if (!isOpen) return null;

  const normalizedQuery = (query.startsWith('\\') ? query : '\\' + query).toLowerCase();

  const filtered = LATEX_COMMAND_DICTIONARY.filter(item =>
    item.command.toLowerCase().includes(normalizedQuery) ||
    item.desc.toLowerCase().includes(normalizedQuery.replace('\\', ''))
  );

  if (filtered.length === 0) return null;

  return (
    <div
      className="absolute z-[350] w-64 bg-[#0e1018]/96 border border-[#7C78F3]/40 rounded-xl shadow-2xl backdrop-blur-md overflow-hidden text-xs text-neutral-200 py-1 font-mono transition-all animate-in fade-in zoom-in-95"
      style={{
        top: position ? `${position.top}px` : '100%',
        left: position ? `${position.left}px` : '0px',
      }}
    >
      <div className="px-2.5 py-1 bg-[#080a10]/90 border-b border-white/[0.08] flex items-center justify-between text-[10px] text-[#AFA9FF] font-semibold uppercase tracking-wider">
        <span className="flex items-center gap-1">
          <Sparkles className="w-3 h-3 text-[#7C78F3]" />
          Math Commands
        </span>
        <span className="text-neutral-500 font-sans">↑↓ · ↵</span>
      </div>

      <div className="max-h-48 overflow-y-auto py-1 scrollbar-thin scrollbar-thumb-neutral-700">
        {filtered.map((item, idx) => {
          const isSelected = idx === (selectedIndex % filtered.length);
          return (
            <button
              key={item.command}
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                onSelect(item);
              }}
              className={`w-full text-left px-3 py-1.5 flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                isSelected
                  ? 'bg-[#5855E5]/20 text-indigo-100 border-l-2 border-[#7C78F3] pl-2.5'
                  : 'hover:bg-neutral-800/80 text-neutral-300'
              }`}
            >
              <div className="flex items-center gap-2 overflow-hidden">
                <Terminal className="w-3 h-3 text-[#7C78F3] shrink-0" />
                <span className="font-bold text-[#AFA9FF] truncate">{item.command}</span>
              </div>
              <div className="text-[10px] text-neutral-400 truncate text-right font-sans">
                {item.desc}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
};
