import React, { useState, useEffect, useRef } from 'react';
import { Minus, Plus, ChevronDown, Check } from 'lucide-react';

interface FontSizeEditorProps {
  value?: string; // e.g. '18px', '18', '16px'
  onChange?: (newSize: string) => void; // returns e.g. '18px'
  className?: string;
}

const COMMON_PRESETS = [8, 9, 10, 11, 12, 14, 16, 18, 20, 22, 24, 28, 32, 36, 40, 48, 56, 64, 72, 96];

export const FontSizeEditor: React.FC<FontSizeEditorProps> = ({
  value = '16px',
  onChange,
  className = '',
}) => {
  const parseNum = (val?: string): number => {
    if (!val) return 16;
    const num = parseInt(String(val).replace(/[^\d]/g, ''), 10);
    return isNaN(num) || num <= 0 ? 16 : num;
  };

  const currentNum = parseNum(value);
  const [inputValue, setInputValue] = useState<string>(String(currentNum));
  const [isEditing, setIsEditing] = useState(false);
  const [showDropdown, setShowDropdown] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setInputValue(String(currentNum));
  }, [currentNum]);

  // Close dropdown on click outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setShowDropdown(false);
        setIsEditing(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const updateSize = (newNum: number) => {
    const clamped = Math.min(144, Math.max(6, newNum));
    setInputValue(String(clamped));
    if (onChange) {
      onChange(`${clamped}px`);
    }
  };

  const handleDecrement = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    updateSize(currentNum - 1);
  };

  const handleIncrement = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    updateSize(currentNum + 1);
  };

  const handleInputSubmit = () => {
    setIsEditing(false);
    const parsed = parseInt(inputValue, 10);
    if (!isNaN(parsed) && parsed > 0) {
      updateSize(parsed);
    } else {
      setInputValue(String(currentNum));
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      handleInputSubmit();
    } else if (e.key === 'Escape') {
      setIsEditing(false);
      setInputValue(String(currentNum));
    }
  };

  return (
    <div ref={containerRef} className={`relative inline-flex items-center gap-0.5 shrink-0 select-none ${className}`}>
      {/* Minus Button */}
      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={handleDecrement}
        className="p-1 text-slate-600 dark:text-neutral-300 hover:text-slate-950 dark:hover:text-white active:scale-95 transition-all cursor-pointer rounded-md hover:bg-slate-100 dark:hover:bg-neutral-800/80 flex items-center justify-center"
        title="Decrease font size (-1)"
      >
        <Minus className="w-3 h-3 stroke-[2.5]" />
      </button>

      {/* Central Box Input / Button */}
      <div className="relative">
        {isEditing ? (
          <input
            ref={inputRef}
            type="text"
            value={inputValue}
            onChange={(e) => setInputValue(e.target.value)}
            onBlur={handleInputSubmit}
            onKeyDown={handleKeyDown}
            autoFocus
            className="w-9 h-6 text-center text-[11px] font-semibold text-slate-900 dark:text-neutral-100 bg-white dark:bg-neutral-900 border border-indigo-500 rounded-md focus:outline-none shadow-inner select-text cursor-text"
          />
        ) : (
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => setShowDropdown(!showDropdown)}
            onDoubleClick={() => setIsEditing(true)}
            className="w-9 h-6 border border-slate-300 dark:border-neutral-600/80 hover:border-indigo-500 dark:hover:border-indigo-400 bg-white dark:bg-transparent hover:bg-slate-100 dark:hover:bg-neutral-800/50 rounded-md text-[11px] font-bold text-slate-800 dark:text-neutral-100 flex items-center justify-center transition-all cursor-pointer shadow-xs"
            title="Click for preset list, double-click to type number"
          >
            <span>{currentNum}</span>
          </button>
        )}

        {/* Dropdown presets list */}
        {showDropdown && (
          <div className="absolute top-full left-1/2 -translate-x-1/2 mt-1.5 bg-white dark:bg-[#16171b] border border-slate-200 dark:border-neutral-700 rounded-xl shadow-2xl p-1.5 w-28 max-h-48 overflow-y-auto z-50 animate-in fade-in zoom-in-95 duration-150 custom-scrollbar">
            <div className="text-[9px] font-bold text-slate-500 dark:text-neutral-400 uppercase tracking-wider px-2 py-1 border-b border-slate-200 dark:border-neutral-800 mb-1">
              Font Sizes
            </div>
            {COMMON_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  updateSize(preset);
                  setShowDropdown(false);
                }}
                className={`w-full text-left px-2.5 py-1 text-xs rounded-lg font-medium transition-colors cursor-pointer flex items-center justify-between ${
                  currentNum === preset ? 'bg-indigo-600 text-white font-bold' : 'text-slate-700 dark:text-neutral-300 hover:bg-slate-100 dark:hover:bg-neutral-800'
                }`}
              >
                <span>{preset}px</span>
                {currentNum === preset && <Check className="w-3 h-3 text-white" />}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Plus Button */}
      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={handleIncrement}
        className="p-1 text-slate-600 dark:text-neutral-300 hover:text-slate-950 dark:hover:text-white active:scale-95 transition-all cursor-pointer rounded-md hover:bg-slate-100 dark:hover:bg-neutral-800/80 flex items-center justify-center"
        title="Increase font size (+1)"
      >
        <Plus className="w-3 h-3 stroke-[2.5]" />
      </button>
    </div>
  );
};
