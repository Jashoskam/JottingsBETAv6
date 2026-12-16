import React, { useEffect, useRef } from 'react';

export type ParticleMorphDirection = 'to-labs' | 'to-jottings';

export interface CapturedParticle {
  x: number;
  y: number;
  r: number;
  g: number;
  b: number;
  a: number;
  size: number;
  priority: 1 | 2 | 3; // 3 = text/glyphs, 2 = borders/svg/media, 1 = surfaces/ambient grain
}

export interface CapturedParticleField {
  particles: CapturedParticle[];
  bgColor: [number, number, number];
  accentColor: [number, number, number];
  secondaryAccent?: [number, number, number];
  width: number;
  height: number;
}

interface ParticleWaveTransitionProps {
  active: boolean;
  direction: ParticleMorphDirection;
  destinationReady?: boolean;
  sourceField?: CapturedParticleField | null;
  onSwapRoute: () => void;
  onBeginReveal?: () => void;
  onComplete: () => void;
}

const DISINTEGRATE_DURATION_MS = 780;
const MIN_SUSPEND_HOLD_MS = 200;
const MAX_SUSPEND_HOLD_MS = 6500;
const REASSEMBLE_DURATION_MS = 1020;
const MAX_PARTICLE_BUDGET = 48000;
const MIN_PARTICLE_FLOOR = 24000;
const AMBIENT_GRAIN_TARGET = 8200;

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function smootherstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * t * (t * (t * 6 - 15) + 10);
}

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}

function easeInOutQuint(t: number): number {
  return t < 0.5 ? 16 * t * t * t * t * t : 1 - Math.pow(-2 * t + 2, 5) / 2;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

// Fast sRGB <-> Linear LUTs for zero-pow OKLab / OKLCh perceptual gradients at 60fps
const SRGB_TO_LIN = new Float32Array(256);
for (let i = 0; i < 256; i++) {
  const x = i / 255;
  SRGB_TO_LIN[i] = x <= 0.04045 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4);
}

const LIN_LUT_SIZE = 1024;
const LIN_TO_SRGB = new Uint8Array(LIN_LUT_SIZE + 1);
for (let i = 0; i <= LIN_LUT_SIZE; i++) {
  const x = i / LIN_LUT_SIZE;
  const s = x <= 0.0031308 ? 12.92 * x : 1.055 * Math.pow(x, 1 / 2.4) - 0.055;
  LIN_TO_SRGB[i] = Math.max(0, Math.min(255, Math.round(s * 255)));
}

function linearToSrgbFast(x: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 255;
  return LIN_TO_SRGB[(x * LIN_LUT_SIZE + 0.5) | 0];
}

function rgbToOklab(r: number, g: number, b: number): [number, number, number] {
  const lr = SRGB_TO_LIN[Math.max(0, Math.min(255, r | 0))];
  const lg = SRGB_TO_LIN[Math.max(0, Math.min(255, g | 0))];
  const lb = SRGB_TO_LIN[Math.max(0, Math.min(255, b | 0))];

  const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
  const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
  const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);

  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

