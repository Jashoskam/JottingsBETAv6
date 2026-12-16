import React, { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw, Zap } from 'lucide-react';

interface BlackHoleSimulationProps {
  className?: string;
}

// ASCII character set ordered from delicate outer cosmic dust to blazing photon-core density
const ASCII_GLYPHS = ['.', '·', ':', '-', '~', '+', '*', '=', '/', '0', '1', '%', '#', '&', 'W', '@'] as const;

// 12 temperature color stops matching deep indigo -> electric violet -> orchid pink -> incandescent white
const COLOR_BANDS = [
  { r: 30, g: 20, b: 118, glow: false },
  { r: 54, g: 34, b: 184, glow: false },
  { r: 82, g: 50, b: 226, glow: false },
  { r: 112, g: 66, b: 246, glow: false },
  { r: 142, g: 82, b: 254, glow: false },
  { r: 174, g: 98, b: 255, glow: false },
  { r: 204, g: 122, b: 255, glow: false },
  { r: 226, g: 152, b: 255, glow: true },
  { r: 242, g: 184, b: 255, glow: true },
  { r: 251, g: 214, b: 255, glow: true },
  { r: 255, g: 238, b: 255, glow: true },
  { r: 255, g: 252, b: 255, glow: true },
] as const;

type ParticleKind = 'disk' | 'arch' | 'infall' | 'star';

