export type ThemePolarity = 'dark' | 'light';
export type ThemeRadiusScale = 'sharp' | 'balanced' | 'soft';
export type ThemeCanvasPattern = 'none' | 'dots' | 'grid' | 'paper';

export interface WorkspaceThemeColors {
  canvasBg: string;
  pageBg: string;
  panelBg: string;
  surfaceBg: string;
  surfaceSubtleBg: string;
  surfaceHoverBg: string;
  borderSubtle: string;
  borderStrong: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  accent: string;
  accentHover: string;
  accentSoft: string;
  accentBorder: string;
  accentText: string;
  accentOnSolid: string;
  blockBg: string;
  blockHoverBg: string;
  blockFocusRing: string;
  selectionBg: string;
}

export interface WorkspaceThemeTypography {
  displayFont: string;
  bodyFont: string;
  monoFont: string;
  googleFonts?: string[];
}

export interface WorkspaceTheme {
  id: string;
  name: string;
  tagline: string;
  polarity: ThemePolarity;
  isCustom?: boolean;
  colors: WorkspaceThemeColors;
  typography: WorkspaceThemeTypography;
  radiusScale: ThemeRadiusScale;
  canvasPattern: ThemeCanvasPattern;
}

export interface ThemeFontPairing {
  id: string;
  label: string;
  displayFont: string;
  bodyFont: string;
  monoFont: string;
  googleFonts: string[];
}

export const THEME_FONT_PAIRINGS: ThemeFontPairing[] = [
  {
    id: 'jakarta-studio',
    label: 'Plus Jakarta Sans',
    displayFont: "'Plus Jakarta Sans', system-ui, sans-serif",
    bodyFont: "'Plus Jakarta Sans', system-ui, sans-serif",
    monoFont: "'JetBrains Mono', ui-monospace, monospace",
    googleFonts: ['Plus Jakarta Sans:wght@400;500;600;700;800', 'JetBrains Mono:wght@400;500;600'],
  },
  {
    id: 'bricolage-dm',
    label: 'Bricolage + DM Sans',
    displayFont: "'Bricolage Grotesque', 'Plus Jakarta Sans', sans-serif",
    bodyFont: "'DM Sans', 'Plus Jakarta Sans', sans-serif",
    monoFont: "'JetBrains Mono', ui-monospace, monospace",
    googleFonts: ['Bricolage Grotesque:wght@500;600;700;800', 'DM Sans:wght@400;500;600;700'],
  },
  {
    id: 'fraunces-editorial',
    label: 'Fraunces + Source Serif',
    displayFont: "'Fraunces', Georgia, serif",
    bodyFont: "'Source Serif 4', Georgia, serif",
    monoFont: "'IBM Plex Mono', ui-monospace, monospace",
    googleFonts: ['Fraunces:wght@500;600;700', 'Source Serif 4:wght@400;500;600;700', 'IBM Plex Mono:wght@400;500'],
  },
  {
    id: 'outfit-manrope',
    label: 'Outfit + Manrope',
    displayFont: "'Outfit', 'Plus Jakarta Sans', sans-serif",
    bodyFont: "'Manrope', 'Plus Jakarta Sans', sans-serif",
    monoFont: "'JetBrains Mono', ui-monospace, monospace",
    googleFonts: ['Outfit:wght@500;600;700;800', 'Manrope:wght@400;500;600;700'],
  },
  {
    id: 'playfair-dm',
    label: 'Playfair + DM Sans',
    displayFont: "'Playfair Display', Georgia, serif",
    bodyFont: "'DM Sans', 'Plus Jakarta Sans', sans-serif",
    monoFont: "'IBM Plex Mono', ui-monospace, monospace",
    googleFonts: ['Playfair Display:wght@600;700;800', 'DM Sans:wght@400;500;600;700', 'IBM Plex Mono:wght@400;500'],
  },
  {
    id: 'mono-blueprint',
    label: 'IBM Plex Technical',
    displayFont: "'IBM Plex Mono', ui-monospace, monospace",
    bodyFont: "'Public Sans', 'Plus Jakarta Sans', sans-serif",
    monoFont: "'IBM Plex Mono', ui-monospace, monospace",
    googleFonts: ['IBM Plex Mono:wght@400;500;600;700', 'Public Sans:wght@400;500;600;700'],
  },
];

