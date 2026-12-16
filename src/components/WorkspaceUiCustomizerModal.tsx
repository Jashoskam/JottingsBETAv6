import React, { useState } from 'react';
import {
  X,
  SlidersHorizontal,
  Type,
  LayoutGrid,
  Sparkles,
  RotateCcw,
  Check,
  AlignLeft,
  AlignCenter,
  AlignRight,
  Eye,
  EyeOff,
  Save,
  ShieldCheck,
} from 'lucide-react';
import { DocumentCanvasStyleConfig, DocumentHeaderConfig } from '../types';
import {
  DEFAULT_CANVAS_STYLE,
  DEFAULT_HEADER_CONFIG,
  saveWorkspaceUiDefaults,
} from '../utils/editorCraftConfig';
import { FONT_LIBRARY, ensureFontLoaded } from '../lib/fonts';

interface WorkspaceUiCustomizerModalProps {
  isOpen: boolean;
  onClose: () => void;
  headerConfig: DocumentHeaderConfig;
  canvasStyle: DocumentCanvasStyleConfig;
  onUpdateHeaderConfig: (patch: Partial<DocumentHeaderConfig>) => void;
  onUpdateCanvasStyle: (patch: Partial<DocumentCanvasStyleConfig>) => void;
  onResetAll: () => void;
  isRulerVisible?: boolean;
  onToggleRuler?: () => void;
  showBlockBorders?: boolean;
  onToggleBlockBorders?: () => void;
  initialTab?: 'header' | 'widgets' | 'surface';
}

