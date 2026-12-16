import React, { useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Building2,
  Clock,
  Loader2,
  Mail,
  MapPin,
  Moon,
  Phone,
  ShieldCheck,
  Sun,
} from 'lucide-react';
import { COMPANY_DETAILS } from '../lib/companyInfo';
import { AppLogo } from './AppLogo';
import { CookieConsentBanner } from './CookieConsentBanner';
import { useAppTheme } from '../context/ThemeContext';
import { trackAnalyticsEvent } from '../lib/analytics';

interface PublicContactPageProps {
  onNavigate: (path: string) => void;
  onGetStarted: (mode: 'login' | 'signup') => void;
}

interface ContactFormErrors {
  name?: string;
  email?: string;
  message?: string;
}

export const PublicContactPage: React.FC<PublicContactPageProps> = ({
  onNavigate,
  onGetStarted,
}) => {
  const { isLight, toggleTheme } = useAppTheme();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [topic, setTopic] = useState<'support' | 'team' | 'privacy' | 'cancellation'>('support');
  const [message, setMessage] = useState('');
  const [errors, setErrors] = useState<ContactFormErrors>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const validate = (): ContactFormErrors => {
    const next: ContactFormErrors = {};
    if (name.trim().length < 2) {
      next.name = 'Please enter your name (at least 2 characters).';
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      next.email = 'Please enter a valid email address so we can reply.';
    }
    if (message.trim().length < 10) {
      next.message = 'Please include at least 10 characters explaining how we can help.';
    }
    return next;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);
    const nextErrors = validate();
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setSubmitting(true);
    try {
      const resp = await fetch('/api/public/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          email: email.trim(),
          topic,
          message: message.trim(),
        }),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        setSubmitError(data?.error || 'Could not send your message. Please try again.');
        return;
      }
      trackAnalyticsEvent('contact_submitted', { topic });
      const refId = encodeURIComponent(String(data?.referenceId || `JL-${Date.now().toString(36).toUpperCase()}`));
      onNavigate(`/thank-you?source=contact&ref=${refId}`);
    } catch {
      setSubmitError('Network error while sending message. Please check your connection and retry.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#030714] text-slate-900 dark:text-slate-100 font-sans flex flex-col transition-colors duration-200">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[120] focus:px-4 focus:py-2 focus:rounded-lg focus:bg-slate-900 focus:text-white focus:text-xs focus:font-semibold"
      >
        Skip to main content
      </a>

      <header className="sticky top-0 z-40 h-16 border-b border-slate-200 dark:border-white/10 bg-white/95 dark:bg-[#050814]/95 backdrop-blur-md">
        <div className="max-w-[1140px] mx-auto h-full px-6 sm:px-10 flex items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => onNavigate('/')}
              className="inline-flex items-center gap-2 text-sm font-medium text-slate-700 dark:text-slate-200 hover:text-slate-950 dark:hover:text-white cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Back to Home</span>
            </button>
            <span className="text-slate-300 dark:text-white/20" aria-hidden="true">/</span>
            <AppLogo variant="wordmark" size="sm" />
          </div>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={(e) => toggleTheme(e)}
              aria-label={isLight ? 'Switch to Dark Mode' : 'Switch to Light Mode'}
              className="w-9 h-9 rounded-full border border-slate-200 dark:border-white/15 bg-white dark:bg-white/5 flex items-center justify-center cursor-pointer"
            >
              {isLight ? <Moon className="w-4 h-4 text-indigo-600" /> : <Sun className="w-4 h-4 text-amber-300" />}
            </button>
            <button
              type="button"
              onClick={() => onGetStarted('signup')}
              className="min-h-[38px] px-4 py-1.5 rounded-full bg-slate-900 dark:bg-white text-white dark:text-slate-950 text-xs font-semibold cursor-pointer"
            >
              Start Free Workspace
            </button>
          </div>
        </div>
      </header>

      <main id="main-content" tabIndex={-1} className="flex-1 max-w-[1140px] w-full mx-auto px-6 sm:px-10 py-12 lg:py-16">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
          <div className="lg:col-span-5 space-y-6">
            <div className="space-y-3">
              <div className="text-xs font-semibold text-sky-700 dark:text-sky-300">
                Contact &amp; Registered Office
              </div>
              <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-slate-950 dark:text-white">
                Speak directly with our engineering team
              </h1>
              <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 leading-relaxed">
                Questions about Team seats, VAT/GST invoices, cancellations, or GDPR requests? We ask only the details needed to respond.
              </p>
            </div>

            <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#080b16] p-6 space-y-4 text-sm">
              <div className="flex items-start gap-3">
                <Building2 className="w-4 h-4 text-sky-600 dark:text-sky-300 shrink-0 mt-1" />
                <div>
                  <div className="font-semibold text-slate-950 dark:text-white">
                    {COMPANY_DETAILS.parentCompany}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-mono">
                    CIN: {COMPANY_DETAILS.cin} · GSTIN: {COMPANY_DETAILS.gstin}
                  </div>
                </div>
              </div>

              <div className="flex items-start gap-3">
                <MapPin className="w-4 h-4 text-sky-600 dark:text-sky-300 shrink-0 mt-1" />
                <div className="text-slate-700 dark:text-slate-300 text-xs sm:text-sm leading-relaxed">
                  {COMPANY_DETAILS.registeredAddress}
                </div>
              </div>

              <div className="flex items-center gap-3">
                <Mail className="w-4 h-4 text-sky-600 dark:text-sky-300 shrink-0" />
                <a
                  href={`mailto:${COMPANY_DETAILS.supportEmail}`}
                  className="text-sky-700 dark:text-sky-300 hover:underline text-sm font-medium"
                >
                  {COMPANY_DETAILS.supportEmail}
                </a>
              </div>

              <div className="flex items-center gap-3">
                <Phone className="w-4 h-4 text-sky-600 dark:text-sky-300 shrink-0" />
                <a
                  href={`tel:${COMPANY_DETAILS.supportPhone.replace(/[^+\d]/g, '')}`}
                  className="text-slate-700 dark:text-slate-300 hover:underline text-sm font-mono tabular-nums"
                >
                  {COMPANY_DETAILS.supportPhone}
                </a>
              </div>

              <div className="flex items-center gap-3">
                <Clock className="w-4 h-4 text-sky-600 dark:text-sky-300 shrink-0" />
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  {COMPANY_DETAILS.businessHours} · Typical response within 1 business day
                </span>
              </div>
            </div>
          </div>

          <div className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#080b16] p-6 sm:p-8 shadow-sm">
            <form onSubmit={handleSubmit} noValidate className="space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="contact-name" className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
                    Your name <span className="text-rose-600">*</span>
                  </label>
                  <input
                    id="contact-name"
                    type="text"
                    required
                    value={name}
                    onChange={(e) => {
                      setName(e.target.value);
                      if (errors.name) setErrors((prev) => ({ ...prev, name: undefined }));
                    }}
                    aria-invalid={Boolean(errors.name)}
                    aria-describedby={errors.name ? 'contact-name-error' : undefined}
                    placeholder="Priya Nair"
                    className={`w-full min-h-[44px] rounded-xl border px-3.5 py-2 text-sm bg-slate-50 dark:bg-white/[0.04] text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500 ${
                      errors.name ? 'border-rose-500' : 'border-slate-300 dark:border-white/15'
                    }`}
                  />
                  {errors.name && (
                    <p id="contact-name-error" role="alert" className="text-xs text-rose-600 dark:text-rose-400 mt-1.5 flex items-center gap-1">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                      <span>{errors.name}</span>
                    </p>
                  )}
                </div>

                <div>
                  <label htmlFor="contact-email" className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
                    Email address <span className="text-rose-600">*</span>
                  </label>
                  <input
                    id="contact-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      if (errors.email) setErrors((prev) => ({ ...prev, email: undefined }));
                    }}
                    aria-invalid={Boolean(errors.email)}
                    aria-describedby={errors.email ? 'contact-email-error' : undefined}
                    placeholder="priya@company.com"
                    className={`w-full min-h-[44px] rounded-xl border px-3.5 py-2 text-sm bg-slate-50 dark:bg-white/[0.04] text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500 ${
                      errors.email ? 'border-rose-500' : 'border-slate-300 dark:border-white/15'
                    }`}
                  />
                  {errors.email && (
                    <p id="contact-email-error" role="alert" className="text-xs text-rose-600 dark:text-rose-400 mt-1.5 flex items-center gap-1">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                      <span>{errors.email}</span>
                    </p>
                  )}
                </div>
              </div>

              <div>
                <label htmlFor="contact-topic" className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
                  Topic
                </label>
                <select
                  id="contact-topic"
                  value={topic}
                  onChange={(e) => setTopic(e.target.value as typeof topic)}
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-white/15 px-3.5 py-2 text-sm bg-slate-50 dark:bg-[#0e1222] text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500"
                >
                  <option value="support">Technical Support</option>
                  <option value="team">Team Plan &amp; GST/VAT Invoicing</option>
                  <option value="cancellation">Subscription Cancellation or Refund</option>
                  <option value="privacy">GDPR / Privacy &amp; Data Export Request</option>
                </select>
              </div>

              <div>
                <label htmlFor="contact-message" className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
                  How can we help? <span className="text-rose-600">*</span>
                </label>
                <textarea
                  id="contact-message"
                  rows={4}
                  required
                  value={message}
                  onChange={(e) => {
                    setMessage(e.target.value);
                    if (errors.message) setErrors((prev) => ({ ...prev, message: undefined }));
                  }}
                  aria-invalid={Boolean(errors.message)}
                  aria-describedby={errors.message ? 'contact-message-error' : undefined}
                  placeholder="Share your question or workspace ID..."
                  className={`w-full rounded-xl border px-3.5 py-2.5 text-sm bg-slate-50 dark:bg-white/[0.04] text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500 resize-y ${
                    errors.message ? 'border-rose-500' : 'border-slate-300 dark:border-white/15'
                  }`}
                />
                {errors.message && (
                  <p id="contact-message-error" role="alert" className="text-xs text-rose-600 dark:text-rose-400 mt-1.5 flex items-center gap-1">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>{errors.message}</span>
                  </p>
                )}
              </div>

              {submitError && (
                <div role="alert" className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-500/40 text-xs text-rose-700 dark:text-rose-200 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{submitError}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                aria-busy={submitting}
                className="w-full min-h-[46px] px-5 py-2.5 rounded-full bg-slate-900 dark:bg-white hover:bg-slate-800 dark:hover:bg-sky-50 text-white dark:text-slate-950 text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-60"
              >
                {submitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Sending Message...</span>
                  </>
                ) : (
                  <>
                    <span>Send Message &amp; View Confirmation</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>

              <p className="text-xs text-slate-500 dark:text-slate-400 flex items-start gap-2 pt-1 leading-relaxed">
                <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                <span>
                  We only use your name and email to answer your inquiry and never share or sell your information. Read our{' '}
                  <button
                    type="button"
                    onClick={() => onNavigate('/privacy')}
                    className="text-sky-700 dark:text-sky-300 underline underline-offset-2 cursor-pointer"
                  >
                    Privacy Policy
                  </button>
                  .
                </span>
              </p>
            </form>
          </div>
        </div>
      </main>

      <CookieConsentBanner onNavigatePath={onNavigate} />
    </div>
  );
};