export const BUILTIN_WORKSPACE_THEMES: WorkspaceTheme[] = [
  {
    id: 'alabaster-editorial',
    name: 'Alabaster Editorial',
    tagline: 'Crisp gallery white with architectural cobalt lines',
    polarity: 'light',
    colors: {
      canvasBg: '#f1f4f9',
      pageBg: '#ffffff',
      panelBg: '#f7f9fc',
      surfaceBg: '#ffffff',
      surfaceSubtleBg: '#eef2f7',
      surfaceHoverBg: '#e4eaf3',
      borderSubtle: 'rgba(15, 23, 42, 0.10)',
      borderStrong: 'rgba(15, 23, 42, 0.18)',
      textPrimary: '#0f172a',
      textSecondary: '#334155',
      textMuted: '#64748b',
      accent: '#2563eb',
      accentHover: '#1d4ed8',
      accentSoft: 'rgba(37, 99, 235, 0.11)',
      accentBorder: 'rgba(37, 99, 235, 0.42)',
      accentText: '#1d4ed8',
      accentOnSolid: '#ffffff',
      blockBg: '#ffffff',
      blockHoverBg: '#f8fafd',
      blockFocusRing: 'rgba(37, 99, 235, 0.45)',
      selectionBg: 'rgba(37, 99, 235, 0.22)',
    },
    typography: {
      displayFont: "'Bricolage Grotesque', 'Plus Jakarta Sans', sans-serif",
      bodyFont: "'DM Sans', 'Plus Jakarta Sans', sans-serif",
      monoFont: "'JetBrains Mono', ui-monospace, monospace",
      googleFonts: ['Bricolage Grotesque:wght@500;600;700;800', 'DM Sans:wght@400;500;600;700'],
    },
    radiusScale: 'balanced',
    canvasPattern: 'none',
  },
  {
    id: 'obsidian-studio',
    name: 'Obsidian Studio',
    tagline: 'Matte carbon dark canvas with precision indigo focus',
    polarity: 'dark',
    colors: {
      canvasBg: '#07080d',
      pageBg: '#0c0e15',
      panelBg: '#0b0d13',
      surfaceBg: '#131622',
      surfaceSubtleBg: '#181c2b',
      surfaceHoverBg: '#21273b',
      borderSubtle: 'rgba(148, 163, 184, 0.14)',
      borderStrong: 'rgba(148, 163, 184, 0.26)',
      textPrimary: '#f8fafc',
      textSecondary: '#cbd5e1',
      textMuted: '#8a98b1',
      accent: '#6366f1',
      accentHover: '#4f46e5',
      accentSoft: 'rgba(99, 102, 241, 0.18)',
      accentBorder: 'rgba(129, 140, 248, 0.55)',
      accentText: '#a5b4fc',
      accentOnSolid: '#ffffff',
      blockBg: 'rgba(17, 20, 31, 0.72)',
      blockHoverBg: 'rgba(22, 26, 40, 0.92)',
      blockFocusRing: 'rgba(129, 140, 248, 0.58)',
      selectionBg: 'rgba(99, 102, 241, 0.35)',
    },
    typography: {
      displayFont: "'Plus Jakarta Sans', system-ui, sans-serif",
      bodyFont: "'Plus Jakarta Sans', system-ui, sans-serif",
      monoFont: "'JetBrains Mono', ui-monospace, monospace",
    },
    radiusScale: 'balanced',
    canvasPattern: 'none',
  },
  {
    id: 'kyoto-paper',
    name: 'Kyoto Paper',
    tagline: 'Sunlit washi stone with literary serif ink & cedar accent',
    polarity: 'light',
    colors: {
      canvasBg: '#ece6da',
      pageBg: '#faf7f0',
      panelBg: '#f3eee4',
      surfaceBg: '#fcfaf5',
      surfaceSubtleBg: '#ebe4d6',
      surfaceHoverBg: '#e2d8c5',
      borderSubtle: 'rgba(68, 52, 35, 0.13)',
      borderStrong: 'rgba(68, 52, 35, 0.24)',
      textPrimary: '#1f1a15',
      textSecondary: '#443a30',
      textMuted: '#786b5c',
      accent: '#b8431b',
      accentHover: '#9a3412',
      accentSoft: 'rgba(184, 67, 27, 0.11)',
      accentBorder: 'rgba(184, 67, 27, 0.42)',
      accentText: '#9a3412',
      accentOnSolid: '#ffffff',
      blockBg: '#fdfbf7',
      blockHoverBg: '#f6f1e7',
      blockFocusRing: 'rgba(184, 67, 27, 0.44)',
      selectionBg: 'rgba(184, 67, 27, 0.20)',
    },
    typography: {
      displayFont: "'Fraunces', Georgia, serif",
      bodyFont: "'Source Serif 4', Georgia, serif",
      monoFont: "'IBM Plex Mono', ui-monospace, monospace",
      googleFonts: ['Fraunces:wght@500;600;700', 'Source Serif 4:wght@400;500;600;700', 'IBM Plex Mono:wght@400;500'],
    },
    radiusScale: 'soft',
    canvasPattern: 'paper',
  },
  {
    id: 'nordic-forest',
    name: 'Nordic Forest',
    tagline: 'Deep botanical spruce slate with luminous emerald focus',
    polarity: 'dark',
    colors: {
      canvasBg: '#060f0c',
      pageBg: '#0a1612',
      panelBg: '#091410',
      surfaceBg: '#10211b',
      surfaceSubtleBg: '#142a22',
      surfaceHoverBg: '#1c382e',
      borderSubtle: 'rgba(148, 210, 189, 0.14)',
      borderStrong: 'rgba(148, 210, 189, 0.26)',
      textPrimary: '#ecf7f2',
      textSecondary: '#bfd7cd',
      textMuted: '#7da194',
      accent: '#10b981',
      accentHover: '#059669',
      accentSoft: 'rgba(16, 185, 129, 0.16)',
      accentBorder: 'rgba(52, 211, 153, 0.52)',
      accentText: '#6ee7b7',
      accentOnSolid: '#042016',
      blockBg: 'rgba(14, 30, 24, 0.78)',
      blockHoverBg: 'rgba(19, 39, 32, 0.94)',
      blockFocusRing: 'rgba(52, 211, 153, 0.55)',
      selectionBg: 'rgba(16, 185, 129, 0.30)',
    },
    typography: {
      displayFont: "'Outfit', 'Plus Jakarta Sans', sans-serif",
      bodyFont: "'Manrope', 'Plus Jakarta Sans', sans-serif",
      monoFont: "'JetBrains Mono', ui-monospace, monospace",
      googleFonts: ['Outfit:wght@500;600;700;800', 'Manrope:wght@400;500;600;700'],
    },
    radiusScale: 'balanced',
    canvasPattern: 'dots',
  },
  {
    id: 'midnight-espresso',
    name: 'Midnight Espresso',
    tagline: 'Smoked walnut drafting table with sharp amber-bronze geometry',
    polarity: 'dark',
    colors: {
      canvasBg: '#0c0908',
      pageBg: '#130f0d',
      panelBg: '#110d0b',
      surfaceBg: '#1d1714',
      surfaceSubtleBg: '#251d19',
      surfaceHoverBg: '#302520',
      borderSubtle: 'rgba(231, 205, 178, 0.14)',
      borderStrong: 'rgba(231, 205, 178, 0.26)',
      textPrimary: '#f7f1e8',
      textSecondary: '#d8cabe',
      textMuted: '#9e8c7e',
      accent: '#d97706',
      accentHover: '#b45309',
      accentSoft: 'rgba(217, 119, 6, 0.18)',
      accentBorder: 'rgba(245, 158, 11, 0.54)',
      accentText: '#fbbf24',
      accentOnSolid: '#1a0e02',
      blockBg: 'rgba(26, 20, 17, 0.80)',
      blockHoverBg: 'rgba(35, 27, 23, 0.95)',
      blockFocusRing: 'rgba(245, 158, 11, 0.56)',
      selectionBg: 'rgba(217, 119, 6, 0.32)',
    },
    typography: {
      displayFont: "'Plus Jakarta Sans', system-ui, sans-serif",
      bodyFont: "'Manrope', 'Plus Jakarta Sans', sans-serif",
      monoFont: "'IBM Plex Mono', ui-monospace, monospace",
      googleFonts: ['Manrope:wght@400;500;600;700', 'IBM Plex Mono:wght@400;500;600'],
    },
    radiusScale: 'sharp',
    canvasPattern: 'grid',
  },
];

