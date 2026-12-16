import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, MotionConfig } from 'motion/react';
import {
  AlertCircle,
  ArrowLeft,
  AtSign,
  BookOpen,
  Check,
  CheckCircle2,
  Copy,
  Crown,
  ExternalLink,
  Eye,
  EyeOff,
  Lock,
  LogIn,
  Mail,
  Moon,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Sun,
  User,
  UserPlus,
} from 'lucide-react';
import { useAppTheme } from '../context/ThemeContext';
import {
  clearRememberedLoginProfile,
  getGoogleOAuthDiagnosticUrls,
  getRememberedLoginProfile,
  LEGAL_DOC_VERSION,
  RememberedLoginProfile,
  resendConfirmationEmail,
  savePendingLegalConsent,
  saveRememberedLoginProfile,
  sendPasswordResetEmail,
  signInWithEmail,
  signInWithGoogleSupabase,
  signUpWithEmail,
} from '../lib/supabase';
import {
  checkHandleAvailableApi,
  savePendingProfileSetup,
} from '../lib/profileLiveApi';
import { AppLogo } from './AppLogo';
import { LoginShowcasePanel } from './LoginShowcasePanel';
import { LIVE_PUBLISHING_ENABLED } from '../utils/featureFlags';
import { UnisonUser } from '../types';
import { LegalDocumentationPortal } from './LegalDocumentationPortal';
import { LegalDocumentId } from '../data/unisonLegalDocs';
import { trackAnalyticsEvent } from '../lib/analytics';

interface LoginPageProps {
  onLoginSuccess: (user: UnisonUser) => void;
  reason?: 'workspace' | 'reading_mode';
  initialMode?: 'login' | 'signup';
  selectedTierHint?: 'free' | 'pro' | 'team';
  sharedDocumentTitle?: string;
  onBackToLanding?: () => void;
  onExploreLive?: () => void;
  backLabel?: string;
}

function deriveHandleSeed(nameOrEmail: string): string {
  const base = nameOrEmail.includes('@') ? nameOrEmail.split('@')[0] : nameOrEmail;
  return base
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^[-_]+|[-_]+$/g, '')
    .slice(0, 24);
}