interface AsciiParticle {
  kind: ParticleKind;
  // Polar orbital state (r in units of event horizon radius)
  r: number;
  baseR: number;
  theta: number;
  yOffset: number;
  omega: number;
  radialSpeed: number;
  // Visual & ASCII glyph properties
  bandBoost: number;
  sizeScale: number;
  glyphBase: number;
  glyphRate: number;
  phase: number;
  // For stars (screen normalized coordinates)
  sx: number;
  sy: number;
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

// Fast deterministic pseudo-random generator for stable rich particle distribution
function createRng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// Build a high-DPI offscreen sprite atlas of all (ASCII glyph x Color band) combinations
// Blitting pre-rasterized glyphs allows 4,600+ animated ASCII particles at locked 60fps
function buildGlyphAtlas(dpr: number): {
  canvas: HTMLCanvasElement;
  cellPx: number;
  cellCss: number;
} {
  const cellCss = 20;
  const cellPx = Math.ceil(cellCss * dpr);
  const atlas = document.createElement('canvas');
  atlas.width = ASCII_GLYPHS.length * cellPx;
  atlas.height = COLOR_BANDS.length * cellPx;

  const actx = atlas.getContext('2d');
  if (!actx) {
    return { canvas: atlas, cellPx, cellCss };
  }

  actx.scale(dpr, dpr);
  actx.textAlign = 'center';
  actx.textBaseline = 'middle';
  actx.font = '700 13px "JetBrains Mono", "Fira Code", ui-monospace, SFMono-Regular, Menlo, monospace';

  for (let c = 0; c < COLOR_BANDS.length; c++) {
    const band = COLOR_BANDS[c];
    const colorStr = `rgb(${band.r},${band.g},${band.b})`;
    for (let g = 0; g < ASCII_GLYPHS.length; g++) {
      const cx = g * cellCss + cellCss * 0.5;
      const cy = c * cellCss + cellCss * 0.5;
      actx.save();
      if (band.glow) {
        actx.shadowColor = `rgba(${band.r}, ${Math.max(105, band.g)}, 255, 0.78)`;
        actx.shadowBlur = c >= 10 ? 4.5 : 2.5;
      }
      actx.fillStyle = colorStr;
      actx.fillText(ASCII_GLYPHS[g], cx, cy);
      actx.restore();
    }
  }

  return { canvas: atlas, cellPx, cellCss };
}

// Generate 4,600+ structured relativistic particles spanning the entire viewport
function createParticleField(isCompact: boolean): AsciiParticle[] {
  const rand = createRng(42079);
  const particles: AsciiParticle[] = [];

  const scaleFactor = isCompact ? 0.65 : 1.0;

  // 1. Sculpted concentric accretion disk rings extending wide across the entire panel
  const diskBands = [
    { count: Math.round(620 * scaleFactor), rMin: 1.04, rMax: 1.44, thickness: 0.045, boost: 0.92, speedMul: 1.24 },
    { count: Math.round(640 * scaleFactor), rMin: 1.40, rMax: 1.92, thickness: 0.065, boost: 0.76, speedMul: 1.08 },
    { count: Math.round(620 * scaleFactor), rMin: 1.94, rMax: 2.54, thickness: 0.085, boost: 0.58, speedMul: 0.95 },
    { count: Math.round(580 * scaleFactor), rMin: 2.58, rMax: 3.28, thickness: 0.105, boost: 0.42, speedMul: 0.84 },
    { count: Math.round(540 * scaleFactor), rMin: 3.30, rMax: 4.18, thickness: 0.135, boost: 0.27, speedMul: 0.72 },
    { count: Math.round(420 * scaleFactor), rMin: 4.12, rMax: 5.25, thickness: 0.175, boost: 0.15, speedMul: 0.62 },
  ];

  for (const band of diskBands) {
    for (let i = 0; i < band.count; i++) {
      // Cluster slightly toward the center of each luminous ring for distinct dark grooves
      const u = (rand() + rand()) * 0.5;
      const r = band.rMin + u * (band.rMax - band.rMin);
      const theta = rand() * Math.PI * 2;
      const yOffset = (rand() - 0.5) * band.thickness * (0.65 + r * 0.16);
      // Keplerian angular velocity: inner plasma whips dramatically faster
      const omega = (1.85 / Math.pow(r, 1.15)) * band.speedMul * (0.88 + rand() * 0.24);
      const glyphBase = Math.min(
        ASCII_GLYPHS.length - 1,
        Math.max(1, Math.floor(band.boost * (ASCII_GLYPHS.length - 3) + rand() * 4))
      );

      particles.push({
        kind: 'disk',
        r,
        baseR: r,
        theta,
        yOffset,
        omega,
        radialSpeed: 0,
        bandBoost: band.boost * (0.82 + rand() * 0.34),
        sizeScale: 0.58 + band.boost * 0.34 + rand() * 0.22,
        glyphBase,
        glyphRate: 2.2 + rand() * 5.0,
        phase: rand() * Math.PI * 2,
        sx: 0,
        sy: 0,
      });
    }
  }

  // 2. Gravitationally Lensed Upper Einstein Arch Stream (bends light tightly over the black dome)
  const archCount = Math.round(680 * scaleFactor);
  for (let i = 0; i < archCount; i++) {
    const radialSpread = Math.pow(rand(), 1.75);
    const r = 1.025 + radialSpread * 0.48;
    const theta = rand() * Math.PI * 2;
    const omega = (2.1 / Math.pow(r, 1.1)) * (0.9 + rand() * 0.22);
    const heat = clamp01(1.04 - radialSpread * 0.86);

    particles.push({
      kind: 'arch',
      r,
      baseR: r,
      theta,
      yOffset: (rand() - 0.5) * 0.05,
      omega,
      radialSpeed: 0,
      bandBoost: heat,
      sizeScale: 0.62 + heat * 0.34 + rand() * 0.18,
      glyphBase: Math.min(
        ASCII_GLYPHS.length - 1,
        Math.max(4, Math.floor(heat * (ASCII_GLYPHS.length - 2) + rand() * 2))
      ),
      glyphRate: 3.5 + rand() * 6.5,
      phase: rand() * Math.PI * 2,
      sx: 0,
      sy: 0,
    });
  }

  // 3. Spiraling Infall Plasma Sparks (pulled continuously from outer halo into the event horizon)
  const infallCount = Math.round(320 * scaleFactor);
  for (let i = 0; i < infallCount; i++) {
    const r = 1.08 + rand() * 4.4;
    const theta = rand() * Math.PI * 2;
    particles.push({
      kind: 'infall',
      r,
      baseR: 4.5 + rand() * 1.1,
      theta,
      yOffset: (rand() - 0.5) * 0.24,
      omega: 1.9 / Math.pow(r, 1.1),
      radialSpeed: 0.18 + rand() * 0.34,
      bandBoost: 0.58 + rand() * 0.4,
      sizeScale: 0.52 + rand() * 0.34,
      glyphBase: Math.floor(2 + rand() * 10),
      glyphRate: 5.0 + rand() * 8.0,
      phase: rand() * Math.PI * 2,
      sx: 0,
      sy: 0,
    });
  }

  // 4. Deep-Space Gravitationally Deflected ASCII Starfield filling the upper & lower cosmos
  const starCount = Math.round(240 * scaleFactor);
  for (let i = 0; i < starCount; i++) {
    particles.push({
      kind: 'star',
      r: 0,
      baseR: 0,
      theta: 0,
      yOffset: 0,
      omega: 0,
      radialSpeed: 0,
      bandBoost: 0.18 + rand() * 0.48,
      sizeScale: 0.45 + rand() * 0.36,
      glyphBase: i % 8 === 0 ? 5 : i % 3 === 0 ? 1 : 0,
      glyphRate: 0.6 + rand() * 1.6,
      phase: rand() * Math.PI * 2,
      sx: rand() * 2 - 1,
      sy: rand() * 2 - 1,
    });
  }

  return particles;
}

export const BlackHoleSimulation: React.FC<BlackHoleSimulationProps> = ({ className = '' }) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const [isPaused, setIsPaused] = useState(false);
  const [isHyperWarp, setIsHyperWarp] = useState(false);

