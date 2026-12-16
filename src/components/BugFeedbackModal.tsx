import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  Bug,
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Image as ImageIcon,
  Loader2,
  Monitor,
  RefreshCw,
  ScanSearch,
  Send,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { ensureSupabaseInitialized, getCurrentStoredUser, getSupabaseAccessToken } from '../lib/supabase';
import type { FeedbackCategory, FeedbackSeverity } from '../types/admin';
import {
  DetectedWorkspaceProblem,
  WorkspaceProblemScanResult,
  captureScreenViaDisplayMedia,
  captureViewportScreenshot,
  compressImageFileToDataUrl,
  detectWorkspaceProblems,
  getRecentClientErrors,
  installClientErrorCapture,
} from '../utils/clientDiagnostics';

export const OPEN_BUG_REPORTER_EVENT = 'jottinglabs:open-bug-reporter';

export function triggerBugFeedbackReporter(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(OPEN_BUG_REPORTER_EVENT));
  }
}

const CATEGORY_OPTIONS: Array<{ id: FeedbackCategory; label: string }> = [
  { id: 'bug', label: 'Bug / Crash' },
  { id: 'ui', label: 'UI / Layout' },
  { id: 'performance', label: 'Performance' },
  { id: 'feature', label: 'Feature Idea' },
  { id: 'other', label: 'Other' },
];

const SEVERITY_OPTIONS: Array<{ id: FeedbackSeverity; label: string; dotClass: string }> = [
  { id: 'low', label: 'Low', dotClass: 'bg-slate-400' },
  { id: 'medium', label: 'Medium', dotClass: 'bg-amber-500' },
  { id: 'high', label: 'High', dotClass: 'bg-orange-500' },
  { id: 'critical', label: 'Blocker', dotClass: 'bg-rose-600' },
];

