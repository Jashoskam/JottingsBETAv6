import React, { useState } from 'react';
import {
  X,
  SlidersHorizontal,
  AlignLeft,
  AlignCenter,
  AlignRight,
  AlignJustify,
  Type,
  Paintbrush,
  Sparkles,
  RotateCcw,
  Copy,
  ClipboardPaste,
  Check,
} from 'lucide-react';
import { BlockCraftStyle, ContentBlock } from '../types';
import { BLOCK_CRAFT_PRESETS, clampBlockCraftStyle } from '../utils/editorCraftConfig';
import { FONT_LIBRARY, ensureFontLoaded } from '../lib/fonts';

interface BlockCraftPopoverProps {
  block: ContentBlock;
  docWidthPx: number;
  copiedStyle: BlockCraftStyle | null;
  onUpdateBlock: (patch: Partial<ContentBlock>) => void;
  onCopyStyle: (style: BlockCraftStyle) => void;
  onClose: () => void;
}

const SURFACE_SWATCHES = [
  'transparent',
  '#ffffff',
  '#f8fafc',
  '#fef3c7',
  '#ecfdf5',
  '#eef2ff',
  '#fdf2f8',
  '#0f172a',
  '#18181b',
  'rgba(99, 102, 241, 0.12)',
  'rgba(16, 185, 129, 0.12)',
  'rgba(244, 63, 94, 0.12)',
];

const TEXT_SWATCHES = [
  '',
  '#0f172a',
  '#334155',
  '#ffffff',
  '#e2e8f0',
  '#6366f1',
  '#10b981',
  '#f59e0b',
  '#f43f5e',
  '#06b6d4',
];

