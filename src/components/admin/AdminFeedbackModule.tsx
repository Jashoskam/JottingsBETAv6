import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowDown,
  ArrowRight,
  ArrowUp,
  Bug,
  Camera,
  Clock,
  Globe,
  Maximize2,
  Radio,
  Save,
  Search,
  Trash2,
  User,
  X,
} from 'lucide-react';
import type {
  AdminFeedbackPayload,
  FeedbackCategory,
  FeedbackStatus,
  UserFeedbackReport,
} from '../../types/admin';
import { formatBytesCompact } from '../../utils/adminRouting';
import { adminApi } from './adminApiClient';

interface AdminFeedbackModuleProps {
  elevationToken: string;
  data: AdminFeedbackPayload | null;
  loading: boolean;
  onRefresh: () => void;
  onToast: (msg: string, tone?: 'success' | 'error') => void;
}

const STATUS_BADGE: Record<FeedbackStatus, { label: string; cls: string }> = {
  open: {
    label: 'Open',
    cls: 'bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-500/35',
  },
  in_progress: {
    label: 'In Progress',
    cls: 'bg-amber-50 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-500/35',
  },
  resolved: {
    label: 'Resolved',
    cls: 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-500/35',
  },
  dismissed: {
    label: 'Dismissed',
    cls: 'bg-slate-100 dark:bg-white/[0.06] text-slate-600 dark:text-neutral-400 border-slate-200 dark:border-white/[0.1]',
  },
};

const SEVERITY_TEXT: Record<string, string> = {
  critical: 'text-rose-600 dark:text-rose-400',
  high: 'text-orange-600 dark:text-orange-400',
  medium: 'text-amber-700 dark:text-amber-300',
  low: 'text-slate-500 dark:text-neutral-400',
};

function formatTimeAgo(iso: string): string {
  const diffSec = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 1000));
  if (diffSec < 60) return `${diffSec}s ago`;
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return new Date(iso).toLocaleDateString();
}

