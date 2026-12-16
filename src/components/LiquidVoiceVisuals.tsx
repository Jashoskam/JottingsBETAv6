import React, { useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { LiveAudioMetrics } from '../hooks/useRealtimeLocalVoice';

interface LiveVoiceWaveformProps {
  audioMetricsRef?: React.RefObject<LiveAudioMetrics>;
  isListening: boolean;
  isPaused?: boolean;
  accentColor?: string;
  secondaryColor?: string;
  highlightColor?: string;
  commandPulseKey?: number;
  height?: number;
  className?: string;
}

/**
 * 60fps high-DPI multi-harmonic fluid waveform ribbon synced to real microphone FFT bins,
 * real-time vocal pitch register (pitchNorm), and spectral brightness.
 */
export const LiveVoiceWaveform: React.FC<LiveVoiceWaveformProps> = ({
  audioMetricsRef,
  isListening,
  isPaused = false,
  accentColor = '#6366f1',
  secondaryColor = '#a855f7',
  highlightColor = '#10b981',
  commandPulseKey = 0,
  height = 34,
  className = '',
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const listeningRef = useRef(isListening);
  const pausedRef = useRef(isPaused);
  const pulseEnergyRef = useRef(0);
  const lastPulseKeyRef = useRef(commandPulseKey);
  listeningRef.current = isListening;
  pausedRef.current = isPaused;

  if (commandPulseKey !== lastPulseKeyRef.current) {
    lastPulseKeyRef.current = commandPulseKey;
    pulseEnergyRef.current = 1;
  }

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    let cssW = Math.max(80, Math.floor(container.getBoundingClientRect().width || 160));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resize = () => {
      const nextW = Math.max(80, Math.floor(container.getBoundingClientRect().width || 160));
      cssW = nextW;
      canvas.width = Math.round(cssW * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();

    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
    ro?.observe(container);

    let rafId = 0;
    let disposed = false;
    let phase = 0;
    let lastTs = performance.now();

    const drawRibbon = (
      color: string,
      alpha: number,
      lineWidth: number,
      ampScale: number,
      speedMul: number,
      freqMul: number,
      bins: Float32Array | null,
      rms: number
    ) => {
      const midY = height * 0.5;
      const samples = 56;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = color;
      ctx.lineWidth = lineWidth;
      ctx.lineCap = 'round';
      ctx.beginPath();

      for (let i = 0; i <= samples; i++) {
        const u = i / samples;
        const x = u * cssW;
        // Taper gracefully to zero at left & right edges
        const envelope = Math.sin(u * Math.PI);
        const binIdx = bins
          ? Math.min(bins.length - 1, Math.floor(Math.abs(u - 0.5) * 2 * (bins.length - 1)))
          : 0;
        const binEnergy = bins ? bins[binIdx] : 0;
        const liveAmp = (0.07 + rms * 0.74 + binEnergy * 0.52) * (height * 0.44) * ampScale;
        const y =
          midY +
          Math.sin(u * Math.PI * freqMul + phase * speedMul) *
            Math.cos(u * Math.PI * 1.45 - phase * 0.65) *
            liveAmp *
            envelope;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
      ctx.restore();
    };

    const render = (now: number) => {
      if (disposed) return;
      const dt = Math.min((now - lastTs) / 1000, 0.05);
      lastTs = now;

      const active = listeningRef.current && !pausedRef.current;
      const m = audioMetricsRef?.current;
      const rms = active && m ? m.rms : 0;
      const pitchNorm = active && m ? m.pitchNorm : 0.45;
      const brightness = active && m ? m.brightness : 0.35;
      const bins = active && m ? m.bins : null;

      // Decay crisp command confirmation pulse
      if (pulseEnergyRef.current > 0.01) {
        pulseEnergyRef.current *= Math.pow(0.06, dt);
      } else {
        pulseEnergyRef.current = 0;
      }

      if (!prefersReducedMotion) {
        phase += dt * (active ? 4.0 + rms * 4.4 + pitchNorm * 1.3 : 1.0);
      }

      ctx.clearRect(0, 0, cssW, height);

      // Pitch-modulated harmonic tension: deeper calm voices flow wider, expressive higher voices tighten subtly
      const pitchTension = 0.82 + pitchNorm * 0.55;
      const pulseBoost = pulseEnergyRef.current;

      if (active) {
        // Warm secondary harmonic strand
        drawRibbon(
          secondaryColor,
          0.36 + brightness * 0.16,
          1.7,
          0.76 + pulseBoost * 0.25,
          -1.2,
          4.8 * pitchTension,
          bins,
          rms
        );
        // Subtle clarity shimmer strand driven by vocal spectral brightness or command pulse
        if (brightness > 0.45 || pulseBoost > 0.05) {
          drawRibbon(
            pulseBoost > 0.08 ? highlightColor : accentColor,
            Math.min(0.85, 0.18 + brightness * 0.25 + pulseBoost * 0.65),
            1.4 + pulseBoost * 1.0,
            0.52 + brightness * 0.28 + pulseBoost * 0.42,
            1.55,
            6.4 * pitchTension,
            bins,
            Math.max(rms, pulseBoost * 0.45)
          );
        }
        // Primary liquid voice strand
        drawRibbon(
          pulseBoost > 0.25 ? highlightColor : accentColor,
          0.92,
          2.2,
          1.0 + pulseBoost * 0.22,
          1.0,
          3.6 * pitchTension,
          bins,
          Math.max(rms, pulseBoost * 0.3)
        );
      } else {
        // Calm hairline idle ripple (still glows softly if a command was triggered via click)
        drawRibbon(
          pulseBoost > 0.15 ? highlightColor : accentColor,
          0.32 + pulseBoost * 0.5,
          1.4 + pulseBoost * 0.8,
          0.24 + pulseBoost * 0.55,
          0.7,
          2.4,
          null,
          0.04 + pulseBoost * 0.35
        );
      }

      if (!prefersReducedMotion) {
        rafId = requestAnimationFrame(render);
      }
    };

    rafId = requestAnimationFrame(render);
    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      ro?.disconnect();
    };
  }, [audioMetricsRef, accentColor, secondaryColor, highlightColor, height]);

  return (
    <div ref={containerRef} className={`w-full overflow-hidden ${className}`} style={{ height }}>
      <canvas ref={canvasRef} className="block w-full h-full" aria-hidden="true" />
    </div>
  );
};

interface KineticStreamingWordsProps {
  finalText: string;
  interimText: string;
  isListening: boolean;
  placeholder?: string;
  accentHex?: string;
  className?: string;
}

/**
 * Displays crisp finalized transcript alongside spring-animated live interim words
 * streaming in real time as the user speaks.
 */
export const KineticStreamingWords: React.FC<KineticStreamingWordsProps> = ({
  finalText,
  interimText,
  isListening,
  placeholder = 'Start speaking — words stream here in real time, 100% locally in your browser.',
  accentHex = '#6366f1',
  className = '',
}) => {
  const interimWords = interimText ? interimText.split(/\s+/).filter(Boolean) : [];
  const hasAny = Boolean(finalText || interimWords.length > 0);

  return (
    <div className={`text-sm leading-relaxed break-words ${className}`}>
      {!hasAny ? (
        <span className="text-slate-400 dark:text-neutral-500">
          {placeholder}
        </span>
      ) : (
        <>
          {finalText && (
            <span className="text-slate-900 dark:text-slate-100 whitespace-pre-wrap">
              {finalText}
            </span>
          )}
          {finalText && interimWords.length > 0 && ' '}
          <AnimatePresence initial={false}>
            {interimWords.map((word, idx) => (
              <motion.span
                key={`interim-${idx}-${word}`}
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 0.72, y: 0 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                className="inline-block mr-1 text-slate-600 dark:text-indigo-200/85 italic"
              >
                {word}
              </motion.span>
            ))}
          </AnimatePresence>
          {isListening && (
            <motion.span
              aria-hidden="true"
              animate={{ opacity: [1, 0.15, 1] }}
              transition={{ duration: 0.9, repeat: Infinity, ease: 'easeInOut' }}
              className="inline-block w-[2px] h-3.5 align-middle ml-0.5 rounded-full"
              style={{ backgroundColor: accentHex }}
            />
          )}
        </>
      )}
    </div>
  );
};
