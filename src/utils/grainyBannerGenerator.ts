import type React from 'react';

/**
 * Procedural Grainy Mesh-Gradient Banner Generator
 *
 * Generates high-DPI organic aurora/mesh gradient banners layered with tactile
 * film grain noise for both Light Mode (airy pastel paper-grain gradients) and
 * Dark Mode (deep studio atmospheric grainy gradients). Zero external URLs.
 */

export type BannerToneMode = 'light' | 'dark';

export interface GrainyBannerPalette {
  id: string;
  name: string;
  mode: BannerToneMode;
  base: string;
  colors: [string, string, string, string];
  grainOpacity: number;
  defaultSeed: number;
  previewSwatches: [string, string, string];
}

export interface GrainyBannerResult {
  url: string;
  mode: BannerToneMode;
  paletteId: string;
  seed: number;
}

export const LIGHT_GRAINY_PALETTES: GrainyBannerPalette[] = [
  {
    id: 'light-sky-butter',
    name: 'Sky & Buttercream',
    mode: 'light',
    base: '#f6f7f9',
    colors: ['#6db6ff', '#f4f09d', '#9dd1ff', '#e8f1ff'],
    grainOpacity: 0.085,
    defaultSeed: 4102,
    previewSwatches: ['#f6f7f9', '#6db6ff', '#f4f09d'],
  },
  {
    id: 'light-mint-peach',
    name: 'Mint & Apricot',
    mode: 'light',
    base: '#f7f8f6',
    colors: ['#7dd3c7', '#fde2b8', '#a8e6cf', '#ffe9cf'],
    grainOpacity: 0.08,
    defaultSeed: 7319,
    previewSwatches: ['#f7f8f6', '#7dd3c7', '#fde2b8'],
  },
  {
    id: 'light-lavender-blush',
    name: 'Periwinkle Mist',
    mode: 'light',
    base: '#f8f7fb',
    colors: ['#a5b4fc', '#fbcfe8', '#c4b5fd', '#e0e7ff'],
    grainOpacity: 0.08,
    defaultSeed: 2891,
    previewSwatches: ['#f8f7fb', '#a5b4fc', '#fbcfe8'],
  },
  {
    id: 'light-cerulean-lemon',
    name: 'Coastal Breeze',
    mode: 'light',
    base: '#f4f8fb',
    colors: ['#56b4f5', '#f7f3a6', '#7dd3fc', '#d9f2ff'],
    grainOpacity: 0.09,
    defaultSeed: 8421,
    previewSwatches: ['#f4f8fb', '#56b4f5', '#f7f3a6'],
  },
  {
    id: 'light-sand-rose',
    name: 'Warm Linen',
    mode: 'light',
    base: '#faf8f5',
    colors: ['#f6c2a2', '#f4df9b', '#e5b8d9', '#fdebd3'],
    grainOpacity: 0.08,
    defaultSeed: 5547,
    previewSwatches: ['#faf8f5', '#f6c2a2', '#f4df9b'],
  },
];

export const DARK_GRAINY_PALETTES: GrainyBannerPalette[] = [
  {
    id: 'dark-obsidian-aurora',
    name: 'Obsidian Aurora',
    mode: 'dark',
    base: '#090c14',
    colors: ['#312e81', '#0ea5e9', '#6d28d9', '#1e293b'],
    grainOpacity: 0.11,
    defaultSeed: 9104,
    previewSwatches: ['#090c14', '#312e81', '#0ea5e9'],
  },
  {
    id: 'dark-midnight-emerald',
    name: 'Midnight Jade',
    mode: 'dark',
    base: '#070e10',
    colors: ['#065f46', '#0284c7', '#0f766e', '#1e3a5f'],
    grainOpacity: 0.11,
    defaultSeed: 6203,
    previewSwatches: ['#070e10', '#065f46', '#0284c7'],
  },
  {
    id: 'dark-nebula-plum',
    name: 'Velvet Dusk',
    mode: 'dark',
    base: '#0d0914',
    colors: ['#581c87', '#be185d', '#3730a3', '#b45309'],
    grainOpacity: 0.11,
    defaultSeed: 3409,
    previewSwatches: ['#0d0914', '#581c87', '#be185d'],
  },
  {
    id: 'dark-nordic-slate',
    name: 'Nordic Slate',
    mode: 'dark',
    base: '#080c15',
    colors: ['#1d4ed8', '#0891b2', '#334155', '#4f46e5'],
    grainOpacity: 0.1,
    defaultSeed: 1945,
    previewSwatches: ['#080c15', '#1d4ed8', '#0891b2'],
  },
  {
    id: 'dark-amber-ember',
    name: 'Studio Ember',
    mode: 'dark',
    base: '#110b09',
    colors: ['#9a3412', '#9f1239', '#4338ca', '#b45309'],
    grainOpacity: 0.11,
    defaultSeed: 7782,
    previewSwatches: ['#110b09', '#9a3412', '#9f1239'],
  },
];

