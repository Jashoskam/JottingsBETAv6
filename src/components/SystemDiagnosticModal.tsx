import React, { useState, useEffect } from 'react';
import { getSupabaseAuthHeaders } from '../lib/supabase';
import {
  Activity,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  RotateCw,
  Wrench,
  Copy,
  Check,
  X,
  Server,
  Terminal,
  Cpu,
  ShieldCheck,
  HardDrive,
  MousePointer,
  Sparkles,
  Info
} from 'lucide-react';

interface DiagnosticCheckItem {
  id: string;
  name: string;
  category: 'compiler' | 'runtime' | 'security' | 'storage' | 'ui';
  status: 'pass' | 'warn' | 'fail';
  details: string;
  latencyMs?: number;
  version?: string;
  path?: string;
  remedy?: string;
}

interface DiagnosticReport {
  timestamp: string;
  overallStatus: 'healthy' | 'degraded' | 'critical';
  healthScore: number;
  checks: DiagnosticCheckItem[];
  environment: {
    platform: string;
    nodeVersion: string;
    totalMemMb: number;
    freeMemMb: number;
    uptimeSec: number;
    tmpDir: string;
  };
}

interface SystemDiagnosticModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const SystemDiagnosticModal: React.FC<SystemDiagnosticModalProps> = ({ isOpen, onClose }) => {
  const [report, setReport] = useState<DiagnosticReport | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isFixing, setIsFixing] = useState(false);
  const [fixMessage, setFixMessage] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [activeFilter, setActiveFilter] = useState<'all' | 'compiler' | 'runtime' | 'security' | 'storage' | 'ui'>('all');

  const fetchDiagnosticReport = async () => {
    setIsLoading(true);
    setFixMessage(null);
    try {
      const authHeaders = await getSupabaseAuthHeaders();
      const res = await fetch('/api/system/diagnostic-report', { headers: authHeaders });
      if (res.ok) {
        const data = await res.json();
        setReport(data);
      }
    } catch (err: any) {
      console.error('Failed to load diagnostic report:', err);
    } finally {
      setIsLoading(false);
    }
  };

  const handleFixEverything = async () => {
    setIsFixing(true);
    setFixMessage(null);
    try {
      const authHeaders = await getSupabaseAuthHeaders();
      const res = await fetch('/api/system/diagnostic-fix', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders },
      });
      if (res.ok) {
        const data = await res.json();
        setFixMessage(data.message || 'Auto-fix routine completed successfully.');
        if (data.report) {
          setReport(data.report);
        }
      }
    } catch (err: any) {
      setFixMessage(`Auto-fix error: ${err.message}`);
    } finally {
      setIsFixing(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      fetchDiagnosticReport();
    }
  }, [isOpen]);

  const handleCopyReport = () => {
    if (!report) return;
    const textLines = [
      `=== JOTTINGS SYSTEM DIAGNOSTIC REPORT ===`,
      `Generated: ${new Date(report.timestamp).toLocaleString()}`,
      `Overall Status: ${report.overallStatus.toUpperCase()} (${report.healthScore}% score)`,
      `Environment: ${report.environment.platform} • Node ${report.environment.nodeVersion} • Mem: ${report.environment.freeMemMb}MB free / ${report.environment.totalMemMb}MB total`,
      `Sandbox TmpDir: ${report.environment.tmpDir}`,
      '',
      `--- DIAGNOSTIC CHECKS ---`,
      ...report.checks.map(
        (c) =>
          `[${c.status.toUpperCase()}] ${c.name} (${c.category})${c.latencyMs ? ` - ${c.latencyMs}ms` : ''}\n  Details: ${c.details}${c.version ? `\n  Version: ${c.version}` : ''}${c.path ? `\n  Path: ${c.path}` : ''}`
      ),
      '',
      `Selection Toolbar Policy: Suppressed on all terminal output and non-editable contexts.`,
    ];
    navigator.clipboard.writeText(textLines.join('\n'));
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  if (!isOpen) return null;

  const filteredChecks = report
    ? activeFilter === 'all'
      ? report.checks
      : report.checks.filter((c) => c.category === activeFilter)
    : [];

  const getCategoryIcon = (category: string) => {
    switch (category) {
      case 'compiler':
        return <Cpu className="w-3.5 h-3.5 text-indigo-400" />;
      case 'runtime':
        return <Terminal className="w-3.5 h-3.5 text-cyan-400" />;
      case 'security':
        return <ShieldCheck className="w-3.5 h-3.5 text-amber-400" />;
      case 'storage':
        return <HardDrive className="w-3.5 h-3.5 text-emerald-400" />;
      case 'ui':
        return <MousePointer className="w-3.5 h-3.5 text-purple-400" />;
      default:
        return <Server className="w-3.5 h-3.5 text-neutral-400" />;
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-fadeIn"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl bg-neutral-950 border border-neutral-800 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh] font-sans text-neutral-200"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-neutral-800 bg-neutral-900/70">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-indigo-950/80 border border-indigo-700/60 flex items-center justify-center shadow-inner">
              <Activity className="w-5 h-5 text-indigo-400" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-bold text-white text-base">System Diagnostic & Environment Health</h3>
                {report && (
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-bold uppercase tracking-wider ${
                      report.overallStatus === 'healthy'
                        ? 'bg-emerald-950 text-emerald-300 border border-emerald-800/80'
                        : report.overallStatus === 'degraded'
                        ? 'bg-amber-950 text-amber-300 border border-amber-800/80'
                        : 'bg-rose-950 text-rose-300 border border-rose-800/80'
                    }`}
                  >
                    {report.overallStatus} • {report.healthScore}%
                  </span>
                )}
              </div>
              <p className="text-xs text-neutral-400">
                Live verification of GCC, G++, Python, STDIN piping, timeouts, and selection toolbar suppression.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={handleCopyReport}
              disabled={!report}
              className="p-1.5 rounded-lg border border-neutral-800 bg-neutral-900 hover:bg-neutral-800 text-neutral-300 hover:text-white transition-colors cursor-pointer text-xs flex items-center gap-1.5 px-2.5"
              title="Copy Full Report to Clipboard"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              <span className="hidden sm:inline font-mono text-[11px]">{copied ? 'Copied' : 'Copy'}</span>
            </button>
            <button
              onClick={onClose}
              className="p-1.5 rounded-lg border border-neutral-800 hover:bg-neutral-800 text-neutral-400 hover:text-white transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Action Header Banner */}
        <div className="px-5 py-3 bg-neutral-900/40 border-b border-neutral-800/80 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2 font-mono text-[11px]">
            {report?.environment ? (
              <span className="text-neutral-400">
                OS: <strong className="text-neutral-200">{report.environment.platform}</strong> • Node:{' '}
                <strong className="text-neutral-200">{report.environment.nodeVersion}</strong> • Free Mem:{' '}
                <strong className="text-emerald-400">{report.environment.freeMemMb} MB</strong>
              </span>
            ) : (
              <span className="text-neutral-500">Querying container environment...</span>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={fetchDiagnosticReport}
              disabled={isLoading || isFixing}
              className="px-3 py-1.5 rounded-lg bg-neutral-900 hover:bg-neutral-800 border border-neutral-700/80 text-neutral-200 font-semibold text-xs flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <RotateCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin text-indigo-400' : ''}`} />
              <span>Re-run Diagnostics</span>
            </button>

            <button
              onClick={handleFixEverything}
              disabled={isLoading || isFixing}
              className="px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs flex items-center gap-1.5 shadow-md shadow-indigo-950 transition-colors cursor-pointer"
            >
              <Wrench className={`w-3.5 h-3.5 ${isFixing ? 'animate-spin' : ''}`} />
              <span>{isFixing ? 'Fixing...' : 'Fix Everything & Verify'}</span>
            </button>
          </div>
        </div>

        {/* Fix notification message */}
        {fixMessage && (
          <div className="mx-5 mt-3 p-3 rounded-xl bg-emerald-950/80 border border-emerald-700/70 text-emerald-200 text-xs flex items-center gap-2 shadow-lg">
            <Sparkles className="w-4 h-4 text-emerald-400 shrink-0" />
            <div className="leading-snug">{fixMessage}</div>
          </div>
        )}

        {/* Category Tabs */}
        <div className="px-5 pt-3 pb-1 border-b border-neutral-800 flex items-center gap-1 text-[11px] font-mono">
          {[
            { id: 'all', label: 'All Checks' },
            { id: 'compiler', label: 'Compilers' },
            { id: 'runtime', label: 'Runtimes & STDIN' },
            { id: 'security', label: 'Watchdog' },
            { id: 'storage', label: 'Sandbox' },
            { id: 'ui', label: 'UI Selection' },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveFilter(tab.id as any)}
              className={`px-2.5 py-1 rounded-lg transition-colors cursor-pointer ${
                activeFilter === tab.id
                  ? 'bg-neutral-800 text-white font-bold'
                  : 'text-neutral-400 hover:text-neutral-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Diagnostic Items List */}
        <div className="p-5 overflow-y-auto space-y-2.5 flex-1 select-text">
          {isLoading && !report ? (
            <div className="py-16 text-center space-y-3">
              <RotateCw className="w-8 h-8 text-indigo-400 animate-spin mx-auto" />
              <p className="text-neutral-400 text-xs font-mono">
                Executing sandbox probes, compiler benchmarks, and timeout simulations...
              </p>
            </div>
          ) : filteredChecks.length === 0 ? (
            <div className="py-12 text-center text-neutral-500 text-xs">No diagnostic checks found.</div>
          ) : (
            filteredChecks.map((item) => (
              <div
                key={item.id}
                className="p-3.5 rounded-xl border border-neutral-800/80 bg-neutral-900/50 hover:bg-neutral-900 transition-colors space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    {getCategoryIcon(item.category)}
                    <span className="font-semibold text-neutral-100 text-xs">{item.name}</span>
                    <span className="text-[10px] text-neutral-500 font-mono uppercase bg-neutral-950 px-1.5 py-0.5 rounded border border-neutral-800">
                      {item.category}
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    {item.latencyMs !== undefined && (
                      <span className="text-[10.5px] font-mono text-neutral-500">{item.latencyMs}ms</span>
                    )}

                    {item.status === 'pass' ? (
                      <span className="px-2 py-0.5 rounded-full bg-emerald-950 text-emerald-300 border border-emerald-800/70 font-mono text-[10px] font-bold flex items-center gap-1">
                        <CheckCircle2 className="w-3 h-3 text-emerald-400" />
                        PASSED
                      </span>
                    ) : item.status === 'warn' ? (
                      <span className="px-2 py-0.5 rounded-full bg-amber-950 text-amber-300 border border-amber-800/70 font-mono text-[10px] font-bold flex items-center gap-1">
                        <AlertTriangle className="w-3 h-3 text-amber-400" />
                        WARNING
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 rounded-full bg-rose-950 text-rose-300 border border-rose-800/70 font-mono text-[10px] font-bold flex items-center gap-1">
                        <XCircle className="w-3 h-3 text-rose-400" />
                        FAILED
                      </span>
                    )}
                  </div>
                </div>

                <p className="text-xs text-neutral-300 leading-relaxed font-sans">{item.details}</p>

                {(item.version || item.path) && (
                  <div className="pt-1 flex flex-wrap items-center gap-3 text-[10.5px] font-mono text-neutral-400 border-t border-neutral-800/60">
                    {item.version && (
                      <span>
                        Version: <span className="text-neutral-200">{item.version}</span>
                      </span>
                    )}
                    {item.path && (
                      <span>
                        Path: <span className="text-neutral-200">{item.path}</span>
                      </span>
                    )}
                  </div>
                )}

                {item.remedy && item.status !== 'pass' && (
                  <div className="mt-1.5 p-2 rounded-lg bg-amber-950/40 border border-amber-800/40 text-amber-300 text-[11px]">
                    <strong>Remedy:</strong> {item.remedy}
                  </div>
                )}
              </div>
            ))
          )}
        </div>

        {/* Modal Footer */}
        <div className="px-5 py-3 border-t border-neutral-800 bg-neutral-900/60 flex items-center justify-between text-xs">
          <div className="flex items-center gap-1.5 text-neutral-400 text-[11px]">
            <Info className="w-3.5 h-3.5 text-indigo-400" />
            <span>Output text selection isolation active: formatting toolbar suppressed on all terminal logs.</span>
          </div>

          <button
            onClick={onClose}
            className="px-4 py-1.5 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-neutral-200 font-semibold transition-colors cursor-pointer text-xs"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