// ============================================================================
// COLOR MATH & WCAG CONTRAST UTILITIES FOR PROCEDURAL THEME SYNTHESIS
// ============================================================================

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function hslToHex(h: number, s: number, l: number): string {
  const hue = ((h % 360) + 360) % 360;
  const sat = clamp(s, 0, 100) / 100;
  const lig = clamp(l, 0, 100) / 100;

  const c = (1 - Math.abs(2 * lig - 1)) * sat;
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = lig - c / 2;
  let r = 0;
  let g = 0;
  let b = 0;

  if (hue < 60) {
    r = c; g = x; b = 0;
  } else if (hue < 120) {
    r = x; g = c; b = 0;
  } else if (hue < 180) {
    r = 0; g = c; b = x;
  } else if (hue < 240) {
    r = 0; g = x; b = c;
  } else if (hue < 300) {
    r = x; g = 0; b = c;
  } else {
    r = c; g = 0; b = x;
  }

  const toHex = (n: number) =>
    Math.round((n + m) * 255)
      .toString(16)
      .padStart(2, '0');

  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

export function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const clean = hex.replace('#', '').trim();
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '0').slice(0, 6);
  const num = parseInt(full, 16);
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255,
  };
}

export function hexToHsl(hex: string): { h: number; s: number; l: number } {
  const { r: r255, g: g255, b: b255 } = hexToRgb(hex);
  const r = r255 / 255;
  const g = g255 / 255;
  const b = b255 / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  let h = 0;
  const l = (max + min) / 2;
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));

  if (d !== 0) {
    switch (max) {
      case r:
        h = ((g - b) / d + (g < b ? 6 : 0)) * 60;
        break;
      case g:
        h = ((b - r) / d + 2) * 60;
        break;
      case b:
        h = ((r - g) / d + 4) * 60;
        break;
    }
  }
  return { h: Math.round(h), s: Math.round(s * 100), l: Math.round(l * 100) };
}