export const ALL_GRAINY_PALETTES: GrainyBannerPalette[] = [
  ...LIGHT_GRAINY_PALETTES,
  ...DARK_GRAINY_PALETTES,
];

// Deterministic fast PRNG (Mulberry32)
function mulberry32(seed: number) {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

// Cache for deterministic preset URLs + tone lookup so banners stay instant & crisp
const presetUrlCache = new Map<string, string>();
const generatedToneByUrl = new Map<string, BannerToneMode>();

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/**
 * Generates an inline SVG fallback grainy mesh gradient (used if canvas is unavailable).
 */
function buildSvgFallbackDataUrl(palette: GrainyBannerPalette, seed: number): string {
  const rand = mulberry32(seed);
  const c1x = Math.round(18 + rand() * 32);
  const c1y = Math.round(15 + rand() * 55);
  const c2x = Math.round(52 + rand() * 36);
  const c2y = Math.round(18 + rand() * 58);
  const c3x = Math.round(28 + rand() * 48);
  const c3y = Math.round(45 + rand() * 45);
  const fid = `g${seed % 100000}`;

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 400" preserveAspectRatio="xMidYMid slice">
  <defs>
    <filter id="${fid}-blur" x="-30%" y="-30%" width="160%" height="160%">
      <feGaussianBlur stdDeviation="58"/>
    </filter>
    <filter id="${fid}-noise">
      <feTurbulence type="fractalNoise" baseFrequency="0.82" numOctaves="3" seed="${seed % 999}" stitchTiles="stitch"/>
      <feColorMatrix type="saturate" values="0"/>
      <feComponentTransfer><feFuncA type="linear" slope="${palette.grainOpacity}"/></feComponentTransfer>
    </filter>
  </defs>
  <rect width="1200" height="400" fill="${palette.base}"/>
  <g filter="url(#${fid}-blur)">
    <ellipse cx="${c1x}%" cy="${c1y}%" rx="420" ry="210" fill="${palette.colors[0]}" opacity="${palette.mode === 'light' ? 0.72 : 0.78}"/>
    <ellipse cx="${c2x}%" cy="${c2y}%" rx="440" ry="230" fill="${palette.colors[1]}" opacity="${palette.mode === 'light' ? 0.68 : 0.65}"/>
    <ellipse cx="${c3x}%" cy="${c3y}%" rx="380" ry="190" fill="${palette.colors[2]}" opacity="${palette.mode === 'light' ? 0.64 : 0.7}"/>
    <ellipse cx="${(c1x + 40) % 95}%" cy="${(c2y + 25) % 90}%" rx="340" ry="170" fill="${palette.colors[3]}" opacity="0.55"/>
  </g>
  <rect width="1200" height="400" filter="url(#${fid}-noise)"/>
</svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

/**
 * Renders a crisp organic grainy gradient banner directly on an offscreen HTML5 Canvas.
 * Produces rich curved aurora ribbons layered with high-frequency monochrome film grain.
 */
export function generateGrainyBannerDataUrl(options?: {
  mode?: BannerToneMode;
  paletteId?: string;
  seed?: number;
  width?: number;
  height?: number;
}): GrainyBannerResult {
  const mode: BannerToneMode = options?.mode ?? 'light';
  const pool = mode === 'light' ? LIGHT_GRAINY_PALETTES : DARK_GRAINY_PALETTES;
  const palette =
    (options?.paletteId
      ? ALL_GRAINY_PALETTES.find((p) => p.id === options.paletteId)
      : undefined) ||
    pool[Math.floor((options?.seed ?? Date.now()) % pool.length)] ||
    pool[0];

  const resolvedMode = palette.mode;
  const seed = options?.seed ?? Math.floor(Math.random() * 1_000_000) + 1;
  const width = options?.width ?? 1080;
  const height = options?.height ?? 360;

  if (typeof document === 'undefined') {
    const svgUrl = buildSvgFallbackDataUrl(palette, seed);
    generatedToneByUrl.set(svgUrl, resolvedMode);
    return { url: svgUrl, mode: resolvedMode, paletteId: palette.id, seed };
  }

  try {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      const svgUrl = buildSvgFallbackDataUrl(palette, seed);
      generatedToneByUrl.set(svgUrl, resolvedMode);
      return { url: svgUrl, mode: resolvedMode, paletteId: palette.id, seed };
    }

    const rand = mulberry32(seed);

    // 1. Base canvas fill
    ctx.fillStyle = palette.base;
    ctx.fillRect(0, 0, width, height);

    // 2. Soft diagonal atmospheric wash
    const wash = ctx.createLinearGradient(0, 0, width, height);
    wash.addColorStop(0, hexToRgba(palette.colors[3], resolvedMode === 'light' ? 0.55 : 0.45));
    wash.addColorStop(0.5, hexToRgba(palette.base, resolvedMode === 'light' ? 0.25 : 0.2));
    wash.addColorStop(1, hexToRgba(palette.colors[0], resolvedMode === 'light' ? 0.35 : 0.42));
    ctx.fillStyle = wash;
    ctx.fillRect(0, 0, width, height);

    // 3. Organic blurred aurora ribbons & ellipses (inspired by soft mesh-grain editorial prints)
    ctx.save();
    ctx.filter = `blur(${Math.round(width * 0.055)}px)`;

    const blobCount = 7;
    for (let i = 0; i < blobCount; i++) {
      const color = palette.colors[i % palette.colors.length];
      const cx = (0.08 + rand() * 0.84) * width;
      const cy = (0.08 + rand() * 0.84) * height;
      const rx = (0.18 + rand() * 0.28) * width;
      const ry = (0.28 + rand() * 0.46) * height;
      const rot = (rand() - 0.5) * Math.PI;
      const alpha =
        resolvedMode === 'light'
          ? 0.42 + rand() * 0.34
          : 0.44 + rand() * 0.34;

      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(rot);

      const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, Math.max(rx, ry));
      grad.addColorStop(0, hexToRgba(color, alpha));
      grad.addColorStop(0.58, hexToRgba(color, alpha * 0.52));
      grad.addColorStop(1, hexToRgba(color, 0));

      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Sweeping organic ribbon curve for directional flow
    for (let r = 0; r < 2; r++) {
      const ribbonColor = palette.colors[(r + 1) % palette.colors.length];
      ctx.strokeStyle = hexToRgba(ribbonColor, resolvedMode === 'light' ? 0.52 : 0.42);
      ctx.lineWidth = height * (0.22 + rand() * 0.14);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-width * 0.08, height * (0.15 + rand() * 0.7));
      ctx.bezierCurveTo(
        width * (0.25 + rand() * 0.15),
        height * (rand() * 0.9),
        width * (0.6 + rand() * 0.15),
        height * (rand() * 0.9),
        width * 1.08,
        height * (0.15 + rand() * 0.7)
      );
      ctx.stroke();
    }
    ctx.restore();

    // 4. Fine tactile film-grain noise pass
    const imgData = ctx.getImageData(0, 0, width, height);
    const data = imgData.data;
    const grainStrength = resolvedMode === 'light' ? 24 : 26;
    let noiseSeed = (seed * 1664525 + 1013904223) >>> 0;

    for (let i = 0; i < data.length; i += 4) {
      // Fast LCG noise per pixel for crisp analog print grain
      noiseSeed = (Math.imul(noiseSeed, 1664525) + 1013904223) >>> 0;
      const n = ((noiseSeed >>> 24) / 255 - 0.5) * grainStrength;
      data[i] = Math.min(255, Math.max(0, data[i] + n));
      data[i + 1] = Math.min(255, Math.max(0, data[i + 1] + n));
      data[i + 2] = Math.min(255, Math.max(0, data[i + 2] + n));
    }
    ctx.putImageData(imgData, 0, 0);

    // Encode as JPEG (compact ~35–60KB so it stays light in LocalStorage / Markdown sidecars)
    const dataUrl = canvas.toDataURL('image/jpeg', 0.86);
    generatedToneByUrl.set(dataUrl, resolvedMode);
    return { url: dataUrl, mode: resolvedMode, paletteId: palette.id, seed };
  } catch {
    const svgUrl = buildSvgFallbackDataUrl(palette, seed);
    generatedToneByUrl.set(svgUrl, resolvedMode);
    return { url: svgUrl, mode: resolvedMode, paletteId: palette.id, seed };
  }
}

