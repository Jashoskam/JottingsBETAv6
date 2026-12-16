import React, { Component, ErrorInfo, ReactNode } from 'react';
import { AlertTriangle, RefreshCw, Trash2, Copy, Check } from 'lucide-react';

interface ErrorBoundaryProps {
  children: ReactNode;
  fallbackTitle?: string;
  onReset?: () => void;
}

interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
  errorInfo: ErrorInfo | null;
  copied: boolean;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  public state: ErrorBoundaryState = {
    hasError: false,
    error: null,
    errorInfo: null,
    copied: false,
  };

  public static getDerivedStateFromError(error: Error): Partial<ErrorBoundaryState> {
    return { hasError: true, error };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('Uncaught error caught by ErrorBoundary:', error, errorInfo);
    this.setState({ errorInfo });
  }

  private handleReload = () => {
    window.location.reload();
  };

  private handleResetStorage = () => {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.removeItem('jottings_local_documents');
        window.localStorage.removeItem('jotting_settings_v1');
        window.localStorage.removeItem('obsidian_settings_v1');
      }
    } catch (e) {
      console.error('Error clearing localStorage:', e);
    }
    window.location.reload();
  };

  private handleCopyError = () => {
    const errorDetails = `${this.state.error?.name || 'Error'}: ${this.state.error?.message || 'Unknown error'}\n\nStack:\n${this.state.error?.stack || ''}\n\nComponent Stack:\n${this.state.errorInfo?.componentStack || ''}`;
    navigator.clipboard.writeText(errorDetails);
    this.setState({ copied: true });
    setTimeout(() => this.setState({ copied: false }), 2000);
  };

  public render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-slate-50 dark:bg-neutral-950 text-slate-900 dark:text-neutral-100 flex items-center justify-center p-6 font-sans">
          <div className="max-w-xl w-full bg-white dark:bg-neutral-900 border border-slate-200 dark:border-neutral-800 rounded-3xl p-8 shadow-2xl shadow-slate-900/10 dark:shadow-black/50 space-y-6">
            <div className="flex items-center gap-4">
              <div className="w-12 h-12 rounded-2xl bg-amber-50 dark:bg-amber-500/15 border border-amber-300/80 dark:border-amber-500/30 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-6 h-6 text-amber-600 dark:text-amber-400" />
              </div>
              <div>
                <h1 className="text-xl font-bold text-slate-900 dark:text-white">
                  {this.props.fallbackTitle || 'Workspace Recovered from Unexpected Error'}
                </h1>
                <p className="text-xs text-slate-600 dark:text-neutral-400 mt-0.5">
                  The application caught an unhandled runtime exception and prevented a crash.
                </p>
              </div>
            </div>

            {this.state.error && (
              <div className="bg-slate-100 dark:bg-neutral-950 border border-slate-200 dark:border-neutral-800 rounded-2xl p-4 font-mono text-xs text-rose-700 dark:text-rose-300 overflow-x-auto max-h-48">
                <p className="font-bold text-rose-600 dark:text-rose-400 mb-1.5">{this.state.error.message}</p>
                {this.state.error.stack && (
                  <pre className="text-[11px] text-slate-700 dark:text-neutral-300 whitespace-pre-wrap leading-relaxed">
                    {this.state.error.stack.split('\n').slice(0, 5).join('\n')}
                  </pre>
                )}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-3 pt-2">
              <button
                type="button"
                onClick={this.handleReload}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-xs transition-all shadow-lg shadow-amber-500/15 cursor-pointer active:scale-95"
              >
                <RefreshCw className="w-4 h-4" />
                Reload Workspace
              </button>

              <button
                type="button"
                onClick={this.handleResetStorage}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-neutral-800 dark:hover:bg-neutral-700 text-slate-800 dark:text-neutral-200 hover:text-slate-950 dark:hover:text-white font-medium text-xs transition-all border border-slate-300 dark:border-neutral-700 cursor-pointer active:scale-95"
                title="Clears corrupted local cache and restarts with a clean document"
              >
                <Trash2 className="w-4 h-4 text-rose-500 dark:text-rose-400" />
                Reset Cache &amp; Recover
              </button>

              <button
                type="button"
                onClick={this.handleCopyError}
                className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-white hover:bg-slate-100 dark:bg-neutral-800/60 dark:hover:bg-neutral-800 text-slate-700 dark:text-neutral-300 font-medium text-xs transition-all border border-slate-300 dark:border-neutral-700/60 cursor-pointer ml-auto"
              >
                {this.state.copied ? <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400" /> : <Copy className="w-4 h-4" />}
                {this.state.copied ? 'Copied' : 'Copy Error'}
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