export const WorkspaceUiCustomizerModal: React.FC<WorkspaceUiCustomizerModalProps> = ({
  isOpen,
  onClose,
  headerConfig,
  canvasStyle,
  onUpdateHeaderConfig,
  onUpdateCanvasStyle,
  onResetAll,
  isRulerVisible,
  onToggleRuler,
  showBlockBorders,
  onToggleBlockBorders,
  initialTab = 'header',
}) => {
  const [activeTab, setActiveTab] = useState<'header' | 'widgets' | 'surface'>(initialTab);
  const [savedDefaultToast, setSavedDefaultToast] = useState(false);

  if (!isOpen) return null;

  const handleSaveAsDefault = () => {
    saveWorkspaceUiDefaults({
      headerConfig,
      canvasStyle,
    });
    setSavedDefaultToast(true);
    setTimeout(() => setSavedDefaultToast(false), 2000);
  };

  const ToggleRow: React.FC<{
    label: string;
    description: string;
    checked: boolean;
    onChange: () => void;
  }> = ({ label, description, checked, onChange }) => (
    <button
      type="button"
      onClick={onChange}
      className="w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl border border-slate-200 dark:border-neutral-800 bg-slate-50/80 dark:bg-neutral-900/60 hover:border-indigo-400/70 dark:hover:border-indigo-500/60 text-left transition-colors cursor-pointer"
    >
      <div className="min-w-0">
        <div className="text-xs font-semibold text-slate-900 dark:text-white">{label}</div>
        <div className="text-[10.5px] text-slate-500 dark:text-neutral-400 leading-snug">
          {description}
        </div>
      </div>
      <div
        className={`w-9 h-5 rounded-full transition-colors relative shrink-0 ${
          checked ? 'bg-indigo-600' : 'bg-slate-300 dark:bg-neutral-700'
        }`}
      >
        <span
          className={`absolute top-0.5 w-4 h-4 rounded-full bg-white shadow-xs transition-transform ${
            checked ? 'translate-x-4' : 'translate-x-0.5'
          }`}
        />
      </div>
    </button>
  );

  return (
    <div
      className="fixed inset-0 z-[75] pointer-events-none flex justify-end"
      data-preserve-editor-focus="true"
    >
      {/* Subtle click-away backdrop that lets users watch live document edits */}
      <div
        onClick={onClose}
        className="fixed inset-0 bg-black/20 backdrop-blur-[1px] pointer-events-auto"
      />

      <aside className="relative z-10 w-full max-w-[390px] h-full bg-white/98 dark:bg-[#11131a]/98 border-l border-slate-200 dark:border-neutral-800 shadow-2xl flex flex-col pointer-events-auto text-slate-900 dark:text-white animate-in slide-in-from-right duration-200">
        {/* Header */}
        <div className="px-4 py-3 border-b border-slate-200 dark:border-neutral-800 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="p-1.5 rounded-xl bg-indigo-500/15 border border-indigo-500/35 text-indigo-600 dark:text-indigo-400">
              <SlidersHorizontal className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-bold truncate">Page &amp; UI Craft Studio</h2>
              <p className="text-[10.5px] text-slate-500 dark:text-neutral-400 truncate">
                Customize header, widgets &amp; page chrome live
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-neutral-800 cursor-pointer"
            aria-label="Close UI Craft Studio"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Section Tabs */}
        <div className="px-4 pt-2.5 pb-2 border-b border-slate-200 dark:border-neutral-800 flex items-center gap-1.5 shrink-0">
          {[
            { id: 'header', label: 'Heading', icon: Type },
            { id: 'widgets', label: 'UI Controls', icon: LayoutGrid },
            { id: 'surface', label: 'Page Surface', icon: Sparkles },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id as any)}
                className={`flex-1 py-1.5 px-2 rounded-lg text-[11px] font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                  active
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'bg-slate-100 dark:bg-neutral-900 text-slate-600 dark:text-neutral-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Scrollable Controls */}
        <div className="flex-1 overflow-y-auto custom-scrollbar p-4 space-y-4">
          {activeTab === 'header' && (
            <>
              {/* Placement */}
              <div className="space-y-1.5">
                <label className="text-[10.5px] font-bold uppercase tracking-wider text-slate-500 dark:text-neutral-400">
                  Heading Placement
                </label>
                <div className="grid grid-cols-2 gap-1.5">
                  {[
                    { id: 'top', label: 'Top of Page' },
                    { id: 'below-cover', label: 'Below Cover' },
                    { id: 'inline-minimal', label: 'Frameless Inline' },
                    { id: 'hidden', label: 'Hidden (Clean)' },
                  ].map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() =>
                        onUpdateHeaderConfig({
                          placement: opt.id as DocumentHeaderConfig['placement'],
                        })
                      }
                      className={`px-2.5 py-2 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                        headerConfig.placement === opt.id
                          ? 'bg-indigo-600 text-white border-indigo-500'
                          : 'bg-slate-50 dark:bg-neutral-900 border-slate-200 dark:border-neutral-800 hover:border-indigo-400'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Alignment */}
              <div className="space-y-1.5">
                <label className="text-[10.5px] font-bold uppercase tracking-wider text-slate-500 dark:text-neutral-400">
                  Heading Alignment
                </label>
                <div className="grid grid-cols-3 gap-1.5">
                  {[
                    { id: 'left', label: 'Left', icon: AlignLeft },
                    { id: 'center', label: 'Center', icon: AlignCenter },
                    { id: 'right', label: 'Right', icon: AlignRight },
                  ].map((opt) => {
                    const Icon = opt.icon;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() =>
                          onUpdateHeaderConfig({
                            align: opt.id as DocumentHeaderConfig['align'],
                          })
                        }
                        className={`py-1.5 rounded-xl text-xs font-semibold border flex items-center justify-center gap-1.5 cursor-pointer ${
                          headerConfig.align === opt.id
                            ? 'bg-indigo-600 text-white border-indigo-500'
                            : 'bg-slate-50 dark:bg-neutral-900 border-slate-200 dark:border-neutral-800 hover:border-indigo-400'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5" />
                        <span>{opt.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Font Family & Weight */}
              <div className="grid grid-cols-3 gap-2">
                <label className="col-span-2 block space-y-1">
                  <span className="text-[10.5px] font-bold uppercase tracking-wider text-slate-500 dark:text-neutral-400">
                    Heading Font
                  </span>
                  <select
                    value={headerConfig.fontFamily}
                    onChange={(e) => {
                      const nextFont = e.target.value;
                      ensureFontLoaded(nextFont);
                      onUpdateHeaderConfig({ fontFamily: nextFont });
                    }}
                    className="w-full px-2.5 py-2 rounded-xl bg-slate-50 dark:bg-neutral-900 border border-slate-200 dark:border-neutral-800 text-xs focus:outline-none focus:border-indigo-500"
                  >
                    {FONT_LIBRARY.map((f) => (
                      <option key={f.name} value={f.cssValue}>
                        {f.name}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block space-y-1">
                  <span className="text-[10.5px] font-bold uppercase tracking-wider text-slate-500 dark:text-neutral-400">
                    Weight
                  </span>
                  <select
                    value={headerConfig.fontWeight}
                    onChange={(e) =>
                      onUpdateHeaderConfig({
                        fontWeight: Number(e.target.value) as DocumentHeaderConfig['fontWeight'],
                      })
                    }
                    className="w-full px-2 py-2 rounded-xl bg-slate-50 dark:bg-neutral-900 border border-slate-200 dark:border-neutral-800 text-xs focus:outline-none focus:border-indigo-500"
                  >
                    <option value={500}>Medium</option>
                    <option value={600}>Semi</option>
                    <option value={700}>Bold</option>
                    <option value={800}>Extra</option>
                    <option value={900}>Black</option>
                  </select>
                </label>
              </div>

              {/* Font Size & Min Height Sliders */}
              <div className="space-y-3 p-3 rounded-xl bg-slate-50/80 dark:bg-neutral-900/60 border border-slate-200 dark:border-neutral-800">
                <label className="block space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold">Heading Font Size</span>
                    <span className="font-mono text-indigo-600 dark:text-indigo-400">
                      {headerConfig.fontSizePx}px
                    </span>
                  </div>
                  <input
                    type="range"
                    min={20}
                    max={72}
                    value={headerConfig.fontSizePx}
                    onChange={(e) =>
                      onUpdateHeaderConfig({ fontSizePx: Number(e.target.value) })
                    }
                    className="w-full accent-indigo-600"
                  />
                </label>

                <label className="block space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold">Heading Height</span>
                    <span className="font-mono text-indigo-600 dark:text-indigo-400">
                      {headerConfig.minHeightPx}px
                    </span>
                  </div>
                  <input
                    type="range"
                    min={44}
                    max={260}
                    step={4}
                    value={headerConfig.minHeightPx}
                    onChange={(e) =>
                      onUpdateHeaderConfig({ minHeightPx: Number(e.target.value) })
                    }
                    className="w-full accent-indigo-600"
                  />
                </label>

                <div className="grid grid-cols-2 gap-3">
                  <label className="block space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-medium">Padding Y</span>
                      <span className="font-mono opacity-75">{headerConfig.paddingY}px</span>
                    </div>
                    <input
                      type="range"
                      min={4}
                      max={56}
                      value={headerConfig.paddingY}
                      onChange={(e) =>
                        onUpdateHeaderConfig({ paddingY: Number(e.target.value) })
                      }
                      className="w-full accent-indigo-600"
                    />
                  </label>
                  <label className="block space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-medium">Radius</span>
                      <span className="font-mono opacity-75">{headerConfig.borderRadiusPx}px</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={32}
                      value={headerConfig.borderRadiusPx}
                      onChange={(e) =>
                        onUpdateHeaderConfig({ borderRadiusPx: Number(e.target.value) })
                      }
                      className="w-full accent-indigo-600"
                    />
                  </label>
                </div>
              </div>

              {/* Surface Style */}
              <div className="space-y-1.5">
                <label className="text-[10.5px] font-bold uppercase tracking-wider text-slate-500 dark:text-neutral-400">
                  Heading Surface Style
                </label>
                <div className="grid grid-cols-3 gap-1.5">
                  {[
                    { id: 'card', label: 'Card' },
                    { id: 'transparent', label: 'Frameless' },
                    { id: 'glass', label: 'Glass' },
                    { id: 'accent-bar', label: 'Accent Bar' },
                    { id: 'custom', label: 'Custom' },
                  ].map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() =>
                        onUpdateHeaderConfig({
                          surface: s.id as DocumentHeaderConfig['surface'],
                        })
                      }
                      className={`py-1.5 px-2 rounded-xl text-[11px] font-semibold border cursor-pointer ${
                        headerConfig.surface === s.id
                          ? 'bg-indigo-600 text-white border-indigo-500'
                          : 'bg-slate-50 dark:bg-neutral-900 border-slate-200 dark:border-neutral-800 hover:border-indigo-400'
                      }`}
                    >
                      {s.label}
                    </button>
                  ))}
                </div>

                {headerConfig.surface === 'custom' && (
                  <div className="grid grid-cols-2 gap-2 pt-2">
                    <label className="flex items-center justify-between px-2.5 py-1.5 rounded-xl bg-slate-50 dark:bg-neutral-900 border border-slate-200 dark:border-neutral-800 text-xs">
                      <span>Fill</span>
                      <input
                        type="color"
                        value={headerConfig.customBgColor || '#1e1b4b'}
                        onChange={(e) =>
                          onUpdateHeaderConfig({ customBgColor: e.target.value })
                        }
                        className="w-6 h-6 rounded cursor-pointer bg-transparent border-0"
                      />
                    </label>
                    <label className="flex items-center justify-between px-2.5 py-1.5 rounded-xl bg-slate-50 dark:bg-neutral-900 border border-slate-200 dark:border-neutral-800 text-xs">
                      <span>Text</span>
                      <input
                        type="color"
                        value={headerConfig.customTextColor || '#ffffff'}
                        onChange={(e) =>
                          onUpdateHeaderConfig({ customTextColor: e.target.value })
                        }
                        className="w-6 h-6 rounded cursor-pointer bg-transparent border-0"
                      />
                    </label>
                  </div>
                )}

                <div className="pt-1">
                  <ToggleRow
                    label="Heading Border"
                    description="Show subtle border around the heading container"
                    checked={headerConfig.showBorder}
                    onChange={() =>
                      onUpdateHeaderConfig({ showBorder: !headerConfig.showBorder })
                    }
                  />
                </div>
              </div>
            </>
          )}

          {activeTab === 'widgets' && (
            <div className="space-y-2.5">
              <div className="text-[10.5px] font-bold uppercase tracking-wider text-slate-500 dark:text-neutral-400">
                Header Action Buttons (Add or Remove)
              </div>
              <ToggleRow
                label="Export PDF Button"
                description="Show or hide the Export PDF action on the heading bar"
                checked={headerConfig.showExportPdf}
                onChange={() =>
                  onUpdateHeaderConfig({ showExportPdf: !headerConfig.showExportPdf })
                }
              />
              <ToggleRow
                label="Add / Edit Cover Button"
                description="Show or hide the Cover banner button on the heading bar"
                checked={headerConfig.showAddCover}
                onChange={() =>
                  onUpdateHeaderConfig({ showAddCover: !headerConfig.showAddCover })
                }
              />
              <ToggleRow
                label="Quick Read / Edit Button"
                description="Add a 1-click Read/Edit switcher right inside the heading"
                checked={headerConfig.showQuickReadToggle}
                onChange={() =>
                  onUpdateHeaderConfig({
                    showQuickReadToggle: !headerConfig.showQuickReadToggle,
                  })
                }
              />
              <ToggleRow
                label="Live Word Count & Read Time"
                description="Display compact word count and reading time below title"
                checked={headerConfig.showWordCount}
                onChange={() =>
                  onUpdateHeaderConfig({ showWordCount: !headerConfig.showWordCount })
                }
              />
              <ToggleRow
                label="Author & Updated Date"
                description="Show author name and last modified date under title"
                checked={headerConfig.showAuthorDate}
                onChange={() =>
                  onUpdateHeaderConfig({ showAuthorDate: !headerConfig.showAuthorDate })
                }
              />

              <div className="pt-2 text-[10.5px] font-bold uppercase tracking-wider text-slate-500 dark:text-neutral-400">
                Workspace Chrome &amp; Bars
              </div>
              <ToggleRow
                label="Tags & Properties Strip"
                description="Show or hide the document tags & metadata row"
                checked={headerConfig.showPropertiesBar}
                onChange={() =>
                  onUpdateHeaderConfig({ showPropertiesBar: !headerConfig.showPropertiesBar })
                }
              />
              <ToggleRow
                label="Floating Sidebar Pills"
                description="Show floating Sources / Tools pills when sidebars are closed"
                checked={canvasStyle.showFloatingSidebarPills}
                onChange={() =>
                  onUpdateCanvasStyle({
                    showFloatingSidebarPills: !canvasStyle.showFloatingSidebarPills,
                  })
                }
              />
              {onToggleRuler && (
                <ToggleRow
                  label="Top Document Ruler"
                  description="Show or hide the horizontal margin & width ruler"
                  checked={Boolean(isRulerVisible)}
                  onChange={onToggleRuler}
                />
              )}
              {onToggleBlockBorders && (
                <ToggleRow
                  label="Idle Block Borders"
                  description="Turn off for clean paper look (focused block still outlines)"
                  checked={Boolean(showBlockBorders)}
                  onChange={onToggleBlockBorders}
                />
              )}
            </div>
          )}

          {activeTab === 'surface' && (
            <div className="space-y-4">
              <div className="space-y-3 p-3 rounded-xl bg-slate-50/80 dark:bg-neutral-900/60 border border-slate-200 dark:border-neutral-800">
                <label className="block space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold">Space Between Blocks</span>
                    <span className="font-mono text-indigo-600 dark:text-indigo-400">
                      {canvasStyle.blockGapPx}px
                    </span>
                  </div>
                  <input
                    type="range"
                    min={4}
                    max={44}
                    value={canvasStyle.blockGapPx}
                    onChange={(e) =>
                      onUpdateCanvasStyle({ blockGapPx: Number(e.target.value) })
                    }
                    className="w-full accent-indigo-600"
                  />
                </label>

                <label className="block space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold">Page Top/Bottom Padding</span>
                    <span className="font-mono text-indigo-600 dark:text-indigo-400">
                      {canvasStyle.pagePaddingY}px
                    </span>
                  </div>
                  <input
                    type="range"
                    min={10}
                    max={64}
                    value={canvasStyle.pagePaddingY}
                    onChange={(e) =>
                      onUpdateCanvasStyle({ pagePaddingY: Number(e.target.value) })
                    }
                    className="w-full accent-indigo-600"
                  />
                </label>

                <label className="block space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold">Page Corner Radius</span>
                    <span className="font-mono text-indigo-600 dark:text-indigo-400">
                      {canvasStyle.pageRadiusPx}px
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={32}
                    value={canvasStyle.pageRadiusPx}
                    onChange={(e) =>
                      onUpdateCanvasStyle({ pageRadiusPx: Number(e.target.value) })
                    }
                    className="w-full accent-indigo-600"
                  />
                </label>
              </div>

              <div className="space-y-1.5">
                <label className="text-[10.5px] font-bold uppercase tracking-wider text-slate-500 dark:text-neutral-400">
                  Page Paper Shadow
                </label>
                <div className="grid grid-cols-3 gap-1.5">
                  {(['none', 'soft', 'elevated'] as const).map((sh) => (
                    <button
                      key={sh}
                      type="button"
                      onClick={() => onUpdateCanvasStyle({ paperShadow: sh })}
                      className={`py-1.5 rounded-xl text-xs font-semibold capitalize border cursor-pointer ${
                        canvasStyle.paperShadow === sh
                          ? 'bg-indigo-600 text-white border-indigo-500'
                          : 'bg-slate-50 dark:bg-neutral-900 border-slate-200 dark:border-neutral-800'
                      }`}
                    >
                      {sh}
                    </button>
                  ))}
                </div>
              </div>

              <ToggleRow
                label="Page Outer Border"
                description="Show subtle outline around the document sheet"
                checked={canvasStyle.showPageBorder}
                onChange={() =>
                  onUpdateCanvasStyle({ showPageBorder: !canvasStyle.showPageBorder })
                }
              />

              <div className="p-3 rounded-xl bg-slate-50/80 dark:bg-neutral-900/60 border border-slate-200 dark:border-neutral-800 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold">Custom Paper Tint</span>
                  {canvasStyle.customPaperBg && (
                    <button
                      type="button"
                      onClick={() => onUpdateCanvasStyle({ customPaperBg: undefined })}
                      className="text-[10.5px] text-indigo-500 hover:underline cursor-pointer"
                    >
                      Clear Tint
                    </button>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  {['#ffffff', '#faf8f3', '#f4f7fb', '#0a0a0c', '#10141f', '#121512'].map(
                    (swatch) => (
                      <button
                        key={swatch}
                        type="button"
                        onClick={() => onUpdateCanvasStyle({ customPaperBg: swatch })}
                        style={{ backgroundColor: swatch }}
                        className={`w-6 h-6 rounded-lg border border-slate-300 dark:border-neutral-700 cursor-pointer ${
                          canvasStyle.customPaperBg === swatch ? 'ring-2 ring-indigo-500' : ''
                        }`}
                        title={swatch}
                      />
                    )
                  )}
                  <input
                    type="color"
                    value={canvasStyle.customPaperBg || '#ffffff'}
                    onChange={(e) => onUpdateCanvasStyle({ customPaperBg: e.target.value })}
                    className="w-7 h-6 rounded border-0 bg-transparent cursor-pointer"
                    title="Pick any paper color"
                  />
                </div>
              </div>

              <div className="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/25 flex items-start gap-2 text-[11px] text-emerald-700 dark:text-emerald-300">
                <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" />
                <span>
                  Guardrails active: spacing and font sizes stay within readable bounds, and hidden headers always keep a subtle restore hover pill.
                </span>
              </div>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-4 py-3 border-t border-slate-200 dark:border-neutral-800 bg-slate-50/90 dark:bg-neutral-950/90 flex items-center justify-between gap-2 shrink-0">
          <button
            type="button"
            onClick={onResetAll}
            className="px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-neutral-800 hover:bg-slate-200/70 dark:hover:bg-neutral-800 text-xs font-semibold flex items-center gap-1 cursor-pointer"
            title="Reset Header & Page UI back to factory defaults"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset</span>
          </button>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleSaveAsDefault}
              className="px-2.5 py-1.5 rounded-xl border border-indigo-500/40 bg-indigo-500/10 hover:bg-indigo-500/20 text-indigo-700 dark:text-indigo-300 text-xs font-semibold flex items-center gap-1 cursor-pointer"
              title="Use these UI preferences by default for other notes"
            >
              {savedDefaultToast ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-500" />
                  <span>Saved Default</span>
                </>
              ) : (
                <>
                  <Save className="w-3.5 h-3.5" />
                  <span>Set Default</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold cursor-pointer"
            >
              Done
            </button>
          </div>
        </div>
      </aside>
    </div>
  );
};