/**
 * Returns a cached deterministic grainy banner URL for a named preset palette.
 */
export function getPresetGrainyBannerUrl(paletteId: string): string {
  const cached = presetUrlCache.get(paletteId);
  if (cached) return cached;
  const palette =
    ALL_GRAINY_PALETTES.find((p) => p.id === paletteId) || LIGHT_GRAINY_PALETTES[0];
  const generated = generateGrainyBannerDataUrl({
    mode: palette.mode,
    paletteId: palette.id,
    seed: palette.defaultSeed,
  });
  presetUrlCache.set(paletteId, generated.url);
  return generated.url;
}

/**
 * Generates a fresh randomized grainy texture banner for the active theme mode.
 */
export function generateRandomGrainyBanner(mode: BannerToneMode): GrainyBannerResult {
  const pool = mode === 'light' ? LIGHT_GRAINY_PALETTES : DARK_GRAINY_PALETTES;
  const palette = pool[Math.floor(Math.random() * pool.length)];
  const randomSeed = Math.floor(Math.random() * 900_000) + 100_000;
  return generateGrainyBannerDataUrl({
    mode,
    paletteId: palette.id,
    seed: randomSeed,
  });
}

/**
 * Default grainy banner for a given app theme mode (Light vs Dark).
 */
export function getDefaultGrainyBanner(isLight: boolean): GrainyBannerResult {
  const palette = isLight ? LIGHT_GRAINY_PALETTES[0] : DARK_GRAINY_PALETTES[0];
  return {
    url: getPresetGrainyBannerUrl(palette.id),
    mode: palette.mode,
    paletteId: palette.id,
    seed: palette.defaultSeed,
  };
}

