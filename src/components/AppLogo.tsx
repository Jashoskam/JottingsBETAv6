import React, { useState } from 'react';
import { useAppTheme } from '../context/ThemeContext';

interface AppLogoProps {
  className?: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  variant?: 'icon' | 'wordmark';
  theme?: 'dark' | 'light';
  showText?: boolean;
  textClassName?: string;
}

export const MONOGRAM_LOGO_PATH = '/assets/aistudio/jottinglabs-monogram-white.png';
export const WORDMARK_LOGO_PATH = '/assets/aistudio/jottinglabs-wordmark-white.png';

const InlineJlMonogram: React.FC<{ className?: string }> = ({ className = 'w-6 h-4' }) => (
  <svg
    viewBox="0 0 64 40"
    fill="none"
    aria-hidden="true"
    className={className}
  >
    <path
      d="M4 36 L11.5 28.5 C13.3 26.7 15.5 26 18.5 26 H21.5 C25.8 26 28 23.8 28 19.4 V14 C28 12.2 28.7 10.9 30 9.6 L38.8 1.4 C39.2 1 39.8 1.3 39.8 1.9 V19.8 C39.8 23.9 41.9 26 46 26 H48.8 C51.8 26 54 26.7 55.8 28.5 L63.2 36 H44.8 C38.7 36 34.9 32.2 34.3 25.4 L34 20.8 H33.1 L32.8 25.4 C32.2 32.2 28.4 36 22.3 36 H4 Z"
      fill="currentColor"
    />
  </svg>
);

export const AppLogo: React.FC<AppLogoProps> = ({
  className = '',
  size = 'md',
  variant = 'icon',
  theme,
  showText = false,
  textClassName = 'font-bold text-base text-slate-900 dark:text-white tracking-tight',
}) => {
  const [imgFailed, setImgFailed] = useState(false);
  const { theme: appTheme } = useAppTheme();
  const resolvedTheme = theme ?? appTheme;

  const isLight = resolvedTheme === 'light';

  if (variant === 'wordmark') {
    const wordmarkHeightClass =
      size === 'sm'
        ? 'h-6'
        : size === 'lg'
        ? 'h-8 sm:h-9'
        : size === 'xl'
        ? 'h-10 sm:h-12'
        : 'h-7 sm:h-8';

    return (
      <div
        data-logo-theme={resolvedTheme}
        className={`inline-flex items-center shrink-0 ${className}`}
      >
        {!imgFailed ? (
          <img
            src={WORDMARK_LOGO_PATH}
            alt="JottingLabs"
            onError={() => setImgFailed(true)}
            className={`${wordmarkHeightClass} w-auto object-contain select-none ${
              isLight
                ? 'brightness-0'
                : 'drop-shadow-[0_2px_12px_rgba(255,255,255,0.12)]'
            }`}
            loading="eager"
          />
        ) : (
          <span className={`inline-flex items-center gap-2 ${isLight ? 'text-slate-950' : 'text-white'}`}>
            <InlineJlMonogram className="h-4 w-auto" />
            <span className={textClassName}>JottingLabs</span>
          </span>
        )}
      </div>
    );
  }

  const monogramHeightClass =
    size === 'sm'
      ? 'h-5'
      : size === 'lg'
      ? 'h-9'
      : size === 'xl'
      ? 'h-11'
      : 'h-7';

  const iconFallbackSize =
    size === 'sm' ? 'h-4 w-auto' : size === 'lg' ? 'h-7 w-auto' : size === 'xl' ? 'h-8 w-auto' : 'h-5 w-auto';

  return (
    <div
      data-logo-theme={resolvedTheme}
      className={`inline-flex items-center gap-2.5 shrink-0 ${className}`}
    >
      <div className="flex items-center justify-center shrink-0 relative">
        {!imgFailed ? (
          <img
            src={MONOGRAM_LOGO_PATH}
            alt="JottingLabs Monogram"
            onError={() => setImgFailed(true)}
            className={`${monogramHeightClass} w-auto object-contain select-none ${
              isLight
                ? 'brightness-0'
                : 'drop-shadow-[0_2px_10px_rgba(255,255,255,0.12)]'
            }`}
            loading="eager"
          />
        ) : (
          <div className={`flex items-center justify-center ${isLight ? 'text-slate-950' : 'text-white'}`}>
            <InlineJlMonogram className={iconFallbackSize} />
          </div>
        )}
      </div>
      {showText && <span className={textClassName}>JottingLabs</span>}
    </div>
  );
};