function oklabToRgbFast(L: number, a: number, b: number): [number, number, number] {
  const l_ = L + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = L - 0.1055613458 * a - 0.0638541728 * b;
  const s_ = L - 0.0894841775 * a - 1.291485548 * b;

  const l = l_ * l_ * l_;
  const m = m_ * m_ * m_;
  const s = s_ * s_ * s_;

  return [
    linearToSrgbFast(+4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
    linearToSrgbFast(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
    linearToSrgbFast(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s),
  ];
}

// Module-level scalar outputs for zero-allocation 60fps per-particle color & curl loops
let outMixL = 0;
let outMixA = 0;
let outMixB = 0;

/**
 * Chroma-preserving perceptual OKLab/OKLCh shortest-arc interpolation.
 * Prevents grey mid-flight dead-zones when two hues sit on opposite sides of the wheel,
 * while degrading smoothly to linear OKLab for near-neutral/grey colors.
 */
function lerpOklabChromaSmooth(
  L1: number,
  a1: number,
  b1: number,
  L2: number,
  a2: number,
  b2: number,
  t: number
): void {
  const linL = L1 + (L2 - L1) * t;
  const linA = a1 + (a2 - a1) * t;
  const linB = b1 + (b2 - b1) * t;

  const c1 = Math.hypot(a1, b1);
  const c2 = Math.hypot(a2, b2);

  // Only engage cylindrical hue-arc when both endpoints carry meaningful chroma
  if (c1 > 0.022 && c2 > 0.022) {
    const h1 = Math.atan2(b1, a1);
    const h2 = Math.atan2(b2, a2);
    let dh = h2 - h1;
    if (dh > Math.PI) dh -= Math.PI * 2;
    else if (dh < -Math.PI) dh += Math.PI * 2;

    const h = h1 + dh * t;
    const c = c1 + (c2 - c1) * t;
    const arcA = Math.cos(h) * c;
    const arcB = Math.sin(h) * c;

    // Smooth blend factor based on minimum chroma so transitions into/out of neutrals never snap
    const minC = c1 < c2 ? c1 : c2;
    const chromaBlend = clamp01((minC - 0.022) / 0.055);
    outMixL = linL;
    outMixA = linA + (arcA - linA) * chromaBlend;
    outMixB = linB + (arcB - linB) * chromaBlend;
  } else {
    outMixL = linL;
    outMixA = linA;
    outMixB = linB;
  }
}

function lerpOklchRgb(
  c1: [number, number, number],
  c2: [number, number, number],
  t: number
): [number, number, number] {
  const o1 = rgbToOklab(c1[0], c1[1], c1[2]);
  const o2 = rgbToOklab(c2[0], c2[1], c2[2]);
  lerpOklabChromaSmooth(o1[0], o1[1], o1[2], o2[0], o2[1], o2[2], t);
  return oklabToRgbFast(outMixL, outMixA, outMixB);
}

/**
 * Derive an analogous/harmonic secondary accent in OKLCh when a screen only exposes one dominant accent.
 */
function rotateOklabHue(lab: [number, number, number], angleRad: number, chromaFloor = 0.095): [number, number, number] {
  const c = Math.max(chromaFloor, Math.hypot(lab[1], lab[2]));
  const h = Math.atan2(lab[2], lab[1]) + angleRad;
  return [clamp01(lab[0] * 0.94 + 0.05), Math.cos(h) * c, Math.sin(h) * c];
}

// Reusable 1x1 offscreen color resolver (supports rgb/rgba/hex/oklch/oklab/color-mix)
let sharedColorCtx: CanvasRenderingContext2D | null = null;
const colorCache = new Map<string, [number, number, number, number]>();

function parseCssColor(cssColor: string | null | undefined): [number, number, number, number] {
  if (!cssColor || cssColor === 'transparent' || cssColor === 'none') {
    return [0, 0, 0, 0];
  }
  const cached = colorCache.get(cssColor);
  if (cached) return cached;

  if (cssColor.startsWith('rgb')) {
    const nums = cssColor.match(/[\d.]+/g);
    if (nums && nums.length >= 3) {
      const r = Math.min(255, Math.max(0, Math.round(Number(nums[0]))));
      const g = Math.min(255, Math.max(0, Math.round(Number(nums[1]))));
      const b = Math.min(255, Math.max(0, Math.round(Number(nums[2]))));
      let a = nums.length >= 4 ? Number(nums[3]) : 1;
      if (cssColor.includes('%') && a > 1) a /= 100;
      const res: [number, number, number, number] = [r, g, b, clamp01(a)];
      if (colorCache.size < 768) colorCache.set(cssColor, res);
      return res;
    }
  }

  try {
    if (!sharedColorCtx && typeof document !== 'undefined') {
      const c = document.createElement('canvas');
      c.width = 1;
      c.height = 1;
      sharedColorCtx = c.getContext('2d', { willReadFrequently: true });
    }
    if (sharedColorCtx) {
      sharedColorCtx.clearRect(0, 0, 1, 1);
      sharedColorCtx.fillStyle = '#000000';
      sharedColorCtx.fillStyle = cssColor;
      sharedColorCtx.fillRect(0, 0, 1, 1);
      const data = sharedColorCtx.getImageData(0, 0, 1, 1).data;
      const res: [number, number, number, number] = [data[0], data[1], data[2], data[3] / 255];
      if (colorCache.size < 768) colorCache.set(cssColor, res);
      return res;
    }
  } catch {
    // Ignore malformed CSS color
  }
  return [0, 0, 0, 0];
}

function colorDistSq(a: [number, number, number], b: [number, number, number]): number {
  const dr = a[0] - b[0];
  const dg = a[1] - b[1];
  const db = a[2] - b[2];
  return dr * dr + dg * dg + db * db;
}

function chromaScore(r: number, g: number, b: number): number {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  return max - min;
}

function detectBackdropColor(rootEl?: HTMLElement | null): [number, number, number] {
  const candidates: Array<Element | null | undefined> = [
    rootEl?.querySelector('main'),
    rootEl,
    rootEl?.firstElementChild,
    typeof document !== 'undefined' ? document.body : null,
    typeof document !== 'undefined' ? document.documentElement : null,
  ];
  for (const el of candidates) {
    if (!el) continue;
    const bg = parseCssColor(window.getComputedStyle(el).backgroundColor);
    if (bg[3] > 0.65) {
      return [bg[0], bg[1], bg[2]];
    }
  }
  const isDark =
    typeof document !== 'undefined' && document.documentElement.classList.contains('dark');
  return isDark ? [15, 18, 16] : [247, 247, 245];
}

function strideFilter<T>(arr: T[], maxCount: number): T[] {
  if (arr.length <= maxCount) return arr;
  const out: T[] = new Array(maxCount);
  const step = arr.length / maxCount;
  for (let i = 0; i < maxCount; i++) {
    out[i] = arr[Math.floor(i * step)];
  }
  return out;
}

/**
 * High-Density DOM Element & Atmospheric Grain Sampler (~48,000 fine particles).
 * Samples text runs, borders, surfaces, SVG paths, and embedded media with
 * authentic resolved colors plus dual harmonic accent extraction for fluid
 * perceptual OKLCh color-gradient transfers across the full canvas.
 */
export function captureDomParticleField(rootEl?: HTMLElement | null): CapturedParticleField {
  if (typeof document === 'undefined' || typeof window === 'undefined') {
    return {
      particles: [],
      bgColor: [247, 247, 245],
      accentColor: [46, 111, 78],
      secondaryAccent: [92, 134, 188],
      width: 1280,
      height: 720,
    };
  }

  const vw = window.innerWidth || 1280;
  const vh = window.innerHeight || 720;
  const root = rootEl || document.body;
  const bgColor = detectBackdropColor(root);

  const textParticles: CapturedParticle[] = [];
  const edgeParticles: CapturedParticle[] = [];
  const fillParticles: CapturedParticle[] = [];

  // Track top chromatic clusters so palette selection isn't skewed by a tiny outlier pixel
  const accentBins = new Map<string, { r: number; g: number; b: number; weight: number; chroma: number }>();

  const considerAccent = (r: number, g: number, b: number, a: number, weight = 1) => {
    if (a < 0.38) return;
    const s = chromaScore(r, g, b);
    if (s < 22) return;
    const qr = (r >> 4) << 4;
    const qg = (g >> 4) << 4;
    const qb = (b >> 4) << 4;
    const key = `${qr},${qg},${qb}`;
    const prev = accentBins.get(key);
    const w = weight * (0.65 + s / 160);
    if (prev) {
      const totalW = prev.weight + w;
      prev.r = (prev.r * prev.weight + r * w) / totalW;
      prev.g = (prev.g * prev.weight + g * w) / totalW;
      prev.b = (prev.b * prev.weight + b * w) / totalW;
      prev.weight = totalW;
    } else if (accentBins.size < 96) {
      accentBins.set(key, { r, g, b, weight: w, chroma: s });
    }
  };

  const textRange = document.createRange();
  let mediaCanvas: HTMLCanvasElement | null = null;
  let mediaCtx: CanvasRenderingContext2D | null = null;

  const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'HEAD', 'META', 'LINK']);

  const walk = (el: Element, isRoot: boolean) => {
    if (SKIP_TAGS.has(el.tagName)) return;
    if (el.hasAttribute('data-particle-morph-overlay')) return;

    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden') return;
    if (!isRoot && parseFloat(style.opacity) < 0.05) return;

    const rect = el.getBoundingClientRect();
    const cx = Math.max(0, rect.left);
    const cy = Math.max(0, rect.top);
    const cr = Math.min(vw, rect.right);
    const cb = Math.min(vh, rect.bottom);
    const cw = cr - cx;
    const ch = cb - cy;

    const clipsChildren =
      style.overflow === 'hidden' ||
      style.overflow === 'clip' ||
      style.overflow === 'scroll' ||
      style.overflow === 'auto' ||
      style.overflowX === 'hidden' ||
      style.overflowY === 'hidden';

    if ((cw < 1 || ch < 1) && clipsChildren) return;

    const tag = el.tagName.toLowerCase();

    if (cw >= 1.5 && ch >= 1.5) {
      // 1. Visible element background surface stipple (high grainy density)
      const bg = parseCssColor(style.backgroundColor);
      const isFullBackdrop =
        cw > vw * 0.92 &&
        ch > vh * 0.92 &&
        colorDistSq([bg[0], bg[1], bg[2]], bgColor) < 196;

      if (bg[3] > 0.08 && !isFullBackdrop) {
        considerAccent(bg[0], bg[1], bg[2], bg[3], Math.min(8, Math.sqrt(cw * ch) / 48));
        const area = cw * ch;
        const isInteractiveOrCard =
          tag === 'button' ||
          tag === 'input' ||
          tag === 'textarea' ||
          el.hasAttribute('data-labs-node') ||
          el.hasAttribute('data-labs-frame') ||
          el.hasAttribute('data-pdf-block') ||
          el.hasAttribute('data-notepad-id') ||
          cw < 420;
        const cap = isInteractiveOrCard ? 320 : 540;
        const density = isInteractiveOrCard ? 0.68 : 0.48;
        const count = Math.min(cap, Math.max(10, Math.round(Math.sqrt(area) * density)));

        const seedOffset = ((Math.round(rect.left) * 17 + Math.round(rect.top) * 31) & 4095) + 1;
        for (let i = 0; i < count; i++) {
          const k = i + seedOffset;
          const u = (k * 0.7548776662466927) % 1;
          const v = (k * 0.5698402909980532) % 1;
          fillParticles.push({
            x: cx + u * cw,
            y: cy + v * ch,
            r: bg[0],
            g: bg[1],
            b: bg[2],
            a: Math.min(0.94, Math.max(0.42, bg[3])),
            size: cw < 140 && ch < 60 ? 1.15 : 1.32,
            priority: 1,
          });
        }
      }

      // 2. Crisp hairline & frame borders
      const bTop = parseFloat(style.borderTopWidth) || 0;
      const bBottom = parseFloat(style.borderBottomWidth) || 0;
      const bLeft = parseFloat(style.borderLeftWidth) || 0;
      const bRight = parseFloat(style.borderRightWidth) || 0;

      const sampleEdge = (
        x1: number,
        y1: number,
        x2: number,
        y2: number,
        colorStr: string
      ) => {
        const bc = parseCssColor(colorStr);
        if (bc[3] < 0.06) return;
        considerAccent(bc[0], bc[1], bc[2], bc[3], 1.5);
        const len = Math.hypot(x2 - x1, y2 - y1);
        if (len < 3) return;
        const steps = Math.min(160, Math.max(4, Math.round(len / 2.6)));
        for (let s = 0; s <= steps; s++) {
          const t = s / steps;
          const jitter = (((s * 37) % 7) - 3) * 0.14;
          const px = x1 + (x2 - x1) * t + jitter;
          const py = y1 + (y2 - y1) * t - jitter;
          if (px < 0 || px > vw || py < 0 || py > vh) continue;
          edgeParticles.push({
            x: px,
            y: py,
            r: bc[0],
            g: bc[1],
            b: bc[2],
            a: Math.min(0.96, Math.max(0.55, bc[3] * 1.4)),
            size: 1.08,
            priority: 2,
          });
        }
      };

      if (bTop >= 0.5 && rect.top >= -2 && rect.top <= vh + 2) {
        sampleEdge(cx, rect.top, cr, rect.top, style.borderTopColor);
      }
      if (bBottom >= 0.5 && rect.bottom >= -2 && rect.bottom <= vh + 2) {
        sampleEdge(cx, rect.bottom, cr, rect.bottom, style.borderBottomColor);
      }
      if (bLeft >= 0.5 && rect.left >= -2 && rect.left <= vw + 2) {
        sampleEdge(rect.left, cy, rect.left, cb, style.borderLeftColor);
      }
      if (bRight >= 0.5 && rect.right >= -2 && rect.right <= vw + 2) {
        sampleEdge(rect.right, cy, rect.right, cb, style.borderRightColor);
      }

      // 3. SVG icons, diagrams, and Bezier wire connections
      if (tag === 'svg') {
        const textCol = parseCssColor(style.color);
        const shapes = el.querySelectorAll('path, line, circle, rect');
        let addedSvgPoints = 0;

        shapes.forEach((shape) => {
          if (addedSvgPoints > 240) return;
          const sStyle = window.getComputedStyle(shape);
          const strokeCol = parseCssColor(
            sStyle.stroke && sStyle.stroke !== 'none' ? sStyle.stroke : style.color
          );
          const fillCol = parseCssColor(
            sStyle.fill && sStyle.fill !== 'none' ? sStyle.fill : style.color
          );
          const col = strokeCol[3] > 0.08 ? strokeCol : fillCol[3] > 0.08 ? fillCol : textCol;
          if (col[3] < 0.08) return;
          considerAccent(col[0], col[1], col[2], col[3], 1.8);

          if (shape instanceof SVGGeometryElement && typeof shape.getTotalLength === 'function') {
            try {
              const totalLen = shape.getTotalLength();
              const ctm = shape.getScreenCTM();
              if (totalLen > 1 && ctm) {
                const samples = Math.min(72, Math.max(8, Math.round(totalLen / 5.2)));
                for (let k = 0; k <= samples; k++) {
                  const pt = shape.getPointAtLength((totalLen * k) / samples);
                  const sx = pt.x * ctm.a + pt.y * ctm.c + ctm.e;
                  const sy = pt.x * ctm.b + pt.y * ctm.d + ctm.f;
                  if (sx >= 0 && sx <= vw && sy >= 0 && sy <= vh) {
                    edgeParticles.push({
                      x: sx,
                      y: sy,
                      r: col[0],
                      g: col[1],
                      b: col[2],
                      a: Math.min(0.96, Math.max(0.62, col[3])),
                      size: 1.12,
                      priority: 2,
                    });
                    addedSvgPoints++;
                  }
                }
              }
            } catch {
              // Skip non-rendered geometry
            }
          }
        });

        if (addedSvgPoints === 0 && cw <= 64 && ch <= 64 && textCol[3] > 0.1) {
          for (let k = 0; k < 22; k++) {
            const u = (k * 0.754877) % 1;
            const v = (k * 0.56984) % 1;
            edgeParticles.push({
              x: cx + u * cw,
              y: cy + v * ch,
              r: textCol[0],
              g: textCol[1],
              b: textCol[2],
              a: 0.9,
              size: 1.1,
              priority: 2,
            });
          }
        }
        return;
      }

      // 4. Embedded Canvas or Image pixel sampling (high-res 48x48 grid)
      if ((tag === 'canvas' || (tag === 'img' && (el as HTMLImageElement).complete)) && cw >= 10 && ch >= 10) {
        try {
          if (!mediaCanvas) {
            mediaCanvas = document.createElement('canvas');
            mediaCanvas.width = 48;
            mediaCanvas.height = 48;
            mediaCtx = mediaCanvas.getContext('2d', { willReadFrequently: true });
          }
          if (mediaCtx) {
            mediaCtx.clearRect(0, 0, 48, 48);
            mediaCtx.drawImage(el as CanvasImageSource, 0, 0, 48, 48);
            const pxData = mediaCtx.getImageData(0, 0, 48, 48).data;
            for (let py = 0; py < 48; py += 2) {
              for (let px = 0; px < 48; px += 2) {
                const idx = (py * 48 + px) * 4;
                const a = pxData[idx + 3] / 255;
                if (a < 0.15) continue;
                const r = pxData[idx];
                const g = pxData[idx + 1];
                const b = pxData[idx + 2];
                if (colorDistSq([r, g, b], bgColor) < 81) continue;
                considerAccent(r, g, b, a, 0.9);
                edgeParticles.push({
                  x: cx + ((px + 0.5) / 48) * cw,
                  y: cy + ((py + 0.5) / 48) * ch,
                  r,
                  g,
                  b,
                  a: Math.min(0.95, a),
                  size: 1.25,
                  priority: 2,
                });
              }
            }
          }
        } catch {
          for (let k = 0; k < 44; k++) {
            const u = (k * 0.754877) % 1;
            const v = (k * 0.56984) % 1;
            edgeParticles.push({
              x: cx + u * cw,
              y: cy + v * ch,
              r: 148,
              g: 156,
              b: 168,
              a: 0.68,
              size: 1.2,
              priority: 2,
            });
          }
        }
      }

      // 5. Direct Text Nodes -> Hyper-dense multi-row typographic ink grain
      const textCol = parseCssColor(style.color);
      if (textCol[3] > 0.08) {
        considerAccent(textCol[0], textCol[1], textCol[2], textCol[3], 1.2);
        for (let i = 0; i < el.childNodes.length; i++) {
          const child = el.childNodes[i];
          if (child.nodeType !== Node.TEXT_NODE) continue;
          const txt = child.textContent;
          if (!txt || !txt.trim()) continue;

          try {
            textRange.selectNodeContents(child);
            const clientRects = textRange.getClientRects();
            for (let rIdx = 0; rIdx < clientRects.length; rIdx++) {
              const lr = clientRects[rIdx];
              const lx = Math.max(0, lr.left);
              const ly = Math.max(0, lr.top);
              const lrx = Math.min(vw, lr.right);
              const lby = Math.min(vh, lr.bottom);
              const lw = lrx - lx;
              const lh = lby - ly;
              if (lw < 2 || lh < 4) continue;

              const cols = Math.min(240, Math.max(7, Math.round(lw / 1.45)));
              const rows = lh > 28 ? 5 : lh > 18 ? 4 : 3;
              for (let row = 0; row < rows; row++) {
                const bandY = ly + lh * (0.24 + (row / Math.max(1, rows - 1)) * 0.5);
                for (let col = 0; col < cols; col++) {
                  const h = Math.sin((col + 1) * 19.3 + (row + 1) * 7.1 + lx * 0.13) * 43758.5453;
                  const frac = h - Math.floor(h);
                  const tx = lx + ((col + (row % 2) * 0.45) / cols) * lw + (frac - 0.5) * 1.1;
                  const ty = bandY + (frac - 0.5) * 1.7;
                  textParticles.push({
                    x: tx,
                    y: ty,
                    r: textCol[0],
                    g: textCol[1],
                    b: textCol[2],
                    a: Math.min(0.97, Math.max(0.7, textCol[3])),
                    size: lh > 22 ? 1.18 : 0.98,
                    priority: 3,
                  });
                }
              }
            }
          } catch {
            // Range measurement error on detached node
          }
        }
      }
    }

    for (let i = 0; i < el.children.length; i++) {
      walk(el.children[i], false);
    }
  };

  walk(root, true);

  // Resolve primary + harmonious secondary accent colors from weighted DOM bins
  let bestAccent: [number, number, number] = [46, 111, 78];
  let secondaryAccent: [number, number, number] = [94, 138, 204];

  if (accentBins.size > 0) {
    const sortedBins = Array.from(accentBins.values()).sort(
      (a, b) => b.weight * (0.5 + b.chroma / 120) - a.weight * (0.5 + a.chroma / 120)
    );
    const p0 = sortedBins[0];
    bestAccent = [Math.round(p0.r), Math.round(p0.g), Math.round(p0.b)];
    const bestLab = rgbToOklab(bestAccent[0], bestAccent[1], bestAccent[2]);
    const bestHue = Math.atan2(bestLab[2], bestLab[1]);

    let foundSecondary = false;
    for (let i = 1; i < sortedBins.length; i++) {
      const cand: [number, number, number] = [
        Math.round(sortedBins[i].r),
        Math.round(sortedBins[i].g),
        Math.round(sortedBins[i].b),
      ];
      const candLab = rgbToOklab(cand[0], cand[1], cand[2]);
      const candC = Math.hypot(candLab[1], candLab[2]);
      if (candC < 0.045) continue;
      let dh = Math.abs(Math.atan2(candLab[2], candLab[1]) - bestHue);
      if (dh > Math.PI) dh = Math.PI * 2 - dh;
      if (dh > 0.55) {
        secondaryAccent = cand;
        foundSecondary = true;
        break;
      }
    }

    if (!foundSecondary) {
      const rot = rotateOklabHue(bestLab, 0.72, 0.09);
      secondaryAccent = oklabToRgbFast(rot[0], rot[1], rot[2]);
    }
  } else {
    const fallbackLab = rgbToOklab(bestAccent[0], bestAccent[1], bestAccent[2]);
    const rot = rotateOklabHue(fallbackLab, 0.72, 0.09);
    secondaryAccent = oklabToRgbFast(rot[0], rot[1], rot[2]);
  }

  // Allocate generous 48k particle budget across DOM elements + dedicated full-canvas grainy veil
  const domBudget = MAX_PARTICLE_BUDGET - AMBIENT_GRAIN_TARGET;
  const keptText = strideFilter(textParticles, 19500);
  const remainingAfterText = Math.max(0, domBudget - keptText.length);
  const keptEdges = strideFilter(edgeParticles, Math.min(13000, Math.floor(remainingAfterText * 0.6)));
  const remainingForFill = Math.max(4000, domBudget - keptText.length - keptEdges.length);
  const keptFill = strideFilter(fillParticles, remainingForFill);

  const combined = [...keptText, ...keptEdges, ...keptFill];

  // Always seed a continuous full-canvas fine grain field so negative space breathes with sand-like texture
  const ambientCount = Math.max(AMBIENT_GRAIN_TARGET, MIN_PARTICLE_FLOOR - combined.length);
  const isDarkBg = bgColor[0] * 0.299 + bgColor[1] * 0.587 + bgColor[2] * 0.114 < 128;
  const baseMistTone: [number, number, number] = isDarkBg ? [136, 152, 156] : [108, 118, 114];
  const mistWarm = lerpOklchRgb(baseMistTone, bestAccent, 0.36);
  const mistCool = lerpOklchRgb(baseMistTone, secondaryAccent, 0.38);

  for (let i = 0; i < ambientCount; i++) {
    const k = i + 53;
    const u = (k * 0.7548776662466927) % 1;
    const v = (k * 0.5698402909980532) % 1;
    const gradPos = clamp01(u * 0.65 + v * 0.35);
    const c = lerpOklchRgb(mistWarm, mistCool, gradPos);
    const alphaVar = 0.26 + ((i * 19) % 11) * 0.022;
    combined.push({
      x: u * vw,
      y: v * vh,
      r: c[0],
      g: c[1],
      b: c[2],
      a: alphaVar,
      size: 0.92 + ((i * 7) % 5) * 0.08,
      priority: 1,
    });
  }

  return {
    particles: combined,
    bgColor,
    accentColor: bestAccent,
    secondaryAccent,
    width: vw,
    height: vh,
  };
}