/**
 * Detects whether the document is currently in light theme mode in the browser.
 */
export function isDocumentLightTheme(): boolean {
  if (typeof document === 'undefined') return false;
  return document.documentElement.classList.contains('light');
}

/**
 * Resolves whether a banner should use light-backdrop typography (dark ink text + airy scrim)
 * or dark-backdrop typography (crisp light text + dark scrim).
 */
export function isLightBannerSurface(
  options: {
    imageUrl?: string;
    bannerOverlay?: string;
  },
  isAppLight: boolean
): boolean {
  const overlay = options.bannerOverlay;
  if (overlay === 'light' || overlay === 'frost') return true;
  if (
    overlay === 'dark' ||
    overlay === 'indigo' ||
    overlay === 'cyan' ||
    overlay === 'emerald' ||
    overlay === 'amber' ||
    overlay === 'rose' ||
    overlay === 'violet'
  ) {
    return false;
  }
  if (options.imageUrl) {
    const knownTone = generatedToneByUrl.get(options.imageUrl);
    if (knownTone) return knownTone === 'light';
    if (options.imageUrl.startsWith('http://') || options.imageUrl.startsWith('https://')) {
      return false;
    }
  }
  return isAppLight;
}

export interface BannerVisualStyles {
  isLightSurface: boolean;
  overlayClass: string;
  titleClass: string;
  summaryClass: string;
  badgeStyle: React.CSSProperties;
  resolvedImageUrl: string;
}

export function getBannerVisualStyles(
  options: {
    imageUrl?: string;
    bannerBgOverlay?: string;
    bannerBorderColor?: string;
  },
  isAppLight: boolean
): BannerVisualStyles {
  const hasCustomOrDataImage = Boolean(
    options.imageUrl &&
      !options.imageUrl.includes('images.unsplash.com/photo-1618005182384')
  );
  const resolvedImageUrl = hasCustomOrDataImage
    ? (options.imageUrl as string)
    : getDefaultGrainyBanner(isAppLight).url;

  const isLightSurface = isLightBannerSurface(
    { imageUrl: resolvedImageUrl, bannerOverlay: options.bannerBgOverlay },
    isAppLight
  );

  const overlay = options.bannerBgOverlay;
  let overlayClass: string;
  if (isLightSurface) {
    overlayClass =
      overlay === 'frost'
        ? 'bg-gradient-to-t from-white/90 via-white/50 to-white/10'
        : 'bg-gradient-to-t from-white/75 via-white/25 to-transparent';
  } else {
    overlayClass =
      overlay === 'cyan'
        ? 'bg-gradient-to-t from-cyan-950/90 via-slate-950/55 to-transparent'
        : overlay === 'emerald'
        ? 'bg-gradient-to-t from-emerald-950/90 via-slate-950/55 to-transparent'
        : overlay === 'rose'
        ? 'bg-gradient-to-t from-rose-950/90 via-slate-950/55 to-transparent'
        : overlay === 'amber'
        ? 'bg-gradient-to-t from-amber-950/90 via-slate-950/55 to-transparent'
        : overlay === 'violet'
        ? 'bg-gradient-to-t from-purple-950/90 via-slate-950/55 to-transparent'
        : overlay === 'indigo'
        ? 'bg-gradient-to-t from-indigo-950/90 via-slate-950/55 to-transparent'
        : 'bg-gradient-to-t from-slate-950/85 via-slate-950/45 to-transparent';
  }

  const accent = options.bannerBorderColor || (isLightSurface ? '#0284c7' : '#38bdf8');
  const badgeStyle: React.CSSProperties = isLightSurface
    ? {
        borderColor: accent,
        color: '#0f172a',
        backgroundColor: 'rgba(255, 255, 255, 0.78)',
      }
    : {
        borderColor: accent,
        color: '#f8fafc',
        backgroundColor: 'rgba(15, 23, 42, 0.68)',
      };

  return {
    isLightSurface,
    overlayClass,
    titleClass: isLightSurface ? 'text-slate-950' : 'text-white drop-shadow-md',
    summaryClass: isLightSurface ? 'text-slate-700' : 'text-slate-100/95 drop-shadow',
    badgeStyle,
    resolvedImageUrl,
  };
}