function hexToRgba(hex: string, alpha: number): string {
  const { r, g, b } = hexToRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha.toFixed(2)})`;
}

function relativeLuminance(hex: string): number {
  const { r, g, b } = hexToRgb(hex);
  const channel = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

export function pickReadableOnColor(bgHex: string): string {
  const lum = relativeLuminance(bgHex);
  const whiteContrast = (1.05) / (lum + 0.05);
  const darkContrast = (lum + 0.05) / (0.05);
  return whiteContrast >= darkContrast ? '#ffffff' : '#0b0f17';
}

export interface ThemeGeneratorInput {
  prompt?: string;
  polarity?: ThemePolarity;
  accentHex?: string;
  surfaceTintStrength?: number; // 0..100
  fontPairingId?: string;
  radiusScale?: ThemeRadiusScale;
  canvasPattern?: ThemeCanvasPattern;
  seed?: number;
}

const KEYWORD_HUES: Array<{ pattern: RegExp; hue: number; polarity?: ThemePolarity; patternPref?: ThemeCanvasPattern; radius?: ThemeRadiusScale; fontId?: string }> = [
  { pattern: /\b(ocean|sea|cobalt|blueprint|marine|navy|arctic|ice|glacier|sky|azure)\b/i, hue: 212, patternPref: 'grid' },
  { pattern: /\b(forest|moss|pine|matcha|sage|botanical|emerald|jade|mint|leaf|garden)\b/i, hue: 152, patternPref: 'dots' },
  { pattern: /\b(sand|paper|parchment|linen|latte|warm|ivory|book|editorial|kyoto|sepia|desert)\b/i, hue: 34, polarity: 'light', patternPref: 'paper', fontId: 'fraunces-editorial' },
  { pattern: /\b(espresso|coffee|walnut|bronze|amber|gold|copper|autumn|mahogany|cinnamon)\b/i, hue: 28, polarity: 'dark', radius: 'sharp' },
  { pattern: /\b(rose|crimson|ruby|berry|cherry|blush|sakura|coral|terracotta|burgundy|wine)\b/i, hue: 348 },
  { pattern: /\b(teal|lagoon|turquoise|fjord|nordic|cyan|petrol|slate)\b/i, hue: 186 },
  { pattern: /\b(violet|amethyst|plum|lavender|iris|dusk|twilight|indigo|nebula)\b/i, hue: 248 },
  { pattern: /\b(swiss|bauhaus|brutalist|minimal|mono|carbon|graphite|steel|obsidian|ink)\b/i, hue: 222, radius: 'sharp', fontId: 'mono-blueprint' },
  { pattern: /\b(sunset|peach|apricot|marigold|ochre|honey|solar|sun)\b/i, hue: 22 },
];

const CURATED_ADJECTIVES = [
  'Studio', 'Atelier', 'Nordic', 'Velvet', 'Carbon', 'Quartz', 'Mineral', 'Solstice',
  'Harbor', 'Aether', 'Linen', 'Prism', 'Canopy', 'Archive', 'Monolith', 'Slate',
];

const CURATED_NOUNS = [
  'Ink', 'Desk', 'Paper', 'Draft', 'Folio', 'Lab', 'Canvas', 'Study',
  'Press', 'Craft', 'Field', 'Light', 'Shade', 'Tone', 'Sheet', 'Frame',
];

function hashString(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

/**
 * Synthesizes a complete, harmonious, WCAG-readable WorkspaceTheme
 * from either a natural-language prompt, explicit controls, or a fresh random seed.
 */
export function buildWorkspaceThemeFromConfig(input: ThemeGeneratorInput & { id?: string; name?: string; tagline?: string }): WorkspaceTheme {
  const prompt = (input.prompt || '').trim();
  const entropy = typeof input.seed === 'number' ? Math.abs(Math.floor(input.seed)) : hashString(prompt || `${Date.now()}-${Math.random()}`);

  let matchedHue: number | null = null;
  let matchedPolarity: ThemePolarity | undefined;
  let matchedPattern: ThemeCanvasPattern | undefined;
  let matchedRadius: ThemeRadiusScale | undefined;
  let matchedFontId: string | undefined;

  if (prompt) {
    if (/\b(light|day|bright|white|ivory|paper|cream|snow|frost|morning|sun|alabaster)\b/i.test(prompt)) {
      matchedPolarity = 'light';
    } else if (/\b(dark|night|midnight|obsidian|shadow|carbon|noir|void|deep|eclipse)\b/i.test(prompt)) {
      matchedPolarity = 'dark';
    }

    if (/\b(serif|book|literary|editorial|classic|magazine)\b/i.test(prompt)) {
      matchedFontId = 'fraunces-editorial';
    } else if (/\b(mono|code|terminal|blueprint|tech|engineer|hacker)\b/i.test(prompt)) {
      matchedFontId = 'mono-blueprint';
    } else if (/\b(playfair|luxury|fashion|gallery)\b/i.test(prompt)) {
      matchedFontId = 'playfair-dm';
    }

    if (/\b(sharp|angular|brutalist|swiss|architect|boxy)\b/i.test(prompt)) {
      matchedRadius = 'sharp';
    } else if (/\b(soft|round|pill|cozy|organic|pastel)\b/i.test(prompt)) {
      matchedRadius = 'soft';
    }

    if (/\b(grid|blueprint|graph|draft)\b/i.test(prompt)) {
      matchedPattern = 'grid';
    } else if (/\b(dot|dots|matrix|stipple)\b/i.test(prompt)) {
      matchedPattern = 'dots';
    } else if (/\b(paper|grain|washi|linen|parchment)\b/i.test(prompt)) {
      matchedPattern = 'paper';
    }

    for (const rule of KEYWORD_HUES) {
      if (rule.pattern.test(prompt)) {
        matchedHue = rule.hue;
        matchedPolarity = matchedPolarity ?? rule.polarity;
        matchedPattern = matchedPattern ?? rule.patternPref;
        matchedRadius = matchedRadius ?? rule.radius;
        matchedFontId = matchedFontId ?? rule.fontId;
        break;
      }
    }
  }

  const polarity: ThemePolarity = input.polarity ?? matchedPolarity ?? (entropy % 2 === 0 ? 'dark' : 'light');

  // Derive accent hue & saturation
  let accentHue: number;
  let accentSat: number;
  let accentLight: number;

  if (input.accentHex && /^#[0-9a-f]{3,6}$/i.test(input.accentHex.trim())) {
    const parsed = hexToHsl(input.accentHex.trim());
    accentHue = parsed.h;
    accentSat = clamp(parsed.s, 28, 86);
    accentLight = polarity === 'dark' ? clamp(parsed.l, 48, 62) : clamp(parsed.l, 38, 52);
  } else {
    const curatedHues = [12, 26, 38, 152, 174, 198, 218, 242, 266, 336, 352];
    const baseHue = matchedHue ?? curatedHues[entropy % curatedHues.length];
    accentHue = (baseHue + ((entropy % 15) - 7) + 360) % 360;
    accentSat = polarity === 'dark' ? 66 + (entropy % 16) : 62 + (entropy % 18);
    accentLight = polarity === 'dark' ? 54 : 44;
  }

  // Neutral surface hue subtly harmonizes with accent (keeping saturation restrained for anti-slop sophistication)
  const tintStrength = clamp(input.surfaceTintStrength ?? 42, 0, 100) / 100;
  const neutralHue = accentHue;

  const accent = hslToHex(accentHue, accentSat, accentLight);
  const accentHover = hslToHex(accentHue, clamp(accentSat + 4, 25, 92), polarity === 'dark' ? accentLight - 7 : accentLight - 8);
  const accentText = polarity === 'dark'
    ? hslToHex(accentHue, clamp(accentSat + 8, 40, 92), 75)
    : hslToHex(accentHue, clamp(accentSat + 6, 40, 90), 36);
  const accentOnSolid = pickReadableOnColor(accent);

  let colors: WorkspaceThemeColors;

  if (polarity === 'dark') {
    const bgSat = Math.round(8 + tintStrength * 22); // 8%..30%
    const textSat = Math.round(6 + tintStrength * 12);

    const canvasBg = hslToHex(neutralHue, bgSat, 4.5);
    const pageBg = hslToHex(neutralHue, bgSat, 7.2);
    const panelBg = hslToHex(neutralHue, bgSat, 6.2);
    const surfaceBg = hslToHex(neutralHue, Math.min(34, bgSat + 3), 10.5);
    const surfaceSubtleBg = hslToHex(neutralHue, Math.min(34, bgSat + 4), 14.0);
    const surfaceHoverBg = hslToHex(neutralHue, Math.min(36, bgSat + 5), 18.2);
    const borderInk = hslToHex(neutralHue, Math.min(28, textSat + 8), 72);

    colors = {
      canvasBg,
      pageBg,
      panelBg,
      surfaceBg,
      surfaceSubtleBg,
      surfaceHoverBg,
      borderSubtle: hexToRgba(borderInk, 0.14),
      borderStrong: hexToRgba(borderInk, 0.27),
      textPrimary: hslToHex(neutralHue, textSat, 96),
      textSecondary: hslToHex(neutralHue, textSat, 82),
      textMuted: hslToHex(neutralHue, textSat, 60),
      accent,
      accentHover,
      accentSoft: hexToRgba(accent, 0.17),
      accentBorder: hexToRgba(accentText, 0.52),
      accentText,
      accentOnSolid,
      blockBg: hexToRgba(surfaceBg, 0.78),
      blockHoverBg: hexToRgba(surfaceSubtleBg, 0.92),
      blockFocusRing: hexToRgba(accentText, 0.56),
      selectionBg: hexToRgba(accent, 0.34),
    };
  } else {
    const bgSat = Math.round(6 + tintStrength * 26); // 6%..32%
    const textSat = Math.round(10 + tintStrength * 14);

    const canvasBg = hslToHex(neutralHue, bgSat, 93.2);
    const pageBg = hslToHex(neutralHue, Math.round(bgSat * 0.65), 98.8);
    const panelBg = hslToHex(neutralHue, Math.round(bgSat * 0.85), 95.8);
    const surfaceBg = hslToHex(neutralHue, Math.round(bgSat * 0.55), 99.2);
    const surfaceSubtleBg = hslToHex(neutralHue, bgSat, 91.2);
    const surfaceHoverBg = hslToHex(neutralHue, bgSat, 87.0);
    const borderInk = hslToHex(neutralHue, Math.min(30, textSat + 6), 16);

    colors = {
      canvasBg,
      pageBg,
      panelBg,
      surfaceBg,
      surfaceSubtleBg,
      surfaceHoverBg,
      borderSubtle: hexToRgba(borderInk, 0.11),
      borderStrong: hexToRgba(borderInk, 0.22),
      textPrimary: hslToHex(neutralHue, textSat, 11),
      textSecondary: hslToHex(neutralHue, textSat, 27),
      textMuted: hslToHex(neutralHue, Math.max(8, textSat - 2), 45),
      accent,
      accentHover,
      accentSoft: hexToRgba(accent, 0.11),
      accentBorder: hexToRgba(accent, 0.44),
      accentText,
      accentOnSolid,
      blockBg: surfaceBg,
      blockHoverBg: hslToHex(neutralHue, bgSat, 96.4),
      blockFocusRing: hexToRgba(accent, 0.45),
      selectionBg: hexToRgba(accent, 0.22),
    };
  }

  const fontPairing =
    THEME_FONT_PAIRINGS.find((p) => p.id === (input.fontPairingId || matchedFontId)) ||
    THEME_FONT_PAIRINGS[entropy % THEME_FONT_PAIRINGS.length];

  const radiusScale: ThemeRadiusScale =
    input.radiusScale ??
    matchedRadius ??
    (['sharp', 'balanced', 'soft'] as ThemeRadiusScale[])[entropy % 3];

  const canvasPattern: ThemeCanvasPattern =
    input.canvasPattern ??
    matchedPattern ??
    (['none', 'dots', 'grid', 'paper'] as ThemeCanvasPattern[])[entropy % 4];

  const autoName = prompt
    ? prompt
        .split(/\s+/)
        .slice(0, 3)
        .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
        .join(' ')
    : `${CURATED_ADJECTIVES[entropy % CURATED_ADJECTIVES.length]} ${CURATED_NOUNS[(entropy >> 3) % CURATED_NOUNS.length]}`;

  return {
    id: input.id || `custom-${Date.now().toString(36)}-${(entropy % 9999).toString(36)}`,
    name: input.name?.trim() || autoName,
    tagline:
      input.tagline?.trim() ||
      `${polarity === 'dark' ? 'Dark' : 'Light'} ${radiusScale} studio theme · ${fontPairing.label}`,
    polarity,
    isCustom: true,
    colors,
    typography: {
      displayFont: fontPairing.displayFont,
      bodyFont: fontPairing.bodyFont,
      monoFont: fontPairing.monoFont,
      googleFonts: fontPairing.googleFonts,
    },
    radiusScale,
    canvasPattern,
  };
}

// ============================================================================
// DOM APPLICATION & ON-DEMAND GOOGLE FONT LOADING
// ============================================================================

const loadedFontFamilies = new Set<string>();

export function ensureThemeFontsLoaded(googleFonts?: string[]) {
  if (typeof document === 'undefined' || !googleFonts || googleFonts.length === 0) return;
  const missing = googleFonts.filter((f) => !loadedFontFamilies.has(f));
  if (missing.length === 0) return;

  missing.forEach((f) => loadedFontFamilies.add(f));
  const query = missing
    .map((spec) => `family=${encodeURIComponent(spec).replace(/%3A/g, ':').replace(/%3B/g, ';').replace(/%40/g, '@')}`)
    .join('&');

  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = `https://fonts.googleapis.com/css2?${query}&display=swap`;
  document.head.appendChild(link);
}