export const BugFeedbackReporter: React.FC = () => {
  const [isOpen, setIsOpen] = useState(false);
  const [capturing, setCapturing] = useState(false);
  const [captureNotice, setCaptureNotice] = useState<string | null>(null);
  const [screenshotDataUrl, setScreenshotDataUrl] = useState<string | null>(null);

  const [scanningProblems, setScanningProblems] = useState(false);
  const [scanResult, setScanResult] = useState<WorkspaceProblemScanResult | null>(null);
  const [autoFillNotice, setAutoFillNotice] = useState<string | null>(null);

  const [category, setCategory] = useState<FeedbackCategory>('bug');
  const [severity, setSeverity] = useState<FeedbackSeverity>('medium');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [stepsToReproduce, setStepsToReproduce] = useState('');
  const [reporterEmail, setReporterEmail] = useState('');
  const [reporterName, setReporterName] = useState('');
  const [showDiagnostics, setShowDiagnostics] = useState(false);
  const [capturedErrors, setCapturedErrors] = useState<string[]>([]);

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submittedId, setSubmittedId] = useState<string | null>(null);
  const [launcherHidden, setLauncherHidden] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const isMac =
    typeof navigator !== 'undefined' && /Mac|iPod|iPhone|iPad/i.test(navigator.platform || navigator.userAgent);
  const shortcutLabel = isMac ? '⌘⇧⌥R' : 'Ctrl+Shift+Alt+R';

  useEffect(() => {
    installClientErrorCapture();
  }, []);

  const applyProblemToForm = useCallback(
    (problem: DetectedWorkspaceProblem, stepsFallback?: string) => {
      setCategory(problem.category);
      setSeverity(problem.severity);
      setTitle(problem.title);
      setDescription(`${problem.title}\n\nDetails: ${problem.detail}`);
      if (stepsFallback && !stepsToReproduce.trim()) {
        setStepsToReproduce(stepsFallback);
      }
      setAutoFillNotice('Filled form from detected issue');
      window.setTimeout(() => setAutoFillNotice(null), 2400);
    },
    [stepsToReproduce]
  );

  const runProblemDetection = useCallback(
    async (autoFillIfEmpty = false) => {
      setScanningProblems(true);
      setAutoFillNotice(null);
      try {
        const result = await detectWorkspaceProblems();
        setScanResult(result);
        setCapturedErrors(getRecentClientErrors());

        if (autoFillIfEmpty && result.problems.length > 0) {
          setCategory(result.suggestedCategory);
          setSeverity(result.suggestedSeverity);
          setTitle((prev) => (prev.trim() ? prev : result.suggestedTitle));
          setDescription((prev) => (prev.trim() ? prev : result.suggestedDescription));
          setStepsToReproduce((prev) => (prev.trim() ? prev : result.suggestedSteps));
          setAutoFillNotice(
            `Detected ${result.problems.length} issue${result.problems.length === 1 ? '' : 's'} and pre-filled details`
          );
          window.setTimeout(() => setAutoFillNotice(null), 3200);
        } else if (!autoFillIfEmpty && result.problems.length > 0) {
          setCategory(result.suggestedCategory);
          setSeverity(result.suggestedSeverity);
          setTitle(result.suggestedTitle);
          setDescription(result.suggestedDescription);
          setStepsToReproduce(result.suggestedSteps);
          setAutoFillNotice(
            `Detected ${result.problems.length} issue${result.problems.length === 1 ? '' : 's'} — filled report`
          );
          window.setTimeout(() => setAutoFillNotice(null), 3200);
        } else if (!autoFillIfEmpty && result.problems.length === 0) {
          if (result.suggestedSteps && !stepsToReproduce.trim()) {
            setStepsToReproduce(result.suggestedSteps);
          }
          setAutoFillNotice('Scan complete — no runtime, network, or layout faults detected');
          window.setTimeout(() => setAutoFillNotice(null), 3200);
        }
      } finally {
        setScanningProblems(false);
      }
    },
    [stepsToReproduce]
  );

  const openReporterWithScreenshot = useCallback(async () => {
    if (capturing) return;
    setSubmitError(null);
    setSubmittedId(null);
    setCaptureNotice(null);
    setAutoFillNotice(null);
    setCapturedErrors(getRecentClientErrors());

    try {
      const stored = getCurrentStoredUser();
      if (stored?.email && !reporterEmail) setReporterEmail(stored.email);
      if (stored?.name && !reporterName) setReporterName(stored.name);
    } catch {
      // ignore
    }

    // Capture current viewport & scan workspace BEFORE rendering the modal so the screenshot shows the actual workspace
    setCapturing(true);
    const [shot, problemScan] = await Promise.all([
      captureViewportScreenshot(),
      detectWorkspaceProblems(),
    ]);
    setCapturing(false);

    if (shot.dataUrl) {
      setScreenshotDataUrl(shot.dataUrl);
    } else if (shot.error) {
      setCaptureNotice(shot.error);
    }

    setScanResult(problemScan);
    if (problemScan.problems.length > 0) {
      setCategory(problemScan.suggestedCategory);
      setSeverity(problemScan.suggestedSeverity);
      setTitle((prev) => (prev.trim() ? prev : problemScan.suggestedTitle));
      setDescription((prev) => (prev.trim() ? prev : problemScan.suggestedDescription));
      setStepsToReproduce((prev) => (prev.trim() ? prev : problemScan.suggestedSteps));
    } else if (problemScan.suggestedSteps) {
      setStepsToReproduce((prev) => (prev.trim() ? prev : problemScan.suggestedSteps));
    }

    setIsOpen(true);
  }, [capturing, reporterEmail, reporterName]);

  // Global keyboard shortcut: Ctrl+Shift+Alt+R (or Cmd+Shift+Option+R on macOS)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.altKey && e.code === 'KeyR') {
        e.preventDefault();
        e.stopPropagation();
        if (!isOpen) {
          void openReporterWithScreenshot();
        }
      } else if (e.key === 'Escape' && isOpen) {
        setIsOpen(false);
      }
    };

    const onCustomOpen = () => {
      if (!isOpen) {
        void openReporterWithScreenshot();
      }
    };

    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener(OPEN_BUG_REPORTER_EVENT, onCustomOpen);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener(OPEN_BUG_REPORTER_EVENT, onCustomOpen);
    };
  }, [isOpen, openReporterWithScreenshot]);

  // Allow Ctrl+V / Cmd+V screenshot paste while modal is open
  useEffect(() => {
    if (!isOpen) return;
    const onPaste = async (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (let i = 0; i < items.length; i += 1) {
        const item = items[i];
        if (item.type.startsWith('image/')) {
          const file = item.getAsFile();
          if (file) {
            try {
              const dataUrl = await compressImageFileToDataUrl(file);
              setScreenshotDataUrl(dataUrl);
              setCaptureNotice(null);
            } catch (err: any) {
              setCaptureNotice(err?.message || 'Could not paste image.');
            }
          }
          break;
        }
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [isOpen]);

  const handleRetakeDomScreenshot = async () => {
    setIsOpen(false);
    setCaptureNotice(null);
    await new Promise((r) => window.setTimeout(r, 140));
    setCapturing(true);
    const shot = await captureViewportScreenshot();
    setCapturing(false);
    if (shot.dataUrl) {
      setScreenshotDataUrl(shot.dataUrl);
    } else if (shot.error) {
      setCaptureNotice(shot.error);
    }
    setIsOpen(true);
  };

  const handleNativeScreenCapture = async () => {
    setCaptureNotice(null);
    const shot = await captureScreenViaDisplayMedia();
    if (shot.dataUrl) {
      setScreenshotDataUrl(shot.dataUrl);
    } else if (shot.error) {
      setCaptureNotice(shot.error);
    }
  };

  const handleUploadFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const dataUrl = await compressImageFileToDataUrl(file);
      setScreenshotDataUrl(dataUrl);
      setCaptureNotice(null);
    } catch (err: any) {
      setCaptureNotice(err?.message || 'Could not load that image.');
    }
  };

  const handleResetAndClose = () => {
    setIsOpen(false);
    if (submittedId) {
      setTitle('');
      setDescription('');
      setStepsToReproduce('');
      setScreenshotDataUrl(null);
      setSubmittedId(null);
      setSubmitError(null);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);

    if (title.trim().length < 2) {
      setSubmitError('Please enter a short summary title.');
      return;
    }
    if (description.trim().length < 3) {
      setSubmitError('Please describe what happened.');
      return;
    }

    setSubmitting(true);
    try {
      await ensureSupabaseInitialized().catch(() => {});
      const token = await getSupabaseAccessToken().catch(() => null);
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      };
      if (token) {
        headers.Authorization = `Bearer ${token}`;
      }

      const detectedSummaryLines = (scanResult?.problems || []).map(
        (p) => `[Detected:${p.source}] ${p.title} - ${p.detail}`.slice(0, 380)
      );
      const mergedErrors = [...capturedErrors, ...detectedSummaryLines].slice(0, 12);

      const isDark = document.documentElement.classList.contains('dark');
      const resp = await fetch('/api/feedback/report', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          category,
          severity,
          title: title.trim(),
          description: description.trim(),
          stepsToReproduce: stepsToReproduce.trim(),
          reporterEmail: reporterEmail.trim(),
          reporterName: reporterName.trim(),
          screenshotDataUrl: screenshotDataUrl || null,
          pageUrl: `${window.location.origin}${window.location.pathname}`,
          routePath: `${window.location.pathname}${window.location.search ? '?...' : ''}`,
          viewport: `${window.innerWidth}x${window.innerHeight}`,
          themeMode: isDark ? 'dark' : 'light',
          consoleErrors: mergedErrors,
        }),
      });

      const payload = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        throw new Error(payload?.error || `Failed to submit report (${resp.status}).`);
      }

      setSubmittedId(payload.id || 'submitted');
    } catch (err: any) {
      setSubmitError(err?.message || 'Could not submit bug report. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const screenshotKb = screenshotDataUrl
    ? Math.max(1, Math.round((screenshotDataUrl.length * 3) / 4 / 1024))
    : 0;

  if (typeof document === 'undefined') return null;

  return createPortal(
    <>
      {/* Capturing Toast Indicator */}
      {capturing && (
        <div
          data-bug-reporter-ignore="true"
          className="fixed bottom-4 right-4 z-[9996] px-3.5 py-2 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 shadow-xl border border-slate-700/60 dark:border-slate-200 flex items-center gap-2 text-xs font-medium"
        >
          <Loader2 className="w-3.5 h-3.5 animate-spin" />
          <span>Capturing screenshot &amp; scanning workspace…</span>
        </div>
      )}

      {/* Discreet Corner Bug/Feedback Launcher (desktop only above footer; mobile uses Bottom Bar -> More) */}
      {!isOpen && !capturing && !launcherHidden && (
        <div
          data-bug-reporter-ignore="true"
          data-tour-target="feedback-btn"
          className="hidden md:flex fixed bottom-10 right-3 z-[9980] items-center gap-1"
        >
          <button
            type="button"
            onClick={() => void openReporterWithScreenshot()}
            title={`Report a bug or send feedback (${shortcutLabel})`}
            className="group inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg bg-white/95 dark:bg-[#0f1420]/95 hover:bg-slate-50 dark:hover:bg-[#171e2e] text-slate-700 dark:text-slate-200 border border-slate-300/90 dark:border-white/15 shadow-md backdrop-blur-md text-[11px] font-medium transition-all cursor-pointer"
          >
            <Bug className="w-3.5 h-3.5 text-rose-500 dark:text-rose-400 shrink-0" />
            <span>Feedback</span>
            <kbd className="hidden sm:inline-block ml-0.5 px-1.5 py-0.5 rounded bg-slate-100 dark:bg-white/10 text-[9px] font-mono text-slate-500 dark:text-slate-400">
              {shortcutLabel}
            </kbd>
          </button>
          <button
            type="button"
            onClick={() => setLauncherHidden(true)}
            title={`Hide button (you can still press ${shortcutLabel} anytime)`}
            aria-label="Hide feedback button"
            className="h-8 w-6 rounded-lg bg-white/90 dark:bg-[#0f1420]/90 hover:bg-slate-100 dark:hover:bg-white/10 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 border border-slate-300/80 dark:border-white/15 shadow-sm flex items-center justify-center cursor-pointer"
          >
            <X className="w-3 h-3" />
          </button>
        </div>
      )}

      {/* Bug Report & Feedback Modal */}
      {isOpen && (
        <div
          data-bug-reporter-ignore="true"
          className="fixed inset-0 z-[9995] bg-slate-950/60 dark:bg-black/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
          onClick={handleResetAndClose}
        >
          <div
            className="w-full max-w-xl my-auto rounded-2xl bg-white dark:bg-[#0d111a] text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-white/12 shadow-2xl overflow-hidden flex flex-col max-h-[92dvh]"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-white/10 flex items-center justify-between gap-3 bg-slate-50/80 dark:bg-[#111726]">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-xl bg-rose-500/10 border border-rose-500/25 flex items-center justify-center shrink-0">
                  <Bug className="w-4 h-4 text-rose-600 dark:text-rose-400" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                    Report a Bug or Share Feedback
                  </h2>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    Shortcut: <kbd className="font-mono font-semibold">{shortcutLabel}</kbd> · Auto-captures screenshot &amp; diagnostics
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleResetAndClose}
                className="p-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:bg-slate-200/70 dark:hover:bg-white/10 cursor-pointer shrink-0"
                aria-label="Close bug reporter"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto p-5">
              {submittedId ? (
                <div className="py-8 text-center space-y-3">
                  <div className="w-12 h-12 mx-auto rounded-2xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center">
                    <CheckCircle2 className="w-6 h-6 text-emerald-600 dark:text-emerald-400" />
                  </div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-white">
                    Report Received — Thank You!
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-400 max-w-sm mx-auto leading-relaxed">
                    Your feedback{screenshotDataUrl ? ' and screenshot' : ''} were sent straight to the founder&apos;s Admin Operations Console.
                  </p>
                  <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10 text-[11px] font-mono text-slate-600 dark:text-slate-300">
                    Ticket ID: {submittedId}
                  </div>
                  <div className="pt-3">
                    <button
                      type="button"
                      onClick={handleResetAndClose}
                      className="px-5 py-2 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-950 text-xs font-semibold hover:opacity-90 cursor-pointer"
                    >
                      Back to Workspace
                    </button>
                  </div>
                </div>
              ) : (
                <form id="bug-feedback-form" onSubmit={handleSubmit} noValidate className="space-y-4">
                  {/* Screenshot Capture Box */}
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                        <Camera className="w-3.5 h-3.5 text-indigo-500" />
                        <span>Captured Screenshot</span>
                        {screenshotDataUrl && (
                          <span className="text-[10px] font-mono tabular-nums text-slate-400">
                            · {screenshotKb} KB
                          </span>
                        )}
                      </label>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => void handleRetakeDomScreenshot()}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-slate-200 dark:border-white/12 bg-slate-50 dark:bg-white/5 hover:bg-slate-100 dark:hover:bg-white/10 text-[11px] text-slate-700 dark:text-slate-200 cursor-pointer whitespace-nowrap"
                        >
                          <RefreshCw className="w-3 h-3" />
                          <span>Capture</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleNativeScreenCapture()}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-slate-200 dark:border-white/12 bg-slate-50 dark:bg-white/5 hover:bg-slate-100 dark:hover:bg-white/10 text-[11px] text-slate-700 dark:text-slate-200 cursor-pointer whitespace-nowrap"
                        >
                          <Monitor className="w-3 h-3" />
                          <span>Screen</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => fileInputRef.current?.click()}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-slate-200 dark:border-white/12 bg-slate-50 dark:bg-white/5 hover:bg-slate-100 dark:hover:bg-white/10 text-[11px] text-slate-700 dark:text-slate-200 cursor-pointer whitespace-nowrap"
                        >
                          <Upload className="w-3 h-3" />
                          <span>Upload</span>
                        </button>
                        {screenshotDataUrl && (
                          <button
                            type="button"
                            onClick={() => setScreenshotDataUrl(null)}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-rose-200 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-950/30 text-[11px] text-rose-600 dark:text-rose-300 cursor-pointer"
                            title="Remove screenshot"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        )}
                        <input
                          ref={fileInputRef}
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          onChange={handleUploadFile}
                          className="hidden"
                        />
                      </div>
                    </div>

                    {screenshotDataUrl ? (
                      <div className="relative rounded-xl overflow-hidden border border-slate-200 dark:border-white/12 bg-slate-100 dark:bg-black/40">
                        <img
                          src={screenshotDataUrl}
                          alt="Captured workspace screenshot"
                          className="w-full max-h-44 object-contain bg-slate-950/5 dark:bg-black/50"
                        />
                      </div>
                    ) : (
                      <div className="rounded-xl border border-dashed border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-white/[0.02] p-4 text-center text-xs text-slate-500 dark:text-slate-400 space-y-1">
                        <ImageIcon className="w-5 h-5 mx-auto opacity-60" />
                        <div>No screenshot attached — click Capture, Screen, Upload, or paste with Ctrl+V.</div>
                      </div>
                    )}

                    {captureNotice && (
                      <div className="text-[11px] text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-500/30 rounded-lg px-2.5 py-1.5">
                        {captureNotice}
                      </div>
                    )}
                  </div>

                  {/* Live Problem Detector Section */}
                  <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50/75 dark:bg-white/[0.025] p-3 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-100">
                        <ScanSearch className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                        <span>Problem Detector</span>
                        {scanResult && (
                          <span className="font-normal text-[11px] text-slate-500 dark:text-slate-400">
                            · {scanResult.problems.length === 0 ? 'Healthy' : `${scanResult.problems.length} found`}
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        disabled={scanningProblems}
                        onClick={() => void runProblemDetection(false)}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-900 dark:bg-indigo-600 hover:bg-slate-800 dark:hover:bg-indigo-500 text-white text-[11px] font-medium transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap"
                      >
                        {scanningProblems ? (
                          <>
                            <Loader2 className="w-3 h-3 animate-spin" />
                            <span>Scanning…</span>
                          </>
                        ) : (
                          <>
                            <ScanSearch className="w-3 h-3" />
                            <span>Detect Problem</span>
                          </>
                        )}
                      </button>
                    </div>

                    {autoFillNotice && (
                      <div className="text-[11px] text-emerald-700 dark:text-emerald-300">
                        {autoFillNotice}
                      </div>
                    )}

                    {scanResult && scanResult.problems.length > 0 ? (
                      <div className="divide-y divide-slate-200/80 dark:divide-white/[0.08] border-t border-slate-200/80 dark:border-white/[0.08] pt-1">
                        {scanResult.problems.map((prob) => (
                          <div
                            key={prob.id}
                            className="py-1.5 flex items-start justify-between gap-2 text-xs"
                          >
                            <div className="min-w-0">
                              <div className="font-medium text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
                                <span
                                  className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                                    prob.severity === 'high' || prob.severity === 'critical'
                                      ? 'bg-rose-500'
                                      : prob.severity === 'medium'
                                      ? 'bg-amber-500'
                                      : 'bg-slate-400'
                                  }`}
                                />
                                <span className="truncate">{prob.title}</span>
                              </div>
                              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                                {prob.detail}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => applyProblemToForm(prob, scanResult.suggestedSteps)}
                              className="px-2 py-1 rounded-md border border-slate-200 dark:border-white/12 bg-white dark:bg-white/[0.05] hover:bg-slate-100 dark:hover:bg-white/10 text-[11px] font-medium text-indigo-600 dark:text-indigo-300 shrink-0 cursor-pointer whitespace-nowrap"
                            >
                              Use in report
                            </button>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        No runtime errors, failed requests, broken images, or layout overflow detected right now. Click <span className="font-medium text-slate-700 dark:text-slate-200">Detect Problem</span> to re-scan anytime.
                      </div>
                    )}
                  </div>

                  {/* Category & Severity */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                        Category
                      </label>
                      <div className="flex flex-wrap gap-1.5">
                        {CATEGORY_OPTIONS.map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => setCategory(opt.id)}
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                              category === opt.id
                                ? 'bg-indigo-600 text-white border-indigo-600'
                                : 'bg-slate-50 dark:bg-white/[0.04] text-slate-700 dark:text-slate-300 border-slate-200 dark:border-white/12 hover:bg-slate-100 dark:hover:bg-white/10'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                        Severity
                      </label>
                      <div className="flex flex-wrap gap-1.5">
                        {SEVERITY_OPTIONS.map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => setSeverity(opt.id)}
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                              severity === opt.id
                                ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-950 border-slate-900 dark:border-white'
                                : 'bg-slate-50 dark:bg-white/[0.04] text-slate-700 dark:text-slate-300 border-slate-200 dark:border-white/12 hover:bg-slate-100 dark:hover:bg-white/10'
                            }`}
                          >
                            <span className={`w-1.5 h-1.5 rounded-full ${opt.dotClass}`} />
                            <span>{opt.label}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Summary Title */}
                  <div className="space-y-1">
                    <label htmlFor="bug-title" className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                      Summary
                    </label>
                    <input
                      id="bug-title"
                      type="text"
                      required
                      maxLength={160}
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      placeholder="Short summary of the bug or idea…"
                      className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-white/[0.04] border border-slate-300 dark:border-white/12 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-indigo-500"
                    />
                  </div>

                  {/* What Happened */}
                  <div className="space-y-1">
                    <label htmlFor="bug-desc" className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                      What happened?
                    </label>
                    <textarea
                      id="bug-desc"
                      required
                      rows={3}
                      maxLength={4000}
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      placeholder="Describe the issue you ran into or click Detect Problem above…"
                      className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-white/[0.04] border border-slate-300 dark:border-white/12 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-indigo-500 resize-y"
                    />
                  </div>

                  {/* How You Faced It (Steps to Reproduce) */}
                  <div className="space-y-1">
                    <label htmlFor="bug-steps" className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                      How did you face it? <span className="font-normal text-slate-400">(Steps to reproduce)</span>
                    </label>
                    <textarea
                      id="bug-steps"
                      rows={2}
                      maxLength={4000}
                      value={stepsToReproduce}
                      onChange={(e) => setStepsToReproduce(e.target.value)}
                      placeholder="1. Opened Local Vault  2. Clicked Banner Customize  3. Saw…"
                      className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-white/[0.04] border border-slate-300 dark:border-white/12 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-indigo-500 resize-y"
                    />
                  </div>

                  {/* Optional Contact Info */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label htmlFor="bug-email" className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                        Your email <span className="font-normal text-slate-400">(optional)</span>
                      </label>
                      <input
                        id="bug-email"
                        type="email"
                        maxLength={160}
                        value={reporterEmail}
                        onChange={(e) => setReporterEmail(e.target.value)}
                        placeholder="you@example.com"
                        className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-white/[0.04] border border-slate-300 dark:border-white/12 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-indigo-500"
                      />
                    </div>
                    <div className="space-y-1">
                      <label htmlFor="bug-name" className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                        Name <span className="font-normal text-slate-400">(optional)</span>
                      </label>
                      <input
                        id="bug-name"
                        type="text"
                        maxLength={120}
                        value={reporterName}
                        onChange={(e) => setReporterName(e.target.value)}
                        placeholder="Alex"
                        className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-white/[0.04] border border-slate-300 dark:border-white/12 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-indigo-500"
                      />
                    </div>
                  </div>

                  {/* Included Technical Diagnostics Drawer */}
                  <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50/70 dark:bg-white/[0.02]">
                    <button
                      type="button"
                      onClick={() => setShowDiagnostics((v) => !v)}
                      className="w-full px-3 py-2 flex items-center justify-between text-[11px] font-medium text-slate-600 dark:text-slate-300 cursor-pointer"
                    >
                      <span>
                        Auto-attached context (route, viewport, theme, {capturedErrors.length} recent error{capturedErrors.length === 1 ? '' : 's'})
                      </span>
                      {showDiagnostics ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                    </button>
                    {showDiagnostics && (
                      <div className="px-3 pb-2.5 pt-1 border-t border-slate-200 dark:border-white/10 text-[10px] font-mono text-slate-500 dark:text-slate-400 space-y-1">
                        <div>Path: {window.location.pathname}</div>
                        <div>
                          Viewport: {window.innerWidth}×{window.innerHeight} · Theme:{' '}
                          {document.documentElement.classList.contains('dark') ? 'dark' : 'light'}
                        </div>
                        {capturedErrors.length > 0 && (
                          <div className="pt-1 space-y-0.5 max-h-24 overflow-y-auto text-rose-600 dark:text-rose-400">
                            {capturedErrors.map((errLine, idx) => (
                              <div key={idx} className="truncate">
                                {errLine}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                    Diagnostic metadata is used solely to investigate your report and excludes private note contents. See our{' '}
                    <a
                      href="/privacy"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-indigo-600 dark:text-indigo-400 underline underline-offset-2"
                    >
                      Privacy Policy
                    </a>
                    .
                  </p>

                  {submitError && (
                    <div
                      role="alert"
                      className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-500/40 text-xs text-rose-700 dark:text-rose-200 flex items-start gap-2"
                    >
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>{submitError}</span>
                    </div>
                  )}
                </form>
              )}
            </div>

            {/* Footer */}
            {!submittedId && (
              <div className="px-5 py-3 border-t border-slate-200 dark:border-white/10 bg-slate-50/80 dark:bg-[#111726] flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={handleResetAndClose}
                  className="px-3.5 py-2 rounded-xl border border-slate-300 dark:border-white/12 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  form="bug-feedback-form"
                  disabled={submitting}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold shadow-sm cursor-pointer disabled:opacity-60"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Sending…</span>
                    </>
                  ) : (
                    <>
                      <Send className="w-3.5 h-3.5" />
                      <span>Send Report</span>
                    </>
                  )}
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </>,
    document.body
  );
};