export const LoginPage: React.FC<LoginPageProps> = ({
  onLoginSuccess,
  reason = 'workspace',
  initialMode = 'login',
  selectedTierHint,
  sharedDocumentTitle,
  onBackToLanding,
  onExploreLive,
  backLabel = 'Overview',
}) => {
  const { isLight, toggleTheme } = useAppTheme();
  const [rememberedProfile, setRememberedProfile] = useState<RememberedLoginProfile | null>(() =>
    getRememberedLoginProfile()
  );
  const [rememberLoginInfo, setRememberLoginInfo] = useState<boolean>(true);

  const [mode, setMode] = useState<'login' | 'signup' | 'reset'>(initialMode);
  const [agreedToTerms, setAgreedToTerms] = useState<boolean>(true);
  const [marketingOptIn, setMarketingOptIn] = useState<boolean>(() =>
    Boolean(getRememberedLoginProfile()?.marketingConsent)
  );
  const [legalPortalDocId, setLegalPortalDocId] = useState<LegalDocumentId | null>(null);

  const [fullName, setFullName] = useState('');
  const [handle, setHandle] = useState('');
  const [handleEditedManually, setHandleEditedManually] = useState(false);
  const [handleStatus, setHandleStatus] = useState<{
    checking: boolean;
    available?: boolean;
    reason?: string;
  }>({ checking: false });

  const [email, setEmail] = useState(() => getRememberedLoginProfile()?.email || '');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<{
    fullName?: string;
    email?: string;
    password?: string;
  }>({});
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [copiedUriKey, setCopiedUriKey] = useState<string | null>(null);
  const [pendingConfirmationEmail, setPendingConfirmationEmail] = useState<string | null>(null);
  const [googlePopupActive, setGooglePopupActive] = useState(false);
  const googlePopupCloseRef = useRef<(() => void) | null>(null);
  const passwordInputRef = useRef<HTMLInputElement | null>(null);

  const emailHasSavedAgreement = Boolean(
    rememberedProfile &&
      email.trim().toLowerCase() === rememberedProfile.email.toLowerCase() &&
      rememberedProfile.legalAcceptedVersion === LEGAL_DOC_VERSION &&
      rememberedProfile.legalAcceptedAt
  );

  useEffect(() => {
    setMode(initialMode);
  }, [initialMode]);

  // Auto-suggest @handle during sign-up from full name or email
  useEffect(() => {
    if (mode !== 'signup' || handleEditedManually) return;
    const seed = deriveHandleSeed(fullName || email);
    setHandle(seed);
  }, [fullName, email, mode, handleEditedManually]);

  // Live check handle availability on sign-up
  useEffect(() => {
    if (mode !== 'signup') return;
    const cleaned = handle.trim().toLowerCase();
    if (!cleaned || cleaned.length < 3) {
      setHandleStatus({ checking: false });
      return;
    }
    setHandleStatus({ checking: true });
    const timer = window.setTimeout(async () => {
      const res = await checkHandleAvailableApi(cleaned);
      setHandleStatus({
        checking: false,
        available: res.valid && res.available,
        reason: res.reason,
      });
    }, 320);
    return () => window.clearTimeout(timer);
  }, [handle, mode]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const sp = new URLSearchParams(window.location.search || '');
    const hp = new URLSearchParams((window.location.hash || '').replace(/^#/, ''));
    const oauthErr =
      sp.get('error_description') || hp.get('error_description') || sp.get('error') || hp.get('error');
    if (oauthErr) {
      setErrorMsg(decodeURIComponent(oauthErr.replace(/\+/g, ' ')));
    }
  }, []);

  const handleCopyUri = (key: string, value: string) => {
    try {
      navigator.clipboard?.writeText(value);
      setCopiedUriKey(key);
      window.setTimeout(() => setCopiedUriKey((prev) => (prev === key ? null : prev)), 1800);
    } catch {
      // ignore
    }
  };

  const handleGoogleAuth = async () => {
    if (!agreedToTerms) {
      setErrorMsg('Please accept the Terms & Conditions and Privacy Policy to continue.');
      return;
    }
    setLoading(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    savePendingLegalConsent({
      termsAccepted: true,
      privacyAccepted: true,
      marketingConsent: marketingOptIn,
    });
    if (mode === 'signup' && (fullName.trim() || handle.trim())) {
      savePendingProfileSetup({
        displayName: fullName.trim() || undefined,
        handle: handle.trim() || undefined,
      });
    }
    try {
      const authUser = await signInWithGoogleSupabase({
        onPopupOpened: ({ closePopup }) => {
          googlePopupCloseRef.current = closePopup;
          setGooglePopupActive(true);
        },
      });
      if (authUser) {
        if (rememberLoginInfo) {
          saveRememberedLoginProfile({
            email: authUser.email,
            name: authUser.name,
            avatarUrl: authUser.avatarUrl,
            legalAcceptedVersion: LEGAL_DOC_VERSION,
            legalAcceptedAt: new Date().toISOString(),
            marketingConsent: marketingOptIn,
          });
        }
        onLoginSuccess(authUser);
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Google sign-in could not be initiated.');
    } finally {
      setGooglePopupActive(false);
      googlePopupCloseRef.current = null;
      setLoading(false);
    }
  };

  const handleResendConfirmation = async () => {
    const targetEmail = pendingConfirmationEmail || email;
    if (!targetEmail) {
      setErrorMsg('Please enter your email address first.');
      return;
    }
    setLoading(true);
    setErrorMsg(null);
    try {
      await resendConfirmationEmail(targetEmail);
      setSuccessMsg(`Verification link resent to ${targetEmail}. Check your inbox and spam folder.`);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not resend verification email.');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setFieldErrors({});
    setSuccessMsg(null);

    if (!agreedToTerms) {
      setErrorMsg('Please accept the Terms & Conditions and Privacy Policy to continue.');
      return;
    }

    const nextFieldErrors: { fullName?: string; email?: string; password?: string } = {};

    if (mode === 'signup' && fullName.trim().length < 2) {
      nextFieldErrors.fullName = 'Please enter your display name (at least 2 characters).';
    }

    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      nextFieldErrors.email = 'Please enter a valid email address (for example, alex@domain.com).';
    }

    if (mode !== 'reset') {
      if (!password) {
        nextFieldErrors.password = 'Please enter your password.';
      } else if (mode === 'signup' && password.length < 6) {
        nextFieldErrors.password = 'Password must be at least 6 characters long.';
      }
    }

    if (Object.keys(nextFieldErrors).length > 0) {
      setFieldErrors(nextFieldErrors);
      setErrorMsg(Object.values(nextFieldErrors)[0] || 'Please check the highlighted fields.');
      return;
    }

    if (mode === 'reset') {
      setLoading(true);
      try {
        await sendPasswordResetEmail(email);
        setSuccessMsg(`Password reset instructions sent to ${email.trim().toLowerCase()}.`);
      } catch (err: any) {
        setErrorMsg(err?.message || 'Unable to send password reset email.');
      } finally {
        setLoading(false);
      }
      return;
    }

    if (mode === 'signup' && handle.trim() && handleStatus.available === false) {
      setErrorMsg(handleStatus.reason || 'Please choose a different @handle.');
      return;
    }

    setLoading(true);
    savePendingLegalConsent({
      termsAccepted: true,
      privacyAccepted: true,
      marketingConsent: marketingOptIn,
    });

    try {
      if (mode === 'signup') {
        const cleanDisplayName = fullName.trim() || email.split('@')[0];
        const cleanHandle = handle.trim().toLowerCase();
        if (cleanDisplayName || cleanHandle) {
          savePendingProfileSetup({
            displayName: cleanDisplayName,
            handle: cleanHandle || undefined,
          });
        }

        const result = await signUpWithEmail(email, password, cleanDisplayName);
        if (result.requiresEmailConfirmation || !result.user) {
          setPendingConfirmationEmail(result.email || email.trim().toLowerCase());
          setSuccessMsg(
            `Account created! Verify the link sent to ${result.email || email.trim().toLowerCase()}, then sign in.`
          );
          return;
        }

        if (rememberLoginInfo) {
          saveRememberedLoginProfile({
            email: result.user.email || email,
            name: result.user.name,
            avatarUrl: result.user.avatarUrl,
            userId: result.user.id,
            legalAcceptedVersion: LEGAL_DOC_VERSION,
            legalAcceptedAt: new Date().toISOString(),
            marketingConsent: marketingOptIn,
          });
        }
        setSuccessMsg(`Welcome to JottingLabs, ${result.user.name || result.user.email}!`);
        trackAnalyticsEvent('auth_signup_success', { tierHint: selectedTierHint || 'free' });
        window.setTimeout(() => {
          onLoginSuccess(result.user!);
        }, 200);
        return;
      }

      const data = await signInWithEmail(email, password);
      if (data.user) {
        if (rememberLoginInfo) {
          saveRememberedLoginProfile({
            email: data.user.email || email,
            name: data.user.name,
            avatarUrl: data.user.avatarUrl,
            userId: data.user.id,
            legalAcceptedVersion: LEGAL_DOC_VERSION,
            legalAcceptedAt: rememberedProfile?.legalAcceptedAt || new Date().toISOString(),
            marketingConsent: marketingOptIn,
          });
        } else {
          clearRememberedLoginProfile();
        }
        setSuccessMsg(`Welcome back, ${data.user.name || data.user.email}.`);
        trackAnalyticsEvent('auth_login_success');
        window.setTimeout(() => {
          onLoginSuccess(data.user);
        }, 200);
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Authentication error occurred.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <MotionConfig reducedMotion="user">
    <div className="min-h-screen lg:h-screen bg-[#f8f9fc] dark:bg-[#06070a] text-slate-900 dark:text-neutral-100 flex flex-col lg:flex-row font-sans relative overflow-x-hidden lg:overflow-hidden transition-colors duration-200">
      {/* Subtle Ambient Accent */}
      <div className="fixed inset-0 pointer-events-none z-0 overflow-hidden" aria-hidden="true">
        <div
          className="absolute -top-48 -left-40 w-[540px] h-[540px] rounded-full opacity-50 dark:opacity-35"
          style={{
            background: isLight
              ? 'radial-gradient(circle, rgba(99, 102, 241, 0.08) 0%, transparent 70%)'
              : 'radial-gradient(circle, rgba(99, 102, 241, 0.14) 0%, transparent 70%)',
            filter: 'blur(90px)',
          }}
        />
      </div>

      {/* LEFT PANEL: Elevated Minimalist Auth Studio */}
      <div className="w-full lg:w-[46%] xl:w-[44%] min-h-0 flex flex-col justify-between p-5 sm:p-7 lg:px-10 lg:py-6 relative z-10 lg:h-full overflow-y-auto custom-scrollbar bg-white dark:bg-[#06070a] border-b lg:border-b-0 lg:border-r border-slate-200/80 dark:border-white/[0.07]">
        {/* Top Brand Row */}
        <header className="flex items-center justify-between gap-3 shrink-0">
          <button
            type="button"
            onClick={onBackToLanding}
            disabled={!onBackToLanding}
            className={`inline-flex items-center focus:outline-none ${
              onBackToLanding ? 'cursor-pointer hover:opacity-85 transition-opacity' : 'cursor-default'
            }`}
            aria-label="JottingLabs home"
          >
            <AppLogo variant="wordmark" size="md" />
          </button>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={(e) => toggleTheme(e)}
              aria-label={isLight ? 'Switch to Dark Mode' : 'Switch to Light Mode'}
              title={isLight ? 'Switch to Dark Mode' : 'Switch to Light Mode'}
              className="p-2 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50 dark:bg-white/[0.04] hover:bg-slate-100 dark:hover:bg-white/[0.08] text-slate-700 dark:text-neutral-300 transition-all active:scale-90 cursor-pointer shrink-0"
            >
              {isLight ? (
                <Moon key="login-moon" className="w-3.5 h-3.5 text-indigo-600 theme-icon-pop" />
              ) : (
                <Sun key="login-sun" className="w-3.5 h-3.5 text-amber-400 theme-icon-pop" />
              )}
            </button>
            {onBackToLanding && (
              <button
                type="button"
                onClick={onBackToLanding}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-slate-600 dark:text-neutral-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/[0.06] transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>{backLabel}</span>
              </button>
            )}
          </div>
        </header>

        {/* Centered Auth Stack */}
        <div className="my-auto py-5 w-full max-w-[390px] mx-auto space-y-4">
          {/* Heading + Account Value Prop */}
          <div className="space-y-2">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-indigo-600 dark:text-indigo-400">
              <Sparkles className="w-3.5 h-3.5" />
              <span>Personal Profile &amp; Living Workspace</span>
            </div>

            <h1
              className="text-2xl sm:text-[28px] font-bold tracking-tight leading-[1.15] text-slate-900 dark:text-white"
              style={{ textWrap: 'balance' }}
            >
              {mode === 'login'
                ? 'Sign in to JottingLabs'
                : mode === 'signup'
                ? 'Claim your Jottings profile'
                : 'Reset your password'}
            </h1>
            <p className="text-xs sm:text-[13px] text-slate-600 dark:text-neutral-400 leading-relaxed">
              {mode === 'login'
                ? 'Sign in to access your private workspace, personal @profile, and live Pro publishing.'
                : mode === 'signup'
                ? 'Create your account to unlock your workspace and personal @profile. Upgrade to Pro anytime to post workspaces or jottings live.'
                : 'Enter your email address and we will send you a secure reset link.'}
            </p>

            {selectedTierHint && (
              <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-white/[0.05] border border-slate-200 dark:border-white/[0.08] text-xs text-slate-700 dark:text-neutral-300">
                <Crown className="w-3.5 h-3.5 text-indigo-500" />
                <span>
                  Selected plan:{' '}
                  <strong className="font-semibold text-slate-900 dark:text-white">
                    {selectedTierHint === 'team'
                      ? 'Team'
                      : selectedTierHint === 'pro'
                      ? 'Pro (Live Workspaces + Jottings)'
                      : 'Free (Personal Profile + Workspace)'}
                  </strong>
                </span>
              </div>
            )}
          </div>

          {reason === 'reading_mode' && (
            <div className="p-3 rounded-xl bg-indigo-50/70 dark:bg-white/[0.04] border border-indigo-200/80 dark:border-white/10 flex items-start gap-2.5 text-xs text-slate-700 dark:text-neutral-200">
              <BookOpen className="w-4 h-4 text-indigo-600 dark:text-indigo-300 shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <div className="font-semibold text-slate-900 dark:text-white">
                  {sharedDocumentTitle
                    ? `Sign in to remix "${sharedDocumentTitle}"`
                    : 'Sign in or create an account to continue'}
                </div>
                <div className="text-slate-600 dark:text-neutral-400 text-[11px] leading-relaxed">
                  Your remixed copy is saved inside your personal workspace without changing the original.
                </div>
              </div>
            </div>
          )}

          {/* Segmented Mode Switch (Sign In / Create Account) */}
          {mode !== 'reset' && (
            <div className="grid grid-cols-2 p-1 rounded-xl bg-slate-100 dark:bg-white/[0.05] border border-slate-200/80 dark:border-white/[0.08] text-xs">
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setErrorMsg(null);
                  setSuccessMsg(null);
                  setPendingConfirmationEmail(null);
                }}
                className={`relative min-h-[36px] rounded-lg font-semibold transition-colors cursor-pointer flex items-center justify-center gap-1.5 ${
                  mode === 'login'
                    ? 'text-slate-950'
                    : 'text-slate-600 dark:text-neutral-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {mode === 'login' && (
                  <motion.span
                    layoutId="login-auth-mode-pill"
                    transition={{ type: 'spring', stiffness: 450, damping: 34 }}
                    className="absolute inset-0 rounded-lg bg-white shadow-sm"
                  />
                )}
                <LogIn className="w-3.5 h-3.5 relative z-10" />
                <span className="relative z-10">Sign In</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('signup');
                  setErrorMsg(null);
                  setSuccessMsg(null);
                  setPendingConfirmationEmail(null);
                }}
                className={`relative min-h-[36px] rounded-lg font-semibold transition-colors cursor-pointer flex items-center justify-center gap-1.5 ${
                  mode === 'signup'
                    ? 'text-slate-950'
                    : 'text-slate-600 dark:text-neutral-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {mode === 'signup' && (
                  <motion.span
                    layoutId="login-auth-mode-pill"
                    transition={{ type: 'spring', stiffness: 450, damping: 34 }}
                    className="absolute inset-0 rounded-lg bg-white shadow-sm"
                  />
                )}
                <UserPlus className="w-3.5 h-3.5 relative z-10" />
                <span className="relative z-10">Create Account</span>
              </button>
            </div>
          )}

          {/* Remembered Profile Quick-Fill */}
          {rememberedProfile && mode === 'login' && (
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#11131a] border border-slate-200 dark:border-white/10 flex items-center justify-between gap-2.5">
              <div className="flex items-center gap-2.5 min-w-0">
                {rememberedProfile.avatarUrl ? (
                  <img
                    src={rememberedProfile.avatarUrl}
                    alt={rememberedProfile.name || rememberedProfile.email}
                    referrerPolicy="no-referrer"
                    className="w-8 h-8 rounded-full object-cover border border-slate-200 dark:border-white/20 shrink-0"
                  />
                ) : (
                  <div className="w-8 h-8 rounded-full bg-indigo-600 text-white text-xs font-bold flex items-center justify-center shrink-0">
                    {(rememberedProfile.name || rememberedProfile.email).slice(0, 2).toUpperCase()}
                  </div>
                )}
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                    {rememberedProfile.name || rememberedProfile.email}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-neutral-400 truncate">
                    {rememberedProfile.email}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setEmail(rememberedProfile.email);
                    window.setTimeout(() => passwordInputRef.current?.focus(), 60);
                  }}
                  className="px-2.5 py-1 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-neutral-950 hover:opacity-90 text-[11px] font-semibold cursor-pointer"
                >
                  Use
                </button>
                <button
                  type="button"
                  onClick={() => {
                    clearRememberedLoginProfile();
                    setRememberedProfile(null);
                    setEmail('');
                  }}
                  className="px-2 py-1 rounded-lg border border-slate-200 dark:border-white/10 text-slate-500 dark:text-neutral-400 hover:text-slate-900 dark:hover:text-white text-[11px] cursor-pointer"
                >
                  Forget
                </button>
              </div>
            </div>
          )}

          {/* Google OAuth Button */}
          {mode !== 'reset' && (
            <>
              <button
                type="button"
                onClick={handleGoogleAuth}
                disabled={loading}
                className="w-full min-h-[44px] px-4 bg-white dark:bg-white hover:bg-slate-50 dark:hover:bg-neutral-100 border border-slate-300 dark:border-transparent text-slate-900 font-semibold text-sm rounded-xl flex items-center justify-center gap-2.5 transition-all cursor-pointer shadow-sm disabled:opacity-60"
              >
                <svg className="w-[18px] h-[18px] shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z" />
                  <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24z" />
                  <path fill="#FBBC05" d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14z" />
                  <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96z" />
                </svg>
                <span>{googlePopupActive ? 'Waiting for Google Sign-In popup…' : mode === 'signup' ? 'Sign up with Google' : 'Continue with Google'}</span>
              </button>

              <div className="relative flex items-center py-0.5">
                <div className="flex-1 border-t border-slate-200 dark:border-white/[0.1]" />
                <span className="px-3 text-[11px] font-medium text-slate-400 dark:text-neutral-500 uppercase tracking-wider">
                  or with email
                </span>
                <div className="flex-1 border-t border-slate-200 dark:border-white/[0.1]" />
              </div>
            </>
          )}

          {/* Email Confirmation Callout */}
          {pendingConfirmationEmail && (
            <div className="p-3.5 rounded-xl bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-500/40 space-y-2 text-xs">
              <div className="font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                <Mail className="w-4 h-4 text-indigo-600 dark:text-indigo-300" />
                <span>Confirm your email address</span>
              </div>
              <p className="text-slate-600 dark:text-neutral-300 leading-relaxed">
                Verification link sent to <strong className="text-slate-900 dark:text-white">{pendingConfirmationEmail}</strong>. Confirm your inbox, then sign in.
              </p>
              <button
                type="button"
                disabled={loading}
                onClick={handleResendConfirmation}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-semibold cursor-pointer disabled:opacity-60"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Resend verification email</span>
              </button>
            </div>
          )}

          {/* Direct Email / Password / Profile Form */}
          <form onSubmit={handleSubmit} noValidate className="space-y-3">
            <AnimatePresence initial={false}>
              {mode === 'signup' && (
                <motion.div
                  key="signup-identity-fields"
                  initial={{ opacity: 0, y: -8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                  className="grid grid-cols-1 sm:grid-cols-2 gap-3"
                >
                  <div>
                    <label htmlFor="auth-fullname" className="block text-xs font-medium text-slate-700 dark:text-neutral-300 mb-1">
                      Display name
                    </label>
                    <div className="relative">
                      <User className="w-4 h-4 text-slate-400 dark:text-neutral-500 absolute left-3 top-2.5" />
                      <input
                        id="auth-fullname"
                        type="text"
                        value={fullName}
                        onChange={(e) => {
                          setFullName(e.target.value);
                          if (fieldErrors.fullName) setFieldErrors((p) => ({ ...p, fullName: undefined }));
                        }}
                        placeholder="Alex Chen"
                        required
                        aria-invalid={Boolean(fieldErrors.fullName)}
                        aria-describedby={fieldErrors.fullName ? 'auth-fullname-err' : undefined}
                        maxLength={80}
                        className={`w-full min-h-[40px] bg-slate-50 dark:bg-white/[0.04] border rounded-xl pl-9 pr-3 py-2 text-sm text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-neutral-500 focus:outline-none transition-colors ${
                          fieldErrors.fullName
                            ? 'border-rose-500 focus:border-rose-500'
                            : 'border-slate-300 dark:border-white/[0.12] focus:border-indigo-500 dark:focus:border-indigo-400'
                        }`}
                      />
                    </div>
                    {fieldErrors.fullName && (
                      <p id="auth-fullname-err" role="alert" className="text-[11px] text-rose-600 dark:text-rose-400 mt-1">
                        {fieldErrors.fullName}
                      </p>
                    )}
                  </div>
                  <div>
                    <label htmlFor="auth-handle" className="block text-xs font-medium text-slate-700 dark:text-neutral-300 mb-1">
                      Profile handle
                    </label>
                    <div className="relative">
                      <AtSign className="w-3.5 h-3.5 text-slate-400 dark:text-neutral-500 absolute left-3 top-3" />
                      <input
                        id="auth-handle"
                        type="text"
                        value={handle}
                        onChange={(e) => {
                          setHandleEditedManually(true);
                          setHandle(e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, ''));
                        }}
                        placeholder="alex-chen"
                        maxLength={30}
                        className="w-full min-h-[40px] bg-slate-50 dark:bg-white/[0.04] border border-slate-300 dark:border-white/[0.12] rounded-xl pl-8 pr-3 py-2 text-sm text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-neutral-500 focus:outline-none focus:border-indigo-500 dark:focus:border-indigo-400 transition-colors"
                      />
                    </div>
                    {handle.length >= 3 && !handleStatus.checking && handleStatus.available === true && (
                      <p className="text-[10px] text-emerald-600 dark:text-emerald-400 mt-0.5">
                        @{handle} is available
                      </p>
                    )}
                    {handle.length >= 3 && !handleStatus.checking && handleStatus.available === false && (
                      <p className="text-[10px] text-rose-600 dark:text-rose-400 mt-0.5">
                        {handleStatus.reason || 'Unavailable'}
                      </p>
                    )}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            <div>
              <label htmlFor="auth-email" className="block text-xs font-medium text-slate-700 dark:text-neutral-300 mb-1">
                Email address
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 dark:text-neutral-500 absolute left-3.5 top-3" />
                <input
                  id="auth-email"
                  type="email"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    if (fieldErrors.email) setFieldErrors((p) => ({ ...p, email: undefined }));
                  }}
                  placeholder="you@domain.com"
                  required
                  aria-invalid={Boolean(fieldErrors.email)}
                  aria-describedby={fieldErrors.email ? 'auth-email-err' : undefined}
                  className={`w-full min-h-[42px] bg-slate-50 dark:bg-white/[0.04] border rounded-xl pl-10 pr-4 py-2 text-sm text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-neutral-500 focus:outline-none transition-colors ${
                    fieldErrors.email
                      ? 'border-rose-500 focus:border-rose-500'
                      : 'border-slate-300 dark:border-white/[0.12] focus:border-indigo-500 dark:focus:border-indigo-400'
                  }`}
                />
              </div>
              {fieldErrors.email && (
                <p id="auth-email-err" role="alert" className="text-[11px] text-rose-600 dark:text-rose-400 mt-1">
                  {fieldErrors.email}
                </p>
              )}
            </div>

            {mode !== 'reset' && (
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label htmlFor="auth-password" className="block text-xs font-medium text-slate-700 dark:text-neutral-300">
                    Password
                  </label>
                  {mode === 'login' && (
                    <button
                      type="button"
                      onClick={() => {
                        setMode('reset');
                        setErrorMsg(null);
                        setSuccessMsg(null);
                      }}
                      className="text-xs text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                    >
                      Forgot password?
                    </button>
                  )}
                </div>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 dark:text-neutral-500 absolute left-3.5 top-3" />
                  <input
                    ref={passwordInputRef}
                    id="auth-password"
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      if (fieldErrors.password) setFieldErrors((p) => ({ ...p, password: undefined }));
                    }}
                    placeholder={mode === 'signup' ? 'Min. 6 characters' : '••••••••'}
                    required
                    aria-invalid={Boolean(fieldErrors.password)}
                    aria-describedby={fieldErrors.password ? 'auth-password-err' : undefined}
                    className={`w-full min-h-[42px] bg-slate-50 dark:bg-white/[0.04] border rounded-xl pl-10 pr-10 py-2 text-sm text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-neutral-500 focus:outline-none transition-colors ${
                      fieldErrors.password
                        ? 'border-rose-500 focus:border-rose-500'
                        : 'border-slate-300 dark:border-white/[0.12] focus:border-indigo-500 dark:focus:border-indigo-400'
                    }`}
                  />
                  <button
                    type="button"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3 top-2.5 p-1 text-slate-400 hover:text-slate-700 dark:hover:text-neutral-200 cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                {fieldErrors.password && (
                  <p id="auth-password-err" role="alert" className="text-[11px] text-rose-600 dark:text-rose-400 mt-1">
                    {fieldErrors.password}
                  </p>
                )}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full min-h-[44px] py-2.5 px-4 bg-indigo-600 hover:bg-indigo-500 text-white font-semibold text-sm rounded-xl flex items-center justify-center gap-2 transition-all cursor-pointer shadow-sm disabled:opacity-60"
            >
              {loading ? (
                <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
              ) : mode === 'login' ? (
                <LogIn className="w-4 h-4" />
              ) : mode === 'signup' ? (
                <UserPlus className="w-4 h-4" />
              ) : (
                <Mail className="w-4 h-4" />
              )}
              <span>
                {loading
                  ? mode === 'login'
                    ? 'Signing in...'
                    : mode === 'signup'
                    ? 'Creating profile...'
                    : 'Sending reset link...'
                  : mode === 'login'
                  ? 'Sign In to Workspace'
                  : mode === 'signup'
                  ? 'Create Free Account & Profile'
                  : 'Send Reset Link'}
              </span>
            </button>

            <p className="text-[11px] text-slate-500 dark:text-neutral-400 leading-relaxed">
              We only use your email to operate and secure your workspace—never sold or shared with advertisers.{' '}
              <button
                type="button"
                onClick={() => setLegalPortalDocId('privacy-policy')}
                className="text-indigo-600 dark:text-indigo-400 underline underline-offset-2 hover:opacity-80 cursor-pointer"
              >
                Privacy Policy
              </button>
            </p>

            {mode === 'reset' && (
              <div className="text-center pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setMode('login');
                    setErrorMsg(null);
                    setSuccessMsg(null);
                  }}
                  className="text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                >
                  ← Back to Sign In
                </button>
              </div>
            )}
          </form>

          {/* Remember & Legal Consent */}
          <div className="space-y-2 pt-1">
            <label className="flex items-start gap-2.5 text-xs text-slate-600 dark:text-neutral-300 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={rememberLoginInfo}
                onChange={(e) => setRememberLoginInfo(e.target.checked)}
                className="mt-0.5 h-3.5 w-3.5 rounded border-slate-300 dark:border-white/25 accent-indigo-600 cursor-pointer shrink-0"
              />
              <span>Remember my login on this device</span>
            </label>

            <label className="flex items-start gap-2.5 text-xs text-slate-500 dark:text-neutral-400 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={agreedToTerms}
                onChange={(e) => {
                  setAgreedToTerms(e.target.checked);
                  if (e.target.checked) setErrorMsg(null);
                }}
                className="mt-0.5 h-3.5 w-3.5 rounded border-slate-300 dark:border-white/25 accent-indigo-600 cursor-pointer shrink-0"
              />
              <span className="leading-relaxed">
                I accept the UNISON{' '}
                <button
                  type="button"
                  onClick={(e) => {
                    e.preventDefault();
                    setLegalPortalDocId('terms-conditions');
                  }}
                  className="text-slate-800 dark:text-neutral-200 underline underline-offset-2 hover:text-indigo-600 dark:hover:text-white cursor-pointer"
                >
                  Terms &amp; Conditions
                </button>{' '}
                and{' '}
                <button
                  type="button"
                  onClick={(e) => {
                    e.preventDefault();
                    setLegalPortalDocId('privacy-policy');
                  }}
                  className="text-slate-800 dark:text-neutral-200 underline underline-offset-2 hover:text-indigo-600 dark:hover:text-white cursor-pointer"
                >
                  Privacy Policy
                </button>
                .
                {emailHasSavedAgreement && rememberedProfile?.legalAcceptedAt && (
                  <span className="block text-[11px] text-emerald-600 dark:text-emerald-400 mt-0.5">
                    Verified v{LEGAL_DOC_VERSION} on {new Date(rememberedProfile.legalAcceptedAt).toLocaleDateString()}.
                  </span>
                )}
              </span>
            </label>
          </div>

          {successMsg && (
            <div className="p-3 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-500/40 rounded-xl flex items-center gap-2 text-xs text-emerald-800 dark:text-emerald-200">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span>{successMsg}</span>
            </div>
          )}

          {errorMsg && (() => {
            const isOAuthRedirectErr = /redirect|oauth|google|localhost|refused/i.test(errorMsg);
            const diag = isOAuthRedirectErr ? getGoogleOAuthDiagnosticUrls() : null;
            return (
              <div className="p-3 bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-500/40 rounded-xl space-y-2.5 text-xs text-rose-800 dark:text-rose-200">
                <div className="flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                  <span className="leading-relaxed">{errorMsg}</span>
                </div>
                {diag && (
                  <div className="pt-2 border-t border-rose-200 dark:border-rose-500/25 space-y-2.5 text-[11px]">
                    {/* Permanent Fix in Supabase Dashboard */}
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold">Permanent fix in Supabase URL Configuration:</span>
                        {diag.supabaseUrlConfigLink && (
                          <a
                            href={diag.supabaseUrlConfigLink}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-[10px] font-semibold underline underline-offset-2 text-indigo-700 dark:text-indigo-300 shrink-0"
                          >
                            <span>Open Supabase</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        )}
                      </div>

                      <div className="space-y-1">
                        <div className="font-medium opacity-80">1. Add to Redirect URLs (recommended wildcard):</div>
                        <div className="flex items-center gap-1.5 bg-white dark:bg-black/45 border border-rose-200 dark:border-rose-400/20 rounded-lg px-2 py-1.5">
                          <code className="flex-1 truncate font-mono text-[10px] text-slate-800 dark:text-neutral-200">
                            {diag.wildcardRedirectUrl}
                          </code>
                          <button
                            type="button"
                            onClick={() => handleCopyUri('wildcard', diag.wildcardRedirectUrl)}
                            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-100 dark:bg-white/10 text-slate-700 dark:text-neutral-200 text-[10px] cursor-pointer shrink-0"
                          >
                            {copiedUriKey === 'wildcard' ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                            <span>{copiedUriKey === 'wildcard' ? 'Copied' : 'Copy'}</span>
                          </button>
                        </div>
                      </div>

                      <div className="space-y-1">
                        <div className="font-medium opacity-80">2. Or exact callback URL:</div>
                        <div className="flex items-center gap-1.5 bg-white dark:bg-black/45 border border-rose-200 dark:border-rose-400/20 rounded-lg px-2 py-1.5">
                          <code className="flex-1 truncate font-mono text-[10px] text-slate-800 dark:text-neutral-200">
                            {diag.appCallbackUrl}
                          </code>
                          <button
                            type="button"
                            onClick={() => handleCopyUri('supabase', diag.appCallbackUrl)}
                            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-100 dark:bg-white/10 text-slate-700 dark:text-neutral-200 text-[10px] cursor-pointer shrink-0"
                          >
                            {copiedUriKey === 'supabase' ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                            <span>{copiedUriKey === 'supabase' ? 'Copied' : 'Copy'}</span>
                          </button>
                        </div>
                      </div>

                      {diag.appOrigin && (
                        <div className="space-y-1">
                          <div className="font-medium opacity-80">3. Update Site URL (replace http://localhost:3000):</div>
                          <div className="flex items-center gap-1.5 bg-white dark:bg-black/45 border border-rose-200 dark:border-rose-400/20 rounded-lg px-2 py-1.5">
                            <code className="flex-1 truncate font-mono text-[10px] text-slate-800 dark:text-neutral-200">
                              {diag.appOrigin}
                            </code>
                            <button
                              type="button"
                              onClick={() => handleCopyUri('siteUrl', diag.appOrigin)}
                              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-100 dark:bg-white/10 text-slate-700 dark:text-neutral-200 text-[10px] cursor-pointer shrink-0"
                            >
                              {copiedUriKey === 'siteUrl' ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                              <span>{copiedUriKey === 'siteUrl' ? 'Copied' : 'Copy'}</span>
                            </button>
                          </div>
                        </div>
                      )}

                      {diag.supabaseCallbackUrl && (
                        <div className="space-y-1">
                          <div className="font-medium opacity-80">Google Cloud Authorized redirect URI:</div>
                          <div className="flex items-center gap-1.5 bg-white dark:bg-black/45 border border-rose-200 dark:border-rose-400/20 rounded-lg px-2 py-1.5">
                            <code className="flex-1 truncate font-mono text-[10px] text-slate-800 dark:text-neutral-200">
                              {diag.supabaseCallbackUrl}
                            </code>
                            <button
                              type="button"
                              onClick={() => handleCopyUri('google', diag.supabaseCallbackUrl!)}
                              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-100 dark:bg-white/10 text-slate-700 dark:text-neutral-200 text-[10px] cursor-pointer shrink-0"
                            >
                              {copiedUriKey === 'google' ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                              <span>{copiedUriKey === 'google' ? 'Copied' : 'Copy'}</span>
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })()}
        </div>

        {/* Footer */}
        <footer className="max-w-[390px] mx-auto w-full pt-3 flex flex-wrap items-center justify-between gap-2 shrink-0 text-[11px] text-slate-500 dark:text-neutral-400">
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
            <span>Protected by JottingLabs Auth</span>
          </span>
          <div className="flex items-center gap-3">
            {LIVE_PUBLISHING_ENABLED && onExploreLive && (
              <button
                type="button"
                onClick={onExploreLive}
                className="text-indigo-600 dark:text-indigo-400 font-medium hover:underline cursor-pointer"
              >
                Explore Live →
              </button>
            )}
            <button
              type="button"
              onClick={() => setLegalPortalDocId('gdpr-compliance')}
              className="hover:text-slate-900 dark:hover:text-white underline underline-offset-2 cursor-pointer"
            >
              Legal Portal
            </button>
          </div>
        </footer>
      </div>

      {/* RIGHT PANEL: Full-Bleed Animated ASCII Black Hole Simulation */}
      <div className="w-full lg:w-[54%] xl:w-[56%] p-0 flex lg:h-full bg-black overflow-hidden">
        <LoginShowcasePanel isLight={isLight} onExploreLive={LIVE_PUBLISHING_ENABLED ? onExploreLive : undefined} />
      </div>

      {/* Full UNISON 15-Document Legal & Compliance Portal */}
      {legalPortalDocId && (
        <LegalDocumentationPortal
          initialDocId={legalPortalDocId}
          onClose={() => setLegalPortalDocId(null)}
        />
      )}
    </div>
    </MotionConfig>
  );
};