export const AdminFeedbackModule: React.FC<AdminFeedbackModuleProps> = ({
  elevationToken,
  data,
  loading,
  onRefresh,
  onToast,
}) => {
  const [subTab, setSubTab] = useState<'reports' | 'traffic'>('reports');
  const [statusFilter, setStatusFilter] = useState<'all' | FeedbackStatus>('all');
  const [categoryFilter, setCategoryFilter] = useState<'all' | FeedbackCategory>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [notesDraft, setNotesDraft] = useState('');
  const [savingId, setSavingId] = useState<string | null>(null);
  const [lightboxImage, setLightboxImage] = useState<string | null>(null);

  const [trafficSearch, setTrafficSearch] = useState('');

  const filteredReports = useMemo(() => {
    const list = data?.reports || [];
    const q = searchQuery.trim().toLowerCase();
    return list.filter((r) => {
      if (statusFilter !== 'all' && r.status !== statusFilter) return false;
      if (categoryFilter !== 'all' && r.category !== categoryFilter) return false;
      if (q) {
        const hay = `${r.id} ${r.title} ${r.description} ${r.stepsToReproduce} ${r.reporterEmail || ''} ${r.reporterName || ''} ${r.routePath} ${r.ipSummary}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [data?.reports, statusFilter, categoryFilter, searchQuery]);

  const selectedIndex = useMemo(() => {
    if (filteredReports.length === 0) return -1;
    if (selectedId) {
      const idx = filteredReports.findIndex((r) => r.id === selectedId);
      if (idx >= 0) return idx;
    }
    return 0;
  }, [filteredReports, selectedId]);

  const selectedReport: UserFeedbackReport | null =
    selectedIndex >= 0 ? filteredReports[selectedIndex] : null;

  const stepReport = (delta: -1 | 1) => {
    if (filteredReports.length === 0) return;
    const nextIdx = (selectedIndex + delta + filteredReports.length) % filteredReports.length;
    setSelectedId(filteredReports[nextIdx].id);
  };

  useEffect(() => {
    setNotesDraft(selectedReport?.adminNotes || '');
  }, [selectedReport?.id, selectedReport?.adminNotes]);

  const filteredVisitors = useMemo(() => {
    const list = data?.liveVisitors || [];
    const q = trafficSearch.trim().toLowerCase();
    if (!q) return list;
    return list.filter((v) =>
      `${v.ipSummary} ${v.country || ''} ${v.userEmail || ''} ${v.lastPath} ${v.userAgentShort}`
        .toLowerCase()
        .includes(q)
    );
  }, [data?.liveVisitors, trafficSearch]);

  const handleStatusChange = async (report: UserFeedbackReport, nextStatus: FeedbackStatus) => {
    setSavingId(report.id);
    try {
      await adminApi.updateFeedback(elevationToken, report.id, {
        status: nextStatus,
        adminNotes: notesDraft,
      });
      onToast(`Marked report as ${STATUS_BADGE[nextStatus].label}.`, 'success');
      onRefresh();
    } catch (err: any) {
      onToast(err?.message || 'Failed to update report status.', 'error');
    } finally {
      setSavingId(null);
    }
  };

  const handleSaveNotes = async (report: UserFeedbackReport) => {
    setSavingId(report.id);
    try {
      await adminApi.updateFeedback(elevationToken, report.id, {
        adminNotes: notesDraft,
      });
      onToast('Saved operator notes.', 'success');
      onRefresh();
    } catch (err: any) {
      onToast(err?.message || 'Failed to save notes.', 'error');
    } finally {
      setSavingId(null);
    }
  };

  const handleDelete = async (report: UserFeedbackReport) => {
    setSavingId(report.id);
    try {
      await adminApi.deleteFeedback(elevationToken, report.id);
      onToast('Deleted feedback report.', 'success');
      if (selectedId === report.id) setSelectedId(null);
      onRefresh();
    } catch (err: any) {
      onToast(err?.message || 'Failed to delete report.', 'error');
    } finally {
      setSavingId(null);
    }
  };

  const summary = data?.summary || { total: 0, open: 0, inProgress: 0, resolved: 0, dismissed: 0 };
  const trafficSummary = data?.trafficSummary || {
    uniqueIpsTracked: 0,
    activeLast15m: 0,
    authenticatedVisitors: 0,
    totalObservedRequests: 0,
  };

  return (
    <div className="space-y-5">
      {/* Sub-navigation Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-white/[0.08] pb-3.5">
        <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100/90 dark:bg-[#0d1018] border border-slate-200 dark:border-white/[0.08]">
          <button
            type="button"
            onClick={() => setSubTab('reports')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-2 cursor-pointer transition-colors whitespace-nowrap ${
              subTab === 'reports'
                ? 'bg-indigo-600 text-white shadow-sm'
                : 'text-slate-600 dark:text-neutral-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Bug className="w-3.5 h-3.5" />
            <span>Bug Reports &amp; Feedback</span>
            <span
              className={`font-mono text-[10px] tabular-nums ${
                subTab === 'reports' ? 'text-indigo-100' : 'text-slate-400 dark:text-neutral-500'
              }`}
            >
              · {summary.open} open
            </span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('traffic')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-2 cursor-pointer transition-colors whitespace-nowrap ${
              subTab === 'traffic'
                ? 'bg-indigo-600 text-white shadow-sm'
                : 'text-slate-600 dark:text-neutral-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Radio
              className={`w-3.5 h-3.5 ${
                subTab === 'traffic' ? 'text-emerald-200' : 'text-emerald-600 dark:text-emerald-400'
              }`}
            />
            <span>Live Visitors &amp; Client IPs</span>
            <span
              className={`font-mono text-[10px] tabular-nums ${
                subTab === 'traffic' ? 'text-indigo-100' : 'text-slate-400 dark:text-neutral-500'
              }`}
            >
              · {trafficSummary.activeLast15m} active
            </span>
          </button>
        </div>

        <div className="text-[11px] font-mono text-slate-500 dark:text-neutral-400">
          Users trigger bug capture anywhere via{' '}
          <kbd className="px-1.5 py-0.5 rounded-md bg-white dark:bg-[#0d1018] border border-slate-200 dark:border-white/[0.12] text-slate-800 dark:text-neutral-200 font-semibold">
            Ctrl+Shift+Alt+R
          </kbd>
        </div>
      </div>

      {subTab === 'reports' ? (
        <>
          {/* KPI Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
            <div className="rounded-xl border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#0d1018] p-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)] dark:shadow-none">
              <div className="text-[10px] font-mono font-semibold uppercase tracking-wider text-slate-500 dark:text-neutral-400">
                Open Bugs / Reports
              </div>
              <div className="text-2xl font-bold font-mono tabular-nums text-rose-600 dark:text-rose-400 mt-1">
                {summary.open}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#0d1018] p-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)] dark:shadow-none">
              <div className="text-[10px] font-mono font-semibold uppercase tracking-wider text-slate-500 dark:text-neutral-400">
                In Progress
              </div>
              <div className="text-2xl font-bold font-mono tabular-nums text-amber-600 dark:text-amber-300 mt-1">
                {summary.inProgress}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#0d1018] p-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)] dark:shadow-none">
              <div className="text-[10px] font-mono font-semibold uppercase tracking-wider text-slate-500 dark:text-neutral-400">
                Resolved
              </div>
              <div className="text-2xl font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400 mt-1">
                {summary.resolved}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#0d1018] p-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)] dark:shadow-none">
              <div className="text-[10px] font-mono font-semibold uppercase tracking-wider text-slate-500 dark:text-neutral-400">
                Total Submitted
              </div>
              <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1">
                {summary.total}
              </div>
            </div>
          </div>

          {/* Filter Bar */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-3.5 h-3.5 text-slate-400 dark:text-neutral-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search title, reporter email, IP, or route..."
                className="w-full h-9 pl-8 pr-3 rounded-xl bg-white dark:bg-[#0d1018] border border-slate-200 dark:border-white/[0.1] text-xs text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-neutral-500 focus:outline-none focus:border-indigo-500"
              />
            </div>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as any)}
              className="h-9 px-3 rounded-xl bg-white dark:bg-[#0d1018] border border-slate-200 dark:border-white/[0.1] text-xs text-slate-700 dark:text-neutral-200 focus:outline-none focus:border-indigo-500"
            >
              <option value="all">All Statuses</option>
              <option value="open">Open</option>
              <option value="in_progress">In Progress</option>
              <option value="resolved">Resolved</option>
              <option value="dismissed">Dismissed</option>
            </select>

            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value as any)}
              className="h-9 px-3 rounded-xl bg-white dark:bg-[#0d1018] border border-slate-200 dark:border-white/[0.1] text-xs text-slate-700 dark:text-neutral-200 focus:outline-none focus:border-indigo-500"
            >
              <option value="all">All Categories</option>
              <option value="bug">Bug / Crash</option>
              <option value="ui">UI / Layout</option>
              <option value="performance">Performance</option>
              <option value="feature">Feature Idea</option>
              <option value="other">Other</option>
            </select>
          </div>

          {/* Master-Detail Inbox */}
          {loading && !data ? (
            <div className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#0d1018] p-8 text-center text-xs text-slate-500 dark:text-neutral-400">
              Loading bug reports and user feedback...
            </div>
          ) : filteredReports.length === 0 ? (
            <div className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#0d1018] p-10 text-center space-y-2">
              <Bug className="w-7 h-7 mx-auto text-slate-400 dark:text-neutral-600" />
              <div className="text-sm font-bold text-slate-900 dark:text-white">
                No bug reports yet
              </div>
              <p className="text-xs text-slate-500 dark:text-neutral-400 max-w-md mx-auto">
                When testers press{' '}
                <kbd className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-white/[0.06] border border-slate-200 dark:border-white/[0.1] font-mono text-slate-800 dark:text-neutral-200">
                  Ctrl+Shift+Alt+R
                </kbd>{' '}
                (or click the Feedback button) anywhere in the app, their auto-captured screenshot,
                steps to reproduce, and console errors appear here instantly.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
              {/* Left List */}
              <div className="xl:col-span-5 space-y-2">
                <div className="flex items-center justify-between px-1 text-[11px] font-mono text-slate-500 dark:text-neutral-400">
                  <span>
                    Report {selectedIndex + 1} of {filteredReports.length}
                  </span>
                  <div className="inline-flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => stepReport(-1)}
                      title="Previous report"
                      className="h-6 w-6 rounded-md border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#0d1018] hover:border-indigo-400 flex items-center justify-center text-slate-600 dark:text-neutral-300 cursor-pointer"
                    >
                      <ArrowUp className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => stepReport(1)}
                      title="Next report"
                      className="h-6 w-6 rounded-md border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#0d1018] hover:border-indigo-400 flex items-center justify-center text-slate-600 dark:text-neutral-300 cursor-pointer"
                    >
                      <ArrowDown className="w-3 h-3" />
                    </button>
                  </div>
                </div>

                <div className="space-y-2 max-h-[650px] overflow-y-auto pr-1">
                  {filteredReports.map((report) => {
                    const active = selectedReport?.id === report.id;
                    const statusMeta = STATUS_BADGE[report.status];
                    return (
                      <button
                        key={report.id}
                        type="button"
                        onClick={() => setSelectedId(report.id)}
                        className={`w-full text-left p-3.5 rounded-xl border transition-colors cursor-pointer space-y-2 ${
                          active
                            ? 'bg-indigo-50/90 dark:bg-indigo-500/15 border-indigo-300 dark:border-indigo-500/45'
                            : 'bg-white dark:bg-[#0d1018] border-slate-200/90 dark:border-white/[0.08] hover:border-slate-300 dark:hover:border-white/20'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="text-xs font-semibold text-slate-900 dark:text-white line-clamp-2 flex items-start gap-1.5">
                            {active && (
                              <ArrowRight className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0 mt-0.5" />
                            )}
                            <span>{report.title}</span>
                          </div>
                          <span
                            className={`px-1.5 py-0.5 rounded-md border text-[10px] font-mono shrink-0 ${statusMeta.cls}`}
                          >
                            {statusMeta.label}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-600 dark:text-neutral-400 line-clamp-2">
                          {report.description}
                        </p>
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[10px] font-mono text-slate-500 dark:text-neutral-400">
                          <span
                            className={`uppercase font-bold ${
                              SEVERITY_TEXT[report.severity] || SEVERITY_TEXT.low
                            }`}
                          >
                            {report.severity}
                          </span>
                          <span>·</span>
                          <span className="uppercase">{report.category}</span>
                          {report.screenshotDataUrl && (
                            <>
                              <span>·</span>
                              <span className="inline-flex items-center gap-1 text-indigo-600 dark:text-indigo-300">
                                <Camera className="w-3 h-3" />
                                <span>Screenshot</span>
                              </span>
                            </>
                          )}
                          <span className="ml-auto tabular-nums">
                            {formatTimeAgo(report.createdAt)}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Right Detail Pane */}
              {selectedReport && (
                <div className="xl:col-span-7 rounded-xl border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#0d1018] p-4 sm:p-5 space-y-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)] dark:shadow-none">
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 dark:border-white/[0.08] pb-3.5">
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-[10px] font-mono">
                        <span
                          className={`uppercase font-bold ${
                            SEVERITY_TEXT[selectedReport.severity] || SEVERITY_TEXT.low
                          }`}
                        >
                          {selectedReport.severity}
                        </span>
                        <span className="text-slate-300 dark:text-neutral-600">·</span>
                        <span className="uppercase text-slate-600 dark:text-neutral-300 font-semibold">
                          {selectedReport.category}
                        </span>
                        <span className="text-slate-300 dark:text-neutral-600">·</span>
                        <span className="text-slate-400 dark:text-neutral-500">
                          {selectedReport.id}
                        </span>
                      </div>
                      <h3 className="text-base font-bold text-slate-900 dark:text-white">
                        {selectedReport.title}
                      </h3>
                      <div className="text-[11px] text-slate-500 dark:text-neutral-400 flex flex-wrap items-center gap-x-3 gap-y-1">
                        <span className="inline-flex items-center gap-1">
                          <User className="w-3 h-3 text-slate-400 dark:text-neutral-500" />
                          {selectedReport.reporterName || 'Anonymous'}{' '}
                          {selectedReport.reporterEmail ? `(${selectedReport.reporterEmail})` : ''}
                        </span>
                        <span className="inline-flex items-center gap-1 font-mono">
                          <Globe className="w-3 h-3 text-slate-400 dark:text-neutral-500" />
                          {selectedReport.ipSummary}
                        </span>
                        <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                          <Clock className="w-3 h-3 text-slate-400 dark:text-neutral-500" />
                          {new Date(selectedReport.createdAt).toLocaleString()}
                        </span>
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={savingId === selectedReport.id}
                      onClick={() => handleDelete(selectedReport)}
                      className="h-8 px-2.5 rounded-lg border border-rose-200 dark:border-rose-500/35 bg-rose-50 dark:bg-rose-500/10 hover:bg-rose-100 dark:hover:bg-rose-500/20 text-xs font-medium text-rose-700 dark:text-rose-300 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Delete</span>
                    </button>
                  </div>

                  {/* Screenshot Viewer */}
                  {selectedReport.screenshotDataUrl && (
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-[11px] font-mono text-slate-500 dark:text-neutral-400">
                        <span>CAPTURED SCREENSHOT</span>
                        <button
                          type="button"
                          onClick={() => setLightboxImage(selectedReport.screenshotDataUrl)}
                          className="inline-flex items-center gap-1 text-indigo-600 dark:text-indigo-400 hover:text-indigo-500 dark:hover:text-indigo-300 cursor-pointer"
                        >
                          <Maximize2 className="w-3 h-3" />
                          <span>Zoom Fullscreen</span>
                        </button>
                      </div>
                      <div
                        onClick={() => setLightboxImage(selectedReport.screenshotDataUrl)}
                        className="rounded-xl overflow-hidden border border-slate-200 dark:border-white/[0.12] bg-slate-950 cursor-zoom-in"
                      >
                        <img
                          src={selectedReport.screenshotDataUrl}
                          alt="User submitted bug screenshot"
                          className="w-full max-h-72 object-contain"
                        />
                      </div>
                    </div>
                  )}

                  {/* Description & Steps */}
                  <div className="space-y-3">
                    <div className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#090b10] p-3.5 space-y-1">
                      <div className="text-[10px] font-mono font-semibold uppercase tracking-wider text-slate-500 dark:text-neutral-400">
                        What Happened
                      </div>
                      <p className="text-xs text-slate-800 dark:text-neutral-200 whitespace-pre-wrap leading-relaxed">
                        {selectedReport.description}
                      </p>
                    </div>

                    {selectedReport.stepsToReproduce && (
                      <div className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#090b10] p-3.5 space-y-1">
                        <div className="text-[10px] font-mono font-semibold uppercase tracking-wider text-slate-500 dark:text-neutral-400">
                          How They Faced It (Steps to Reproduce)
                        </div>
                        <p className="text-xs text-slate-800 dark:text-neutral-200 whitespace-pre-wrap leading-relaxed">
                          {selectedReport.stepsToReproduce}
                        </p>
                      </div>
                    )}
                  </div>

                  {/* Technical Context */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
                    <div className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#090b10] px-3 py-2">
                      <div className="text-[9px] font-mono uppercase text-slate-400 dark:text-neutral-500">
                        Route
                      </div>
                      <div className="font-mono text-slate-800 dark:text-neutral-200 truncate">
                        {selectedReport.routePath || '/'}
                      </div>
                    </div>
                    <div className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#090b10] px-3 py-2">
                      <div className="text-[9px] font-mono uppercase text-slate-400 dark:text-neutral-500">
                        Viewport
                      </div>
                      <div className="font-mono text-slate-800 dark:text-neutral-200 truncate">
                        {selectedReport.viewport || '—'}
                      </div>
                    </div>
                    <div className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#090b10] px-3 py-2">
                      <div className="text-[9px] font-mono uppercase text-slate-400 dark:text-neutral-500">
                        Theme
                      </div>
                      <div className="font-mono text-slate-800 dark:text-neutral-200 truncate">
                        {selectedReport.themeMode || '—'}
                      </div>
                    </div>
                    <div className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#090b10] px-3 py-2">
                      <div className="text-[9px] font-mono uppercase text-slate-400 dark:text-neutral-500">
                        Client IP
                      </div>
                      <div className="font-mono text-slate-800 dark:text-neutral-200 truncate">
                        {selectedReport.ipSummary}
                      </div>
                    </div>
                  </div>

                  {selectedReport.consoleErrors.length > 0 && (
                    <div className="rounded-xl border border-rose-200 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-950/20 p-3.5 space-y-1.5">
                      <div className="text-[10px] font-mono font-semibold uppercase text-rose-700 dark:text-rose-300 flex items-center gap-1.5">
                        <AlertTriangle className="w-3.5 h-3.5" />
                        <span>Captured Client Errors ({selectedReport.consoleErrors.length})</span>
                      </div>
                      <div className="space-y-1 max-h-32 overflow-y-auto font-mono text-[10px] text-rose-800 dark:text-rose-200/90">
                        {selectedReport.consoleErrors.map((line, i) => (
                          <div key={i} className="break-all">
                            {line}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Triage Status + Admin Notes */}
                  <div className="border-t border-slate-200 dark:border-white/[0.08] pt-3.5 space-y-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[11px] font-mono uppercase text-slate-500 dark:text-neutral-400 mr-1">
                        Status:
                      </span>
                      {(['open', 'in_progress', 'resolved', 'dismissed'] as FeedbackStatus[]).map(
                        (st) => (
                          <button
                            key={st}
                            type="button"
                            disabled={savingId === selectedReport.id}
                            onClick={() => handleStatusChange(selectedReport, st)}
                            className={`px-2.5 py-1 rounded-lg border text-[11px] font-medium cursor-pointer transition-colors disabled:opacity-50 ${
                              selectedReport.status === st
                                ? STATUS_BADGE[st].cls
                                : 'bg-slate-50 dark:bg-[#090b10] border-slate-200 dark:border-white/[0.1] text-slate-600 dark:text-neutral-400 hover:text-slate-900 dark:hover:text-white'
                            }`}
                          >
                            {STATUS_BADGE[st].label}
                          </button>
                        )
                      )}
                    </div>

                    <div className="space-y-1.5">
                      <label className="block text-[10px] font-mono font-semibold uppercase text-slate-500 dark:text-neutral-400">
                        Internal Operator Notes
                      </label>
                      <div className="flex items-start gap-2">
                        <textarea
                          rows={2}
                          value={notesDraft}
                          onChange={(e) => setNotesDraft(e.target.value)}
                          placeholder="Add root cause, fix commit, or follow-up notes..."
                          className="flex-1 px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#090b10] border border-slate-200 dark:border-white/[0.1] text-xs text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-neutral-500 focus:outline-none focus:border-indigo-500"
                        />
                        <button
                          type="button"
                          disabled={savingId === selectedReport.id}
                          onClick={() => handleSaveNotes(selectedReport)}
                          className="h-9 px-3.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shrink-0"
                        >
                          <Save className="w-3.5 h-3.5" />
                          <span>Save</span>
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </>
      ) : (
        /* Live Visitors & Client IPs Sub-tab */
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
            <div className="rounded-xl border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#0d1018] p-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)] dark:shadow-none">
              <div className="text-[10px] font-mono font-semibold uppercase tracking-wider text-slate-500 dark:text-neutral-400">
                Active (Last 15m)
              </div>
              <div className="text-2xl font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400 mt-1">
                {trafficSummary.activeLast15m}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#0d1018] p-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)] dark:shadow-none">
              <div className="text-[10px] font-mono font-semibold uppercase tracking-wider text-slate-500 dark:text-neutral-400">
                Unique Client IPs
              </div>
              <div className="text-2xl font-bold font-mono tabular-nums text-indigo-600 dark:text-indigo-300 mt-1">
                {trafficSummary.uniqueIpsTracked}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#0d1018] p-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)] dark:shadow-none">
              <div className="text-[10px] font-mono font-semibold uppercase tracking-wider text-slate-500 dark:text-neutral-400">
                Signed-In Users Seen
              </div>
              <div className="text-2xl font-bold font-mono tabular-nums text-sky-600 dark:text-sky-300 mt-1">
                {trafficSummary.authenticatedVisitors}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#0d1018] p-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)] dark:shadow-none">
              <div className="text-[10px] font-mono font-semibold uppercase tracking-wider text-slate-500 dark:text-neutral-400">
                Observed Requests
              </div>
              <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1">
                {trafficSummary.totalObservedRequests.toLocaleString()}
              </div>
            </div>
          </div>

          <div className="relative max-w-sm">
            <Search className="w-3.5 h-3.5 text-slate-400 dark:text-neutral-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={trafficSearch}
              onChange={(e) => setTrafficSearch(e.target.value)}
              placeholder="Filter by IP, email, path, or browser..."
              className="w-full h-9 pl-8 pr-3 rounded-xl bg-white dark:bg-[#0d1018] border border-slate-200 dark:border-white/[0.1] text-xs text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-neutral-500 focus:outline-none focus:border-indigo-500"
            />
          </div>

          <div className="rounded-xl border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#0d1018] overflow-x-auto shadow-[0_1px_2px_rgba(15,23,42,0.03)] dark:shadow-none">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-white/[0.08] bg-slate-50/90 dark:bg-[#090b10] text-[10px] font-mono uppercase tracking-wider text-slate-500 dark:text-neutral-400">
                  <th className="py-2.5 px-3.5">User / Identity</th>
                  <th className="py-2.5 px-3.5">Client IP</th>
                  <th className="py-2.5 px-3.5">Last Action / Route</th>
                  <th className="py-2.5 px-3.5">Client</th>
                  <th className="py-2.5 px-3.5 text-right">Requests</th>
                  <th className="py-2.5 px-3.5 text-right">Data</th>
                  <th className="py-2.5 px-3.5 text-right">Last Seen</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70 dark:divide-white/[0.06]">
                {filteredVisitors.length === 0 ? (
                  <tr>
                    <td
                      colSpan={7}
                      className="py-8 text-center text-slate-500 dark:text-neutral-400"
                    >
                      No live traffic recorded yet since server startup.
                    </td>
                  </tr>
                ) : (
                  filteredVisitors.map((v) => {
                    const isRecent = Date.now() - Date.parse(v.lastSeenAt) <= 15 * 60 * 1000;
                    return (
                      <tr
                        key={v.key}
                        className="hover:bg-slate-50/90 dark:hover:bg-white/[0.03] transition-colors"
                      >
                        <td className="py-2.5 px-3.5">
                          <div className="flex items-center gap-2">
                            <span
                              className={`w-2 h-2 rounded-full shrink-0 ${
                                isRecent ? 'bg-emerald-500' : 'bg-slate-300 dark:bg-neutral-600'
                              }`}
                            />
                            <span className="font-medium text-slate-800 dark:text-neutral-200 truncate max-w-[200px]">
                              {v.userEmail || 'Guest Visitor'}
                            </span>
                          </div>
                        </td>
                        <td className="py-2.5 px-3.5 font-mono text-[11px] text-slate-700 dark:text-neutral-300">
                          {v.ipSummary}
                          {v.country && (
                            <span className="ml-1.5 text-[10px] text-slate-400 dark:text-neutral-500">
                              · {v.country}
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-3.5 font-mono text-[11px] text-slate-700 dark:text-neutral-300">
                          <span className="text-indigo-600 dark:text-indigo-300 font-semibold mr-1.5">
                            {v.lastMethod}
                          </span>
                          <span className="truncate inline-block max-w-[220px] align-bottom">
                            {v.lastPath}
                          </span>
                        </td>
                        <td className="py-2.5 px-3.5 text-[11px] text-slate-500 dark:text-neutral-400">
                          {v.userAgentShort}
                        </td>
                        <td className="py-2.5 px-3.5 font-mono tabular-nums text-right text-slate-800 dark:text-neutral-200">
                          {v.requests}
                        </td>
                        <td className="py-2.5 px-3.5 font-mono tabular-nums text-right text-slate-500 dark:text-neutral-400">
                          {formatBytesCompact(v.bytes)}
                        </td>
                        <td className="py-2.5 px-3.5 font-mono tabular-nums text-right text-[11px] text-slate-500 dark:text-neutral-400">
                          {formatTimeAgo(v.lastSeenAt)}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
          <p className="text-[11px] text-slate-500 dark:text-neutral-400 flex items-center gap-1.5">
            <Activity className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span>
              Tracks active visitors, signed-in accounts, client IPs, and routes in real time. Full
              historical user records &amp; workspaces are also inspectable under{' '}
              <strong className="text-slate-700 dark:text-neutral-200">
                Users &amp; Quotas (U)
              </strong>
              .
            </span>
          </p>
        </div>
      )}

      {/* Fullscreen Screenshot Lightbox */}
      {lightboxImage && (
        <div
          className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setLightboxImage(null)}
        >
          <button
            type="button"
            onClick={() => setLightboxImage(null)}
            className="fixed top-4 right-4 p-2 rounded-xl bg-white/10 border border-white/20 text-white hover:bg-white/20 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
          <img
            src={lightboxImage}
            alt="Full resolution bug screenshot"
            className="max-w-full max-h-[90vh] object-contain rounded-xl border border-white/20 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}
    </div>
  );
};
