import React, { useState } from 'react';
import { FileText } from 'lucide-react';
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
      <div className={`inline-flex items-center shrink-0 ${className}`}>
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
          <span className={textClassName}>JottingLabs</span>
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
    size === 'sm' ? 'w-4 h-4' : size === 'lg' ? 'w-6 h-6' : size === 'xl' ? 'w-7 h-7' : 'w-5 h-5';

  return (
    <div className={`inline-flex items-center gap-2.5 shrink-0 ${className}`}>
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
          <div className="w-8 h-8 flex items-center justify-center bg-indigo-950 text-indigo-300 rounded-lg">
            <FileText className={iconFallbackSize} />
          </div>
        )}
      </div>
      {showText && <span className={textClassName}>JottingLabs</span>}
    </div>
  );
};
