import React from 'react';
import { ArrowLeft, ArrowRight, Building2, CheckCircle2, Mail, MapPin, ShieldCheck } from 'lucide-react';
import {
  UNISON_LEGAL_DOCUMENTS,
  type LegalDocumentId,
} from '../data/unisonLegalDocs';
import { COMPANY_DETAILS } from '../lib/companyInfo';
import { AppLogo } from './AppLogo';
import { CookieConsentBanner } from './CookieConsentBanner';
import { useAppTheme } from '../context/ThemeContext';
import { Moon, Sun } from 'lucide-react';
import {
  readStoredSiteConsent,
  saveSiteConsent,
  type SiteConsentState,
} from '../lib/analytics';

interface PublicLegalPageProps {
  docId: LegalDocumentId;
  onNavigate: (path: string) => void;
  onGetStarted: (mode: 'login' | 'signup') => void;
}

const LEGAL_NAV_LINKS: Array<{ id: LegalDocumentId; path: string; label: string }> = [
  { id: 'privacy-policy', path: '/privacy', label: '01. Privacy Policy' },
  { id: 'terms-conditions', path: '/terms', label: '02. Terms & Conditions' },
  { id: 'cookie-consent', path: '/cookies', label: '04. Cookie Policy' },
  { id: 'gdpr-compliance', path: '/gdpr', label: '03. GDPR Rights' },
  { id: 'data-processing-agreements', path: '/dpa', label: '09. DPA' },
];

