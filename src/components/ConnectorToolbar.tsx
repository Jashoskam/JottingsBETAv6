import React, { useState } from 'react';
import {
  ChevronDown,
  Type,
  MoreHorizontal,
  Trash2,
  Spline,
  Minus,
} from 'lucide-react';

export interface ConnectorToolbarProps {
  color?: string;
  pathStyle?: 'bezier' | 'straight' | 'step';
  dashStyle?: 'solid' | 'dashed';
  strokeWidth?: number;
  connectorText?: string;
  isEditingText?: boolean;

  onChangeColor?: (color: string) => void;
  onChangePathStyle?: (style: 'bezier' | 'straight' | 'step') => void;
  onChangeDashStyle?: (style: 'solid' | 'dashed') => void;
  onChangeStrokeWidth?: (width: number) => void;
  onToggleTextEdit?: () => void;
  onClearText?: () => void;
  onDelete?: () => void;

  position?: { x: number; y: number };
}

const COLOR_SWATCHES = [
  '#818cf8', '#ef4444', '#f59e0b', '#10b981', '#06b6d4', '#3b82f6', '#a855f7',
  '#ec4899', '#ffffff', '#a1a1aa', '#3f3f46', '#18181b'
];

const THICKNESS_PRESETS = [1, 2, 3, 4, 6];