  const pausedRef = useRef(false);
  pausedRef.current = isPaused;
  const warpRef = useRef(false);
  warpRef.current = isHyperWarp;

  // Interactive viewing angles (default matches dramatic oblique angle of reference image)
  const viewTargetRef = useRef({ tilt: 0.29, roll: -0.02 });
  const viewCurrentRef = useRef({ tilt: 0.29, roll: -0.02 });
  const pointerRef = useRef<{ active: boolean; x: number; y: number; inside: boolean }>({
    active: false,
    x: 0,
    y: 0,
    inside: false,
  });
  const dragRef = useRef<{ active: boolean; lastX: number; lastY: number }>({
    active: false,
    lastX: 0,
    lastY: 0,
  });

  const handleResetView = () => {
    viewTargetRef.current = { tilt: 0.29, roll: -0.02 };
    setIsHyperWarp(false);
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    let rafId = 0;
    let disposed = false;
    let elapsed = 0;
    let lastTs = performance.now();

    let cssW = 640;
    let cssH = 520;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    let atlas = buildGlyphAtlas(dpr);
    const particles = createParticleField(window.innerWidth < 640);
    let needsHardClear = true;

    const resize = () => {
      const rect = container.getBoundingClientRect();
      cssW = Math.max(200, Math.floor(rect.width));
      cssH = Math.max(200, Math.floor(rect.height));
      const nextDpr = Math.min(window.devicePixelRatio || 1, 2);
      if (nextDpr !== dpr) {
        dpr = nextDpr;
        atlas = buildGlyphAtlas(dpr);
      }
      canvas.width = Math.floor(cssW * dpr);
      canvas.height = Math.floor(cssH * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      needsHardClear = true;
    };

    resize();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
    ro?.observe(container);
    window.addEventListener('resize', resize);

    const drawSprite = (
      glyphIdx: number,
      colorIdx: number,
      x: number,
      y: number,
      drawSize: number,
      alpha: number
    ) => {
      if (alpha <= 0.02) return;
      ctx.globalAlpha = alpha;
      const half = drawSize * 0.5;
      ctx.drawImage(
        atlas.canvas,
        glyphIdx * atlas.cellPx,
        colorIdx * atlas.cellPx,
        atlas.cellPx,
        atlas.cellPx,
        x - half,
        y - half,
        drawSize,
        drawSize
      );
    };

    const renderFrame = (now: number) => {
      if (disposed) return;

      const rawDt = Math.min((now - lastTs) / 1000, 0.06);
      lastTs = now;

      const speedMult = warpRef.current ? 2.15 : 1.0;
      const dt = pausedRef.current || prefersReducedMotion ? 0 : rawDt * speedMult;
      elapsed += dt;

      // Damped camera interpolation
      const prevTilt = viewCurrentRef.current.tilt;
      const prevRoll = viewCurrentRef.current.roll;
      viewCurrentRef.current.tilt +=
        (viewTargetRef.current.tilt - viewCurrentRef.current.tilt) * 0.085;
      viewCurrentRef.current.roll +=
        (viewTargetRef.current.roll - viewCurrentRef.current.roll) * 0.085;

      const cameraMoving =
        Math.abs(viewCurrentRef.current.tilt - prevTilt) +
          Math.abs(viewCurrentRef.current.roll - prevRoll) >
        0.0018;

      const tilt = viewCurrentRef.current.tilt;
      const roll = viewCurrentRef.current.roll;
      const cosRoll = Math.cos(roll);
      const sinRoll = Math.sin(roll);

      // Enlarged monumental scale so the black hole & sweeping accretion disk dominate the full panel
      const cx = cssW * 0.5;
      const cy = cssH * 0.5;
      const scale = Math.min(cssW * 0.158, cssH * 0.248);

      // 1. Kinetic trail persistence fade (velvety plasma motion trails without smearing on drag/pause)
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
      if (needsHardClear || pausedRef.current || prefersReducedMotion) {
        ctx.fillStyle = '#000000';
        ctx.fillRect(0, 0, cssW, cssH);
        needsHardClear = false;
      } else {
        const fadeAlpha = cameraMoving ? 0.58 : warpRef.current ? 0.2 : 0.28;
        ctx.fillStyle = `rgba(1, 0, 5, ${fadeAlpha})`;
        ctx.fillRect(0, 0, cssW, cssH);
      }

      // 2. Expansive galactic violet nebula glow behind the accretion plane
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(roll);
      ctx.scale(1, Math.max(0.32, tilt * 1.48));
      const diskHalo = ctx.createRadialGradient(0, 0, scale * 0.85, 0, 0, scale * 5.4);
      diskHalo.addColorStop(0, 'rgba(218, 128, 255, 0.17)');
      diskHalo.addColorStop(0.26, 'rgba(132, 62, 244, 0.13)');
      diskHalo.addColorStop(0.58, 'rgba(54, 28, 158, 0.075)');
      diskHalo.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = diskHalo;
      ctx.beginPath();
      ctx.arc(0, 0, scale * 5.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      const project = (lx: number, ly: number) => {
        const rx = lx * cosRoll - ly * sinRoll;
        const ry = lx * sinRoll + ly * cosRoll;
        return { px: cx + rx * scale, py: cy + ry * scale };
      };

      const frontQueue: {
        gIdx: number;
        cIdx: number;
        px: number;
        py: number;
        size: number;
        alpha: number;
        additive: boolean;
      }[] = [];

      const archQueue: {
        gIdx: number;
        cIdx: number;
        px: number;
        py: number;
        size: number;
        alpha: number;
        additive: boolean;
      }[] = [];

      const glyphCount = ASCII_GLYPHS.length;
      const colorCount = COLOR_BANDS.length;

      // Subtle pointer gravitational tidal ripple
      const hasPointer = pointerRef.current.inside && !dragRef.current.active;
      const ptrNormX = hasPointer ? (pointerRef.current.x - cx) / scale : 99;
      const ptrNormY = hasPointer ? (pointerRef.current.y - cy) / scale : 99;

      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];

        if (p.kind === 'star') {
          const sx = cx + p.sx * cssW * 0.495;
          const sy = cy + p.sy * cssH * 0.49;
          const dx = (sx - cx) / scale;
          const dy = (sy - cy) / scale;
          const dist = Math.hypot(dx, dy);
          if (dist < 1.48) continue;

          // Subtle Einstein lens deflection
          const bend = 1 + 0.52 / (dist * dist);
          const bx = cx + dx * bend * scale;
          const by = cy + dy * bend * scale;
          const twinkle = 0.24 + 0.58 * (0.5 + 0.5 * Math.sin(elapsed * p.glyphRate + p.phase));
          const cIdx = Math.min(colorCount - 1, Math.floor(p.bandBoost * 5 + 2));
          drawSprite(p.glyphBase, cIdx, bx, by, 10.5 * p.sizeScale, twinkle * 0.76);
          continue;
        }

        if (p.kind === 'infall') {
          const curOmega = 2.05 / Math.pow(Math.max(0.85, p.r), 1.18);
          p.theta += curOmega * dt;
          p.r -= p.radialSpeed * (1.0 + 1.8 / (p.r * p.r)) * dt;
          if (p.r < 1.01) {
            p.r = p.baseR;
            p.theta = (p.theta + 2.39996) % (Math.PI * 2);
          }

          const cosT = Math.cos(p.theta);
          const sinT = Math.sin(p.theta);
          const lx = cosT * p.r;
          const ly = sinT * p.r * tilt + p.yOffset * (1 - clamp01((1.6 - p.r) * 0.8));
          const { px, py } = project(lx, ly);

          const heat = clamp01(Math.exp(-(p.r - 1.02) * 0.72) * 1.12);
          const cIdx = Math.min(colorCount - 1, Math.max(1, Math.floor(heat * (colorCount - 1))));
          const gShift = Math.floor(elapsed * p.glyphRate + p.phase) % 3;
          const gIdx = Math.min(glyphCount - 1, Math.max(0, Math.floor(heat * 12) + gShift));
          const size = (11 + heat * 6.5) * p.sizeScale;
          const alpha = 0.34 + heat * 0.52;

          if (sinT >= -0.05) {
            frontQueue.push({ gIdx, cIdx, px, py, size, alpha, additive: heat > 0.68 });
          } else {
            drawSprite(gIdx, cIdx, px, py, size, alpha * 0.85);
          }
          continue;
        }

        if (p.kind === 'arch') {
          // Gravitationally lensed upper dome stream (light from far side bending over north pole)
          p.theta += p.omega * dt;
          const cosT = Math.cos(p.theta);
          const sinT = Math.sin(p.theta);

          const archRadius = p.r;
          const lx = cosT * archRadius * 1.05;
          const archDomeScale = 0.94 + (0.34 - tilt) * 0.32;
          const upperAmt = -sinT;
          if (upperAmt < -0.14) continue;

          // Smooth horizontal flare into the equatorial disk shoulders
          const shoulderFlare = Math.pow(1 - clamp01(upperAmt), 2.35) * 0.44;
          const ly =
            -Math.max(0, upperAmt) * archRadius * archDomeScale +
            (upperAmt < 0 ? -upperAmt * 0.12 : 0) +
            p.yOffset;
          const flaredLx = lx * (1 + shoulderFlare);

          const { px, py } = project(flaredLx, ly);

          const doppler = 1.0 - 0.16 * cosT;
          const crownFade = clamp01((upperAmt + 0.14) / 0.32);
          const energy = clamp01(
            p.bandBoost * doppler * (0.85 + 0.25 * Math.sin(p.theta * 3 - elapsed * 2.2))
          );
          const cIdx = Math.min(colorCount - 1, Math.max(2, Math.floor(energy * (colorCount - 1))));
          const gShift = Math.floor(elapsed * p.glyphRate + p.phase) % 2;
          const gIdx = Math.min(glyphCount - 1, Math.max(2, p.glyphBase + gShift));
          const size = (11 + energy * 5.8) * p.sizeScale;
          const alpha = clamp01(crownFade * (0.38 + energy * 0.44));

          archQueue.push({
            gIdx,
            cIdx,
            px,
            py,
            size,
            alpha,
            additive: energy > 0.74,
          });
          continue;
        }

        // Main multi-ring concentric accretion disk particle
        p.theta += p.omega * dt;

        const spiralWave =
          0.5 +
          0.5 *
            Math.sin(p.theta * 2 - Math.log(p.r) * 6.5 - elapsed * 0.55) *
            Math.cos(p.theta * 3 + Math.log(p.r) * 4.2);

        const cosT = Math.cos(p.theta);
        const sinT = Math.sin(p.theta);

        let lx = cosT * p.r;
        let ly = sinT * p.r * tilt + p.yOffset;

        if (hasPointer) {
          const pdx = lx - ptrNormX;
          const pdy = ly - ptrNormY;
          const pDistSq = pdx * pdx + pdy * pdy;
          if (pDistSq < 1.25 && pDistSq > 0.002) {
            const pull = (1.25 - pDistSq) * 0.095;
            lx += (-pdy / Math.sqrt(pDistSq)) * pull;
            ly += (pdx / Math.sqrt(pDistSq)) * pull * 0.45;
          }
        }

        const { px, py } = project(lx, ly);

        const doppler = 1.0 - 0.24 * cosT * (1 - clamp01((p.r - 1.1) / 4.2) * 0.45);
        const frontPerspective = 0.88 + 0.24 * (sinT * 0.5 + 0.5);
        const energy = clamp01(
          p.bandBoost * (0.76 + 0.38 * spiralWave) * doppler * frontPerspective
        );

        const cIdx = Math.min(
          colorCount - 1,
          Math.max(0, Math.floor(Math.pow(energy, 0.92) * (colorCount - 1)))
        );
        const shimmer = Math.floor(elapsed * p.glyphRate + p.phase) % 3;
        const gIdx = Math.min(glyphCount - 1, Math.max(0, p.glyphBase + shimmer - 1));
        const size = (10.2 + energy * 6.4) * p.sizeScale * (0.9 + 0.18 * sinT);
        // Balanced alpha keeps every inner-ring ASCII character sharp without blowing out into a solid white blob
        const isAdditive = energy > 0.76;
        const alpha = clamp01(isAdditive ? 0.34 + energy * 0.28 : 0.28 + energy * 0.64);

        if (sinT >= -0.02) {
          frontQueue.push({
            gIdx,
            cIdx,
            px,
            py,
            size,
            alpha,
            additive: isAdditive,
          });
        } else {
          drawSprite(gIdx, cIdx, px, py, size, alpha * 0.86);
        }
      }

      // 4. Render Gravitationally Lensed Upper Einstein Arch Stream
      for (let i = 0; i < archQueue.length; i++) {
        const item = archQueue[i];
        ctx.globalCompositeOperation = item.additive ? 'lighter' : 'source-over';
        drawSprite(item.gIdx, item.cIdx, item.px, item.py, item.size, item.alpha);
      }

      // 5. Carve the Pitch-Black Event Horizon Shadow Dome (crisp D-shaped silhouette matching reference)
      // Shapes the upper black dome cleanly and tapers into the front accretion curve with no harsh lower cutout
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(roll);

      const domeRadius = scale * 1.015;
      const domeScaleY = 0.92 + (0.34 - tilt) * 0.2;
      const lowerCurveY = scale * tilt * 1.06;

      // Glowing white-to-violet photon sphere rim crowning the upper dome
      ctx.save();
      ctx.scale(1, domeScaleY);
      const photonRim = ctx.createRadialGradient(0, 0, domeRadius * 0.88, 0, 0, domeRadius * 1.24);
      photonRim.addColorStop(0, 'rgba(0, 0, 0, 1)');
      photonRim.addColorStop(0.77, 'rgba(0, 0, 0, 1)');
      photonRim.addColorStop(0.84, 'rgba(255, 244, 255, 0.84)');
      photonRim.addColorStop(0.91, 'rgba(202, 118, 255, 0.38)');
      photonRim.addColorStop(1, 'rgba(98, 42, 224, 0)');
      ctx.fillStyle = photonRim;
      ctx.beginPath();
      ctx.arc(0, 0, domeRadius * 1.24, Math.PI * 0.95, Math.PI * 2.05);
      ctx.fill();
      ctx.restore();

      // Velvety obsidian D-dome core: semicircular top dome smoothly met by the front equatorial curve
      ctx.fillStyle = '#000000';
      ctx.beginPath();
      ctx.ellipse(0, 0, domeRadius * 0.99, domeRadius * domeScaleY * 0.99, 0, Math.PI, Math.PI * 2);
      ctx.ellipse(0, 0, domeRadius * 0.99, Math.max(scale * 0.14, lowerCurveY * 0.96), 0, 0, Math.PI);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      // 6. Subtle incandescent front-collar inner glow right beneath the black dome
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 1;
      ctx.save();
      ctx.translate(cx, cy + scale * tilt * 0.72);
      ctx.rotate(roll);
      ctx.scale(1.75, Math.max(0.24, tilt * 0.92));
      const collarGlow = ctx.createRadialGradient(0, 0, scale * 0.12, 0, 0, scale * 1.38);
      collarGlow.addColorStop(0, 'rgba(255, 232, 255, 0.22)');
      collarGlow.addColorStop(0.42, 'rgba(204, 112, 255, 0.13)');
      collarGlow.addColorStop(1, 'rgba(84, 34, 210, 0)');
      ctx.fillStyle = collarGlow;
      ctx.beginPath();
      ctx.arc(0, 0, scale * 1.38, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // 7. Render Front-Half Accretion Disk ASCII Particles cleanly across the front sweep
      for (let i = 0; i < frontQueue.length; i++) {
        const item = frontQueue[i];
        ctx.globalCompositeOperation = item.additive ? 'lighter' : 'source-over';
        drawSprite(item.gIdx, item.cIdx, item.px, item.py, item.size, item.alpha);
      }

      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;

      rafId = window.requestAnimationFrame(renderFrame);
    };

    rafId = window.requestAnimationFrame(renderFrame);

    return () => {
      disposed = true;
      window.cancelAnimationFrame(rafId);
      ro?.disconnect();
      window.removeEventListener('resize', resize);
    };
  }, []);

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return;

