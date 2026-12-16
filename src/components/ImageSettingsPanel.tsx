import React from 'react';
import {
  Image as ImageIcon,
  X,
  Lock,
  Unlock,
  Maximize2,
  AlignLeft,
  AlignCenter,
  AlignRight,
  Trash2,
} from 'lucide-react';
import { ContentBlock } from '../types';
import { SmartImage } from './SmartImage';

interface ImageSettingsPanelProps {
  block: ContentBlock;
  onUpdateBlock: (blockId: string, updates: Partial<ContentBlock>) => void;
  onDeleteBlock: (blockId: string) => void;
  onClose: () => void;
}

const STOCK_IMAGE_PRESETS = [
  {
    name: 'Workspace',
    url: '/assets/screenshots/app_full_workspace.png',
  },
  {
    name: 'Canvas',
    url: '/assets/screenshots/app_canvas_editor.png',
  },
  {
    name: 'Knowledge Graph',
    url: '/assets/screenshots/app_knowledge_graph.png',
  },
  {
    name: 'Gauss Diagram',
    url: '/assets/aistudio/gauss_divergence_diagram.png',
  },
];

export const ImageSettingsPanel: React.FC<ImageSettingsPanelProps> = ({
  block,
  onUpdateBlock,
  onDeleteBlock,
  onClose,
}) => {
  return (
    <div
      data-preserve-editor-focus="true"
      aria-label="Image Settings"
      className="flex-1 min-h-0 h-full rounded-2xl bg-[#14161d]/95 backdrop-blur-xl border border-white/[0.12] shadow-[0_24px_60px_rgba(0,0,0,0.75)] flex flex-col overflow-hidden text-white"
    >
      {/* Floating Box Header */}
      <div className="px-4 py-3.5 border-b border-white/[0.08] bg-[#181b23]/95 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="p-2 bg-emerald-950/80 border border-emerald-700/50 text-emerald-400 rounded-xl shadow-sm shrink-0">
            <ImageIcon className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h3 className="text-xs sm:text-sm font-extrabold text-white truncate">
              Image Settings
            </h3>
            <p className="text-[10px] sm:text-[11px] text-neutral-400 truncate">
              Live updates visible on document
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-1.5 text-neutral-400 hover:text-white hover:bg-white/[0.08] rounded-xl cursor-pointer transition-colors shrink-0"
          title="Close Image Settings"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Scrollable Configuration Controls */}
      <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar p-3.5 space-y-3.5">
        {/* 1. Image Source (Upload / URL / Presets) */}
        <div className="space-y-3 bg-neutral-900/85 border border-neutral-800/90 p-3.5 rounded-2xl shadow-inner">
          <label className="text-[11px] font-bold text-neutral-200 uppercase tracking-wider block">
            Image Source
          </label>

          <div>
            <label className="block text-[10px] text-neutral-400 mb-1.5 font-bold uppercase">
              Upload File from Device:
            </label>
            <input
              type="file"
              accept="image/*"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) {
                  const reader = new FileReader();
                  reader.onload = (ev) => {
                    if (ev.target?.result) {
                      onUpdateBlock(block.id, { imageUrl: ev.target.result as string });
                    }
                  };
                  reader.readAsDataURL(file);
                }
              }}
              className="w-full text-xs text-neutral-400 file:mr-3 file:py-1.5 file:px-3 file:rounded-xl file:border-0 file:text-xs file:font-bold file:bg-indigo-600 file:text-white hover:file:bg-indigo-500 cursor-pointer"
            />
          </div>

          <div className="relative flex items-center my-1.5">
            <div className="flex-grow border-t border-neutral-800" />
            <span className="flex-shrink mx-2 text-[10px] text-neutral-500 uppercase font-bold">
              OR PASTE URL
            </span>
            <div className="flex-grow border-t border-neutral-800" />
          </div>

          <input
            type="url"
            value={block.imageUrl || ''}
            onChange={(e) => onUpdateBlock(block.id, { imageUrl: e.target.value })}
            placeholder="https://your-domain.com/image.png"
            className="w-full bg-black border border-neutral-800 rounded-xl px-3 py-2 text-xs text-white font-mono focus:outline-none focus:border-indigo-500"
          />

          <div className="space-y-1.5 pt-1">
            <span className="text-[10px] text-neutral-400 font-bold block uppercase">
              Stock Presets:
            </span>
            <div className="flex items-center gap-1.5 flex-wrap">
              {STOCK_IMAGE_PRESETS.map((preset) => (
                <button
                  key={preset.name}
                  type="button"
                  onClick={() => onUpdateBlock(block.id, { imageUrl: preset.url })}
                  className="px-2.5 py-1 bg-black hover:bg-neutral-800 text-neutral-300 hover:text-white rounded-lg text-xs font-semibold border border-neutral-800 transition-colors cursor-pointer whitespace-nowrap"
                >
                  {preset.name}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* 2. Figure Caption */}
        <div className="space-y-2 bg-neutral-900/85 border border-neutral-800/90 p-3.5 rounded-2xl shadow-inner">
          <label className="text-[11px] font-bold text-neutral-200 uppercase tracking-wider block">
            Figure Caption
          </label>
          <input
            type="text"
            value={block.caption || ''}
            onChange={(e) => onUpdateBlock(block.id, { caption: e.target.value })}
            placeholder="Add descriptive figure caption..."
            className="w-full bg-black border border-neutral-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-indigo-500"
          />
        </div>

        {/* 2b. Associated Source / Link */}
        <div className="space-y-2 bg-neutral-900/85 border border-neutral-800/90 p-3.5 rounded-2xl shadow-inner">
          <label className="text-[11px] font-bold text-neutral-200 uppercase tracking-wider block">
            Associated Source Link
          </label>
          <input
            type="url"
            value={block.sourceUrl || ''}
            onChange={(e) => onUpdateBlock(block.id, { sourceUrl: e.target.value })}
            placeholder="https://source-page.com/..."
            className="w-full bg-black border border-neutral-800 rounded-xl px-3 py-2 text-xs text-white font-mono focus:outline-none focus:border-indigo-500"
          />
          <input
            type="text"
            value={block.sourceTitle || ''}
            onChange={(e) => onUpdateBlock(block.id, { sourceTitle: e.target.value })}
            placeholder="Source title or domain label..."
            className="w-full bg-black border border-neutral-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-indigo-500"
          />
        </div>

        {/* 3. Image Width & Aspect Ratio */}
        <div className="space-y-3 bg-neutral-900/85 border border-neutral-800/90 p-3.5 rounded-2xl shadow-inner">
          <div className="flex items-center justify-between">
            <label className="text-[11px] font-bold text-neutral-200 uppercase tracking-wider block">
              Image Width
            </label>
            <span className="text-xs font-mono font-bold text-indigo-400">
              {block.imageWidth || 400}px
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            {[200, 400, 600, 800].map((w) => (
              <button
                key={w}
                type="button"
                onClick={() => onUpdateBlock(block.id, { imageWidth: w })}
                className={`flex-1 py-1.5 text-xs rounded-xl font-bold transition-colors cursor-pointer border whitespace-nowrap ${
                  (block.imageWidth || 400) === w
                    ? 'bg-indigo-600 text-white border-indigo-500 shadow-md'
                    : 'bg-black text-neutral-400 border-neutral-800 hover:text-white'
                }`}
              >
                {w === 200 ? '25%' : w === 400 ? '50%' : w === 600 ? '75%' : '100%'}
              </button>
            ))}
          </div>

          <input
            type="range"
            min={150}
            max={800}
            step={10}
            value={block.imageWidth || 400}
            onChange={(e) => {
              const newW = parseInt(e.target.value, 10);
              const updates: Partial<ContentBlock> = { imageWidth: newW, blockWidthPx: newW };
              if (block.lockAspectRatio) {
                const currentW = block.imageWidth || 400;
                const currentH = block.blockHeightPx || Math.round(currentW / 1.777);
                const ratio = block.aspectRatio || currentW / currentH;
                updates.blockHeightPx = Math.round(newW / ratio);
              }
              onUpdateBlock(block.id, updates);
            }}
            className="w-full accent-indigo-500 cursor-pointer"
          />

          <div className="flex items-center justify-between pt-2 border-t border-neutral-800">
            <label className="text-xs font-bold text-neutral-300 flex items-center gap-1.5 cursor-pointer">
              {block.lockAspectRatio ? (
                <Lock className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              ) : (
                <Unlock className="w-3.5 h-3.5 text-neutral-400 shrink-0" />
              )}
              <span>Maintain Aspect Ratio</span>
            </label>
            <input
              type="checkbox"
              checked={block.lockAspectRatio ?? false}
              onChange={(e) => {
                const currentW = block.imageWidth || 400;
                const currentH = block.blockHeightPx || Math.round(currentW / 1.777);
                onUpdateBlock(block.id, {
                  lockAspectRatio: e.target.checked,
                  aspectRatio: currentW / currentH,
                });
              }}
              className="rounded bg-black border-neutral-700 text-amber-500 focus:ring-0 cursor-pointer"
            />
          </div>
        </div>

        {/* 4. Text Wrap & Alignment */}
        <div className="space-y-3 bg-neutral-900/85 border border-neutral-800/90 p-3.5 rounded-2xl shadow-inner">
          <label className="text-[11px] font-bold text-neutral-200 uppercase tracking-wider block">
            Text Wrap & Alignment
          </label>
          <select
            value={block.imageWrap || 'none'}
            onChange={(e) =>
              onUpdateBlock(block.id, {
                imageWrap: e.target.value as ContentBlock['imageWrap'],
              })
            }
            className="w-full bg-black border border-neutral-800 text-white rounded-xl px-3 py-2 text-xs font-semibold focus:outline-none focus:border-indigo-500 cursor-pointer"
          >
            <option value="none">none (Full Width Block)</option>
            <option value="left">left (Float Left, Wrap Text Right)</option>
            <option value="center">center (Centered, No Wrap)</option>
            <option value="right">right (Float Right, Wrap Text Left)</option>
          </select>

          <div className="grid grid-cols-2 gap-2">
            {[
              { id: 'none', label: 'Full Width', icon: <Maximize2 className="w-3.5 h-3.5 shrink-0" /> },
              { id: 'left', label: 'Float Left', icon: <AlignLeft className="w-3.5 h-3.5 shrink-0" /> },
              { id: 'center', label: 'Centered', icon: <AlignCenter className="w-3.5 h-3.5 shrink-0" /> },
              { id: 'right', label: 'Float Right', icon: <AlignRight className="w-3.5 h-3.5 shrink-0" /> },
            ].map((mode) => (
              <button
                key={mode.id}
                type="button"
                onClick={() =>
                  onUpdateBlock(block.id, {
                    imageWrap: mode.id as ContentBlock['imageWrap'],
                  })
                }
                className={`flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-xl text-xs font-bold cursor-pointer transition-colors border whitespace-nowrap ${
                  (block.imageWrap || 'none') === mode.id
                    ? 'bg-indigo-600 text-white border-indigo-500 shadow-md'
                    : 'bg-black border-neutral-800 text-neutral-400 hover:text-white hover:bg-neutral-800'
                }`}
              >
                {mode.icon}
                <span>{mode.label}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Compact Thumbnail Preview */}
        {block.imageUrl && (
          <div className="space-y-2 bg-neutral-900/85 border border-neutral-800/90 p-3.5 rounded-2xl shadow-inner">
            <label className="text-[11px] font-bold text-neutral-400 uppercase tracking-wider block">
              Thumbnail Preview
            </label>
            <div className="p-2 bg-black rounded-xl border border-neutral-800 text-center">
              <SmartImage
                src={block.imageUrl}
                alt={block.caption || 'Preview'}
                sourceUrl={block.sourceUrl}
                sourceTitle={block.sourceTitle}
                className="max-h-28 mx-auto object-contain rounded-lg shadow-md"
              />
              {block.caption && (
                <p className="text-[11px] text-neutral-400 italic mt-1.5 truncate">
                  {block.caption}
                </p>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Floating Box Footer */}
      <div className="px-4 py-3 border-t border-white/[0.08] bg-[#181b23]/95 flex items-center justify-between gap-2 shrink-0">
        <button
          type="button"
          onClick={() => {
            onDeleteBlock(block.id);
            onClose();
          }}
          className="px-3 py-1.5 bg-rose-950/80 hover:bg-rose-900 text-rose-300 rounded-xl text-xs font-bold border border-rose-800/60 cursor-pointer transition-colors flex items-center gap-1.5 whitespace-nowrap"
        >
          <Trash2 className="w-3.5 h-3.5 shrink-0" />
          <span>Delete</span>
        </button>
        <button
          type="button"
          onClick={onClose}
          className="px-4 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-xs font-bold cursor-pointer transition-colors shadow-lg whitespace-nowrap"
        >
          Done
        </button>
      </div>
    </div>
  );
};
