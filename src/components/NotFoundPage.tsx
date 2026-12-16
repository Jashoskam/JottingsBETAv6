import React from 'react';
import { ArrowLeft, Compass, FileText, Mail, Moon, Sun } from 'lucide-react';
import { AppLogo } from './AppLogo';
import { CookieConsentBanner } from './CookieConsentBanner';
import { useAppTheme } from '../context/ThemeContext';

interface NotFoundPageProps {
  requestedPath: string;
  onNavigate: (path: string) => void;
  onGetStarted: (mode: 'login' | 'signup') => void;
}

export const NotFoundPage: React.FC<NotFoundPageProps> = ({
  requestedPath,
  onNavigate,
  onGetStarted,
}) => {
  const { isLight, toggleTheme } = useAppTheme();

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#030714] text-slate-900 dark:text-slate-100 font-sans flex flex-col transition-colors duration-200">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[120] focus:px-4 focus:py-2 focus:rounded-lg focus:bg-slate-900 focus:text-white focus:text-xs focus:font-semibold"
      >
        Skip to main content
      </a>

      <header className="h-16 border-b border-slate-200 dark:border-white/10 bg-white/95 dark:bg-[#050814]/95">
        <div className="max-w-[1140px] mx-auto h-full px-6 sm:px-10 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => onNavigate('/')}
            aria-label="JottingLabs Home"
            className="cursor-pointer"
          >
            <AppLogo variant="wordmark" size="sm" />
          </button>
          <button
            type="button"
            onClick={(e) => toggleTheme(e)}
            aria-label={isLight ? 'Switch to Dark Mode' : 'Switch to Light Mode'}
            className="w-9 h-9 rounded-full border border-slate-200 dark:border-white/15 bg-white dark:bg-white/5 flex items-center justify-center cursor-pointer"
          >
            {isLight ? <Moon className="w-4 h-4 text-indigo-600" /> : <Sun className="w-4 h-4 text-amber-300" />}
          </button>
        </div>
      </header>

      <main
        id="main-content"
        tabIndex={-1}
        className="flex-1 flex items-center justify-center px-6 py-16"
      >
        <div className="max-w-lg w-full rounded-2xl border border-slate-200 dark:border-white/12 bg-white dark:bg-[#080b16] p-8 sm:p-10 text-center space-y-6 shadow-xl">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-sky-500/10 border border-sky-500/25 flex items-center justify-center text-sky-600 dark:text-sky-300">
            <Compass className="w-7 h-7" />
          </div>

          <div className="space-y-2">
            <div className="text-xs font-mono tabular-nums text-sky-700 dark:text-sky-300">
              Error 404 · Page Not Found
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-950 dark:text-white">
              We couldn&apos;t find that page
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              The route <code className="font-mono text-xs px-1.5 py-0.5 rounded bg-slate-100 dark:bg-white/10">{requestedPath}</code> does not exist or may have moved.
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => onNavigate('/')}
              className="min-h-[44px] px-6 py-2.5 rounded-full bg-slate-900 dark:bg-white text-white dark:text-slate-950 text-sm font-semibold inline-flex items-center gap-2 hover:opacity-90 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Return to Home</span>
            </button>
            <button
              type="button"
              onClick={() => onGetStarted('login')}
              className="min-h-[44px] px-5 py-2.5 rounded-full border border-slate-300 dark:border-white/20 text-sm font-medium hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
            >
              Sign In to Workspace
            </button>
          </div>

          <div className="pt-4 border-t border-slate-200 dark:border-white/10 flex flex-wrap items-center justify-center gap-5 text-xs text-slate-600 dark:text-slate-400">
            <button
              type="button"
              onClick={() => onNavigate('/privacy')}
              className="inline-flex items-center gap-1 hover:text-slate-950 dark:hover:text-white cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Privacy Policy</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('/terms')}
              className="hover:text-slate-950 dark:hover:text-white cursor-pointer"
            >
              Terms &amp; Conditions
            </button>
            <button
              type="button"
              onClick={() => onNavigate('/contact')}
              className="inline-flex items-center gap-1 hover:text-slate-950 dark:hover:text-white cursor-pointer"
            >
              <Mail className="w-3.5 h-3.5" />
              <span>Contact Support</span>
            </button>
          </div>
        </div>
      </main>

      <CookieConsentBanner onNavigatePath={onNavigate} />
    </div>
  );
};