    const localX = e.clientX - rect.left;
    const localY = e.clientY - rect.top;
    pointerRef.current = { active: dragRef.current.active, x: localX, y: localY, inside: true };

    if (dragRef.current.active) {
      const dx = e.clientX - dragRef.current.lastX;
      const dy = e.clientY - dragRef.current.lastY;
      dragRef.current.lastX = e.clientX;
      dragRef.current.lastY = e.clientY;
      viewTargetRef.current.roll = Math.max(
        -0.45,
        Math.min(0.45, viewTargetRef.current.roll + dx * 0.0034)
      );
      viewTargetRef.current.tilt = Math.max(
        0.15,
        Math.min(0.58, viewTargetRef.current.tilt + dy * 0.0026)
      );
      return;
    }

    const nx = localX / rect.width - 0.5;
    const ny = localY / rect.height - 0.5;
    viewTargetRef.current.roll = -0.02 + nx * 0.14;
    viewTargetRef.current.tilt = 0.29 - ny * 0.09;
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    dragRef.current = { active: true, lastX: e.clientX, lastY: e.clientY };
    (e.currentTarget as HTMLDivElement).setPointerCapture?.(e.pointerId);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    dragRef.current.active = false;
    (e.currentTarget as HTMLDivElement).releasePointerCapture?.(e.pointerId);
  };

  const handlePointerLeave = () => {
    pointerRef.current.inside = false;
    if (!dragRef.current.active) {
      viewTargetRef.current = { tilt: 0.29, roll: -0.02 };
    }
  };

  return (
    <div
      ref={containerRef}
      data-keep-dark="true"
      onPointerMove={handlePointerMove}
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onPointerLeave={handlePointerLeave}
      className={`relative w-full h-full min-h-[480px] lg:min-h-0 overflow-hidden bg-black select-none cursor-grab active:cursor-grabbing ${className}`}
    >
      <canvas
        ref={canvasRef}
        aria-label="Interactive real-time ASCII particle black hole gravitational lensing simulation"
        className="block w-full h-full"
      />

      {/* Minimal discreet interaction controls */}
      <div
        data-keep-dark="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 p-5 sm:p-6 flex items-end justify-between gap-4 bg-gradient-to-t from-black/85 via-black/30 to-transparent"
      >
        <div className="space-y-0.5 max-w-xs">
          <div className="text-xs font-mono font-medium tracking-wide text-violet-200/95">
            JottingLabs · Event Horizon
          </div>
          <p className="text-[11px] text-neutral-400 leading-relaxed">
            4,600+ orbiting ASCII particles · Drag to tilt or hover to bend the plasma.
          </p>
        </div>

        <div className="pointer-events-auto flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            data-keep-dark="true"
            onClick={(e) => {
              e.stopPropagation();
              setIsHyperWarp((prev) => !prev);
            }}
            aria-label={isHyperWarp ? 'Normal orbital speed' : 'Accelerate orbital speed'}
            title={isHyperWarp ? 'Normal orbital speed' : '2x orbital speed'}
            className={`p-2 rounded-lg border backdrop-blur-md transition-colors cursor-pointer ${
              isHyperWarp
                ? 'bg-violet-600/85 dark:bg-violet-600/85 border-violet-300/60 dark:border-violet-300/60 text-white dark:text-white'
                : 'bg-zinc-900/80 dark:bg-zinc-900/80 hover:bg-violet-950/85 dark:hover:bg-violet-950/85 border-white/15 dark:border-white/15 text-violet-100 dark:text-violet-100'
            }`}
          >
            <Zap className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            data-keep-dark="true"
            onClick={(e) => {
              e.stopPropagation();
              setIsPaused((prev) => !prev);
            }}
            aria-label={isPaused ? 'Resume ASCII simulation' : 'Pause ASCII simulation'}
            title={isPaused ? 'Resume simulation' : 'Pause simulation'}
            className="p-2 rounded-lg bg-zinc-900/80 dark:bg-zinc-900/80 hover:bg-violet-950/85 dark:hover:bg-violet-950/85 border border-white/15 dark:border-white/15 text-violet-100 dark:text-violet-100 backdrop-blur-md transition-colors cursor-pointer"
          >
            {isPaused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
          </button>
          <button
            type="button"
            data-keep-dark="true"
            onClick={(e) => {
              e.stopPropagation();
              handleResetView();
            }}
            aria-label="Reset camera angle"
            title="Reset camera angle"
            className="p-2 rounded-lg bg-zinc-900/80 dark:bg-zinc-900/80 hover:bg-violet-950/85 dark:hover:bg-violet-950/85 border border-white/15 dark:border-white/15 text-violet-100 dark:text-violet-100 backdrop-blur-md transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
};
