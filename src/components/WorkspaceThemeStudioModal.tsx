import React, { useEffect, useState } from 'react';
import {
  Check,
  Dices,
  Palette,
  Save,
  Sliders,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { useAppTheme } from '../context/ThemeContext';
import {
  BUILTIN_WORKSPACE_THEMES,
  THEME_FONT_PAIRINGS,
  ThemeCanvasPattern,
  ThemePolarity,
  ThemeRadiusScale,
  WorkspaceTheme,
  buildWorkspaceThemeFromConfig,
} from '../lib/workspaceThemes';

interface WorkspaceThemeStudioModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const PROMPT_IDEAS = [
  'Tokyo Rain',
  'Matcha Desk',
  'Ocean Blueprint',
  'Swiss Brutalist',
  'Rosewood Study',
  'Arctic Frost',
];

const QUICK_ACCENTS = [
  '#2563eb',
  '#6366f1',
  '#0d9488',
  '#10b981',
  '#d97706',
  '#b8431b',
  '#e11d48',
  '#7c3aed',
];

const MiniWorkspaceSwatch: React.FC<{ theme: WorkspaceTheme }> = ({ theme }) => {
  const { colors, typography, radiusScale } = theme;
  const r = radiusScale === 'sharp' ? '3px' : radiusScale === 'soft' ? '8px' : '5px';

  return (
    <div
      className="w-full h-24 overflow-hidden border flex"
      style={{
        backgroundColor: colors.canvasBg,
        borderColor: colors.borderStrong,
        borderRadius: r,
      }}
    >
      {/* Mini Left Sidebar */}
      <div
        className="w-[26%] h-full p-2 flex flex-col gap-1.5 border-r shrink-0"
        style={{
          backgroundColor: colors.panelBg,
          borderColor: colors.borderSubtle,
        }}
      >
        <div className="h-1.5 w-8 rounded-xs" style={{ backgroundColor: colors.accent }} />
        <div className="h-1.5 w-full rounded-xs opacity-60" style={{ backgroundColor: colors.textMuted }} />
        <div
          className="h-2.5 w-full rounded-xs"
          style={{ backgroundColor: colors.accentSoft, border: `1px solid ${colors.accentBorder}` }}
        />
        <div className="h-1.5 w-4/5 rounded-xs opacity-45" style={{ backgroundColor: colors.textMuted }} />
      </div>

      {/* Mini Workspace Canvas + Page */}
      <div className="flex-1 h-full flex flex-col min-w-0">
        {/* Mini Top Bar */}
        <div
          className="h-4 px-2 flex items-center justify-between border-b shrink-0"
          style={{
            backgroundColor: colors.panelBg,
            borderColor: colors.borderSubtle,
          }}
        >
          <div className="flex items-center gap-1">
            <div className="h-1.5 w-6 rounded-xs" style={{ backgroundColor: colors.textSecondary, opacity: 0.7 }} />
            <div className="h-1.5 w-4 rounded-xs" style={{ backgroundColor: colors.textMuted, opacity: 0.4 }} />
          </div>
          <div
            className="h-2 w-4"
            style={{ backgroundColor: colors.accent, borderRadius: '2px' }}
          />
        </div>

        {/* Mini Page Body */}
        <div
          className="flex-1 m-1.5 p-2 flex flex-col justify-between border"
          style={{
            backgroundColor: colors.pageBg,
            borderColor: colors.borderSubtle,
            borderRadius: r,
          }}
        >
          <div className="space-y-1">
            <div
              className="text-[10px] font-bold leading-none truncate"
              style={{ color: colors.textPrimary, fontFamily: typography.displayFont }}
            >
              Architecture Notes
            </div>
            <div
              className="text-[8px] leading-tight truncate"
              style={{ color: colors.textSecondary, fontFamily: typography.bodyFont }}
            >
              Clear structure across every block.
            </div>
          </div>

          <div
            className="px-1.5 py-1 flex items-center justify-between border"
            style={{
              backgroundColor: colors.blockBg,
              borderColor: colors.accentBorder,
              borderRadius: r,
            }}
          >
            <span className="h-1 w-12 rounded-xs" style={{ backgroundColor: colors.textMuted, opacity: 0.7 }} />
            <span
              className="text-[7px] font-semibold px-1 py-0.5 leading-none"
              style={{
                backgroundColor: colors.accent,
                color: colors.accentOnSolid,
                borderRadius: '2px',
              }}
            >
              Active
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};

export const WorkspaceThemeStudioModal: React.FC<WorkspaceThemeStudioModalProps> = ({
  isOpen,
  onClose,
}) => {
  const {
    activeWorkspaceTheme,
    customThemes,
    selectWorkspaceTheme,
    previewWorkspaceTheme,
    saveCustomTheme,
    deleteCustomTheme,
  } = useAppTheme();

  const [activeTab, setActiveTab] = useState<'gallery' | 'generator'>('gallery');
  const [prompt, setPrompt] = useState('');
  const [draftName, setDraftName] = useState('');
  const [polarity, setPolarity] = useState<ThemePolarity>(activeWorkspaceTheme.polarity);
  const [accentHex, setAccentHex] = useState<string>(activeWorkspaceTheme.colors.accent);
  const [surfaceTintStrength, setSurfaceTintStrength] = useState<number>(44);
  const [fontPairingId, setFontPairingId] = useState<string>('jakarta-studio');
  const [radiusScale, setRadiusScale] = useState<ThemeRadiusScale>(activeWorkspaceTheme.radiusScale);
  const [canvasPattern, setCanvasPattern] = useState<ThemeCanvasPattern>(activeWorkspaceTheme.canvasPattern);
  const [draftTheme, setDraftTheme] = useState<WorkspaceTheme | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) {
      previewWorkspaceTheme(null);
      setDraftTheme(null);
      setSavedNotice(null);
    }
  }, [isOpen, previewWorkspaceTheme]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        previewWorkspaceTheme(null);
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose, previewWorkspaceTheme]);

  if (!isOpen) return null;

  const applyDraftLive = (nextDraft: WorkspaceTheme) => {
    setDraftTheme(nextDraft);
    setDraftName(nextDraft.name);
    setPolarity(nextDraft.polarity);
    setAccentHex(nextDraft.colors.accent);
    setRadiusScale(nextDraft.radiusScale);
    setCanvasPattern(nextDraft.canvasPattern);
    const matchedFont = THEME_FONT_PAIRINGS.find((p) => p.displayFont === nextDraft.typography.displayFont);
    if (matchedFont) setFontPairingId(matchedFont.id);
    previewWorkspaceTheme(nextDraft);
  };

  const handleGenerateFromPrompt = (customPrompt?: string) => {
    const query = (customPrompt ?? prompt).trim();
    if (customPrompt !== undefined) setPrompt(customPrompt);
    const generated = buildWorkspaceThemeFromConfig({
      prompt: query,
      surfaceTintStrength,
      seed: Date.now() + Math.floor(Math.random() * 10000),
    });
    applyDraftLive(generated);
  };

  const handleGenerateRandom = () => {
    const seed = Date.now() + Math.floor(Math.random() * 999999);
    const randomTint = 25 + (seed % 65);
    setSurfaceTintStrength(randomTint);
    const generated = buildWorkspaceThemeFromConfig({
      surfaceTintStrength: randomTint,
      seed,
    });
    setPrompt('');
    applyDraftLive(generated);
  };

  const updateDraftField = (overrides: {
    polarity?: ThemePolarity;
    accentHex?: string;
    surfaceTintStrength?: number;
    fontPairingId?: string;
    radiusScale?: ThemeRadiusScale;
    canvasPattern?: ThemeCanvasPattern;
    name?: string;
  }) => {
    const nextPolarity = overrides.polarity ?? polarity;
    const nextAccent = overrides.accentHex ?? accentHex;
    const nextTint = overrides.surfaceTintStrength ?? surfaceTintStrength;
    const nextFont = overrides.fontPairingId ?? fontPairingId;
    const nextRadius = overrides.radiusScale ?? radiusScale;
    const nextPattern = overrides.canvasPattern ?? canvasPattern;
    const nextName = overrides.name ?? (draftName || draftTheme?.name || 'Custom Studio');

    setPolarity(nextPolarity);
    setAccentHex(nextAccent);
    setSurfaceTintStrength(nextTint);
    setFontPairingId(nextFont);
    setRadiusScale(nextRadius);
    setCanvasPattern(nextPattern);
    setDraftName(nextName);

    const rebuilt = buildWorkspaceThemeFromConfig({
      id: draftTheme?.id,
      name: nextName,
      polarity: nextPolarity,
      accentHex: nextAccent,
      surfaceTintStrength: nextTint,
      fontPairingId: nextFont,
      radiusScale: nextRadius,
      canvasPattern: nextPattern,
    });
    setDraftTheme(rebuilt);
    previewWorkspaceTheme(rebuilt);
  };

  const handleSaveDraft = () => {
    const themeToSave =
      draftTheme ??
      buildWorkspaceThemeFromConfig({
        name: draftName.trim() || 'Custom Studio',
        polarity,
        accentHex,
        surfaceTintStrength,
        fontPairingId,
        radiusScale,
        canvasPattern,
      });

    const finalTheme: WorkspaceTheme = {
      ...themeToSave,
      name: draftName.trim() || themeToSave.name,
      isCustom: true,
    };

    saveCustomTheme(finalTheme, true);
    setDraftTheme(null);
    setSavedNotice(`Saved "${finalTheme.name}"`);
    setActiveTab('gallery');
    window.setTimeout(() => setSavedNotice(null), 2600);
  };

  const handleCloseClean = () => {
    previewWorkspaceTheme(null);
    setDraftTheme(null);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-[120] flex items-center justify-end bg-black/35 backdrop-blur-[2px] p-3 sm:p-4"
      onClick={handleCloseClean}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Workspace Themes and Generator"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl h-full max-h-[820px] flex flex-col overflow-hidden border shadow-2xl"
        style={{
          backgroundColor: 'var(--ws-surface)',
          borderColor: 'var(--ws-border-strong)',
          borderRadius: 'var(--ws-radius-card)',
          color: 'var(--ws-text-primary)',
        }}
      >
        {/* Header */}
        <div
          className="px-5 py-4 border-b flex items-center justify-between gap-4 shrink-0"
          style={{ borderColor: 'var(--ws-border)' }}
        >
          <div className="min-w-0">
            <h2
              className="text-base font-bold tracking-tight flex items-center gap-2"
              style={{ fontFamily: 'var(--ws-font-display)', color: 'var(--ws-text-primary)' }}
            >
              <Palette className="w-4 h-4 shrink-0" style={{ color: 'var(--ws-accent-text)' }} />
              <span>Workspace Themes</span>
            </h2>
            <p className="text-xs mt-0.5 truncate" style={{ color: 'var(--ws-text-muted)' }}>
              Active: {activeWorkspaceTheme.name} · {activeWorkspaceTheme.polarity === 'dark' ? 'Dark' : 'Light'}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div
              className="flex items-center p-0.5 border"
              style={{
                backgroundColor: 'var(--ws-surface-subtle)',
                borderColor: 'var(--ws-border)',
                borderRadius: 'var(--ws-radius-control)',
              }}
            >
              <button
                type="button"
                onClick={() => {
                  setActiveTab('gallery');
                  if (draftTheme) {
                    previewWorkspaceTheme(null);
                    setDraftTheme(null);
                  }
                }}
                className="px-3 py-1 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
                style={{
                  borderRadius: 'calc(var(--ws-radius-control) - 2px)',
                  backgroundColor: activeTab === 'gallery' ? 'var(--ws-surface)' : 'transparent',
                  color: activeTab === 'gallery' ? 'var(--ws-text-primary)' : 'var(--ws-text-muted)',
                }}
              >
                Themes
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('generator')}
                className="px-3 py-1 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap flex items-center gap-1.5"
                style={{
                  borderRadius: 'calc(var(--ws-radius-control) - 2px)',
                  backgroundColor: activeTab === 'generator' ? 'var(--ws-surface)' : 'transparent',
                  color: activeTab === 'generator' ? 'var(--ws-text-primary)' : 'var(--ws-text-muted)',
                }}
              >
                <Sliders className="w-3 h-3" />
                <span>Generator</span>
              </button>
            </div>

            <button
              type="button"
              onClick={handleCloseClean}
              className="p-1.5 transition-colors cursor-pointer"
              style={{
                color: 'var(--ws-text-muted)',
                borderRadius: 'var(--ws-radius-control)',
              }}
              aria-label="Close Theme Studio"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5 custom-scrollbar">
          {savedNotice && (
            <div
              className="px-3.5 py-2 text-xs font-medium border flex items-center justify-between"
              style={{
                backgroundColor: 'var(--ws-accent-soft)',
                borderColor: 'var(--ws-accent-border)',
                color: 'var(--ws-accent-text)',
                borderRadius: 'var(--ws-radius-control)',
              }}
            >
              <span>{savedNotice}</span>
              <Check className="w-3.5 h-3.5" />
            </div>
          )}

          {activeTab === 'gallery' ? (
            <>
              {/* Quick Generate Callout Bar */}
              <div
                className="p-4 border flex items-center justify-between gap-4"
                style={{
                  backgroundColor: 'var(--ws-surface-subtle)',
                  borderColor: 'var(--ws-border)',
                  borderRadius: 'var(--ws-radius-card)',
                }}
              >
                <div className="min-w-0">
                  <div className="text-sm font-semibold" style={{ color: 'var(--ws-text-primary)' }}>
                    Generate a custom workspace theme
                  </div>
                  <p className="text-xs mt-0.5" style={{ color: 'var(--ws-text-muted)' }}>
                    Synthesize surfaces, typography, geometry, and accents for the entire app.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('generator');
                    handleGenerateRandom();
                  }}
                  className="px-3.5 py-2 text-xs font-semibold flex items-center gap-1.5 shrink-0 cursor-pointer transition-opacity hover:opacity-90 whitespace-nowrap"
                  style={{
                    backgroundColor: 'var(--ws-accent)',
                    color: 'var(--ws-accent-on-solid)',
                    borderRadius: 'var(--ws-radius-control)',
                  }}
                >
                  <Dices className="w-3.5 h-3.5" />
                  <span>Generate New</span>
                </button>
              </div>

              {/* 5 Built-in Modern Themes */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold" style={{ color: 'var(--ws-text-secondary)' }}>
                    Curated Studio Themes
                  </h3>
                  <span className="text-xs" style={{ color: 'var(--ws-text-muted)' }}>
                    5 presets
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  {BUILTIN_WORKSPACE_THEMES.map((item) => {
                    const isActive = activeWorkspaceTheme.id === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={(e) => selectWorkspaceTheme(item.id, e)}
                        className="text-left p-3 border transition-all cursor-pointer flex flex-col gap-2.5 group"
                        style={{
                          backgroundColor: isActive ? 'var(--ws-accent-soft)' : 'var(--ws-surface)',
                          borderColor: isActive ? 'var(--ws-accent)' : 'var(--ws-border)',
                          borderRadius: 'var(--ws-radius-card)',
                        }}
                      >
                        <MiniWorkspaceSwatch theme={item} />

                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div
                              className="text-sm font-semibold truncate"
                              style={{ color: 'var(--ws-text-primary)' }}
                            >
                              {item.name}
                            </div>
                            <div
                              className="text-[11px] mt-0.5 line-clamp-1"
                              style={{ color: 'var(--ws-text-muted)' }}
                            >
                              {item.tagline}
                            </div>
                          </div>
                          {isActive && (
                            <span
                              className="w-5 h-5 flex items-center justify-center rounded-full shrink-0 mt-0.5"
                              style={{
                                backgroundColor: 'var(--ws-accent)',
                                color: 'var(--ws-accent-on-solid)',
                              }}
                            >
                              <Check className="w-3 h-3" />
                            </span>
                          )}
                        </div>

                        <div
                          className="flex items-center justify-between text-[11px] pt-1 border-t"
                          style={{ borderColor: 'var(--ws-border)', color: 'var(--ws-text-muted)' }}
                        >
                          <span>
                            {item.polarity === 'dark' ? 'Dark' : 'Light'} · {item.radiusScale} · {item.canvasPattern}
                          </span>
                          <span className="flex items-center gap-1">
                            {[item.colors.canvasBg, item.colors.pageBg, item.colors.accent].map((swatch, idx) => (
                              <span
                                key={idx}
                                className="w-2.5 h-2.5 rounded-full border"
                                style={{
                                  backgroundColor: swatch,
                                  borderColor: 'var(--ws-border-strong)',
                                }}
                              />
                            ))}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Saved Custom Generated Themes */}
              {customThemes.length > 0 && (
                <div className="space-y-3 pt-2 border-t" style={{ borderColor: 'var(--ws-border)' }}>
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-semibold" style={{ color: 'var(--ws-text-secondary)' }}>
                      Your Generated Themes
                    </h3>
                    <span className="text-xs" style={{ color: 'var(--ws-text-muted)' }}>
                      {customThemes.length} saved
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    {customThemes.map((item) => {
                      const isActive = activeWorkspaceTheme.id === item.id;
                      return (
                        <div
                          key={item.id}
                          onClick={(e) => selectWorkspaceTheme(item.id, e)}
                          className="p-3 border transition-all cursor-pointer flex flex-col gap-2.5"
                          style={{
                            backgroundColor: isActive ? 'var(--ws-accent-soft)' : 'var(--ws-surface)',
                            borderColor: isActive ? 'var(--ws-accent)' : 'var(--ws-border)',
                            borderRadius: 'var(--ws-radius-card)',
                          }}
                        >
                          <MiniWorkspaceSwatch theme={item} />
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div
                                className="text-sm font-semibold truncate"
                                style={{ color: 'var(--ws-text-primary)' }}
                              >
                                {item.name}
                              </div>
                              <div className="text-[11px] mt-0.5 truncate" style={{ color: 'var(--ws-text-muted)' }}>
                                {item.polarity === 'dark' ? 'Dark' : 'Light'} · {item.radiusScale} · {item.canvasPattern}
                              </div>
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              {isActive && (
                                <span
                                  className="w-5 h-5 flex items-center justify-center rounded-full"
                                  style={{
                                    backgroundColor: 'var(--ws-accent)',
                                    color: 'var(--ws-accent-on-solid)',
                                  }}
                                >
                                  <Check className="w-3 h-3" />
                                </span>
                              )}
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  deleteCustomTheme(item.id);
                                }}
                                className="p-1 rounded-md opacity-70 hover:opacity-100 cursor-pointer"
                                style={{ color: 'var(--ws-text-muted)' }}
                                title="Delete custom theme"
                                aria-label={`Delete ${item.name}`}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </>
          ) : (
            <div className="space-y-5">
              {/* Live Preview Card */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold" style={{ color: 'var(--ws-text-secondary)' }}>
                    Live Workspace Preview
                  </span>
                  <span style={{ color: 'var(--ws-text-muted)' }}>
                    Changes apply live behind this panel
                  </span>
                </div>
                <MiniWorkspaceSwatch theme={draftTheme ?? activeWorkspaceTheme} />
              </div>

              {/* Prompt / Mood Synthesizer */}
              <div className="space-y-2.5">
                <label className="text-xs font-semibold block" style={{ color: 'var(--ws-text-secondary)' }}>
                  Describe a mood or style
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={prompt}
                    onChange={(e) => setPrompt(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleGenerateFromPrompt();
                    }}
                    placeholder="e.g. Ocean Blueprint, Matcha Desk, Swiss Brutalist..."
                    className="flex-1 px-3 py-2 text-xs border focus:outline-none"
                    style={{
                      backgroundColor: 'var(--ws-surface-subtle)',
                      borderColor: 'var(--ws-border-strong)',
                      color: 'var(--ws-text-primary)',
                      borderRadius: 'var(--ws-radius-control)',
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => handleGenerateFromPrompt()}
                    className="px-3.5 py-2 text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                    style={{
                      backgroundColor: 'var(--ws-accent)',
                      color: 'var(--ws-accent-on-solid)',
                      borderRadius: 'var(--ws-radius-control)',
                    }}
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Generate</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleGenerateRandom}
                    className="p-2 border cursor-pointer shrink-0"
                    style={{
                      backgroundColor: 'var(--ws-surface-subtle)',
                      borderColor: 'var(--ws-border-strong)',
                      color: 'var(--ws-text-primary)',
                      borderRadius: 'var(--ws-radius-control)',
                    }}
                    title="Generate Random Theme"
                    aria-label="Generate Random Theme"
                  >
                    <Dices className="w-4 h-4" />
                  </button>
                </div>

                {/* Quick Idea Triggers */}
                <div className="flex flex-wrap gap-1.5">
                  {PROMPT_IDEAS.map((idea) => (
                    <button
                      key={idea}
                      type="button"
                      onClick={() => handleGenerateFromPrompt(idea)}
                      className="px-2.5 py-1 text-[11px] font-medium border cursor-pointer transition-colors"
                      style={{
                        backgroundColor: 'var(--ws-surface-subtle)',
                        borderColor: 'var(--ws-border)',
                        color: 'var(--ws-text-secondary)',
                        borderRadius: 'var(--ws-radius-control)',
                      }}
                    >
                      {idea}
                    </button>
                  ))}
                </div>
              </div>

              {/* Fine-Tune Controls */}
              <div
                className="p-4 border space-y-4"
                style={{
                  backgroundColor: 'var(--ws-surface-subtle)',
                  borderColor: 'var(--ws-border)',
                  borderRadius: 'var(--ws-radius-card)',
                }}
              >
                {/* Name & Polarity */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label className="text-[11px] font-semibold block" style={{ color: 'var(--ws-text-secondary)' }}>
                      Theme Name
                    </label>
                    <input
                      type="text"
                      value={draftName}
                      onChange={(e) => updateDraftField({ name: e.target.value })}
                      placeholder="My Custom Theme"
                      className="w-full px-3 py-1.5 text-xs border focus:outline-none"
                      style={{
                        backgroundColor: 'var(--ws-surface)',
                        borderColor: 'var(--ws-border-strong)',
                        color: 'var(--ws-text-primary)',
                        borderRadius: 'var(--ws-radius-control)',
                      }}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-[11px] font-semibold block" style={{ color: 'var(--ws-text-secondary)' }}>
                      Mode
                    </label>
                    <div className="grid grid-cols-2 gap-1.5">
                      {(['light', 'dark'] as ThemePolarity[]).map((pol) => (
                        <button
                          key={pol}
                          type="button"
                          onClick={() => updateDraftField({ polarity: pol })}
                          className="py-1.5 text-xs font-semibold border cursor-pointer capitalize"
                          style={{
                            backgroundColor: polarity === pol ? 'var(--ws-accent)' : 'var(--ws-surface)',
                            color: polarity === pol ? 'var(--ws-accent-on-solid)' : 'var(--ws-text-secondary)',
                            borderColor: polarity === pol ? 'var(--ws-accent)' : 'var(--ws-border)',
                            borderRadius: 'var(--ws-radius-control)',
                          }}
                        >
                          {pol}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Accent Color */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-semibold" style={{ color: 'var(--ws-text-secondary)' }}>
                      Accent Color
                    </span>
                    <span className="font-mono tabular-nums" style={{ color: 'var(--ws-text-muted)' }}>
                      {accentHex.toUpperCase()}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <input
                      type="color"
                      value={accentHex}
                      onChange={(e) => updateDraftField({ accentHex: e.target.value })}
                      className="w-8 h-7 p-0.5 border cursor-pointer bg-transparent"
                      style={{
                        borderColor: 'var(--ws-border-strong)',
                        borderRadius: 'var(--ws-radius-control)',
                      }}
                      aria-label="Pick accent color"
                    />
                    {QUICK_ACCENTS.map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        onClick={() => updateDraftField({ accentHex: hex })}
                        className="w-6 h-6 rounded-full border cursor-pointer transition-transform hover:scale-110"
                        style={{
                          backgroundColor: hex,
                          borderColor: accentHex.toLowerCase() === hex ? 'var(--ws-text-primary)' : 'transparent',
                          boxShadow: accentHex.toLowerCase() === hex ? '0 0 0 2px var(--ws-surface)' : undefined,
                        }}
                        aria-label={`Select accent ${hex}`}
                      />
                    ))}
                  </div>
                </div>

                {/* Surface Tint Strength */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-semibold" style={{ color: 'var(--ws-text-secondary)' }}>
                      Surface Chromatic Tint
                    </span>
                    <span className="font-mono tabular-nums" style={{ color: 'var(--ws-text-muted)' }}>
                      {surfaceTintStrength}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={surfaceTintStrength}
                    onChange={(e) => updateDraftField({ surfaceTintStrength: Number(e.target.value) })}
                    className="w-full accent-[var(--ws-accent)] cursor-pointer"
                  />
                </div>

                {/* Typography Pairing */}
                <div className="space-y-1.5">
                  <label className="text-[11px] font-semibold block" style={{ color: 'var(--ws-text-secondary)' }}>
                    Typography Pairing
                  </label>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                    {THEME_FONT_PAIRINGS.map((pair) => (
                      <button
                        key={pair.id}
                        type="button"
                        onClick={() => updateDraftField({ fontPairingId: pair.id })}
                        className="px-2.5 py-1.5 text-[11px] font-medium border text-left truncate cursor-pointer"
                        style={{
                          backgroundColor: fontPairingId === pair.id ? 'var(--ws-accent-soft)' : 'var(--ws-surface)',
                          borderColor: fontPairingId === pair.id ? 'var(--ws-accent)' : 'var(--ws-border)',
                          color: fontPairingId === pair.id ? 'var(--ws-accent-text)' : 'var(--ws-text-secondary)',
                          borderRadius: 'var(--ws-radius-control)',
                        }}
                      >
                        {pair.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Corner Radius & Canvas Texture */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label className="text-[11px] font-semibold block" style={{ color: 'var(--ws-text-secondary)' }}>
                      Corner Geometry
                    </label>
                    <div className="grid grid-cols-3 gap-1">
                      {(['sharp', 'balanced', 'soft'] as ThemeRadiusScale[]).map((r) => (
                        <button
                          key={r}
                          type="button"
                          onClick={() => updateDraftField({ radiusScale: r })}
                          className="py-1.5 text-[11px] font-semibold border capitalize cursor-pointer"
                          style={{
                            backgroundColor: radiusScale === r ? 'var(--ws-accent)' : 'var(--ws-surface)',
                            color: radiusScale === r ? 'var(--ws-accent-on-solid)' : 'var(--ws-text-secondary)',
                            borderColor: radiusScale === r ? 'var(--ws-accent)' : 'var(--ws-border)',
                            borderRadius: 'var(--ws-radius-control)',
                          }}
                        >
                          {r}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-[11px] font-semibold block" style={{ color: 'var(--ws-text-secondary)' }}>
                      Canvas Texture
                    </label>
                    <div className="grid grid-cols-4 gap-1">
                      {(['none', 'dots', 'grid', 'paper'] as ThemeCanvasPattern[]).map((p) => (
                        <button
                          key={p}
                          type="button"
                          onClick={() => updateDraftField({ canvasPattern: p })}
                          className="py-1.5 text-[11px] font-semibold border capitalize cursor-pointer"
                          style={{
                            backgroundColor: canvasPattern === p ? 'var(--ws-accent)' : 'var(--ws-surface)',
                            color: canvasPattern === p ? 'var(--ws-accent-on-solid)' : 'var(--ws-text-secondary)',
                            borderColor: canvasPattern === p ? 'var(--ws-accent)' : 'var(--ws-border)',
                            borderRadius: 'var(--ws-radius-control)',
                          }}
                        >
                          {p === 'none' ? 'Clean' : p}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div
          className="px-5 py-3.5 border-t flex items-center justify-between gap-3 shrink-0"
          style={{
            borderColor: 'var(--ws-border)',
            backgroundColor: 'var(--ws-panel)',
          }}
        >
          <span className="text-xs truncate" style={{ color: 'var(--ws-text-muted)' }}>
            {activeTab === 'generator'
              ? 'All colors auto-balanced for WCAG legibility'
              : 'Themes modify panels, canvas, blocks, typography & accents'}
          </span>

          <div className="flex items-center gap-2 shrink-0">
            {activeTab === 'generator' && (
              <button
                type="button"
                onClick={handleSaveDraft}
                className="px-4 py-1.5 text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                style={{
                  backgroundColor: 'var(--ws-accent)',
                  color: 'var(--ws-accent-on-solid)',
                  borderRadius: 'var(--ws-radius-control)',
                }}
              >
                <Save className="w-3.5 h-3.5" />
                <span>Save &amp; Apply</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleCloseClean}
              className="px-3.5 py-1.5 text-xs font-semibold border cursor-pointer whitespace-nowrap"
              style={{
                backgroundColor: 'var(--ws-surface)',
                borderColor: 'var(--ws-border-strong)',
                color: 'var(--ws-text-primary)',
                borderRadius: 'var(--ws-radius-control)',
              }}
            >
              Done
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
