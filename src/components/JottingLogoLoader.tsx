import React from 'react';
import { useAppTheme } from '../context/ThemeContext';

export interface JottingLogoLoaderProps {
  label?: string;
  sublabel?: string;
  size?: 'sm' | 'md' | 'lg';
  variant?: 'liquid' | 'write';
  fullScreen?: boolean;
  className?: string;
}

const SIZE_PX: Record<'sm' | 'md' | 'lg', number> = {
  sm: 40,
  md: 64,
  lg: 84,
};

export const JottingLogoLoader: React.FC<JottingLogoLoaderProps> = ({
  label = 'Loading...',
  sublabel,
  size = 'md',
  variant = 'liquid',
  fullScreen = false,
  className = '',
}) => {
  const { isLight } = useAppTheme();
  const px = SIZE_PX[size];
  const maskUrl = "url('/assets/aistudio/jottinglabs-monogram-white.png')";

  const logoVisual = (
    <div
      className="relative shrink-0 select-none"
      style={{ width: `${px}px`, height: `${px}px` }}
      role="status"
      aria-label={label}
    >
      {/* Subtle ambient glow behind monogram */}
      <div
        aria-hidden="true"
        className={`absolute inset-0 rounded-2xl blur-xl pointer-events-none ${
          isLight ? 'bg-slate-900/[0.06]' : 'bg-white/[0.06]'
        }`}
      />

      {/* Base etched silhouette of the JottingLabs logo */}
      <img
        src="/assets/aistudio/jottinglabs-monogram-white.png"
        alt="JottingLabs"
        draggable={false}
        className={`w-full h-full object-contain opacity-20 select-none pointer-events-none ${
          isLight ? 'brightness-0' : ''
        }`}
      />

      {variant === 'write' ? (
        /* Stroke-writing left-to-right reveal */
        <div className="absolute inset-0 jotting-write-sweep pointer-events-none">
          <img
            src="/assets/aistudio/jottinglabs-monogram-white.png"
            alt=""
            aria-hidden="true"
            draggable={false}
            className={`w-full h-full object-contain ${
              isLight
                ? 'brightness-0 drop-shadow-[0_0_10px_rgba(15,23,42,0.18)]'
                : 'drop-shadow-[0_0_12px_rgba(255,255,255,0.45)]'
            }`}
          />
        </div>
      ) : (
        /* Liquid water filling up inside the masked monogram */
        <div
          aria-hidden="true"
          className="absolute inset-0 overflow-hidden pointer-events-none"
          style={{
            WebkitMaskImage: maskUrl,
            maskImage: maskUrl,
            WebkitMaskSize: 'contain',
            maskSize: 'contain',
            WebkitMaskRepeat: 'no-repeat',
            maskRepeat: 'no-repeat',
            WebkitMaskPosition: 'center',
            maskPosition: 'center',
          }}
        >
          <div className="absolute inset-0 jotting-water-fill-track">
            {/* Animated wave crest */}
            <svg
              viewBox="0 0 200 28"
              preserveAspectRatio="none"
              className="w-[200%] h-4 -mt-3.5 jotting-water-wave-strip block"
            >
              <path
                d="M0,14 C25,4 50,24 75,14 C100,4 125,24 150,14 C175,4 190,22 200,14 L200,28 L0,28 Z"
                fill={isLight ? 'rgba(15,23,42,0.94)' : 'rgba(255,255,255,0.96)'}
              />
            </svg>
            {/* Solid liquid body */}
            <div
              className="w-full h-[140%]"
              style={{
                background: isLight
                  ? 'linear-gradient(180deg, rgba(15,23,42,0.96) 0%, rgba(30,41,59,0.94) 55%, rgba(51,65,85,0.9) 100%)'
                  : 'linear-gradient(180deg, rgba(255,255,255,0.98) 0%, rgba(235,240,255,0.94) 55%, rgba(210,220,255,0.9) 100%)',
              }}
            />
          </div>
        </div>
      )}
    </div>
  );

  const content = (
    <div className={`flex flex-col items-center justify-center text-center gap-3.5 ${className}`}>
      {logoVisual}
      {label && (
        <div className="space-y-1">
          <p className={`text-xs font-medium tracking-wide ${isLight ? 'text-slate-700' : 'text-neutral-300'}`}>
            {label}
          </p>
          {sublabel && (
            <p className={`text-[11px] ${isLight ? 'text-slate-500' : 'text-neutral-500'}`}>{sublabel}</p>
          )}
        </div>
      )}
    </div>
  );

  if (fullScreen) {
    return (
      <div
        className={`min-h-screen w-full flex flex-col items-center justify-center p-6 font-sans transition-colors duration-200 ${
          isLight ? 'bg-slate-50 text-slate-900' : 'bg-black text-white'
        }`}
      >
        {content}
      </div>
    );
  }

  return content;
};