export const ConnectorToolbar: React.FC<ConnectorToolbarProps> = ({
  color = '#818cf8',
  pathStyle = 'bezier',
  dashStyle = 'solid',
  strokeWidth = 2,
  connectorText = '',
  isEditingText = false,
  onChangeColor,
  onChangePathStyle,
  onChangeDashStyle,
  onChangeStrokeWidth,
  onToggleTextEdit,
  onClearText,
  onDelete,
  position,
}) => {
  const [activeDropdown, setActiveDropdown] = useState<'color' | 'path' | 'more' | null>(null);

  const toggleDropdown = (name: typeof activeDropdown) => {
    setActiveDropdown(prev => (prev === name ? null : name));
  };

  const stylePosition = position
    ? { left: `${position.x}px`, top: `${position.y}px` }
    : {};

  return (
    <div
      style={stylePosition}
      className="absolute -translate-x-1/2 -translate-y-full -mt-3 z-50 bg-white/95 dark:bg-[#22242a]/95 border border-slate-200 dark:border-neutral-700 text-slate-900 dark:text-white rounded-2xl px-2.5 py-1.5 shadow-2xl flex items-center gap-1.5 backdrop-blur-xl animate-in fade-in zoom-in-95 duration-150 select-none whitespace-nowrap"
      onClick={(e) => e.stopPropagation()}
    >
      {/* 1. COLOR SWATCH DROPDOWN */}
      <div className="relative">
        <button
          onClick={() => toggleDropdown('color')}
          className="p-1 hover:bg-slate-100 dark:hover:bg-neutral-800 rounded-xl flex items-center gap-1 cursor-pointer transition-colors"
          title="Line Color"
        >
          <div
            className="w-4 h-4 rounded-md border border-slate-300 dark:border-neutral-600 shadow-sm"
            style={{ backgroundColor: color }}
          />
          <ChevronDown className="w-3 h-3 text-slate-500 dark:text-neutral-400" />
        </button>

        {activeDropdown === 'color' && (
          <div className="absolute bottom-full mb-2 left-0 z-50 bg-white dark:bg-[#1a1b1e] border border-slate-200 dark:border-neutral-700 rounded-2xl p-2.5 shadow-2xl w-52 space-y-2">
            <span className="text-[10px] font-bold text-slate-500 dark:text-neutral-400 uppercase tracking-wider block">
              Connector Color
            </span>
            <div className="grid grid-cols-6 gap-1.5">
              {COLOR_SWATCHES.map((swatch) => (
                <button
                  key={swatch}
                  onClick={() => {
                    if (onChangeColor) onChangeColor(swatch);
                    setActiveDropdown(null);
                  }}
                  className="w-5 h-5 rounded-md border border-slate-300 dark:border-neutral-700 hover:scale-110 transition-transform cursor-pointer"
                  style={{ backgroundColor: swatch }}
                />
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="w-px h-4 bg-slate-200 dark:bg-neutral-700/60 my-auto" />

      {/* 2. PATH CURVE DROPDOWN */}
      <div className="relative">
        <button
          onClick={() => toggleDropdown('path')}
          className="px-1.5 py-1 hover:bg-slate-100 dark:hover:bg-neutral-800 rounded-xl flex items-center gap-1 cursor-pointer transition-colors text-slate-700 dark:text-neutral-200"
          title="Connector Path Curve"
        >
          <Spline className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
          <ChevronDown className="w-3 h-3 text-slate-500 dark:text-neutral-400" />
        </button>

        {activeDropdown === 'path' && (
          <div className="absolute bottom-full mb-2 left-0 z-50 bg-white dark:bg-[#1a1b1e] border border-slate-200 dark:border-neutral-700 rounded-2xl p-1.5 shadow-2xl w-36 space-y-1 text-xs">
            <button
              onClick={() => {
                if (onChangePathStyle) onChangePathStyle('bezier');
                setActiveDropdown(null);
              }}
              className={`w-full text-left px-2.5 py-1.5 rounded-xl font-medium transition-colors cursor-pointer flex items-center justify-between ${
                pathStyle === 'bezier' ? 'bg-indigo-600 text-white font-bold' : 'text-slate-700 dark:text-neutral-300 hover:bg-slate-100 dark:hover:bg-neutral-800'
              }`}
            >
              <span>Curved</span>
            </button>
            <button
              onClick={() => {
                if (onChangePathStyle) onChangePathStyle('straight');
                setActiveDropdown(null);
              }}
              className={`w-full text-left px-2.5 py-1.5 rounded-xl font-medium transition-colors cursor-pointer flex items-center justify-between ${
                pathStyle === 'straight' ? 'bg-indigo-600 text-white font-bold' : 'text-slate-700 dark:text-neutral-300 hover:bg-slate-100 dark:hover:bg-neutral-800'
              }`}
            >
              <span>Straight</span>
            </button>
            <button
              onClick={() => {
                if (onChangePathStyle) onChangePathStyle('step');
                setActiveDropdown(null);
              }}
              className={`w-full text-left px-2.5 py-1.5 rounded-xl font-medium transition-colors cursor-pointer flex items-center justify-between ${
                pathStyle === 'step' ? 'bg-indigo-600 text-white font-bold' : 'text-slate-700 dark:text-neutral-300 hover:bg-slate-100 dark:hover:bg-neutral-800'
              }`}
            >
              <span>Orthogonal / Step</span>
            </button>
          </div>
        )}
      </div>

      <div className="w-px h-4 bg-slate-200 dark:bg-neutral-700/60 my-auto" />

      {/* 3. SOLID / DASHED STYLE TOGGLE */}
      <div className="flex items-center bg-slate-100 dark:bg-neutral-900/80 p-0.5 rounded-xl border border-slate-200 dark:border-neutral-800">
        <button
          onClick={() => onChangeDashStyle && onChangeDashStyle('solid')}
          className={`px-2 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
            dashStyle === 'solid'
              ? 'bg-indigo-600 text-white shadow'
              : 'text-slate-600 dark:text-neutral-400 hover:text-slate-900 dark:hover:text-white'
          }`}
          title="Solid Line"
        >
          <Minus className="w-3.5 h-3.5" />
        </button>
        <button
          onClick={() => onChangeDashStyle && onChangeDashStyle('dashed')}
          className={`px-1.5 py-1 rounded-lg text-xs font-mono transition-all cursor-pointer ${
            dashStyle === 'dashed'
              ? 'bg-indigo-600 text-white shadow'
              : 'text-slate-600 dark:text-neutral-400 hover:text-slate-900 dark:hover:text-white'
          }`}
          title="Dashed Line"
        >
          ---
        </button>
      </div>

      <div className="w-px h-4 bg-slate-200 dark:bg-neutral-700/60 my-auto" />

      {/* 4. STROKE THICKNESS DOTS GROUP */}
      <div className="flex items-center bg-slate-100 dark:bg-neutral-900/80 px-1.5 py-1 rounded-xl border border-slate-200 dark:border-neutral-800 gap-1.5">
        {THICKNESS_PRESETS.map((width) => {
          const isSelected = strokeWidth === width;
          const dotSize = Math.max(3, width * 1.8);
          return (
            <button
              key={width}
              onClick={() => onChangeStrokeWidth && onChangeStrokeWidth(width)}
              className={`p-1 rounded-lg transition-all cursor-pointer flex items-center justify-center ${
                isSelected ? 'bg-indigo-600 text-white shadow scale-105' : 'hover:bg-slate-200 dark:hover:bg-neutral-800 text-slate-600 dark:text-neutral-400'
              }`}
              title={`${width}px width`}
            >
              <span
                className={`rounded-full ${isSelected ? 'bg-white' : 'bg-slate-500 dark:bg-neutral-400'}`}
                style={{ width: `${dotSize}px`, height: `${dotSize}px` }}
              />
            </button>
          );
        })}
      </div>

      <div className="w-px h-4 bg-slate-200 dark:bg-neutral-700/60 my-auto" />

      {/* 5. TEXT TOOL BUTTON "T" */}
      <button
        onClick={onToggleTextEdit}
        className={`p-1.5 rounded-xl transition-all cursor-pointer flex items-center gap-1 ${
          connectorText || isEditingText
            ? 'bg-indigo-600 text-white font-bold shadow'
            : 'hover:bg-slate-100 dark:hover:bg-neutral-800 text-slate-700 dark:text-neutral-300 hover:text-slate-950 dark:hover:text-white'
        }`}
        title="Add / Edit Text Label on Connector"
      >
        <Type className="w-4 h-4 font-serif" />
      </button>

      {/* 6. MORE / OPTIONS "..." */}
      <div className="relative">
        <button
          onClick={() => toggleDropdown('more')}
          className="p-1.5 hover:bg-slate-100 dark:hover:bg-neutral-800 rounded-xl text-slate-500 dark:text-neutral-400 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
          title="More Options"
        >
          <MoreHorizontal className="w-4 h-4" />
        </button>

        {activeDropdown === 'more' && (
          <div className="absolute bottom-full mb-2 right-0 z-50 bg-white dark:bg-[#1a1b1e] border border-slate-200 dark:border-neutral-700 rounded-2xl p-1.5 shadow-2xl w-40 space-y-1 text-xs">
            {connectorText && (
              <button
                onClick={() => {
                  if (onClearText) onClearText();
                  setActiveDropdown(null);
                }}
                className="w-full text-left px-2.5 py-1.5 rounded-xl hover:bg-slate-100 dark:hover:bg-neutral-800 font-medium text-slate-700 dark:text-neutral-300 hover:text-slate-950 dark:hover:text-white transition-colors cursor-pointer flex items-center gap-2"
              >
                <Trash2 className="w-3.5 h-3.5 text-amber-500 dark:text-amber-400" />
                <span>Clear Label Text</span>
              </button>
            )}
            {onDelete && (
              <button
                onClick={() => {
                  onDelete();
                  setActiveDropdown(null);
                }}
                className="w-full text-left px-2.5 py-1.5 rounded-xl hover:bg-rose-50 dark:hover:bg-rose-950/50 text-rose-600 dark:text-rose-400 font-medium transition-colors cursor-pointer flex items-center gap-2"
              >
                <Trash2 className="w-3.5 h-3.5 text-rose-500 dark:text-rose-400" />
                <span>Reset Connector</span>
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
