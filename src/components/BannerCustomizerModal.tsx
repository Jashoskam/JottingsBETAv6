import React, { useState, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import {
  X,
  Upload,
  Sparkles,
  Check,
  Shuffle,
  Sun,
  Moon,
  Link2,
  RotateCcw,
} from 'lucide-react';
import { ContentBlock } from '../types';
import {
  LIGHT_GRAINY_PALETTES,
  DARK_GRAINY_PALETTES,
  generateRandomGrainyBanner,
  getDefaultGrainyBanner,
  getPresetGrainyBannerUrl,
  getBannerVisualStyles,
  isDocumentLightTheme,
  type BannerToneMode,
} from '../utils/grainyBannerGenerator';

interface BannerCustomizerModalProps {
  isOpen: boolean;
  onClose: () => void;
  documentTitle: string;
  bannerBlock?: ContentBlock;
  onSaveBanner: (bannerData: Partial<ContentBlock>) => void;
}

const ACCENT_COLORS = [
  '#0284c7',
  '#38bdf8',
  '#6366f1',
  '#10b981',
  '#f43f5e',
  '#f59e0b',
  '#8b5cf6',
  '#64748b',
  '#0f172a',
  '#ffffff',
];

export const BannerCustomizerModal: React.FC<BannerCustomizerModalProps> = ({
  isOpen,
  onClose,
  documentTitle,
  bannerBlock,
  onSaveBanner,
}) => {
  const isAppLight = isDocumentLightTheme();

  const initialTone: BannerToneMode =
    bannerBlock?.bannerBgOverlay === 'light' || bannerBlock?.bannerBgOverlay === 'frost'
      ? 'light'
      : bannerBlock?.bannerBgOverlay &&
        ['dark', 'indigo', 'cyan', 'emerald', 'rose', 'amber', 'violet'].includes(
          bannerBlock.bannerBgOverlay
        )
      ? 'dark'
      : isAppLight
      ? 'light'
      : 'dark';

  const [toneTab, setToneTab] = useState<BannerToneMode>(initialTone);
  const [imageUrl, setImageUrl] = useState(
    bannerBlock?.imageUrl && !bannerBlock.imageUrl.includes('images.unsplash.com/photo-1618005182384')
      ? bannerBlock.imageUrl
      : getDefaultGrainyBanner(initialTone === 'light').url
  );
  const [customUrlInput, setCustomUrlInput] = useState(
    bannerBlock?.imageUrl && !bannerBlock.imageUrl.startsWith('data:')
      ? bannerBlock.imageUrl
      : ''
  );
  const [activePaletteId, setActivePaletteId] = useState<string | null>(null);
  const [bannerTitle, setBannerTitle] = useState(bannerBlock?.bannerTitle || documentTitle);
  const [useCustomSummary, setUseCustomSummary] = useState(
    bannerBlock?.useCustomSummary ?? Boolean(bannerBlock?.customSummary)
  );
  const [customSummary, setCustomSummary] = useState(
    bannerBlock?.customSummary || bannerBlock?.content || ''
  );

  const [bannerBorderStyle, setBannerBorderStyle] = useState<
    'solid' | 'dashed' | 'dotted' | 'double' | 'none'
  >(bannerBlock?.bannerBorderStyle || 'solid');
  const [bannerBorderColor, setBannerBorderColor] = useState(
    bannerBlock?.bannerBorderColor || (initialTone === 'light' ? '#0284c7' : '#38bdf8')
  );
  const [bannerBorderWidth, setBannerBorderWidth] = useState(
    bannerBlock?.bannerBorderWidth || '1px'
  );
  const [bannerBgOverlay, setBannerBgOverlay] = useState(
    bannerBlock?.bannerBgOverlay || (initialTone === 'light' ? 'light' : 'dark')
  );
  const [bannerBadgeText, setBannerBadgeText] = useState(
    bannerBlock?.bannerBadgeText || 'DOCUMENT BANNER'
  );
  const [bannerHeight, setBannerHeight] = useState<'compact' | 'standard' | 'tall'>(
    bannerBlock?.bannerHeight || 'standard'
  );
  const [bannerRadius, setBannerRadius] = useState<
    'none' | 'lg' | 'xl' | '2xl' | '3xl' | 'full'
  >(bannerBlock?.bannerRadius || '2xl');

  const fileInputRef = useRef<HTMLInputElement>(null);

  // Sync state when modal opens for a different block
  useEffect(() => {
    if (!isOpen) return;
    const appLight = isDocumentLightTheme();
    const resolvedTone: BannerToneMode =
      bannerBlock?.bannerBgOverlay === 'light' || bannerBlock?.bannerBgOverlay === 'frost'
        ? 'light'
        : bannerBlock?.bannerBgOverlay &&
          ['dark', 'indigo', 'cyan', 'emerald', 'rose', 'amber', 'violet'].includes(
            bannerBlock.bannerBgOverlay
          )
        ? 'dark'
        : appLight
        ? 'light'
        : 'dark';

    setToneTab(resolvedTone);
    setImageUrl(
      bannerBlock?.imageUrl && !bannerBlock.imageUrl.includes('images.unsplash.com/photo-1618005182384')
        ? bannerBlock.imageUrl
        : getDefaultGrainyBanner(resolvedTone === 'light').url
    );
    setCustomUrlInput(
      bannerBlock?.imageUrl && !bannerBlock.imageUrl.startsWith('data:')
        ? bannerBlock.imageUrl
        : ''
    );
    setBannerTitle(bannerBlock?.bannerTitle || documentTitle);
    setUseCustomSummary(bannerBlock?.useCustomSummary ?? Boolean(bannerBlock?.customSummary));
    setCustomSummary(bannerBlock?.customSummary || bannerBlock?.content || '');
    setBannerBorderStyle(bannerBlock?.bannerBorderStyle || 'solid');
    setBannerBorderColor(
      bannerBlock?.bannerBorderColor || (resolvedTone === 'light' ? '#0284c7' : '#38bdf8')
    );
    setBannerBorderWidth(bannerBlock?.bannerBorderWidth || '1px');
    setBannerBgOverlay(
      bannerBlock?.bannerBgOverlay || (resolvedTone === 'light' ? 'light' : 'dark')
    );
    setBannerBadgeText(bannerBlock?.bannerBadgeText || 'DOCUMENT BANNER');
    setBannerHeight(bannerBlock?.bannerHeight || 'standard');
    setBannerRadius(bannerBlock?.bannerRadius || '2xl');
  }, [isOpen, bannerBlock, documentTitle]);

  useEffect(() => {
    if (!isOpen) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setImageUrl(reader.result);
        setActivePaletteId(null);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleRandomizeGrainy = (targetMode: BannerToneMode = toneTab) => {
    const generated = generateRandomGrainyBanner(targetMode);
    setToneTab(targetMode);
    setImageUrl(generated.url);
    setActivePaletteId(generated.paletteId);
    setBannerBgOverlay(targetMode === 'light' ? 'light' : 'dark');
  };

  const handleApplyDefaultGrainy = () => {
    const generated = getDefaultGrainyBanner(isAppLight);
    setToneTab(generated.mode);
    setImageUrl(generated.url);
    setActivePaletteId(generated.paletteId);
    setBannerBgOverlay(generated.mode === 'light' ? 'light' : 'dark');
  };

  const handleSelectPreset = (paletteId: string, mode: BannerToneMode) => {
    const url = getPresetGrainyBannerUrl(paletteId);
    setToneTab(mode);
    setImageUrl(url);
    setActivePaletteId(paletteId);
    setBannerBgOverlay(mode === 'light' ? 'light' : 'dark');
  };

  const handleApplyCustomUrl = () => {
    const trimmed = customUrlInput.trim();
    if (!trimmed) return;
    setImageUrl(trimmed);
    setActivePaletteId(null);
  };

  const handleSave = () => {
    onSaveBanner({
      imageUrl,
      bannerTitle,
      useCustomSummary,
      customSummary: useCustomSummary ? customSummary : undefined,
      content: useCustomSummary ? customSummary : bannerBlock?.content || customSummary,
      bannerBorderStyle,
      bannerBorderColor,
      bannerBorderWidth,
      bannerBgOverlay,
      bannerBadgeText,
      bannerHeight,
      bannerRadius,
    });
    onClose();
  };

  const visual = getBannerVisualStyles(
    { imageUrl, bannerBgOverlay, bannerBorderColor },
    isAppLight
  );

  const radiusClass =
    bannerRadius === 'none'
      ? 'rounded-none'
      : bannerRadius === 'lg'
      ? 'rounded-lg'
      : bannerRadius === 'xl'
      ? 'rounded-xl'
      : bannerRadius === '3xl'
      ? 'rounded-3xl'
      : bannerRadius === 'full'
      ? 'rounded-[36px]'
      : 'rounded-2xl';

  const activePalettes = toneTab === 'light' ? LIGHT_GRAINY_PALETTES : DARK_GRAINY_PALETTES;

  const modalContent = (
    <div
      className="fixed inset-0 z-[9990] flex items-center justify-center bg-slate-950/60 dark:bg-black/80 backdrop-blur-sm p-4 sm:p-6 overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl bg-white dark:bg-[#111318] border border-slate-200 dark:border-neutral-800 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh] my-auto text-slate-900 dark:text-white"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 dark:border-neutral-800 flex items-center justify-between bg-slate-50/80 dark:bg-[#0d0f14] shrink-0">
          <div className="flex items-center gap-2.5">
            <Sparkles className="w-4 h-4 text-sky-600 dark:text-cyan-400" />
            <h2 className="text-base font-bold text-slate-900 dark:text-white tracking-tight">
              Customize Banner Box &amp; Style
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-200/70 dark:text-neutral-400 dark:hover:text-white dark:hover:bg-neutral-800 transition-colors cursor-pointer"
            aria-label="Close banner customizer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="p-6 overflow-y-auto space-y-6 custom-scrollbar flex-1">
          {/* Live Banner Preview */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-neutral-400">
                Live Banner Preview
              </span>
              <span className="text-[11px] text-slate-500 dark:text-neutral-400">
                {visual.isLightSurface ? 'Light Grainy Surface · Dark Ink' : 'Dark Grainy Surface · Light Ink'}
              </span>
            </div>
            <div
              className={`relative w-full overflow-hidden shadow-lg transition-all duration-300 ${radiusClass}`}
              style={{
                height:
                  bannerHeight === 'compact'
                    ? '148px'
                    : bannerHeight === 'tall'
                    ? '240px'
                    : '188px',
                borderStyle: bannerBorderStyle,
                borderColor: bannerBorderStyle !== 'none' ? bannerBorderColor : 'transparent',
                borderWidth: bannerBorderStyle !== 'none' ? bannerBorderWidth : '0px',
              }}
            >
              <img
                src={visual.resolvedImageUrl}
                alt="Banner preview"
                className="w-full h-full object-cover"
              />
              <div
                data-keep-dark={visual.isLightSurface ? undefined : 'true'}
                className={`absolute inset-0 p-5 flex flex-col justify-end ${visual.overlayClass}`}
              >
                <div className="space-y-1.5 max-w-xl">
                  <span
                    className="inline-block text-[10px] font-bold uppercase tracking-widest px-2.5 py-0.5 rounded-md border backdrop-blur-sm"
                    style={visual.badgeStyle}
                  >
                    {bannerBadgeText || 'DOCUMENT BANNER'}
                  </span>
                  <h3 className={`text-xl font-extrabold tracking-tight leading-snug ${visual.titleClass}`}>
                    {bannerTitle || documentTitle}
                  </h3>
                  <p className={`text-xs line-clamp-2 leading-relaxed ${visual.summaryClass}`}>
                    {useCustomSummary && customSummary
                      ? customSummary
                      : 'Document overview and highlights appear here with full contrast in both light and dark themes.'}
                  </p>
                </div>
              </div>

              {/* Floating Quick Actions inside preview */}
              <div className="absolute top-3 right-3 flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => handleRandomizeGrainy(toneTab)}
                  data-keep-dark={visual.isLightSurface ? undefined : 'true'}
                  className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold backdrop-blur-md border transition-colors cursor-pointer whitespace-nowrap ${
                    visual.isLightSurface
                      ? 'bg-white/85 hover:bg-white text-slate-900 border-slate-300/80 shadow-xs'
                      : 'bg-slate-950/75 hover:bg-slate-900 text-white border-white/20 shadow-md'
                  }`}
                >
                  <Shuffle className="w-3.5 h-3.5" />
                  <span>Randomize</span>
                </button>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  data-keep-dark={visual.isLightSurface ? undefined : 'true'}
                  className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold backdrop-blur-md border transition-colors cursor-pointer whitespace-nowrap ${
                    visual.isLightSurface
                      ? 'bg-white/85 hover:bg-white text-slate-900 border-slate-300/80 shadow-xs'
                      : 'bg-slate-950/75 hover:bg-slate-900 text-white border-white/20 shadow-md'
                  }`}
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Import</span>
                </button>
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handleFileUpload}
                className="hidden"
              />
            </div>
          </div>

          {/* Procedural Grainy Generator & Presets */}
          <div className="space-y-3 p-4 rounded-xl bg-slate-50 dark:bg-neutral-900/60 border border-slate-200 dark:border-neutral-800">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setToneTab('light')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    toneTab === 'light'
                      ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-950'
                      : 'bg-white dark:bg-neutral-900 text-slate-700 dark:text-neutral-300 border border-slate-200 dark:border-neutral-700 hover:bg-slate-100 dark:hover:bg-neutral-800'
                  }`}
                >
                  <Sun className="w-3.5 h-3.5" />
                  <span>Light Grainy</span>
                </button>
                <button
                  type="button"
                  onClick={() => setToneTab('dark')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    toneTab === 'dark'
                      ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-950'
                      : 'bg-white dark:bg-neutral-900 text-slate-700 dark:text-neutral-300 border border-slate-200 dark:border-neutral-700 hover:bg-slate-100 dark:hover:bg-neutral-800'
                  }`}
                >
                  <Moon className="w-3.5 h-3.5" />
                  <span>Dark Grainy</span>
                </button>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => handleRandomizeGrainy(toneTab)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-sky-600 hover:bg-sky-500 text-white transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Shuffle className="w-3.5 h-3.5" />
                  <span>New Random Grain</span>
                </button>
                <button
                  type="button"
                  onClick={handleApplyDefaultGrainy}
                  title="Reset to default grainy banner for active theme"
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-white dark:bg-neutral-900 border border-slate-200 dark:border-neutral-700 text-slate-700 dark:text-neutral-300 hover:bg-slate-100 dark:hover:bg-neutral-800 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Default</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
              {activePalettes.map((palette) => {
                const isSelected = activePaletteId === palette.id;
                return (
                  <button
                    key={palette.id}
                    type="button"
                    onClick={() => handleSelectPreset(palette.id, palette.mode)}
                    className={`group text-left p-2 rounded-xl border transition-all cursor-pointer ${
                      isSelected
                        ? 'border-sky-500 bg-sky-50/70 dark:bg-sky-950/30 ring-1 ring-sky-500/40'
                        : 'border-slate-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 hover:border-slate-300 dark:hover:border-neutral-700'
                    }`}
                  >
                    <div
                      className="h-9 w-full rounded-lg mb-1.5 border border-black/10 dark:border-white/10"
                      style={{
                        background: `radial-gradient(circle at 25% 30%, ${palette.previewSwatches[1]}, transparent 65%), radial-gradient(circle at 75% 70%, ${palette.previewSwatches[2]}, transparent 65%), ${palette.previewSwatches[0]}`,
                      }}
                    />
                    <div className="text-[11px] font-semibold text-slate-800 dark:text-neutral-200 truncate">
                      {palette.name}
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Import via Image URL */}
            <div className="flex items-center gap-2 pt-1">
              <div className="relative flex-1">
                <Link2 className="w-3.5 h-3.5 text-slate-400 dark:text-neutral-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="url"
                  value={customUrlInput}
                  onChange={(e) => setCustomUrlInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleApplyCustomUrl();
                    }
                  }}
                  placeholder="Or paste custom image URL and press Apply..."
                  className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-white dark:bg-neutral-950 border border-slate-200 dark:border-neutral-800 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-neutral-500 focus:outline-none focus:border-sky-500"
                />
              </div>
              <button
                type="button"
                onClick={handleApplyCustomUrl}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-200 hover:bg-slate-300 dark:bg-neutral-800 dark:hover:bg-neutral-700 text-slate-800 dark:text-white transition-colors cursor-pointer shrink-0"
              >
                Apply URL
              </button>
            </div>
          </div>

          {/* Banner Frame, Surface & Typography Controls */}
          <div className="space-y-4 p-4 rounded-xl bg-slate-50 dark:bg-neutral-900/60 border border-slate-200 dark:border-neutral-800">
            <h3 className="text-xs font-bold text-slate-800 dark:text-neutral-200 uppercase tracking-wider">
              Frame, Contrast Scrim &amp; Layout
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-neutral-400 mb-1">
                  Border Style
                </label>
                <select
                  value={bannerBorderStyle}
                  onChange={(e) => setBannerBorderStyle(e.target.value as any)}
                  className="w-full px-3 py-2 bg-white dark:bg-neutral-950 border border-slate-200 dark:border-neutral-800 rounded-lg text-xs text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
                >
                  <option value="solid">Solid Line</option>
                  <option value="dashed">Dashed Line</option>
                  <option value="dotted">Dotted Line</option>
                  <option value="double">Double Line</option>
                  <option value="none">No Border</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-neutral-400 mb-1">
                  Border Thickness
                </label>
                <select
                  value={bannerBorderWidth}
                  onChange={(e) => setBannerBorderWidth(e.target.value)}
                  className="w-full px-3 py-2 bg-white dark:bg-neutral-950 border border-slate-200 dark:border-neutral-800 rounded-lg text-xs text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
                >
                  <option value="1px">Thin (1px)</option>
                  <option value="2px">Medium (2px)</option>
                  <option value="3px">Thick (3px)</option>
                  <option value="4px">Heavy (4px)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-neutral-400 mb-1">
                  Corner Radius
                </label>
                <select
                  value={bannerRadius}
                  onChange={(e) => setBannerRadius(e.target.value as any)}
                  className="w-full px-3 py-2 bg-white dark:bg-neutral-950 border border-slate-200 dark:border-neutral-800 rounded-lg text-xs text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
                >
                  <option value="none">Sharp (0px)</option>
                  <option value="lg">Rounded LG (8px)</option>
                  <option value="xl">Rounded XL (12px)</option>
                  <option value="2xl">Rounded 2XL (16px)</option>
                  <option value="3xl">Rounded 3XL (24px)</option>
                  <option value="full">Pill Curve (36px)</option>
                </select>
              </div>
            </div>

            {/* Border Accent Color */}
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-neutral-400 mb-1.5">
                Border &amp; Badge Accent Color
              </label>
              <div className="flex items-center gap-2 flex-wrap">
                {ACCENT_COLORS.map((color) => (
                  <button
                    key={color}
                    type="button"
                    onClick={() => setBannerBorderColor(color)}
                    className={`w-6 h-6 rounded-full border transition-transform cursor-pointer ${
                      bannerBorderColor === color
                        ? 'scale-110 ring-2 ring-sky-500 ring-offset-2 ring-offset-white dark:ring-offset-[#111318]'
                        : 'border-slate-300 dark:border-neutral-700 hover:scale-105'
                    }`}
                    style={{ backgroundColor: color }}
                    title={color}
                  />
                ))}
                <input
                  type="color"
                  value={bannerBorderColor}
                  onChange={(e) => setBannerBorderColor(e.target.value)}
                  className="w-7 h-7 rounded-md cursor-pointer bg-transparent border border-slate-300 dark:border-neutral-700"
                  title="Pick custom accent color"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-neutral-400 mb-1">
                  Contrast Scrim &amp; Mode
                </label>
                <select
                  value={bannerBgOverlay}
                  onChange={(e) => setBannerBgOverlay(e.target.value)}
                  className="w-full px-3 py-2 bg-white dark:bg-neutral-950 border border-slate-200 dark:border-neutral-800 rounded-lg text-xs text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
                >
                  <option value="light">Light Airy (Dark Ink)</option>
                  <option value="frost">Light Frost (High Contrast)</option>
                  <option value="auto">Auto Match App Theme</option>
                  <option value="dark">Studio Dark (White Ink)</option>
                  <option value="indigo">Deep Indigo Scrim</option>
                  <option value="cyan">Deep Cyan Scrim</option>
                  <option value="emerald">Emerald Scrim</option>
                  <option value="rose">Crimson Rose Scrim</option>
                  <option value="amber">Amber Gold Scrim</option>
                  <option value="violet">Royal Violet Scrim</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-neutral-400 mb-1">
                  Banner Height
                </label>
                <select
                  value={bannerHeight}
                  onChange={(e) => setBannerHeight(e.target.value as any)}
                  className="w-full px-3 py-2 bg-white dark:bg-neutral-950 border border-slate-200 dark:border-neutral-800 rounded-lg text-xs text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
                >
                  <option value="compact">Compact (160px)</option>
                  <option value="standard">Standard (240px)</option>
                  <option value="tall">Tall Hero (320px)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-neutral-400 mb-1">
                  Badge Tag Label
                </label>
                <input
                  type="text"
                  value={bannerBadgeText}
                  onChange={(e) => setBannerBadgeText(e.target.value)}
                  placeholder="DOCUMENT BANNER"
                  className="w-full px-3 py-2 bg-white dark:bg-neutral-950 border border-slate-200 dark:border-neutral-800 rounded-lg text-xs text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-neutral-500 focus:outline-none focus:border-sky-500"
                />
              </div>
            </div>
          </div>

          {/* Title & Description */}
          <div className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-neutral-300 mb-1.5">
                Banner Title
              </label>
              <input
                type="text"
                value={bannerTitle}
                onChange={(e) => setBannerTitle(e.target.value)}
                placeholder="Enter banner title..."
                className="w-full px-3.5 py-2.5 bg-white dark:bg-neutral-950 border border-slate-200 dark:border-neutral-800 rounded-xl text-sm text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
              />
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-slate-700 dark:text-neutral-300">
                  Banner Subtitle / Summary
                </label>
                <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-neutral-400 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={useCustomSummary}
                    onChange={(e) => setUseCustomSummary(e.target.checked)}
                    className="rounded border-slate-300 dark:border-neutral-700 text-sky-600 focus:ring-sky-500"
                  />
                  <span>Use custom summary</span>
                </label>
              </div>
              <textarea
                value={customSummary}
                onChange={(e) => {
                  setCustomSummary(e.target.value);
                  if (!useCustomSummary) setUseCustomSummary(true);
                }}
                rows={3}
                placeholder="Write a brief overview for this document banner..."
                className="w-full px-3.5 py-2.5 bg-white dark:bg-neutral-950 border border-slate-200 dark:border-neutral-800 rounded-xl text-sm text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-neutral-500 focus:outline-none focus:border-sky-500 resize-none"
              />
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-slate-200 dark:border-neutral-800 bg-slate-50/80 dark:bg-[#0d0f14] flex items-center justify-end gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-700 dark:text-neutral-300 hover:bg-slate-200/70 dark:hover:bg-neutral-800 transition-colors cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSave}
            className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl text-xs font-bold bg-sky-600 hover:bg-sky-500 text-white shadow-sm transition-colors cursor-pointer"
          >
            <Check className="w-3.5 h-3.5" />
            <span>Save Banner</span>
          </button>
        </div>
      </div>
    </div>
  );

  if (typeof document === 'undefined') return modalContent;
  return createPortal(modalContent, document.body);
};