const RADIUS_TOKENS: Record<ThemeRadiusScale, { card: string; block: string; control: string }> = {
  sharp: { card: '8px', block: '6px', control: '6px' },
  balanced: { card: '14px', block: '14px', control: '9px' },
  soft: { card: '20px', block: '18px', control: '12px' },
};

export function applyWorkspaceThemeToDocument(theme: WorkspaceTheme) {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const { colors, typography, polarity, radiusScale, canvasPattern } = theme;
  const radii = RADIUS_TOKENS[radiusScale] || RADIUS_TOKENS.balanced;

  root.classList.toggle('dark', polarity === 'dark');
  root.classList.toggle('light', polarity === 'light');
  root.dataset.theme = polarity;
  root.dataset.workspaceTheme = theme.id;
  root.dataset.workspacePattern = canvasPattern;
  root.dataset.workspaceRadius = radiusScale;
  root.style.colorScheme = polarity;

  root.style.setProperty('--ws-canvas', colors.canvasBg);
  root.style.setProperty('--ws-page', colors.pageBg);
  root.style.setProperty('--ws-panel', colors.panelBg);
  root.style.setProperty('--ws-surface', colors.surfaceBg);
  root.style.setProperty('--ws-surface-subtle', colors.surfaceSubtleBg);
  root.style.setProperty('--ws-surface-hover', colors.surfaceHoverBg);
  root.style.setProperty('--ws-border', colors.borderSubtle);
  root.style.setProperty('--ws-border-strong', colors.borderStrong);
  root.style.setProperty('--ws-text-primary', colors.textPrimary);
  root.style.setProperty('--ws-text-secondary', colors.textSecondary);
  root.style.setProperty('--ws-text-muted', colors.textMuted);
  root.style.setProperty('--ws-accent', colors.accent);
  root.style.setProperty('--ws-accent-hover', colors.accentHover);
  root.style.setProperty('--ws-accent-soft', colors.accentSoft);
  root.style.setProperty('--ws-accent-border', colors.accentBorder);
  root.style.setProperty('--ws-accent-text', colors.accentText);
  root.style.setProperty('--ws-accent-on-solid', colors.accentOnSolid);
  root.style.setProperty('--ws-block-bg', colors.blockBg);
  root.style.setProperty('--ws-block-hover', colors.blockHoverBg);
  root.style.setProperty('--ws-block-focus', colors.blockFocusRing);
  root.style.setProperty('--ws-selection-bg', colors.selectionBg);

  root.style.setProperty('--ws-font-display', typography.displayFont);
  root.style.setProperty('--ws-font-body', typography.bodyFont);
  root.style.setProperty('--ws-font-mono', typography.monoFont);

  root.style.setProperty('--ws-radius-card', radii.card);
  root.style.setProperty('--ws-radius-block', radii.block);
  root.style.setProperty('--ws-radius-control', radii.control);

  const metaThemeColor = document.querySelector('meta[name="theme-color"]');
  if (metaThemeColor) {
    metaThemeColor.setAttribute('content', colors.canvasBg);
  }

  ensureThemeFontsLoaded(typography.googleFonts);
}