// Zero-allocation curl flow output scalars
let curlVx = 0;
let curlVy = 0;

function sampleCurlVelocityScalar(x: number, y: number, w: number, h: number, timeSec: number): void {
  const nx = (x / w) * 3.3;
  const ny = (y / h) * 2.6;
  const t = timeSec * 0.92;
  curlVx =
    Math.sin(ny * 2.25 + t) * 56 +
    Math.cos((nx - ny) * 1.9 - t * 0.82) * 38 +
    Math.sin(ny * 4.6 - t * 1.25) * 17;
  curlVy =
    Math.cos(nx * 2.1 - t * 0.88) * 52 +
    Math.sin((nx + ny) * 1.7 + t * 0.74) * 34 +
    Math.cos(nx * 4.2 + t * 1.12) * 15;
}

/**
 * High-Density Bilinear Pixel-Buffer Element-to-Particle Morph Engine.
 *
 * - Captures up to ~48,000 grainy micro-particles across text runs, borders,
 *   SVG vectors, UI surfaces, media, and an atmospheric canvas grain veil.
 * - Preserves theme luminance (never forces black) with continuous 4-stop
 *   OKLCh shortest-arc color-gradient interpolation + 3-lobe ambient washes.
 * - Physically routes particles in coherent curl ribbons toward laid-out
 *   destination DOM coordinates when ready, then seamlessly cross-fades.
 */
