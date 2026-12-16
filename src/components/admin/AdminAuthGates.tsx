import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  KeyRound,
  Lock,
  Moon,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Sun,
} from 'lucide-react';
import { useAppTheme } from '../../context/ThemeContext';
import { ensureSupabaseInitialized, signInWithGoogleSupabase, supabase } from '../../lib/supabase';
import { AppLogo } from '../AppLogo';
import { adminApi } from './adminApiClient';

const GateHeaderBar: React.FC<{ onReturnToApp: () => void }> = ({ onReturnToApp }) => {
  const { isLight, toggleTheme } = useAppTheme();

  return (
    <div className="w-full max-w-md flex items-center justify-between mb-5">
      <button
        type="button"
        onClick={onReturnToApp}
        className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#0d1018] text-xs font-medium text-slate-600 dark:text-neutral-300 hover:text-slate-900 dark:hover:text-white hover:border-slate-300 dark:hover:border-white/20 transition-colors cursor-pointer"
      >
        <ArrowLeft className="w-3.5 h-3.5" />
        <span>App</span>
      </button>

      <AppLogo variant="wordmark" size="sm" />

      <button
        type="button"
        onClick={(e) => toggleTheme(e)}
        title={isLight ? 'Switch to Dark Mode' : 'Switch to Light Mode'}
        aria-label={isLight ? 'Switch to Dark Mode' : 'Switch to Light Mode'}
        className="h-8 w-8 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#0d1018] text-slate-600 dark:text-neutral-300 hover:text-slate-900 dark:hover:text-white hover:border-slate-300 dark:hover:border-white/20 flex items-center justify-center transition-colors cursor-pointer"
      >
        {isLight ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5" />}
      </button>
    </div>
  );
};

const GateDirectionStepper: React.FC<{ activeStep: 'A' | 'B' | 'C' }> = ({ activeStep }) => {
  const steps: Array<{ letter: 'A' | 'B' | 'C'; label: string }> = [
    { letter: 'A', label: 'Account' },
    { letter: 'B', label: 'Operator PIN' },
    { letter: 'C', label: 'Control Plane' },
  ];
  const order: Record<'A' | 'B' | 'C', number> = { A: 0, B: 1, C: 2 };
  const activeIdx = order[activeStep];

  return (
    <div className="mb-5 px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#090b10] border border-slate-200/80 dark:border-white/[0.08] flex items-center justify-between gap-1 text-[11px]">
      {steps.map((step, idx) => {
        const isDone = idx < activeIdx;
        const isCurrent = idx === activeIdx;
        return (
          <React.Fragment key={step.letter}>
            <div className="flex items-center gap-1.5 min-w-0">
              <span
                className={`inline-flex items-center justify-center w-5 h-5 rounded-md font-mono text-[10px] font-bold shrink-0 border ${
                  isDone
                    ? 'bg-emerald-600 border-emerald-600 text-white'
                    : isCurrent
                    ? 'bg-indigo-600 border-indigo-600 text-white'
                    : 'bg-white dark:bg-white/[0.04] border-slate-200 dark:border-white/[0.1] text-slate-400 dark:text-neutral-500'
                }`}
              >
                {isDone ? <Check className="w-3 h-3" /> : step.letter}
              </span>
              <span
                className={`truncate font-medium ${
                  isCurrent
                    ? 'text-slate-900 dark:text-white'
                    : isDone
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-slate-400 dark:text-neutral-500'
                }`}
              >
                {step.label}
              </span>
            </div>
            {idx < steps.length - 1 && (
              <ArrowRight
                className={`w-3 h-3 shrink-0 ${
                  idx < activeIdx
                    ? 'text-emerald-500'
                    : 'text-slate-300 dark:text-neutral-600'
                }`}
              />
            )}
          </React.Fragment>
        );
      })}
    </div>
  );
};

interface AdminSignInGateProps {
  detectedHost: string;
  onSignedIn: () => void;
  onReturnToApp: () => void;
}

export const AdminSignInGate: React.FC<AdminSignInGateProps> = ({
  detectedHost,
  onSignedIn,
  onReturnToApp,
}) => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handlePasswordSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    await ensureSupabaseInitialized();
    const sb = supabase;
    if (!sb) {
      setError('Supabase client is not configured in this environment.');
      return;
    }
    setLoading(true);
    try {
      const { error: authErr } = await sb.auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      if (authErr) {
        setError(authErr.message);
      } else {
        onSignedIn();
      }
    } catch (err: any) {
      setError(err?.message || 'Sign-in failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setError(null);
    setLoading(true);
    try {
      const authUser = await signInWithGoogleSupabase();
      if (authUser) {
        onSignedIn();
      }
    } catch (err: any) {
      setError(err?.message || 'Google sign-in failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#f8f9fc] dark:bg-[#06070a] text-slate-900 dark:text-neutral-100 flex flex-col items-center justify-center p-6 transition-colors">
      <GateHeaderBar onReturnToApp={onReturnToApp} />

      <div className="w-full max-w-md border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#0d1018] rounded-2xl p-7 shadow-[0_8px_30px_rgba(15,23,42,0.06)] dark:shadow-none">
        <div className="flex items-center justify-between mb-5 pb-4 border-b border-slate-200 dark:border-white/[0.08]">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-indigo-50 dark:bg-indigo-500/15 border border-indigo-200 dark:border-indigo-500/35 flex items-center justify-center shrink-0">
              <Shield className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
            </div>
            <div className="min-w-0">
              <h1 className="text-sm font-bold tracking-tight text-slate-900 dark:text-white truncate">
                Admin Operations Console
              </h1>
              <p className="text-[11px] font-mono text-slate-500 dark:text-neutral-400 truncate">
                {detectedHost}
              </p>
            </div>
          </div>
          <span className="text-[10px] font-mono font-semibold uppercase tracking-wider text-slate-500 dark:text-neutral-400 shrink-0">
            Restricted
          </span>
        </div>

        <GateDirectionStepper activeStep="A" />

        <p className="text-xs text-slate-600 dark:text-neutral-400 mb-5 leading-relaxed">
          Sign in with an allowlisted administrator account to verify identity before unlocking
          operator controls.
        </p>

        {error && (
          <div className="mb-4 px-3 py-2.5 rounded-xl border border-red-200 dark:border-red-500/35 bg-red-50 dark:bg-red-950/30 text-xs text-red-700 dark:text-red-300 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-red-500 dark:text-red-400" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handlePasswordSignIn} className="space-y-3.5">
          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-neutral-400 mb-1.5">
              Admin Email
            </label>
            <input
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="operator@yourdomain.com"
              className="w-full h-10 px-3 rounded-xl bg-slate-50 dark:bg-[#090b10] border border-slate-200 dark:border-white/[0.1] text-sm text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-neutral-600 focus:outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/15"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-neutral-400 mb-1.5">
              Password
            </label>
            <input
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••••••"
              className="w-full h-10 px-3 rounded-xl bg-slate-50 dark:bg-[#090b10] border border-slate-200 dark:border-white/[0.1] text-sm text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-neutral-600 focus:outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/15"
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="w-full h-10 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-xs font-semibold text-white inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
          >
            <span>{loading ? 'Verifying credentials...' : 'Sign In & Continue to PIN'}</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </form>

        <div className="my-4 flex items-center gap-3">
          <div className="h-px flex-1 bg-slate-200 dark:bg-white/[0.08]" />
          <span className="text-[11px] font-mono text-slate-400 dark:text-neutral-500 uppercase">
            or
          </span>
          <div className="h-px flex-1 bg-slate-200 dark:bg-white/[0.08]" />
        </div>

        <button
          type="button"
          disabled={loading}
          onClick={handleGoogleSignIn}
          className="w-full h-10 rounded-xl border border-slate-200 dark:border-white/[0.12] hover:border-slate-300 dark:hover:border-white/25 bg-slate-50 dark:bg-[#090b10] text-xs font-semibold text-slate-700 dark:text-neutral-200 transition-colors cursor-pointer"
        >
          Continue with Google Admin Account
        </button>

        <div className="mt-6 pt-4 border-t border-slate-200 dark:border-white/[0.08] flex items-center justify-between text-[11px]">
          <button
            type="button"
            onClick={onReturnToApp}
            className="inline-flex items-center gap-1.5 text-slate-500 dark:text-neutral-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Return to main app</span>
          </button>
          <span className="font-mono text-slate-400 dark:text-neutral-500">Step A → B</span>
        </div>
      </div>
    </div>
  );
};

interface AdminDeniedGateProps {
  email: string;
  onReturnToApp: () => void;
  onSignOut: () => void;
}

export const AdminDeniedGate: React.FC<AdminDeniedGateProps> = ({
  email,
  onReturnToApp,
  onSignOut,
}) => (
  <div className="min-h-screen bg-[#f8f9fc] dark:bg-[#06070a] text-slate-900 dark:text-neutral-100 flex flex-col items-center justify-center p-6 transition-colors">
    <GateHeaderBar onReturnToApp={onReturnToApp} />

    <div className="w-full max-w-md border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#0d1018] rounded-2xl p-7 shadow-[0_8px_30px_rgba(15,23,42,0.06)] dark:shadow-none">
      <div className="flex items-center gap-3 mb-4">
        <div className="w-10 h-10 rounded-xl bg-red-50 dark:bg-red-500/15 border border-red-200 dark:border-red-500/35 flex items-center justify-center shrink-0">
          <ShieldAlert className="w-5 h-5 text-red-600 dark:text-red-400" />
        </div>
        <div>
          <h1 className="text-sm font-bold text-slate-900 dark:text-white">
            Restricted Operations Portal
          </h1>
          <p className="text-xs text-slate-500 dark:text-neutral-400">
            Administrator allowlist verification failed
          </p>
        </div>
      </div>

      <p className="text-xs text-slate-600 dark:text-neutral-300 leading-relaxed mb-5">
        Signed in as{' '}
        <span className="font-mono font-semibold text-slate-900 dark:text-white">{email}</span>,
        which does not have operator privileges for this control plane.
      </p>

      <div className="flex items-center gap-2.5">
        <button
          type="button"
          onClick={onReturnToApp}
          className="flex-1 h-10 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-xs font-semibold text-white inline-flex items-center justify-center gap-1.5 cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to Workspace</span>
        </button>
        <button
          type="button"
          onClick={onSignOut}
          className="h-10 px-4 rounded-xl border border-slate-200 dark:border-white/[0.12] hover:border-slate-300 dark:hover:border-white/25 bg-slate-50 dark:bg-[#090b10] text-xs font-semibold text-slate-700 dark:text-neutral-200 cursor-pointer"
        >
          Switch Account
        </button>
      </div>
    </div>
  </div>
);

interface AdminStepUpPinGateProps {
  email: string;
  pinStatus: 'env_configured' | 'claimed' | 'unclaimed';
  detectedHost: string;
  onUnlocked: (elevationToken: string, expiresAt: string) => void;
  onReturnToApp: () => void;
}

export const AdminStepUpPinGate: React.FC<AdminStepUpPinGateProps> = ({
  email,
  pinStatus,
  detectedHost,
  onUnlocked,
  onReturnToApp,
}) => {
  const isClaimMode = pinStatus === 'unclaimed';
  const [pin, setPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const trimmed = pin.trim();
    if (isClaimMode) {
      if (!/^\d{6,10}$/.test(trimmed)) {
        setError('Step-up PIN must be 6 to 10 numeric digits.');
        return;
      }
      if (trimmed !== confirmPin.trim()) {
        setError('PIN confirmation does not match.');
        return;
      }
    } else if (!trimmed) {
      setError('Enter your operator step-up PIN.');
      return;
    }

    setLoading(true);
    try {
      const resp = isClaimMode
        ? await adminApi.claimPin(trimmed)
        : await adminApi.verifyPin(trimmed);
      onUnlocked(resp.elevationToken, resp.expiresAt);
    } catch (err: any) {
      setError(err?.message || 'PIN verification failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#f8f9fc] dark:bg-[#06070a] text-slate-900 dark:text-neutral-100 flex flex-col items-center justify-center p-6 transition-colors">
      <GateHeaderBar onReturnToApp={onReturnToApp} />

      <div className="w-full max-w-md border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#0d1018] rounded-2xl p-7 shadow-[0_8px_30px_rgba(15,23,42,0.06)] dark:shadow-none">
        <div className="flex items-center justify-between mb-5 pb-4 border-b border-slate-200 dark:border-white/[0.08]">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/35 flex items-center justify-center shrink-0">
              {isClaimMode ? (
                <KeyRound className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              ) : (
                <Lock className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
              )}
            </div>
            <div className="min-w-0">
              <h1 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                {isClaimMode ? 'First-Run Operator PIN Setup' : 'Step-Up Verification'}
              </h1>
              <p className="text-[11px] font-mono text-slate-500 dark:text-neutral-400 truncate">
                {detectedHost}
              </p>
            </div>
          </div>
          <span className="text-[11px] font-mono font-semibold text-emerald-700 dark:text-emerald-400 shrink-0">
            Step B → C
          </span>
        </div>

        <GateDirectionStepper activeStep="B" />

        <div className="mb-4 px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-[#090b10] border border-slate-200 dark:border-white/[0.08] flex items-center justify-between gap-2 text-xs">
          <span className="text-slate-500 dark:text-neutral-400 shrink-0">Verified Operator</span>
          <span className="font-mono text-slate-900 dark:text-neutral-100 flex items-center gap-1.5 truncate">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span className="truncate">{email}</span>
          </span>
        </div>

        <p className="text-xs text-slate-600 dark:text-neutral-400 leading-relaxed mb-5">
          {isClaimMode
            ? 'No server ADMIN_STEP_UP_PIN secret is configured yet. Create a 6–10 digit numeric operator PIN to hash and lock on the server. Setting ADMIN_STEP_UP_PIN in environment secrets later always takes precedence.'
            : pinStatus === 'env_configured'
            ? 'Enter the server-configured ADMIN_STEP_UP_PIN to issue a 30-minute memory-only operator elevation session.'
            : 'Enter your claimed operator step-up PIN to unlock privileged controls for 30 minutes.'}
        </p>

        {error && (
          <div className="mb-4 px-3 py-2.5 rounded-xl border border-red-200 dark:border-red-500/35 bg-red-50 dark:bg-red-950/30 text-xs text-red-700 dark:text-red-300 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-red-500 dark:text-red-400" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-neutral-400 mb-1.5">
              {isClaimMode ? 'Create 6–10 Digit Numeric PIN' : 'Operator Step-Up PIN'}
            </label>
            <input
              type="password"
              inputMode="numeric"
              autoFocus
              required
              value={pin}
              onChange={(e) => setPin(e.target.value)}
              placeholder="••••••"
              className="w-full h-11 px-3 rounded-xl bg-slate-50 dark:bg-[#090b10] border border-slate-200 dark:border-white/[0.1] text-base font-mono tracking-[0.35em] text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-neutral-600 focus:outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/15"
            />
          </div>

          {isClaimMode && (
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-neutral-400 mb-1.5">
                Confirm PIN
              </label>
              <input
                type="password"
                inputMode="numeric"
                required
                value={confirmPin}
                onChange={(e) => setConfirmPin(e.target.value)}
                placeholder="••••••"
                className="w-full h-11 px-3 rounded-xl bg-slate-50 dark:bg-[#090b10] border border-slate-200 dark:border-white/[0.1] text-base font-mono tracking-[0.35em] text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-neutral-600 focus:outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/15"
              />
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full h-10 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-xs font-semibold text-white inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
          >
            <span>
              {loading
                ? 'Validating PIN...'
                : isClaimMode
                ? 'Save Operator PIN & Unlock Console'
                : 'Unlock Admin Operations Console'}
            </span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </form>

        <div className="mt-6 pt-4 border-t border-slate-200 dark:border-white/[0.08] flex items-center justify-between text-[11px]">
          <button
            type="button"
            onClick={onReturnToApp}
            className="inline-flex items-center gap-1.5 text-slate-500 dark:text-neutral-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Return to main app</span>
          </button>
          <span className="font-mono text-slate-400 dark:text-neutral-500">Memory-only session</span>
        </div>
      </div>
    </div>
  );
};
