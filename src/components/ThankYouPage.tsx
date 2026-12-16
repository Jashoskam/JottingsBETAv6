import React from 'react';
import { ArrowLeft, ArrowRight, CheckCircle2, FileText, Mail } from 'lucide-react';
import { AppLogo } from './AppLogo';
import { COMPANY_DETAILS } from '../lib/companyInfo';
import { CookieConsentBanner } from './CookieConsentBanner';
import { useAppTheme } from '../context/ThemeContext';
import { Moon, Sun } from 'lucide-react';

interface ThankYouPageProps {
  onNavigate: (path: string) => void;
  onGetStarted: (mode: 'login' | 'signup') => void;
}

export const ThankYouPage: React.FC<ThankYouPageProps> = ({ onNavigate, onGetStarted }) => {
  const { isLight, toggleTheme } = useAppTheme();
  const params =
    typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
  const source = params?.get('source') || 'contact';
  const refCode = params?.get('ref') || 'JL-CONFIRMED';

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
        <div className="max-w-xl w-full rounded-2xl border border-slate-200 dark:border-white/12 bg-white dark:bg-[#080b16] p-8 sm:p-10 text-center space-y-6 shadow-xl">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-600 dark:text-emerald-400">
            <CheckCircle2 className="w-7 h-7" />
          </div>

          <div className="space-y-2.5">
            <div className="text-xs font-mono text-slate-500 dark:text-slate-400">
              Reference: {refCode}
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-950 dark:text-white">
              {source === 'signup'
                ? 'Thank you for joining JottingLabs'
                : 'Thank you — we received your message'}
            </h1>
            <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 leading-relaxed">
              {source === 'signup'
                ? 'Your account setup request is complete. You can now open your workspace and start organizing Markdown notes locally or in the cloud.'
                : `Our Bengaluru team at ${COMPANY_DETAILS.parentCompany} has logged your request and will respond within 1 business day to your provided email.`}
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/[0.03] p-4 text-xs text-slate-600 dark:text-slate-300 flex flex-col sm:flex-row items-center justify-center gap-3">
            <span className="inline-flex items-center gap-1.5">
              <Mail className="w-3.5 h-3.5 text-sky-600 dark:text-sky-300" />
              <span>Need urgent help? {COMPANY_DETAILS.supportEmail}</span>
            </span>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => onGetStarted('signup')}
              className="min-h-[44px] px-6 py-2.5 rounded-full bg-slate-900 dark:bg-white text-white dark:text-slate-950 text-sm font-semibold inline-flex items-center gap-2 hover:opacity-90 cursor-pointer"
            >
              <span>Open Free Workspace</span>
              <ArrowRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => onNavigate('/')}
              className="min-h-[44px] px-5 py-2.5 rounded-full border border-slate-300 dark:border-white/20 text-sm font-medium inline-flex items-center gap-2 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Return to Home</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('/privacy')}
              className="min-h-[44px] px-4 py-2.5 rounded-full text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-950 dark:hover:text-white inline-flex items-center gap-1.5 cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Privacy Policy</span>
            </button>
          </div>
        </div>
      </main>

      <CookieConsentBanner onNavigatePath={onNavigate} />
    </div>
  );
};