export const ParticleWaveTransition: React.FC<ParticleWaveTransitionProps> = ({
  active,
  direction,
  destinationReady = true,
  sourceField,
  onSwapRoute,
  onBeginReveal,
  onComplete,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const hintRef = useRef<HTMLDivElement | null>(null);

  const onSwapRef = useRef(onSwapRoute);
  const onBeginRevealRef = useRef(onBeginReveal);
  const onCompleteRef = useRef(onComplete);
  const sourceFieldRef = useRef(sourceField);
  const destinationReadyRef = useRef(destinationReady);

  onSwapRef.current = onSwapRoute;
  onBeginRevealRef.current = onBeginReveal;
  onCompleteRef.current = onComplete;
  sourceFieldRef.current = sourceField;
  destinationReadyRef.current = destinationReady;

  useEffect(() => {
    if (!active) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    if (prefersReducedMotion) {
      let swapped = false;
      let done = false;
      const swapTimer = window.setTimeout(() => {
        swapped = true;
        onSwapRef.current();
      }, 90);

      const pollReady = window.setInterval(() => {
        if (swapped && destinationReadyRef.current && !done) {
          done = true;
          window.clearInterval(pollReady);
          onBeginRevealRef.current?.();
          onCompleteRef.current();
        }
      }, 45);

      const maxTimer = window.setTimeout(() => {
        if (!done) {
          done = true;
          window.clearInterval(pollReady);
          onBeginRevealRef.current?.();
          onCompleteRef.current();
        }
      }, 4500);

      return () => {
        window.clearTimeout(swapTimer);
        window.clearInterval(pollReady);
        window.clearTimeout(maxTimer);
      };
    }

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { alpha: true });
    if (!ctx) return;

    // Reusable offscreen ImageData buffer for 48k+ bilinear sub-pixel splats at 60fps
    const bufCanvas = document.createElement('canvas');
    const bufCtx = bufCanvas.getContext('2d', { alpha: true });
    if (!bufCtx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    let width = window.innerWidth || 1280;
    let height = window.innerHeight || 720;
    let bufW = Math.min(width, 1440);
    let bufH = Math.max(1, Math.round(bufW * (height / Math.max(1, width))));
    let imgData = bufCtx.createImageData(bufW, bufH);
    let buf32 = new Uint32Array(imgData.data.buffer);

    const resize = () => {
      width = window.innerWidth || 1280;
      height = window.innerHeight || 720;
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      bufW = Math.max(1, Math.min(width, 1440));
      bufH = Math.max(1, Math.round(bufW * (height / Math.max(1, width))));
      bufCanvas.width = bufW;
      bufCanvas.height = bufH;
      imgData = bufCtx.createImageData(bufW, bufH);
      buf32 = new Uint32Array(imgData.data.buffer);
    };
    resize();
    window.addEventListener('resize', resize);

    // Fine tactile analog film-grain overlay
    const grainSize = 160;
    const grainCanvas = document.createElement('canvas');
    grainCanvas.width = grainSize;
    grainCanvas.height = grainSize;
    const gCtx = grainCanvas.getContext('2d');
    let grainPattern: CanvasPattern | null = null;
    if (gCtx) {
      const gImg = gCtx.createImageData(grainSize, grainSize);
      const gd = gImg.data;
      for (let i = 0; i < gd.length; i += 4) {
        const g = Math.round(((Math.random() + Math.random()) * 0.5) * 255);
        gd[i] = g;
        gd[i + 1] = g;
        gd[i + 2] = g;
        gd[i + 3] = 18;
      }
      gCtx.putImageData(gImg, 0, 0);
      grainPattern = ctx.createPattern(grainCanvas, 'repeat');
    }

    const initialField = sourceFieldRef.current || captureDomParticleField();
    const srcParticles = initialField.particles;
    const srcBg = initialField.bgColor;
    const srcAccent = initialField.accentColor;
    const srcAccentLab = rgbToOklab(srcAccent[0], srcAccent[1], srcAccent[2]);
    const srcSecondaryRgb =
      initialField.secondaryAccent ||
      (() => {
        const rot = rotateOklabHue(srcAccentLab, 0.72, 0.09);
        return oklabToRgbFast(rot[0], rot[1], rot[2]);
      })();
    const srcSecondaryLab = rgbToOklab(srcSecondaryRgb[0], srcSecondaryRgb[1], srcSecondaryRgb[2]);

    const isDarkTheme = document.documentElement.classList.contains('dark');
    let dstBg: [number, number, number] =
      direction === 'to-labs'
        ? isDarkTheme
          ? [11, 13, 12]
          : [247, 247, 245]
        : isDarkTheme
        ? [9, 10, 14]
        : [248, 250, 252];
    let dstAccent: [number, number, number] =
      direction === 'to-labs' ? [46, 111, 78] : [99, 102, 241];
    let dstSecondary: [number, number, number] =
      direction === 'to-labs' ? [78, 148, 132] : [139, 92, 246];

    // Theme-preserving atmospheric bridge color (never plunges light mode to black)
    const srcBgLab = rgbToOklab(srcBg[0], srcBg[1], srcBg[2]);
    const expDstBgLab = rgbToOklab(dstBg[0], dstBg[1], dstBg[2]);
    lerpOklabChromaSmooth(
      srcBgLab[0],
      srcBgLab[1],
      srcBgLab[2],
      expDstBgLab[0],
      expDstBgLab[1],
      expDstBgLab[2],
      0.46
    );
    const bridgeBgLab: [number, number, number] = [outMixL, outMixA, outMixB];

    let dstAccentLab = rgbToOklab(dstAccent[0], dstAccent[1], dstAccent[2]);
    let dstSecondaryLab = rgbToOklab(dstSecondary[0], dstSecondary[1], dstSecondary[2]);
    let dstBgLab = expDstBgLab;

    const initialCount = Math.max(1, srcParticles.length);
    const MAX_ALLOC = Math.max(initialCount, MAX_PARTICLE_BUDGET + 4000);

    let count = initialCount;
    const curX = new Float32Array(MAX_ALLOC);
    const curY = new Float32Array(MAX_ALLOC);
    const curL = new Float32Array(MAX_ALLOC);
    const curLabA = new Float32Array(MAX_ALLOC);
    const curLabB = new Float32Array(MAX_ALLOC);
    const curAlpha = new Float32Array(MAX_ALLOC);
    const curSize = new Float32Array(MAX_ALLOC);
    const dissolveWave = new Float32Array(MAX_ALLOC);
    const swirlSeed = new Float32Array(MAX_ALLOC);
    const grainDither = new Float32Array(MAX_ALLOC);

    // Source OKLab snapshot (for smooth fluid gradient interpolation across disintegrate + suspend)
    const baseL = new Float32Array(MAX_ALLOC);
    const baseLabA = new Float32Array(MAX_ALLOC);
    const baseLabB = new Float32Array(MAX_ALLOC);

    // Reassembly endpoints
    const startX = new Float32Array(MAX_ALLOC);
    const startY = new Float32Array(MAX_ALLOC);
    const startL = new Float32Array(MAX_ALLOC);
    const startLabA = new Float32Array(MAX_ALLOC);
    const startLabB = new Float32Array(MAX_ALLOC);
    const startAlpha = new Float32Array(MAX_ALLOC);
    const startSize = new Float32Array(MAX_ALLOC);

    const dstX = new Float32Array(MAX_ALLOC);
    const dstY = new Float32Array(MAX_ALLOC);
    const dstL = new Float32Array(MAX_ALLOC);
    const dstLabA = new Float32Array(MAX_ALLOC);
    const dstLabB = new Float32Array(MAX_ALLOC);
    const dstAlpha = new Float32Array(MAX_ALLOC);
    const dstSize = new Float32Array(MAX_ALLOC);
    const dstDelay = new Float32Array(MAX_ALLOC);
    const arcSign = new Float32Array(MAX_ALLOC);

    const dirSign = direction === 'to-labs' ? 1 : -1;

    for (let i = 0; i < count; i++) {
      const p = srcParticles[i];
      curX[i] = p.x;
      curY[i] = p.y;
      const lab = rgbToOklab(p.r, p.g, p.b);
      curL[i] = lab[0];
      curLabA[i] = lab[1];
      curLabB[i] = lab[2];
      baseL[i] = lab[0];
      baseLabA[i] = lab[1];
      baseLabB[i] = lab[2];
      curAlpha[i] = p.a;
      curSize[i] = p.size;

      const nx = clamp01(p.x / width);
      const ny = clamp01(p.y / height);
      const diag = direction === 'to-labs' ? nx * 0.62 + ny * 0.38 : (1 - nx) * 0.62 + ny * 0.38;
      const hash = Math.sin(i * 12.9898 + 4.1414) * 43758.5453;
      const frac = hash - Math.floor(hash);
      dissolveWave[i] = clamp01(diag * 0.56 + frac * 0.14);
      swirlSeed[i] = (frac - 0.5) * 2;
      grainDither[i] = (((i * 29) % 17) / 16 - 0.5) * 0.045;
    }

    const prepareReassembleTargets = () => {
      const destRoot = document.querySelector('[data-morph-stage="destination"]') as HTMLElement | null;
      const destField = captureDomParticleField(destRoot);
      dstBg = destField.bgColor;
      dstAccent = destField.accentColor;
      dstBgLab = rgbToOklab(dstBg[0], dstBg[1], dstBg[2]);
      dstAccentLab = rgbToOklab(dstAccent[0], dstAccent[1], dstAccent[2]);
      if (destField.secondaryAccent) {
        dstSecondary = destField.secondaryAccent;
      } else {
        const rot = rotateOklabHue(dstAccentLab, 0.72, 0.09);
        dstSecondary = oklabToRgbFast(rot[0], rot[1], rot[2]);
      }
      dstSecondaryLab = rgbToOklab(dstSecondary[0], dstSecondary[1], dstSecondary[2]);

      const targets = destField.particles;
      if (targets.length === 0) return;

      const activeIndices = new Array<number>(count);
      for (let i = 0; i < count; i++) activeIndices[i] = i;
      activeIndices.sort((a, b) => {
        const ka = Math.floor(curY[a] / 38) * 16384 + curX[a];
        const kb = Math.floor(curY[b] / 38) * 16384 + curX[b];
        return ka - kb;
      });

      const targetOrder = new Array<number>(targets.length);
      for (let i = 0; i < targets.length; i++) targetOrder[i] = i;
      targetOrder.sort((a, b) => {
        const ta = targets[a];
        const tb = targets[b];
        const ka = Math.floor(ta.y / 38) * 16384 + ta.x;
        const kb = Math.floor(tb.y / 38) * 16384 + tb.x;
        return ka - kb;
      });

      const nextCount = Math.min(MAX_ALLOC, Math.max(count, targets.length));

      for (let k = 0; k < nextCount; k++) {
        const srcSlot = activeIndices[Math.min(count - 1, Math.floor((k / nextCount) * count))];
        const dstSlot = targetOrder[Math.min(targets.length - 1, Math.floor((k / nextCount) * targets.length))];
        const tgt = targets[dstSlot];

        const isClone = k >= count;
        const h = Math.sin(k * 78.233 + 1.9) * 43758.5453;
        const frac = h - Math.floor(h);

        startX[k] = curX[srcSlot] + (isClone ? (frac - 0.5) * 16 : 0);
        startY[k] = curY[srcSlot] + (isClone ? ((frac * 7) % 1 - 0.5) * 16 : 0);
        startL[k] = curL[srcSlot];
        startLabA[k] = curLabA[srcSlot];
        startLabB[k] = curLabB[srcSlot];
        startAlpha[k] = curAlpha[srcSlot];
        startSize[k] = curSize[srcSlot];

        dstX[k] = tgt.x;
        dstY[k] = tgt.y;
        const tLab = rgbToOklab(tgt.r, tgt.g, tgt.b);
        dstL[k] = tLab[0];
        dstLabA[k] = tLab[1];
        dstLabB[k] = tLab[2];
        dstAlpha[k] = tgt.a;
        dstSize[k] = tgt.size;

        const nx = clamp01(tgt.x / width);
        const ny = clamp01(tgt.y / height);
        const sweep = direction === 'to-labs' ? nx * 0.58 + ny * 0.42 : (1 - nx) * 0.58 + ny * 0.42;
        dstDelay[k] = clamp01(sweep * 0.22 + frac * 0.06);
        arcSign[k] = frac >= 0.5 ? 1 : -1;
        if (isClone) {
          grainDither[k] = (((k * 29) % 17) / 16 - 0.5) * 0.045;
        }
      }

      count = nextCount;
    };

    /**
     * Evaluate a continuous 4-stop perceptual OKLCh spatial-temporal color gradient field
     * into `outMixL / outMixA / outMixB` with zero heap allocations.
     */
    const evalFluidGradientStop = (nx: number, ny: number, timeSec: number, globalShift: number) => {
      const warp =
        0.14 * Math.sin(ny * 3.1 + timeSec * 0.85) +
        0.1 * Math.cos(nx * 2.7 - timeSec * 0.68);
      const u = clamp01(
        0.5 + 0.5 * Math.sin((nx * 1.95 - ny * 1.38 + warp) * Math.PI + timeSec * 1.05)
      );

      // Smoothly blend 4 harmonic anchors: srcAccent -> srcSecondary -> dstSecondary -> dstAccent
      const pos = clamp01(u * 0.68 + globalShift * 0.32) * 3;
      if (pos <= 1) {
        lerpOklabChromaSmooth(
          srcAccentLab[0],
          srcAccentLab[1],
          srcAccentLab[2],
          srcSecondaryLab[0],
          srcSecondaryLab[1],
          srcSecondaryLab[2],
          pos
        );
      } else if (pos <= 2) {
        lerpOklabChromaSmooth(
          srcSecondaryLab[0],
          srcSecondaryLab[1],
          srcSecondaryLab[2],
          dstSecondaryLab[0],
          dstSecondaryLab[1],
          dstSecondaryLab[2],
          pos - 1
        );
      } else {
        lerpOklabChromaSmooth(
          dstSecondaryLab[0],
          dstSecondaryLab[1],
          dstSecondaryLab[2],
          dstAccentLab[0],
          dstAccentLab[1],
          dstAccentLab[2],
          pos - 2
        );
      }
    };

    let phase: 'disintegrate' | 'suspend' | 'reassemble' = 'disintegrate';
    const startTime = performance.now();
    let prevNow = startTime;
    let suspendStart = 0;
    let reassembleStart = 0;
    let swapped = false;
    let revealStarted = false;
    let grainAccum = 0;
    let rafId = 0;

    const renderFrame = (now: number) => {
      const dtMs = Math.min(40, Math.max(4, now - prevNow));
      prevNow = now;
      const dtSec = dtMs / 1000;
      const elapsedSec = (now - startTime) / 1000;
      grainAccum += dtMs * 0.048;

      let curBgL = bridgeBgLab[0];
      let curBgA = bridgeBgLab[1];
      let curBgB = bridgeBgLab[2];
      let bgAlpha = 1;
      let washAlpha = 0.25;
      let grainAlpha = 0.28;
      let globalParticleAlpha = 1;
      let reassembleP = 0;

      // Continuous cross-phase gradient drift envelope (zero jump between disintegrate & suspend)
      const continuousMorphShift = smootherstep(0.22, 1.45, elapsedSec);

      if (phase === 'disintegrate') {
        const p = clamp01((now - startTime) / DISINTEGRATE_DURATION_MS);
        bgAlpha = smootherstep(0.0, 0.22, p);
        const bgShift = smootherstep(0.12, 0.96, p);
        lerpOklabChromaSmooth(
          srcBgLab[0],
          srcBgLab[1],
          srcBgLab[2],
          bridgeBgLab[0],
          bridgeBgLab[1],
          bridgeBgLab[2],
          bgShift
        );
        curBgL = outMixL;
        curBgA = outMixA;
        curBgB = outMixB;
        washAlpha = smootherstep(0.12, 0.92, p) * 0.25;
        grainAlpha = smootherstep(0.05, 0.42, p) * 0.28;
        const gradientStrength = smootherstep(0.14, 0.98, p) * 0.56;

        for (let i = 0; i < count; i++) {
          const localDetached = clamp01((p - dissolveWave[i] * 0.5) / 0.5);
          if (localDetached > 0.001) {
            sampleCurlVelocityScalar(curX[i], curY[i], width, height, elapsedSec);
            const drive = easeOutCubic(localDetached) * dtSec * 2.1;
            curX[i] += (curlVx + dirSign * 40 + swirlSeed[i] * 24) * drive;
            curY[i] += (curlVy - 16 + swirlSeed[i] * 20) * drive;
            curSize[i] = lerp(curSize[i], 1.18, dtSec * 3.4);

            evalFluidGradientStop(curX[i] / width, curY[i] / height, elapsedSec, continuousMorphShift);
            const gradL = outMixL;
            const gradA = outMixA;
            const gradB = outMixB;
            const mix = gradientStrength * easeOutCubic(localDetached);
            lerpOklabChromaSmooth(baseL[i], baseLabA[i], baseLabB[i], gradL, gradA, gradB, mix);
            curL[i] = lerp(baseL[i], outMixL, 0.72);
            curLabA[i] = outMixA;
            curLabB[i] = outMixB;
          }
        }

        if (!swapped && p >= 0.88 && bgAlpha >= 0.999) {
          swapped = true;
          onSwapRef.current();
        }

        if (p >= 1) {
          if (!swapped) {
            swapped = true;
            onSwapRef.current();
          }
          phase = 'suspend';
          suspendStart = now;
        }
      } else if (phase === 'suspend') {
        const suspendElapsed = now - suspendStart;
        bgAlpha = 1;
        curBgL = bridgeBgLab[0];
        curBgA = bridgeBgLab[1];
        curBgB = bridgeBgLab[2];
        washAlpha = 0.26;
        grainAlpha = 0.28;
        const gradientStrength = 0.56 + smootherstep(0, 500, suspendElapsed) * 0.12;

        for (let i = 0; i < count; i++) {
          sampleCurlVelocityScalar(curX[i], curY[i], width, height, elapsedSec);
          curX[i] += (curlVx + swirlSeed[i] * 14) * dtSec * 1.42;
          curY[i] += (curlVy + swirlSeed[i] * 12) * dtSec * 1.42;

          if (curX[i] < -28) curX[i] = width + 24;
          else if (curX[i] > width + 28) curX[i] = -24;
          if (curY[i] < -28) curY[i] = height + 24;
          else if (curY[i] > height + 28) curY[i] = -24;

          evalFluidGradientStop(curX[i] / width, curY[i] / height, elapsedSec, continuousMorphShift);
          lerpOklabChromaSmooth(
            baseL[i],
            baseLabA[i],
            baseLabB[i],
            outMixL,
            outMixA,
            outMixB,
            gradientStrength
          );
          curL[i] = lerp(baseL[i], outMixL, 0.72);
          curLabA[i] = outMixA;
          curLabB[i] = outMixB;
        }

        if (hintRef.current) {
          const showHint = !destinationReadyRef.current && suspendElapsed > 620;
          hintRef.current.style.opacity = showHint ? '0.85' : '0';
        }

        const readyToAssemble =
          (destinationReadyRef.current && suspendElapsed >= MIN_SUSPEND_HOLD_MS) ||
          suspendElapsed >= MAX_SUSPEND_HOLD_MS;

        if (readyToAssemble) {
          if (hintRef.current) hintRef.current.style.opacity = '0';
          prepareReassembleTargets();
          phase = 'reassemble';
          reassembleStart = now;
        }
      } else {
        reassembleP = clamp01((now - reassembleStart) / REASSEMBLE_DURATION_MS);

        const bgBlend = smootherstep(0.06, 0.86, reassembleP);
        lerpOklabChromaSmooth(
          bridgeBgLab[0],
          bridgeBgLab[1],
          bridgeBgLab[2],
          dstBgLab[0],
          dstBgLab[1],
          dstBgLab[2],
          bgBlend
        );
        curBgL = outMixL;
        curBgA = outMixA;
        curBgB = outMixB;

        if (!revealStarted && reassembleP >= 0.7) {
          revealStarted = true;
          onBeginRevealRef.current?.();
        }

        bgAlpha = 1 - smootherstep(0.7, 0.99, reassembleP);
        washAlpha = (1 - smootherstep(0.32, 0.88, reassembleP)) * 0.26;
        globalParticleAlpha = 1 - smootherstep(0.76, 1.0, reassembleP);
        grainAlpha = (1 - smootherstep(0.55, 0.96, reassembleP)) * 0.26;

        for (let i = 0; i < count; i++) {
          const d = dstDelay[i];
          const u = clamp01((reassembleP - d) / (1 - d));
          const ease = easeInOutQuint(u);
          const colorEase = smootherstep(0.04, 0.92, u);

          const dx = dstX[i] - startX[i];
          const dy = dstY[i] - startY[i];
          const dist = Math.hypot(dx, dy);
          const arcAmp = Math.sin(u * Math.PI) * Math.min(54, dist * 0.14) * arcSign[i];
          const invDist = dist > 1 ? 1 / dist : 0;
          const perpX = -dy * invDist;
          const perpY = dx * invDist;

          const px = lerp(startX[i], dstX[i], ease) + perpX * arcAmp;
          const py = lerp(startY[i], dstY[i], ease) + perpY * arcAmp;
          curX[i] = px;
          curY[i] = py;

          // Shortest-arc OKLCh morph blended smoothly with a travelling mid-flight ribbon wave
          lerpOklabChromaSmooth(
            startL[i],
            startLabA[i],
            startLabB[i],
            dstL[i],
            dstLabA[i],
            dstLabB[i],
            colorEase
          );
          const baseMorphL = outMixL;
          const baseMorphA = outMixA;
          const baseMorphB = outMixB;

          const ribbonStrength = Math.sin(u * Math.PI) * 0.34;
          if (ribbonStrength > 0.01) {
            evalFluidGradientStop(px / width, py / height, elapsedSec, 0.55 + colorEase * 0.45);
            lerpOklabChromaSmooth(
              baseMorphL,
              baseMorphA,
              baseMorphB,
              outMixL,
              outMixA,
              outMixB,
              ribbonStrength
            );
          }

          const crestGlow = Math.sin(u * Math.PI) * (curBgL < 0.5 ? 0.042 : -0.032);
          curL[i] = clamp01(outMixL + crestGlow);
          curLabA[i] = outMixA;
          curLabB[i] = outMixB;
          curAlpha[i] = lerp(startAlpha[i], dstAlpha[i], colorEase);
          curSize[i] = lerp(startSize[i], dstSize[i], ease);
        }
      }

      // 1. Render smooth OKLab backdrop + 3-lobe living multi-stop OKLCh mesh wash
      ctx.clearRect(0, 0, width, height);

      if (bgAlpha > 0.003) {
        const [br, bg, bb] = oklabToRgbFast(curBgL, curBgA, curBgB);
        ctx.fillStyle = `rgba(${br}, ${bg}, ${bb}, ${bgAlpha.toFixed(4)})`;
        ctx.fillRect(0, 0, width, height);

        if (washAlpha > 0.004) {
          const morphT =
            phase === 'disintegrate'
              ? ((now - startTime) / DISINTEGRATE_DURATION_MS) * 0.35
              : phase === 'suspend'
              ? 0.35 + Math.min(0.25, ((now - suspendStart) / 1400) * 0.25)
              : 0.6 + reassembleP * 0.4;

          const gx1 = width * (0.28 + Math.sin(elapsedSec * 0.68) * 0.14);
          const gy1 = height * (0.32 + Math.cos(elapsedSec * 0.58) * 0.12);
          const grad1 = ctx.createRadialGradient(gx1, gy1, 10, gx1, gy1, Math.max(width, height) * 0.74);
          const washCol1 = lerpOklchRgb(srcAccent, dstAccent, morphT);
          grad1.addColorStop(0, `rgba(${washCol1[0]}, ${washCol1[1]}, ${washCol1[2]}, ${(washAlpha * bgAlpha).toFixed(3)})`);
          grad1.addColorStop(1, `rgba(${br}, ${bg}, ${bb}, 0)`);
          ctx.fillStyle = grad1;
          ctx.fillRect(0, 0, width, height);

          const gx2 = width * (0.74 - Math.sin(elapsedSec * 0.52) * 0.14);
          const gy2 = height * (0.68 - Math.cos(elapsedSec * 0.64) * 0.12);
          const grad2 = ctx.createRadialGradient(gx2, gy2, 10, gx2, gy2, Math.max(width, height) * 0.7);
          const washCol2 = lerpOklchRgb(srcSecondaryRgb, dstSecondary, morphT);
          grad2.addColorStop(0, `rgba(${washCol2[0]}, ${washCol2[1]}, ${washCol2[2]}, ${(washAlpha * 0.88 * bgAlpha).toFixed(3)})`);
          grad2.addColorStop(1, `rgba(${br}, ${bg}, ${bb}, 0)`);
          ctx.fillStyle = grad2;
          ctx.fillRect(0, 0, width, height);

          const gx3 = width * (0.52 + Math.cos(elapsedSec * 0.46) * 0.18);
          const gy3 = height * (0.48 + Math.sin(elapsedSec * 0.54) * 0.16);
          const grad3 = ctx.createRadialGradient(gx3, gy3, 10, gx3, gy3, Math.max(width, height) * 0.58);
          const washCol3 = lerpOklchRgb(srcSecondaryRgb, dstAccent, morphT);
          grad3.addColorStop(0, `rgba(${washCol3[0]}, ${washCol3[1]}, ${washCol3[2]}, ${(washAlpha * 0.55 * bgAlpha).toFixed(3)})`);
          grad3.addColorStop(1, `rgba(${br}, ${bg}, ${bb}, 0)`);
          ctx.fillStyle = grad3;
          ctx.fillRect(0, 0, width, height);
        }
      }

      // 2. Render 48,000+ grainy particles via zero-allocation bilinear sub-pixel buffer
      if (globalParticleAlpha > 0.005) {
        buf32.fill(0);
        const pxData = imgData.data;
        const scaleX = bufW / width;
        const scaleY = bufH / height;
        const bgIsDark = curBgL < 0.5;
        const contrastAmt =
          phase === 'disintegrate'
            ? smootherstep(0.18, 0.9, (now - startTime) / DISINTEGRATE_DURATION_MS)
            : phase === 'suspend'
            ? 1
            : 1 - smootherstep(0.12, 0.72, reassembleP);
        const grainSpreadAmt =
          phase === 'disintegrate'
            ? smootherstep(0.1, 0.75, (now - startTime) / DISINTEGRATE_DURATION_MS)
            : phase === 'suspend'
            ? 1
            : 1 - smootherstep(0.35, 0.95, reassembleP);

        for (let i = 0; i < count; i++) {
          const fx = curX[i] * scaleX;
          const fy = curY[i] * scaleY;
          if (fx < 0 || fx >= bufW - 1 || fy < 0 || fy >= bufH - 1) continue;

          // Subtle tactile micro-luminance dither + crisp contrast separation from backdrop
          let pL = curL[i] + grainDither[i] * grainSpreadAmt;
          if (contrastAmt > 0.02) {
            const dL = Math.abs(pL - curBgL);
            if (dL < 0.17) {
              const push = (0.17 - dL) * 1.32 * contrastAmt;
              pL = bgIsDark ? pL + push : pL - push;
            }
          }
          pL = pL < 0 ? 0 : pL > 1 ? 1 : pL;

          // Inline OKLab -> sRGB LUT lookup (zero per-particle array allocation)
          const pA = curLabA[i];
          const pB = curLabB[i];
          const l_ = pL + 0.3963377774 * pA + 0.2158037573 * pB;
          const m_ = pL - 0.1055613458 * pA - 0.0638541728 * pB;
          const s_ = pL - 0.0894841775 * pA - 1.291485548 * pB;
          const lc = l_ * l_ * l_;
          const mc = m_ * m_ * m_;
          const sc = s_ * s_ * s_;

          const lr = +4.0767416621 * lc - 3.3077115913 * mc + 0.2309699292 * sc;
          const lg = -1.2684380046 * lc + 2.6097574011 * mc - 0.3413193965 * sc;
          const lb = -0.0041960863 * lc - 0.7034186147 * mc + 1.707614701 * sc;

          const pr = lr <= 0 ? 0 : lr >= 1 ? 255 : LIN_TO_SRGB[(lr * LIN_LUT_SIZE + 0.5) | 0];
          const pg = lg <= 0 ? 0 : lg >= 1 ? 255 : LIN_TO_SRGB[(lg * LIN_LUT_SIZE + 0.5) | 0];
          const pb = lb <= 0 ? 0 : lb >= 1 ? 255 : LIN_TO_SRGB[(lb * LIN_LUT_SIZE + 0.5) | 0];

          const baseA = clamp01(curAlpha[i] * globalParticleAlpha * (0.74 + curSize[i] * 0.2));
          if (baseA < 0.018) continue;

          const ix = fx | 0;
          const iy = fy | 0;
          const wx = fx - ix;
          const wy = fy - iy;
          const w00 = (1 - wx) * (1 - wy) * baseA;
          const w10 = wx * (1 - wy) * baseA;
          const w01 = (1 - wx) * wy * baseA;
          const w11 = wx * wy * baseA;

          const row0 = iy * bufW + ix;
          const row1 = row0 + bufW;

          if (w00 > 0.014) {
            const o = row0 << 2;
            const oa = pxData[o + 3];
            if (oa === 0) {
              pxData[o] = pr;
              pxData[o + 1] = pg;
              pxData[o + 2] = pb;
              pxData[o + 3] = (w00 * 255) | 0;
            } else {
              const inv = 1 - w00;
              pxData[o] = (pr * w00 + pxData[o] * inv) | 0;
              pxData[o + 1] = (pg * w00 + pxData[o + 1] * inv) | 0;
              pxData[o + 2] = (pb * w00 + pxData[o + 2] * inv) | 0;
              pxData[o + 3] = Math.min(255, oa + ((w00 * (255 - oa)) | 0));
            }
          }
          if (w10 > 0.014) {
            const o = (row0 + 1) << 2;
            const oa = pxData[o + 3];
            if (oa === 0) {
              pxData[o] = pr;
              pxData[o + 1] = pg;
              pxData[o + 2] = pb;
              pxData[o + 3] = (w10 * 255) | 0;
            } else {
              const inv = 1 - w10;
              pxData[o] = (pr * w10 + pxData[o] * inv) | 0;
              pxData[o + 1] = (pg * w10 + pxData[o + 1] * inv) | 0;
              pxData[o + 2] = (pb * w10 + pxData[o + 2] * inv) | 0;
              pxData[o + 3] = Math.min(255, oa + ((w10 * (255 - oa)) | 0));
            }
          }
          if (w01 > 0.014) {
            const o = row1 << 2;
            const oa = pxData[o + 3];
            if (oa === 0) {
              pxData[o] = pr;
              pxData[o + 1] = pg;
              pxData[o + 2] = pb;
              pxData[o + 3] = (w01 * 255) | 0;
            } else {
              const inv = 1 - w01;
              pxData[o] = (pr * w01 + pxData[o] * inv) | 0;
              pxData[o + 1] = (pg * w01 + pxData[o + 1] * inv) | 0;
              pxData[o + 2] = (pb * w01 + pxData[o + 2] * inv) | 0;
              pxData[o + 3] = Math.min(255, oa + ((w01 * (255 - oa)) | 0));
            }
          }
          if (w11 > 0.014) {
            const o = (row1 + 1) << 2;
            const oa = pxData[o + 3];
            if (oa === 0) {
              pxData[o] = pr;
              pxData[o + 1] = pg;
              pxData[o + 2] = pb;
              pxData[o + 3] = (w11 * 255) | 0;
            } else {
              const inv = 1 - w11;
              pxData[o] = (pr * w11 + pxData[o] * inv) | 0;
              pxData[o + 1] = (pg * w11 + pxData[o + 1] * inv) | 0;
              pxData[o + 2] = (pb * w11 + pxData[o + 2] * inv) | 0;
              pxData[o + 3] = Math.min(255, oa + ((w11 * (255 - oa)) | 0));
            }
          }
        }

        bufCtx.putImageData(imgData, 0, 0);
        ctx.imageSmoothingEnabled = true;
        ctx.drawImage(bufCanvas, 0, 0, width, height);

        if (grainPattern && grainAlpha > 0.01) {
          ctx.save();
          ctx.globalAlpha = grainAlpha;
          const ox = Math.floor(grainAccum % grainSize);
          const oy = Math.floor((grainAccum * 0.71) % grainSize);
          ctx.translate(-ox, -oy);
          ctx.fillStyle = grainPattern;
          ctx.fillRect(ox, oy, width + grainSize, height + grainSize);
          ctx.restore();
        }
      }

      if (phase === 'reassemble' && reassembleP >= 1) {
        onCompleteRef.current();
      } else {
        rafId = requestAnimationFrame(renderFrame);
      }
    };

    rafId = requestAnimationFrame(renderFrame);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, [active, direction]);

  if (!active) return null;

  return (
    <div
      aria-hidden="true"
      data-particle-morph-overlay="true"
      className="fixed inset-0 z-[9999] pointer-events-none select-none overflow-hidden"
    >
      <canvas ref={canvasRef} className="block w-full h-full" />
      <div
        ref={hintRef}
        style={{ opacity: 0 }}
        className="pointer-events-none fixed bottom-7 left-1/2 -translate-x-1/2 text-[11px] font-medium tracking-wide text-neutral-500 dark:text-neutral-400 transition-opacity duration-300"
      >
        {direction === 'to-labs' ? 'Preparing JottingLabs' : 'Restoring Jottings'}
      </div>
    </div>
  );
};