export const PublicLegalPage: React.FC<PublicLegalPageProps> = ({
  docId,
  onNavigate,
  onGetStarted,
}) => {
  const { isLight, toggleTheme } = useAppTheme();
  const [consent, setConsent] = React.useState<SiteConsentState>(
    () => readStoredSiteConsent().settings
  );
  const [cookieSettingsOpen, setCookieSettingsOpen] = React.useState(false);

  const doc =
    UNISON_LEGAL_DOCUMENTS.find((d) => d.id === docId) || UNISON_LEGAL_DOCUMENTS[0];

  const handleToggleAnalytics = (enabled: boolean) => {
    const next = saveSiteConsent({
      preferences: consent.preferences,
      diagnostics: enabled,
      reducedMotion: consent.reducedMotion,
    });
    setConsent(next);
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#030714] text-slate-900 dark:text-slate-100 font-sans transition-colors duration-200 flex flex-col">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[120] focus:px-4 focus:py-2 focus:rounded-lg focus:bg-slate-900 focus:text-white focus:text-xs focus:font-semibold"
      >
        Skip to main content
      </a>

      <header className="sticky top-0 z-40 h-16 border-b border-slate-200 dark:border-white/10 bg-white/95 dark:bg-[#050814]/95 backdrop-blur-md">
        <div className="max-w-[1140px] mx-auto h-full px-6 sm:px-10 flex items-center justify-between gap-4">
          <div className="flex items-center gap-4 min-w-0">
            <button
              type="button"
              onClick={() => onNavigate('/')}
              className="inline-flex items-center gap-2 text-sm font-medium text-slate-700 dark:text-slate-200 hover:text-slate-950 dark:hover:text-white cursor-pointer whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Back to Home</span>
            </button>
            <span className="text-slate-300 dark:text-white/20" aria-hidden="true">/</span>
            <button
              type="button"
              onClick={() => onNavigate('/')}
              aria-label="JottingLabs Home"
              className="cursor-pointer shrink-0"
            >
              <AppLogo variant="wordmark" size="sm" />
            </button>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={(e) => toggleTheme(e)}
              aria-label={isLight ? 'Switch to Dark Mode' : 'Switch to Light Mode'}
              className="w-9 h-9 rounded-full border border-slate-200 dark:border-white/15 bg-white dark:bg-white/5 flex items-center justify-center cursor-pointer"
            >
              {isLight ? (
                <Moon className="w-4 h-4 text-indigo-600" />
              ) : (
                <Sun className="w-4 h-4 text-amber-300" />
              )}
            </button>
            <button
              type="button"
              onClick={() => onGetStarted('signup')}
              className="min-h-[38px] px-4 py-1.5 rounded-full bg-slate-900 dark:bg-white text-white dark:text-slate-950 text-xs font-semibold hover:opacity-90 cursor-pointer whitespace-nowrap"
            >
              Start Free Workspace
            </button>
          </div>
        </div>
      </header>

      <main id="main-content" tabIndex={-1} className="flex-1 max-w-[1140px] w-full mx-auto px-6 sm:px-10 py-10 lg:py-14">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start">
          {/* Legal Navigation Sidebar */}
          <aside className="lg:col-span-4 space-y-5 lg:sticky lg:top-24">
            <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#080b16] p-5 space-y-3">
              <div className="text-xs font-semibold text-sky-700 dark:text-sky-300">
                UNISON Legal &amp; Compliance
              </div>
              <nav aria-label="Legal policy pages" className="flex flex-col gap-1">
                {LEGAL_NAV_LINKS.map((item) => {
                  const active = item.id === doc.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => onNavigate(item.path)}
                      className={`w-full text-left px-3 py-2.5 rounded-xl text-sm font-medium transition-colors cursor-pointer ${
                        active
                          ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-950 font-semibold'
                          : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.06]'
                      }`}
                    >
                      {item.label}
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={() => onNavigate('/contact')}
                  className="w-full text-left px-3 py-2.5 rounded-xl text-sm font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.06] cursor-pointer"
                >
                  Contact &amp; Data Requests
                </button>
              </nav>
            </div>

            <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#080b16] p-5 space-y-3 text-xs text-slate-600 dark:text-slate-300">
              <div className="flex items-center gap-2 font-semibold text-slate-900 dark:text-white text-sm">
                <Building2 className="w-4 h-4 text-sky-600 dark:text-sky-300 shrink-0" />
                <span>{COMPANY_DETAILS.parentCompany}</span>
              </div>
              <p className="leading-relaxed">
                CIN: <span className="font-mono">{COMPANY_DETAILS.cin}</span>
                <br />
                GSTIN: <span className="font-mono">{COMPANY_DETAILS.gstin}</span>
              </p>
              <div className="flex items-start gap-2 pt-1">
                <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                <span>{COMPANY_DETAILS.registeredAddress}</span>
              </div>
              <div className="flex items-center gap-2">
                <Mail className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <a
                  href={`mailto:${COMPANY_DETAILS.privacyEmail}`}
                  className="text-sky-700 dark:text-sky-300 hover:underline"
                >
                  {COMPANY_DETAILS.privacyEmail}
                </a>
              </div>
            </div>
          </aside>

          {/* Main Policy Document Body */}
          <article className="lg:col-span-8 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#080b16] p-6 sm:p-10 space-y-8 shadow-sm">
            <header className="space-y-3 border-b border-slate-200 dark:border-white/10 pb-6">
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                <span>Document {doc.code}</span>
                <span aria-hidden="true">·</span>
                <span>Version {doc.version}</span>
                <span aria-hidden="true">·</span>
                <span>Effective {doc.effectiveDate}</span>
              </div>
              <h1 className="text-2xl sm:text-4xl font-bold tracking-tight text-slate-950 dark:text-white">
                {doc.title}
              </h1>
              <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 leading-relaxed">
                {doc.summary}
              </p>
            </header>

            {doc.id === 'cookie-consent' && (
              <div className="rounded-xl border border-sky-200 dark:border-sky-400/25 bg-sky-50/70 dark:bg-sky-950/30 p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                      Your Current Analytics Consent Status
                    </h2>
                    <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                      Analytics are currently{' '}
                      <strong>{consent.diagnostics ? 'Enabled (You opted in)' : 'Disabled (Waiting for your yes)'}</strong>.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleToggleAnalytics(true)}
                      className="min-h-[38px] px-4 py-1.5 rounded-full bg-slate-900 dark:bg-white text-white dark:text-slate-950 text-xs font-semibold cursor-pointer"
                    >
                      Yes, Enable Analytics
                    </button>
                    <button
                      type="button"
                      onClick={() => handleToggleAnalytics(false)}
                      className="min-h-[38px] px-4 py-1.5 rounded-full border border-slate-300 dark:border-white/25 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
                    >
                      No, Keep Essential Only
                    </button>
                  </div>
                </div>
              </div>
            )}

            {doc.id === 'terms-conditions' && (
              <div className="rounded-xl border border-emerald-200 dark:border-emerald-400/25 bg-emerald-50/70 dark:bg-emerald-950/30 p-5 space-y-2">
                <div className="flex items-center gap-2 text-sm font-semibold text-emerald-900 dark:text-emerald-200">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>Cancellation Rights &amp; VAT/GST Transparency</span>
                </div>
                <p className="text-xs sm:text-sm text-emerald-900/85 dark:text-emerald-100/85 leading-relaxed">
                  {COMPANY_DETAILS.cancellationNotice} All listed paid tier prices (Pro ₹799/mo, Team ₹1,599/mo) are inclusive of {COMPANY_DETAILS.vatRateLabel}.
                </p>
              </div>
            )}

            <div className="space-y-8">
              {doc.sections.map((section) => (
                <section key={section.id} className="space-y-3">
                  <h2 className="text-lg sm:text-xl font-semibold text-slate-900 dark:text-white">
                    {section.heading}
                  </h2>
                  {section.paragraphs.map((para, idx) => (
                    <p
                      key={idx}
                      className="text-sm sm:text-[15px] text-slate-700 dark:text-slate-300 leading-relaxed"
                    >
                      {para}
                    </p>
                  ))}
                  {section.bullets && section.bullets.length > 0 && (
                    <ul className="list-disc pl-5 space-y-2 text-sm sm:text-[15px] text-slate-700 dark:text-slate-300 leading-relaxed">
                      {section.bullets.map((bullet, idx) => (
                        <li key={idx}>{bullet}</li>
                      ))}
                    </ul>
                  )}
                  {section.table && (
                    <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-white/10">
                      <table className="w-full text-left text-xs sm:text-sm border-collapse">
                        <thead className="bg-slate-100 dark:bg-white/[0.04] text-slate-900 dark:text-white">
                          <tr>
                            {section.table.headers.map((header) => (
                              <th key={header} className="px-4 py-3 font-semibold border-b border-slate-200 dark:border-white/10">
                                {header}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200 dark:divide-white/10">
                          {section.table.rows.map((row, rIdx) => (
                            <tr key={rIdx} className="hover:bg-slate-50/80 dark:hover:bg-white/[0.02]">
                              {row.map((cell, cIdx) => (
                                <td key={cIdx} className="px-4 py-3 text-slate-700 dark:text-slate-300 align-top">
                                  {cell}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </section>
              ))}
            </div>

            <footer className="pt-6 border-t border-slate-200 dark:border-white/10 flex flex-wrap items-center justify-between gap-4">
              <div className="inline-flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                <ShieldCheck className="w-4 h-4 text-emerald-500" />
                <span>Issued by {COMPANY_DETAILS.parentCompany}</span>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => onNavigate('/contact')}
                  className="min-h-[40px] px-4 py-2 rounded-full border border-slate-300 dark:border-white/20 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
                >
                  Ask a Privacy Question
                </button>
                <button
                  type="button"
                  onClick={() => onGetStarted('signup')}
                  className="min-h-[40px] px-5 py-2 rounded-full bg-slate-900 dark:bg-white text-white dark:text-slate-950 text-xs font-semibold inline-flex items-center gap-1.5 hover:opacity-90 cursor-pointer"
                >
                  <span>Continue to Free Setup</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </footer>
          </article>
        </div>
      </main>

      <CookieConsentBanner
        onNavigatePath={onNavigate}
        externalSettingsOpen={cookieSettingsOpen}
        onCloseExternalSettings={() => setCookieSettingsOpen(false)}
        onConsentChange={setConsent}
      />
    </div>
  );
};