export const BlockCraftPopover: React.FC<BlockCraftPopoverProps> = ({
  block,
  docWidthPx,
  copiedStyle,
  onUpdateBlock,
  onCopyStyle,
  onClose,
}) => {
  const [tab, setTab] = useState<'layout' | 'type' | 'surface' | 'presets'>('layout');
  const [justCopied, setJustCopied] = useState(false);

  const craft: BlockCraftStyle = block.craftStyle || {};

  const updateCraft = (patch: Partial<BlockCraftStyle>) => {
    const merged = clampBlockCraftStyle({ ...craft, ...patch });
    const blockPatch: Partial<ContentBlock> = { craftStyle: merged };
    // Keep top-level fontFamily & fontSize in sync when changed here
    if (patch.fontFamily !== undefined) {
      blockPatch.fontFamily = patch.fontFamily || undefined;
    }
    if (patch.fontSizePx !== undefined) {
      blockPatch.fontSize = `${merged.fontSizePx}px`;
    }
    onUpdateBlock(blockPatch);
  };

  const handleReset = () => {
    onUpdateBlock({
      craftStyle: undefined,
      blockWidthPx: undefined,
      blockLeftMarginPx: undefined,
      blockRightMarginPx: undefined,
      fontFamily: undefined,
      fontSize: undefined,
      backgroundColor: undefined,
      color: undefined,
    });
  };

  const currentWidth = block.blockWidthPx ?? docWidthPx;

  return (
    <div
      data-preserve-editor-focus="true"
      onClick={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
      className="fixed bottom-4 right-4 z-[80] w-[340px] max-w-[calc(100vw-2rem)] rounded-2xl border border-slate-200 dark:border-neutral-700/90 bg-white/98 dark:bg-[#13151d]/98 shadow-2xl backdrop-blur-md text-slate-900 dark:text-white flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-150"
    >
      {/* Header */}
      <div className="px-3.5 py-2.5 border-b border-slate-200 dark:border-neutral-800 flex items-center justify-between gap-2 bg-slate-50/90 dark:bg-neutral-900/70">
        <div className="flex items-center gap-2 min-w-0">
          <SlidersHorizontal className="w-3.5 h-3.5 text-indigo-500 dark:text-indigo-400 shrink-0" />
          <span className="text-xs font-bold truncate capitalize">
            Craft {block.type} Block
          </span>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => {
              onCopyStyle(craft);
              setJustCopied(true);
              setTimeout(() => setJustCopied(false), 1500);
            }}
            className="p-1 rounded-lg hover:bg-slate-200 dark:hover:bg-neutral-800 text-slate-600 dark:text-neutral-300 cursor-pointer"
            title="Copy this block's crafted style"
          >
            {justCopied ? (
              <Check className="w-3.5 h-3.5 text-emerald-500" />
            ) : (
              <Copy className="w-3.5 h-3.5" />
            )}
          </button>
          {copiedStyle && (
            <button
              type="button"
              onClick={() => updateCraft(copiedStyle)}
              className="p-1 rounded-lg hover:bg-indigo-500/20 text-indigo-600 dark:text-indigo-400 cursor-pointer"
              title="Paste copied block style here"
            >
              <ClipboardPaste className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={handleReset}
            className="p-1 rounded-lg hover:bg-rose-500/15 text-rose-500 cursor-pointer"
            title="Reset block styling"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg hover:bg-slate-200 dark:hover:bg-neutral-800 text-slate-500 cursor-pointer"
            title="Close Block Craft"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="px-3 pt-2 pb-1.5 border-b border-slate-200 dark:border-neutral-800 grid grid-cols-4 gap-1 text-[10.5px] font-semibold">
        {[
          { id: 'layout', label: 'Layout', icon: SlidersHorizontal },
          { id: 'type', label: 'Type', icon: Type },
          { id: 'surface', label: 'Surface', icon: Paintbrush },
          { id: 'presets', label: 'Presets', icon: Sparkles },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id as any)}
              className={`py-1 px-1.5 rounded-lg flex items-center justify-center gap-1 cursor-pointer transition-colors ${
                tab === item.id
                  ? 'bg-indigo-600 text-white'
                  : 'bg-slate-100 dark:bg-neutral-900 text-slate-600 dark:text-neutral-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Icon className="w-3 h-3" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      {/* Body */}
      <div className="p-3.5 max-h-[340px] overflow-y-auto custom-scrollbar space-y-3 text-xs">
        {tab === 'layout' && (
          <>
            {/* Text Align */}
            <div className="space-y-1">
              <div className="text-[10px] font-bold uppercase tracking-wider opacity-60">
                Content Alignment
              </div>
              <div className="grid grid-cols-4 gap-1">
                {[
                  { id: 'left', icon: AlignLeft },
                  { id: 'center', icon: AlignCenter },
                  { id: 'right', icon: AlignRight },
                  { id: 'justify', icon: AlignJustify },
                ].map((a) => {
                  const Icon = a.icon;
                  return (
                    <button
                      key={a.id}
                      type="button"
                      onClick={() => updateCraft({ textAlign: a.id as any })}
                      className={`py-1.5 rounded-lg border flex items-center justify-center cursor-pointer ${
                        (craft.textAlign || 'left') === a.id
                          ? 'bg-indigo-600 text-white border-indigo-500'
                          : 'bg-slate-50 dark:bg-neutral-900 border-slate-200 dark:border-neutral-800'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Block Placement on Page */}
            <div className="space-y-1">
              <div className="text-[10px] font-bold uppercase tracking-wider opacity-60">
                Block Position on Page
              </div>
              <div className="grid grid-cols-3 gap-1">
                {(['left', 'center', 'right'] as const).map((pos) => (
                  <button
                    key={pos}
                    type="button"
                    onClick={() => updateCraft({ selfAlign: pos })}
                    className={`py-1 rounded-lg border text-[11px] font-semibold capitalize cursor-pointer ${
                      (craft.selfAlign || 'left') === pos
                        ? 'bg-indigo-600 text-white border-indigo-500'
                        : 'bg-slate-50 dark:bg-neutral-900 border-slate-200 dark:border-neutral-800'
                    }`}
                  >
                    {pos}
                  </button>
                ))}
              </div>
            </div>

            {/* Width */}
            <label className="block space-y-1">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-semibold">Block Width</span>
                <span className="font-mono text-indigo-500">
                  {block.blockWidthPx ? `${block.blockWidthPx}px` : 'Auto (100%)'}
                </span>
              </div>
              <input
                type="range"
                min={200}
                max={Math.max(docWidthPx, 1000)}
                step={10}
                value={Math.min(Math.max(currentWidth, 200), Math.max(docWidthPx, 1000))}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  onUpdateBlock({
                    blockWidthPx: val >= docWidthPx - 8 ? undefined : val,
                  });
                }}
                className="w-full accent-indigo-600"
              />
            </label>

            {/* Min Height */}
            <label className="block space-y-1">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-semibold">Min Height</span>
                <span className="font-mono text-indigo-500">
                  {craft.minHeightPx ? `${craft.minHeightPx}px` : 'Auto'}
                </span>
              </div>
              <input
                type="range"
                min={32}
                max={420}
                step={4}
                value={craft.minHeightPx || 44}
                onChange={(e) => updateCraft({ minHeightPx: Number(e.target.value) })}
                className="w-full accent-indigo-600"
              />
            </label>

            {/* Padding X & Y */}
            <div className="grid grid-cols-2 gap-2.5">
              <label className="block space-y-1">
                <div className="flex justify-between text-[10.5px]">
                  <span>Pad X</span>
                  <span className="font-mono opacity-70">{craft.paddingX ?? 12}px</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={56}
                  value={craft.paddingX ?? 12}
                  onChange={(e) => updateCraft({ paddingX: Number(e.target.value) })}
                  className="w-full accent-indigo-600"
                />
              </label>
              <label className="block space-y-1">
                <div className="flex justify-between text-[10.5px]">
                  <span>Pad Y</span>
                  <span className="font-mono opacity-70">{craft.paddingY ?? 12}px</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={48}
                  value={craft.paddingY ?? 12}
                  onChange={(e) => updateCraft({ paddingY: Number(e.target.value) })}
                  className="w-full accent-indigo-600"
                />
              </label>
            </div>

            {/* Top / Bottom Spacing */}
            <div className="grid grid-cols-2 gap-2.5">
              <label className="block space-y-1">
                <div className="flex justify-between text-[10.5px]">
                  <span>Space Above</span>
                  <span className="font-mono opacity-70">{craft.marginTopPx ?? 0}px</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={64}
                  value={craft.marginTopPx ?? 0}
                  onChange={(e) => updateCraft({ marginTopPx: Number(e.target.value) })}
                  className="w-full accent-indigo-600"
                />
              </label>
              <label className="block space-y-1">
                <div className="flex justify-between text-[10.5px]">
                  <span>Space Below</span>
                  <span className="font-mono opacity-70">{craft.marginBottomPx ?? 0}px</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={64}
                  value={craft.marginBottomPx ?? 0}
                  onChange={(e) => updateCraft({ marginBottomPx: Number(e.target.value) })}
                  className="w-full accent-indigo-600"
                />
              </label>
            </div>
          </>
        )}

        {tab === 'type' && (
          <>
            <label className="block space-y-1">
              <span className="text-[10px] font-bold uppercase tracking-wider opacity-60">
                Font Family
              </span>
              <select
                value={craft.fontFamily || block.fontFamily || ''}
                onChange={(e) => {
                  const val = e.target.value;
                  if (val) ensureFontLoaded(val);
                  updateCraft({ fontFamily: val || undefined });
                }}
                className="w-full px-2.5 py-1.5 rounded-xl bg-slate-50 dark:bg-neutral-900 border border-slate-200 dark:border-neutral-800 text-xs"
              >
                <option value="">Workspace Default</option>
                {FONT_LIBRARY.map((f) => (
                  <option key={f.name} value={f.cssValue}>
                    {f.name}
                  </option>
                ))}
              </select>
            </label>

            <div className="grid grid-cols-2 gap-2.5">
              <label className="block space-y-1">
                <div className="flex justify-between text-[11px]">
                  <span>Size</span>
                  <span className="font-mono text-indigo-500">
                    {craft.fontSizePx ? `${craft.fontSizePx}px` : block.fontSize || 'Auto'}
                  </span>
                </div>
                <input
                  type="range"
                  min={11}
                  max={64}
                  value={craft.fontSizePx ?? (parseInt(block.fontSize || '16', 10) || 16)}
                  onChange={(e) => updateCraft({ fontSizePx: Number(e.target.value) })}
                  className="w-full accent-indigo-600"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-[11px] block">Weight</span>
                <select
                  value={craft.fontWeight ?? ''}
                  onChange={(e) =>
                    updateCraft({
                      fontWeight: e.target.value
                        ? (Number(e.target.value) as BlockCraftStyle['fontWeight'])
                        : undefined,
                    })
                  }
                  className="w-full px-2 py-1 rounded-lg bg-slate-50 dark:bg-neutral-900 border border-slate-200 dark:border-neutral-800 text-xs"
                >
                  <option value="">Default</option>
                  <option value={400}>Regular</option>
                  <option value={500}>Medium</option>
                  <option value={600}>SemiBold</option>
                  <option value={700}>Bold</option>
                  <option value={800}>ExtraBold</option>
                </select>
              </label>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <label className="block space-y-1">
                <div className="flex justify-between text-[10.5px]">
                  <span>Line Height</span>
                  <span className="font-mono opacity-70">{(craft.lineHeight ?? 1.6).toFixed(2)}</span>
                </div>
                <input
                  type="range"
                  min={1.1}
                  max={2.4}
                  step={0.05}
                  value={craft.lineHeight ?? 1.6}
                  onChange={(e) => updateCraft({ lineHeight: Number(e.target.value) })}
                  className="w-full accent-indigo-600"
                />
              </label>
              <label className="block space-y-1">
                <div className="flex justify-between text-[10.5px]">
                  <span>Tracking</span>
                  <span className="font-mono opacity-70">
                    {(craft.letterSpacingEm ?? 0).toFixed(2)}em
                  </span>
                </div>
                <input
                  type="range"
                  min={-0.04}
                  max={0.18}
                  step={0.01}
                  value={craft.letterSpacingEm ?? 0}
                  onChange={(e) => updateCraft({ letterSpacingEm: Number(e.target.value) })}
                  className="w-full accent-indigo-600"
                />
              </label>
            </div>

            <div className="space-y-1">
              <div className="text-[10px] font-bold uppercase tracking-wider opacity-60">
                Text Color
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {TEXT_SWATCHES.map((col, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => updateCraft({ textColor: col || undefined })}
                    style={{ backgroundColor: col || 'transparent' }}
                    className={`w-6 h-6 rounded-lg border border-slate-300 dark:border-neutral-700 cursor-pointer flex items-center justify-center text-[9px] ${
                      (craft.textColor || '') === col ? 'ring-2 ring-indigo-500' : ''
                    }`}
                    title={col || 'Default'}
                  >
                    {!col && 'A'}
                  </button>
                ))}
                <input
                  type="color"
                  value={craft.textColor || '#6366f1'}
                  onChange={(e) => updateCraft({ textColor: e.target.value })}
                  className="w-6 h-6 rounded border-0 bg-transparent cursor-pointer"
                />
              </div>
            </div>
          </>
        )}

        {tab === 'surface' && (
          <>
            <div className="space-y-1">
              <div className="text-[10px] font-bold uppercase tracking-wider opacity-60">
                Background Fill
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {SURFACE_SWATCHES.map((bg) => (
                  <button
                    key={bg}
                    type="button"
                    onClick={() => updateCraft({ backgroundColor: bg })}
                    style={{ backgroundColor: bg === 'transparent' ? undefined : bg }}
                    className={`w-6 h-6 rounded-lg border border-slate-300 dark:border-neutral-700 cursor-pointer text-[9px] flex items-center justify-center ${
                      craft.backgroundColor === bg ? 'ring-2 ring-indigo-500' : ''
                    }`}
                    title={bg}
                  >
                    {bg === 'transparent' ? '∅' : ''}
                  </button>
                ))}
                <input
                  type="color"
                  value={
                    craft.backgroundColor && craft.backgroundColor.startsWith('#')
                      ? craft.backgroundColor
                      : '#1e1b4b'
                  }
                  onChange={(e) => updateCraft({ backgroundColor: e.target.value })}
                  className="w-6 h-6 rounded border-0 bg-transparent cursor-pointer"
                />
              </div>
            </div>

            <div className="space-y-1">
              <div className="text-[10px] font-bold uppercase tracking-wider opacity-60">
                Border Style
              </div>
              <div className="grid grid-cols-5 gap-1">
                {(['none', 'solid', 'dashed', 'dotted', 'double'] as const).map((bs) => (
                  <button
                    key={bs}
                    type="button"
                    onClick={() => updateCraft({ borderStyle: bs })}
                    className={`py-1 rounded-lg border text-[10px] font-semibold capitalize cursor-pointer ${
                      (craft.borderStyle || 'solid') === bs
                        ? 'bg-indigo-600 text-white border-indigo-500'
                        : 'bg-slate-50 dark:bg-neutral-900 border-slate-200 dark:border-neutral-800'
                    }`}
                  >
                    {bs}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2 items-end">
              <label className="block space-y-1">
                <span className="text-[10px] opacity-70">Width ({craft.borderWidthPx ?? 1}px)</span>
                <input
                  type="range"
                  min={0}
                  max={6}
                  value={craft.borderWidthPx ?? 1}
                  onChange={(e) => updateCraft({ borderWidthPx: Number(e.target.value) })}
                  className="w-full accent-indigo-600"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-[10px] opacity-70">Radius ({craft.borderRadiusPx ?? 16}px)</span>
                <input
                  type="range"
                  min={0}
                  max={36}
                  value={craft.borderRadiusPx ?? 16}
                  onChange={(e) => updateCraft({ borderRadiusPx: Number(e.target.value) })}
                  className="w-full accent-indigo-600"
                />
              </label>
              <label className="flex flex-col items-center gap-0.5">
                <span className="text-[10px] opacity-70">Color</span>
                <input
                  type="color"
                  value={craft.borderColor || '#6366f1'}
                  onChange={(e) => updateCraft({ borderColor: e.target.value })}
                  className="w-8 h-6 rounded border-0 bg-transparent cursor-pointer"
                />
              </label>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div className="space-y-1">
                <span className="text-[10px] opacity-70">Shadow</span>
                <div className="grid grid-cols-4 gap-1">
                  {(['none', 'sm', 'md', 'lg'] as const).map((sh) => (
                    <button
                      key={sh}
                      type="button"
                      onClick={() => updateCraft({ shadow: sh })}
                      className={`py-1 rounded-md border text-[10px] uppercase font-bold cursor-pointer ${
                        (craft.shadow || 'none') === sh
                          ? 'bg-indigo-600 text-white border-indigo-500'
                          : 'bg-slate-50 dark:bg-neutral-900 border-slate-200 dark:border-neutral-800'
                      }`}
                    >
                      {sh}
                    </button>
                  ))}
                </div>
              </div>
              <label className="block space-y-1">
                <div className="flex justify-between text-[10px] opacity-70">
                  <span>Opacity</span>
                  <span className="font-mono">{Math.round((craft.opacity ?? 1) * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0.4}
                  max={1}
                  step={0.05}
                  value={craft.opacity ?? 1}
                  onChange={(e) => updateCraft({ opacity: Number(e.target.value) })}
                  className="w-full accent-indigo-600"
                />
              </label>
            </div>
          </>
        )}

        {tab === 'presets' && (
          <div className="grid grid-cols-2 gap-2">
            {BLOCK_CRAFT_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => updateCraft(preset.style)}
                className="p-2.5 rounded-xl border border-slate-200 dark:border-neutral-800 bg-slate-50/80 dark:bg-neutral-900/70 hover:border-indigo-500 text-left transition-all cursor-pointer space-y-1"
              >
                <div className="text-xs font-bold">{preset.label}</div>
                <div className="text-[10px] opacity-60">1-click block blueprint</div>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
