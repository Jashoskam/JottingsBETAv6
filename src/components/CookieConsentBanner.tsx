import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Cookie, Settings, ShieldCheck, X } from 'lucide-react';
import {
  CONSENT_CHANGED_EVENT,
  DEFAULT_SITE_CONSENT,
  readStoredSiteConsent,
  saveSiteConsent,
  type SiteConsentState,
} from '../lib/analytics';
import { LegalDocumentId } from '../data/unisonLegalDocs';

interface CookieConsentBannerProps {
  onOpenLegalDoc?: (docId: LegalDocumentId) => void;
  onNavigatePath?: (path: string) => void;
  externalSettingsOpen?: boolean;
  onCloseExternalSettings?: () => void;
  onConsentChange?: (state: SiteConsentState) => void;
  avoidMobileBottomOverlap?: boolean;
}

const EASE_OUT_EXPO: [number, number, number, number] = [0.16, 1, 0.3, 1];

export const CookieConsentBanner: React.FC<CookieConsentBannerProps> = ({
  onOpenLegalDoc,
  onNavigatePath,
  externalSettingsOpen = false,
  onCloseExternalSettings,
  onConsentChange,
  avoidMobileBottomOverlap = false,
}) => {
  const [bannerOpen, setBannerOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [state, setState] = useState<SiteConsentState>(DEFAULT_SITE_CONSENT);

  useEffect(() => {
    const { hasChoice, settings } = readStoredSiteConsent();
    setState(settings);
    setBannerOpen(!hasChoice);
    onConsentChange?.(settings);

    const handleSync = () => {
      const latest = readStoredSiteConsent();
      setState(latest.settings);
      setBannerOpen(!latest.hasChoice);
      onConsentChange?.(latest.settings);
    };
    window.addEventListener(CONSENT_CHANGED_EVENT, handleSync);
    return () => window.removeEventListener(CONSENT_CHANGED_EVENT, handleSync);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (externalSettingsOpen) {
      setSettingsOpen(true);
    }
  }, [externalSettingsOpen]);

  const closeSettings = () => {
    setSettingsOpen(false);
    onCloseExternalSettings?.();
  };

  const handleSave = (next: Omit<SiteConsentState, 'essential' | 'consentSavedAt'>) => {
    const saved = saveSiteConsent(next);
    setState(saved);
    setBannerOpen(false);
    closeSettings();
    onConsentChange?.(saved);
  };

  const openCookiePolicy = () => {
    if (onOpenLegalDoc) {
      onOpenLegalDoc('cookie-consent');
    } else if (onNavigatePath) {
      onNavigatePath('/cookies');
    } else if (typeof window !== 'undefined') {
      window.location.assign('/cookies');
    }
  };

  const rm = state.reducedMotion;

  return (
    <>
      <AnimatePresence>
        {bannerOpen && (
          <motion.aside
            initial={rm ? false : { opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={rm ? undefined : { opacity: 0, y: 16 }}
            transition={{ duration: 0.25, ease: EASE_OUT_EXPO }}
            role="region"
            aria-label="Cookie and analytics consent"
            className={`fixed ${
              avoidMobileBottomOverlap ? 'bottom-20 sm:bottom-4' : 'bottom-4'
            } inset-x-4 sm:left-auto sm:right-6 sm:max-w-md z-50 rounded-2xl border border-slate-200 dark:border-sky-300/30 bg-white dark:bg-[#050814] text-slate-900 dark:text-white shadow-[0_24px_60px_rgba(15,23,42,0.22)] dark:shadow-[0_24px_70px_rgba(0,0,0,0.86)] p-5 space-y-3.5`}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2 text-sm font-semibold">
                <Cookie className="w-4 h-4 text-sky-600 dark:text-sky-300 shrink-0" />
                <span>Cookies &amp; Analytics Consent</span>
              </div>
              <button
                type="button"
                onClick={() =>
                  handleSave({
                    preferences: true,
                    diagnostics: false,
                    reducedMotion: state.reducedMotion,
                  })
                }
                aria-label="Close and keep analytics off"
                className="text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white p-1.5 rounded-lg focus-visible:outline-2 focus-visible:outline-sky-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-slate-600 dark:text-sky-100/80 leading-relaxed">
              Essential cookies power login sessions. Analytics stay <strong>off</strong> unless you say yes. Review our{' '}
              <button
                type="button"
                onClick={openCookiePolicy}
                className="text-sky-700 dark:text-sky-300 hover:underline underline-offset-2 font-medium cursor-pointer"
              >
                Cookie Policy
              </button>
              .
            </p>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  handleSave({
                    preferences: true,
                    diagnostics: true,
                    reducedMotion: state.reducedMotion,
                  })
                }
                className="min-h-[40px] px-4 py-2 rounded-full bg-slate-900 dark:bg-white hover:bg-slate-800 dark:hover:bg-sky-50 text-white dark:text-slate-950 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
              >
                Yes, Accept All
              </button>
              <button
                type="button"
                onClick={() =>
                  handleSave({
                    preferences: false,
                    diagnostics: false,
                    reducedMotion: state.reducedMotion,
                  })
                }
                className="min-h-[40px] px-4 py-2 rounded-full border border-slate-300 dark:border-sky-200/30 hover:bg-slate-100 dark:hover:bg-sky-300/15 text-slate-900 dark:text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
              >
                No, Reject Optional
              </button>
              <button
                type="button"
                onClick={() => setSettingsOpen(true)}
                className="min-h-[40px] px-3 py-2 rounded-full text-xs font-medium text-slate-600 dark:text-sky-200/85 hover:text-slate-950 dark:hover:text-white transition-colors cursor-pointer whitespace-nowrap"
              >
                Settings
              </button>
            </div>
          </motion.aside>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {settingsOpen && (
          <motion.div
            initial={rm ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={rm ? undefined : { opacity: 0 }}
            transition={{ duration: 0.2 }}
            role="dialog"
            aria-modal="true"
            aria-labelledby="cookie-settings-modal-title"
            className="fixed inset-0 z-[90] bg-slate-950/75 backdrop-blur-md flex items-center justify-center p-4"
          >
            <motion.div
              initial={rm ? false : { opacity: 0, scale: 0.96, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={rm ? undefined : { opacity: 0, scale: 0.96, y: 8 }}
              transition={{ duration: 0.22, ease: EASE_OUT_EXPO }}
              className="w-full max-w-lg rounded-2xl border border-slate-200 dark:border-sky-300/25 bg-white dark:bg-[#060913] text-slate-900 dark:text-white shadow-2xl overflow-hidden"
            >
              <div className="px-6 py-4 border-b border-slate-200 dark:border-white/10 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <Settings className="w-5 h-5 text-sky-600 dark:text-sky-300" />
                  <div>
                    <h2 id="cookie-settings-modal-title" className="text-base font-semibold">
                      Cookies, Analytics &amp; Accessibility
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Analytics remain disabled until you explicitly opt in
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={closeSettings}
                  aria-label="Close cookie settings"
                  className="p-2 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-6 space-y-3.5 text-sm">
                <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/[0.03] p-4 flex items-start justify-between gap-4">
                  <div>
                    <div className="font-semibold">Strictly Necessary Cookies</div>
                    <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                      Required for authentication tokens, Supabase sessions, and security verification.
                    </p>
                  </div>
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400 shrink-0">
                    <ShieldCheck className="w-3.5 h-3.5" />
                    Always Active
                  </span>
                </div>

                <label className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/[0.03] p-4 flex items-start justify-between gap-4 cursor-pointer">
                  <div>
                    <div className="font-semibold">Workspace &amp; Theme Preferences</div>
                    <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                      Stores light/dark theme choice, sidebar layout, and graph filter preferences locally.
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={state.preferences}
                    onChange={(e) => setState((prev) => ({ ...prev, preferences: e.target.checked }))}
                    className="mt-1 h-4 w-4 accent-sky-600 cursor-pointer shrink-0"
                  />
                </label>

                <label className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/[0.03] p-4 flex items-start justify-between gap-4 cursor-pointer">
                  <div>
                    <div className="font-semibold">Privacy-Safe Analytics &amp; Diagnostics</div>
                    <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                      Measures page visits and performance latency. Waits for your explicit yes and never inspects private notes.
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={state.diagnostics}
                    onChange={(e) => setState((prev) => ({ ...prev, diagnostics: e.target.checked }))}
                    className="mt-1 h-4 w-4 accent-sky-600 cursor-pointer shrink-0"
                  />
                </label>

                <label className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/[0.03] p-4 flex items-start justify-between gap-4 cursor-pointer">
                  <div>
                    <div className="font-semibold">Reduced Motion</div>
                    <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                      Disables background drift and decorative motion across landing and public pages.
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={state.reducedMotion}
                    onChange={(e) => setState((prev) => ({ ...prev, reducedMotion: e.target.checked }))}
                    className="mt-1 h-4 w-4 accent-sky-600 cursor-pointer shrink-0"
                  />
                </label>
              </div>

              <div className="px-6 py-4 border-t border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-black/40 flex flex-wrap items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => {
                    closeSettings();
                    openCookiePolicy();
                  }}
                  className="text-xs font-medium text-sky-700 dark:text-sky-300 hover:underline underline-offset-2 cursor-pointer"
                >
                  Read Cookie Policy
                </button>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      handleSave({
                        preferences: false,
                        diagnostics: false,
                        reducedMotion: state.reducedMotion,
                      })
                    }
                    className="min-h-[38px] px-3.5 py-1.5 rounded-full border border-slate-300 dark:border-white/20 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
                  >
                    No (Essential Only)
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      handleSave({
                        preferences: state.preferences,
                        diagnostics: state.diagnostics,
                        reducedMotion: state.reducedMotion,
                      })
                    }
                    className="min-h-[38px] px-4 py-1.5 rounded-full border border-sky-600/30 bg-sky-600/10 text-sky-700 dark:text-sky-300 text-xs font-semibold hover:bg-sky-600/20 cursor-pointer"
                  >
                    Save Preferences
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      handleSave({
                        preferences: true,
                        diagnostics: true,
                        reducedMotion: state.reducedMotion,
                      })
                    }
                    className="min-h-[38px] px-4 py-1.5 rounded-full bg-slate-900 dark:bg-white text-white dark:text-slate-950 text-xs font-semibold hover:opacity-90 cursor-pointer"
                  >
                    Accept All
                  </button>
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
};
