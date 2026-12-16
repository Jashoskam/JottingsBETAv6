import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Copy,
  Database,
  Download,
  ExternalLink,
  Globe,
  RefreshCw,
  Search,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import type {
  AdminAuditLogEntry,
  AdminLaunchReadinessPayload,
  AdminRoutingDetailsPayload,
  AuditLogCategory,
} from '../../types/admin';
import { adminApi } from './adminApiClient';

interface AdminAuditLogsViewProps {
  logs: AdminAuditLogEntry[];
  loading: boolean;
}

export const AdminAuditLogsView: React.FC<AdminAuditLogsViewProps> = ({ logs, loading }) => {
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<'all' | AuditLogCategory>('all');
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const filtered = logs.filter((entry) => {
    if (category !== 'all' && entry.category !== category) return false;
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      const hay = `${entry.actorEmail} ${entry.action} ${entry.targetType} ${entry.targetId} ${entry.summary}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const exportFile = (format: 'json' | 'csv') => {
    let content = '';
    let mime = 'application/json';
    if (format === 'json') {
      content = JSON.stringify(filtered, null, 2);
    } else {
      mime = 'text/csv;charset=utf-8';
      const header = 'id,timestamp,actorEmail,category,action,targetType,targetId,summary,ipSummary';
      const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
      const rows = filtered.map((r) =>
        [
          r.id,
          r.timestamp,
          r.actorEmail,
          r.category,
          r.action,
          r.targetType,
          r.targetId,
          r.summary,
          r.ipSummary || '',
        ]
          .map(esc)
          .join(',')
      );
      content = [header, ...rows].join('\n');
    }
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `jottinglabs-admin-audit-${new Date().toISOString().slice(0, 10)}.${format}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#0d1018] rounded-xl p-3 shadow-[0_1px_2px_rgba(15,23,42,0.03)] dark:shadow-none">
        <div className="relative flex-1 min-w-[220px] max-w-md">
          <Search className="w-3.5 h-3.5 text-slate-400 dark:text-neutral-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter by action, actor email, target ID..."
            className="w-full h-9 pl-8 pr-3 rounded-xl bg-slate-50 dark:bg-[#090b10] border border-slate-200 dark:border-white/[0.1] text-xs text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-neutral-500 focus:outline-none focus:border-indigo-500"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value as 'all' | AuditLogCategory)}
            className="h-9 px-3 rounded-xl bg-slate-50 dark:bg-[#090b10] border border-slate-200 dark:border-white/[0.1] text-xs font-mono text-slate-700 dark:text-neutral-200"
          >
            <option value="all">all categories</option>
            <option value="auth">auth</option>
            <option value="users">users</option>
            <option value="roles">roles</option>
            <option value="compliance">compliance</option>
            <option value="feedback">feedback</option>
            <option value="controls">controls</option>
            <option value="governance">governance</option>
            <option value="routing">routing</option>
            <option value="security">security</option>
          </select>

          <button
            type="button"
            onClick={() => exportFile('csv')}
            className="h-9 px-3 rounded-xl border border-slate-200 dark:border-white/[0.12] hover:border-slate-300 dark:hover:border-white/25 bg-slate-50 dark:bg-[#090b10] text-xs font-medium text-slate-700 dark:text-neutral-200 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" /> CSV
          </button>
          <button
            type="button"
            onClick={() => exportFile('json')}
            className="h-9 px-3 rounded-xl border border-slate-200 dark:border-white/[0.12] hover:border-slate-300 dark:hover:border-white/25 bg-slate-50 dark:bg-[#090b10] text-xs font-medium text-slate-700 dark:text-neutral-200 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" /> JSON
          </button>
        </div>
      </div>

      <div className="border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#0d1018] rounded-xl overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.03)] dark:shadow-none">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-white/[0.08] text-[11px] font-mono uppercase text-slate-500 dark:text-neutral-400 bg-slate-50/90 dark:bg-[#090b10]">
                <th className="py-2.5 px-3 w-8" />
                <th className="py-2.5 px-3">Timestamp (UTC)</th>
                <th className="py-2.5 px-3">Action</th>
                <th className="py-2.5 px-3">Summary</th>
                <th className="py-2.5 px-3">Actor</th>
                <th className="py-2.5 px-3 text-right">IP</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/70 dark:divide-white/[0.06] text-xs">
              {loading && logs.length === 0 ? (
                <tr>
                  <td
                    colSpan={6}
                    className="py-8 text-center text-slate-500 dark:text-neutral-400"
                  >
                    Loading audit log timeline...
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td
                    colSpan={6}
                    className="py-8 text-center text-slate-500 dark:text-neutral-400"
                  >
                    No audit records match your current filter.
                  </td>
                </tr>
              ) : (
                filtered.map((entry) => {
                  const isOpen = expandedId === entry.id;
                  return (
                    <React.Fragment key={entry.id}>
                      <tr
                        onClick={() => setExpandedId(isOpen ? null : entry.id)}
                        className="hover:bg-slate-50/90 dark:hover:bg-white/[0.03] cursor-pointer transition-colors"
                      >
                        <td className="py-2.5 px-3 text-slate-400 dark:text-neutral-500">
                          {isOpen ? (
                            <ChevronDown className="w-3.5 h-3.5" />
                          ) : (
                            <ChevronRight className="w-3.5 h-3.5" />
                          )}
                        </td>
                        <td className="py-2.5 px-3 font-mono tabular-nums text-[11px] text-slate-500 dark:text-neutral-400 whitespace-nowrap">
                          {entry.timestamp.replace('T', ' ').slice(0, 19)}
                        </td>
                        <td className="py-2.5 px-3 font-mono text-[11px] text-indigo-600 dark:text-indigo-300 whitespace-nowrap">
                          {entry.action}
                        </td>
                        <td className="py-2.5 px-3 text-slate-800 dark:text-neutral-200">
                          {entry.summary}
                        </td>
                        <td className="py-2.5 px-3 font-mono text-[11px] text-slate-500 dark:text-neutral-400 whitespace-nowrap">
                          {entry.actorEmail}
                        </td>
                        <td className="py-2.5 px-3 font-mono text-[11px] text-slate-400 dark:text-neutral-500 text-right whitespace-nowrap">
                          {entry.ipSummary || '—'}
                        </td>
                      </tr>
                      {isOpen && (
                        <tr className="bg-slate-50 dark:bg-[#090b10]">
                          <td colSpan={6} className="px-6 py-3">
                            <div className="text-[11px] font-mono text-slate-500 dark:text-neutral-400 mb-1.5">
                              ID: {entry.id} · Target: {entry.targetType} / {entry.targetId}
                            </div>
                            <pre className="text-[11px] font-mono text-slate-800 dark:text-neutral-300 bg-white dark:bg-[#0d1018] border border-slate-200 dark:border-white/[0.08] rounded-xl p-3 overflow-x-auto">
                              {JSON.stringify(entry.metadata || { summary: entry.summary }, null, 2)}
                            </pre>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

interface AdminRoutingDomainViewProps {
  elevationToken: string;
  data: AdminRoutingDetailsPayload | null;
  loading: boolean;
  onRefresh: () => void;
  onToast: (msg: string, tone?: 'success' | 'error') => void;
}

export const AdminRoutingDomainView: React.FC<AdminRoutingDomainViewProps> = ({
  elevationToken,
  data,
  loading,
  onRefresh,
  onToast,
}) => {
  const [rootDomainInput, setRootDomainInput] = useState('');
  const [enforceRedirect, setEnforceRedirect] = useState(false);
  const [saving, setSaving] = useState(false);
  const [checkingDns, setCheckingDns] = useState(false);
  const [dnsResult, setDnsResult] = useState<{
    checkedHost: string;
    resolved: boolean;
    cnameRecords: string[];
    aRecords: string[];
    message: string;
  } | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [readiness, setReadiness] = useState<AdminLaunchReadinessPayload | null>(null);
  const [loadingReadiness, setLoadingReadiness] = useState(false);

  const loadReadiness = useCallback(async () => {
    setLoadingReadiness(true);
    try {
      const payload = await adminApi.getLaunchReadiness(elevationToken);
      setReadiness(payload);
    } catch (err: any) {
      onToast(err?.message || 'Could not load launch readiness diagnostics.', 'error');
    } finally {
      setLoadingReadiness(false);
    }
  }, [elevationToken, onToast]);

  useEffect(() => {
    loadReadiness();
  }, [loadReadiness]);

  useEffect(() => {
    if (data) {
      setRootDomainInput(data.productionRootDomain || '');
      setEnforceRedirect(Boolean(data.enforceSubdomainRedirect));
    }
  }, [data]);

  const copyText = (key: string, text: string) => {
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1600);
  };

  const handleSaveRouting = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await adminApi.updateRouting(elevationToken, {
        productionRootDomain: rootDomainInput.trim(),
        enforceSubdomainRedirect: enforceRedirect,
      });
      onToast('Saved subdomain routing configuration.', 'success');
      onRefresh();
      loadReadiness();
    } catch (err: any) {
      onToast(err?.message || 'Failed to update routing config.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleVerifyDns = async () => {
    setCheckingDns(true);
    setDnsResult(null);
    try {
      const res = await adminApi.verifyDns(elevationToken, rootDomainInput.trim() || undefined);
      setDnsResult(res);
    } catch (err: any) {
      onToast(err?.message || 'DNS verification failed.', 'error');
    } finally {
      setCheckingDns(false);
    }
  };

  if (loading && !data) {
    return (
      <div className="h-72 rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#0d1018] animate-pulse" />
    );
  }

  if (!data) {
    return (
      <div className="border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#0d1018] rounded-xl p-8 text-center text-xs text-slate-500 dark:text-neutral-400">
        Unable to load routing details.
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Live Production Launch Readiness Diagnostics */}
      <div className="border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#0d1018] rounded-xl p-5 space-y-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)] dark:shadow-none">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-200 dark:border-white/[0.08]">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <div>
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-neutral-200">
                Production Launch Readiness
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-neutral-400 mt-0.5">
                Live server verification of environment variables, admin PIN security, and Supabase
                schema tables. No secret values are ever exposed.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {readiness && (
              <span
                className={`text-[11px] font-mono font-semibold tabular-nums ${
                  readiness.overallStatus === 'ready'
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : readiness.overallStatus === 'blocked'
                    ? 'text-rose-600 dark:text-rose-400'
                    : 'text-amber-700 dark:text-amber-300'
                }`}
              >
                {readiness.readyCount}/{readiness.totalChecks} PASSING
                {readiness.failCount > 0
                  ? ` · ${readiness.failCount} BLOCKING`
                  : readiness.warnCount > 0
                  ? ` · ${readiness.warnCount} RECOMMENDED`
                  : ' · LAUNCH READY'}
              </span>
            )}
            {readiness?.envTemplate && (
              <button
                type="button"
                onClick={() => copyText('env-template', readiness.envTemplate)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-[#090b10] hover:border-slate-300 dark:hover:border-white/25 text-[11px] font-medium text-slate-700 dark:text-neutral-200 cursor-pointer whitespace-nowrap"
              >
                {copiedKey === 'env-template' ? (
                  <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                ) : (
                  <Copy className="w-3 h-3 text-slate-400 dark:text-neutral-400" />
                )}
                <span>{copiedKey === 'env-template' ? 'Copied .env' : 'Copy .env Template'}</span>
              </button>
            )}
            <button
              type="button"
              disabled={loadingReadiness}
              onClick={loadReadiness}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-slate-50 dark:bg-[#090b10] hover:border-slate-300 dark:hover:border-white/25 text-[11px] font-medium text-slate-700 dark:text-neutral-200 cursor-pointer disabled:opacity-50 whitespace-nowrap"
            >
              <RefreshCw className={`w-3 h-3 ${loadingReadiness ? 'animate-spin' : ''}`} />
              <span>Re-check</span>
            </button>
          </div>
        </div>

        {!readiness ? (
          <div className="py-6 text-center text-xs text-slate-500 dark:text-neutral-400">
            {loadingReadiness
              ? 'Running live environment and schema checks...'
              : 'Diagnostics unavailable.'}
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Left: Server Environment & Security Checks */}
            <div className="lg:col-span-7 space-y-2">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-neutral-400">
                Server Environment &amp; Security (
                {readiness.checks.filter((c) => c.status === 'pass').length}/
                {readiness.checks.length})
              </div>
              <div className="divide-y divide-slate-200/80 dark:divide-white/[0.06] border border-slate-200 dark:border-white/[0.08] rounded-xl bg-slate-50 dark:bg-[#090b10]">
                {readiness.checks.map((chk) => (
                  <div
                    key={chk.id}
                    className="px-3.5 py-2.5 flex items-start justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        {chk.status === 'pass' ? (
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                        ) : chk.status === 'fail' ? (
                          <XCircle className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400 shrink-0" />
                        ) : (
                          <AlertTriangle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                        )}
                        <span className="font-semibold text-slate-900 dark:text-white">
                          {chk.label}
                        </span>
                        {chk.envKey && (
                          <code className="font-mono text-[10px] text-slate-500 dark:text-neutral-400">
                            {chk.envKey}
                          </code>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-600 dark:text-neutral-400 pl-5">
                        {chk.detail}
                      </p>
                      {chk.remediation && (
                        <p className="text-[11px] text-amber-700 dark:text-amber-300/90 pl-5 font-mono">
                          {chk.remediation}
                        </p>
                      )}
                    </div>
                    <span
                      className={`text-[10px] font-mono font-bold uppercase shrink-0 ${
                        chk.status === 'pass'
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : chk.status === 'fail'
                          ? 'text-rose-600 dark:text-rose-400'
                          : 'text-amber-700 dark:text-amber-300'
                      }`}
                    >
                      {chk.status}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* Right: Supabase Schema Migration Status */}
            <div className="lg:col-span-5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-neutral-400 flex items-center gap-1.5">
                  <Database className="w-3.5 h-3.5 text-slate-400 dark:text-neutral-400" />
                  <span>
                    Supabase Schema ({readiness.tables.filter((t) => t.exists).length}/
                    {readiness.tables.length})
                  </span>
                </div>
                <span className="text-[10px] font-mono text-slate-400 dark:text-neutral-500">
                  supabase_schema.sql
                </span>
              </div>
              <div className="divide-y divide-slate-200/80 dark:divide-white/[0.06] border border-slate-200 dark:border-white/[0.08] rounded-xl bg-slate-50 dark:bg-[#090b10]">
                {readiness.tables.map((tbl) => (
                  <div
                    key={tbl.table}
                    className="px-3.5 py-2 flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0 flex items-center gap-2">
                      <span
                        className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                          tbl.exists
                            ? 'bg-emerald-500'
                            : tbl.required
                            ? 'bg-rose-500'
                            : 'bg-amber-500'
                        }`}
                      />
                      <code className="font-mono text-slate-800 dark:text-neutral-200 truncate">
                        {tbl.table}
                      </code>
                      {!tbl.required && (
                        <span className="text-[10px] text-slate-400 dark:text-neutral-500">
                          optional
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2 shrink-0 font-mono text-[11px] tabular-nums">
                      {tbl.exists ? (
                        <span className="text-slate-600 dark:text-neutral-300">
                          {tbl.rowCount !== null ? `${tbl.rowCount.toLocaleString()} rows` : 'ready'}
                        </span>
                      ) : (
                        <span
                          className={
                            tbl.required
                              ? 'text-rose-600 dark:text-rose-400'
                              : 'text-amber-700 dark:text-amber-300'
                          }
                        >
                          {tbl.detail}
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
              {readiness.tables.some((t) => !t.exists) && (
                <div className="rounded-xl border border-amber-200 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-950/20 px-3 py-2 text-[11px] text-amber-900 dark:text-amber-200 leading-relaxed">
                  Run{' '}
                  <code className="font-mono font-semibold">supabase_schema.sql</code> in Supabase
                  Dashboard → SQL Editor to create any missing tables with RLS policies.
                </div>
              )}
              <div className="text-[10px] font-mono text-slate-400 dark:text-neutral-500 text-right tabular-nums">
                Last checked: {new Date(readiness.checkedAt).toLocaleTimeString()}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Live Host Status Card */}
      <div className="border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#0d1018] rounded-xl p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] dark:shadow-none">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-white/[0.08]">
          <div className="flex items-center gap-2.5">
            <Globe className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
            <div>
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-neutral-200">
                Subdomain Routing (myapp.com → admin.myapp.com)
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-neutral-400 mt-0.5">
                Automatically serves this Admin Console whenever requests arrive on any{' '}
                <span className="font-mono text-slate-800 dark:text-neutral-200">admin.*</span>{' '}
                host, with{' '}
                <span className="font-mono text-slate-800 dark:text-neutral-200">/admin</span>{' '}
                active as preview fallback.
              </p>
            </div>
          </div>
          <span
            className={`text-[11px] font-mono font-semibold ${
              data.isAdminSubdomain
                ? 'text-emerald-600 dark:text-emerald-400'
                : 'text-indigo-600 dark:text-indigo-400'
            }`}
          >
            {data.isAdminSubdomain ? 'ACTIVE ON ADMIN SUBDOMAIN' : 'PREVIEW / PATH FALLBACK MODE'}
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-4 text-xs">
          <div className="border border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#090b10] rounded-xl p-3">
            <div className="text-[11px] text-slate-500 dark:text-neutral-400">
              Detected Request Host
            </div>
            <div className="font-mono font-medium text-slate-900 dark:text-white mt-1 break-all">
              {data.detectedHost}
            </div>
          </div>
          <div className="border border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#090b10] rounded-xl p-3">
            <div className="text-[11px] text-slate-500 dark:text-neutral-400">
              Target Admin Subdomain
            </div>
            <div className="font-mono font-medium text-emerald-600 dark:text-emerald-400 mt-1 break-all">
              https://{data.targetAdminDomain}
            </div>
          </div>
          <div className="border border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#090b10] rounded-xl p-3">
            <div className="text-[11px] text-slate-500 dark:text-neutral-400">
              Target Consumer Domain
            </div>
            <div className="font-mono font-medium text-slate-800 dark:text-neutral-200 mt-1 break-all">
              https://{data.targetAppDomain}
            </div>
          </div>
        </div>
      </div>

      {/* Configure Custom Domain + Live DNS Verifier */}
      <form
        onSubmit={handleSaveRouting}
        className="border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#0d1018] rounded-xl p-5 space-y-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)] dark:shadow-none"
      >
        <div className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-neutral-200">
          Production Root Domain Configuration
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-[11px] font-medium text-slate-500 dark:text-neutral-400 mb-1">
              Your Production Root Domain (without https:// or admin.)
            </label>
            <input
              type="text"
              value={rootDomainInput}
              onChange={(e) => setRootDomainInput(e.target.value)}
              placeholder="myapp.com"
              className="w-full h-9 px-3 rounded-xl bg-slate-50 dark:bg-[#090b10] border border-slate-200 dark:border-white/[0.1] text-xs font-mono text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-neutral-600 focus:outline-none focus:border-indigo-500"
            />
          </div>
          <div className="flex items-end">
            <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-neutral-300 h-9 cursor-pointer">
              <input
                type="checkbox"
                checked={enforceRedirect}
                onChange={(e) => setEnforceRedirect(e.target.checked)}
              />
              <span>
                Auto-redirect <span className="font-mono">/admin</span> →{' '}
                <span className="font-mono">admin.{rootDomainInput || 'myapp.com'}</span> on custom
                domain
              </span>
            </label>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="submit"
            disabled={saving}
            className="h-9 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-xs font-semibold text-white cursor-pointer"
          >
            {saving ? 'Saving...' : 'Save Domain Settings'}
          </button>
          <button
            type="button"
            disabled={checkingDns || !rootDomainInput.trim()}
            onClick={handleVerifyDns}
            className="h-9 px-3.5 rounded-xl border border-slate-200 dark:border-white/[0.12] hover:border-indigo-500 disabled:opacity-40 bg-slate-50 dark:bg-[#090b10] text-xs font-medium text-slate-700 dark:text-neutral-200 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${checkingDns ? 'animate-spin' : ''}`} />
            Verify Live DNS (admin.{rootDomainInput || 'myapp.com'})
          </button>
          {data.productionRootDomain && (
            <a
              href={`https://admin.${data.productionRootDomain}`}
              target="_blank"
              rel="noreferrer"
              className="h-9 px-3 rounded-xl border border-slate-200 dark:border-white/[0.12] hover:border-slate-300 dark:hover:border-white/25 bg-slate-50 dark:bg-[#090b10] text-xs text-slate-700 dark:text-neutral-300 inline-flex items-center gap-1.5"
            >
              Open https://admin.{data.productionRootDomain}
              <ExternalLink className="w-3 h-3" />
            </a>
          )}
        </div>

        {dnsResult && (
          <div
            className={`p-3.5 rounded-xl border text-xs flex items-start gap-2.5 ${
              dnsResult.resolved
                ? 'border-emerald-200 dark:border-emerald-500/40 bg-emerald-50 dark:bg-emerald-950/25 text-emerald-900 dark:text-emerald-200'
                : 'border-amber-200 dark:border-amber-500/40 bg-amber-50 dark:bg-amber-950/25 text-amber-900 dark:text-amber-200'
            }`}
          >
            {dnsResult.resolved ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
            ) : (
              <XCircle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            )}
            <div>
              <div className="font-semibold">{dnsResult.message}</div>
              {(dnsResult.cnameRecords.length > 0 || dnsResult.aRecords.length > 0) && (
                <div className="font-mono text-[11px] mt-1 opacity-90">
                  Records: {[...dnsResult.cnameRecords, ...dnsResult.aRecords].join(', ')}
                </div>
              )}
            </div>
          </div>
        )}
      </form>

      {/* Copy-Ready DNS Records + Supabase Auth Redirects Checklist with A → B Directions */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#0d1018] rounded-xl overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.03)] dark:shadow-none">
          <div className="px-4 py-3.5 border-b border-slate-200 dark:border-white/[0.08] flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-neutral-200">
            <kbd className="inline-flex items-center justify-center w-5 h-5 rounded-md bg-indigo-600 text-white font-mono text-[10px]">
              A
            </kbd>
            <ArrowRight className="w-3 h-3 text-slate-400 dark:text-neutral-500" />
            <span>DNS Records (Cloudflare / Route53 / Namecheap)</span>
          </div>
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-white/[0.08] text-[11px] font-mono uppercase text-slate-500 dark:text-neutral-400 bg-slate-50/90 dark:bg-[#090b10]">
                <th className="py-2 px-3">Type</th>
                <th className="py-2 px-3">Name</th>
                <th className="py-2 px-3">Target Value</th>
                <th className="py-2 px-3 text-right">Copy</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/70 dark:divide-white/[0.06]">
              {data.dnsRecords.map((rec, idx) => (
                <tr key={idx}>
                  <td className="py-2.5 px-3 font-mono font-semibold text-indigo-600 dark:text-indigo-300">
                    {rec.type}
                  </td>
                  <td className="py-2.5 px-3 font-mono text-slate-900 dark:text-white">
                    {rec.host}
                  </td>
                  <td className="py-2.5 px-3 font-mono text-[11px] text-slate-600 dark:text-neutral-300 break-all">
                    {rec.value}
                  </td>
                  <td className="py-2.5 px-3 text-right">
                    <button
                      type="button"
                      onClick={() => copyText(`dns-${idx}`, rec.value)}
                      className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-white/[0.08] text-slate-500 dark:text-neutral-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                    >
                      {copiedKey === `dns-${idx}` ? (
                        <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="p-3.5 bg-slate-50 dark:bg-[#090b10] border-t border-slate-200 dark:border-white/[0.08] text-[11px] text-slate-600 dark:text-neutral-400 leading-relaxed">
            Ensure your cloud host (Cloud Run / Render / Cloudflare Proxy) attaches{' '}
            <span className="font-mono font-semibold text-slate-900 dark:text-white">
              {data.targetAdminDomain}
            </span>{' '}
            to the same service with automatic TLS enabled.
          </div>
        </div>

        <div className="border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#0d1018] rounded-xl p-4 space-y-3 shadow-[0_1px_2px_rgba(15,23,42,0.03)] dark:shadow-none">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-neutral-200">
            <kbd className="inline-flex items-center justify-center w-5 h-5 rounded-md bg-emerald-600 text-white font-mono text-[10px]">
              B
            </kbd>
            <ArrowRight className="w-3 h-3 text-slate-400 dark:text-neutral-500" />
            <span>Supabase Auth Redirects &amp; CORS</span>
          </div>
          <p className="text-[11px] text-slate-600 dark:text-neutral-400 leading-relaxed">
            Add these URLs in Supabase Dashboard → Authentication → URL Configuration → Redirect
            URLs so admin sign-in works seamlessly on the subdomain:
          </p>
          <div className="space-y-1.5">
            {data.supabaseRedirectUrls.map((url) => (
              <div
                key={url}
                className="flex items-center justify-between px-2.5 py-1.5 rounded-xl bg-slate-50 dark:bg-[#090b10] border border-slate-200 dark:border-white/[0.08] text-[11px] font-mono text-slate-800 dark:text-neutral-200"
              >
                <span className="truncate">{url}</span>
                <button
                  type="button"
                  onClick={() => copyText(url, url)}
                  className="p-1 text-slate-400 dark:text-neutral-400 hover:text-slate-900 dark:hover:text-white cursor-pointer shrink-0"
                >
                  {copiedKey === url ? (
                    <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>
            ))}
          </div>
          <div className="pt-2 border-t border-slate-200 dark:border-white/[0.08]">
            <div className="text-[11px] font-medium text-slate-500 dark:text-neutral-400 mb-1">
              Recommended Server Secrets:
            </div>
            <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-[#090b10] border border-slate-200 dark:border-white/[0.08] font-mono text-[11px] text-slate-700 dark:text-neutral-300 space-y-1">
              <div>ADMIN_ROOT_DOMAIN=&quot;{data.targetAppDomain}&quot;</div>
              <div>ALLOWED_ORIGINS=&quot;{data.corsAllowlistSuggestion}&quot;</div>
              <div>ADMIN_STEP_UP_PIN=&quot;your-6-to-10-digit-secret&quot;</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
